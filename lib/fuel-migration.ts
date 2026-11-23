/** One-time explicit conversion of legacy fuel totals into separately tracked supplies.
 * Legacy resupply additions are moved rather than counted a second time.
 */
import type { FoodPlan } from "./food-plan";
import type { FuelPlan, FuelSupply } from "./fuel-system";

type ResupplyStop = { id:string; kind:string; dayId?:string|null; name?:string|null };
export function activateFuelSupplies(plan:FoodPlan,dayIds:readonly string[],stops:readonly ResupplyStop[],makeId:()=>string):FoodPlan {
  if(plan.fuelPlan)return plan;
  const byStop=new Map(stops.filter(s=>s.kind==="resupply").map(s=>[s.id,s]));
  const supplies:FuelSupply[]=[];
  if(plan.settings.startingFuelGrams>0) supplies.push({id:makeId(),name:"Starting fuel (legacy)",
    fuelType:"other",containerType:"other",capacityGrams:null,startingGrams:plan.settings.startingFuelGrams,
    tareGrams:null,countContainerInPack:false,notes:"Imported quantity only. Set a fuel type and container separately."});
  for(const resupply of plan.resupplies){
    if(resupply.fuelGrams<=0)continue;
    const stop=byStop.get(resupply.waypointId);
    if(!stop?.dayId||!dayIds.includes(stop.dayId))throw new Error("Assign existing fuel resupply stops to itinerary days before switching fuel mode.");
    supplies.push({id:makeId(),name:`Fuel resupply: ${stop.name||"stop"}`,fuelType:"other",containerType:"other",
      capacityGrams:null,startingGrams:resupply.fuelGrams,tareGrams:null,countContainerInPack:false,
      availableDayId:stop.dayId,notes:"Imported from legacy resupply. Available at the start of this day."});
  }
  const recorded=new Map((plan.fuelDays??[]).map(d=>[d.dayId,d.gramsUsed]));
  const fuelPlan:FuelPlan={mode:"supplies",version:1,supplies,days:dayIds.map(dayId=>({dayId,gramsUsed:recorded.get(dayId)??null})),
    reserveGrams:0,countContentsInPack:plan.settings.countFuelInPack};
  // Preserve only food additions in the legacy resupply array.
  const resupplies=plan.resupplies.filter(r=>r.foodId&&r.units>0).map(r=>({...r,fuelGrams:0}));
  const {fuelDays:_legacy,...withoutLegacy}=plan;
  void _legacy;
  return {...withoutLegacy,resupplies,settings:{...plan.settings,startingFuelGrams:0,countFuelInPack:false},fuelPlan};
}
