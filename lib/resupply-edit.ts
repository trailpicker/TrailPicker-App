/** Draft-only resupply operations. Pickups remain the sole source of resource arrivals. */
import {validateFoodPlan,type FoodPlan,type FoodItem} from './food-plan';
import {emptyResupplyPlan,orderedResupplyEvents,type ResupplyEvent,type ResupplyPlan} from './resupply-plan';
import {anchorRank,type EventAnchor} from './itinerary-event-anchor';
import type {StopAnchor} from './itinerary-consumables';

export type PickupScope={dayId:string;stopId:string|null;eventId?:string};
type Context={days:readonly string[];points:readonly StopAnchor[]};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function pickupsAt(plan:ResupplyPlan,scope:PickupScope){
 return orderedResupplyEvents(plan,[scope.dayId]).filter(e=>scope.eventId?e.id===scope.eventId:e.dayId===scope.dayId&&e.waypointId===scope.stopId);
}
export function newPickup(plan:ResupplyPlan,scope:PickupScope,ctx:Context,id:string):ResupplyEvent{
 const point=ctx.points.find(p=>p.id===scope.stopId&&p.dayId===scope.dayId&&p.kind==='resupply');
 if(scope.eventId||!point||!ctx.days.includes(scope.dayId))throw Error('Choose a resupply stop assigned to a trip day.');
 if(plan.events.length>=250)throw Error('The trip has too many pickups.');
 const order=Math.max(-1,...plan.events.filter(e=>e.dayId===scope.dayId).map(e=>e.order))+1;
 if(order>10000)throw Error('No more pickup positions are available on this day.');
 return {id,dayId:scope.dayId,waypointId:point.id,name:(point.name||'Resupply').slice(0,100),order,status:'planned',notes:'',lines:[]};
}
export function newPickupFood(id:string,name:string,grams:number|null,unit:'units'|'g',template?:Omit<FoodItem,'id'>):FoodItem{
 return {...template,id,name:name.trim(),startingUnits:0,countInPack:true,unitType:unit==='g'?'g':template?.unitType==='g'||!template?.unitType?'item':template.unitType,gramsPerUnit:unit==='g'?1:grams};
}
/** Conservative meal-phase default; don't guess timing of unmapped meals. */
export function defaultFoodPosition(plan:FoodPlan,event:ResupplyEvent,points:readonly StopAnchor[]):NonNullable<ResupplyEvent['foodPosition']>{
 const rank=anchorRank(event,points);if(rank===undefined)return 'after-dinner';
 const meals=(plan.mealEvents??[]).filter(m=>m.dayId===event.dayId);
 if(!meals.length||meals.some(m=>!m.stopId||m.slot==='snacks'))return 'after-dinner';
 const before=meals.filter(m=>{const r=anchorRank({dayId:m.dayId,waypointId:m.stopId},points);return r===undefined||r<=rank;});
 return before.some(m=>m.slot==='dinner')?'after-dinner':before.some(m=>m.slot==='lunch')?'after-lunch':before.some(m=>m.slot==='breakfast')?'after-breakfast':'before-breakfast';
}
/** Insert new arrivals without changing the relative order of any existing native or pickup events.
 * Numeric slots are reassigned only on affected days, including inactive linked arrivals. */
