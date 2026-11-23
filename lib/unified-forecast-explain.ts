/** System 7 / v136: deterministic, read-only explanations of source-ledger forecasts.
 * This module only interprets v134/v135 projections. It NEVER changes balances,
 * invents missing grams, makes a global event order, or credits a pickup twice.
 */
import type {FoodPlan} from './food-plan';
import {MASS_COMPONENTS,type MassChange,type MassComponent,type MassDay,type UnifiedMassReport} from './unified-consumables-mass';
import type {UnifiedConsumablesTimeline,UnifiedEvent} from './unified-consumables';

export type ExplanationStatus='shortage'|'unknown-quantity'|'unknown-mass'|'order-uncertain'|'mass-mismatch'|'source-warning';
export type ExplanationSeverity='blocking'|'warning'|'information';
export type ForecastDiagnostic={
  id:string;dayId?:string;eventId?:string;sourceId?:string;itemId?:string;
  status:ExplanationStatus;severity:ExplanationSeverity;title:string;description:string;
  /** What to inspect/change in an existing source editor. No automated destructive fix. */
  nextStep:string;
};
export type ExplainedContribution={
  id:string;dayId:string;sourceId:string;sourceSystem:string;eventId:string;
  label:string;itemId?:string;itemName?:string;pickupId?:string;waypointId?:string;participantId?:string;
  component:MassComponent|'multiple';knownDeltaGrams:number;incomplete:boolean;reason:string;
  requested:number|null;fulfilled:number|null;unit:string;balanceAfter:number|null|undefined;
  balanceScope?:'item'|'category';evidence?:UnifiedEvent['evidence'];
  /** A recorded value and an actual formula, or an explicit reason formula is unavailable. */
  calculation:string;
  warnings:string[];
};
export type ExplainedComponent={
  component:MassComponent;openingKnownGrams:number;closingKnownGrams:number;knownDeltaGrams:number;
  contributors:string[];/** Only nonzero, attributable source records; never a guessed residual. */
  eventKnownDeltaGrams:number;
};
export type ExplainedForecastDay={
  dayId:string;knownOpeningGrams:number;knownClosingGrams:number;
  /** Opening is previous day's end, not today's after-morning-pickup snapshot. */
  openingToStartKnownGrams:number;startToEndKnownGrams:number;
  netKnownDeltaGrams:number;unattributedKnownDeltaGrams:number;
  complete:boolean;partialOrder:boolean;
  contributions:ExplainedContribution[];components:ExplainedComponent[];
  /** Highest absolute observed mass contributions; ties deterministic. */
  largestChanges:ExplainedContribution[];
  diagnostics:ForecastDiagnostic[];
  missingReasons:string[];
};
export type ExplainedForecast={version:1;days:ExplainedForecastDay[];
  diagnostics:ForecastDiagnostic[];totalUnattributedDays:number;shortageCount:number;unknownDays:number;
  initialMissingReasons:string[]};

const round=(n:number)=>Math.round((n+Number.EPSILON)*1000)/1000;
const unique=(values:string[])=>[...new Set(values)];
const itemName=(plan:FoodPlan,e:UnifiedEvent|undefined,change:MassChange)=>{
  const id=e?.itemId;
  if(!id)return undefined;
  if(e.category==='food')return plan.foods.find(s=>s.id===id)?.name;
  if(e.category==='water')return plan.water?.containers?.find(s=>s.id===id)?.name;
  if(e.category==='fuel')return plan.fuelPlan?.supplies.find(s=>s.id===id)?.name;
  if(e.category==='other')return plan.otherConsumables?.supplies.find(s=>s.id===id)?.name;
  return change.label;
};
const actualQuantity=(q:number|null,unit:string)=>q===null?'unknown':`${round(q)} ${unit}`.trim();

function formula(plan:FoodPlan,e:UnifiedEvent|undefined,c:MassChange):string {
  if(!e)return c.reason;
  if(c.incomplete)return `No complete mass formula: ${c.reason}`;
  if(e.category==='resupply')return 'Pickup marker only: inventory lines are accounted for in their original Food, Water or Fuel ledger.';
  if(e.category==='food'){
    const f=plan.foods.find(x=>x.id===e.itemId);
    if(!f||!f.countInPack)return c.reason;
    if(e.delta===null||f.gramsPerUnit===null)return 'Unmeasured food quantity or grams per unit; the full mass change cannot be calculated.';
    const edible=round(e.delta*f.gramsPerUnit);
    return e.kind==='add'&&f.packageGrams ?
      `${actualQuantity(e.delta,e.unit)} × ${round(f.gramsPerUnit)} g per ${e.unit} = ${edible} g contents; ${round(c.knownDeltaGrams-edible)} g packaging added.`:
      `${actualQuantity(e.delta,e.unit)} × ${round(f.gramsPerUnit)} g per ${e.unit} = ${edible} g contents; retained packaging stays counted separately.`;
  }
  if(e.category==='water')return e.kind==='treat'||e.kind==='transfer'
    ?'Water changed container or treatment state; no net carried water mass change.'
    :`${actualQuantity(e.delta,'L')} × 1,000 g/L = ${round(c.knownDeltaGrams)} g modeled water contents.`;
  if(e.category==='fuel')return c.component==='multiple'
    ?`Fuel contents ${actualQuantity(e.delta,'g')} plus the separately modeled container tare = ${round(c.knownDeltaGrams)} g. Check Builder container overlaps.`
    :`Fuel contents ${actualQuantity(e.delta,'g')}; empty container mass stays separate. Carried contribution ${round(c.knownDeltaGrams)} g.`;
  if(e.category==='other')return `Source-reported mass change ${round(c.knownDeltaGrams)} g includes the configured contents, retained packaging and waste behavior. ${c.reason}`;
  return c.reason;
}

