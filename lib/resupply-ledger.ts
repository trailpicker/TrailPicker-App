/** System 5 / Phase 3: one authoritative pickup, read-only Water/Fuel transaction projections.
 * Virtual transactions have stable IDs derived from resupply line IDs; we NEVER persist
 * copies in the specialized Water/Fuel ledgers. Editing/removing one pickup automatically
 * changes or removes its derived transactions. No filling disposable gas canisters.
 */
import type {ResupplyPlan,ResupplyEvent,ResupplyLine} from './resupply-plan';
import type {WaterPlan,WaterEvent} from './water-system';
import {validateWaterPlan,projectWaterPlan} from './water-system';
import type {FuelPlan,FuelSupply,FuelEvent} from './fuel-system';
import {validateFuelPlan,projectFuelPlan} from './fuel-system';

export type ResupplyLedgerStop={id:string;kind:string;dayId?:string|null;resource?:{refillConfirmed?:boolean;waterReliability?:string}};
export type ResupplyLedgerIssue={eventId:string;lineId?:string;category:'water'|'fuel';code:string;message:string};
export type ResupplyLedgerReceipt={eventId:string;lineId:string;category:'water'|'fuel';
  requested:number|null; credited:number|null; fulfilled:number|null; remaining:number|null; warnings:string[]};
export type UnifiedLedgers={water?:WaterPlan;fuel?:FuelPlan;issues:ResupplyLedgerIssue[];receipts:ResupplyLedgerReceipt[];
  /** If true, the water forecast is only a known lower bound, not an exact amount. */
  waterQuantityUncertain:boolean};
const rounded=(n:number)=>Math.round((n+Number.EPSILON)*1000)/1000;
const statusActive=(e:ResupplyEvent)=>!['draft','missed','cancelled'].includes(e.status);
/** Planned receipts are forecasts; collected/partial require explicit received quantities. */
export function resupplyReceipt(e:ResupplyEvent,l:ResupplyLine):number|null{
  if(!statusActive(e))return 0;
  if(e.status==='collected'||e.status==='partially-collected')return l.receivedQuantity??null;
  return l.quantity;
}
// Stable, bounded identifiers. Never tie IDs to day/order because the user can reschedule.
const hash=(input:string):string=>{
  let n=2166136261;
  for(let i=0;i<input.length;i++)n=Math.imul(n^input.charCodeAt(i),16777619)>>>0;
  return n.toString(16).padStart(8,'0');
};
export function unifiedFuelIds(lineId:string):{supplyId:string;eventId:string}{
  const suffix=`${lineId.slice(0,74)}-${hash(lineId)}`;
  return {supplyId:`rfs-${suffix}`,eventId:`rfe-${suffix}`};
}
export function unifiedWaterId(lineId:string):string{return `rwe-${lineId.slice(0,74)}-${hash(lineId)}`;}
/** Returns a NEW projection. Invalid linked lines generate explicit issues, not phantom inventory.
 * Validate with assertResupplyLedgerLinks before saving. Unlinked pickup lines are logistics-only.
 */
