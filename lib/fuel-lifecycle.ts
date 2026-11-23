/** Referential integrity helpers for itinerary day changes, imports and build copies. */
import type { FuelPlan } from './fuel-system';

/** Remove deleted-day entries and arrivals; do not magically move old fuel to trip start. */
export function pruneFuelPlanDays(plan:FuelPlan,removedDayIds:ReadonlySet<string>,retainedMealIds?:ReadonlySet<string>):FuelPlan {
  const retainedEvents=(plan.events??[]).filter(e=>!removedDayIds.has(e.dayId));
  const retainedEventIds=new Set(retainedEvents.map(e=>e.id));
  const supplies=plan.supplies.filter(s=>
    (!s.availableDayId||!removedDayIds.has(s.availableDayId))&&
    (!s.arrivalEventId||retainedEventIds.has(s.arrivalEventId)));
  const supplyIds=new Set(supplies.map(s=>s.id));
  const events=retainedEvents.filter(e=>supplyIds.has(e.supplyId)||(e.kind==='consume'&&e.supplyId==='auto'))
    .map(e=>{
      const updated=e.preferredSupplyId&&!supplyIds.has(e.preferredSupplyId)?{...e,preferredSupplyId:undefined}:e;
      return updated.mealEventId&&retainedMealIds&&!retainedMealIds.has(updated.mealEventId)
        ? {...updated,mealEventId:undefined}:updated;
    });
  const days=plan.days.filter(d=>!removedDayIds.has(d.dayId)).map(d=>
    d.preferredSupplyId&&!supplyIds.has(d.preferredSupplyId)
      ? {dayId:d.dayId,gramsUsed:d.gramsUsed}:d);
  const activeResupplies=new Set(events.filter(e=>e.kind==='resupply').map(e=>e.id));
  const scenarios=plan.scenarios?.map(s=>({
    ...s,
    startingOverrides:s.startingOverrides.filter(o=>supplyIds.has(o.supplyId)),
    omitResupplyEventId:s.omitResupplyEventId&&activeResupplies.has(s.omitResupplyEventId)?s.omitResupplyEventId:undefined,
    moveResupply:s.moveResupply&&activeResupplies.has(s.moveResupply.eventId)&&!removedDayIds.has(s.moveResupply.dayId)?s.moveResupply:undefined,
  }));
  return {...plan,supplies,days,...(plan.events?{events}:{}),
    ...(scenarios?{scenarios}:{}),
    ...(plan.forecastSettings?{forecastSettings:{...plan.forecastSettings,
      days:plan.forecastSettings.days.filter(d=>!removedDayIds.has(d.dayId))}}:{}),
    ...(plan.mealBudgets&&retainedMealIds?{mealBudgets:plan.mealBudgets.filter(b=>retainedMealIds.has(b.mealEventId))}:{})};
}
/** Re-map day references; gear links are stripped when copying into a new Builder. */
export function remapFuelPlanDays(plan:FuelPlan,mapping:ReadonlyMap<string,string>,clearGearLinks=false):FuelPlan {
  return {...plan,
    days:plan.days.map(d=>({...d,dayId:mapping.get(d.dayId)??d.dayId})),
    ...(plan.forecastSettings?{forecastSettings:{...plan.forecastSettings,
      days:plan.forecastSettings.days.map(d=>({...d,dayId:mapping.get(d.dayId)??d.dayId}))}}:{}),
    ...(plan.scenarios?{scenarios:plan.scenarios.map(s=>({...s,
      ...(s.moveResupply?{moveResupply:{...s.moveResupply,
        dayId:mapping.get(s.moveResupply.dayId)??s.moveResupply.dayId}}:{})
    }))}:{}),
    supplies:plan.supplies.map(s=>{
      const copy={...s,...(s.availableDayId?{availableDayId:mapping.get(s.availableDayId)??s.availableDayId}:{})};
      if(clearGearLinks)delete copy.linkedGearItemId;
      return copy;
    }),
    ...(plan.events?{events:plan.events.map(e=>({...e,dayId:mapping.get(e.dayId)??e.dayId}))}:{}),
    ...(plan.stoves?{stoves:plan.stoves.map(stove=>{
      const copy={...stove};if(clearGearLinks)delete copy.linkedGearItemId;return copy;
    })}:{}) ,
  };
}
