/** System 5 / Phase 5: read-only cross-system resupply forecasting and what-if scenarios.
 * The existing Food, Water and Fuel ledgers remain authoritative. Scenarios never
 * persist inventory credits, alter receipts, or mutate the supplied plan.
 *
 * Combined pack maxima are conservative DAY-level upper bounds. Individual meal,
 * water and fuel timelines are not globally time-synchronized; don't claim an
 * exact carried mass at an itinerary stop or time of day.
 */
import type {FoodPlan,FoodForecast} from './food-plan';
import {projectFoodPlan} from './food-plan';
import {materializeResupplyLedgers, type ResupplyLedgerStop, type UnifiedLedgers} from './resupply-ledger';
import {projectFuelPlan} from './fuel-system';
import {projectWaterPlan} from './water-system';
import type {ResupplyPlan,ResupplyEvent,ResupplyScenario} from './resupply-plan';
import {orderedResupplyEvents} from './resupply-plan';

export type ResupplyDayAnalysis={
  dayId:string;day:number;pickupIds:string[];unconfirmedPickups:number;
  foodConsumedGrams:number;waterUsedLiters:number;fuelConsumedGrams:number;
  foodShortfallUnits:number;
  fuelShortfallGrams:number;waterShortfallLiters:number;
  foodEndKnownGrams:number|null;waterEndLiters:number|null;fuelEndGrams:number|null;
  /** Computed from food, water and fuel maxima that may happen at different times. */
  packPeakUpperBoundGrams:number|null;uncertain:boolean;warnings:string[];
};
export type ResupplySegmentAnalysis={
  id:string;startDay:number;endDay:number;pickupIds:string[];
  foodConsumedGrams:number;waterUsedLiters:number;fuelConsumedGrams:number;
  peakUpperBoundGrams:number|null;
  foodShortfallUnits:number;fuelShortfallGrams:number;waterShortfallLiters:number;
  endFoodKnownGrams:number|null;endWaterLiters:number|null;endFuelGrams:number|null;
  uncertain:boolean;
};
export type ResupplyForecast={
  days:ResupplyDayAnalysis[];segments:ResupplySegmentAnalysis[];
  maxPackUpperBoundGrams:number|null;unconfirmedPickups:number;
  daysWithKnownShortage:number;daysWithUncertainty:number;
  totalFoodShortfallUnits:number;totalWaterShortfallLiters:number;totalFuelShortfallGrams:number;
  warnings:string[];
};
export type ResupplyScenarioComparison={
  scenario:ResupplyScenario;baseline:ResupplyForecast;alternative:ResupplyForecast;
  maxMassDifferenceGrams:number|null;comparisonValid:boolean;warnings:string[];
};
const round=(v:number)=>Math.round((v+Number.EPSILON)*1000)/1000;
const inactive=(e:ResupplyEvent)=>['draft','missed','cancelled'].includes(e.status);
const maxOrNull=(values:(number|null)[]):number|null=>values.some(x=>x===null)?null:values.length?Math.max(...values as number[]):null;
const sum=(a:readonly number[])=>round(a.reduce((n,x)=>n+x,0));
const unique=(a:readonly string[])=>[...new Set(a)];

