/** System 5 / Phase 2: one authoritative, opt-in read of unified food arrivals.
 * Planning-only v125 pickups never affect food stock until explicitly linked.
 * No stock is credited merely because a pickup is marked Collected.
 */
import type {FoodItem} from './food-plan';
import type {ResupplyEvent,ResupplyLine,ResupplyPlan} from './resupply-plan';

export const FOOD_POSITIONS = ['before-breakfast','after-breakfast','after-lunch','after-dinner'] as const;
export type FoodPosition = typeof FOOD_POSITIONS[number];
export type FoodArrival = {eventId:string;lineId:string;dayId:string;foodId:string;quantity:number|null;position:FoodPosition;status:ResupplyEvent['status'];uncertain:boolean};
export const foodPositionIndex=(position:FoodPosition|undefined):number=>position=== 'before-breakfast'?0:position==='after-breakfast'?2:position==='after-lunch'?4:6;
/** Single source of truth for planned-vs-received status resolution. */
export function foodPickupQuantity(event:ResupplyEvent,line:ResupplyLine):{quantity:number|null;uncertain:boolean}{
  if (!event.dayId || !event.foodInventoryLinked || line.category!=='food' || !line.foodId || event.status==='draft'||event.status==='missed'||event.status==='cancelled') return {quantity:0,uncertain:false};
  if(event.status==='collected'||event.status==='partially-collected'){
    // Received quantity is explicit: absent is not equal to the expected amount.
    return {quantity:line.receivedQuantity??null,uncertain:line.receivedQuantity===undefined||line.receivedQuantity===null};
  }
  return {quantity:line.quantity,uncertain:line.quantity===null};
}
export function linkedFoodArrivals(plan:ResupplyPlan|undefined):FoodArrival[]{
  if(!plan)return [];
  return plan.events.filter(e=>!!e.dayId).sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id)).flatMap(event=>
    event.lines.filter(line=>line.category==='food'&&!!line.foodId).map(line=>{
      const {quantity,uncertain}=foodPickupQuantity(event,line);
      return {eventId:event.id,lineId:line.id,dayId:event.dayId,foodId:line.foodId!,quantity,
        position:event.foodPosition??'after-dinner',status:event.status,uncertain};
    }));
}
/** Verify linked food references and quantities in the current Resupply model. */
export function linkedFoodConflicts(plan:ResupplyPlan|undefined,foods:readonly FoodItem[]):string[]{
  if(!plan)return [];
  const known=new Map(foods.map(f=>[f.id,f]));
  const issues:string[]=[];
  for(const event of plan.events){
    if(!event.foodInventoryLinked)continue;
    const seen=new Set<string>();
    for(const line of event.lines){
      if(line.category!=='food')continue;
      if(!line.foodId){issues.push(`Pickup ${event.name} has an unlinked food line: ${line.description}.`);continue;}
      const food=known.get(line.foodId);
      if(!food){issues.push(`Pickup ${event.name} references missing food.`);continue;}
      if(line.unit!==(food.unitType==='g'?'g':'units')) issues.push(`Pickup ${event.name} has an incompatible unit for ${food.name}.`);
      if(seen.has(line.foodId)) issues.push(`Pickup ${event.name} repeats ${food.name}. Combine into one line.`);
      seen.add(line.foodId);
    }
  }
  return issues;
}


