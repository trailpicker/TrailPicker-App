/** System 7 / v135: read-only, deduplicated, explainable carried-mass projection.
 * Source ledgers own stock. This module NEVER credits inventory or guesses absent masses.
 * Day snapshots come from the existing Food/Water/Fuel/Other forecast projections.
 * Cross-system within-day order remains partial; peak is an upper estimate, not an exact timestamp.
 */
import {projectFoodPlan, type FoodPlan} from './food-plan';
import {normalizeConsumablesTimeline} from './unified-consumables';
import {projectOtherConsumables,projectOtherStartingMass} from './other-consumables';
import {materializeResupplyLedgers, type ResupplyLedgerStop} from './resupply-ledger';
import {projectFuelPlan} from './fuel-system';
import type {PackAnalysis, PackLine} from './pack-analysis';

export const MASS_COMPONENTS=['builder-base','builder-consumables','food-contents','food-packaging',
  'water-contents','fuel-contents','fuel-containers','other-contents','other-packaging','other-waste'] as const;
export type MassComponent=typeof MASS_COMPONENTS[number];
export type MassSnapshot={
  knownGrams:number; incomplete:boolean; missingReasons:string[];
  components:Record<MassComponent,number>;
  /** Corrected carried mass; this is known subtotal only when incomplete is true. */
  completeGrams:number|null;
  /** Difference versus the existing whole-pack source projection, after accounted tare overlap. */
  sourceDifferenceGrams:number;
};
export type MassChange={
  id:string;dayId:string;sourceId:string;source:string;label:string;component:MassComponent|'multiple';
  knownDeltaGrams:number;incomplete:boolean;reason:string;
  pickupId?:string;waypointId?:string;participantId?:string;
};
export type MassDay={
  dayId:string;start:MassSnapshot;end:MassSnapshot;
  /** Estimated upper bound from source projections; NOT precise cross-system peak. */
  peakUpperKnownGrams:number|null;
  changes:MassChange[];
  /** Net known change since previous end (or initial inventory for Day 1). */
  netKnownChangeGrams:number;
  unattributedKnownDeltaGrams:number;
  crossSystemOrderKnown:boolean;warnings:string[];
};
export type MassIssue={code:string;message:string;dayId?:string;itemId?:string};
export type UnifiedMassReport={version:1;days:MassDay[];initial:MassSnapshot;issues:MassIssue[];
  /** Worn gear is intentionally excluded. */
  builderKnownGrams:number;builderUnknownItems:string[];untrackedSystemNotes:string[]};
const round=(n:number)=>Math.round((n+Number.EPSILON)*1000)/1000;
const emptyComponents=():Record<MassComponent,number>=>Object.fromEntries(MASS_COMPONENTS.map(k=>[k,0])) as Record<MassComponent,number>;
const sum=(components:Record<MassComponent,number>)=>round(MASS_COMPONENTS.reduce((n,k)=>n+components[k],0));
const unique=(list:string[])=>[...new Set(list)];
const safe=(n:number)=>Math.max(0,round(n));
const countedGear=(lines:readonly PackLine[])=>new Map(lines.filter(l=>l.quantity>0&&l.weightClass!=='worn').map(l=>[l.id,l]));

/** Builder-covered empty containers are excluded from incremental tare, quantity-aware.
 * Extra linked containers (more than Builder quantity) are NOT silently deducted.
 */
