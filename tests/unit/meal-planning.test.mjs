// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// meal plan


// meal planning
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  
  

  
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');
  const inventory=load('lib/food-inventory.ts',{'./food-plan':model});
  const meals=load('lib/meal-planning.ts',{'./food-plan':model,'./food-inventory':inventory});
  let id=0;const uid=()=>`id${++id}`;
  const rice={id:'rice',name:'Rice',unitType:'g',gramsPerUnit:1,startingUnits:500,countInPack:true,packageGrams:10};
  const oatmeal={id:'oats',name:'Oatmeal',unitType:'packet',gramsPerUnit:75,startingUnits:4,countInPack:true};
  const coffee={id:'coffee',name:'Coffee',unitType:'packet',gramsPerUnit:10,startingUnits:4,countInPack:true};
  const base=()=>({...model.emptyFoodPlan(),foods:[{...rice},{...oatmeal},{...coffee}]});
  const days=['d1','d2','d3'];

  function withMeal(plan,dayId,slot,items){
   let p=meals.addMealEvent(plan,dayId,slot,uid);
   const event=p.mealEvents.at(-1);
   for(const [foodId,units] of items)p=meals.addMealIngredient(p,event.id,foodId,units,uid);
   return {plan:p,event};
  }
  function ricePlan(){
   let p=base();
   for(const [i,quantity] of [100,150,100].entries())p=withMeal(p,days[i],'dinner',[['rice',quantity]]).plan;
   return p;
  }
  test('fresh-start model only schedules inventory-linked grouped meals',()=>{
   const plan=ricePlan();assert.equal(plan.mealEvents.length,3);
   assert.equal(model.scheduledMeals(plan).length,3);
   assert.ok(plan.meals.every(m=>plan.mealEvents.some(e=>e.id===m.eventId)));
   assert.equal(model.validateFoodPlan(plan,days,[]).meals.length,3);
  });
  test('rice example schedules 350 g and leaves 150 g unassigned',()=>{
   const p=ricePlan(),b=meals.mealBalances(p).find(x=>x.foodId==='rice');
   assert.deepEqual(b,{foodId:'rice',available:500,scheduled:350,unassigned:150,shortfall:0});
   assert.equal(inventory.foodInventoryBalances(p).find(x=>x.foodId==='rice').unassigned,150);
  });
  test('300 g Day 2 rice is exactly the 500 g supply; 301 g triggers immediate shortage',()=>{
   const p=ricePlan();const second=p.meals[1];
   const exact={...p,meals:p.meals.map(m=>m.id===second.id?{...m,units:300}:m)};
   assert.equal(meals.mealBalances(exact).find(x=>x.foodId==='rice').shortfall,0);
   assert.deepEqual(meals.mealShortages(exact,days,[]),[]);
   const tooMuch={...exact,meals:exact.meals.map(m=>m.id===second.id?{...m,units:301}:m)};
   assert.equal(meals.mealBalances(tooMuch).find(x=>x.foodId==='rice').shortfall,1);
   assert.equal(meals.mealShortages(tooMuch,days,[]).length,1);
  });
  test('partial 75 g bulk serving is legal and does not alter packed starting quantity',()=>{
   const p=withMeal(base(),'d1','lunch',[['rice',75]]).plan;
   assert.equal(p.foods[0].startingUnits,500);
   assert.equal(meals.mealBalances(p)[0].unassigned,425);
   assert.equal(model.validateFoodPlan(p,days,[]).meals[0].units,75);
  });
  test('one meal event contains multiple foods with independent allocation',()=>{
   const p=withMeal(base(),'d1','breakfast',[['oats',1],['coffee',1]]).plan;
   assert.equal(p.mealEvents.length,1);assert.equal(p.meals.length,2);
   assert.equal(meals.mealBalances(p).find(b=>b.foodId==='oats').unassigned,3);
   assert.equal(meals.mealBalances(p).find(b=>b.foodId==='coffee').unassigned,3);
  });
  test('copy day regenerates event and ingredient IDs and retains inventory references',()=>{
   const p=withMeal(base(),'d1','breakfast',[['oats',1],['coffee',1]]).plan;
   const copy=meals.copyMealEvents(p,'d1',['d2','d3'],uid);
   assert.equal(copy.mealEvents.length,3);assert.equal(copy.meals.length,6);
   assert.equal(new Set(copy.mealEvents.map(e=>e.id)).size,3);
   assert.equal(new Set(copy.meals.map(m=>m.id)).size,6);
   assert.deepEqual(new Set(copy.meals.map(m=>m.foodId)),new Set(['oats','coffee']));
   assert.equal(copy.foods.length,3);
  });
  test('moving a meal keeps event and ingredient day and slot synchronized',()=>{
   const p=withMeal(base(),'d1','lunch',[['oats',1]]).plan;
   const moved=meals.moveMealEvent(p,p.mealEvents[0].id,'d3');
   const dinner=meals.updateMealEvent(moved,p.mealEvents[0].id,{slot:'dinner'});
   assert.equal(dinner.mealEvents[0].dayId,'d3');
   assert.equal(dinner.meals[0].dayId,'d3');assert.equal(dinner.meals[0].slot,'dinner');
   assert.equal(model.validateFoodPlan(dinner,days,[]).meals.length,1);
  });

  

  test('heated multi-ingredient meal does not invent fuel usage without a fuel ledger',()=>{
   let p=withMeal(base(),'d1','dinner',[['oats',1],['coffee',1]]).plan;
   p=meals.updateMealEvent(p,p.mealEvents[0].id,{heated:true});
   assert.equal(model.projectFoodPlan(p,days,[],0,0).fuelNeededGrams,0); // Fuel is debited only by a scheduled fuel event.
   assert.equal(model.projectFoodPlan(p,days,[],0,0).days[0].heated,1);
  });

  test('meal recipe uses food names/units but applying it allocates only inventory IDs',()=>{
   const p=withMeal(base(),'d1','breakfast',[['oats',1],['coffee',1]]).plan;
   const recipe=meals.recipeFromEvent(p,p.mealEvents[0].id,uid);
   const recipient=base();recipient.foods=recipient.foods.filter(f=>f.id!=='coffee');
   const applied=meals.applyMealRecipe(recipient,recipe,'d2',uid);
   assert.deepEqual(applied.createdFoods,['Coffee']);
   assert.equal(applied.plan.foods.find(f=>f.name==='Coffee').startingUnits,0);
   assert.equal(applied.plan.meals.length,2);
   assert.ok(applied.plan.meals.every(m=>applied.plan.foods.some(f=>f.id===m.foodId)));
   assert.equal(meals.mealShortages(applied.plan,days,[]).some(s=>s.foodId===applied.plan.foods.find(f=>f.name==='Coffee').id),true);
  });

  test('preparation requirements warn when equipment is missing, not otherwise',()=>{
   assert.equal(meals.prepWarnings(['stove','pot'],[]).length,2);
   assert.deepEqual(meals.prepWarnings(['stove','pot'],[{name:'MSR stove',category:'cooking'},{name:'Titanium Pot',category:'cookware'}]),[]);
  });
  test('retired day windows are rejected on save without restricting flexible meal slots',()=>{
   let p=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
   p=meals.addMealEvent(p,'d1','breakfast',uid);
   p=meals.updateMealEvent(p,p.mealEvents.at(-1).id,{label:'Second breakfast'});
   p.mealDayWindows=[{dayId:'d1',firstSlot:'lunch',lastSlot:'snacks',overnight:false}];
   assert.throws(()=>model.validateFoodPlan(p,days,[]),/Invalid food plan/);
   delete p.mealDayWindows;
   assert.equal(model.validateFoodPlan(p,days,[]).mealEvents[1].label,'Second breakfast');
   assert.equal(model.readFoodPlan({phase7:p}).mealDayWindows,undefined);
   assert.equal(model.readFoodPlan({phase7:p}).mealEvents.length,2);
  });
}

