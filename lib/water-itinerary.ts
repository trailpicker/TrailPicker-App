/** Explicit, reversible-in-editor route-order alignment for user-authored water events.
 * Does NOT infer water sources, change event quantities, or reorder unlinked events relative to one another.
 */
import type {WaterPlan,WaterEvent} from './water-system';
export type RouteAnchor={id:string;name:string;dayId?:string|null;kind:string};
export type ItineraryAudit={anchoredEvents:number;reorderedCount:number;warnings:string[]};

function ordered(plan:WaterPlan, dayId:string):WaterEvent[]{
  return (plan.events??[]).filter(e=>e.dayId===dayId).sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id));
}
function alignOne(entries:WaterEvent[],dayId:string,stops:readonly RouteAnchor[]):WaterEvent[]{
  const indexes=new Map(stops.filter(s=>s.dayId===dayId).map((s,i)=>[s.id,i]));
  const slots=entries.flatMap((e,i)=>e.waypointId&&indexes.has(e.waypointId)?[i]:[]);
  const anchored=slots.map(i=>({entry:entries[i],origin:i})).sort((a,b)=>(indexes.get(a.entry.waypointId!)??0)-(indexes.get(b.entry.waypointId!)??0)||a.origin-b.origin);
  const result=[...entries];
  slots.forEach((slot,i)=>{result[slot]=anchored[i].entry;});
  return result;
}
export function auditWaterItinerary(plan:WaterPlan|undefined,days:readonly string[],stops:readonly RouteAnchor[]):ItineraryAudit {
  if(!plan)return {anchoredEvents:0,reorderedCount:0,warnings:[]};
  const warnings:string[]=[];
  const stopsById=new Map(stops.map(s=>[s.id,s]));
  let anchoredEvents=0,reorderedCount=0;
  for(const dayId of days){
    const before=ordered(plan,dayId),after=alignOne(before,dayId,stops);
    reorderedCount+=before.reduce((n,e,i)=>n+(e.id!==after[i].id?1:0),0);
  }
  for(const event of plan.events??[]){
    if(!event.waypointId)continue;
    const stop=stopsById.get(event.waypointId);
    if(!stop){warnings.push(`Water event ${event.id} references a missing itinerary stop.`);continue;}
    if(stop.dayId!==event.dayId){warnings.push(`Water event ${event.id} links to a stop on another day or an unassigned day.`);continue;}
    if(event.kind==='refill'&&stop.kind!=='water')warnings.push(`Refill ${event.id} links to a stop that is not a water source.`);
    anchoredEvents++;
  }
  if(reorderedCount)warnings.push(`${reorderedCount} linked event position(s) differ from itinerary stop order.`);
  return {anchoredEvents,reorderedCount,warnings};
}
/** The caller must explicitly commit the result. Unknown/mismatched anchors are left untouched. */
export function alignWaterEventsToItinerary(plan:WaterPlan,days:readonly string[],stops:readonly RouteAnchor[]):WaterPlan{
  if(!plan)return plan;
  const positions=new Map<string,number>();
  for(const dayId of days){
    const before=ordered(plan,dayId),after=alignOne(before,dayId,stops);
    if(after.some((event,i)=>event.id!==before[i].id))after.forEach((event,i)=>positions.set(event.id,i+1));
  }
  if(!positions.size)return plan;
  return {...plan,events:(plan.events??[]).map(e=>positions.has(e.id)?{...e,position:positions.get(e.id)!}:e)};
}

export type WaterStopBalance={stopId:string;dayId:string;eventCount:number;cleanAfterLiters:number;
 untreatedAfterLiters:number;lastEventId:string};
/** After the last recorded event attached to each stop, in chronological ledger order.
 * Events without stop links cannot be geographically placed; this is not a
 * continuous route-time forecast, and missing/zero-fulfillment events stay visible.
 */
export function summarizeWaterStopBalances(plan:WaterPlan|undefined,projection:{eventBalances?:readonly {id:string;cleanAfterLiters:number;untreatedAfterLiters:number}[]}):WaterStopBalance[]{
 if(!plan)return [];
 const events=new Map((plan.events??[]).map(e=>[e.id,e]));
 const byStop=new Map<string,WaterStopBalance>();
 for(const balance of projection.eventBalances??[]){
  const event=events.get(balance.id);
  if(!event?.waypointId)continue;
  const existing=byStop.get(event.waypointId);
  byStop.set(event.waypointId,{stopId:event.waypointId,dayId:event.dayId,
   eventCount:(existing?.eventCount??0)+1,cleanAfterLiters:balance.cleanAfterLiters,
   untreatedAfterLiters:balance.untreatedAfterLiters,lastEventId:event.id});
 }
 return [...byStop.values()];
}

