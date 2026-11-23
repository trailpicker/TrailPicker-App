/** System 4 / Phase 5: conservative, non-mutating fuel plan comparisons.
 * This is a planning model, not a certified stove requirement or a purchasing recommendation.
 */
import type {FuelPlan,FuelScenario,FuelType,FuelSupply,FuelForecast} from './fuel-system';
import {projectFuelPlan} from './fuel-system';

const r3=(value:number)=>Math.round((value+Number.EPSILON)*1000)/1000;
export type FuelScenarioDay = {
  dayId:string; baselineEndGrams:number|null; scenarioEndGrams:number|null;
  baselineShortfallGrams:number|null; scenarioShortfallGrams:number|null;
  baselineReserveGapGrams:number|null; scenarioReserveGapGrams:number|null;
  baselinePeakFuelMassGrams:number|null; scenarioPeakFuelMassGrams:number|null;
};
export type FuelScenarioComparison = {
  name:string; days:FuelScenarioDay[];
  baselineInitialGrams:number|null; scenarioInitialGrams:number|null;
  baselineFinalGrams:number|null; scenarioFinalGrams:number|null;
  baselineConfirmedShortfallGrams:number|null; scenarioConfirmedShortfallGrams:number|null;
  scenarioMaxReserveGapGrams:number|null;
  scenarioMaxPeakFuelMassGrams:number|null;
  status:'known-shortage'|'uncertain'|'no-known-shortage';
  warnings:string[];
};

function exactInitial(plan:FuelPlan):number|null {
  const initial=plan.supplies.filter(s=>!s.availableDayId&&!s.arrivalEventId);
  return initial.some(s=>s.startingGrams===null)?null:
    r3(initial.reduce((n,s)=>n+(s.startingGrams??0),0));
}
function knownShortfall(projected:FuelForecast):number|null {
  return projected.days.some(d=>d.shortfallGrams===null)?null:
    r3(projected.days.reduce((n,d)=>n+(d.shortfallGrams??0),0));
}
function fullPeakMass(plan:FuelPlan,projected:FuelForecast):number|null {
  // Check *physical* contents and tare independently of Builder counting toggles.
  // Missing measurements prevent reporting an exact peak.
  if(projected.days.some(d=>d.startGrams===null||d.endGrams===null)||
    plan.supplies.some(s=>s.tareGrams===null))return null;
  // Ledger's peak uses countContentsInPack/countContainerInPack, so we cannot
  // invent the physical peak by adding day-start tare to an arbitrary event peak.
  // Read-only comparisons can display its existing accounting scope instead.
  if(!plan.countContentsInPack)return null;
  if(plan.supplies.some(s=>!s.countContainerInPack))return null;
  return projected.days.length?r3(Math.max(...projected.days.map(d=>d.peakCarriedFuelMassGrams??NaN))):0;
}
/** Apply hypothetical changes only to a new copy. No mutations, writes, or equipment creation. */
export function previewFuelScenario(plan:FuelPlan,scenario:FuelScenario):FuelPlan {
  const overrides=new Map(scenario.startingOverrides.map(o=>[o.supplyId,o.grams]));
  const scaled=(n:number|null)=>n===null?null:r3(n*scenario.consumptionPercent/100);
  const events=(plan.events??[])
    .filter(e=>e.id!==scenario.omitResupplyEventId)
    .map(e=>{
      const newDay=scenario.moveResupply?.eventId===e.id?scenario.moveResupply.dayId:null;
      return {...e,
        ...(e.kind==='consume'?{grams:scaled(e.grams??null)}:{}),
        ...(newDay?{dayId:newDay,order:0,waypointId:undefined,time:undefined}:{})};
    });
  return {...plan,
    supplies:plan.supplies.map(s=>({...s,startingGrams:overrides.get(s.id)??s.startingGrams})),
    days:plan.days.map(d=>({...d,gramsUsed:scaled(d.gramsUsed)})),
    events,
    reserveGrams:scenario.reserveGrams??plan.reserveGrams,
    // Saved scenario declarations do not participate in ledger simulation.
    scenarios:undefined,
  };
}
/** Compare only explicit scheduled demand, not meals without fuel events.
 * Unknowns stay null; no scenario can prove sufficient real-world fuel.
 */
