/** System 4 / Phase 4. Forecasts are read-only, not inventory mutations.
 * A forecast is only bounded when user-supplied estimate uncertainty and all
 * preceding consumption data are quantified. Unknown is never converted to 0.
 */
import type {FoodPlan} from './food-plan';
import type {FuelEvent,FuelPlan} from './fuel-system';
import {hasFuelConsumptionEvents,orderedFuelEvents,projectFuelPlan} from './fuel-system';
import {projectFuelMeals} from './fuel-meals';

export type FuelOutlookDay = {
  dayId:string;
  /** Real ledger, regardless of estimation settings. */
  scheduledGrams:number|null;endGrams:number|null;
  fuelCarriedStartGrams:number|null;fuelCarriedEndGrams:number|null;peakFuelCarriedGrams:number|null;
  reserveGapGrams:number|null;
  /** Sum of known meal estimates; other/unbudgeted meals are not guessed. */
  mealEstimateGrams:number;mealEstimateMinGrams:number|null;mealEstimateMaxGrams:number|null;
  /** Extra estimated meal use not already in linked fuel consumption events. */
  unallocatedGrams:number|null;
  /** Replayed in-memory with new events AFTER that day's known events. */
  projectedEndBestCaseGrams:number|null;projectedEndWorstCaseGrams:number|null;
  projectedReserveGapWorstCaseGrams:number|null;
  projectedShortfallWorstCaseGrams:number|null;
  warnings:string[];
};
export type FuelOutlook = {
  days:FuelOutlookDay[];
  warnings:string[];
  estimatedTotalKnownGrams:number;
  estimatedTotalMinGrams:number|null;
  estimatedTotalMaxGrams:number|null;
  modelledDayCount:number;
};
const r3=(v:number)=>Math.round((v+Number.EPSILON)*1000)/1000;
const positive=(v:number)=>r3(Math.max(0,v));
/** A simulated event consumes available fuel; it never mutates the saved plan. */
function replay(fuel:FuelPlan,dayIds:readonly string[],pending:ReadonlyMap<string,number>) {
  const real=fuel.events??[];
  const synthetic:FuelEvent[]=[];
  for(const [dayId,grams] of pending){
    if(grams<=0)continue;
    const siblings=orderedFuelEvents(real.filter(e=>e.dayId===dayId),dayIds);
    const after=siblings.length?Math.max(...siblings.map(e=>e.order))+1:1;
    synthetic.push({id:`__fuel_forecast_${dayId}`,dayId,order:after,kind:'consume',supplyId:'auto',grams});
  }
  return projectFuelPlan({...fuel,events:[...real,...synthetic]},dayIds);
}

