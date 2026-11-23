/** System 7 / v138: read-only, cross-system consumable forecast scenarios.
 * Simulations are temporary copies: source inventories and receipt records are
 * NEVER mutated or credited by this module. The v134–137 projections remain
 * authoritative; we compare their outputs, not independent derived balances.
 * Day-level peak is an upper bound, not a timestamped cross-system pack load.
 */
import type {FoodPlan} from './food-plan';
import type {FuelScenario} from './fuel-system';
import {previewFuelScenario} from './fuel-scenarios';
import {mealScenarioId} from './food-plan';
import type {PackAnalysis} from './pack-analysis';
import type {ResupplyScenario} from './resupply-plan';
import {simulateResupplyScenario} from './resupply-forecast';
import {materializeResupplyLedgers} from './resupply-ledger';
import type {ResupplyLedgerStop} from './resupply-ledger';
import {normalizeConsumablesTimeline} from './unified-consumables';
import {projectUnifiedCarriedMass} from './unified-consumables-mass';
import {explainUnifiedForecast,type ForecastDiagnostic} from './unified-forecast-explain';
import {createUnifiedVisualAnalysis,type VisualAnalysis} from './unified-visual-analysis';

export type DemandCategory='food'|'water'|'fuel'|'other'|'all';
export type UnifiedScenario=
  |{kind:'pickup';pickup:ResupplyScenario}
  |{kind:'fuel-preset';fuel:FuelScenario}
  |{kind:'demand';category:DemandCategory;percent:number};
export type ForecastReadinessIssue={
  id:string;dayId?:string;eventId?:string;sourceId?:string;
  severity:'blocking'|'warning'|'information';type:string;title:string;reason:string;nextStep:string;
};
export type ForecastReadiness={
  issueCount:number;blocking:number;unknownQuantity:number;unknownMass:number;
  ambiguousOrder:number;unattributed:number;warnings:number;top:ForecastReadinessIssue[];
};
export type UnifiedScenarioDay={
  dayId:string;dayNumber:number;
  baselineKnownEndGrams:number;alternativeKnownEndGrams:number;
  /** Null means one or both totals are incomplete: a subtotal difference isn't a complete mass comparison. */
  endDifferenceGrams:number|null;
  baselinePeakUpperGrams:number|null;alternativePeakUpperGrams:number|null;peakDifferenceGrams:number|null;
  baselineKnownShortageEvents:number;alternativeKnownShortageEvents:number;
  baselineUnknown:boolean;alternativeUnknown:boolean;
  baselineOrderUnresolved:boolean;alternativeOrderUnresolved:boolean;
};
export type UnifiedScenarioResult={
  valid:boolean;scenario:UnifiedScenario;affectedInputCount:number;
  days:UnifiedScenarioDay[];baseline:VisualAnalysis;alternative:VisualAnalysis;
  baselineKnownShortages:number;alternativeKnownShortages:number;
  baselinePeakUpperGrams:number|null;alternativePeakUpperGrams:number|null;
  peakDifferenceGrams:number|null;baselineEndGrams:number|null;alternativeEndGrams:number|null;
  endDifferenceGrams:number|null;baselineReadiness:ForecastReadiness;alternativeReadiness:ForecastReadiness;
  newlyBlocking:ForecastReadinessIssue[];resolvedBlocking:ForecastReadinessIssue[];
  warnings:string[];
};
const round=(v:number)=>Math.round((v+Number.EPSILON)*1000)/1000;
const unique=(items:readonly string[])=>[...new Set(items)];
const validPercent=(n:number)=>Number.isFinite(n)&&n>=0&&n<=200;
const capMass=(n:number)=>Number.isFinite(n)?round(n):null;
const normalizeWarnings=(diagnostics:readonly ForecastDiagnostic[]):ForecastReadiness=>{
  const keyed=new Map<string,ForecastDiagnostic>();
  for(const d of diagnostics)if(!keyed.has(d.id))keyed.set(d.id,d);
  const issues=[...keyed.values()];
  const rank=(d:ForecastDiagnostic)=>d.severity==='blocking'?0:d.status==='unknown-quantity'?1:
    d.status==='unknown-mass'?2:d.status==='mass-mismatch'?3:d.status==='order-uncertain'?4:5;
  const order=issues.sort((a,b)=>rank(a)-rank(b)||a.id.localeCompare(b.id));
  return {issueCount:order.length,
    blocking:issues.filter(d=>d.severity==='blocking').length,
    unknownQuantity:issues.filter(d=>d.status==='unknown-quantity').length,
    unknownMass:issues.filter(d=>d.status==='unknown-mass').length,
    ambiguousOrder:issues.filter(d=>d.status==='order-uncertain').length,
    unattributed:issues.filter(d=>d.status==='mass-mismatch').length,
    warnings:issues.filter(d=>d.severity==='warning').length,
    top:order.slice(0,12).map(d=>({id:d.id,dayId:d.dayId,eventId:d.eventId,sourceId:d.sourceId,
      severity:d.severity,type:d.status,title:d.title,reason:d.description,nextStep:d.nextStep}))};
};
function projection(plan:FoodPlan,days:readonly string[],route:readonly ResupplyLedgerStop[],pack:Pick<PackAnalysis,'baseGrams'|'consumableGrams'|'lines'>){
  const mass=projectUnifiedCarriedMass(plan,days,route,pack);
  const timeline=normalizeConsumablesTimeline(plan,days,route);
  const explained=explainUnifiedForecast(plan,mass,timeline);
  const visual=createUnifiedVisualAnalysis(mass,explained,timeline,route);
  const readiness=normalizeWarnings(explained.diagnostics);
  return {mass,timeline,explained,visual,readiness};
}
const countShortages=(issues:readonly ForecastDiagnostic[],dayId?:string)=>issues.filter(d=>
  d.status==='shortage'&&(dayId===undefined||d.dayId===dayId)).length;
