import type {FoodPlan} from './food-plan';
import {hasFuelConsumptionEvents,validateFuelPlan,type FuelEvent} from './fuel-system';
import {validateWaterPlan,type WaterEvent} from './water-system';
import {anchorValue} from './itinerary-event-anchor';
import {placeFuelEvent,placeWaterEvent,reservedOrders,moveWithinScope,type StopAnchor} from './itinerary-consumables';

const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function checkPrior<T extends {id:string}>(events:readonly T[],prior:T|undefined,id:string){
 const found=events.find(e=>e.id===id);
 if(!same(found,prior))throw Error('This event changed while the editor was open. Cancel and reopen it.');
}
export type EditContext={days:readonly string[];points:readonly StopAnchor[]};
function checkAnchor(event:{dayId:string;waypointId?:string;afterWaypointId?:string},ctx:EditContext){
 const id=event.waypointId??event.afterWaypointId;
 if(!ctx.days.includes(event.dayId)||id&&!ctx.points.some(p=>p.id===id&&p.dayId===event.dayId))throw Error('Choose a valid day and itinerary location.');
}
export function editWaterEvent(plan:FoodPlan,ctx:EditContext,prior:WaterEvent|undefined,next:WaterEvent|null,direction?:-1|1):FoodPlan{
 const water=plan.water;if(!water)throw Error('Add water containers in Inventory first.');
 const id=next?.id??prior?.id;if(!id)throw Error('Missing water event.');
 checkPrior(water.events,prior,id);
 let events=water.events.filter(e=>e.id!==id);
 if(next){checkAnchor(next,ctx);events=prior&&prior.dayId===next.dayId&&anchorValue(prior)===anchorValue(next)?water.events.map(e=>e.id===id?{...next,position:prior.position}:e):placeWaterEvent(water.events,next,ctx.points,reservedOrders(plan.resupplyPlan,'water',next.dayId));
 if(direction){const moved=moveWithinScope(events,id,direction,e=>e.position,(e,position)=>({...e,position}),reservedOrders(plan.resupplyPlan,'water',next.dayId));if(moved.find(e=>e.id===id)?.position===events.find(e=>e.id===id)?.position)throw Error('There is no movable water event in that direction at this location.');events=moved;}}
 return {...plan,water:validateWaterPlan({...water,events},ctx.days,ctx.points,(plan.mealParticipants??[]).map(p=>p.id))};
}
export function editFuelEvent(plan:FoodPlan,ctx:EditContext,prior:FuelEvent|undefined,next:FuelEvent|null,convert:boolean,direction?:-1|1):FoodPlan{
 let fuel=plan.fuelPlan;if(!fuel)throw Error('Add a fuel supply in Inventory first.');
 const id=next?.id??prior?.id;if(!id)throw Error('Missing fuel event.');
 const existing=fuel.events??[];checkPrior(existing,prior,id);
 let events=existing.filter(e=>e.id!==id);
 if(prior?.kind==='resupply'&&!next){fuel={...fuel,supplies:fuel.supplies.map(s=>s.arrivalEventId===id?{...s,arrivalEventId:undefined,availableDayId:prior.dayId}:s)};}
 if(next){checkAnchor(next,ctx);
 if(next.kind==='resupply'&&(prior?.kind!=='resupply'||next.supplyId!==prior.supplyId))throw Error('Supply arrivals are managed through resupply.');
 if(prior?.kind==='resupply'&&next.kind!=='resupply')throw Error('Supply arrivals cannot change event type.');
 const targetDay=next.dayId;
 const manual=fuel.days.find(d=>d.dayId===targetDay);
 if(next.kind==='consume'&&!hasFuelConsumptionEvents(fuel,next.dayId)&&manual?.gramsUsed!=null){
  if(!convert||next.grams!==manual.gramsUsed)throw Error('Convert the existing daily fuel total before adding detailed use.');
  if(plan.mealEvents?.some(m=>m.dayId===targetDay&&m.fuelFromMeal&&m.fuelGrams!==0))throw Error('The daily total covers meal fuel. Resolve the overlapping meal fuel and daily total before converting to avoid double counting.');
  if(plan.water?.events.some(w=>w.dayId===targetDay&&w.kind==='treat'&&w.treatmentMethod==='boil'&&w.treatmentFuelGrams!==undefined&&w.treatmentFuelGrams!==0))throw Error('The daily total covers treatment fuel. Clear separately associated treatment amounts before converting this total to avoid double counting.');
  next={...next,supplyId:'auto',preferredSupplyId:manual.preferredSupplyId};fuel={...fuel,days:fuel.days.map(d=>d.dayId===targetDay?{...d,gramsUsed:null}:d)};
 }
 events=prior&&prior.dayId===next.dayId&&anchorValue(prior)===anchorValue(next)?existing.map(e=>e.id===id?{...next!,order:prior.order}:e):placeFuelEvent(existing,next,ctx.points,reservedOrders(plan.resupplyPlan,'fuel',next.dayId));
 if(direction){const moved=moveWithinScope(events,id,direction,e=>e.order,(e,order)=>({...e,order}),reservedOrders(plan.resupplyPlan,'fuel',next.dayId));if(moved.find(e=>e.id===id)?.order===events.find(e=>e.id===id)?.order)throw Error('There is no movable fuel event in that direction at this location.');events=moved;}}
 // JSON round trip mirrors the server action and strips undefined optional keys.
 return {...plan,fuelPlan:validateFuelPlan(JSON.parse(JSON.stringify({...fuel,events})),ctx.days,ctx.points.map(p=>p.id),(plan.mealParticipants??[]).map(p=>p.id),(plan.mealEvents??[]).map(m=>m.id))};
}