/** Keep generated IDs scoped to the exact source, day and problem type. */
const diagnostic=(status:ExplanationStatus,severity:ExplanationSeverity,title:string,description:string,nextStep:string,
  dayId?:string,eventId?:string,sourceId?:string,itemId?:string):ForecastDiagnostic=>({
  id:[status,dayId??'trip',eventId??sourceId??itemId??title].join(':'),status,severity,title,description,nextStep,
  ...(dayId?{dayId}:{}),...(eventId?{eventId}:{}),...(sourceId?{sourceId}:{}),...(itemId?{itemId}:{})
});

/** Can be reused by tests, the mass UI, and later exports without re-running source ledgers. */
export function explainUnifiedForecast(plan:FoodPlan,mass:UnifiedMassReport,timeline:UnifiedConsumablesTimeline):ExplainedForecast {
  const eventIndex=new Map(timeline.events.map(e=>[e.id,e]));
  const issues:ForecastDiagnostic[]=[];
  const emit=(d:ForecastDiagnostic)=>{
    if(!issues.some(x=>x.id===d.id))issues.push(d);
  };
  const dayIds=new Set(mass.days.map(d=>d.dayId));
  const getContribution=(day:MassDay,c:MassChange):ExplainedContribution=>{
    const e=eventIndex.get(c.id),name=itemName(plan,e,c);
    return {id:c.id,dayId:day.dayId,eventId:e?.id??c.id,sourceId:c.sourceId,sourceSystem:c.source,
      label:c.label,component:c.component,knownDeltaGrams:round(c.knownDeltaGrams),incomplete:c.incomplete,
      reason:c.reason,requested:e?.requested??null,fulfilled:e?.fulfilled??null,unit:e?.unit??'',
      balanceAfter:e?.balanceAfter,calculation:formula(plan,e,c),warnings:[...(e?.warnings??[])],
      ...(e?.balanceScope?{balanceScope:e.balanceScope}:{}),...(e?.evidence?{evidence:e.evidence}:{}),
      ...(e?.itemId?{itemId:e.itemId}:{}),...(name?{itemName:name}:{}),
      ...(c.pickupId?{pickupId:c.pickupId}:{}),...(c.waypointId?{waypointId:c.waypointId}:{}),
      ...(c.participantId?{participantId:c.participantId}:{})};
  };
  const days=mass.days.map((day,i):ExplainedForecastDay=>{
    const startIssues=issues.length;
    const previous=i===0?mass.initial:mass.days[i-1].end;
    const contributions=day.changes.map(c=>getContribution(day,c));
    const normalized=timeline.days.find(x=>x.dayId===day.dayId);
    for(const e of normalized?.events??[]){
      if(e.kind==='consume'&&e.requested!==null&&e.fulfilled!==null&&e.requested>e.fulfilled+0.00001){
        const gap=round(e.requested-e.fulfilled);
        emit(diagnostic('shortage','blocking',`${e.label}: insufficient ${e.category}`,
          `Requested ${actualQuantity(e.requested,e.unit)}, fulfilled ${actualQuantity(e.fulfilled,e.unit)}; ${actualQuantity(gap,e.unit)} could not be supplied at this event.`,
          'Inspect the source inventory and move or increase an earlier supply or pickup. Later stock cannot satisfy this event.',
          day.dayId,e.id,e.sourceId,e.itemId));
      }
      if(e.delta===null||e.requested===null||e.fulfilled===null||e.evidence==='unknown'){
        emit(diagnostic('unknown-quantity','warning',`${e.label}: unverified quantity`,
          `Source ${e.origin} (${e.sourceId}) has missing or unconfirmed quantity/receipt information. Later balances may be incomplete.`,
          'Record the amount or confirm the receipt in its source inventory editor.',
          day.dayId,e.id,e.sourceId,e.itemId));
      }
      if(e.warnings.length && !issues.some(x=>x.dayId===day.dayId&&x.eventId===e.id&&x.status==='shortage')){
        emit(diagnostic('source-warning','warning',`${e.label}: source-ledger notice`,
          unique(e.warnings).join(' '),'Review the original event and its inventory-specific validation.',
          day.dayId,e.id,e.sourceId,e.itemId));
      }
    }
    for(const c of contributions){
      if(c.incomplete)emit(diagnostic('unknown-mass','warning',`${c.label}: incomplete mass change`,
        c.reason,'Measure the source item and record its mass per unit, quantity, or container weight.',
        day.dayId,c.eventId,c.sourceId,c.itemId));
    }
    if(!day.crossSystemOrderKnown){
      emit(diagnostic('order-uncertain','warning','Unresolved cross-system event order',
        'Independent source ledgers do not expose comparable timestamps for every event on this day. Event order is not a verified overall clock sequence.',
        'Specify comparable event times or use the itinerary to verify which pickup precedes each consumption.',day.dayId));
    }
    for(const reason of unique([...day.start.missingReasons,...day.end.missingReasons])){
      emit(diagnostic('unknown-mass','warning','Incomplete carried-weight subtotal',reason,
        'Check the affected Food, Water, Fuel, Other Consumables or Builder measurement. Unknown mass is not treated as zero.',day.dayId,undefined,reason));
    }
    if(Math.abs(day.unattributedKnownDeltaGrams)>0.05){
      emit(diagnostic('mass-mismatch','warning','Weight change is not fully attributed',
        `The known weight changed by ${day.netKnownChangeGrams} g, but source-linked changes total ${round(day.netKnownChangeGrams-day.unattributedKnownDeltaGrams)} g; residual ${day.unattributedKnownDeltaGrams} g is not assigned to a fabricated event.`,
        'Inspect packaging changes and source-ledger warnings.',day.dayId));
    }
    const components=MASS_COMPONENTS.map((component):ExplainedComponent=>{
      const matching=contributions.filter(c=>c.component===component&&c.knownDeltaGrams!==0);
      return {component,openingKnownGrams:previous.components[component],closingKnownGrams:day.end.components[component],
        knownDeltaGrams:round(day.end.components[component]-previous.components[component]),
        contributors:matching.map(c=>c.id),eventKnownDeltaGrams:round(matching.reduce((n,c)=>n+c.knownDeltaGrams,0))};
    });
    const largestChanges=contributions.filter(c=>c.knownDeltaGrams!==0)
      .sort((a,b)=>Math.abs(b.knownDeltaGrams)-Math.abs(a.knownDeltaGrams)||a.id.localeCompare(b.id)).slice(0,5);
    const openingToStartKnownGrams=round(day.start.knownGrams-previous.knownGrams);
    const startToEndKnownGrams=round(day.end.knownGrams-day.start.knownGrams);
    return {dayId:day.dayId,knownOpeningGrams:previous.knownGrams,knownClosingGrams:day.end.knownGrams,
      openingToStartKnownGrams,startToEndKnownGrams,netKnownDeltaGrams:day.netKnownChangeGrams,
      unattributedKnownDeltaGrams:day.unattributedKnownDeltaGrams,
      complete:!previous.incomplete&&!day.start.incomplete&&!day.end.incomplete&&
        Math.abs(day.unattributedKnownDeltaGrams)<=0.05&&!contributions.some(c=>c.incomplete),
      partialOrder:!day.crossSystemOrderKnown,contributions,components,largestChanges,
      diagnostics:issues.slice(startIssues),
      missingReasons:unique([...previous.missingReasons,...day.start.missingReasons,...day.end.missingReasons])};
  });
  // Also expose source-projection integrity warnings which may not be event-specific.
  for(const issue of mass.issues){
    emit(diagnostic(issue.code.includes('mismatch')||issue.code.includes('reconciliation')?'mass-mismatch':'source-warning',
      'warning',issue.code,issue.message,'Review the original Builder, inventory, and source mass calculations.',issue.dayId,
      undefined,issue.code,issue.itemId));
  }
  for(const issue of timeline.issues){
    emit(diagnostic('source-warning',issue.severity==='info'?'information':'warning',issue.code,issue.message,
      'Inspect the original inventory entry and any missing itinerary references.',issue.dayId,issue.eventId,issue.code));
  }
  const dayMap=new Map(days.map(d=>[d.dayId,d]));
  for(const issue of issues)if(issue.dayId&&dayMap.has(issue.dayId)&&!dayMap.get(issue.dayId)!.diagnostics.some(d=>d.id===issue.id))
    dayMap.get(issue.dayId)!.diagnostics.push(issue);
  return {version:1,days,diagnostics:issues,totalUnattributedDays:days.filter(d=>Math.abs(d.unattributedKnownDeltaGrams)>0.05).length,
    shortageCount:issues.filter(x=>x.status==='shortage').length,
    unknownDays:days.filter(d=>!d.complete).length,initialMissingReasons:[...mass.initial.missingReasons]};
}

