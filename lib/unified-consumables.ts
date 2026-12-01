/** System 7 / v134: read-only, source-linked inventory event normalization.
 * Source projections are authoritative: never persist these events or re-credit a unified pickup.
 * Sort order is deterministic for display, but NOT necessarily a cross-system clock order.
 */
import {projectFoodPlan,type FoodPlan,type FoodTransactionTrace} from './food-plan';
import {mealWaterQuantity,mealFuelCoverage} from './meal-resources';
import {createConsumablesSources,type ConsumablesSources} from './consumables-sources';
import {unifiedFuelIds, unifiedWaterId, type ResupplyLedgerStop} from './resupply-ledger';

export type UnifiedCategory='food'|'water'|'fuel'|'resupply';
export type UnifiedEventKind='add'|'consume'|'discard'|'transfer'|'treat'|'handoff'|'pickup'|'unknown';
export type UnifiedTiming='day-start'|'meal-slot'|'local-order'|'clock'|'day-only';
export type UnifiedEvidence='recorded'|'planned'|'estimated'|'unknown';
export type UnifiedEvent = {
  /** Namespace includes originating system AND stable line/event ID. */
  id:string; sourceId:string; category:UnifiedCategory; origin:string;
  dayId:string; label:string; kind:UnifiedEventKind;
  /** References the same stock identity used by the source system, if applicable. */
  itemId?:string; waypointId?:string; afterWaypointId?:string; pickupId?:string; participantId?:string; mealEventId?:string; waterEventId?:string; amountBasis?:import("./fuel-planning").FuelAmountBasis;
  unit:string; requested:number|null; fulfilled:number|null; delta:number|null;
  /** Change to the known source subtotal, even when full fulfillment is uncertain. */
  knownDeltaUnits?:number;
  /** After-event quantity in item's unit. null = not knowable, undefined = not exposed. */
  balanceAfter?:number|null;
  /** Water-only clean inventory after this transaction. */
  cleanBalanceAfter?:number;
  /** 'item' refers to the individual supply; 'category' to total category stock. */
  balanceScope?:'item'|'category';
  timing:UnifiedTiming; localPosition:number; clock?:string;
  evidence:UnifiedEvidence; warnings:string[];
  /** Cross-ledger tie-break is display only; never a dependency rule. */
  displayOrder:number;
};
export type UnifiedIssue={code:string;dayId?:string;eventId?:string;message:string;severity:'warning'|'info'};
export type UnifiedDay={dayId:string;events:UnifiedEvent[];counts:Record<UnifiedCategory,number>;
  missingData:boolean;crossSystemOrderKnown:boolean;warnings:string[]};
export type UnifiedConsumablesTimeline={version:1;days:UnifiedDay[];events:UnifiedEvent[];issues:UnifiedIssue[];
  /** Per-category quantities are never added together across incompatible units. */
  eventCount:number;unknownCount:number;sourceCounts:Record<UnifiedCategory,number>};

const r=(n:number)=>Math.round((n+Number.EPSILON)*100000)/100000;
const categories:UnifiedCategory[]=['food','water','fuel','resupply'];
const dayOrder=(ids:readonly string[])=>new Map(ids.map((id,index)=>[id,index]));
const noTime='Cross-system order is unresolved for at least one event on this day. Local ledger positions and meal slots are preserved, not converted to invented clock times.';