/** Materialize per-day, stop-group and risk summaries without changing any plan. */
export function analyzeResupplyForecast(plan:FoodPlan,dayIds:readonly string[],route:readonly ResupplyLedgerStop[],
  baseGrams:number,builderConsumablesGrams:number,unknownPackMass=false):ResupplyForecast {
  const planEvents=orderedResupplyEvents(plan.resupplyPlan??{version:1,events:[]},dayIds);
  const index=new Map(dayIds.map((d,i)=>[d,i]));
  const active=planEvents.filter(e=>!inactive(e)&&index.has(e.dayId));
  const pickups=new Map<string,string[]>();
  const unconfirmed=new Map<string,number>();
  for(const e of active){
    pickups.set(e.dayId,[...(pickups.get(e.dayId)??[]),e.id]);
    if(['planned','arranged'].includes(e.status))unconfirmed.set(e.dayId,(unconfirmed.get(e.dayId)??0)+1);
  }
  const inventory=projectFoodPlan(plan,dayIds,route,baseGrams,builderConsumablesGrams);
  const linked=materializeResupplyLedgers(plan.resupplyPlan,plan.water,plan.fuelPlan,dayIds,route);
  const water=linked.water?projectWaterPlan(linked.water,dayIds,route):null;
  const fuel=linked.fuel?projectFuelPlan(linked.fuel,dayIds):null;
  const knownTareMissing=linked.fuel?.supplies.some(x=>x.countContainerInPack&&x.tareGrams===null)??false;
  const hasUnknownFuelStarting=fuel?.hasUnknownStartingFuel??false;
  const warnings=unique([
    ...linked.issues.map(i=>`${i.category}: ${i.message}`),
    ...(!dayIds.length?['Add itinerary days to see resupply forecasts.']:[]),
    ...(active.some(e=>!e.foodInventoryLinked&&!e.waterInventoryLinked&&!e.fuelInventoryLinked)
      ?['Some scheduled pickups are logistics-only and do not change inventory.']:[]),
    ...(unknownPackMass?['Some Builder gear weights are unknown; total carried-weight bounds are unavailable.']:[]),
    ...(unconfirmed.size?['Planned and arranged pickups are forecasts, not proof of collection or availability.']:[]),
    'Peak carried mass is a conservative day-level upper bound, not an exact timestamped load.',
  ]);
  const days:ResupplyDayAnalysis[]=dayIds.map((dayId,i)=>{
    const f=inventory.days[i];const w=water?.days[i];const g=fuel?.days[i];
    const uncertain=!!(
      f?.unknownFoodWeights||f?.foodResupplyUncertain||f?.fuelUncertain||
      g?.uncertain||hasUnknownFuelStarting||knownTareMissing||linked.waterQuantityUncertain||
      f?.foodStartGrams===null||f?.foodEndGrams===null||unknownPackMass
    );
    const bounds=f?[f.packStartKnownGrams,f.packEndKnownGrams,...(f.packPeakKnownGrams===undefined?[]:[f.packPeakKnownGrams])]:[];
    return {dayId,day:i+1,pickupIds:pickups.get(dayId)??[],
      unconfirmedPickups:unconfirmed.get(dayId)??0,
      foodConsumedGrams:round(f?.foodConsumedGrams??0),
      waterUsedLiters:round(f?.waterUsedLiters??0),
      fuelConsumedGrams:round(f?.fuelConsumedGrams??0),
      foodShortfallUnits:sum((f?.shortfalls??[]).map(x=>x.missingUnits)),
      fuelShortfallGrams:round(f?.fuelShortfallGrams??0),
      waterShortfallLiters:round(f?.waterShortfallLiters??0),
      foodEndKnownGrams:f?.foodEndGrams??null,
      waterEndLiters:linked.waterQuantityUncertain?null:w?.endLiters??f?.waterEndLiters??null,
      fuelEndGrams:g?g.endGrams:(f?.fuelEndGrams??null),
      packPeakUpperBoundGrams:uncertain?null:(bounds.length?round(Math.max(...bounds)):null),
      uncertain,
      warnings:unique([...(w?.warnings??[]),...(g?.warnings??[]),
        ...(f?.foodResupplyUncertain?['Some food receipts have unknown quantities.']:[]),
        ...(f?.unknownFoodWeights?['Some packed food has unknown mass.']:[]),
        ...(linked.waterQuantityUncertain?['Some linked water receipts have unknown volume.']:[]),
        ...(g?.uncertain?['Fuel quantities or consumption are unknown.']:[])])};
  });
  // Segment boundaries are PICKUP DAYS, not exact stops. We never claim the
  // delivery happened before the day's consumption unless its source ledger says so.
  const boundaries=unique(active.map(e=>e.dayId)).map(id=>index.get(id)!).sort((a,b)=>a-b);
  const segments:ResupplySegmentAnalysis[]=[];
  let start=0;
  const pushSegment=(end:number,ids:string[])=>{
    if(end<start||start>=days.length)return;
    const part=days.slice(start,end+1);
    const last=part[part.length-1];
    segments.push({id:`days-${start+1}-${end+1}`,startDay:start+1,endDay:end+1,
      pickupIds:ids,peakUpperBoundGrams:maxOrNull(part.map(d=>d.packPeakUpperBoundGrams)),
      foodConsumedGrams:sum(part.map(d=>d.foodConsumedGrams)),
      waterUsedLiters:sum(part.map(d=>d.waterUsedLiters)),
      fuelConsumedGrams:sum(part.map(d=>d.fuelConsumedGrams)),
      foodShortfallUnits:sum(part.map(d=>d.foodShortfallUnits)),
      fuelShortfallGrams:sum(part.map(d=>d.fuelShortfallGrams)),
      waterShortfallLiters:sum(part.map(d=>d.waterShortfallLiters)),
      endFoodKnownGrams:last.foodEndKnownGrams,endWaterLiters:last.waterEndLiters,
      endFuelGrams:last.fuelEndGrams,uncertain:part.some(d=>d.uncertain)});
  };
  for(const boundary of boundaries){pushSegment(boundary,pickups.get(dayIds[boundary])??[]);start=boundary+1;}
  pushSegment(days.length-1,[]);
  return {days,segments,maxPackUpperBoundGrams:maxOrNull(days.map(d=>d.packPeakUpperBoundGrams)),
    unconfirmedPickups:days.reduce((n,d)=>n+d.unconfirmedPickups,0),
    daysWithKnownShortage:days.filter(d=>d.foodShortfallUnits>0||d.waterShortfallLiters>0||d.fuelShortfallGrams>0).length,
    daysWithUncertainty:days.filter(d=>d.uncertain).length,
    totalFoodShortfallUnits:sum(days.map(d=>d.foodShortfallUnits)),
    totalWaterShortfallLiters:sum(days.map(d=>d.waterShortfallLiters)),
    totalFuelShortfallGrams:sum(days.map(d=>d.fuelShortfallGrams)),warnings};
}

