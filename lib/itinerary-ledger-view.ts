/** Presentation join only. Never projects, persists, or credits inventory. */
import {eventStop,itineraryResourceEvents,type ModeEvent,type StopAnchor,type ResourceFilter} from './itinerary-consumables';
import type {FoodPlan} from './food-plan';
import type {UnifiedConsumablesTimeline,UnifiedEvent,UnifiedCategory} from './unified-consumables';
export const ledgerCategories:Record<UnifiedCategory,string>={food:'Food',water:'Water',fuel:'Fuel',resupply:'Resupply'};
export const ledgerKinds:Record<UnifiedEvent['kind'],string>={add:'Added',consume:'Consumed',discard:'Discarded',transfer:'Transferred',treat:'Treatment',handoff:'Handoff',pickup:'Pickup',unknown:'Unconfirmed'};
export function ledgerQuantity(value:number|null|undefined,unit:string):string {
  return value==null?'Unknown':`${Number(value.toFixed(3)).toLocaleString()} ${unit}`.trim();
}
export function ledgerChange(event:UnifiedEvent):string {
  return event.kind==='pickup'?'No inventory change':event.delta===null?'Unknown change':`${event.delta>0?'+':event.delta<0?'−':''}${ledgerQuantity(Math.abs(event.delta),event.unit)}`;
}
/** Join by explicit source ownership. Every normalized transaction appears in
 * exactly one row, never as a second editable event. Raw events with missing
 * outcomes remain visible. Virtual receipts belong to their pickup, not an editor
 * for a nonexistent water/fuel record. */
export function mergeItineraryLedger(plan:FoodPlan,timeline:UnifiedConsumablesTimeline,points:readonly StopAnchor[],inherited:ReadonlyMap<string,string>):ModeEvent[] {
  const rows=itineraryResourceEvents(plan,points,inherited).map(row=>({...row,transactions:[] as UnifiedEvent[]}));
  const key=(day:string,category:UnifiedCategory,id:string)=>JSON.stringify([day,category,id]);
  const owners=new Map(rows.map(row=>[key(row.dayId,row.category,row.id),row]));
  const mealOwners=new Map((plan.meals??[]).map(meal=>[key(meal.dayId,'food',meal.id),meal.eventId]));
  for(const transaction of timeline.events){
    const {category,dayId,origin,sourceId,pickupId}=transaction;
    const ownerKey=pickupId?key(dayId,'resupply',pickupId):transaction.waterEventId?key(dayId,'water',transaction.waterEventId):transaction.mealEventId?key(dayId,'food',transaction.mealEventId):origin==='meal-ingredient'?key(dayId,'food',mealOwners.get(key(dayId,'food',sourceId))??''):origin==='water-event'||origin==='fuel-event'?key(dayId,category,sourceId):undefined;
    const owner=ownerKey?owners.get(ownerKey):undefined;
    if(owner){
      owner.transactions.push(transaction);
      if(origin==='water-event'||origin==='fuel-event')owner.outcome=transaction;
      continue;
    }
    // A projected daily total, unlinked derived receipt, handoff,
    // or otherwise unmatched transaction has no editable native row here.
    const anchor=transaction.afterWaypointId??transaction.waypointId;
    const stopId=eventStop(transaction,points)??(origin==='automatic-water'&&anchor&&inherited.get(dayId)===anchor?anchor:null);
    rows.push({id:transaction.id,category,dayId,stopId,after:!!transaction.afterWaypointId,label:transaction.label,
      detail:origin==='automatic-water'?'Estimated consumption':`${ledgerKinds[transaction.kind]} · ${origin==='fuel-day'?'Daily total':origin==='day-arrival'?'Start-of-day arrival':'Ledger entry'}`,
      amount:origin==='automatic-water'&&transaction.requested!==null?`−${ledgerQuantity(transaction.requested,transaction.unit)}`:ledgerChange(transaction),order:transaction.localPosition,derived:true,transactions:[transaction],outcome:transaction,
      ...((transaction.waypointId||transaction.afterWaypointId)&&!stopId?{warning:'Review stop link'}:{})});
  }
  return rows.sort((a,b)=>a.category.localeCompare(b.category)||a.order-b.order||a.id.localeCompare(b.id));
}
/** A pickup is discoverable under its resource receipts as well as Resupply. */
export function filteredLedgerTransactions(row:ModeEvent,filter:ResourceFilter):readonly UnifiedEvent[]{
  const entries=row.transactions??[];
  return filter==='all'||filter===row.category?entries:entries.filter(e=>e.category===filter);
}
export function matchesLedgerRow(row:ModeEvent,filter:ResourceFilter,search:string):boolean {
  const entries=filteredLedgerTransactions(row,filter);
  if(filter!=='all'&&row.category!==filter&&!entries.length)return false;
  const tokens=search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const haystack=[row.label,row.detail,row.amount,row.id,row.warning,ledgerCategories[row.category],...entries.flatMap(e=>[
    e.label,e.origin,e.sourceId,e.id,e.kind,ledgerKinds[e.kind],ledgerCategories[e.category],e.evidence,e.timing,e.itemId,e.pickupId,e.waypointId,e.afterWaypointId,e.participantId,ledgerChange(e),...e.warnings])].filter(Boolean).join(' ').toLowerCase();
  return tokens.every(token=>haystack.includes(token));
}