/** No mutations to the caller's FoodPlan, sub-ledgers, or resupply events. */
export function normalizeConsumablesTimeline(plan:FoodPlan,dayIds:readonly string[],route:readonly ResupplyLedgerStop[]=[],sources:ConsumablesSources=createConsumablesSources(plan,dayIds,route),foodTrace?:FoodTransactionTrace):UnifiedConsumablesTimeline {
  const order=dayOrder(dayIds),knownDays=new Set(dayIds);
  const issues:UnifiedIssue[]=[],all:UnifiedEvent[]=[],ids=new Set<string>();
  let seq=0;
  const issue=(code:string,message:string,dayId?:string,eventId?:string,severity:'warning'|'info'='warning')=>
    issues.push({code,message,...(dayId?{dayId}:{}),...(eventId?{eventId}:{}),severity});
  const push=(event:Omit<UnifiedEvent,'displayOrder'>)=>{
    if(!knownDays.has(event.dayId)){issue('removed-day',`Source ${event.origin} refers to a removed day.`,event.dayId,event.id);return;}
    if(ids.has(event.id)){issue('duplicate-source',`Duplicate normalized transaction ${event.id} was rejected.`,event.dayId,event.id);return;}
    ids.add(event.id);all.push({...event,displayOrder:seq++});
  };
  const source=(category:UnifiedCategory,origin:string,sourceId:string)=>`${category}:${origin}:${sourceId}`;
  const evidencePickup=(status:string):UnifiedEvidence=>['collected','partially-collected'].includes(status)?'recorded':'planned';

  const foods=new Map(plan.foods.map(f=>[f.id,f]));
  const linkedPickupIndex=new Map((plan.resupplyPlan?.events??[]).map(e=>[e.id,e]));
  // The forecast's own trace is the authority for ingredient-level outcomes.
  // Standalone callers still use the same engine; shared reports supply its trace.
  const trace=foodTrace??{entries:[],issues:[]};
  if(!foodTrace)projectFoodPlan(plan,dayIds,route,0,0,sources,trace);
  for(const problem of trace.issues)issue(problem.code,problem.message,problem.dayId,problem.eventId);
  for(const entry of trace.entries){
    const food=foods.get(entry.foodId);if(!food)continue;
    const origin=entry.pickupId?'unified-line':'meal-ingredient';
    const fulfilled=entry.fulfilled===null?null:r(entry.fulfilled);
    const delta=fulfilled===null?null:entry.kind==='consume'?-fulfilled:fulfilled;
    push({id:entry.id,sourceId:entry.id.split(':').slice(2).join(':'),category:'food',origin,dayId:entry.dayId,label:food.name,kind:entry.kind,itemId:entry.foodId,
      ...(entry.pickupId?{pickupId:entry.pickupId}:{}),...(entry.waypointId?{waypointId:entry.waypointId}:{}),
      unit:food.unitType==='g'?'g':'units',requested:entry.requested,fulfilled,delta,knownDeltaUnits:entry.knownDeltaUnits,balanceAfter:entry.after===null?null:r(entry.after),balanceScope:'item',timing:entry.routeOrdered?'local-order':'meal-slot',localPosition:entry.position,
      evidence:entry.requested===null?'unknown':entry.pickupId?evidencePickup(linkedPickupIndex.get(entry.pickupId)?.status??'planned'):'planned',warnings:entry.warnings});
  }
  const linked=sources.linked;
  for(const v of linked.issues)issue(`resupply-${v.code}`,v.message,linkedPickupIndex.get(v.eventId)?.dayId,v.lineId);
  const waterPickupByVirtual=new Map<string,{pickupId:string;lineId:string}>();
  const fuelPickupByVirtual=new Map<string,{pickupId:string;lineId:string}>();
  for(const pickup of plan.resupplyPlan?.events??[])for(const line of pickup.lines){
    if(line.category==='water'&&pickup.waterInventoryLinked)waterPickupByVirtual.set(unifiedWaterId(line.id),{pickupId:pickup.id,lineId:line.id});
    if(line.category==='fuel'&&pickup.fuelInventoryLinked)fuelPickupByVirtual.set(unifiedFuelIds(line.id).eventId,{pickupId:pickup.id,lineId:line.id});
  }
  const water=sources.waterPlan;
  if(water){
    const projection=sources.water;
      const byId=new Map((projection.eventBalances??[]).map(b=>[b.id,b]));
      for(const item of water.events??[]){
        const b=byId.get(item.id);if(!b)continue;
        const virtual=waterPickupByVirtual.get(item.id);
        const kind:UnifiedEventKind=item.kind==='refill'?'add':item.kind==='consume'?'consume':item.kind==='discard'?'discard':item.kind==='treat'?'treat':'transfer';
        const delta=kind==='add'?b.fulfilledLiters:kind==='consume'||kind==='discard'?-b.fulfilledLiters:0;
        push({id:source('water',virtual?'unified-line':item.automatic?.kind==='meal'?'meal-water':item.automatic?'automatic-water':'event',virtual?.lineId??item.id),sourceId:item.id,
          category:'water',origin:virtual?'unified-line':item.automatic?.kind==='meal'?'meal-water':item.automatic?'automatic-water':'water-event',dayId:item.dayId,
          ...(item.automatic?.mealEventId?{mealEventId:item.automatic.mealEventId}:{}),label:item.automatic?.label??(item.allocation&&!item.containerId?'Shared water':undefined)??(water.containers??[]).find(c=>c.id===item.containerId)?.name??'Water container',kind,
          ...(item.automatic||item.allocation&&!item.containerId?{}:{itemId:item.containerId}),...(item.waypointId?{waypointId:item.waypointId}:{}),...(item.afterWaypointId?{afterWaypointId:item.afterWaypointId}:{}),
          ...(virtual?{pickupId:virtual.pickupId}:{}),...(item.participantId?{participantId:item.participantId}:{}),
          unit:'L',requested:b.requestedLiters,fulfilled:b.fulfilledLiters,delta,balanceAfter:b.totalAfterLiters,cleanBalanceAfter:b.cleanAfterLiters,balanceScope:'category',
          timing:'local-order',localPosition:item.position,
          evidence:virtual?evidencePickup(linkedPickupIndex.get(virtual.pickupId)?.status??'planned'):item.automatic?.kind==='drinking'?'estimated':'planned',warnings:[...b.warnings]});
      }
  }
  for(const receipt of linked.receipts.filter(r=>r.category==='water'&&r.requested===null)){
    const pickup=linkedPickupIndex.get(receipt.eventId);if(!pickup)continue;
    push({id:source('water','unconfirmed-line',receipt.lineId),sourceId:receipt.lineId,category:'water',origin:'unconfirmed-receipt',
      dayId:pickup.dayId,label:'Unconfirmed water receipt',kind:'unknown',unit:'L',requested:null,fulfilled:null,
      delta:null,balanceAfter:null,timing:pickup.time?'clock':'day-only',localPosition:pickup.order,
      ...(pickup.time?{clock:pickup.time}:{}),pickupId:pickup.id,evidence:'unknown',warnings:['Water arrival is not confirmed; no water was credited.']});
  }
  for(const meal of plan.mealEvents??[]){
    if(!knownDays.has(meal.dayId))continue;
    const liters=meal.waterFromMeal?mealWaterQuantity(plan,meal):0;
    if(meal.waterFromMeal&&(liters===null||(!water&&liters>0)))push({id:source('water','meal-unknown',meal.id),sourceId:meal.id,category:'water',origin:'meal-water',mealEventId:meal.id,dayId:meal.dayId,label:meal.label,kind:'unknown',unit:'L',requested:liters,fulfilled:null,delta:null,timing:'day-only',localPosition:9999,evidence:'unknown',warnings:[liters===null?'Meal water quantity unknown.':'Water inventory not configured.']});
    if(mealFuelCoverage(plan,meal)==='meal'&&meal.fuelGrams!==0&&!sources.fuelPlan)push({id:source('fuel','meal-unknown',meal.id),sourceId:meal.id,category:'fuel',origin:'meal-fuel',mealEventId:meal.id,amountBasis:meal.fuelAmountBasis,dayId:meal.dayId,label:meal.label,kind:'unknown',unit:'g',requested:meal.fuelGrams??null,fulfilled:null,delta:null,timing:'day-only',localPosition:9999,evidence:'unknown',warnings:['Fuel inventory not configured.']});
  }
  if(linked.waterQuantityUncertain)issue('unknown-water-receipt','At least one linked water arrival has unknown quantity. Totals after that arrival are incomplete.');

  const fuel=sources.fuelPlan;
  if(!fuel)for(const w of plan.water?.events??[]){
    if(w.kind!=='treat'||w.treatmentMethod!=='boil'||w.treatmentFuelGrams===undefined)continue;
    push({id:source('fuel','water-unknown',w.id),sourceId:w.id,category:'fuel',origin:'water-fuel',waterEventId:w.id,amountBasis:w.treatmentFuelAmountBasis,dayId:w.dayId,label:'Water treatment fuel',kind:'unknown',unit:'g',requested:w.treatmentFuelGrams,fulfilled:null,delta:null,timing:'day-only',localPosition:9999,evidence:'unknown',warnings:['Fuel inventory not configured.']});
  }
  if(fuel&&sources.fuel){
    const report=sources.fuel;
    const results=new Map((report.eventResults??[]).map(row=>[row.eventId,row]));
    const supplies=new Map(fuel.supplies.map(s=>[s.id,s]));
    const consumeDaySet=new Set((fuel.events??[]).filter(e=>e.kind==='consume').map(e=>e.dayId));
    for(const supply of fuel.supplies){
      if(!supply.availableDayId||supply.arrivalEventId)continue;
      push({id:source('fuel','day-arrival',supply.id),sourceId:supply.id,category:'fuel',origin:'day-arrival',
        dayId:supply.availableDayId,label:supply.name,kind:'add',itemId:supply.id,unit:'g',
        requested:supply.startingGrams,fulfilled:supply.startingGrams,delta:supply.startingGrams,
        timing:'day-start',localPosition:-1,evidence:supply.startingGrams===null?'unknown':'planned',warnings:supply.startingGrams===null?['Fuel amount unknown.']:[]});
    }
    const nativeFuelIds=new Set((plan.fuelPlan?.events??[]).map(e=>e.id));
    for(const event of fuel.events??[]){
      const result=results.get(event.id);if(!result)continue;
      const supply=supplies.get(event.supplyId);
      const virtual=fuelPickupByVirtual.get(event.id);
      const kind:UnifiedEventKind=event.kind==='consume'?'consume':event.kind==='resupply'?'add':event.kind==='handoff'?'handoff':'discard';
      const requested=kind==='add'?supply?.startingGrams??null:kind==='consume'?result.requestedGrams:0;
      const fulfilled=kind==='add'?requested:kind==='consume'?result.shortfallGrams===null?null:result.fulfilledGrams:0;
      const delta=kind==='add'?fulfilled:kind==='consume'?(fulfilled===null?null:-fulfilled):0;
      push({id:source('fuel',virtual?'unified-line':'event',virtual?.lineId??event.id),sourceId:event.id,
        category:'fuel',origin:virtual?'unified-line':event.waterEventId?'water-fuel':event.mealEventId&&!nativeFuelIds.has(event.id)?'meal-fuel':'fuel-event',dayId:event.dayId,
        ...(event.waterEventId?{waterEventId:event.waterEventId}:{}),...(event.amountBasis?{amountBasis:event.amountBasis}:{}),
        ...(event.mealEventId&&!nativeFuelIds.has(event.id)&&!virtual?{mealEventId:event.mealEventId}:{}),
        label:event.waterEventId?'Water treatment fuel':!nativeFuelIds.has(event.id)&&event.mealEventId&&!virtual?(plan.mealEvents?.find(m=>m.id===event.mealEventId)?.label??'Meal fuel'):supply?.name??(event.supplyId==='auto'?'Automatic fuel allocation':'Fuel supply'),kind,
        itemId:event.supplyId,...(event.waypointId?{waypointId:event.waypointId}:{}),...(event.afterWaypointId?{afterWaypointId:event.afterWaypointId}:{}),
        ...(virtual?{pickupId:virtual.pickupId}:{}),...(event.participantId?{participantId:event.participantId}:{}),
        unit:'g',requested,fulfilled,delta,balanceAfter:result.remainingTotalGrams,balanceScope:'category',
        timing:event.time?'clock':'local-order',localPosition:event.order,
        ...(event.time?{clock:event.time}:{}),evidence:requested===null?'unknown':virtual?evidencePickup(linkedPickupIndex.get(virtual.pickupId)?.status??'planned'):'planned',
        warnings:[...result.warnings]});
    }
    for(const day of report.days){
      if(consumeDaySet.has(day.dayId))continue;
      // Even missing daily usage can be genuinely unknown in the fuel engine.
      const row=fuel.days.find(d=>d.dayId===day.dayId);
      const requested=row?.gramsUsed??null;
      push({id:source('fuel','daily-use',day.dayId),sourceId:day.dayId,category:'fuel',origin:'fuel-day',dayId:day.dayId,
        label:'Daily fuel consumption',kind:requested===null?'unknown':'consume',unit:'g',
        requested,fulfilled:day.shortfallGrams===null?null:day.fulfilledGrams,
        delta:day.shortfallGrams===null?null:-day.fulfilledGrams,balanceAfter:day.endGrams,balanceScope:'category',
        timing:'day-only',localPosition:9999,evidence:requested===null?'unknown':'planned',warnings:[...day.warnings]});
    }
  }
  for(const receipt of linked.receipts.filter(r=>r.category==='fuel'&&r.requested===null)){
    const virtual=unifiedFuelIds(receipt.lineId).eventId;
    if(ids.has(source('fuel','unified-line',receipt.lineId)))continue; // The native event already represents unknown fuel.
    const pickup=linkedPickupIndex.get(receipt.eventId);if(!pickup)continue;
    push({id:source('fuel','unconfirmed-line',receipt.lineId),sourceId:virtual,category:'fuel',origin:'unconfirmed-receipt',
      dayId:pickup.dayId,label:'Unknown fuel receipt',kind:'unknown',unit:'g',requested:null,fulfilled:null,
      delta:null,timing:pickup.time?'clock':'day-only',localPosition:pickup.order,
      ...(pickup.time?{clock:pickup.time}:{}),pickupId:pickup.id,evidence:'unknown',warnings:['Fuel receipt quantity is unknown.']});
  }

  // Pickup marker is an annotation ONLY. Its three inventory lines are already represented above.
  for(const pickup of plan.resupplyPlan?.events??[]){
    if(!pickup.dayId)continue;
    push({id:source('resupply','pickup',pickup.id),sourceId:pickup.id,category:'resupply',origin:'pickup-marker',
      dayId:pickup.dayId,label:pickup.name,kind:'pickup',unit:'',requested:0,fulfilled:0,delta:0,
      ...(pickup.waypointId?{waypointId:pickup.waypointId}:{}),pickupId:pickup.id,
      timing:pickup.time?'clock':'local-order',localPosition:pickup.order,
      ...(pickup.time?{clock:pickup.time}:{}),evidence:evidencePickup(pickup.status),warnings:[]});
  }

  // This is a partial order: within-system event order is authoritative. Without clock
  // timestamps for EVERY event, a sorted list must not imply global precedence.
  const rank=new Map(categories.map((name,index)=>[name,index]));
  all.sort((a,b)=>(order.get(a.dayId)??Infinity)-(order.get(b.dayId)??Infinity)||
    (rank.get(a.category)??99)-(rank.get(b.category)??99)||
    a.localPosition-b.localPosition||a.displayOrder-b.displayOrder||a.id.localeCompare(b.id));
  const days=dayIds.map(dayId=>{
    const events=all.filter(e=>e.dayId===dayId);
    const involved=new Set(events.filter(e=>e.category!=='resupply').map(e=>e.category));
    const allClocked=events.every(e=>e.timing==='clock'&&!!e.clock);
    const distinctClocks=new Set(events.map(e=>e.clock)).size===events.length;
    const crossSystemOrderKnown=involved.size<=1||allClocked&&distinctClocks;
    const missingData=events.some(e=>e.evidence==='unknown'||e.requested===null||e.fulfilled===null||e.delta===null);
    const warnings=[...(involved.size>1&&!crossSystemOrderKnown?[noTime]:[]),
      ...(missingData?['Unknown amounts prevent a complete event-level forecast.']:[])];
    const counts=Object.fromEntries(categories.map(c=>[c,events.filter(e=>e.category===c).length])) as Record<UnifiedCategory,number>;
    return {dayId,events,counts,missingData,crossSystemOrderKnown,warnings};
  });
  const sourceCounts=Object.fromEntries(categories.map(c=>[c,all.filter(e=>e.category===c).length])) as Record<UnifiedCategory,number>;
  return {version:1,days,events:all,issues,eventCount:all.length,
    unknownCount:all.filter(e=>e.delta===null||e.evidence==='unknown').length,sourceCounts};
}