function placeArrivals(plan:FoodPlan,category:'water'|'fuel',changed:Set<string>,before:FoodPlan,ctx:Context):FoodPlan{
 const pickups=plan.resupplyPlan!.events;
 const key=category==='water'?'waterPosition':'fuelOrder';
 const linked=(e:ResupplyEvent)=>category==='water'?e.waterInventoryLinked:e.fuelInventoryLinked;
 const pending=pickups.flatMap(e=>linked(e)&&changed.has(e.id)?e.lines.filter(l=>l.category===category).filter(l=>{
   const old=before.resupplyPlan?.events.find(x=>x.id===e.id);const prev=old?.lines.find(x=>x.id===l.id);
   return !old||!linked(old)||old.dayId!==e.dayId||old.waypointId!==e.waypointId||prev?.[key]===undefined;
 }).map(l=>({e,l})):[]);
 if(!pending.length)return plan;
 const pendingIds=new Set(pending.map(p=>p.l.id));
 type Row=EventAnchor&{id:string;order:number;pickup?:boolean};
 const replacements=new Map<string,number>(), native=new Map<string,number>();
 for(const dayId of new Set(pending.map(p=>p.e.dayId))){
  const rows:Row[]=[...(category==='water'?(plan.water?.events??[]).map(e=>({...e,order:e.position})):(plan.fuelPlan?.events??[]))].filter(e=>e.dayId===dayId);
  for(const e of pickups)if(e.dayId===dayId&&linked(e))for(const l of e.lines)if(l.category===category&&!pendingIds.has(l.id)&&l[key]!==undefined)rows.push({id:l.id,dayId,waypointId:e.waypointId,order:l[key]!,pickup:true});
  rows.sort((a,b)=>a.order-b.order);
  // Refuse conflicting existing ordering rather than silently reordering known locations.
  let last=-1;
  for(const row of rows){const rank=anchorRank(row,ctx.points);if(rank!==undefined){if(rank<last)throw Error(`Review the ${category} event order before adding this pickup.`);last=rank;}}
  for(const {e,l} of pending.filter(p=>p.e.dayId===dayId).sort((a,b)=>a.e.order-b.e.order)){
   const row:Row={id:l.id,dayId,waypointId:e.waypointId,order:0,pickup:true};const rank=anchorRank(row,ctx.points);
   const index=rank===undefined?-1:rows.findIndex(r=>{const other=anchorRank(r,ctx.points);return other!==undefined&&other>rank;});
   rows.splice(index<0?rows.length:index,0,row);
  }
  if(rows.length>9999)throw Error('Too many resource events on this day.');
  const stride=Math.max(1,Math.min(10,Math.floor(9999/Math.max(1,rows.length))));
  rows.forEach((row,i)=>(row.pickup?replacements:native).set(row.id,(i+1)*stride));
 }
 return {...plan,resupplyPlan:{...plan.resupplyPlan!,events:pickups.map(e=>({...e,lines:e.lines.map(l=>replacements.has(l.id)?{...l,[key]:replacements.get(l.id)}:l)}))},
 ...(category==='water'&&plan.water?{water:{...plan.water,events:plan.water.events.map(e=>native.has(e.id)?{...e,position:native.get(e.id)!}:e)}}:{}),
 ...(category==='fuel'&&plan.fuelPlan?{fuelPlan:{...plan.fuelPlan,events:(plan.fuelPlan.events??[]).map(e=>native.has(e.id)?{...e,order:native.get(e.id)!}:e)}}:{})};
}
/** New or relocated pickups follow known route order; do not shuffle existing pickups. */
function placePickupOrder(events:ResupplyEvent[],before:FoodPlan,ctx:Context):ResupplyEvent[]{
 const pending=events.filter(e=>{const old=before.resupplyPlan?.events.find(x=>x.id===e.id);return !old||old.dayId!==e.dayId||old.waypointId!==e.waypointId;});
 const ids=new Set(pending.map(e=>e.id));const orders=new Map<string,number>();
 for(const dayId of new Set(pending.map(e=>e.dayId))){
  const rows=events.filter(e=>e.dayId===dayId&&!ids.has(e.id)).sort((a,b)=>a.order-b.order);
  for(const e of pending.filter(e=>e.dayId===dayId).sort((a,b)=>a.order-b.order)){
   const rank=anchorRank(e,ctx.points);const at=rank===undefined?-1:rows.findIndex(r=>{const other=anchorRank(r,ctx.points);return other!==undefined&&other>rank;});
   rows.splice(at<0?rows.length:at,0,e);
  }
  rows.forEach((e,i)=>orders.set(e.id,i));
 }
 return events.map(e=>orders.has(e.id)&&orders.get(e.id)!==e.order?{...e,order:orders.get(e.id)!}:e);
}
/** Save a pickup and link its edited contents to the inventory. */
export function prepareResupplySave(before:FoodPlan,draft:FoodPlan,ctx:Context):FoodPlan{
 const current=draft.resupplyPlan??emptyResupplyPlan();
 const changed=new Set(current.events.filter(e=>!same(e,before.resupplyPlan?.events.find(x=>x.id===e.id))).map(e=>e.id));
 const events=current.events.map(e=>{
  if(!changed.has(e.id))return e;
  if(!ctx.days.includes(e.dayId)||e.waypointId&&!ctx.points.some(p=>p.id===e.waypointId&&p.dayId===e.dayId))throw Error('Choose a valid pickup day and location.');
  const lines=e.lines.map(l=>{
   if(l.category==='food'&&!draft.foods.some(f=>f.id===l.foodId))throw Error(`Choose an inventory food for ${l.description}.`);
   if(l.category==='water'&&((!l.waterContainerId&&!l.waterAllocation)||!l.waterSourceQuality))throw Error('Choose a water container and source classification.');
   if(l.category==='fuel'&&(!l.fuelType||!l.fuelContainerType))throw Error('Choose the fuel and container types.');
   return l;
  });
  const point=ctx.points.find(p=>p.id===e.waypointId&&p.dayId===e.dayId);
  return {...e,...(point?{name:(point.name||'Resupply').slice(0,100)}:{}),time:undefined,lines,foodInventoryLinked:lines.some(l=>l.category==='food'),waterInventoryLinked:lines.some(l=>l.category==='water'),fuelInventoryLinked:lines.some(l=>l.category==='fuel'),
    foodPosition:defaultFoodPosition(draft,e,ctx.points)};
 });
 // Keep archived metadata and templates intact; remove scenarios whose pickup was deleted.
 const resupplyPlan={...current,events:placePickupOrder(events,before,ctx)};
 const usedFoodIds=new Set(events.flatMap(e=>e.lines.map(l=>l.foodId)));
 const originalFoodIds=new Set(before.foods.map(f=>f.id));
 let next:FoodPlan={...draft,resupplyPlan,foods:draft.foods.filter(f=>originalFoodIds.has(f.id)||usedFoodIds.has(f.id))};
 if(!next.fuelPlan&&events.some(e=>changed.has(e.id)&&e.lines.some(l=>l.category==='fuel'))){
  next={...next,fuelPlan:{mode:'supplies',version:1,supplies:[],days:[],events:[],reserveGrams:0,countContentsInPack:true}};
 }
 next=placeArrivals(next,'water',changed,before,ctx);
 next=placeArrivals(next,'fuel',changed,before,ctx);
 return validateFoodPlan(JSON.parse(JSON.stringify(next)),[...ctx.days],[...ctx.points]);
}