function coveredTare(
  plan:FoodPlan,linkedFuel:NonNullable<FoodPlan['fuelPlan']>|undefined,
  gear:ReadonlyMap<string,PackLine>,fuelAvailable:ReadonlySet<string>
){
  const candidates:{key:string;gearId:string;grams:number|null}[]=[];
  for(const s of plan.otherConsumables?.supplies??[])if(s.countTareInPack&&s.linkedGearItemId&&gear.has(s.linkedGearItemId))
    candidates.push({key:`other:${s.id}`,gearId:s.linkedGearItemId,grams:s.tareGrams});
  for(const s of linkedFuel?.supplies??[])if(fuelAvailable.has(s.id)&&s.countContainerInPack&&s.linkedGearItemId&&gear.has(s.linkedGearItemId))
    candidates.push({key:`fuel:${s.id}`,gearId:s.linkedGearItemId,grams:s.tareGrams});
  candidates.sort((a,b)=>a.key.localeCompare(b.key));
  const used=new Map<string,number>(),covered=new Set<string>();let known=0;
  const missing:string[]=[],overflow:string[]=[];
  for(const c of candidates){
    const assigned=used.get(c.gearId)??0,capacity=gear.get(c.gearId)!.quantity;
    if(assigned>=capacity){overflow.push(c.key);continue;}
    used.set(c.gearId,assigned+1);covered.add(c.key);
    if(c.grams===null)missing.push(c.key);else known+=c.grams;
  }
  return {known:round(known),covered,missing,overflow};
}

/** Reconstruct ONLY whether each fuel container is carried. No fuel quantity replay. */
function fuelAvailabilityByDay(plan:NonNullable<FoodPlan['fuelPlan']>|undefined,dayIds:readonly string[]){
  const available=new Set((plan?.supplies??[]).filter(s=>!s.availableDayId&&!s.arrivalEventId).map(s=>s.id));
  // Only actual successful event transitions change presence. An invalid discard
  // must not remove a container from weight, even when the event was requested.
  const eventResults=plan?new Map((projectFuelPlan(plan,dayIds).eventResults??[]).map(x=>[x.eventId,x])):new Map<string,{warnings:string[]}>();
  const before=new Map<string,Set<string>>(),after=new Map<string,Set<string>>();
  for(const dayId of dayIds){
    for(const s of plan?.supplies??[])if(s.availableDayId===dayId&&!s.arrivalEventId)available.add(s.id);
    before.set(dayId,new Set(available));
    for(const event of [...(plan?.events??[])].filter(e=>e.dayId===dayId).sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id))){
      const failure=(eventResults.get(event.id)?.warnings??[]).some(w=>
        /not linked|already available|unavailable|cannot|still contains|was discarded|not currently carried/i.test(w));
      if(!failure&&event.kind==='resupply')available.add(event.supplyId);
      if(!failure&&event.kind==='discard')available.delete(event.supplyId);
    }
    after.set(dayId,new Set(available));
  }
  return {initial:new Set((plan?.supplies??[]).filter(s=>!s.availableDayId&&!s.arrivalEventId).map(s=>s.id)),before,after};
}