export function projectFuelOutlook(
  food:Pick<FoodPlan,'mealEvents'|'mealParticipants'>,
  fuel:FuelPlan,dayIds:readonly string[],actual:ReturnType<typeof projectFuelPlan>=projectFuelPlan(fuel,dayIds),
):FuelOutlook {
  const meals=projectFuelMeals(food,fuel,dayIds,[],actual);
  const mealEvents=new Map((food.mealEvents??[]).map(meal=>[meal.id,meal]));
  const pendingLower=new Map<string,number>(),pendingUpper=new Map<string,number>();
  const warnings:string[]=[];
  const blockers=new Set<string>();
  // Explicitly scheduled consumption remains the only authoritative debit.
  const rows=dayIds.map((dayId,i)=>{
    const base=actual.days[i];
    const active=meals.rows.filter(row=>row.dayId===dayId);
    const meaningful=active.filter(row=>{
      const meal=mealEvents.get(row.mealEventId);
      return !!meal&&!meal.fuelFromMeal&&(meal.heated||meal.requirements.includes('stove')||
        !!fuel.mealBudgets?.some(b=>b.mealEventId===row.mealEventId));
    });
    const dayWarnings:string[]=[];
    const hasUnknown=meaningful.some(row=>row.estimatedGrams===null||row.scheduledGrams===null);
    const missingBounds=meaningful.some(row=>row.estimatedMinGrams===null||row.estimatedMaxGrams===null);
    const unallocated=hasUnknown?null:r3(meaningful.reduce((total,row)=>total+
      positive((row.estimatedGrams??0)-(row.scheduledGrams??0)),0));
    const modeledRange=!hasUnknown&&!missingBounds;
    const lower=modeledRange?r3(meaningful.reduce((total,row)=>total+
      positive((row.estimatedMinGrams??0)-(row.scheduledGrams??0)),0)):null;
    const upper=modeledRange?r3(meaningful.reduce((total,row)=>total+
      positive((row.estimatedMaxGrams??0)-(row.scheduledGrams??0)),0)):null;
    const hasDetailed=hasFuelConsumptionEvents(fuel,dayId);
    const dayRecord=fuel.days.find(d=>d.dayId===dayId);
    const hasDailyTotal=!hasDetailed&&dayRecord?.gramsUsed!=null;
    if(hasUnknown)dayWarnings.push('One or more cooking sessions have unknown fuel demand or linked consumption.');
    if(missingBounds&&!hasUnknown)dayWarnings.push('Uncertainty limits are not entered for every fuel-demand estimate.');
    if(hasDailyTotal&&meaningful.length)
      dayWarnings.push('Daily fuel total may already include these meals; no additional fuel is forecast to avoid double counting.');
    if(!hasDetailed&&!hasDailyTotal)
      dayWarnings.push('No recorded consumption for this day; unspecified other fuel use remains unknown.');
    if(base?.endGrams===null)dayWarnings.push('Fuel remaining cannot be confirmed from the ledger.');
    const canReplay=hasDetailed&&modeledRange&&!hasDailyTotal;
    if(canReplay){pendingLower.set(dayId,lower!);pendingUpper.set(dayId,upper!);}
    // If there is a nonzero, unaccounted demand that cannot be replayed, do
    // not publish a confident forecast on this day or ANY subsequent day.
    if(!canReplay&&(meaningful.length>0||!hasDetailed&&!hasDailyTotal))blockers.add(dayId);
    const tareUnknown=fuel.supplies.some(s=>s.countContainerInPack&&s.tareGrams===null);
    const carried=(fuelMass:number|null,tare:number)=>fuelMass===null||tareUnknown?null:
      r3(fuelMass+tare);
    return {dayId,scheduledGrams:base?.requestedGrams??null,endGrams:base?.endGrams??null,
      fuelCarriedStartGrams:carried(base?.startGrams==null?null:base.countedStartGrams,base?.tareMassStartGrams??0),
      fuelCarriedEndGrams:carried(base?.endGrams==null?null:base.countedEndGrams,base?.tareMassEndGrams??0),
      peakFuelCarriedGrams:tareUnknown||base?.startGrams==null||base?.endGrams==null?null:base?.peakCarriedFuelMassGrams??null,
      reserveGapGrams:base?.reserveGapGrams??null,
      mealEstimateGrams:r3(meaningful.reduce((sum,row)=>sum+(row.estimatedGrams??0),0)),
      mealEstimateMinGrams:modeledRange?r3(meaningful.reduce((sum,row)=>sum+(row.estimatedMinGrams??0),0)):null,
      mealEstimateMaxGrams:modeledRange?r3(meaningful.reduce((sum,row)=>sum+(row.estimatedMaxGrams??0),0)):null,
      unallocatedGrams:unallocated,projectedEndBestCaseGrams:null as number|null,
      projectedEndWorstCaseGrams:null as number|null,projectedReserveGapWorstCaseGrams:null as number|null,
      projectedShortfallWorstCaseGrams:null as number|null,warnings:dayWarnings};
  });
  const best=replay(fuel,dayIds,pendingLower),worst=replay(fuel,dayIds,pendingUpper);
  let blocked=false,modelledDayCount=0;
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    if(blockers.has(row.dayId))blocked=true;
    const low=worst.days[i],high=best.days[i];
    if(!blocked&&low?.endGrams!==null&&high?.endGrams!==null&&low&&high){
      row.projectedEndWorstCaseGrams=low.endGrams;
      row.projectedEndBestCaseGrams=high.endGrams;
      row.projectedReserveGapWorstCaseGrams=low.reserveGapGrams;
      row.projectedShortfallWorstCaseGrams=low.shortfallGrams;
      modelledDayCount++;
      if((low.shortfallGrams??0)>0)row.warnings.push('The high-demand estimate cannot be fully met by available fuel.');
      if((low.reserveGapGrams??0)>0)row.warnings.push('The high-demand estimate leaves fuel below the selected reserve.');
    }else{
      row.warnings.push('A bounded forecast is unavailable because preceding demand, measurement or attribution is incomplete.');
    }
  }
  if(modelledDayCount<dayIds.length)warnings.push('Some fuel forecasts are unconfirmed; entering explicit daily consumption and uncertainty limits will improve coverage.');
  if(meals.unknownMealEstimates)warnings.push('Some meal fuel estimates are unknown; no quantities have been invented.');
  const meaningfulRows=meals.rows.filter(r=>{
    const meal=mealEvents.get(r.mealEventId);
    return !!meal&&!meal.fuelFromMeal&&(meal.heated||meal.requirements.includes('stove')||!!fuel.mealBudgets?.some(b=>b.mealEventId===r.mealEventId));
  });
  const allBounded=meaningfulRows.every(r=>r.estimatedMinGrams!==null&&r.estimatedMaxGrams!==null);
  return {days:rows,warnings,estimatedTotalKnownGrams:r3(meaningfulRows.reduce((n,row)=>n+(row.estimatedGrams??0),0)),
    estimatedTotalMinGrams:allBounded?r3(meaningfulRows.reduce((n,row)=>n+(row.estimatedMinGrams??0),0)):null,
    estimatedTotalMaxGrams:allBounded?r3(meaningfulRows.reduce((n,row)=>n+(row.estimatedMaxGrams??0),0)):null,
    modelledDayCount};
}