/** Display expected or recorded receipts, never present unknown quantities as zero. */
export function summarizePickupContents(event:ResupplyEvent,filter:string='all'){
 const inactive=['draft','missed','cancelled'].includes(event.status);
 const actual=['collected','partially-collected'].includes(event.status);
 return (['food','water','fuel'] as const).flatMap(category=>{
  if(filter!=='all'&&filter!=='resupply'&&filter!==category)return [];
  const lines=event.lines.filter(l=>l.category===category);if(!lines.length)return [];
  const parts=([...new Set(lines.map(l=>l.unit))]).map(unit=>{
   const matching=lines.filter(l=>l.unit===unit);
   const full=!actual&&!inactive&&matching.some(l=>l.waterAllocation==='full');
   const values=matching.filter(l=>!full||l.waterAllocation!=='full').map(l=>actual?l.receivedQuantity??null:l.quantity);
   if(full&&!values.length)return 'Refill to full';
   const sum=values.reduce<number>((n,v)=>n+(v??0),0);const unknown=values.some(v=>v===null);
   const text=`${inactive?'':'+'}${Number(sum.toFixed(3))} ${unit==='units'?'items':unit}`;
   const summary=unknown?sum>0?`${text} + unknown`:'Unknown':text;
   return full?`Refill to full · ${summary}`:summary;
  });return [{category,amount:parts.join(' · ')}];
 });
}



/** Route stops own pickup names, dates and chronology. Reconcile together with
 * the saved route, after native water anchors have been reconciled. No virtual
 * receipt is written to native ledgers. Unplaced events retain relative order. */
