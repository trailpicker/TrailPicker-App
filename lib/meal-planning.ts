/** Meal scheduling on shared FoodPlan foods. Pure functions; never duplicate food IDs. */
import {
 DEFAULT_MEAL_SCENARIO, MEAL_SLOTS, scheduledMeals, mealScenarioId, projectFoodPlan,
 type FoodPlan, type MealEvent, type PlannedMeal, type MealSlot, type MealScenario,
 type FoodItem, type MealRequirement, type MealParticipant, type MealRepeatRule,
} from './food-plan';
import {normalizeFoodName} from './food-inventory';
import {linkedFoodArrivals} from './resupply-food';

export const mealSlotTitle:Record<MealSlot,string>={breakfast:'Breakfast',lunch:'Lunch',dinner:'Dinner',snacks:'Snacks'};
export const r3=(x:number)=>Number(x.toFixed(3));
export type MealDay={id:string};
export type MealWaypoint={id:string;kind:string;dayId?:string|null};
export type MealShortage={foodId:string;dayId:string;dayIndex:number;missing:number;required:number;available:number;cause:'before-resupply'|'insufficient-total'};
export function mealServingCount(plan:Pick<FoodPlan,'mealParticipants'>,event:MealEvent):number {
 if(event.audience==='person')return 1;
 const roster=plan.mealParticipants??[];
 if(!roster.length)return event.serves;
 return event.participantIds?.length ? event.participantIds.length : roster.length;
}
/** Raw ingredient units are per person ONLY when explicitly selected; all consumers use scheduledMeals(). */
export function effectiveMealQuantity(plan:Pick<FoodPlan,'mealParticipants'>,event:MealEvent,units:number):number {
 return r3(units * (event.portionMode==='per-person'?mealServingCount(plan,event):1));
}
export type MealBalance={foodId:string;available:number;scheduled:number;unassigned:number;shortfall:number};
export function mealBalances(plan:FoodPlan,scenario=mealScenarioId(plan)):MealBalance[]{
 const amounts=new Map<string,number>();
 for(const meal of scheduledMeals(plan,scenario))amounts.set(meal.foodId,(amounts.get(meal.foodId)??0)+meal.units);
 for(const food of plan.foods){if(!amounts.has(food.id))amounts.set(food.id,0);}
 return plan.foods.map(food=>{
  const available=r3(food.startingUnits+linkedFoodArrivals(plan.resupplyPlan).filter(a=>a.foodId===food.id).reduce((n,a)=>n+(a.quantity??0),0));
  const scheduled=r3(amounts.get(food.id)??0);
  return {foodId:food.id,available,scheduled,unassigned:r3(Math.max(0,available-scheduled)),shortfall:r3(Math.max(0,scheduled-available))};
 });
}
/** Use the authoritative forecast so meal shortages respect resupply position. */
export function mealShortages(plan:FoodPlan,dayIds:readonly string[],route:readonly MealWaypoint[],scenario=mealScenarioId(plan)):MealShortage[]{
  const evaluated={...plan,activeMealScenarioId:scenario};
  const projected=projectFoodPlan(evaluated,dayIds,route,0,0);
  const totals=new Map(mealBalances(plan,scenario).map(row=>[row.foodId,row]));
  const meals=scheduledMeals(plan,scenario);
  return projected.days.flatMap((day,i)=>day.shortfalls.map(short=>{
    const required=r3(meals.filter(m=>m.dayId===day.dayId&&m.foodId===short.foodId).reduce((n,m)=>n+m.units,0));
    return {foodId:short.foodId,dayId:day.dayId,dayIndex:i,missing:short.missingUnits,required,
      available:r3(Math.max(0,required-short.missingUnits)),cause:totals.get(short.foodId)?.shortfall?'insufficient-total' as const:'before-resupply' as const};
  }));
}
export function addMealEvent(plan:FoodPlan,dayId:string,slot:MealSlot,newId:()=>string,scenario=mealScenarioId(plan),groupSize=1):FoodPlan{
 if((plan.mealEvents?.length??0)>=1500)throw Error('Meal event limit reached (1,500).');
 const event:MealEvent={id:newId(),dayId,slot,label:mealSlotTitle[slot],notes:'',audience:'group',serves:Math.max(1,Math.min(100,groupSize)),portionMode:'per-person',heated:false,requirements:[],scenarioId:scenario};
 return {...plan,mealEvents:[...(plan.mealEvents??[]),event]};
}
export function addMealIngredient(plan:FoodPlan,eventId:string,foodId:string,units:number,newId:()=>string):FoodPlan{
 const event=plan.mealEvents?.find(x=>x.id===eventId);
 if(!event || !plan.foods.some(f=>f.id===foodId))throw Error('Meal or inventory food does not exist.');
 if(!Number.isFinite(units)||units<0.01||units>10000||plan.meals.length>=3000)throw Error('Invalid ingredient quantity or meal limit reached.');
 return {...plan,meals:[...plan.meals,{id:newId(),eventId,dayId:event.dayId,slot:event.slot,foodId,units:r3(units)}]};
}
export function moveMealEvent(plan:FoodPlan,eventId:string,dayId:string):FoodPlan{
 return {...plan,mealEvents:plan.mealEvents?.map(e=>e.id===eventId?{...e,dayId}:e),
  meals:plan.meals.map(m=>m.eventId===eventId?{...m,dayId}:m)};
}
export function updateMealEvent(plan:FoodPlan,eventId:string,patch:Partial<Omit<MealEvent,'id'|'scenarioId'>>):FoodPlan{
 const event=plan.mealEvents?.find(e=>e.id===eventId);
 if(!event)throw Error('Meal not found.');
 const updated={...event,...patch};
 return {...plan,mealEvents:plan.mealEvents?.map(e=>e.id===eventId?updated:e),
  meals:plan.meals.map(m=>m.eventId===eventId?{...m,dayId:updated.dayId,slot:updated.slot}:m)};
}
export function deleteMealEvent(plan:FoodPlan,eventId:string):FoodPlan{
 const rule=plan.mealRepeats?.find(r=>r.sourceEventId===eventId);
 const removeIds=new Set([eventId,...(rule?(plan.mealEvents??[]).filter(e=>e.repeatKey===rule.id).map(e=>e.id):[])]);
 return {...plan,mealEvents:plan.mealEvents?.filter(e=>!removeIds.has(e.id)).map(e=>rule&&e.overrideKey===rule.id?{...e,overrideKey:undefined}:e),meals:plan.meals.filter(m=>!removeIds.has(m.eventId)),
  mealRepeats:plan.mealRepeats?.filter(r=>r.sourceEventId!==eventId)};
}
export function copyMealEvents(plan:FoodPlan,fromDay:string,toDays:readonly string[],newId:()=>string,scenario=mealScenarioId(plan)):FoodPlan{
 const source=(plan.mealEvents??[]).filter(e=>e.scenarioId===scenario&&e.dayId===fromDay);
 const result:FoodPlan={...plan,mealEvents:[...(plan.mealEvents??[])],meals:[...plan.meals]};
 for(const day of new Set(toDays)){
  if(day===fromDay)continue;
  for(const event of source){
   if(result.mealEvents!.length>=1500)throw Error('Too many meal events to copy.');
   const id=newId();result.mealEvents!.push({...event,id,dayId:day,repeatKey:undefined,overrideKey:undefined});
   const ingredients=plan.meals.filter(m=>m.eventId===event.id);
   if(result.meals.length+ingredients.length>3000)throw Error('Too many ingredient assignments to copy.');
   result.meals.push(...ingredients.map(m=>({...m,id:newId(),eventId:id,dayId:day})));
  }
 }
 return result;
}
/** Repeating is idempotent; rerunning the pattern syncs only its owned copies. */
export function repeatMealEveryDay(plan:FoodPlan,sourceId:string,days:readonly string[],newId:()=>string):FoodPlan{
 const source=plan.mealEvents?.find(e=>e.id===sourceId);
 if(!source)throw Error('Source meal no longer exists.');
 const key=source.repeatKey??newId();
 const sourceIngredients=plan.meals.filter(m=>m.eventId===sourceId);
 const originalEvents=plan.mealEvents??[];
 const matches=originalEvents.filter(e=>e.repeatKey===key&&e.id!==source.id);
 const otherEvents=originalEvents.filter(e=>e.repeatKey!==key||e.id===source.id);
 const removedIds=new Set(matches.map(e=>e.id));
 const meals=plan.meals.filter(m=>!removedIds.has(m.eventId));
 const events:MealEvent[]=[...otherEvents.map(e=>e.id===sourceId?{...e,repeatKey:key}:e)];
 for(const dayId of new Set(days)){
  if(dayId===source.dayId)continue;
  const old=matches.find(e=>e.dayId===dayId);
  const id=old?.id??newId();
  events.push({...source,id,dayId,repeatKey:key});
  meals.push(...sourceIngredients.map((m,i)=>({...m,id:plan.meals.find(x=>x.eventId===id&&x.foodId===m.foodId)?.id??newId(),eventId:id,dayId})));
 }
 if(events.length>1500||meals.length>3000)throw Error('Too many repeated meals for this trip.');
 return {...plan,mealEvents:events,meals};
}
export function duplicateScenario(plan:FoodPlan,name:string,newId:()=>string):FoodPlan{
 if((plan.mealScenarios?.length??0)>=12)throw Error('At most twelve alternative plans are supported.');
 const source=mealScenarioId(plan),id=newId();
 const events=(plan.mealEvents??[]).filter(e=>e.scenarioId===source);
 const cloned=events.map(e=>({...e,id:newId(),scenarioId:id,repeatKey:undefined,overrideKey:undefined}));
 const match=new Map(events.map((e,i)=>[e.id,cloned[i].id]));
 const originals=plan.meals.filter(m=>match.has(m.eventId));
 const meals=originals.map(m=>({...m,id:newId(),eventId:match.get(m.eventId)!}));
 if((plan.mealEvents?.length??0)+cloned.length>1500 || plan.meals.length+meals.length>3000)throw Error('Alternative exceeds meal limits.');
 return {...plan,mealScenarios:[...(plan.mealScenarios??[]),{id,name:name.trim().slice(0,80)||'Alternative'}],activeMealScenarioId:id,
  mealEvents:[...(plan.mealEvents??[]),...cloned],meals:[...plan.meals,...meals]};
}
export function removeScenario(plan:FoodPlan,id:string):FoodPlan{
 if(id===DEFAULT_MEAL_SCENARIO)throw Error('Cannot delete the original meal plan.');
 const remove=new Set((plan.mealEvents??[]).filter(e=>e.scenarioId===id).map(e=>e.id));
 return {...plan,mealScenarios:plan.mealScenarios?.filter(s=>s.id!==id),activeMealScenarioId:plan.activeMealScenarioId===id?DEFAULT_MEAL_SCENARIO:plan.activeMealScenarioId,
  mealEvents:plan.mealEvents?.filter(e=>!remove.has(e.id)),meals:plan.meals.filter(m=>!remove.has(m.eventId)),
  mealRepeats:plan.mealRepeats?.filter(r=>!remove.has(r.sourceEventId))};
}
export function prepWarnings(requirements:readonly MealRequirement[],gear:readonly {name:string;category:string}[]):string[]{
 const matching=(pattern:RegExp)=>gear.some(g=>('quantity' in g ? Number((g as {quantity:number}).quantity)>0 : true)&&pattern.test(`${g.name} ${g.category}`));
 const warnings:string[]=[];
 if(requirements.includes('no-cook')&&(requirements.includes('stove')||requirements.includes('pot')))warnings.push('No-cook conflicts with cooking equipment requirements');
 if(requirements.includes('stove')&&!matching(/stove|burner|cooking system/i))warnings.push('No stove found in Builder');
 if(requirements.includes('pot')&&!matching(/pot|cookware|cookset|saucepan/i))warnings.push('No cooking pot found in Builder');
 if(requirements.includes('water')&&!matching(/bottle|bladder|water filter|hydration|water treatment/i))warnings.push('Check water storage/treatment in Builder');
 if(requirements.includes('cold-soak')&&!matching(/jar|container|cold.soak/i))warnings.push('No cold-soak container found in Builder');
 return warnings;
}
export type MealRecipeIngredient={foodName:string;unitType:string;customUnit?:string;units:number;gramsPerUnit:number|null;packageGrams?:number};
export type MealRecipe={id:string;name:string;slot:MealSlot;label:string;notes:string;audience:'group'|'person';personName?:string;serves:number;portionMode?:'total'|'per-person';heated:boolean;requirements:MealRequirement[];waterLiters?:number;ingredients:MealRecipeIngredient[]};
export type MealLibrary={version:1;recipes:MealRecipe[]};
export const emptyMealLibrary=():MealLibrary=>({version:1,recipes:[]});
export function validateMealLibrary(raw:unknown):MealLibrary{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid meal template library.');
 const x=raw as Record<string,unknown>;
 if(x.version!==1||!Array.isArray(x.recipes)||x.recipes.length>80||JSON.stringify(raw).length>300000)throw Error('Unsupported or oversized meal template library.');
 const recipes=x.recipes.map(rawRecipe=>{
  if(!rawRecipe||typeof rawRecipe!=='object'||Array.isArray(rawRecipe))throw Error('Invalid meal recipe.');
  const r=rawRecipe as Partial<MealRecipe>;
  if(typeof r.id!=='string'||!r.id||r.id.length>100||typeof r.name!=='string'||!r.name.trim()||r.name.length>100||
   !MEAL_SLOTS.includes(r.slot as MealSlot)||typeof r.label!=='string'||r.label.length>80||typeof r.notes!=='string'||r.notes.length>600||
   !['group','person'].includes(r.audience??'')||
   (r.audience==='person'&&(typeof r.personName!=='string'||!r.personName.trim()||r.personName.length>80))||
   !Number.isSafeInteger(r.serves)||r.serves!<1||r.serves!>100||typeof r.heated!=='boolean'||
   (r.portionMode!==undefined&&!['total','per-person'].includes(r.portionMode))||
   !Array.isArray(r.requirements)||r.requirements.length>5||r.requirements.some(req=>!['stove','pot','water','cold-soak','no-cook'].includes(req))||
   (r.waterLiters!==undefined&&(!Number.isFinite(r.waterLiters)||r.waterLiters<0||r.waterLiters>100))||
   !Array.isArray(r.ingredients)||r.ingredients.length>40)throw Error('Invalid meal template.');
  for(const a of r.ingredients){if(!a||typeof a.foodName!=='string'||!a.foodName.trim()||a.foodName.length>120||
   !['item','bar','packet','pouch','serving','piece','bag','custom','g'].includes(a.unitType)||
   (a.unitType==='custom'&&(!a.customUnit||a.customUnit.length>32))||
   !Number.isFinite(a.units)||a.units<0.01||a.units>10000||
   !(a.gramsPerUnit===null||(typeof a.gramsPerUnit==='number'&&Number.isFinite(a.gramsPerUnit)&&a.gramsPerUnit>=0&&a.gramsPerUnit<=100000))||
   (a.packageGrams!==undefined&&(!Number.isFinite(a.packageGrams)||a.packageGrams<0||a.packageGrams>10000)))throw Error('Invalid meal ingredient.');}
  return r as MealRecipe;
 });
 if(new Set(recipes.map(r=>r.id)).size!==recipes.length)throw Error('Duplicate meal recipe IDs.');
 return {version:1,recipes};
}
export function recipeFromEvent(plan:FoodPlan,eventId:string,newId:()=>string):MealRecipe{
 const event=plan.mealEvents?.find(e=>e.id===eventId);if(!event)throw Error('Meal not found.');
 const ingredients=plan.meals.filter(m=>m.eventId===eventId).map(m=>{
  const food=plan.foods.find(f=>f.id===m.foodId);if(!food)throw Error('Meal references deleted food.');
  return {foodName:food.name,unitType:food.unitType??'item',...(food.customUnit?{customUnit:food.customUnit}:{}),units:m.units,gramsPerUnit:food.gramsPerUnit,...(food.packageGrams!==undefined?{packageGrams:food.packageGrams}:{})};
 });
 if(!ingredients.length)throw Error('Add at least one ingredient before saving a meal template.');
 return {id:newId(),name:event.label||mealSlotTitle[event.slot],slot:event.slot,label:event.label,notes:event.notes,audience:event.audience,
  ...(event.waterLiters!==undefined?{waterLiters:event.waterLiters}:{}),
  ...(event.personName?{personName:event.personName}:{}),serves:event.serves,portionMode:event.portionMode??'total',heated:event.heated,requirements:[...event.requirements],ingredients};
}
export function applyMealRecipe(plan:FoodPlan,recipe:MealRecipe,dayId:string,newId:()=>string):{plan:FoodPlan;createdFoods:string[]}{
 validateMealLibrary({version:1,recipes:[recipe]});
 const withEvent=addMealEvent(plan,dayId,recipe.slot,newId);
 const event=withEvent.mealEvents![withEvent.mealEvents!.length-1];
 let result:FoodPlan={...withEvent,mealEvents:withEvent.mealEvents!.map(e=>e.id===event.id?{
  ...e,label:recipe.label,notes:recipe.notes,audience:recipe.audience,personName:recipe.personName,serves:recipe.serves,portionMode:recipe.portionMode??'total',
  heated:recipe.heated,requirements:[...recipe.requirements],waterLiters:recipe.waterLiters}:e)};
 const createdFoods:string[]=[];
 for(const part of recipe.ingredients){
  let food=result.foods.find(f=>normalizeFoodName(f.name)===normalizeFoodName(part.foodName)&&
   (f.unitType??'item')===part.unitType && normalizeFoodName(f.customUnit??'')===normalizeFoodName(part.customUnit??''));
  if(!food){
   if(result.foods.length>=150)throw Error('Inventory full. Add missing ingredients manually.');
   food={id:newId(),name:part.foodName,unitType:part.unitType as FoodItem['unitType'],
    ...(part.customUnit?{customUnit:part.customUnit}:{}),startingUnits:0,gramsPerUnit:part.gramsPerUnit,
    countInPack:true,...(part.packageGrams!==undefined?{packageGrams:part.packageGrams}:{})};
   result={...result,foods:[...result.foods,food]};createdFoods.push(food.name);
  }
  result=addMealIngredient(result,event.id,food.id,part.units,newId);
 }
 return {plan:result,createdFoods};
}

