/** Owner-only findings from the canonical water ledger and route estimates.
 * Estimated demand is deducted only in the derived forecast; no source is certified.
 */
import type { Finding, FindingLevel } from './pack-intelligence';
import type { ConsumablesReport } from './consumables-report';
import type { Waypoint } from './trip-planner';
import { forecastWaterReliability, isAssumedWaterReliability, type ResourceSettings } from './trip-resources';
import { waterNotice } from './water-assessment-view';
import { auditWaterItinerary } from './water-itinerary';
import { refillTreatmentNotice,refillTreatmentNotices } from './water-system';

const liters=(n:number)=>`${Number(n.toFixed(3))} L`;
const hash=(value:string)=>{let h=2166136261;for(const c of value)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(36);};
export function waterCompatibilityFindings(report:ConsumablesReport<Waypoint>,settings:ResourceSettings,people:number,_paceKmh:number):Finding[]{
 // Distance-based demand intentionally does not depend on walking pace.
 void _paceKmh;
 const findings:Finding[]=[];
 const {route,dayIds}=report;
 const {waterPlan:water,water:projection,linked}=report.sources;
 const participants=Number.isFinite(people)&&people>=1?Math.min(100,Math.floor(people)):1;
 const routeBasis=`Saved route measurements and planning assumptions (${participants} participant(s), ${settings.automaticDrinking===false?"manual drinking plan":settings.rateLpkm===null?"drinking rate not set":`${settings.rateLpkm} L/km per person`}, ${water?.reserveLiters??0} L reserve). Estimates do not establish sufficient supply.`;
 const ledgerBasis='Recorded water plan and projected ledger, including linked resupply receipts. Availability and treatment must be verified independently.';
 const add=(code:string,identity:string,level:FindingLevel,title:string,detail:string,action:string,basis:string,destination:'route'|'consumables'='route')=>findings.push({id:`water-${code}-${hash(identity)}`,section:'compatibility',level,title,detail,action,basis,itemIds:[],destination});
 const routeAction='Review the named stops and scheduled refills in Route & itinerary → Consumables.';
 if(water&&dayIds.length){
  const audit=auditWaterItinerary(report.plan.water??water,dayIds,route);
  const automation=report.sources.automation;
  if(automation){
   for(const day of automation.days)if(day.incomplete)add('auto-incomplete',day.dayId,'unknown','Water · Incomplete consumption estimate',`Day ${dayIds.indexOf(day.dayId)+1}: ${day.warnings.join(' ')}`,routeAction,routeBasis);
   const outcomes=new Map((projection.eventBalances??[]).map(b=>[b.id,b]));
   for(const e of water.events.filter(e=>e.automatic)){
    const b=outcomes.get(e.id);if(!b)continue;
    const destination=route.find(p=>p.id===(e.automatic?.destinationId??e.waypointId));
    const place=destination?.name??`Day ${dayIds.indexOf(e.dayId)+1}`;
    if(b.shortfallLiters>0)add('auto-shortfall',e.id,'review',e.automatic?.kind==='meal'?'Water · Meal water shortage':destination?'Water · May run out before next stop':'Water · Possible daily shortage',`${place}: ${liters(b.shortfallLiters)} estimated shortage. ${e.automatic?.label??''}.`,routeAction,routeBasis);
    else if(b.cleanAfterLiters<(water.reserveLiters??0)-0.0005)add('auto-reserve',e.id,'review','Water · Below planned reserve',`${place}: ${liters(b.cleanAfterLiters)} estimated clean water remaining.`,routeAction,routeBasis);
   }
  }
  if(audit.reorderedCount>0)add('event-order','route','review','Water · Event order differs from route',`${audit.reorderedCount} linked event position(s) differ from itinerary stop order.`,routeAction,ledgerBasis);
  const byId=new Map(route.map(p=>[p.id,p]));
  const balances=new Map((projection.eventBalances??[]).map(b=>[b.id,b]));
  // Check ALL scheduled events, including the first or unplaced stop. Do not rely on interval endpoints alone.
  const refills=new Map<string,typeof water.events>();
  for(const e of water.events??[])if(e.kind==='refill'){
   const point=e.waypointId?byId.get(e.waypointId):undefined;
   if(point&&point.dayId===e.dayId&&['water','resupply'].includes(point.kind)){
    const group=refills.get(point.id)??[];group.push(e);refills.set(point.id,group);
   }else if(!e.waypointId)add('unplaced-refill',e.id,'unknown','Water · Refill has no mapped source',`Day ${dayIds.indexOf(e.dayId)+1>0?dayIds.indexOf(e.dayId)+1:'unknown'}: a refill has no mapped source and cannot divide route requirements.`,routeAction,ledgerBasis);
  }
  for(const [id,events] of refills){
   const p=byId.get(id)!;const quality=forecastWaterReliability(p.resource);
   if(quality==='unavailable')add('source',id,'review','Water · Scheduled source marked unavailable',`${p.name}: the saved source annotation marks this scheduled refill unavailable. No water is credited.`,routeAction,ledgerBasis);
   else if(p.kind==='water'&&isAssumedWaterReliability(p.resource))add('source',id,'unknown','Water · Likely year-round water source',`${p.name}: OpenStreetMap suggests this source flows year-round. Current availability has not been verified.`,routeAction,ledgerBasis);
   else if(p.kind==='water'&&quality!=='reliable')add('source',id,'unknown',quality==='seasonal'?'Water · Seasonal refill source':'Water · Refill availability unverified',`${p.name}: scheduled refill availability is ${quality==='seasonal'?'seasonal':'unverified'}.`,routeAction,ledgerBasis);
   if(quality!=='unavailable'){
    const notices=events.map(refillTreatmentNotice);
    if(notices.includes(refillTreatmentNotices.missing))add('source-treatment',id,'review',`Water · ${refillTreatmentNotices.missing.title}`,`${p.name}: ${refillTreatmentNotices.missing.detail}`,routeAction,ledgerBasis);
   }
   const outcomes=events.map(e=>balances.get(e.id));
   if(outcomes.some(b=>!b))add('refill-unknown',id,'unknown','Water · Refill outcome incomplete',`${p.name}: at least one scheduled refill has no calculated ledger outcome.`,routeAction,ledgerBasis);
   else {const requested=outcomes.reduce((n,b)=>n+(b?.requestedLiters??0),0),fulfilled=outcomes.reduce((n,b)=>n+(b?.fulfilledLiters??0),0);if(quality!=='unavailable'&&requested-fulfilled>0.0005)add('refill-gap',id,'review','Water · Refill not fully fulfilled',`${p.name}: ${liters(requested)} requested, ${liters(fulfilled)} fulfilled in the ledger.`,routeAction,ledgerBasis);}
  }
  for(const d of projection.days){const day=`Day ${dayIds.indexOf(d.dayId)+1}`;
   const conditional=report.sources.waterUncertainty.has(d.dayId);
   if(d.shortfallLiters>0)add('ledger-shortfall',d.dayId,'review',conditional?'Water · Possible daily shortage':'Water · Recorded ledger shortfall',conditional?`${day}: ${liters(d.shortfallLiters)} may be unfulfilled in the current projection. Actual availability depends on event timing and complete route information.`:`${day}: ${liters(d.shortfallLiters)} of requested water operations are unfulfilled in the ledger.`,routeAction,ledgerBasis);
   if(d.reserveGapLiters>0)add('reserve',d.dayId,'review','Water · Recorded reserve gap',`${day}: clean end-of-day water is ${liters(d.reserveGapLiters)} below the recorded reserve.`,routeAction,ledgerBasis);
  }
  // Group invalid anchor findings instead of repeating one card per stale reference.
  const anchorWarnings=audit.warnings.filter(w=>!w.includes('position(s) differ'));
  if(anchorWarnings.length)add('anchor-audit','route','review','Water · Linked event references need review',anchorWarnings.map(w=>waterNotice(w,report)).join(' '),routeAction,ledgerBasis);
 }
 const unknownReceipts=linked.receipts.filter(r=>r.category==='water'&&r.requested===null);
 const pickups=new Map((report.plan.resupplyPlan?.events??[]).map(p=>[p.id,p]));
 for(const id of new Set(unknownReceipts.map(r=>r.eventId))){const p=pickups.get(id);const label=p?.waypointId?route.find(s=>s.id===p.waypointId)?.name:undefined;
  add('receipt-unknown',id,'unknown','Water · Linked receipt quantity unknown',`${label??p?.name??'Resupply pickup'}: water receipt quantity is unknown; no volume is credited.`,routeAction,ledgerBasis);
 }
 return findings;
}




