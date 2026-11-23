/** Route advisory built from measured route legs and the chronological water ledger.
 * No inferred source is treated as safe or guaranteed. No estimated demand is written as consumption.
 */
import type { WaterPlan, WaterProjection } from "./water-system";

export type WaterRouteStop = {
  id: string; name: string; kind: string;
  resource?: { refillConfirmed?: boolean; waterReliability?: string };
};
export type WaterRouteStep = {
  fromId: string; toId: string; movingHours: number | null; distanceKm: number | null;
};
export type WaterRouteInterval = {
  fromId: string; toId: string; fromName: string; toName: string;
  movingHours: number | null; distanceKm: number | null;
  requiredLiters: number | null; capacityGapLiters: number | null;
  startingCleanGapLiters: number | null;
  refillRequestedLiters: number; refillFulfilledLiters: number;
  refillSourceStatus: "not-scheduled" | "scheduled-confirmed" | "scheduled-unverified" | "scheduled-unavailable";
  warnings: string[];
};
export type WaterRouteReport = { intervals: WaterRouteInterval[]; unmatchedRefillEvents: number; unknownIntervals: number; overCapacityIntervals: number };
const round=(value:number)=>Math.round((value+Number.EPSILON)*1000)/1000;

/** Each input step is an adjacent pair of existing route waypoints.
 * Segments break only at water stops with EXPLICIT linked refill events, not at every marked source.
 * Event order remains a separate planning assumption; only the first departure's known starting
 * clean water is compared, and only when no scheduled refill exists at its starting waypoint.
 */
export function analyzeScheduledWaterRoute(
  stops: readonly WaterRouteStop[], steps: readonly WaterRouteStep[], plan: WaterPlan|undefined,
  projection: WaterProjection, participants: number, rateLphPerPerson: number,
): WaterRouteReport {
  const none:WaterRouteReport={intervals:[],unmatchedRefillEvents:0,unknownIntervals:0,overCapacityIntervals:0};
  if (!plan || stops.length<2 || !steps.length) return none;
  const people=Number.isSafeInteger(participants)&&participants>=1&&participants<=100?participants:1;
  const rate=Number.isFinite(rateLphPerPerson)&&rateLphPerPerson>=.1&&rateLphPerPerson<=3?rateLphPerPerson:.6;
  const byId=new Map(stops.map(s=>[s.id,s]));
  const refillEvents=(plan.events??[]).filter(e=>e.kind==="refill"&&e.waypointId);
  const refills=new Map<string,typeof refillEvents>();
  const balances=new Map((projection.eventBalances??[]).map(b=>[b.id,b]));
  for(const event of refillEvents){
    const id=event.waypointId!;
    const existing=refills.get(id)??[];
    existing.push(event);refills.set(id,existing);
  }
  const linkedRouteIds=new Set(steps.map(s=>s.toId).concat(steps[0].fromId));
  const unmatched=refillEvents.filter(e=>!linkedRouteIds.has(e.waypointId!)).length;
  const firstStop=byId.get(steps[0].fromId);
  let fromId=steps[0].fromId, hours=0, distance=0, incomplete=false;
  const intervals:WaterRouteInterval[]=[];
  const capacity=projection.capacityLiters??0;
  const reserve=plan.reserveLiters??0;
  const startingClean=round((plan.containers??[]).filter(c=>c.kind==="clean").reduce((n,c)=>n+c.startingLiters,0));
  for(let i=0;i<steps.length;i++){
    const step=steps[i];
    if(i>0 && step.fromId!==steps[i-1].toId){
      // Discontinuous step data cannot support a contiguous route assessment.
      return {...none,unmatchedRefillEvents:unmatched};
    }
    if(step.movingHours===null||!Number.isFinite(step.movingHours)||step.movingHours<0||step.distanceKm===null||!Number.isFinite(step.distanceKm)||step.distanceKm<0) incomplete=true;
    else {hours+=step.movingHours;distance+=step.distanceKm;}
    const end=byId.get(step.toId);
    const scheduled=end?.kind==="water"?refills.get(step.toId)??[]:[];
    const final=i===steps.length-1;
    if (!scheduled.length&&!final) continue;
    const required=incomplete?null:round(hours*people*rate+reserve);
    const capacityGap=required===null?null:round(Math.max(0,required-capacity));
    const initialGap=intervals.length===0&&!refills.has(firstStop?.id??"")&&required!==null
      ?round(Math.max(0,required-startingClean)):null;
    const quality=end?.resource?.waterReliability;
    const status:WaterRouteInterval["refillSourceStatus"]=!scheduled.length?"not-scheduled"
      :quality==="unavailable"?"scheduled-unavailable"
      :end?.resource?.refillConfirmed?"scheduled-confirmed":"scheduled-unverified";
    const requested=round(scheduled.reduce((n,e)=>n+e.liters,0));
    const fulfilled=round(scheduled.reduce((n,e)=>n+(balances.get(e.id)?.fulfilledLiters??0),0));
    const warnings:string[]=[];
    if(incomplete)warnings.push("Route length or moving time is incomplete; water requirement is unknown.");
    if(capacityGap!==null&&capacityGap>0)warnings.push("Estimated group requirement exceeds total container capacity.");
    if(initialGap!==null&&initialGap>0)warnings.push("Initial clean water is below this estimated requirement, before any route refill.");
    if(status==="scheduled-unavailable") warnings.push("A scheduled refill relies on a source marked unavailable.");
    if(status==="scheduled-unverified") warnings.push("A scheduled refill relies on an unconfirmed water source.");
    if(quality==="seasonal"&&scheduled.length) warnings.push("This scheduled water source is seasonal.");
    if(scheduled.length&&fulfilled<requested-1e-9)warnings.push("The chronological ledger cannot fulfill all scheduled refill volume.");
    intervals.push({fromId,toId:step.toId,fromName:byId.get(fromId)?.name??"Unknown stop",
      toName:end?.name??"Unknown stop",movingHours:incomplete?null:round(hours),
      distanceKm:incomplete?null:round(distance),requiredLiters:required,
      capacityGapLiters:capacityGap,startingCleanGapLiters:initialGap,
      refillRequestedLiters:requested,refillFulfilledLiters:fulfilled,refillSourceStatus:status,warnings});
    fromId=step.toId;hours=0;distance=0;incomplete=false;
  }
  return {intervals,unmatchedRefillEvents:unmatched,unknownIntervals:intervals.filter(i=>i.requiredLiters===null).length,
    overCapacityIntervals:intervals.filter(i=>(i.capacityGapLiters??0)>0).length};
}

