import type {UnifiedEvent,UnifiedCategory} from './unified-consumables';
import {anchorId,anchorRank,anchorValue,type EventAnchor} from './itinerary-event-anchor';
import type {ResupplyPlan} from './resupply-plan';
import type {FoodPlan} from './food-plan';
import {fuelActivityLabel} from './fuel-planning';
import type {FuelEvent,FuelPlan} from './fuel-system';
import type {WaterEvent} from './water-system';
export type EventScope={dayId:string;stopId:string|null;after?:boolean;eventId?:string};
export type ResourceFilter='all'|UnifiedCategory;
export type StopAnchor={id:string;dayId?:string|null;kind:string;name?:string};
export const CONSUMABLE_MODE_REQUEST='trailpicker:itinerary-consumables';
export type ConsumableModeRequest={buildId:string;filter?:ResourceFilter};
/** Day-only records are never assigned a geographic location by guessing from their order. */
export function eventStop(event:EventAnchor,points:readonly StopAnchor[]):string|null{
 const id=anchorId(event);return points.some(p=>p.id===id&&p.dayId===event.dayId)?id!:null;
}
export function matchesEventScope(event:EventAnchor&{id:string},scope:EventScope,points:readonly StopAnchor[]):boolean{
 const stop=eventStop(event,points);
 return event.dayId===scope.dayId&&stop===scope.stopId&&(!stop||!!event.afterWaypointId===!!scope.after);
}
export type ReservedOrder=EventAnchor&{order:number};
/** Include linked pickup positions even if currently inactive, so activating a pickup later cannot collide. */
export function reservedOrders(plan:ResupplyPlan|undefined,category:'water'|'fuel',dayId:string):ReservedOrder[]{
 const byOrder=new Map<number,ReservedOrder>();
 for(const pickup of plan?.events??[]){if(pickup.dayId!==dayId||!(category==='water'?pickup.waterInventoryLinked:pickup.fuelInventoryLinked))continue;
  for(const line of pickup.lines){if(line.category!==category)continue;const order=category==='water'?line.waterPosition:line.fuelOrder;if(order!==undefined&&!byOrder.has(order))byOrder.set(order,{dayId,waypointId:pickup.waypointId,order});}
 }
 return [...byOrder.values()];
}
/** Insert into the existing ledger without moving a resupply pickup's fixed numeric position. */
export function placeEvent<T extends {id:string}&EventAnchor>(events:readonly T[],event:T,points:readonly StopAnchor[],getOrder:(e:T)=>number,setOrder:(e:T,n:number)=>T,reserved:readonly ReservedOrder[]=[]):T[]{
 type Row={entry:T;fixed?:never}|{entry?:never;fixed:ReservedOrder};
 const siblings:Row[]=[...events.filter(e=>e.dayId===event.dayId&&e.id!==event.id).map(entry=>({entry})),...reserved.map(fixed=>({fixed}))];
 const value=(row:Row)=>row.fixed?row.fixed.order:getOrder(row.entry);
 siblings.sort((a,b)=>value(a)-value(b)||(a.fixed?0:1)-(b.fixed?0:1)||(a.entry?.id??'').localeCompare(b.entry?.id??''));
 const rank=anchorRank(event,points);
 const before=rank===undefined?-1:siblings.findIndex(row=>{const r=anchorRank(row.fixed??row.entry,points);return r!==undefined&&r>rank;});
 siblings.splice(before<0?siblings.length:before,0,{entry:event});
 const replacements=new Map<string,T>();let lower=reserved.length?-1:0;let block:T[]=[];
 const flush=(upper:number)=>{if(upper-lower-1<block.length)throw Error('There is not enough event-order space before a linked pickup. Adjust the pickup order in Resupply first.');let previous=lower;block.forEach((entry,i)=>{const target=reserved.length?Math.min(Math.max(getOrder(entry),previous+1),upper-(block.length-i)):previous+1;replacements.set(entry.id,setOrder(entry,target));previous=target;});block=[];};
 for(const row of siblings){if(row.fixed){flush(row.fixed.order);lower=row.fixed.order;}else block.push(row.entry);}flush(10000);
 const placed=replacements.get(event.id)!;
 for(const pickup of reserved){const fixedRank=anchorRank(pickup,points);if(rank!==undefined&&fixedRank!==undefined&&((rank<fixedRank&&getOrder(placed)>=pickup.order)||(rank>fixedRank&&getOrder(placed)<=pickup.order)))throw Error('This event would conflict with a linked pickup. Review the pickup order in Resupply.');}
 return [...events.filter(e=>e.id!==event.id).map(e=>replacements.get(e.id)??e),placed];
}
export const placeWaterEvent=(events:readonly WaterEvent[],event:WaterEvent,points:readonly StopAnchor[],reserved:readonly ReservedOrder[]=[])=>placeEvent(events,event,points,e=>e.position,(e,position)=>({...e,position}),reserved);
export const placeFuelEvent=(events:readonly FuelEvent[],event:FuelEvent,points:readonly StopAnchor[],reserved:readonly ReservedOrder[]=[])=>placeEvent(events,event,points,e=>e.order,(e,order)=>({...e,order}),reserved);
/** Swap existing numeric slots rather than renumbering across fixed pickup positions. */
export function moveWithinScope<T extends {id:string}&EventAnchor>(events:readonly T[],eventId:string,direction:-1|1,getOrder:(e:T)=>number,setOrder:(e:T,n:number)=>T,reserved:readonly ReservedOrder[]=[]):T[]{
 const event=events.find(e=>e.id===eventId);if(!event)return [...events];
 const list=events.filter(e=>e.dayId===event.dayId).sort((a,b)=>getOrder(a)-getOrder(b)||a.id.localeCompare(b.id));const sibling=list[list.findIndex(e=>e.id===eventId)+direction];
 if(!sibling||anchorValue(sibling)!==anchorValue(event))return [...events];
 const a=getOrder(event),b=getOrder(sibling);if(a===b||reserved.some(r=>r.order>=Math.min(a,b)&&r.order<=Math.max(a,b)))return [...events];
 return events.map(e=>e.id===event.id?setOrder(e,b):e.id===sibling.id?setOrder(e,a):e);
}
/** Route saves must not silently invalidate fuel links or reorder an activation versus usage.
 * Water reconciliation is independent. Fuel cross-day moves also interact with manual totals.
 */
