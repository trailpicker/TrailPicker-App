/** Fuel / Meal Planning bridge. All quantities are advisory until a consume event is created.
 * No manufacturer compatibility, rate, cooking method or water temperature is inferred.
 */
import { mealServingCount, type FoodPlan } from './food-plan';
import type {FuelEvent,FuelPlan,FuelStove,FuelSupply} from './fuel-system';
import {isSpecificFuelType,projectFuelPlan} from './fuel-system';

export type GearReference={id:string;name:string;quantity:number};
export type MealFuelRow={
  mealEventId:string;dayId:string;label:string;slot:string;
  serves:number;waterPrepLiters:number|null;heatedLiters:number|null;
  estimatedGrams:number|null;/** Base rate estimate before day adjustments. */baseEstimatedGrams:number|null;
  estimatedMinGrams:number|null;estimatedMaxGrams:number|null;scheduledGrams:number|null;fulfilledGrams:number;
  missingGrams:number|null;stoveId?:string;linkedFuelEventIds:string[];warnings:string[];
};
export type FuelMealReport={rows:MealFuelRow[];warnings:string[];
  totalEstimatedKnownGrams:number;totalScheduledKnownGrams:number;
  totalEstimatedMinGrams:number|null;totalEstimatedMaxGrams:number|null;unknownMealEstimates:number;
  unassignedFuelEventIds:string[]};