// meal planning
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');const inventory=load('lib/food-inventory.ts',{'./food-plan':model});const meals=load('lib/meal-planning.ts',{'./food-plan':model,'./food-inventory':inventory});
  let counter=0;const uid=()=>`v113-${++counter}`;
  const days=['a','b','c','d','e','f','g'].map((id,i)=>({id,date:new Date(Date.UTC(2026,10,15+i))}));const dayIds=days.map(d=>d.id);
  function base(){return {...model.emptyFoodPlan(),foods:[{id:'rice',name:'Rice',unitType:'g',startingUnits:500,gramsPerUnit:1,countInPack:true,packageGrams:5},{id:'oats',name:'Oats',unitType:'packet',startingUnits:30,gramsPerUnit:80,countInPack:true},{id:'mystery',name:'Mystery',unitType:'item',startingUnits:20,gramsPerUnit:null,countInPack:true}]};}
  function event(plan,food='rice',quantity=75){let p=meals.addMealEvent(plan,'a','dinner',uid,3);p=meals.addMealIngredient(p,p.mealEvents.at(-1).id,food,quantity,uid);return p;}
  test('three hikers at 75g per hiker consume 225g from inventory and forecast',()=>{const p=event(base());assert.equal(p.mealEvents[0].portionMode,'per-person');assert.equal(model.scheduledMeals(p)[0].units,225);assert.equal(meals.mealBalances(p)[0].unassigned,275);assert.equal(inventory.foodInventoryBalances(p)[0].unassigned,275);const result=model.projectFoodPlan(p,dayIds,[],0,0);assert.equal(result.days[0].foodConsumedGrams,225);assert.equal(model.validateFoodPlan(p,dayIds,[]).meals[0].units,75);});
  test('total portions never multiply with changing group size',()=>{let p=event(base());p=meals.updateMealEvent(p,p.mealEvents[0].id,{portionMode:'total',serves:5});assert.equal(model.scheduledMeals(p)[0].units,75);});
  test('per-hiker 200g ×3 triggers 100g shortage, total 200g does not',()=>{const p=event(base(),'rice',200);assert.equal(meals.mealBalances(p)[0].shortfall,100);assert.equal(meals.mealShortages(p,dayIds,[])[0].missing,100);const q=meals.updateMealEvent(p,p.mealEvents[0].id,{portionMode:'total'});assert.equal(meals.mealBalances(q)[0].shortfall,0);assert.equal(meals.mealBalances(q)[0].unassigned,300);});
  test('person meals always allocate for one person regardless of group size',()=>{let p=event(base());p=meals.updateMealEvent(p,p.mealEvents[0].id,{audience:'person',personName:'Hiker 1',personId:undefined,portionMode:'per-person'});assert.equal(model.scheduledMeals(p)[0].units,75);assert.equal(meals.mealBalances(p)[0].unassigned,425);});
  test('explicit servings control group ingredient multiplier',()=>{let p=event(base());for(const name of ['Anna','Ben','Chris'])p=meals.addMealParticipant(p,name,uid);assert.equal(model.scheduledMeals(p)[0].units,225);p=meals.updateMealEvent(p,p.mealEvents[0].id,{participantIds:[p.mealParticipants[0].id,p.mealParticipants[2].id]});assert.equal(model.scheduledMeals(p)[0].units,225);p=meals.updateMealEvent(p,p.mealEvents[0].id,{serves:2});assert.equal(model.scheduledMeals(p)[0].units,150);});
  test('participant rename preserves ID and person references',()=>{let p=event(base());p=meals.addMealParticipant(p,'Joe',uid);p=meals.updateMealEvent(p,p.mealEvents[0].id,{audience:'person',personId:p.mealParticipants[0].id,personName:'Joe'});const id=p.mealParticipants[0].id;const q=meals.renameMealParticipant(p,id,'Joseph');assert.equal(q.mealParticipants[0].id,id);assert.equal(q.mealEvents[0].personName,'Joseph');assert.throws(()=>meals.removeMealParticipant(q,id),/used in a meal/);});

  test('recipe retains portion mode and raw per-person quantity across trips',()=>{let p=event(base(),'rice',75);const recipe=meals.recipeFromEvent(p,p.mealEvents[0].id,uid);assert.equal(recipe.ingredients[0].units,75);assert.equal(recipe.portionMode,'per-person');const other=meals.applyMealRecipe(base(),recipe,'a',uid).plan;assert.equal(other.meals[0].units,75);assert.equal(other.mealEvents[0].portionMode,'per-person');});
  test('single meal plan keeps per-person ingredient quantities and allocation',()=>{const p=event(base());assert.equal(model.scheduledMeals(p)[0].units,225);assert.equal(p.meals[0].units,75);assert.equal(meals.mealBalances(p)[0].unassigned,275);});

  test('weekdays and exception reduce repeated dates without changing source',()=>{let p=event(base(),'oats',1);const opts={firstDayId:'a',lastDayId:'g',weekdays:[0,1,2,3,4,5,6],skipDayIds:['c','e']};p=meals.configureMealRepeat(p,p.mealEvents[0].id,days,opts,uid);assert.deepEqual(p.mealEvents.map(e=>e.dayId).sort(),['a','b','d','f','g']);});
  test('changing repeat source quantities refreshes copies without new IDs',()=>{let p=event(base(),'oats',1);p=meals.configureMealRepeat(p,p.mealEvents[0].id,days,{firstDayId:'a',lastDayId:'g',weekdays:[0,1,2,3,4,5,6],skipDayIds:[]},uid);const before=new Map(p.mealEvents.map(e=>[e.dayId,e.id]));const source=p.meals.find(m=>m.eventId===p.mealEvents[0].id);p={...p,meals:p.meals.map(m=>m.id===source.id?{...m,units:2}:m)};const updated=meals.syncMealRepeatRules(p,days,uid);assert.deepEqual(updated.mealEvents.map(e=>[e.dayId,e.id]).sort(),[...before.entries()].sort());assert.ok(updated.meals.every(m=>m.units===2));});
  test('repeat copy can be detached for an individual exception',()=>{let p=event(base(),'oats',1);p=meals.configureMealRepeat(p,p.mealEvents[0].id,days,{firstDayId:'a',lastDayId:'g',weekdays:[0,1,2,3,4,5,6],skipDayIds:[]},uid);const copy=p.mealEvents.find(e=>e.dayId==='b');p=meals.detachRepeatedMeal(p,copy.id);assert.equal(p.mealEvents.find(e=>e.id===copy.id).repeatKey,undefined);const q=meals.syncMealRepeatRules(p,days,uid);assert.equal(q.mealEvents.filter(e=>e.dayId==='b').length,1);});
  test('stopping a pattern removes generated clones, retains independent meals',()=>{let p=event(base(),'oats',1);p=meals.configureMealRepeat(p,p.mealEvents[0].id,days,{firstDayId:'a',lastDayId:'g',weekdays:[0,1,2,3,4,5,6],skipDayIds:[]},uid);const q=meals.removeMealRepeat(p,p.mealEvents[0].id);assert.equal(q.mealEvents.length,1);assert.equal(q.meals.length,1);assert.equal(q.mealRepeats.length,0);});
  test('repeat range and day refs are strictly validated',()=>{let p=event(base(),'oats',1);assert.throws(()=>meals.configureMealRepeat(p,p.mealEvents[0].id,days,{firstDayId:'f',lastDayId:'b',weekdays:[1],skipDayIds:[]},uid),/range/);p=meals.configureMealRepeat(p,p.mealEvents[0].id,days,{firstDayId:'a',lastDayId:'g',weekdays:[0],skipDayIds:[]},uid);assert.equal(model.validateFoodPlan(p,dayIds,[]).mealRepeats.length,1);});
  test('single meal plan retains cooking requirements and unknown food weights',()=>{let p=event(base(),'rice',100);p=meals.addMealIngredient(p,p.mealEvents[0].id,'mystery',1,uid);p=meals.updateMealEvent(p,p.mealEvents[0].id,{heated:true,requirements:['stove']});assert.equal(model.projectFoodPlan(p,dayIds,[],0,0).days[0].foodConsumedGrams,300);assert.ok(meals.prepWarnings(p.mealEvents[0].requirements,[]).length);assert.equal(model.scheduledMeals(p).length,2);});
  test('zero quantity gear does not satisfy preparation requirements',()=>{assert.equal(meals.prepWarnings(['stove'],[{name:'Backpacking Stove',category:'Cooking',quantity:0}]).length,1);assert.equal(meals.prepWarnings(['stove'],[{name:'Backpacking Stove',category:'Cooking',quantity:1}]).length,0);});
  test('trip extension adds matching repeated meals while remaining idempotent',()=>{let p=event(base(),'oats',1);p=meals.configureMealRepeat(p,p.mealEvents[0].id,days.slice(0,3),{firstDayId:'a',lastDayId:'c',weekdays:[0,1,2,3,4,5,6],skipDayIds:[],followTripEnd:true},uid);assert.equal(p.mealEvents.length,3);const full=meals.syncMealRepeatRules(p,days,uid);assert.equal(full.mealEvents.length,7);const twice=meals.syncMealRepeatRules(full,days,uid);assert.deepEqual(twice.meals,full.meals);assert.deepEqual(twice.mealEvents,full.mealEvents);});
  
  
  test('removing repeat source clears detached override references',()=>{let p=event(base(),'oats',1);p=meals.configureMealRepeat(p,p.mealEvents[0].id,days,{firstDayId:'a',lastDayId:'g',weekdays:[0,1,2,3,4,5,6],skipDayIds:[]},uid);const copy=p.mealEvents.find(e=>e.dayId==='b');p=meals.detachRepeatedMeal(p,copy.id);p=meals.deleteMealEvent(p,p.mealEvents[0].id);assert.equal(p.mealEvents.length,1);assert.equal(p.mealEvents[0].overrideKey,undefined);assert.equal(p.mealRepeats.length,0);});

  test('no-cook and heated requirements produce a conflict warning',()=>{assert.ok(meals.prepWarnings(['no-cook','stove'],[{name:'Camp Stove',category:'Cooking',quantity:1}]).some(x=>x.includes('conflicts')));});
  test('single-menu food pack mass includes known packed supply',()=>{const p=event(base(),'rice',100),forecast=model.projectFoodPlan(p,dayIds,[],0,0);assert.equal(forecast.days[0].foodConsumedGrams,300);assert.ok(forecast.days[0].packStartKnownGrams>=300);});
}