/** Trip-local participants. Names are labels only; links use stable IDs. */
export function addMealParticipant(plan:FoodPlan,name:string,newId:()=>string):FoodPlan {
 const clean=name.trim();const existing=plan.mealParticipants??[];
 if(!clean||clean.length>80||existing.length>=100||existing.some(p=>p.name.toLowerCase()===clean.toLowerCase()))throw Error('Enter a unique participant name (max 80 characters).');
 return {...plan,mealParticipants:[...existing,{id:newId(),name:clean}]};
}
export function renameMealParticipant(plan:FoodPlan,id:string,name:string):FoodPlan {
 const clean=name.trim();if(!clean||clean.length>80||(plan.mealParticipants??[]).some(p=>p.id!==id&&p.name.toLowerCase()===clean.toLowerCase()))throw Error('Participant name must be unique and non-empty.');
 const person=plan.mealParticipants?.find(p=>p.id===id);if(!person)throw Error('Unknown participant.');
 return {...plan,mealParticipants:plan.mealParticipants?.map(p=>p.id===id?{...p,name:clean}:p),
  mealEvents:plan.mealEvents?.map(e=>e.personId===id?{...e,personName:clean}:e)};
}
export function removeMealParticipant(plan:FoodPlan,id:string):FoodPlan {
 if(plan.mealEvents?.some(e=>e.personId===id||e.participantIds?.includes(id)))throw Error('This person is used in a meal. Reassign those meals before removing them.');
 return {...plan,mealParticipants:plan.mealParticipants?.filter(p=>p.id!==id)};
}
export type MealCalendarDay={id:string;date:Date|string};
export type RepeatOptions={firstDayId:string;lastDayId:string;weekdays:number[];skipDayIds:string[];followTripEnd?:boolean};
const weekday=(date:Date|string)=>new Date(date).getUTCDay();
export function syncMealRepeatRules(plan:FoodPlan,days:readonly MealCalendarDay[],newId:()=>string):FoodPlan {
 if(!plan.mealRepeats?.length)return plan;
 const events=[...(plan.mealEvents??[])], ingredients=[...plan.meals];
 const ordered=[...days].sort((a,b)=>+new Date(a.date)-+new Date(b.date));
 const dayIndex=new Map(ordered.map((d,i)=>[d.id,i]));
 for(const rule of plan.mealRepeats){
  const source=events.find(e=>e.id===rule.sourceEventId);
  if(!source)continue;
  const begin=dayIndex.get(rule.firstDayId),end=rule.followTripEnd?ordered.length-1:dayIndex.get(rule.lastDayId);
  if(begin===undefined||end===undefined)continue;
  const expected=new Set(ordered.slice(begin,end+1).filter(d=>rule.weekdays.includes(weekday(d.date))&&!rule.skipDayIds.includes(d.id)&&d.id!==source.dayId).map(d=>d.id));
  const overrides=new Set(events.filter(e=>e.overrideKey===rule.id).map(e=>e.dayId));
  for(const overridden of overrides)expected.delete(overridden);
  const clones=events.filter(e=>e.repeatKey===rule.id&&e.id!==source.id);
  const rawIngredients=plan.meals.filter(m=>m.eventId===source.id);
  for(const copy of clones){
   const currentIndex=events.findIndex(e=>e.id===copy.id);
   if(currentIndex>=0)events.splice(currentIndex,1);
   for(let i=ingredients.length-1;i>=0;i--)if(ingredients[i].eventId===copy.id)ingredients.splice(i,1);
  }
  for(const dayId of expected){
   if(events.length>=1500||ingredients.length+rawIngredients.length>3000)throw Error('Repeat pattern exceeds meal limits. Reduce its days.');
   const previous=clones.find(e=>e.dayId===dayId),id=previous?.id??newId();
   events.push({...source,id,dayId,repeatKey:rule.id,participantIds:source.participantIds?[...source.participantIds]:undefined});
   const previousIngredients=plan.meals.filter(m=>m.eventId===id);
   for(let i=0;i<rawIngredients.length;i++){
    const original=rawIngredients[i];
    ingredients.push({...original,id:previousIngredients[i]?.id??newId(),eventId:id,dayId});
   }
  }
 }
 return {...plan,mealEvents:events,meals:ingredients};
}
export function configureMealRepeat(plan:FoodPlan,sourceEventId:string,days:readonly MealCalendarDay[],options:RepeatOptions,newId:()=>string):FoodPlan {
 const source=plan.mealEvents?.find(e=>e.id===sourceEventId);
 if(!source)throw Error('Select an existing meal to repeat.');
 if(source.repeatKey&&plan.mealRepeats?.some(r=>r.id===source.repeatKey&&r.sourceEventId!==sourceEventId))throw Error('Detach a repeated copy before creating a new pattern.');
 const indexes=new Map([...days].sort((a,b)=>+new Date(a.date)-+new Date(b.date)).map((d,i)=>[d.id,i]));
 const start=indexes.get(options.firstDayId),end=indexes.get(options.lastDayId);
 if(start===undefined||end===undefined||start>end)throw Error('Choose a valid repeat day range.');
 if(!options.weekdays.length||options.weekdays.some(w=>!Number.isSafeInteger(w)||w<0||w>6)||new Set(options.weekdays).size!==options.weekdays.length)throw Error('Select valid repeat weekdays.');
 if(options.skipDayIds.some(id=>!indexes.has(id))||new Set(options.skipDayIds).size!==options.skipDayIds.length)throw Error('Invalid skipped day.');
 const current=plan.mealRepeats?.find(r=>r.sourceEventId===sourceEventId);
 if(!current&&(plan.mealRepeats?.length??0)>=250)throw Error('Repeat limit reached.');
 const rule:MealRepeatRule={id:current?.id??source.repeatKey??newId(),sourceEventId,firstDayId:options.firstDayId,lastDayId:options.lastDayId,weekdays:[...options.weekdays],skipDayIds:[...options.skipDayIds],followTripEnd:!!options.followTripEnd};
 const next={...plan,mealRepeats:[...(plan.mealRepeats??[]).filter(r=>r.sourceEventId!==sourceEventId),rule],
  mealEvents:plan.mealEvents?.map(e=>e.id===sourceEventId?{...e,repeatKey:rule.id}:e)};
 return syncMealRepeatRules(next,days,newId);
}
export function removeMealRepeat(plan:FoodPlan,sourceEventId:string):FoodPlan {
 const rule=plan.mealRepeats?.find(r=>r.sourceEventId===sourceEventId);
 if(!rule)return plan;
 const removed=new Set((plan.mealEvents??[]).filter(e=>e.repeatKey===rule.id&&e.id!==sourceEventId).map(e=>e.id));
 return {...plan,mealRepeats:plan.mealRepeats?.filter(r=>r.id!==rule.id),
  mealEvents:plan.mealEvents?.filter(e=>!removed.has(e.id)).map(e=>e.id===sourceEventId?{...e,repeatKey:undefined}:e.overrideKey===rule.id?{...e,overrideKey:undefined}:e),
  meals:plan.meals.filter(m=>!removed.has(m.eventId))};
}
export function detachRepeatedMeal(plan:FoodPlan,eventId:string):FoodPlan {
 const event=plan.mealEvents?.find(e=>e.id===eventId);
 if(!event?.repeatKey||plan.mealRepeats?.some(r=>r.sourceEventId===eventId))throw Error('Only generated repeat copies can be detached.');
 return {...plan,mealEvents:plan.mealEvents?.map(e=>e.id===eventId?{...e,repeatKey:undefined,overrideKey:event.repeatKey}:e)};
}
/** Advisor using actual trip itinerary waypoint times. No automatic edits to a user's meals. */
export function suggestMealWindow(dayId:string,route:readonly {dayId?:string|null;kind:string;time?:string|null}[]):{firstSlot:MealSlot;lastSlot:MealSlot;overnight:boolean;reasons:string[]}|null {
 const points=route.filter(w=>w.dayId===dayId);
 if(!points.length)return null;
 let firstSlot:MealSlot='breakfast',lastSlot:MealSlot='snacks';const reasons:string[]=[];
 const timedTrailheads=points.filter(p=>p.kind==='trailhead'&&p.time&&/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time));
 const start=timedTrailheads[0];
 if(start?.time){const hours=Number(start.time.slice(0,2));if(hours>=15)firstSlot='dinner';else if(hours>=10)firstSlot='lunch';reasons.push(`Route trailhead at ${start.time}`);}
 if(timedTrailheads.length>1){const end=timedTrailheads[timedTrailheads.length-1]!;const hours=Number(end.time!.slice(0,2));if(hours<10)lastSlot='breakfast';else if(hours<16)lastSlot='lunch';reasons.push(`Final trailhead at ${end.time}`);}
 if(MEAL_SLOTS.indexOf(firstSlot)>MEAL_SLOTS.indexOf(lastSlot))lastSlot=firstSlot;
 const overnight=points.some(p=>p.kind==='camp');if(overnight)reasons.push('Camp stop on this day');
 return reasons.length?{firstSlot,lastSlot,overnight,reasons}:null;
}
export type MealScenarioComparison={id:string;mealCount:number;ingredientCount:number;knownFoodGrams:number;unknownWeightFoods:string[];totalShortageUnitsByFood:Record<string,number>;shortageEvents:number;fuelSessions:number;preparationWarnings:number;dayFoodGrams:Record<string,number>;knownIngredientCostCad:number|null; peakKnownPackGrams:number; endKnownPackGrams:number};
/** Compare only like-for-like masses and per-food quantities, never sum unlike units. */
export function compareMealScenarios(plan:FoodPlan,dayIds:readonly string[],route:readonly MealWaypoint[],gear:readonly {name:string;category:string}[]):MealScenarioComparison[]{
 const scenarios=[DEFAULT_MEAL_SCENARIO,...(plan.mealScenarios??[]).map(s=>s.id)];
 return scenarios.map(id=>{
  const ingredientRows=scheduledMeals(plan,id),events=(plan.mealEvents??[]).filter(e=>e.scenarioId===id),foods=new Map(plan.foods.map(f=>[f.id,f]));
  let knownFoodGrams=0;const unknown=new Set<string>();const daily:Record<string,number>={};
  for(const row of ingredientRows){const food=foods.get(row.foodId);if(food?.gramsPerUnit===null)unknown.add(food.name);
   else if(food){const g=row.units*(food.gramsPerUnit??0);knownFoodGrams+=g;daily[row.dayId]=(daily[row.dayId]??0)+g;}}
  const shortages=mealShortages(plan,dayIds,route,id),byFood:Record<string,number>={};
  const forecast=projectFoodPlan({...plan,activeMealScenarioId:id},dayIds,route,0,0);
  for(const shortage of shortages)byFood[shortage.foodId]=(byFood[shortage.foodId]??0)+shortage.missing;
  return {id,mealCount:events.length,ingredientCount:ingredientRows.length,knownFoodGrams:r3(knownFoodGrams),unknownWeightFoods:[...unknown],
   totalShortageUnitsByFood:byFood,shortageEvents:shortages.length,
   fuelSessions:events.filter(e=>e.heated&&ingredientRows.some(m=>m.eventId===e.id)).length,
   preparationWarnings:events.reduce((n,e)=>n+prepWarnings([...new Set([...e.requirements,...(e.heated?['stove' as const]:[])])],gear).length,0),
   dayFoodGrams:daily,knownIngredientCostCad:null,peakKnownPackGrams:r3(Math.max(0,...forecast.days.flatMap(d=>[d.packStartKnownGrams,d.packEndKnownGrams]))),
   endKnownPackGrams:r3(forecast.days[forecast.days.length-1]?.packEndKnownGrams??forecast.initialCarriedKnownGrams)};
 });
}