const r3=(n:number)=>Math.round((n+Number.EPSILON)*1000)/1000;
/** Type and physical connection are independently verified, if recorded explicitly. */
export function assessStoveSupply(stove:FuelStove|undefined,supply:FuelSupply|undefined):string[]{
  if(!stove)return ['No recorded stove selected; compatibility is not verified.'];
  if(!supply)return ['Fuel supply is not selected; compatibility is not verified.'];
  const warnings:string[]=[];
  if(!stove.compatibleFuelTypes.length)warnings.push('Stove fuel types have not been verified against documentation.');
  else if(!isSpecificFuelType(supply.fuelType))warnings.push('Specific fuel type is not recorded; compatibility is not verified.');
  else if(!stove.compatibleFuelTypes.includes(supply.fuelType))warnings.push(`Fuel type ${supply.fuelType} is not in the stove’s confirmed compatibility list.`);
  if(!stove.compatibleContainerTypes?.length)warnings.push('Stove/container connection has not been verified.');
  else if(!stove.compatibleContainerTypes.includes(supply.containerType))warnings.push(`Container type ${supply.containerType} is not in the stove’s confirmed connection list.`);
  return warnings;
}
export function assessStoveGear(stove:FuelStove,gear:readonly GearReference[]):string[]{
  if(!stove.linkedGearItemId)return ['Stove is not linked to existing Builder gear.'];
  const item=gear.find(g=>g.id===stove.linkedGearItemId);
  if(!item)return ['The linked stove gear has been removed from Builder.'];
  return item.quantity>0?[]:['The linked stove has zero quantity in Builder.'];
}
export function projectFuelMeals(food:Pick<FoodPlan,'mealEvents'|'mealParticipants'>,
  fuel:FuelPlan,dayIds:readonly string[],gear:readonly GearReference[]=[],eventForecast:ReturnType<typeof projectFuelPlan>=projectFuelPlan(fuel,dayIds)):FuelMealReport {
  const mealEvents=food.mealEvents??[];
  const meals=new Map(mealEvents.map(e=>[e.id,e]));
  const stoves=new Map((fuel.stoves??[]).map(s=>[s.id,s]));
  const budgets=new Map((fuel.mealBudgets??[]).map(b=>[b.mealEventId,b]));
  const results=new Map((eventForecast.eventResults??[]).map(e=>[e.eventId,e]));
  const associated=(fuel.events??[]).filter(e=>e.kind==='consume'&&e.mealEventId);
  const warnings:string[]=[];
  for(const e of associated){
    const meal=meals.get(e.mealEventId!);
    if(!meal)warnings.push(`Fuel event ${e.id} links to a deleted meal. Fuel is still deducted.`);
    else if(meal.dayId!==e.dayId)warnings.push(`Fuel event ${e.id} is on a different day from its linked meal.`);
  }
  const rows:MealFuelRow[]=mealEvents.filter(e=>dayIds.includes(e.dayId)).map(meal=>{
    const budget=budgets.get(meal.id);
    const stove=budget?.stoveId?stoves.get(budget.stoveId):undefined;
    const people=mealServingCount(food,meal);
    const waterPrepLiters=meal.waterLiters===undefined?null:r3(meal.waterLiters*(meal.portionMode==='per-person'?people:1));
    const heatedLiters=budget?.heatedLiters??null;
    const simmerMinutes=budget?.simmerMinutes??null;
    const snowMeltLiters=budget?.snowMeltLiters??null;
    const hasComponent=heatedLiters!==null||simmerMinutes!==null||snowMeltLiters!==null;
    // Each recorded component is required for an estimate; unrecorded activities
    // are not silently presumed to consume zero fuel.
    const incompleteRates=!!budget&&budget.manualGrams==null&&(
      ((heatedLiters??0)>0&&stove?.gramsPerLiter==null)||
      ((simmerMinutes??0)>0&&stove?.gramsPerSimmerMinute==null)||
      ((snowMeltLiters??0)>0&&stove?.extraGramsPerSnowMeltLiter==null));
    const baseEstimatedGrams=meal.fuelFromMeal?meal.fuelGrams??null:budget?.manualGrams!=null?r3(budget.manualGrams):
      (!hasComponent||incompleteRates?null:r3((heatedLiters??0)*(stove?.gramsPerLiter??0)+
        (simmerMinutes??0)*(stove?.gramsPerSimmerMinute??0)+
        (snowMeltLiters??0)*(stove?.extraGramsPerSnowMeltLiter??0)));
    const daily=fuel.forecastSettings?.days.find(d=>d.dayId===meal.dayId);
    const adjustment=meal.fuelFromMeal||budget?.manualGrams!=null?0:(daily?.environmentalAdjustmentPercent??0);
    const estimatedGrams=baseEstimatedGrams===null?null:r3(baseEstimatedGrams*(1+adjustment/100));
    const uncertainty=daily?.uncertaintyPercent===null?null:
      daily?.uncertaintyPercent??fuel.forecastSettings?.uncertaintyPercent??null;
    const estimatedMinGrams=estimatedGrams===null||uncertainty===null?null:
      r3(Math.max(0,estimatedGrams*(1-uncertainty/100)));
    const estimatedMaxGrams=estimatedGrams===null||uncertainty===null?null:
      r3(estimatedGrams*(1+uncertainty/100));
    const linked=associated.filter(e=>e.mealEventId===meal.id);
    const unknownScheduled=linked.some(e=>e.grams===null||e.grams===undefined);
    const scheduledGrams=unknownScheduled?null:r3(linked.reduce((n,e)=>n+(e.grams??0),0));
    const fulfilledGrams=r3(linked.reduce((n,e)=>n+(results.get(e.id)?.fulfilledGrams??0),0));
    const missingGrams=estimatedGrams===null||scheduledGrams===null?null:r3(Math.max(0,estimatedGrams-scheduledGrams));
    const rowWarnings:string[]=[];
    if(!meal.fuelFromMeal){
    if(meal.heated===false&&heatedLiters!==null&&heatedLiters>0)rowWarnings.push('Meal is marked unheated, but its fuel estimate assumes water heating.');
    if(meal.requirements.includes('no-cook')&&(estimatedGrams??0)>0)rowWarnings.push('Meal is marked no-cook, but fuel demand was entered.');
    if(!budget&&meal.heated)rowWarnings.push('Heated meal has no fuel budget yet.');
    if(budget&&!stove)rowWarnings.push('No stove assigned to this fuel budget.');
    if(stove)rowWarnings.push(...assessStoveGear(stove,gear));
    if(heatedLiters!==null&&heatedLiters>0&&stove?.gramsPerLiter==null&&budget?.manualGrams==null)
      rowWarnings.push('Water heating requires a recorded fuel-per-litre rate.');
    if(simmerMinutes!==null&&simmerMinutes>0&&stove?.gramsPerSimmerMinute==null&&budget?.manualGrams==null)
      rowWarnings.push('Simmering requires a recorded grams-per-minute stove rate.');
    if(snowMeltLiters!==null&&snowMeltLiters>0&&stove?.extraGramsPerSnowMeltLiter==null&&budget?.manualGrams==null)
      rowWarnings.push('Snow melting requires a recorded incremental fuel-per-litre rate.');
    if(snowMeltLiters!==null&&snowMeltLiters>0&&heatedLiters===null&&budget?.manualGrams==null)
      rowWarnings.push('Snow-melt fuel represents melting only; include any subsequent water heating explicitly.');
    if(daily?.environmentalAdjustmentPercent!==undefined&&budget?.manualGrams!=null)
      rowWarnings.push('Manual fuel estimate overrides the stove-rate estimate, so day adjustment is not applied.');
    if(estimatedGrams!==null&&uncertainty===null)
      rowWarnings.push('No uncertainty range recorded; estimate is not an exact guarantee.');
    if(waterPrepLiters!==null&&heatedLiters!==null&&heatedLiters>waterPrepLiters)
      rowWarnings.push('Heated water exceeds the meal’s recorded preparation water; confirm this was intentional.');
    }
    for(const event of linked){
      if(event.dayId!==meal.dayId)rowWarnings.push('Linked fuel consumption is recorded on a different itinerary day.');
      if(stove&&event.stoveId&&event.stoveId!==stove.id)rowWarnings.push('Consumption event uses a different recorded stove.');
      const effective=event.stoveId?stoves.get(event.stoveId):stove;
      if(effective&&event.supplyId!=='auto')rowWarnings.push(...assessStoveSupply(effective,fuel.supplies.find(s=>s.id===event.supplyId)));
      if(effective&&event.supplyId==='auto')rowWarnings.push('Automatically allocated fuel has no single verified stove/container match.');
      if((results.get(event.id)?.shortfallGrams??0)>0)rowWarnings.push('Linked consumption is not fully fulfilled by the available supply.');
      if(results.get(event.id)?.shortfallGrams===null)rowWarnings.push('Fulfilled fuel quantity cannot be confirmed.');
    }
    if(!meal.fuelFromMeal&&missingGrams!==null&&missingGrams>0){
      const daily=fuel.days.find(d=>d.dayId===meal.dayId);
      if(!linked.length&&daily?.gramsUsed!==null&&daily?.gramsUsed!==undefined)
        rowWarnings.push('A daily fuel total exists but cannot be attributed to this meal; do not add a second debit without converting it.');
      else rowWarnings.push(`Fuel budget has ${missingGrams} g not linked to scheduled consumption.`);
    }
    return {mealEventId:meal.id,dayId:meal.dayId,label:meal.label,slot:meal.slot,
      serves:people,waterPrepLiters,heatedLiters,baseEstimatedGrams,estimatedGrams,estimatedMinGrams,estimatedMaxGrams,scheduledGrams,fulfilledGrams,missingGrams,
      ...(budget?.stoveId?{stoveId:budget.stoveId}:{}),linkedFuelEventIds:linked.map(e=>e.id),warnings:[...new Set(rowWarnings)]};
  });
  const rangeKnown=rows.every(r=>r.estimatedGrams!==null&&r.estimatedMinGrams!==null&&r.estimatedMaxGrams!==null);
  return {rows,warnings,totalEstimatedKnownGrams:r3(rows.reduce((n,r)=>n+(r.estimatedGrams??0),0)),
    totalEstimatedMinGrams:rangeKnown?r3(rows.reduce((n,r)=>n+(r.estimatedMinGrams??0),0)):null,
    totalEstimatedMaxGrams:rangeKnown?r3(rows.reduce((n,r)=>n+(r.estimatedMaxGrams??0),0)):null,
    unknownMealEstimates:rows.filter(r=>r.estimatedGrams===null).length,
    totalScheduledKnownGrams:r3(rows.reduce((n,r)=>n+(r.scheduledGrams??0),0)),
    unassignedFuelEventIds:(fuel.events??[]).filter(e=>e.kind==='consume'&&!e.mealEventId).map(e=>e.id)};
}
/** Explicit user action to debit precisely the unlinked demand, never the same meal twice. */
export function scheduleMealFuel(food:Pick<FoodPlan,'mealEvents'|'mealParticipants'>,
  fuel:FuelPlan,dayIds:readonly string[],mealEventId:string,newId:()=>string):FuelPlan {
  if(food.mealEvents?.some(m=>m.id===mealEventId&&m.fuelFromMeal))throw Error('This meal owns its fuel consumption. Edit the meal instead.');
  const report=projectFuelMeals(food,fuel,dayIds);
  const row=report.rows.find(r=>r.mealEventId===mealEventId);
  if(!row||row.missingGrams===null||row.missingGrams<=0)
    throw Error('No known unscheduled fuel demand for this meal.');
  const day=fuel.days.find(d=>d.dayId===row.dayId);
  const existing=(fuel.events??[]).some(e=>e.kind==='consume'&&e.dayId===row.dayId);
  if(day?.gramsUsed!==null&&day?.gramsUsed!==undefined&&!existing)
    throw Error('Convert the existing daily fuel total to an event before scheduling meal fuel, to avoid a duplicate debit.');
  if((fuel.events?.length??0)>=1000)throw Error('Fuel event limit reached.');
  const budget=fuel.mealBudgets?.find(b=>b.mealEventId===mealEventId);
  const order=Math.min(9999,Math.max(0,...(fuel.events??[]).filter(e=>e.dayId===row.dayId).map(e=>e.order))+10);
  const event:FuelEvent={id:newId(),dayId:row.dayId,order,kind:'consume',supplyId:'auto',grams:row.missingGrams,
    mealEventId,...(budget?.stoveId?{stoveId:budget.stoveId}:{})};
  return {...fuel,events:[...(fuel.events??[]),event]};
}

