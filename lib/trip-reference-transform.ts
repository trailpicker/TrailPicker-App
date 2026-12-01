/** Shared private trip copy/restore/import/date-change boundary. Day IDs belong to
 * the target build; local resource and waypoint IDs are stable within a plan. */
import {parseLogistics} from './build-validation';
import {remapRouteDays, type DayLink} from './itinerary-links';
import type {Waypoint} from './trip-planner';
import type {FoodPlan} from './food-plan';
import {pruneFuelPlanDays,remapFuelPlanDays} from './fuel-lifecycle';
import {pruneResupplyPlanDays,remapResupplyPlanDays} from './resupply-plan';

const dateKey=(day:DayLink)=>new Date(day.date).toISOString().slice(0,10);
function indexDays(days:readonly DayLink[]){
  const dates=new Map<string,string>(); const ids=new Set<string>(); const seenDates=new Set<string>();
  for(const day of days){
    const date=dateKey(day);
    if(seenDates.has(date)||day.id&&ids.has(day.id))throw Error('Duplicate itinerary date or day identifier.');
    seenDates.add(date);
    if(day.id){ids.add(day.id);dates.set(date,day.id);}
  }
  return {dates,ids};
}
function validate(logistics:unknown,days:readonly DayLink[],points:Waypoint[]|null){
  const dayIds=[...days].sort((a,b)=>dateKey(a).localeCompare(dateKey(b))).flatMap(d=>d.id?[d.id]:[]);
  return parseLogistics(logistics,dayIds,points?.filter(p=>p.kind==='camp').map(p=>p.id)??[],points?.filter(p=>p.kind==='resupply').map(p=>p.id)??[],points??[]);
}

/** Maps gear IDs only when the target actually contains the copied item. Older
 * snapshots did not export item IDs: detach unresolved links rather than guess. */
export function copiedGearIds<T extends {sourceId?:string|null;id:string}>(items:readonly T[]){
  const mapping=new Map<string,string>();
  for(const item of items){if(!item.sourceId)continue;if(mapping.has(item.sourceId))throw Error('Duplicate source gear item identifier.');mapping.set(item.sourceId,item.id);}
  return mapping;
}
function transformFood(plan:FoodPlan, mapping:ReadonlyMap<string,string>, orderedSource:readonly string[], removedStopIds:ReadonlySet<string>, gearIds?:ReadonlyMap<string,string>,preserveRemovedPickups=false):FoodPlan {
  const removed=new Set(orderedSource.filter(id=>!mapping.has(id)));
  const mapDay=(id:string)=>mapping.get(id)??id;
  const keep=<T extends {dayId:string}>(rows:readonly T[])=>rows.filter(r=>mapping.has(r.dayId)).map(r=>({...r,dayId:mapDay(r.dayId)}));
  const keepStop=(id:string|undefined)=>id&&removedStopIds.has(id)?undefined:id;
  const anchors=<T extends {waypointId?:string;afterWaypointId?:string}>(row:T):T=>({...row,waypointId:keepStop(row.waypointId),afterWaypointId:keepStop(row.afterWaypointId)});
  const mealEvents=keep(plan.mealEvents??[]).map(e=>({...e,stopId:keepStop(e.stopId)}));
  const retainedMeals=new Set(mealEvents.map(e=>e.id));
  const repeats=plan.mealRepeats?.flatMap(rule=>{
    if(!retainedMeals.has(rule.sourceEventId))return [];
    const first=orderedSource.indexOf(rule.firstDayId),last=orderedSource.indexOf(rule.lastDayId);
    const days=first>=0&&last>=first?orderedSource.slice(first,last+1).filter(id=>mapping.has(id)):[];
    if(!days.length)return [];
    return [{...rule,firstDayId:mapDay(days[0]),lastDayId:mapDay(days[days.length-1]),skipDayIds:rule.skipDayIds.filter(id=>mapping.has(id)).map(mapDay)}];
  });
  const repeatIds=new Set(repeats?.map(r=>r.id));
  const fuel=plan.fuelPlan?remapFuelPlanDays(removed.size?pruneFuelPlanDays(plan.fuelPlan,removed,retainedMeals):plan.fuelPlan,mapping):undefined;
  const resupply=plan.resupplyPlan?remapResupplyPlanDays(removed.size?(preserveRemovedPickups?{...plan.resupplyPlan,events:plan.resupplyPlan.events.map(e=>removed.has(e.dayId)?{...e,dayId:'',waypointId:undefined}:e)}:pruneResupplyPlanDays(plan.resupplyPlan,removed)):plan.resupplyPlan,mapping):undefined;
  const gear=(id:string|undefined)=>gearIds&&id?gearIds.get(id):id;
  const link=<T extends {linkedGearItemId?:string}>(row:T):T=>({...row,linkedGearItemId:gear(row.linkedGearItemId)});
  const lines=<T extends {fuelLinkedGearItemId?:string}>(rows:readonly T[])=>rows.map(row=>({...row,fuelLinkedGearItemId:gear(row.fuelLinkedGearItemId)}));
  return {...plan,
    meals:keep(plan.meals),
    ...(plan.mealEvents?{mealEvents:mealEvents.map(e=>({...e,repeatKey:e.repeatKey&&repeatIds.has(e.repeatKey)?e.repeatKey:undefined,overrideKey:e.overrideKey&&repeatIds.has(e.overrideKey)?e.overrideKey:undefined}))}:{}),
    ...(repeats?{mealRepeats:repeats}:{}),
    ...(plan.packagingDisposals?{packagingDisposals:keep(plan.packagingDisposals)}:{}),
    // Archives may reference deleted days. Preserve their history, but remap
    // surviving references so undo can restore assignments in a copied trip.
    ...(plan.foodTrash?{foodTrash:plan.foodTrash.map(r=>({...r,meals:r.meals.map(m=>({...m,dayId:mapDay(m.dayId)})),packagingDisposals:r.packagingDisposals.map(p=>({...p,dayId:mapDay(p.dayId)}))}))}:{}),
    ...(plan.water?{water:{...plan.water,containers:plan.water.containers.map(link),events:keep(plan.water.events).map(e=>({...anchors(e),treatmentGearItemId:gear(e.treatmentGearItemId)})),
      ...(plan.water.treatmentSupplies?{treatmentSupplies:plan.water.treatmentSupplies.map(link)}:{}),...(plan.water.filters?{filters:plan.water.filters.map(link)}:{})}}:{}),
    ...(fuel?{fuelPlan:{...fuel,supplies:fuel.supplies.map(link),...(fuel.events?{events:fuel.events.map(anchors)}:{}),...(fuel.stoves?{stoves:fuel.stoves.map(link)}:{})}}:{}),
    ...(resupply?{resupplyPlan:{...resupply,events:resupply.events.map(e=>({...e,waypointId:keepStop(e.waypointId),lines:lines(e.lines)}))}}:{}),
  };
}