/** Only fully measured source weight can be compared as an actual total. */
const completeEnd=(visual:VisualAnalysis)=>{
  const d=visual.days.at(-1);
  return d&&!d.incomplete?d.knownEndGrams:null;
};
/** Upper estimates across days are only comparable if all days have measured inputs. */
const completePeak=(visual:VisualAnalysis)=>!visual.days.length||visual.days.some(d=>d.incomplete||d.peakUpperKnownGrams===null)?null:
  capMass(Math.max(...visual.days.map(d=>d.peakUpperKnownGrams!)));
const delta=(a:number|null,b:number|null)=>a===null||b===null?null:round(b-a);

/** Return a new plan and a list of changes; original source is never modified. */
export function previewUnifiedScenario(plan:FoodPlan,scenario:UnifiedScenario,dayIds:readonly string[]):{
  plan:FoodPlan;affectedInputCount:number;valid:boolean;warnings:string[]
}{
  if(scenario.kind==='pickup'){
    const s=scenario.pickup;
    if(!['missed','delay','partial','upfront-food'].includes(s.kind))
      return {plan,affectedInputCount:0,valid:false,warnings:['Unsupported pickup scenario.']};
    if(s.kind!=='upfront-food'&&!plan.resupplyPlan?.events.some(e=>e.id===s.eventId))
      return {plan,affectedInputCount:0,valid:false,warnings:['The selected pickup is missing; no scenario was simulated.']};
    const chosen=plan.resupplyPlan??{version:1 as const,events:[]};
    if(s.kind==='delay'&&(!Number.isSafeInteger(s.delayDays)||s.delayDays!<1||s.delayDays!>7))
      return {plan,affectedInputCount:0,valid:false,warnings:['Delay must be 1–7 itinerary days.']};
    if(s.kind==='partial'&&(s.receiptPercent===undefined||!validPercent(s.receiptPercent)||s.receiptPercent>100))
      return {plan,affectedInputCount:0,valid:false,warnings:['Receipt percentage must be between 0 and 100.']};
    const result=simulateResupplyScenario(chosen,s,dayIds,plan.water,plan.fuelPlan);
    const invalid=result.warnings.some(w=>/was not applied|No safe|Cannot delay|No available pickup|no itinerary days/i.test(w));
    const same=JSON.stringify(result.plan.events)===JSON.stringify(chosen.events);
    return {plan:invalid||same?plan:{...plan,resupplyPlan:result.plan},affectedInputCount:invalid||same?0:1,
      valid:!invalid&&!same,warnings:unique([...result.warnings,...(same?['The pickup scenario did not change any active inventory record.']:[])])};
  }
  if(scenario.kind==='fuel-preset'){
    if(!plan.fuelPlan)return {plan,affectedInputCount:0,valid:false,warnings:['No detailed Fuel Planning system is available for a saved fuel scenario.']};
    const s=scenario.fuel;
    if(!Number.isFinite(s.consumptionPercent)||s.consumptionPercent<0||s.consumptionPercent>300||
      (s.reserveGrams!==null&&(!Number.isFinite(s.reserveGrams)||s.reserveGrams<0||s.reserveGrams>100000))||
      !Array.isArray(s.startingOverrides)||s.startingOverrides.length>50||
      s.startingOverrides.some(o=>!plan.fuelPlan!.supplies.some(p=>p.id===o.supplyId&&(p.capacityGrams===null||o.grams<=p.capacityGrams))||!Number.isFinite(o.grams)||o.grams<0||o.grams>100000)||
      (s.moveResupply!==undefined&&!dayIds.includes(s.moveResupply.dayId)))
      return {plan,affectedInputCount:0,valid:false,warnings:['Saved Fuel scenario contains invalid or stale input values.']};
    if(s.omitResupplyEventId&&!plan.fuelPlan.events?.some(e=>e.kind==='resupply'&&e.id===s.omitResupplyEventId))
      return {plan,affectedInputCount:0,valid:false,warnings:['Saved Fuel scenario refers to an unknown arrival event. Unified pickup arrivals must be simulated through the Resupply scenario mode.']};
    if(s.moveResupply&&!plan.fuelPlan.events?.some(e=>e.kind==='resupply'&&e.id===s.moveResupply!.eventId))
      return {plan,affectedInputCount:0,valid:false,warnings:['Saved Fuel scenario refers to an unknown resupply event.']};
    const future=previewFuelScenario(plan.fuelPlan,s);
    const identical=JSON.stringify({...future,scenarios:undefined})===JSON.stringify({...plan.fuelPlan,scenarios:undefined});
    return {plan:identical?plan:{...plan,fuelPlan:future},affectedInputCount:identical?0:1,valid:!identical,
      warnings:unique([
        'Saved Fuel scenario replays recorded fuel use and arrivals only. Unscheduled cooking estimates are not included.',
        'Linked unified Water/Food/Resupply contents are not edited by a Fuel-only scenario.',
        ...(identical?['This Fuel scenario makes no inventory changes.']:[])
      ])};
  }
  if(!['food','water','fuel','other','all'].includes(scenario.category)||!validPercent(scenario.percent))
    return {plan,affectedInputCount:0,valid:false,warnings:['Choose a valid category and a demand percentage from 0 to 200.']};
  const multiple=scenario.percent/100,enabled=(category:Exclude<DemandCategory,'all'>)=>scenario.category==='all'||scenario.category===category;
  // Copy the serializable private trip plan; none of its nested events can be mutated.
  const next:FoodPlan=structuredClone(plan);
  const warnings:string[]=[];
  let changes=0;
  const scale=(value:number):number=>round(value*multiple);
  if(enabled('food')){
    const active=mealScenarioId(next);
    const ids=new Set((next.mealEvents??[]).filter(e=>e.scenarioId===active).map(e=>e.id));
    for(const m of next.meals)if(ids.has(m.eventId)&&dayIds.includes(m.dayId)){
      if(m.units*multiple>10000)return {plan,affectedInputCount:0,valid:false,warnings:['Scaled meal quantity would exceed Food Inventory limits.']};
      if(m.units>0&&scenario.percent!==100){m.units=scale(m.units);changes++;}
    }
  }
  if(enabled('water')&&next.water){
      for(const e of next.water.events??[])if(e.kind==='consume'&&dayIds.includes(e.dayId)){
        if(e.liters*multiple>1000)return {plan,affectedInputCount:0,valid:false,warnings:['Scaled water event exceeds accepted input limits.']};
        if(e.liters>0&&scenario.percent!==100){e.liters=scale(e.liters);changes++;}
      }
    warnings.push('Water treatment, capacity and source availability are unchanged; only recorded consumption is scaled.');
  }
  if(enabled('fuel')){
    if(next.fuelPlan){
      for(const e of next.fuelPlan.events??[])if(e.kind==='consume'&&dayIds.includes(e.dayId)){
        if(e.grams!==undefined&&e.grams!==null){
          if(e.grams*multiple>100000)return {plan,affectedInputCount:0,valid:false,warnings:['Scaled fuel event exceeds input limits.']};
          if(e.grams>0&&scenario.percent!==100){e.grams=scale(e.grams);changes++;}
        }else warnings.push('Unknown recorded fuel-event demand is unchanged.');
      }
      for(const d of next.fuelPlan.days)if(dayIds.includes(d.dayId)){
        if(d.gramsUsed!==null){
          if(d.gramsUsed*multiple>100000)return {plan,affectedInputCount:0,valid:false,warnings:['Scaled daily fuel consumption exceeds limits.']};
          if(d.gramsUsed>0&&scenario.percent!==100){d.gramsUsed=scale(d.gramsUsed);changes++;}
        }else warnings.push('Unknown daily fuel usage is unchanged.');
      }
    }else warnings.push('No fuel consumption ledger is recorded. Demand cannot be estimated from an absent plan.');
    warnings.push('Unscheduled meal-based stove estimates are not debited; only recorded fuel consumption changes.');
  }
  if(enabled('other')&&next.otherConsumables){
    for(const e of next.otherConsumables.events??[])if(e.kind==='use'&&dayIds.includes(e.dayId)){
      if(e.quantity!==null){
        const supply=next.otherConsumables.supplies.find(s=>s.id===e.supplyId);
        const newQuantity=scale(e.quantity);
        // Piece/use cannot be fractionally consumed; comparison is incomplete rather than rounding silently.
        if((supply?.unit==='piece'||supply?.unit==='use')&&!Number.isSafeInteger(newQuantity)){
          warnings.push(`${supply.name}: a fractional item/use would be needed; its quantity is left unchanged.`);
          continue;
        }
        if(newQuantity>100000)return {plan,affectedInputCount:0,valid:false,warnings:['Scaled other-consumable usage exceeds limits.']};
        if(e.quantity>0&&scenario.percent!==100){e.quantity=newQuantity;changes++;}
      }else warnings.push('Unknown other-consumable usage is unchanged.');
    }
  }
  if(scenario.percent===100)warnings.push('100% demand is the existing plan; no quantities change.');
  if(!changes)warnings.push('No applicable recorded consumption was found. The scenario cannot estimate unplanned usage.');
  if((scenario.category==='all'||scenario.category==='food')&&!next.mealEvents?.length)
    warnings.push('No linked scheduled meal events were found; food demand might be unplanned.');
  return {plan:next,affectedInputCount:scenario.percent===100?0:changes,valid:changes>0&&scenario.percent!==100,warnings:unique(warnings)};
}