export function materializeResupplyLedgers(plan:ResupplyPlan|undefined,water:WaterPlan|undefined,
  fuel:FuelPlan|undefined,dayIds:readonly string[],stops:readonly ResupplyLedgerStop[]=[]):UnifiedLedgers{
  const issues:ResupplyLedgerIssue[]=[];
  const receipts:ResupplyLedgerReceipt[]=[];
  const waterEvents:WaterEvent[]=[];const fuelEvents:FuelEvent[]=[];const fuelSupplies:FuelSupply[]=[];
  let waterQuantityUncertain=false;
  const daySet=new Set(dayIds),stopSet=new Set(stops.map(s=>s.id));
  const containerMap=new Map((water?.containers??[])?.map(c=>[c.id,c])??[]);
  const waterOrders=new Set((water?.events??[])?.map(e=>`${e.dayId}:${e.position}`)??[]);
  const fuelOrders=new Set((fuel?.events??[]).map(e=>`${e.dayId}:${e.order}`));
  const existingWaterIds=new Set(water?.events?.map(e=>e.id)??[]);
  const existingFuelIds=new Set(fuel?.events?.map(e=>e.id)??[]);
  const existingSupplies=new Set(fuel?.supplies.map(s=>s.id)??[]);
  const warn=(e:ResupplyEvent,l:ResupplyLine,code:string,message:string)=>issues.push({eventId:e.id,lineId:l.id,category:l.category as 'water'|'fuel',code,message});
  for(const e of plan?.events??[]){
    if(!daySet.has(e.dayId))continue;
    for(const l of e.lines){
      if(l.category==='water'&&e.waterInventoryLinked){
        if(!statusActive(e)||resupplyReceipt(e,l)===0){
          receipts.push({eventId:e.id,lineId:l.id,category:'water',requested:0,credited:0,fulfilled:0,remaining:null,warnings:[]});continue;
        }
        if(!water){warn(e,l,'water-inventory','Create a water inventory before linking water pickups.');continue;}
        const target=containerMap.get(l.waterContainerId??'');
        if(!target){warn(e,l,'water-container','Select an existing water container.');continue;}
        if(l.waterPosition===undefined){warn(e,l,'water-order','Set an explicit position in the water event timeline.');continue;}
        if(!l.waterSourceQuality){warn(e,l,'water-quality','Record the source classification before linking.');continue;}
        if((target.kind==='clean'&&l.waterSourceQuality!=='verified-potable')||
           (target.kind==='untreated'&&l.waterSourceQuality==='verified-potable')){
          warn(e,l,'water-quality-mismatch','Clean containers require an explicitly verified potable source. Untreated containers cannot receive water classified as potable in this model.');continue;
        }
        if((resupplyReceipt(e,l)??0)>100){warn(e,l,'water-event-limit','One water event can receive at most 100 L; split the pickup.');continue;}
        if(e.waypointId&&!stopSet.has(e.waypointId)){warn(e,l,'water-stop','Resupply itinerary stop no longer exists.');continue;}
        const orderKey=`${e.dayId}:${l.waterPosition}`;
        if(waterOrders.has(orderKey)){warn(e,l,'water-order-collision','Water event position is already used. Choose a distinct position.');continue;}
        const id=unifiedWaterId(l.id);
        if(existingWaterIds.has(id)){warn(e,l,'water-duplicate','A water event already uses the unified transaction ID. Remove the duplicate.');continue;}
        if(e.waypointId&&(water.events??[]).some(x=>x.kind==='refill'&&x.dayId===e.dayId&&x.waypointId===e.waypointId&&x.containerId===target.id)){
          warn(e,l,'water-refill-duplicate','An existing water refill already targets this container at this stop. Remove the duplicate before linking.');continue;
        }
        const requested=resupplyReceipt(e,l);
        if(requested===null){waterQuantityUncertain=true;warn(e,l,'water-quantity-unknown','Water receipt is unknown; no volume was credited. Water forecast is incomplete.');
          receipts.push({eventId:e.id,lineId:l.id,category:'water',requested:null,credited:null,fulfilled:null,remaining:null,warnings:['Unknown quantity.']});continue;}
        receipts.push({eventId:e.id,lineId:l.id,category:'water',requested,credited:requested,fulfilled:0,remaining:null,warnings:[]});
        if(requested>0){waterOrders.add(orderKey);existingWaterIds.add(id);
          waterEvents.push({id,dayId:e.dayId,position:l.waterPosition,kind:'refill',liters:requested,
            containerId:target.id,sourceQuality:l.waterSourceQuality,
            ...(e.waypointId?{waypointId:e.waypointId}:{}),note:`Unified resupply: ${e.name}`});}
      }
      if(l.category==='fuel'&&e.fuelInventoryLinked){
        if(!statusActive(e)||resupplyReceipt(e,l)===0){
          receipts.push({eventId:e.id,lineId:l.id,category:'fuel',requested:0,credited:0,fulfilled:0,remaining:null,warnings:[]});continue;
        }
        if(!fuel){warn(e,l,'fuel-mode','Enable Fuel Supplies mode before linking fuel pickups.');continue;}
        if(l.fuelOrder===undefined){warn(e,l,'fuel-order','Set an explicit position in the fuel event timeline.');continue;}
        if(!l.fuelType||!l.fuelContainerType){warn(e,l,'fuel-type','Record fuel and container types for the new supply.');continue;}
        // Only reject when ALL recorded stoves declare compatibility and none permits
        // this fuel/container pair. Missing declarations cannot establish a mismatch.
        const stoves=fuel.stoves??[];
        if(stoves.length>0&&stoves.every(stove=>stove.compatibleFuelTypes.length>0)&&
          !stoves.some(stove=>stove.compatibleFuelTypes.includes(l.fuelType!)&&
            (!stove.compatibleContainerTypes?.length||stove.compatibleContainerTypes.includes(l.fuelContainerType!)))){
          warn(e,l,'fuel-stove-compatibility','No recorded stove declares compatibility with this fuel and container combination. Verify the equipment specifications.');continue;
        }
        if(e.waypointId&&!stopSet.has(e.waypointId)){warn(e,l,'fuel-stop','Resupply itinerary stop no longer exists.');continue;}
        if(fuel.days.some(d=>d.dayId===e.dayId&&d.gramsUsed!==null&&d.gramsUsed>0&&!fuel.events?.some(x=>x.dayId===e.dayId&&x.kind==='consume'))){
          warn(e,l,'fuel-daily-order','Convert this day’s nonzero manual fuel total into events before linking an intra-day arrival.');continue;
        }
        const orderKey=`${e.dayId}:${l.fuelOrder}`;
        if(fuelOrders.has(orderKey)){warn(e,l,'fuel-order-collision','Fuel event position is already used. Choose a distinct position.');continue;}
        const {eventId,supplyId}=unifiedFuelIds(l.id);
        if(existingFuelIds.has(eventId)||existingSupplies.has(supplyId)){
          warn(e,l,'fuel-duplicate','An existing fuel event or supply has this unified transaction ID.');continue;
        }
        const requested=resupplyReceipt(e,l);
        if(requested!==null&&l.fuelCapacityGrams!==null&&l.fuelCapacityGrams!==undefined&&requested>l.fuelCapacityGrams){
          warn(e,l,'fuel-capacity','Received fuel contents exceed the recorded full capacity.');continue;
        }
        receipts.push({eventId:e.id,lineId:l.id,category:'fuel',requested,credited:requested,fulfilled:0,remaining:null,
          warnings:requested===null?['Fuel contents unknown; balances may be uncertain.']:[]});
        if(requested===0)continue;
        fuelOrders.add(orderKey);existingFuelIds.add(eventId);existingSupplies.add(supplyId);
        fuelSupplies.push({id:supplyId,name:l.description,fuelType:l.fuelType,containerType:l.fuelContainerType,
          capacityGrams:l.fuelCapacityGrams??null,startingGrams:requested,tareGrams:l.fuelTareGrams??null,
          countContainerInPack:l.fuelLinkedGearItemId?false:(l.fuelCountContainerInPack??false),
          ...(l.fuelLinkedGearItemId?{linkedGearItemId:l.fuelLinkedGearItemId}:{}),
          ...(l.assignedParticipantId?{participantId:l.assignedParticipantId}:{}),arrivalEventId:eventId});
        fuelEvents.push({id:eventId,dayId:e.dayId,order:l.fuelOrder,kind:'resupply',supplyId,
          ...(e.waypointId?{waypointId:e.waypointId}:{}),...(e.time?{time:e.time}:{}),notes:`Unified resupply: ${e.name}`});
      }
    }
  }
  const newWater=water?{...water,events:[...water.events,...waterEvents]}:undefined;
  const newFuel=fuel?{...fuel,supplies:[...fuel.supplies,...fuelSupplies],events:[...(fuel.events??[]),...fuelEvents]}:fuel;
  // Trace actual fulfillment, not only requested additions; detect container overflow.
  if(newWater&&waterEvents.length){
    const projected=projectWaterPlan(newWater,dayIds,stops);
    const balances=new Map((projected.eventBalances??[]).map(b=>[b.id,b]));
    for(const r of receipts.filter(r=>r.category==='water'&&r.requested!==null&&r.requested>0)){
      const b=balances.get(unifiedWaterId(r.lineId));
      if(b){r.fulfilled=b.fulfilledLiters;r.remaining=b.totalAfterLiters;
        r.warnings=[...b.warnings,...(b.overflowLiters>0?[`${b.overflowLiters} L could not fit in the target container.`]:[])];}
    }
  }
  if(newFuel&&fuelEvents.length){
    const projected=projectFuelPlan(newFuel,dayIds);
    const results=new Map((projected.eventResults??[]).map(b=>[b.eventId,b]));
    for(const r of receipts.filter(r=>r.category==='fuel'&&r.requested!==0)){
      const {eventId}=unifiedFuelIds(r.lineId),result=results.get(eventId);
      if(result){r.fulfilled=r.requested;r.remaining=result.remainingTotalGrams;r.warnings=[...r.warnings,...result.warnings];}
    }
  }
  return {water:newWater,fuel:newFuel,issues,receipts,waterQuantityUncertain};
}
/** Strict save-time protection: linked, invalid water/fuel cannot be silently omitted from a forecast. */
export function assertResupplyLedgerLinks(plan:ResupplyPlan|undefined,water:WaterPlan|undefined,fuel:FuelPlan|undefined,
  dayIds:readonly string[],stops:readonly ResupplyLedgerStop[]):void{
  const resolved=materializeResupplyLedgers(plan,water,fuel,dayIds,stops);
  if(resolved.issues.some(i=>i.code!=='water-quantity-unknown')){
    const first=resolved.issues.find(i=>i.code!=='water-quantity-unknown')!;
    throw Error(`Invalid linked resupply: ${first.message}`);
  }
  // Derived events must still satisfy the existing strict validators.
  if(resolved.water)validateWaterPlan(resolved.water,dayIds,stops);
  if(resolved.fuel)validateFuelPlan(resolved.fuel,dayIds,stops.map(s=>s.id));
}