export function reconcileResupplyRoute(plan:FoodPlan,days:readonly string[],before:readonly StopAnchor[],after:readonly StopAnchor[]):FoodPlan {
 const original=plan.resupplyPlan;if(!original?.events.length)return plan;
 const byId=new Map(after.map(p=>[p.id,p]));
 const affected=new Set<string>();
 const routeOrder=(points:readonly StopAnchor[],day:string)=>points.filter(p=>p.dayId===day).map(p=>p.id).join('\n');
 let changed=false;
 let events=original.events.map(e=>{
  if(!e.waypointId)return e;
  const stop=byId.get(e.waypointId);
  if(!stop?.dayId||!days.includes(stop.dayId)||stop.kind!=='resupply')throw Error('Remove the linked resupply pickup before deleting, unassigning or changing the stop type.');
  const name=(stop.name||'Resupply').slice(0,100);
  if(e.dayId!==stop.dayId){affected.add(e.dayId);affected.add(stop.dayId);}
  if(routeOrder(before,e.dayId)!==routeOrder(after,e.dayId))affected.add(e.dayId);
  if(e.dayId===stop.dayId&&e.name===name&&!e.time)return e;
  changed=true;return {...e,dayId:stop.dayId,name,time:undefined};
 });
 if(!changed&&!affected.size)return plan;
 const compare=(a:EventAnchor&{order:number;id:string},b:EventAnchor&{order:number;id:string})=>(anchorRank(a,after)??Number.MAX_SAFE_INTEGER)-(anchorRank(b,after)??Number.MAX_SAFE_INTEGER)||a.order-b.order||a.id.localeCompare(b.id);
 const pickupOrder=new Map<string,number>();
 for(const dayId of affected){events.filter(e=>e.dayId===dayId).sort(compare).forEach((e,i)=>pickupOrder.set(e.id,i));}
 events=events.map(e=>affected.has(e.dayId)?{...e,order:pickupOrder.get(e.id)??e.order,foodPosition:defaultFoodPosition(plan,e,after)}:e);
 let next:FoodPlan={...plan,resupplyPlan:{...original,events}};
 for(const category of ['water','fuel'] as const){
  const key=category==='water'?'waterPosition':'fuelOrder';
  const linked=(e:ResupplyEvent)=>category==='water'?e.waterInventoryLinked:e.fuelInventoryLinked;
  const pickupSlots=new Map<string,number>(),nativeSlots=new Map<string,number>();
  for(const dayId of affected){
   if(!events.some(e=>e.dayId===dayId&&linked(e))&&!original.events.some(e=>e.dayId===dayId&&linked(e)))continue;
   const native=category==='water'?(next.water?.events??[]).map(e=>({...e,order:e.position})):(next.fuelPlan?.events??[]);
   const rows:(EventAnchor&{id:string;order:number;pickup:boolean})[]=native.filter(e=>e.dayId===dayId).map(e=>({...e,pickup:false}));
   for(const e of events.filter(e=>e.dayId===dayId&&linked(e)))for(const l of e.lines.filter(l=>l.category===category))rows.push({id:l.id,dayId,waypointId:e.waypointId,order:l[key]??Number.MAX_SAFE_INTEGER,pickup:true});
   if(rows.length>9999)throw Error('Too many resource events on this day.');
   const stride=Math.max(1,Math.min(10,Math.floor(9999/Math.max(1,rows.length))));
   rows.sort(compare).forEach((row,i)=>(row.pickup?pickupSlots:nativeSlots).set(row.id,(i+1)*stride));
  }
  if(pickupSlots.size)next={...next,resupplyPlan:{...next.resupplyPlan!,events:next.resupplyPlan!.events.map(e=>({...e,lines:e.lines.map(l=>pickupSlots.has(l.id)?{...l,[key]:pickupSlots.get(l.id)!}:l)}))}};
  if(category==='water'&&next.water&&nativeSlots.size)next={...next,water:{...next.water,events:next.water.events.map(e=>nativeSlots.has(e.id)?{...e,position:nativeSlots.get(e.id)!}:e)}};
  if(category==='fuel'&&next.fuelPlan&&nativeSlots.size)next={...next,fuelPlan:{...next.fuelPlan,events:(next.fuelPlan.events??[]).map(e=>nativeSlots.has(e.id)?{...e,order:nativeSlots.get(e.id)!}:e)}};
 }
 return next;
}

