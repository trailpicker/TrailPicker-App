/** Meal-owned quantities are planning inputs, not verified resource needs.
 * Derived transactions exist only in report snapshots and are never saved. */
import {mealServingCount,scheduledMeals,type FoodPlan,type MealEvent} from './food-plan';
import {recordedFuelAmount} from './fuel-planning';
import type {FuelPlan,FuelEvent} from './fuel-system';
import type {ResupplyLedgerStop} from './resupply-ledger';
const round=(n:number)=>Number(n.toFixed(3));
export function mealWaterQuantity(plan:FoodPlan,meal:MealEvent):number|null {
 return meal.waterLiters===undefined?null:round(meal.waterLiters*(meal.portionMode==='per-person'?mealServingCount(plan,meal):1));
}
export function mealFuelCoverage(plan:FoodPlan,meal:MealEvent):'linked'|'daily'|'meal'|'separate' {
 if(plan.fuelPlan?.events?.some(e=>e.kind==='consume'&&e.mealEventId===meal.id))return 'linked';
 if(!meal.fuelFromMeal)return 'separate';
 if(plan.fuelPlan?.days.some(d=>d.dayId===meal.dayId&&d.gramsUsed!=null))return 'daily';
 return 'meal';
}
/** Keep recorded order intact; insert each meal before the first later route event.
 * Same-stop receipts and explicit uses precede the meal; unplaced meals go last.
 * A legacy daily total still owns its day; linked uses still own their meal. */
export function withMealFuel(fuel:FuelPlan,plan:FoodPlan,dayIds:readonly string[],route:readonly ResupplyLedgerStop[],ranks?:ReadonlyMap<string,ReadonlyMap<string,number>>):FuelPlan {
 const active=(plan.mealEvents??[]).filter(m=>dayIds.includes(m.dayId)&&mealFuelCoverage(plan,m)==='meal');
 const water=(plan.water?.events??[]).filter(w=>dayIds.includes(w.dayId)&&w.kind==='treat'&&w.treatmentMethod==='boil'&&w.treatmentFuelGrams!==undefined&&!fuel.days.some(d=>d.dayId===w.dayId&&d.gramsUsed!=null));
 if(!active.length&&!water.length)return fuel;
 const originals=fuel.events??[];
 const used=new Set(originals.map(e=>e.id));
 const events:FuelEvent[]=[];
 for(const dayId of dayIds){
  const native=originals.filter(e=>e.dayId===dayId).sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id));
  const rank=ranks?.get(dayId)??new Map(route.filter(p=>p.dayId===dayId).map((p,i)=>[p.id,i*4]));
  const end=rank.size*4+4;
  const position=(e:FuelEvent)=>{const p=rank.get(e.afterWaypointId??e.waypointId??'');return p===undefined?end:p+(e.afterWaypointId?2.5:1);};
  function make(prefix:string,owner:string,grams:number|null,anchor:{waypointId?:string;afterWaypointId?:string},extra:Partial<FuelEvent>):FuelEvent {
   let id=`${prefix}:${owner}`;while(used.has(id))id+=':derived';used.add(id);
   return {id,dayId,order:0,kind:'consume',supplyId:'auto',grams,...anchor,...extra};
  }
  const pending=[...active.filter(m=>m.dayId===dayId).map(m=>({rank:rank.has(m.stopId??'')?rank.get(m.stopId!)!+2:end,event:make('meal-fuel',m.id,recordedFuelAmount(m.fuelGrams),m.stopId&&rank.has(m.stopId)?{waypointId:m.stopId}:{},{mealEventId:m.id,amountBasis:m.fuelAmountBasis})})),
   ...water.filter(w=>w.dayId===dayId).map(w=>({rank:rank.has(w.afterWaypointId??w.waypointId??'')?rank.get((w.afterWaypointId??w.waypointId)!)!+(w.afterWaypointId?3:1.5):end,event:make('water-fuel',w.id,recordedFuelAmount(w.treatmentFuelGrams),w.afterWaypointId?{afterWaypointId:w.afterWaypointId}:w.waypointId?{waypointId:w.waypointId}:{},{waterEventId:w.id,amountBasis:w.treatmentFuelAmountBasis})}))].sort((a,b)=>a.rank-b.rank||a.event.id.localeCompare(b.event.id));
  if(!pending.length){events.push(...native);continue;}
  const rows:FuelEvent[]=[];
  for(const e of native){while(pending.length&&pending[0].rank<position(e))rows.push(pending.shift()!.event);rows.push(e);}
  for(const p of pending)rows.push(p.event);
  events.push(...rows.map((e,i)=>({...e,order:i+1})));
 }
 return {...fuel,events:[...events,...originals.filter(e=>!dayIds.includes(e.dayId))]};
}
/** Legacy fuel consumption remains a standalone debit if its meal is removed.
 * Remove only now-orphaned advisory budgets and detach now-orphaned event links. */
export function detachRemovedMealFuel(plan:FoodPlan):FoodPlan {
 const fuel=plan.fuelPlan;if(!fuel)return plan;
 const ids=new Set((plan.mealEvents??[]).map(m=>m.id));
 return {...plan,fuelPlan:{...fuel,...(fuel.mealBudgets?{mealBudgets:fuel.mealBudgets.filter(b=>ids.has(b.mealEventId))}:{}),...(fuel.events?{events:fuel.events.map(e=>e.mealEventId&&!ids.has(e.mealEventId)?{...e,mealEventId:undefined}:e)}:{})}};
}

/** Planned food mass excludes packaging and is independent of fulfillment. */
export function plannedFoodMass(plan:FoodPlan,dayId:string,mealId?:string):number|null {
 const meals=(plan.mealEvents??[]).filter(m=>m.dayId===dayId&&(!mealId||m.id===mealId));
 const items=scheduledMeals(plan).filter(m=>m.dayId===dayId&&(!mealId||m.eventId===mealId));
 if(meals.some(m=>!items.some(i=>i.eventId===m.id)))return null;
 let total=0;for(const i of items){const food=plan.foods.find(f=>f.id===i.foodId);if(food?.gramsPerUnit==null)return null;total+=food.gramsPerUnit*i.units;}
 return round(total);
}