/** Source data is validated against source days/stops, then checked again
 * against the target. Missing required references are never guessed. Only a
 * confirmed date change may prune active records; bookings are unassigned. */
export function transformTripReferences(logistics:unknown, points:Waypoint[]|null, sourceDays:DayLink[], targetDays:DayLink[], options:{pruneRemovedDays?:boolean;gearIds?:ReadonlyMap<string,string>;preserveRemovedPickups?:boolean}={}){
  const source=indexDays(sourceDays),target=indexDays(targetDays);
  const mapping=new Map<string,string>();
  for(const [date,id] of source.dates){const next=target.dates.get(date);if(next)mapping.set(id,next);}
  if(!options.pruneRemovedDays&&mapping.size!==source.ids.size)throw Error('A source itinerary day has no matching destination date.');
  const linked=remapRouteDays(points,sourceDays,targetDays);
  const original=validate(logistics,sourceDays,points);
  if(!original)return {...linked,logistics:null};
  const orderedSource=[...sourceDays].sort((a,b)=>dateKey(a).localeCompare(dateKey(b))).flatMap(d=>d.id?[d.id]:[]);
  const removedStopIds=new Set((points??[]).filter(p=>p.dayId&&source.ids.has(p.dayId)&&!mapping.has(p.dayId)).map(p=>p.id));
  const next={...original,
    ...(original.phase6?{phase6:{...original.phase6,bookings:original.phase6.bookings.map(b=>({...b,dayId:mapping.get(b.dayId)??''}))}}:{}),
    ...(original.arrangements?{arrangements:original.arrangements.map(a=>({...a,dayId:mapping.get(a.dayId)??''}))}:{}),
    ...(original.phase7?{phase7:transformFood(original.phase7,mapping,orderedSource,removedStopIds,options.gearIds,options.preserveRemovedPickups)}:{}),
  };
  // JSON serialization removes optional undefined fields, matching persisted data.
  return {...linked,logistics:validate(JSON.parse(JSON.stringify(next)),targetDays,linked.points)};
}