export function projectUnifiedCarriedMass(plan:FoodPlan,dayIds:readonly string[],route:readonly ResupplyLedgerStop[],pack:Pick<PackAnalysis,'baseGrams'|'consumableGrams'|'lines'>):UnifiedMassReport {
  const issues:MassIssue[]=[],timeline=normalizeConsumablesTimeline(plan,dayIds,route);
  const whole=projectFoodPlan(plan,dayIds,route,pack.baseGrams,pack.consumableGrams);
  const linked=materializeResupplyLedgers(plan.resupplyPlan,plan.water,plan.fuelPlan,dayIds,route);
  const fuel=linked.fuel??plan.fuelPlan;
  const fuelReport=fuel?projectFuelPlan(fuel,dayIds):null;
  const fuelAvail=fuelAvailabilityByDay(fuel,dayIds);
  const other=projectOtherConsumables(plan.otherConsumables,dayIds,plan.resupplyPlan?.events??[]);
  const gear=countedGear(pack.lines);
  const builderUnknownItems=pack.lines.filter(l=>l.weightClass!=='worn'&&l.quantity>0&&l.grams===null).map(l=>l.name);
  const foodIndex=new Map(plan.foods.map(f=>[f.id,f]));
  const fuelIndex=new Map((fuel?.supplies??[]).map(s=>[s.id,s]));
  const dayIndex=new Map(dayIds.map((id,i)=>[id,i]));
  const unknownFrom=new Map<string,number>();
  for(const event of timeline.events){
    if(event.delta!==null || event.category==='resupply')continue;
    const idx=dayIndex.get(event.dayId);
    if(idx!==undefined)unknownFrom.set(event.category,Math.min(unknownFrom.get(event.category)??Infinity,idx));
  }
  const untrackedSystemNotes:string[]=[];
  if(!plan.water)untrackedSystemNotes.push('Water has no recorded plan; actual carried water is not known.');
  if(!plan.fuelPlan)untrackedSystemNotes.push('Fuel has no recorded plan; cooking demand is not known.');
  for(const s of [...(plan.otherConsumables?.supplies??[]),...(fuel?.supplies??[])]){
    const id='linkedGearItemId' in s?s.linkedGearItemId:undefined;
    if(id&&!gear.has(id))issues.push({code:'unmatched-builder-link',itemId:s.id,message:`${s.name} links to Builder gear not currently counted as carried. Independent container mass remains included if enabled.`});
    if(id&&gear.has(id)&&'startingGrams' in s && fuel?.countContentsInPack)
      issues.push({code:'verify-full-canister-builder-weight',itemId:s.id,message:`${s.name}: verify whether the linked Builder weight is the empty container or a full canister. Existing contents may otherwise be counted twice.`});
  }
  const massSnapshot=(i:number,phase:'start'|'end',sourceKnown:number,extraReasons:string[]=[]):MassSnapshot=>{
    const fd=whole.days[i],od=other.days[i],fr=fuelReport?.days[i],s=emptyComponents();
    s['builder-base']=pack.baseGrams;
    s['builder-consumables']=safe(pack.consumableGrams);
    const foodSource=phase==='start'?fd.foodStartGrams:fd.foodEndGrams;
    const packag=phase==='start'?fd.packagingStartGrams:fd.packagingEndGrams;
    const fuelContents=fr&&fuel?.countContentsInPack?(phase==='start'?fr.knownStartGrams:fr.knownEndGrams):0;
    const fuelTare=fr?(phase==='start'?fr.tareMassStartGrams:fr.tareMassEndGrams):0;
    const otherMass=phase==='start'?(od?.knownStartGrams??0):(od?.knownEndGrams??0);
    const waterMass=plan.water?.countInPack?(phase==='start'?fd.waterStartLiters:fd.waterEndLiters)*1000:0;
    // Source known pack total remains authoritative when foods have unknown unit mass.
    const knownFood=foodSource??Math.max(0,sourceKnown-s['builder-base']-s['builder-consumables']-fuelContents-fuelTare-otherMass-waterMass);
    s['food-packaging']=packag;
    s['food-contents']=safe(knownFood-packag);
    s['water-contents']=safe(waterMass);
    s['fuel-contents']=safe(fuelContents);
    s['fuel-containers']=safe(fuelTare);
    s['other-contents']=phase==='start'?(od?.startContentsKnownGrams??0):(od?.endContentsKnownGrams??0);
    s['other-packaging']=phase==='start'?(od?.startTareKnownGrams??0):(od?.endTareKnownGrams??0);
    s['other-waste']=phase==='start'?(od?.startWasteKnownGrams??0):(od?.endWasteKnownGrams??0);
    const reasons=[...extraReasons];
    for(const key of ['food','water','fuel'] as const){
      const firstUnknown=unknownFrom.get(key);
      if(firstUnknown!==undefined && (i>firstUnknown || (i===firstUnknown && phase==='end')) &&
        (key==='food'||key==='water'&&!!plan.water?.countInPack||key==='fuel'&&!!fuel?.countContentsInPack))
        reasons.push(`Earlier ${key} transaction has unknown quantity; carried contents may differ from the known subtotal.`);
    }
    if(whole.missingFoodWeights)reasons.push('Food has unknown contents weight; known food subtotal only.');
    if(od && (phase==='start'?od.unknownStart:od.unknownEnd))reasons.push('Other Consumables includes an unknown quantity or mass.');
    if(fuel?.countContentsInPack && fr && (phase==='start'?fr.startGrams===null:fr.endGrams===null))reasons.push('Fuel quantity is unknown at this point.');
    if(!fr && plan.fuelPlan)reasons.push('No fuel projection available for this day.');
    if(!plan.water)reasons.push('Water inventory is not configured.');
    if(builderUnknownItems.length)reasons.push('Builder includes carried gear with unknown weight.');
    const available=(phase==='start'?fuelAvail.before:fuelAvail.after).get(fd.dayId)??new Set<string>();
    const coverage=coveredTare(plan,fuel,gear,available);
    const otherCovered=[...coverage.covered].filter(k=>k.startsWith('other:')).reduce((n,k)=>n+(plan.otherConsumables?.supplies.find(x=>`other:${x.id}`===k)?.tareGrams??0),0);
    const fuelCovered=[...coverage.covered].filter(k=>k.startsWith('fuel:')).reduce((n,k)=>n+(fuelIndex.get(k.slice(5))?.tareGrams??0),0);
    s['other-packaging']=safe(s['other-packaging']-otherCovered);
    s['fuel-containers']=safe(s['fuel-containers']-fuelCovered);
    if(coverage.missing.length)issues.push({code:'builder-covered-unknown-tare',dayId:fd.dayId,
      message:`${coverage.missing.join(', ')} has unknown tare; Builder-linked packaging is excluded from this subtotal.`});
    if(coverage.overflow.length)issues.push({code:'duplicate-builder-gear-capacity',dayId:fd.dayId,
      message:`More supplies link to the same Builder item than its recorded quantity permits: ${coverage.overflow.join(', ')}.`});
    const total=sum(s),expected=round(sourceKnown-coverage.known),difference=round(total-expected);
    if(Math.abs(difference)>0.02)issues.push({code:'source-mass-mismatch',dayId:fd.dayId,
      message:`Mass components do not fully reconcile with the source forecast (${difference>0?'+':''}${difference} g at ${phase}). Inspect missing or duplicated weights.`});
    return {components:s,knownGrams:total,incomplete:reasons.length>0,missingReasons:unique(reasons),completeGrams:reasons.length?null:total,
      sourceDifferenceGrams:difference};
  };
  // Initial inventory is measured before Day 1 events.
  // Rebuild its categories from the same starting mass snapshots the source forecast uses.
  const first=whole.days[0];
  const initialComponents=emptyComponents(),otherInitial=projectOtherStartingMass(plan.otherConsumables);
  initialComponents['builder-base']=pack.baseGrams;
  initialComponents['builder-consumables']=pack.consumableGrams;
  initialComponents['food-packaging']=whole.startingPackagingGrams;
  initialComponents['food-contents']=safe(whole.startingFoodKnownGrams-whole.startingPackagingGrams);
  initialComponents['water-contents']=plan.water?.countInPack?round(plan.water.containers.reduce((n,c)=>n+c.startingLiters,0)*1000):0;
  initialComponents['fuel-contents']=fuelReport&&fuel?.countContentsInPack?fuelReport.initialKnownGrams:0;
  initialComponents['fuel-containers']=fuelReport?.initialTareKnownGrams??0;
  initialComponents['other-contents']=otherInitial.contentsKnownGrams;
  initialComponents['other-packaging']=otherInitial.tareKnownGrams;
  const initialCoverage=coveredTare(plan,fuel,gear,fuelAvail.initial);
  for(const key of initialCoverage.covered){
    if(key.startsWith('other:'))initialComponents['other-packaging']=safe(initialComponents['other-packaging']-
      (plan.otherConsumables?.supplies.find(x=>x.id===key.slice(6))?.tareGrams??0));
    if(key.startsWith('fuel:'))initialComponents['fuel-containers']=safe(initialComponents['fuel-containers']-(fuelIndex.get(key.slice(5))?.tareGrams??0));
  }
  const initialReasons:string[]=[];
  if(!first)initialReasons.push('No itinerary days exist.');
  if(whole.missingFoodWeights)initialReasons.push('Some food has unknown contents mass.');
  if(otherInitial.hasUnknownMass)initialReasons.push('Other Consumables has unknown contents or container mass.');
  if(fuelReport?.hasUnknownStartingFuel&&fuel?.countContentsInPack)initialReasons.push('Starting fuel quantity unknown.');
  if(!plan.water)initialReasons.push('Water inventory is not configured.');
  if(builderUnknownItems.length)initialReasons.push('Carried Builder gear has unknown weight.');
  const initialKnown=sum(initialComponents),initialSource=round(whole.initialCarriedKnownGrams-initialCoverage.known);
  const initialDifference=round(initialKnown-initialSource);
  if(Math.abs(initialDifference)>0.02)issues.push({code:'source-initial-mass-mismatch',message:`Initial components differ from the source pack forecast by ${initialDifference} g.`});
  const initial:MassSnapshot={components:initialComponents,knownGrams:initialKnown,
    incomplete:initialReasons.length>0,missingReasons:initialReasons,completeGrams:initialReasons.length?null:initialKnown,
    sourceDifferenceGrams:initialDifference};
  const changesByDay=new Map<string,MassChange[]>(dayIds.map(d=>[d,[]]));
  const addChange=(change:MassChange)=>{const list=changesByDay.get(change.dayId);if(list)list.push(change);};
  for(const e of timeline.events){
    let delta=0,unknown=false,reason='',component:MassChange['component']='multiple';
    if(e.category==='food'){
      const item=foodIndex.get(e.itemId??'');component='food-contents';
      if(!item||!item.countInPack){reason='Not carried in Food Inventory or source item unavailable.';}
      else if(e.delta===null){unknown=true;reason='Food transaction has unknown fulfilled quantity.';}
      else{
        if(e.delta!==0 && item.gramsPerUnit===null)unknown=true;
        else delta=round(e.delta*(item.gramsPerUnit??0));
        if(e.kind==='add'&&e.delta>0 && (item.packageGrams??0)>0){
          const packag=(item.unitType==='g'?1:Math.ceil(e.delta-1e-9))*(item.packageGrams??0);
          delta=round(delta+packag);component='multiple';
          reason=`Contents and ${round(packag)} g of retained food packaging added.`;
        }else reason=e.kind==='consume'?'Contents consumed; wrappers remain carried.':'Food contents added.';
      }
    }else if(e.category==='water'){
      component='water-contents';
      if(!plan.water?.countInPack)reason='Water contents excluded from Builder pack mass.';
      else if(e.delta===null){unknown=true;reason='Water receipt or quantity is unknown.';}
      else{delta=round(e.delta*1000);reason=e.kind==='treat'||e.kind==='transfer'?'Water moved or treated; no net carried-mass change.':'Recorded water mass change.';}
    }else if(e.category==='fuel'){
      component='fuel-contents';
      if(e.delta===null&&fuel?.countContentsInPack){unknown=true;reason='Fuel amount or use is unknown.';}
      else {delta=round(!!fuel?.countContentsInPack?(e.delta??0):0);
        reason='Recorded fuel contents change.';}
      const supply=fuelIndex.get(e.itemId??'');
      if(supply?.countContainerInPack&&supply.tareGrams!==null&&(e.kind==='add'||e.kind==='discard')){
        const gearCovered=supply.linkedGearItemId&&gear.has(supply.linkedGearItemId);
        if(!gearCovered && (e.kind!=='discard'||e.warnings.length===0)){
          delta=round(delta+(e.kind==='add'?supply.tareGrams:-supply.tareGrams));component='multiple';
          reason+=' Empty container mass included separately.';
        }
      }
    }else if(e.category==='other'){
      component='other-contents';
      if(e.knownMassDeltaGrams===null||e.knownMassDeltaGrams===undefined){
        unknown=true;reason='Source mass is incomplete; no precise event-level delta is asserted.';
      }else {delta=e.knownMassDeltaGrams;reason=e.kind==='consume'?'Contents used; configured retained waste remains carried.':'Source-projected contents, packaging or waste change.';}
    }else{reason='Pickup marker only: source inventory lines already carry the additions.';}
    addChange({id:e.id,dayId:e.dayId,sourceId:e.sourceId,source:e.origin,label:e.label,component,
      knownDeltaGrams:round(delta),incomplete:unknown,reason,
      ...(e.pickupId?{pickupId:e.pickupId}:{}),...(e.waypointId?{waypointId:e.waypointId}:{}),
      ...(e.participantId?{participantId:e.participantId}:{})});
  }
  const days:MassDay[]=[];
  let previous=initial;
  for(let i=0;i<whole.days.length;i++){
    const day=whole.days[i],timelineDay=timeline.days[i],others=other.days[i];
    const unknownSource=timelineDay?.events.filter(e=>e.delta===null&&e.category!=='resupply').map(e=>`${e.label}: quantity unknown.`)??[];
    const start=massSnapshot(i,'start',day.packStartKnownGrams,unknownSource);
    const end=massSnapshot(i,'end',day.packEndKnownGrams,unknownSource);
    if(day.fuelUncertain||day.foodResupplyUncertain){
      end.incomplete=true;end.completeGrams=null;
      end.missingReasons=unique([...end.missingReasons,'A fuel calculation or food receipt is uncertain.']);
      if(i>0 && (whole.days[i-1]?.fuelUncertain||whole.days[i-1]?.foodResupplyUncertain)){
        start.incomplete=true;start.completeGrams=null;
        start.missingReasons=unique([...start.missingReasons,'An earlier fuel calculation or food receipt is uncertain.']);
      }
    }
    if(others?.unknownDuringDay){start.incomplete=true;end.incomplete=true;
      start.completeGrams=null;end.completeGrams=null;}
    const changes=changesByDay.get(day.dayId)??[];
    // Food wrappers remain carried after meals, but the source day forecast has
    // authoritative PACKAGING disposal mass even when individual lots are partial.
    if(day.packagingDisposedGrams>0)changes.push({id:`mass:food-packaging:${day.dayId}`,dayId:day.dayId,
      sourceId:(plan.packagingDisposals??[]).filter(p=>p.dayId===day.dayId).map(p=>p.id).join(','),
      source:'food-packaging-disposals',label:'Food packaging discarded',component:'food-packaging',
      knownDeltaGrams:-day.packagingDisposedGrams,incomplete:false,reason:'Only packaging eligible for disposal is removed; source food-lot ledger sets the actual amount.'});
    const explained=round(changes.reduce((n,c)=>n+c.knownDeltaGrams,0));
    const netKnown=round(end.knownGrams-previous.knownGrams);
    const gap=round(netKnown-explained);
    if(Math.abs(gap)>0.05)issues.push({code:'mass-change-reconciliation',dayId:day.dayId,
      message:`Known mass changed by ${netKnown} g, but source-linked events explain ${explained} g. Difference ${gap} g remains unattributed (or arises from an incomplete source ledger).`});
    const unresolved=timelineDay?.crossSystemOrderKnown===false;
    // A fixed Builder overlap can be removed from a conservative source peak;
    // take the SMALLER day-edge overlap to avoid underestimating a mid-day peak.
    const overlapStart=coveredTare(plan,fuel,gear,fuelAvail.before.get(day.dayId)??new Set()).known;
    const overlapEnd=coveredTare(plan,fuel,gear,fuelAvail.after.get(day.dayId)??new Set()).known;
    const peak=day.packPeakKnownGrams===undefined?null:
      Math.max(start.knownGrams,end.knownGrams,round(day.packPeakKnownGrams-Math.min(overlapStart,overlapEnd)));
    days.push({dayId:day.dayId,start,end,peakUpperKnownGrams:peak,changes,
      netKnownChangeGrams:netKnown,unattributedKnownDeltaGrams:gap,
      crossSystemOrderKnown:!unresolved,warnings:unique([...(timelineDay?.warnings??[]),
        ...(Math.abs(gap)>0.05?['Some mass changes are not fully explained by the normalized source events.']:[]),
        ...(start.incomplete||end.incomplete?['Known weight is a subtotal, not a complete pack weight.']:[]),
        ...(peak!==null?['Peak is a conservative day-level estimate, not a verified chronological maximum.']:[])])});
    previous=end;
  }
  return {version:1,days,initial,issues,builderKnownGrams:pack.baseGrams+pack.consumableGrams,
    builderUnknownItems,untrackedSystemNotes};
}