/** Full-source comparison: no scenario performs writes or asserts event-level global order. */
export function compareUnifiedConsumablesScenario(plan:FoodPlan,scenario:UnifiedScenario,dayIds:readonly string[],
  route:readonly ResupplyLedgerStop[],pack:Pick<PackAnalysis,'baseGrams'|'consumableGrams'|'lines'>):UnifiedScenarioResult{
  const baseline=projection(plan,dayIds,route,pack);
  const preview=previewUnifiedScenario(plan,scenario,dayIds);
  const alternative=preview.valid?projection(preview.plan,dayIds,route,pack):baseline;
  const bPeak=completePeak(baseline.visual),aPeak=completePeak(alternative.visual);
  const bEnd=completeEnd(baseline.visual),aEnd=completeEnd(alternative.visual);
  const baselineKeys=new Set(baseline.readiness.top.filter(d=>d.severity==='blocking').map(d=>d.id));
  const altKeys=new Set(alternative.readiness.top.filter(d=>d.severity==='blocking').map(d=>d.id));
  const days=dayIds.map((dayId,index):UnifiedScenarioDay=>{
    const b=baseline.visual.days[index],a=alternative.visual.days[index];
    return {dayId,dayNumber:index+1,
      baselineKnownEndGrams:b?.knownEndGrams??0,alternativeKnownEndGrams:a?.knownEndGrams??0,
      endDifferenceGrams:b&&!b.incomplete&&a&&!a.incomplete?round(a.knownEndGrams-b.knownEndGrams):null,
      baselinePeakUpperGrams:b?.peakUpperKnownGrams??null,alternativePeakUpperGrams:a?.peakUpperKnownGrams??null,
      peakDifferenceGrams:b&&!b.incomplete&&a&&!a.incomplete?delta(b.peakUpperKnownGrams,a.peakUpperKnownGrams):null,
      baselineKnownShortageEvents:countShortages(baseline.explained.diagnostics,dayId),
      alternativeKnownShortageEvents:countShortages(alternative.explained.diagnostics,dayId),
      baselineUnknown:!b||b.incomplete,alternativeUnknown:!a||a.incomplete,
      baselineOrderUnresolved:b?.partialOrder??true,alternativeOrderUnresolved:a?.partialOrder??true};
  });
  const validityWarnings=unique([
    ...preview.warnings,
    ...alternative.mass.issues.map(x=>`${x.code}: ${x.message}`),
    ...materializeResupplyLedgers(preview.plan.resupplyPlan,preview.plan.water,preview.plan.fuelPlan,dayIds,route).issues.map(x=>`${x.category} pickup ${x.eventId}: ${x.message}`),
    ...(!dayIds.length?['Add itinerary days before comparing scenarios.']:[]),
    ...(baseline.readiness.unknownQuantity||alternative.readiness.unknownQuantity?['Unknown receipts or consumption mean shortages cannot be ruled out.']:[]),
    ...(baseline.readiness.unknownMass||alternative.readiness.unknownMass?['Missing masses prevent exact carried-weight comparisons on affected days.']:[]),
    ...(baseline.visual.ambiguousDayCount||alternative.visual.ambiguousDayCount?['Cross-system event order is only partially known; peaks are conservative day-level bounds.']:[]),
    'A scenario is an in-memory estimate, not a saved plan, confirmed supply, or exact route-time forecast.'
  ]);
  return {valid:preview.valid&&dayIds.length>0,scenario,affectedInputCount:preview.affectedInputCount,
    baseline:baseline.visual,alternative:alternative.visual,days,
    baselineKnownShortages:countShortages(baseline.explained.diagnostics),
    alternativeKnownShortages:countShortages(alternative.explained.diagnostics),
    baselinePeakUpperGrams:bPeak,alternativePeakUpperGrams:aPeak,peakDifferenceGrams:delta(bPeak,aPeak),
    baselineEndGrams:bEnd,alternativeEndGrams:aEnd,endDifferenceGrams:delta(bEnd,aEnd),
    baselineReadiness:baseline.readiness,alternativeReadiness:alternative.readiness,
    newlyBlocking:alternative.readiness.top.filter(d=>d.severity==='blocking'&&!baselineKeys.has(d.id)),
    resolvedBlocking:baseline.readiness.top.filter(d=>d.severity==='blocking'&&!altKeys.has(d.id)),
    warnings:validityWarnings};
}