export function compareFuelScenario(plan:FuelPlan,scenario:FuelScenario,dayIds:readonly string[]):FuelScenarioComparison {
  const baseline=projectFuelPlan(plan,dayIds);
  const simulated=previewFuelScenario(plan,scenario);
  const future=projectFuelPlan(simulated,dayIds);
  const rows=dayIds.map((dayId,index)=>{
    const a=baseline.days[index],b=future.days[index];
    return {dayId,baselineEndGrams:a?.endGrams??null,scenarioEndGrams:b?.endGrams??null,
      baselineShortfallGrams:a?.shortfallGrams??null,scenarioShortfallGrams:b?.shortfallGrams??null,
      baselineReserveGapGrams:a?.reserveGapGrams??null,scenarioReserveGapGrams:b?.reserveGapGrams??null,
      baselinePeakFuelMassGrams:a?.peakCarriedFuelMassGrams??null,
      scenarioPeakFuelMassGrams:b?.peakCarriedFuelMassGrams??null};
  });
  const uncertain=dayIds.length===0||rows.some(r=>r.scenarioEndGrams===null||r.scenarioShortfallGrams===null||r.scenarioReserveGapGrams===null);
  const scenarioShortfall=knownShortfall(future);
  const warnings:string[]=[];
  if(uncertain)warnings.push(dayIds.length===0?'Add itinerary days to evaluate fuel scenarios.':'Unknown fuel quantities or consumption prevent a complete scenario assessment.');
  if(simulated.supplies.some(s=>s.arrivalEventId===scenario.omitResupplyEventId))
    warnings.push('One scheduled supply is excluded; later events referencing it may fail.');
  if(scenario.moveResupply)
    warnings.push('Moved resupply is placed at the beginning of its new day; its old waypoint and clock time do not carry over.');
  if(plan.mealBudgets?.length)
    warnings.push('Unscheduled cooking estimates are not included; only recorded fuel consumption is scaled.');
  if(plan.supplies.some(s=>s.tareGrams===null))
    warnings.push('Missing container tare prevents exact physical carried-weight comparisons.');
  const maxPeak=fullPeakMass(simulated,future);
  if(maxPeak===null)warnings.push('Physical peak weight is unconfirmed: verify unknown tare, allocation and Builder weight accounting.');
  const maxReserveGap=uncertain?null:r3(Math.max(0,...future.days.map(d=>d.reserveGapGrams??0)));
  return {name:scenario.name,days:rows,
    baselineInitialGrams:exactInitial(plan),scenarioInitialGrams:exactInitial(simulated),
    baselineFinalGrams:baseline.days.at(-1)?.endGrams??null,
    scenarioFinalGrams:future.days.at(-1)?.endGrams??null,
    baselineConfirmedShortfallGrams:knownShortfall(baseline),scenarioConfirmedShortfallGrams:scenarioShortfall,
    scenarioMaxReserveGapGrams:maxReserveGap,scenarioMaxPeakFuelMassGrams:maxPeak,
    status:uncertain?'uncertain':(scenarioShortfall??0)>0?'known-shortage':'no-known-shortage',
    warnings};
}

/** Candidate *physical* container+fuel mass. Builder counting flags do not
 * alter mass here: the user must reconcile actual packed gear before applying.
 */
