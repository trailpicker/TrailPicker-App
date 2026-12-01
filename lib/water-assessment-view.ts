/** Presentation adapter for existing route and ledger engines. No inventory mutations or independent ledger replay. */
import type { ConsumablesReport } from './consumables-report';
import type { Waypoint } from './trip-planner';
import { summarizeWaterStopBalances } from './water-itinerary';

export function waterStopSummaries(report:ConsumablesReport<Waypoint>) {
 const {route}=report,water=report.sources.waterPlan,projection=report.sources.water;
 const positions=new Map(route.map((p,i)=>[p.id,i]));
 const stopBalances=new Map(summarizeWaterStopBalances(water,projection).map(b=>[b.stopId,b]));
 const eventBalances=new Map((projection.eventBalances??[]).map(b=>[b.id,b]));
 const refills=new Map<string,NonNullable<typeof water>['events']>();
 for(const e of water?.events??[])if(e.kind==='refill'&&e.waypointId){const point=route[positions.get(e.waypointId)??-1];if(point?.dayId===e.dayId){const list=refills.get(e.waypointId)??[];list.push(e);refills.set(e.waypointId,list);}}
 const unknownReceipts=new Map<string,number>();
 const pickups=new Map((report.plan.resupplyPlan?.events??[]).map(p=>[p.id,p]));
 for(const receipt of report.sources.linked.receipts)if(receipt.category==='water'&&receipt.requested===null){
  const pickup=pickups.get(receipt.eventId);if(!pickup?.waypointId)continue;
  const point=route[positions.get(pickup.waypointId)??-1];if(point?.dayId===pickup.dayId)unknownReceipts.set(point.id,(unknownReceipts.get(point.id)??0)+1);
 }
 const stops=new Map(route.filter(p=>['water','resupply'].includes(p.kind)).map(p=>{
  const entries=refills.get(p.id)??[];const balance=stopBalances.get(p.id);
  return [p.id,{dayId:p.dayId,count:entries.length,unknownReceipts:unknownReceipts.get(p.id)??0,requested:entries.reduce((n,e)=>n+(eventBalances.get(e.id)?.requestedLiters??e.liters),0),fulfilled:entries.every(e=>eventBalances.has(e.id))?entries.reduce((n,e)=>n+eventBalances.get(e.id)!.fulfilledLiters,0):null,balance:balance?.dayId===p.dayId?balance:undefined,warnings:Array.from(new Set(entries.flatMap(e=>eventBalances.get(e.id)?.warnings??[])))}] as const;
 }));
 return stops;
}

/** Replace internal IDs in user-facing warning text without changing source records. */
export function waterNotice(warning:string,report:ConsumablesReport<Waypoint>):string {
 let text=warning;
 const water=report.sources.waterPlan;
 for(const e of water?.events??[]){
  const stop=report.route.find(p=>p.id===(e.waypointId??e.afterWaypointId));
  const container=water?.containers.find(c=>c.id===e.containerId);
  const name=stop?`${e.afterWaypointId?'after ':''}${stop.name}`:container?.name??'unplaced event';
  for(const prefix of ["Water event ","Refill ","Treatment ","Event ","event ","refill "])text=text.split(prefix+e.id).join(prefix+`(${name})`);
 }
 return text;
}


/** Read the canonical ledger at arrival, before stop events. No demand replay.
 * Unknown quantities remain hidden. Opt in to conditional source projections
 * only when the caller explicitly labels their dependency. */
export function waterArrivalBalances(report:ConsumablesReport<Waypoint>,includeConditional=false){
 const result=new Map<string,Map<string,number|null>>();
 const {automation,waterPlan,water,uncertaintyRanks,nonSourceRanks}=report.sources;
 if(!automation||!waterPlan)return result;
 const byId=new Map(waterPlan.events.map(event=>[event.id,event]));

 for(const day of automation.days){
  const rank=automation.ranks.get(day.dayId)!;
  const projection=water.days.find(d=>d.dayId===day.dayId);
  const rows=(water.eventBalances??[]).filter(b=>b.dayId===day.dayId);
  const firstUncertain=(includeConditional?nonSourceRanks:uncertaintyRanks).get(day.dayId)??Infinity;
  let clean=projection?.cleanStartLiters??rows[0]?.cleanBeforeLiters??projection?.cleanEndLiters??null;
  let index=0;
  const arrivals=new Map<string,number|null>();
  for(const [stopId,position] of rank){
   while(index<rows.length){
    const row=rows[index],event=byId.get(row.id);
    const anchor=event?.afterWaypointId??event?.waypointId;
    const at=anchor?rank.get(anchor):undefined;
    if(at===undefined||at>=position)break;
    clean=row.cleanAfterLiters;index++;
   }
   arrivals.set(stopId,!projection||position>=firstUncertain?null:clean);
  }
  result.set(day.dayId,arrivals);
 }
 return result;
}