const hash=(input:string)=>{let n=2166136261;for(const c of input)n=Math.imul(n^c.charCodeAt(0),16777619)>>>0;return n.toString(16);};
const upfrontId=(eventId:string)=>`what-if-${eventId.slice(0,65)}-${hash(eventId)}`;

/** Purely transform a temporary plan. No receipt is invented from a Collected status. */
export function simulateResupplyScenario(plan:ResupplyPlan,scenario:ResupplyScenario,
  dayIds:readonly string[],waterPlan?:FoodPlan['water'],fuelPlan?:FoodPlan['fuelPlan']):{plan:ResupplyPlan;warnings:string[]}{
  const warnings:string[]=[];
  const found=plan.events.find(e=>e.id===scenario.eventId);
  if(scenario.kind==='upfront-food'){
    if(dayIds.length===0)return {plan,warnings:['The trip has no itinerary days.']};
    const newEvents:ResupplyEvent[]=[];
    let nextOrder=-1;
    for(const e of plan.events){
      const move=e.foodInventoryLinked&&!inactive(e)?e.lines.filter(l=>l.category==='food'&&l.foodId):[];
      if(!move.length){newEvents.push({...e});continue;}
      const kept=e.lines.filter(l=>!move.includes(l));
      if(kept.length)newEvents.push({...e,lines:kept});
      newEvents.push({...e,id:upfrontId(e.id),dayId:dayIds[0],waypointId:undefined,time:undefined,
        name:`Upfront: ${e.name}`,order:nextOrder--,foodInventoryLinked:true,
        waterInventoryLinked:false,fuelInventoryLinked:false,foodPosition:'before-breakfast',lines:move});
    }
    warnings.push('Only explicitly linked unified FOOD lines move to Day 1; water and fuel arrivals remain unchanged.');
    warnings.push('This is an inventory/weight comparison, not proof the food could be transported or acquired before departure.');
    return {plan:{...plan,events:newEvents},warnings};
  }
  if(!found)return {plan,warnings:['The selected pickup was removed; the scenario was not applied.']};
  if(scenario.kind==='missed')return {plan:{...plan,events:plan.events.map(e=>e.id===found.id?{...e,status:'missed'}:e)},warnings};
  if(scenario.kind==='partial'){
    const percent=scenario.receiptPercent;
    if(percent===undefined||!Number.isFinite(percent)||percent<0||percent>100)
      return {plan,warnings:['Invalid partial-receipt percentage.']};
    const lines=found.lines.map(l=>{
      const basis=['collected','partially-collected'].includes(found.status)?l.receivedQuantity??null:l.quantity;
      return {...l,receivedQuantity:basis===null?null:round(basis*percent/100)};
    });
    return {plan:{...plan,events:plan.events.map(e=>e.id===found.id?{...e,status:'partially-collected',lines}:e)},
      warnings:['Partial receipts use a percentage of the status-aware expected/recorded quantities; unknown receipts stay unknown.']};
  }
  const from=dayIds.indexOf(found.dayId),delay=scenario.delayDays;
  if(from<0||delay===undefined||!Number.isSafeInteger(delay)||delay<1||delay>7)
    return {plan,warnings:['Cannot delay: invalid day or delay length.']};
  const target=dayIds[from+delay];
  if(!target){warnings.push('Delayed pickup falls after the trip and is treated as missed.');
    return {plan:{...plan,events:plan.events.map(e=>e.id===found.id?{...e,status:'missed'}:e)},warnings};}
  const other=plan.events.filter(e=>e.id!==found.id&&e.dayId===target);
  let waterOrder=Math.max(-1,...(waterPlan?.events??[]).filter(e=>e.dayId===target).map(e=>e.position),
    ...other.flatMap(e=>e.waterInventoryLinked?e.lines.flatMap(l=>l.waterPosition===undefined?[]:[l.waterPosition]):[]));
  let fuelOrder=Math.max(-1,...(fuelPlan?.events??[]).filter(e=>e.dayId===target).map(e=>e.order),
    ...other.flatMap(e=>e.fuelInventoryLinked?e.lines.flatMap(l=>l.fuelOrder===undefined?[]:[l.fuelOrder]):[]));
  const lines=found.lines.map(l=>({...l,
    ...(found.waterInventoryLinked&&l.category==='water'?{waterPosition:++waterOrder}:{}),
    ...(found.fuelInventoryLinked&&l.category==='fuel'?{fuelOrder:++fuelOrder}:{})}));
  if(waterOrder>9999||fuelOrder>9999)return {plan,warnings:['No safe event positions remain on the destination day.']};
  const order=Math.max(-1,...other.map(e=>e.order))+1;
  if(order>10000)return {plan,warnings:['No available pickup ordering slot on the destination day.']};
  warnings.push('The delayed pickup is placed after existing events on its new day. Exact collection time and stop are unknown.');
  const replacement:ResupplyEvent={...found,dayId:target,order,waypointId:undefined,time:undefined,
    foodPosition:'after-dinner',lines};
  return {plan:{...plan,events:plan.events.map(e=>e.id===found.id?replacement:e)},warnings};
}