export type FuelBundleOption = {
  id:string;name:string;fuelType:FuelType;fuelGrams:number|null;tareGrams:number|null;
};
export type FuelBundle = {
  counts:{id:string;name:string;count:number}[];
  containers:number;fuelGrams:number;totalPhysicalGrams:number;surplusFuelGrams:number;
};
export type FuelBundleResult = {
  targetGrams:number|null;fuelType:FuelType|null;
  alternatives:FuelBundle[];explored:number;warnings:string[];
};
export function fuelBundleOptions(supplies:readonly FuelSupply[]):FuelBundleOption[] {
  return supplies.filter(s=>!s.availableDayId&&!s.arrivalEventId).map(s=>({
    id:s.id,name:s.name,fuelType:s.fuelType,fuelGrams:s.startingGrams,tareGrams:s.tareGrams,
  }));
}
/** Enumerate bounded combinations of documented existing fuel-supply examples.
 * All results use a single user-selected fuel type. No connector/stove proof.
 * This checks bulk quantity, NOT whether fuel is available at the required stop.
 */
export function optimizeFuelBundle(
  choices:readonly FuelBundleOption[],targetGrams:number|null,fuelType:FuelType|null,
  config:{maxContainers?:number;maxPerOption?:number;results?:number}={},
):FuelBundleResult {
  const warnings:string[]=[];
  if(targetGrams===null||!Number.isFinite(targetGrams)||targetGrams<0||targetGrams>100000)
    return {targetGrams:null,fuelType,alternatives:[],explored:0,warnings:['A finite target fuel quantity is required. Unknown demand cannot be optimized.']};
  if(!fuelType)
    return {targetGrams,fuelType:null,alternatives:[],explored:0,warnings:['Choose one fuel type before comparing container combinations.']};
  const maxContainers=Math.max(1,Math.min(7,Math.floor(config.maxContainers??5)));
  const maxPerOption=Math.max(1,Math.min(7,Math.floor(config.maxPerOption??maxContainers)));
  const results=Math.max(1,Math.min(10,Math.floor(config.results??5)));
  const selected=choices.filter(o=>o.fuelType===fuelType);
  const eligible=selected.filter(o=>o.fuelGrams!==null&&o.tareGrams!==null&&
    Number.isFinite(o.fuelGrams)&&o.fuelGrams>0&&o.fuelGrams<=100000&&
    Number.isFinite(o.tareGrams)&&o.tareGrams>=0&&o.tareGrams<=10000);
  if(selected.length!==eligible.length)
    warnings.push(`${selected.length-eligible.length} candidate supplies excluded because fuel quantity or tare is unknown or empty.`);
  if(eligible.length>10)
    warnings.push('Only the first 10 eligible container options were searched to keep the comparison bounded.');
  const options=eligible.slice(0,10);
  if(!options.length)
    return {targetGrams,fuelType,alternatives:[],explored:0,warnings:[...warnings,'No fully measured starting container candidates of this fuel type.']};
  const out:FuelBundle[]=[];
  let explored=0;
  const counts:number[]=[];
  const walk=(i:number,containers:number,grams:number,mass:number):void=>{
    if(i===options.length){
      explored++;
      if(grams+1e-9<targetGrams)return;
      out.push({counts:options.flatMap((o,j)=>counts[j]>0?[{id:o.id,name:o.name,count:counts[j]}]:[]),
        containers,fuelGrams:r3(grams),totalPhysicalGrams:r3(mass),surplusFuelGrams:r3(Math.max(0,grams-targetGrams))});
      return;
    }
    const option=options[i];
    for(let n=0;n<=Math.min(maxPerOption,maxContainers-containers);n++){
      counts[i]=n;
      walk(i+1,containers+n,grams+n*option.fuelGrams!,mass+n*(option.fuelGrams!+option.tareGrams!));
    }
  };
  walk(0,0,0,0);
  out.sort((a,b)=>a.totalPhysicalGrams-b.totalPhysicalGrams||a.containers-b.containers||
    a.surplusFuelGrams-b.surplusFuelGrams||
    JSON.stringify(a.counts).localeCompare(JSON.stringify(b.counts)));
  if(!out.length)warnings.push('No candidate combination meets the target within the selected container limits.');
  warnings.push('Quantity-only calculation. Verify fuel/stove connector compatibility, event timing, and actual gear before relying on a bundle.');
  return {targetGrams:r3(targetGrams),fuelType,alternatives:out.slice(0,results),explored,warnings};
}
