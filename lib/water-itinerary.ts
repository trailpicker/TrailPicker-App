/** Explicit, reversible-in-editor route-order alignment for user-authored water events.
 * Does NOT infer water sources, change event quantities, or reorder unlinked events relative to one another.
 */
import {normalizeWaterReliability,isAssumedWaterReliability} from "./trip-resources";
import {anchorId,anchorRank} from './itinerary-event-anchor';
import type {WaterPlan,WaterEvent} from './water-system';
export type RouteAnchor={id:string;name:string;dayId?:string|null;kind:string};
export type ItineraryAudit={anchoredEvents:number;reorderedCount:number;warnings:string[]};

function ordered(plan:WaterPlan, dayId:string):WaterEvent[]{
  return (plan.events??[]).filter(e=>e.dayId===dayId).sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id));
}
function alignOne(entries:WaterEvent[],stops:readonly RouteAnchor[]):WaterEvent[]{
  const slots=entries.flatMap((e,i)=>anchorRank(e,stops)!==undefined?[i]:[]);
  const anchored=slots.map(i=>({entry:entries[i],origin:i})).sort((a,b)=>(anchorRank(a.entry,stops)??0)-(anchorRank(b.entry,stops)??0)||a.origin-b.origin);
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
    const before=ordered(plan,dayId),after=alignOne(before,stops);
    reorderedCount+=before.reduce((n,e,i)=>n+(e.id!==after[i].id?1:0),0);
  }
  for(const event of plan.events??[]){
    const id=anchorId(event);if(!id)continue;
    const stop=stopsById.get(id);
    if(!stop){warnings.push(`Water event ${event.id} references a missing itinerary stop.`);continue;}
    if(stop.dayId!==event.dayId){warnings.push(`Water event ${event.id} links to a stop on another day or an unassigned day.`);continue;}
    if(event.kind==='refill'&&!['water','resupply'].includes(stop.kind))warnings.push(`Refill ${event.id} links to a stop that is not a water source.`);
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
    const before=ordered(plan,dayId),after=alignOne(before,stops);
    if(after.some((event,i)=>event.id!==before[i].id))after.forEach((event,i)=>positions.set(event.id,before[i].position));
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



/** A refill is managed at its water waypoint, not by a duplicate schedule editor. */
export function isMappedWaterRefill(event:WaterEvent,stops:readonly RouteAnchor[]):boolean {
  return event.kind==='refill'&&!!event.waypointId&&stops.some(s=>s.id===event.waypointId&&s.kind==='water'&&s.dayId===event.dayId);
}
export function linkedWaterRefills(plan:WaterPlan|undefined,stopId:string,dayId?:string|null):WaterEvent[]{
  if(!dayId)return [];
  return (plan?.events??[]).filter(e=>e.kind==='refill'&&e.waypointId===stopId&&e.dayId===dayId).sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id));
}
export function requestedRefillLiters(plan:WaterPlan|undefined,stopId:string,dayId?:string|null):number{
  return Number(linkedWaterRefills(plan,stopId,dayId).reduce((n,e)=>n+e.liters,0).toFixed(3));
}

/** Route changes are reconciled only on a committed route save. Do not invent
 * water quantities or let deletion of a location silently remove a transaction.
 * An explicit detach keeps the event as an unmapped day event, and resets any
 * source-quality assumption for a refill whose location has been lost.
 */
export function waterRouteImpact(plan:WaterPlan|undefined,days:readonly string[],stops:readonly RouteAnchor[],redirects:Readonly<Record<string,string>>={}):{detachIds:string[];movedIds:string[]}{
  const byId=new Map(stops.map(s=>[s.id,s]));const validDays=new Set(days);
  const detachIds:string[]=[],movedIds:string[]=[];
  for(const event of plan?.events??[]){
    const id=anchorId(event);if(!id)continue;
    const stop=byId.get(id)??byId.get(redirects[id]);
    if(!stop?.dayId||!validDays.has(stop.dayId)||(event.kind==='refill'&&!['water','resupply'].includes(stop.kind))){detachIds.push(event.id);continue;}
    if(stop.dayId!==event.dayId)movedIds.push(event.id);
  }
  return {detachIds,movedIds};
}
export function reconcileWaterRoute(plan:WaterPlan,days:readonly string[],stops:readonly RouteAnchor[],allowedDetachIds:readonly string[]=[],redirects:Readonly<Record<string,string>>={}):WaterPlan{
  const impact=waterRouteImpact(plan,days,stops,redirects);
  const allowed=new Set(allowedDetachIds);
  if(impact.detachIds.some(id=>!allowed.has(id)))throw Error('Water events are linked to stops being removed, unassigned or changed. Resolve them before saving the route.');
  const detached=new Set(impact.detachIds),moved=new Set(impact.movedIds);
  const byId=new Map(stops.map(s=>[s.id,s]));
  let changed=false;
  const events=plan.events.map(e=>{
    const id=anchorId(e);if(!id)return e;
    if(detached.has(e.id)){
      changed=true;
      const {waypointId:_stop,afterWaypointId:_after,...rest}=e;void _stop;void _after;
      return {...rest,...(e.kind==='refill'?{sourceQuality:'unknown' as const}:{})};
    }
    const stop=byId.get(id)??byId.get(redirects[id]);
    if(!stop?.dayId)return e;
    if(stop.dayId===e.dayId&&stop.id===id)return e;
    changed=true;return {...e,dayId:stop.dayId,...(e.afterWaypointId?{afterWaypointId:stop.id}:{waypointId:stop.id})};
  });
  // Incoming events are appended in their previous chronology before aligning
  // the mapped slots. Unmapped events retain their relative order.
  if(moved.size){
    const dayOrder=new Map(days.map((d,i)=>[d,i]));
    const oldOrder=new Map(plan.events.map(e=>[e.id,e]));
    for(const day of days){
      const group=events.filter(e=>e.dayId===day);
      if(!group.some(e=>moved.has(e.id)))continue;
      group.sort((a,b)=>Number(moved.has(a.id))-Number(moved.has(b.id))||
        (dayOrder.get(oldOrder.get(a.id)!.dayId)??0)-(dayOrder.get(oldOrder.get(b.id)!.dayId)??0)||a.position-b.position||a.id.localeCompare(b.id));
      const positions=new Map(group.map((e,i)=>[e.id,i+1]));
      for(let i=0;i<events.length;i++){const position=positions.get(events[i].id);if(position!==undefined&&events[i].position!==position)events[i]={...events[i],position};}
    }
  }
  return alignWaterEventsToItinerary(changed?{...plan,events}:plan,days,stops);
}

/** Reliability is a planning assumption, not a guarantee of availability or potability. */
export function waterAvailabilityLabel(resource?:{waterReliability?:string;refillConfirmed?:boolean;reliabilityOrigin?:string;osmSource?:{basis?:string}}):string {
  if(isAssumedWaterReliability(resource))return "Likely year-round · Auto-detected";
  switch(normalizeWaterReliability(resource?.waterReliability)){
    case 'unavailable':return 'Source unavailable';
    case 'seasonal':return resource?.reliabilityOrigin==='osm'?'Seasonal · Auto-detected':'Seasonal';
    case 'reliable':return resource?.reliabilityOrigin==='osm'?'Reliable · Auto-detected':'Reliable';
    default:return 'Availability unverified';
  }
}