/** Compare a saved scenario to the active forecast; never call onChange or edit original data. */
export function compareResupplyScenario(foodPlan:FoodPlan,scenario:ResupplyScenario,dayIds:readonly string[],
  route:readonly ResupplyLedgerStop[],baseGrams:number,builderConsumablesGrams:number,unknownPackMass=false):ResupplyScenarioComparison{
  const baseline=analyzeResupplyForecast(foodPlan,dayIds,route,baseGrams,builderConsumablesGrams,unknownPackMass);
  const simulated=simulateResupplyScenario(foodPlan.resupplyPlan??{version:1,events:[]},scenario,dayIds,foodPlan.water,foodPlan.fuelPlan);
  const alternative=analyzeResupplyForecast({...foodPlan,resupplyPlan:simulated.plan},dayIds,route,baseGrams,builderConsumablesGrams,unknownPackMass);
  const issues=materializeResupplyLedgers(simulated.plan,foodPlan.water,foodPlan.fuelPlan,dayIds,route).issues;
  const warnings=unique([...simulated.warnings,...issues.map(i=>i.message)]);
  const comparisonValid=issues.length===0&&!simulated.warnings.some(w=>/was not applied|No safe|Cannot delay|No available pickup/.test(w));
  const a=alternative.maxPackUpperBoundGrams,b=baseline.maxPackUpperBoundGrams;
  return {scenario,baseline,alternative,comparisonValid,
    maxMassDifferenceGrams:!comparisonValid||a===null||b===null?null:round(a-b),warnings};
}

