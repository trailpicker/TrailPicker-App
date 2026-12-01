import type {FoodPlan} from './food-plan';
import type {MealFuelRow} from './fuel-meals';
import type {WaterProjection} from './water-system';
const round=(value:number)=>Math.round(value*1000)/1000;
/** Aggregate fulfilled consumption only, not requested volume or estimates. */
export function waterConsumptionByDay(plan:FoodPlan,projection:WaterProjection,dayId:string){
 const balances=new Map((projection.eventBalances??[]).map(row=>[row.id,row]));
 const all=plan.water?.events?.filter(event=>event.dayId===dayId)??[];
 const byParticipant=new Map<string,number>();let shared=0,total=0;
 for(const event of all){if(event.kind!=='consume')continue;const amount=balances.get(event.id)?.fulfilledLiters??0;total+=amount;if(event.participantId&&amount>0)byParticipant.set(event.participantId,(byParticipant.get(event.participantId)??0)+amount);else shared+=amount;}
 return {eventCount:all.length,totalLiters:round(total),sharedLiters:round(shared),participants:[...byParticipant].map(([participantId,liters])=>({participantId,liters:round(liters)}))};
}

/** Include only meals that actually have a cooking requirement, budget or linked use. */
export function mealFuelByDay(plan:FoodPlan,rows:readonly MealFuelRow[],dayId:string){
 const relevant=new Set((plan.mealEvents??[]).filter(meal=>meal.dayId===dayId&&!meal.fuelFromMeal&&(meal.heated||meal.requirements.includes('stove')||plan.fuelPlan?.mealBudgets?.some(b=>b.mealEventId===meal.id)||plan.fuelPlan?.events?.some(e=>e.kind==='consume'&&e.mealEventId===meal.id))).map(meal=>meal.id));
 const selected=rows.filter(row=>row.dayId===dayId&&relevant.has(row.mealEventId));
 return {count:selected.length,knownGrams:round(selected.reduce((sum,row)=>sum+(row.estimatedGrams??0),0)),unknownCount:selected.filter(row=>row.estimatedGrams===null).length};
}


/** UI-only warning model. Preserve the canonical projection and all uncertainty reasons. */
export function dailyWaterWarning(report:import('./consumables-report').ConsumablesReport<import('./trip-planner').Waypoint>,dayId:string){
 const reasons=report.sources.waterUncertainty.get(dayId)??[];
 const amount=report.sources.water.days.find(day=>day.dayId===dayId)?.shortfallLiters??0;
 if(amount<=0&&!reasons.length)return null;
 const locations=new Set<string>();
 const events=new Map((report.sources.waterPlan?.events??[]).map(event=>[event.id,event]));
 for(const balance of report.sources.water.eventBalances??[]){
  if(balance.dayId!==dayId||balance.kind!=='consume'||balance.shortfallLiters<=0)continue;
  const event=events.get(balance.id);if(!event)continue;
  const from=report.route.find(point=>point.id===(event.afterWaypointId??event.waypointId));
  if(!from)continue;
  const destination=event.automatic?.destinationId?report.route.find(point=>point.id===event.automatic?.destinationId):undefined;
  locations.add(destination?`${from.name} → ${destination.name}`:event.afterWaypointId?`After ${from.name}`:from.name);
 }
 const concise=new Map<string,{title:string;detail:string}>();
 for(const reason of reasons){
  let title='Other uncertainty',detail=reason;
  if(reason.startsWith('Unplaced water events')||reason.startsWith('Unplaced water receipts')){title='Unplaced water events';detail='Water events without a location are projected at day end; actual balances may differ.';}
  else if(reason.startsWith('Projected refills depend')){title='Uncertain refill availability';detail='Some planned refills depend on assumed, seasonal or unverified water sources.';}
  else if(reason.startsWith('Choose a drinking-water estimate')){title='Drinking estimate missing';detail='Set a drinking-water planning estimate to complete the projection.';}
  else if(reason.startsWith('Saved daily distance is not mapped')){title='Unmapped daily distance';detail='Estimated drinking water is assigned to the end of the day.';}
  else if(reason.startsWith('Route distance')){title='Incomplete route distance';detail=reason;}
  else if(reason.startsWith('One or more meals')){title='Meal water unspecified';detail='Enter meal water requirements to complete the projection.';}
  else if(reason.startsWith('One or more water receipts')){title='Unknown refill quantities';detail='One or more water receipts have unknown amounts.';}
  concise.set(JSON.stringify([title,detail]),{title,detail});
 }
 return {title:amount>0?(reasons.length?'Possible water shortage':'Water shortage'):'Water balance uncertain',amount:amount>0?amount:null,summary:amount>0?'Review planned refills and water availability.':'Some water balances depend on incomplete or uncertain information.',reasons:[...concise.values()],locations:[...locations]};
}

/** Partition canonical ledger consumption by owner; never add advisory budgets or receipts. */
export function dailyFuelUse(plan:FoodPlan,events:readonly import('./unified-consumables').UnifiedEvent[],dayId:string){
 const native=new Map((plan.fuelPlan?.events??[]).map(e=>[e.id,e]));
 const buckets={meal:{known:0,unknown:0,estimated:0,count:0},water:{known:0,unknown:0,estimated:0,count:0},additional:{known:0,unknown:0,estimated:0,count:0},legacy:{known:0,unknown:0,estimated:0,count:0}};
 for(const e of events){
  if(e.dayId!==dayId||e.category!=='fuel'||!['meal-fuel','water-fuel','fuel-event','fuel-day'].includes(e.origin)||!['consume','unknown'].includes(e.kind))continue;
  const owner=e.origin==='fuel-day'?'legacy':e.origin==='water-fuel'?'water':e.origin==='meal-fuel'||native.get(e.sourceId)?.mealEventId?'meal':'additional';
  const b=buckets[owner];b.count++;
  if(e.requested==null)b.unknown++;else {b.known=round(b.known+e.requested);if(e.amountBasis==='estimate')b.estimated++;}
 }
 const selected=Object.values(buckets);
 const known=round(selected.reduce((n,b)=>n+b.known,0));
 const unknown=selected.reduce((n,b)=>n+b.unknown,0);
 const estimated=selected.some(b=>b.estimated>0);
 return {buckets,known,unknown,estimated,legacy:plan.fuelPlan?.days.some(d=>d.dayId===dayId&&d.gramsUsed!=null)??false};
}
