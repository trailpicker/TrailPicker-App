/** Date changes preserve day identity by ordinal position, not calendar overlap.
 * Import/duplicate/restore continue to use the strict calendar-based transform. */
import {createHash} from 'node:crypto';
import {parseLogistics} from './build-validation';
import {validatedRoute} from './itinerary-links';
import {transformTripReferences} from './trip-reference-transform';
import {dayTextFields,type PlannerDay} from './trip-planner';
import type {FoodPlan} from './food-plan';

type Day=Pick<PlannerDay,'id'|'date'> & Partial<PlannerDay>;
type Snapshot={days:readonly Day[];routeWaypoints?:unknown;tripLogistics?:unknown};
export type DateImpact={oldDays:number;newDays:number;unassigned:{stops:number;pickups:number;reservations:number};removed:{meals:number;water:number;fuel:number;dayDetails:number;other:number};requiresConfirmation:boolean;token:string};
const key=(d:Date)=>d.toISOString().slice(0,10);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const canonical=(v:unknown):unknown=>v instanceof Date?v.toISOString():Array.isArray(v)?v.map(canonical):record(v)?Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,canonical(v[k])])):v;
/** Repair stale booking references only, not malformed records or other data. */
function repairBookings(raw:unknown,days:ReadonlySet<string>,stops:ReadonlySet<string>,allStops:ReadonlySet<string>){
 if(!record(raw))return raw;
 const repair=(row:unknown,validStops:ReadonlySet<string>)=>record(row)?{...row,
   ...(typeof row.dayId==='string'&&row.dayId&&!days.has(row.dayId)?{dayId:''}:{}),
   ...(typeof row.waypointId==='string'&&row.waypointId&&!validStops.has(row.waypointId)?{waypointId:''}:{}),
 }:row;
 return {...raw,...(record(raw.phase6)&&Array.isArray(raw.phase6.bookings)?{phase6:{...raw.phase6,bookings:raw.phase6.bookings.map(row=>repair(row,stops))}}:{}),...(Array.isArray(raw.arrangements)?{arrangements:raw.arrangements.map(row=>repair(row,allStops))}:{})};
}
const countLost=<T>(before:readonly T[]|undefined,after:readonly T[]|undefined)=>Math.max(0,(before?.length??0)-(after?.length??0));
function mealCount(plan:FoodPlan|undefined){
 const events=plan?.mealEvents??[];
 const ids=new Set(events.map(e=>e.id));
 return events.length+new Set((plan?.meals??[]).filter(m=>!m.eventId||!ids.has(m.eventId)).map(m=>`${m.dayId}:${m.slot}`)).size;
}
export function planTripDateChange(snapshot:Snapshot,range:readonly Date[]){
 const old=[...snapshot.days].sort((a,b)=>+new Date(a.date)-+new Date(b.date));
 const retained=old.slice(0,range.length),removedDays=old.slice(range.length),removedIds=new Set(removedDays.map(d=>d.id));
 const points=validatedRoute(snapshot.routeWaypoints);
 const days=old.map(d=>d.id),camps=points?.filter(p=>p.kind==='camp').map(p=>p.id)??[];
 const raw=repairBookings(snapshot.tripLogistics,new Set(days),new Set(camps),new Set(points?.map(p=>p.id)??[]));
 const original=parseLogistics(raw,days,camps,points?.filter(p=>p.kind==='resupply').map(p=>p.id)??[],points??[]);
 // Keep the original calendar keys during transformation: the retained IDs themselves do not change.
 const linked=transformTripReferences(raw,points,old,retained,{pruneRemovedDays:true,preserveRemovedPickups:true});
 const before=original?.phase7,after=linked.logistics?.phase7;
 // Weekday-based rules otherwise regenerate a different set of meals when the new
 // dates reach Meal Planning. Shift their weekday masks with the retained days.
 const shift=retained.length?(Math.round((+range[0]-+new Date(retained[0].date))/86400000)%7+7)%7:0;
 if(after?.mealRepeats)after.mealRepeats=after.mealRepeats.map(rule=>({...rule,weekdays:rule.weekdays.map(d=>(d+shift)%7).sort((a,b)=>a-b),...(removedDays.length&&rule.followTripEnd?{followTripEnd:false,lastDayId:retained[retained.length-1].id}:{})}));
 const reservations=[...(original?.phase6?.bookings??[]),...(original?.arrangements??[])];
 const unassigned={stops:linked.unassignedCount,pickups:(before?.resupplyPlan?.events??[]).filter(e=>removedIds.has(e.dayId)).length,reservations:reservations.filter(e=>removedIds.has(e.dayId)).length};
 const detailFields=[...dayTextFields,'minTemperature','conditions','distanceKm','elevationGainM','elevationLossM','durationMinutes','waterCarryL'] as const;
 const removed={meals:Math.max(0,mealCount(before)-mealCount(after)),water:countLost(before?.water?.events,after?.water?.events),fuel:countLost(before?.fuelPlan?.events,after?.fuelPlan?.events)+countLost(before?.fuelPlan?.days.filter(d=>d.gramsUsed!==null||!!d.preferredSupplyId),after?.fuelPlan?.days.filter(d=>d.gramsUsed!==null||!!d.preferredSupplyId)),dayDetails:removedDays.filter(d=>detailFields.some(k=>d[k]!=null&&d[k]!=='' )).length,other:countLost(before?.packagingDisposals,after?.packagingDisposals)+countLost(before?.fuelPlan?.supplies,after?.fuelPlan?.supplies)+countLost(before?.fuelPlan?.forecastSettings?.days,after?.fuelPlan?.forecastSettings?.days)+(before?.mealRepeats??[]).filter(r=>!after?.mealRepeats?.some(a=>a.id===r.id&&a.lastDayId===r.lastDayId&&a.followTripEnd===r.followTripEnd)).length+countLost(before?.fuelPlan?.mealBudgets,after?.fuelPlan?.mealBudgets)};
 const requiresConfirmation=removedDays.length>0&&[...Object.values(unassigned),...Object.values(removed)].some(n=>n>0);
 const token=createHash('sha256').update(JSON.stringify(canonical([old,snapshot.routeWaypoints,snapshot.tripLogistics,range.map(key)]))).digest('hex');
 const impact:DateImpact={oldDays:old.length,newDays:range.length,unassigned,removed,requiresConfirmation,token};
 return {impact,linked,retained,removedIds:[...removedIds],newDates:range.slice(retained.length),moves:retained.flatMap((d,i)=>key(new Date(d.date))===key(range[i])?[]:[{id:d.id,from:new Date(d.date),to:range[i]}])};
}
/** Unique(buildId,date) must never see a transient duplicate during overlapping shifts. */
export function orderedDateMoves(moves:readonly {id:string;from:Date;to:Date}[]){
 const pending=[...moves],occupied=new Set(pending.map(m=>key(m.from))),result:typeof pending=[];
 while(pending.length){const index=pending.findIndex(m=>!occupied.has(key(m.to)));if(index<0)throw Error('Itinerary date move has a conflicting destination.');const [m]=pending.splice(index,1);occupied.delete(key(m.from));occupied.add(key(m.to));result.push(m);}
 return result;
}


