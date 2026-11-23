/** System 7 / v134: read-only, source-linked inventory event normalization.
 * Source projections are authoritative: never persist these events or re-credit a unified pickup.
 * Sort order is deterministic for display, but NOT necessarily a cross-system clock order.
 */
import {scheduledMeals, type FoodPlan, type MealSlot} from './food-plan';
import {linkedFoodArrivals, foodPositionIndex} from './resupply-food';
import {materializeResupplyLedgers, unifiedFuelIds, unifiedWaterId, type ResupplyLedgerStop} from './resupply-ledger';
import {projectWaterPlan, type WaterEvent} from './water-system';
import {projectFuelPlan, type FuelEvent} from './fuel-system';
import {projectOtherConsumables} from './other-consumables';

export type UnifiedCategory='food'|'water'|'fuel'|'other'|'resupply';
export type UnifiedEventKind='add'|'consume'|'discard'|'transfer'|'treat'|'handoff'|'pickup'|'unknown';
export type UnifiedTiming='day-start'|'meal-slot'|'local-order'|'clock'|'day-only';
export type UnifiedEvidence='recorded'|'planned'|'estimated'|'unknown';
export type UnifiedEvent = {
  /** Namespace includes originating system AND stable line/event ID. */
  id:string; sourceId:string; category:UnifiedCategory; origin:string;
  dayId:string; label:string; kind:UnifiedEventKind;
  /** References the same stock identity used by the source system, if applicable. */
  itemId?:string; waypointId?:string; pickupId?:string; participantId?:string;
  unit:string; requested:number|null; fulfilled:number|null; delta:number|null;
  /** After-event quantity in item's unit. null = not knowable, undefined = not exposed. */
  balanceAfter?:number|null;
  /** 'item' refers to the individual supply; 'category' to total category stock. */
  balanceScope?:'item'|'category';
  /** Other Consumables source provides known event mass deltas already; others wait for v135. */
  knownMassDeltaGrams?:number|null;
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
const categories:UnifiedCategory[]=['food','water','fuel','other','resupply'];
const dayOrder=(ids:readonly string[])=>new Map(ids.map((id,index)=>[id,index]));
const mealPosition:Record<MealSlot,number>={snacks:-1,breakfast:1,lunch:3,dinner:5};
const noTime='Cross-system order is unresolved for at least one event on this day. Local ledger positions and meal slots are preserved, not converted to invented clock times.';

/** No mutations to the caller's FoodPlan, sub-ledgers, or resupply events. */
export function normalizeConsumablesTimeline(plan:FoodPlan,dayIds:readonly string[],route:readonly ResupplyLedgerStop[]=[]):UnifiedConsumablesTimeline {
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
  const foodStock=new Map(plan.foods.map(f=>[f.id,f.startingUnits as number|null]));
  const linkedPickupIndex=new Map((plan.resupplyPlan?.events??[]).map(e=>[e.id,e]));
  const foodArrivals=linkedFoodArrivals(plan.resupplyPlan);
  const scheduled=scheduledMeals(plan);
  const foodAction=(dayId:string,id:string,origin:string,kind:'add'|'consume'|'unknown',foodId:string,requested:number|null,
    position:number,evidence:UnifiedEvidence,pickupId?:string,waypointId?:string,warnings:string[]=[])=>{
    if(ids.has(id)){issue('duplicate-source',`Duplicate food transaction ${id} was ignored rather than debited twice.`,dayId,id);return;}
    const food=foods.get(foodId);
    if(!food){issue('missing-food',`Food event ${id} references a removed inventory item.`,dayId,id);return;}
    const before=foodStock.get(foodId)??null;
    let fulfilled:number|null=null,balanceAfter:number|null=null,delta:number|null=null;
    const currentWarnings=[...warnings];
    if(requested===null||before===null){
      if(requested===null)currentWarnings.push('Quantity unknown; later balance cannot be verified.');
      else currentWarnings.push('Earlier unknown receipt or consumption prevents a confirmed balance.');
      foodStock.set(foodId,null);
    } else if(kind==='consume') {
      fulfilled=r(Math.min(before,requested));delta=-fulfilled;balanceAfter=r(before-fulfilled);foodStock.set(foodId,balanceAfter);
      if(fulfilled<requested)currentWarnings.push(`Insufficient stock: ${r(requested-fulfilled)} ${food.unitType==='g'?'g':'units'} missing.`);
    } else {
      fulfilled=requested;delta=requested;balanceAfter=r(before+requested);foodStock.set(foodId,balanceAfter);
    }
    push({id,sourceId:id.split(':').slice(2).join(':'),category:'food',origin,dayId,label:food.name,kind,
      itemId:foodId,...(pickupId?{pickupId}:{}),...(waypointId?{waypointId}:{}),unit:food.unitType==='g'?'g':'units',
      requested,fulfilled,delta,balanceAfter,balanceScope:'item',timing:'meal-slot',
      localPosition:position,evidence:requested===null?'unknown':evidence,warnings:currentWarnings});
  };
  for(const dayId of dayIds){
    type FoodTask={pos:number;secondary:number;id:string;run:()=>void};
    const tasks:FoodTask[]=[];
    for(const arrival of foodArrivals.filter(a=>a.dayId===dayId)){
      const pickup=linkedPickupIndex.get(arrival.eventId);
      const pos=foodPositionIndex(arrival.position);
      const id=source('food','unified-line',arrival.lineId);
      tasks.push({pos,secondary:pickup?.order??0,id,run:()=>foodAction(dayId,id,'unified-line',arrival.quantity===null?'unknown':'add',
        arrival.foodId,arrival.quantity,pos,arrival.uncertain?'unknown':evidencePickup(arrival.status),arrival.eventId,pickup?.waypointId,
        arrival.uncertain?['Pickup receipt quantity is unconfirmed.']:[])});
    }
    for(const meal of scheduled.filter(m=>m.dayId===dayId)){
      const id=source('food','meal-ingredient',meal.id);
      const pos=mealPosition[meal.slot];
      tasks.push({pos,secondary:0,id,run:()=>foodAction(dayId,id,'meal-ingredient','consume',meal.foodId,meal.units,pos,'planned')});
    }
    tasks.sort((a,b)=>a.pos-b.pos||a.secondary-b.secondary||a.id.localeCompare(b.id));
    tasks.forEach(t=>t.run());
  }
  for(const meal of scheduled)if(!knownDays.has(meal.dayId))issue('orphaned-meal',`Meal ingredient ${meal.id} refers to a removed day.`);

  // Reuse specialized, status-aware Water/Fuel ledger projections (never add independent credits).
  const linked=materializeResupplyLedgers(plan.resupplyPlan,plan.water,plan.fuelPlan,dayIds,route);
  for(const v of linked.issues)issue(`resupply-${v.code}`,v.message,linkedPickupIndex.get(v.eventId)?.dayId,v.lineId);
  const waterPickupByVirtual=new Map<string,{pickupId:string;lineId:string}>();
  const fuelPickupByVirtual=new Map<string,{pickupId:string;lineId:string}>();
  for(const pickup of plan.resupplyPlan?.events??[])for(const line of pickup.lines){
    if(line.category==='water'&&pickup.waterInventoryLinked)waterPickupByVirtual.set(unifiedWaterId(line.id),{pickupId:pickup.id,lineId:line.id});
    if(line.category==='fuel'&&pickup.fuelInventoryLinked)fuelPickupByVirtual.set(unifiedFuelIds(line.id).eventId,{pickupId:pickup.id,lineId:line.id});
  }
  const water=linked.water??plan.water;
  if(water){
    const projection=projectWaterPlan(water,dayIds,route);
      const byId=new Map((projection.eventBalances??[]).map(b=>[b.id,b]));
      for(const item of water.events??[]){
        const b=byId.get(item.id);if(!b)continue;
        const virtual=waterPickupByVirtual.get(item.id);
        const kind:UnifiedEventKind=item.kind==='refill'?'add':item.kind==='consume'?'consume':item.kind==='discard'?'discard':item.kind==='treat'?'treat':'transfer';
        const delta=kind==='add'?b.fulfilledLiters:kind==='consume'||kind==='discard'?-b.fulfilledLiters:0;
        push({id:source('water',virtual?'unified-line':'event',virtual?.lineId??item.id),sourceId:item.id,
          category:'water',origin:virtual?'unified-line':'water-event',dayId:item.dayId,
          label:(water.containers??[]).find(c=>c.id===item.containerId)?.name??'Water container',kind,
          itemId:item.containerId,...(item.waypointId?{waypointId:item.waypointId}:{}),
          ...(virtual?{pickupId:virtual.pickupId}:{}),...(item.participantId?{participantId:item.participantId}:{}),
          unit:'L',requested:item.liters,fulfilled:b.fulfilledLiters,delta,balanceAfter:b.totalAfterLiters,balanceScope:'category',
          timing:'local-order',localPosition:item.position,
          evidence:virtual?evidencePickup(linkedPickupIndex.get(virtual.pickupId)?.status??'planned'):'planned',warnings:[...b.warnings]});
      }
  }
  for(const receipt of linked.receipts.filter(r=>r.category='water'&&r.requested===null)){
    const pickup=linkedPickupIndex.get(receipt.eventId);if(!pickup)continue;
    push({id:source('water','unconfirmed-line',receipt.lineId),sourceId:receipt.lineId,category:'water',origin:'unconfirmed-receipt',
      dayId:pickup.dayId,label:'Unconfirmed water receipt',kind:'unknown',unit:'L',requested:null,fulfilled:null,
      delta:null,balanceAfter:null,timing:pickup.time?'clock':'day-only',localPosition:pickup.order,
      ...(pickup.time?{clock:pickup.time}:{}),pickupId:pickup.id,evidence:'unknown',warnings:['Water arrival is not confirmed; no water was credited.']});
  }
  if(linked.waterQuantityUncertain)issue('unknown-water-receipt','At least one linked water arrival has unknown quantity. Totals after that arrival are incomplete.');

  const fuel=linked.fuel??plan.fuelPlan;
  if(fuel){
    const report=projectFuelPlan(fuel,dayIds);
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
    for(const event of fuel.events??[]){
      const result=results.get(event.id);if(!result)continue;
      const supply=supplies.get(event.supplyId);
      const virtual=fuelPickupByVirtual.get(event.id);
      const kind:UnifiedEventKind=event.kind==='consume'?'consume':event.kind==='resupply'?'add':event.kind==='handoff'?'handoff':'discard';
      const requested=kind==='add'?supply?.startingGrams??null:kind==='consume'?result.requestedGrams:0;
      const fulfilled=kind==='add'?requested:kind==='consume'?result.shortfallGrams===null?null:result.fulfilledGrams:0;
      const delta=kind==='add'?fulfilled:kind==='consume'?(fulfilled===null?null:-fulfilled):0;
      push({id:source('fuel',virtual?'unified-line':'event',virtual?.lineId??event.id),sourceId:event.id,
        category:'fuel',origin:virtual?'unified-line':'fuel-event',dayId:event.dayId,
        label:supply?.name??(event.supplyId==='auto'?'Automatic fuel allocation':'Fuel supply'),kind,
        itemId:event.supplyId,...(event.waypointId?{waypointId:event.waypointId}:{}),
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

  const other=projectOtherConsumables(plan.otherConsumables,dayIds,plan.resupplyPlan?.events??[]);
  const otherSupplies=new Map((plan.otherConsumables?.supplies??[]).map(s=>[s.id,s]));
  const otherEvents=new Map((plan.otherConsumables?.events??[]).map(e=>[e.id,e]));
  for(const trace of other.trace){
    const event=otherEvents.get(trace.eventId),supply=otherSupplies.get(trace.supplyId);
    const kind:UnifiedEventKind=trace.kind==='use'?'consume':trace.kind==='replenish'?'add':'discard';
    const delta=trace.kind==='use'?(trace.fulfilled===null?null:-trace.fulfilled):trace.kind==='replenish'?trace.fulfilled:0;
    push({id:source('other','event',trace.eventId),sourceId:trace.eventId,category:'other',origin:'other-event',
      dayId:trace.dayId,label:supply?.name??'Other supply',kind,itemId:trace.supplyId,
      ...(event?.waypointId?{waypointId:event.waypointId}:{}),...(event?.resupplyEventId?{pickupId:event.resupplyEventId}:{}),
      ...(supply?.participantId?{participantId:supply.participantId}:{}),
      unit:trace.kind==='discard-waste'?'g':supply?.unit==='custom'?supply.customUnit??'custom':supply?.unit??'units',
      requested:trace.requested,fulfilled:trace.fulfilled,delta,balanceAfter:trace.after,balanceScope:'item',
      knownMassDeltaGrams:trace.knownMassDeltaGrams,
      timing:event?.time?'clock':'local-order',localPosition:event?.order??0,
      ...(event?.time?{clock:event.time}:{}),evidence:trace.uncertain?'unknown':'planned',
      warnings:other.issues.filter(i=>i.eventId===trace.eventId).map(i=>i.message)});
  }
  for(const i of other.issues){
    const event=otherEvents.get(i.eventId);issue(`other-${i.code}`,i.message,event?.dayId,i.eventId);
  }
  // Pickup marker is an annotation ONLY. Its three inventory lines are already represented above.
  for(const pickup of plan.resupplyPlan?.events??[]){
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