export function fuelRouteConflict(fuel:FuelPlan|undefined,before:readonly StopAnchor[],after:readonly StopAnchor[]):string|null{
 const events=(fuel?.events??[]).filter(e=>anchorId(e));
 const ids=new Set(events.map(e=>anchorId(e)));
 const old=new Map(before.map(p=>[p.id,p])),next=new Map(after.map(p=>[p.id,p]));
 for(const e of events){const a=old.get(anchorId(e)!),b=next.get(anchorId(e)!);if(a&&(!b||a.dayId!==b.dayId))return 'Detach or move the linked fuel events in Consumables mode before changing this stop’s day or removing it.';}
 for(const day of new Set(events.map(e=>e.dayId))){
  const order=(p:readonly StopAnchor[])=>p.filter(s=>s.dayId===day&&ids.has(s.id)).map(s=>s.id).join('\n');
  if(order(before)!==order(after))return 'Resolve the linked fuel events in Consumables mode before reordering these stops.';
 }
 return null;
}
/** A linked pickup follows valid resupply stops; deleting or changing the stop
 * type requires explicit removal of the pickup. Route save reconciles order. */
export function pickupRouteConflict(plan:ResupplyPlan|undefined,_water:readonly WaterEvent[],_fuel:FuelPlan|undefined,before:readonly StopAnchor[],after:readonly StopAnchor[]):string|null{
 const old=new Map(before.map(p=>[p.id,p])),next=new Map(after.map(p=>[p.id,p]));
 for(const pickup of plan?.events??[]){if(!pickup.waypointId)continue;const a=old.get(pickup.waypointId),b=next.get(pickup.waypointId);if(a&&(!b||!b.dayId||b.kind!=='resupply'))return 'Remove the linked resupply pickup before deleting, unassigning or changing this stop type.';}
 return null;
}
export type ModeEvent={id:string;category:UnifiedCategory;dayId:string;stopId:string|null;after?:boolean;label:string;detail:string;amount:string;order:number;warning?:string;treatmentName?:string;outcome?:UnifiedEvent;transactions?:readonly UnifiedEvent[];derived?:boolean};
const number=(n:number)=>Number(n.toFixed(3)).toString();
export function itineraryResourceEvents(plan:FoodPlan,points:readonly StopAnchor[],inherited:ReadonlyMap<string,string>=new Map()):ModeEvent[]{
 const ingredientCounts=new Map<string,number>();
 for(const ingredient of plan.meals??[])ingredientCounts.set(ingredient.eventId,(ingredientCounts.get(ingredient.eventId)??0)+1);
 const meals=(plan.mealEvents??[]).map((e,i):ModeEvent=>({id:e.id,category:'food',dayId:e.dayId,stopId:points.some(p=>p.id===e.stopId&&p.dayId===e.dayId)||inherited.get(e.dayId)===e.stopId&&!!e.stopId?e.stopId!:null,label:e.label,detail:e.slot,amount:`${ingredientCounts.get(e.id)??0} items`,order:i}));
 const water=(plan.water?.events??[]).map((e):ModeEvent=>({id:e.id,category:'water',dayId:e.dayId,stopId:eventStop(e,points),after:!!e.afterWaypointId,label:e.kind==='consume'?(e.purpose??'Water use'):e.kind==='refill'?'Refill':e.kind==='treat'?'Treatment':e.kind==='transfer'?'Transfer':'Discard water',detail:e.allocation==='full'?'Refill to full':e.allocation?'Shared water':plan.water?.containers.find(c=>c.id===e.containerId)?.name??'Missing container',amount:`${e.kind==='refill'?'+':e.kind==='consume'||e.kind==='discard'?'−':''}${number(e.liters)} L`,order:e.position,...(e.kind==='refill'&&e.treatmentMethod?{treatmentName:e.filterId?plan.water?.filters?.find(f=>f.id===e.filterId)?.name??'Missing filter':e.treatmentSupplyId?plan.water?.treatmentSupplies?.find(t=>t.id===e.treatmentSupplyId)?.name??'Missing treatment supply':undefined}:{}),...(anchorId(e)&&!eventStop(e,points)?{warning:'Review stop link'}:{})}));
 const fuel=(plan.fuelPlan?.events??[]).filter(e=>e.kind!=='handoff').map((e):ModeEvent=>({id:e.id,category:'fuel',dayId:e.dayId,stopId:eventStop(e,points),after:!!e.afterWaypointId,label:e.kind==='consume'?(e.activity?fuelActivityLabel(e.activity):'Fuel usage'):e.kind==='resupply'?'Supply arrival':'Container removal',detail:e.supplyId==='auto'?'Automatic allocation':plan.fuelPlan?.supplies.find(s=>s.id===e.supplyId)?.name??'Missing supply',amount:e.kind==='consume'?(e.grams==null?'Unknown':`−${number(e.grams)} g${e.amountBasis==='estimate'?' (est.)':''}`):e.kind==='resupply'?'Arrival':'Removal',order:e.order,...(anchorId(e)&&!eventStop(e,points)?{warning:'Review stop link'}:{})}));
 const pickups=(plan.resupplyPlan?.events??[]).map((e):ModeEvent=>({id:e.id,category:'resupply',dayId:e.dayId,stopId:eventStop(e,points),label:e.name,detail:e.status.replaceAll('-',' '),amount:`${e.lines.length} items`,order:e.order}));
 return [...meals,...water,...fuel,...pickups].sort((a,b)=>a.category.localeCompare(b.category)||a.order-b.order||a.id.localeCompare(b.id));
}




