/** Read-only synchronization between an active meal scenario and water inventory.
 * Meal quantities are planning requirements, not ledger debits. Only explicit
 * water consumption events change container balances and carried weight.
 */
import type { FoodPlan, MealEvent } from './food-plan';
import type { WaterProjection } from './water-system';

const round = (n:number) => Math.round((n + Number.EPSILON)*1000)/1000;
export type MealWaterDay = { dayId:string; plannedLiters:number; scheduledLiters:number;
  fulfilledLiters:number; unscheduledLiters:number; unfulfilledLiters:number;
  quantifiedMeals:number; unquantifiedMeals:number };
export type MealWaterReport = { scenarioId:string; days:MealWaterDay[]; unquantifiedTotal:number };

function servings(plan:FoodPlan, event:MealEvent):number {
  if(event.audience==='person')return 1;
  const roster=plan.mealParticipants??[];
  if(!roster.length)return event.serves;
  return event.participantIds?.length ? event.participantIds.length : roster.length;
}

export function summarizeMealWater(plan:FoodPlan, projection:WaterProjection, dayIds:readonly string[]):MealWaterReport {
  const scenarioId=plan.activeMealScenarioId??'default';
  const meals=(plan.mealEvents??[]).filter(e=>e.scenarioId===scenarioId);
  const balances=new Map((projection.eventBalances??[]).map(e=>[e.id,e]));
  const events=plan.water?.events??[];
  const days=dayIds.map(dayId=>{
    const today=meals.filter(m=>m.dayId===dayId);
    const quantified=today.filter(m=>m.waterLiters!==undefined);
    const planned=round(quantified.reduce((n,m)=>n+(m.waterLiters??0)*(m.portionMode==='per-person'?servings(plan,m):1),0));
    const missing=today.filter(m=>m.requirements.includes('water')&&m.waterLiters===undefined).length;
    const cooking=events.filter(e=>e.dayId===dayId&&e.kind==='consume'&&e.purpose==='cooking');
    const scheduled=round(cooking.reduce((n,e)=>n+e.liters,0));
    const fulfilled=round(cooking.reduce((n,e)=>n+(balances.get(e.id)?.fulfilledLiters??0),0));
    return {dayId,plannedLiters:planned,scheduledLiters:scheduled,fulfilledLiters:fulfilled,
      unscheduledLiters:round(Math.max(0,planned-scheduled)),unfulfilledLiters:round(Math.max(0,scheduled-fulfilled)),
      quantifiedMeals:quantified.length,unquantifiedMeals:missing};
  });
  return {scenarioId,days,unquantifiedTotal:days.reduce((n,d)=>n+d.unquantifiedMeals,0)};
}

/** Explicit user action: convert the active meal plan's *unscheduled* measured
 * preparation water to scheduled events. Never creates, refills, or treats water.
 * Existing cooking events are respected even if currently underfulfilled.
 */
export function scheduleUnallocatedMealWater(
 plan:FoodPlan,projection:WaterProjection,dayIds:readonly string[],newId:()=>string,
):FoodPlan {
 const water=plan.water;
 if(!water)throw Error('Create a water inventory before scheduling meal water.');
 const clean=water.containers?.find(c=>c.kind==='clean');
 if(!clean)throw Error('Add a clean-water container before scheduling cooking water.');
 const report=summarizeMealWater(plan,projection,dayIds);
 const events=[...(water.events??[])];
 let count=0;
 for(const row of report.days){
   if(row.unscheduledLiters<0.001)continue;
   let remaining=row.unscheduledLiters;
   let position=Math.max(0,...events.filter(e=>e.dayId===row.dayId).map(e=>e.position));
   while(remaining>0.0005){
     if(events.length>=2000||position>=9999)throw Error('Too many water events or positions for this day.');
     const liters=Math.round(Math.min(100,remaining)*1000)/1000;
     events.push({id:newId(),dayId:row.dayId,position:++position,kind:'consume',liters,
       containerId:clean.id,purpose:'cooking',note:'Meal preparation water from active menu; review timing and container.'});
     remaining=Math.round((remaining-liters)*1000)/1000;
     count++;
   }
 }
 return count?{...plan,water:{...water,events}}:plan;
}