// my meals
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  
  
  
  
  
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');
  const inventory=load('lib/food-inventory.ts',{'./food-plan':model});
  const meals=load('lib/meal-planning.ts',{'./food-plan':model,'./food-inventory':inventory});
  const recipe=(id,name)=>({id,name,slot:'lunch',label:name,notes:'',audience:'group',serves:1,portionMode:'total',heated:false,requirements:[],ingredients:[{foodName:'Rice',unitType:'g',units:75,gramsPerUnit:1}]});
  const uid=(()=>{let n=0;return()=>`my-meal-${++n}`;})();

  test('My Meals does not mutate recipes when adding meal copies to a trip',()=>{
   const saved=recipe('rice-lunch','Rice lunch');
   const p={...model.emptyFoodPlan(),foods:[{id:'rice',name:'Rice',unitType:'g',gramsPerUnit:1,startingUnits:500,countInPack:true}]};
   const added=meals.applyMealRecipe(p,saved,'day1',uid);
   assert.equal(added.createdFoods.length,0);
   assert.equal(added.plan.foods.length,1);
   assert.equal(added.plan.meals[0].foodId,'rice');
   assert.equal(added.plan.meals[0].units,75);
   const changed=meals.updateMealEvent(added.plan,added.plan.mealEvents[0].id,{label:'Changed for trip'});
   assert.equal(saved.label,'Rice lunch');
   assert.equal(changed.mealEvents[0].label,'Changed for trip');
  });

  test('recipe with missing inventory food adds zero-stock supply, not fictional packed food',()=>{
   const result=meals.applyMealRecipe(model.emptyFoodPlan(),recipe('a','Rice lunch'),'day1',uid);
   assert.deepEqual(result.createdFoods,['Rice']);
   assert.equal(result.plan.foods[0].startingUnits,0);
   assert.equal(result.plan.meals[0].foodId,result.plan.foods[0].id);
  });

  test('old template JSON still validates as the new My Meals library',()=>{
   const legacy={version:1,recipes:[recipe('legacy','Legacy lunch')]};
   assert.deepEqual(meals.validateMealLibrary(JSON.parse(JSON.stringify(legacy))),legacy);
  });

  // Test account mutations without a live Postgres connection.

}

