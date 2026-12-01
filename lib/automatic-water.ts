/** Derived, read-only water requests. Never serialize these into a saved FoodPlan.
 * All quantities are planning assumptions, not recommended intake or confirmed supply. */
import {type FoodPlan} from './food-plan';
import {mealWaterQuantity} from './meal-resources';
import type {WaterEvent,WaterPlan} from './water-system';
import type {Waypoint,PlannerDay} from './trip-planner';
import {usableTrailSegment} from './trail-routing';
import {consolidateOvernightStops,inheritedOvernightForDay} from './overnight-handoffs';
import {readPrivateResources} from './trip-resources';
export type WaterPlanningContext={days:readonly (Pick<PlannerDay,'id'|'date'>&{distanceKm?:number|null})[];logistics:unknown;people:number};
export type AutomaticWaterKind='drinking'|'meal';
export type AutomaticWaterDay={dayId:string;distanceKm:number|null;drinkingLiters:number|null;cookingLiters:number;mealWaterUnknown?:boolean;manualLiters:number;incomplete:boolean;warnings:string[];uncertaintyRank:number|null;distanceIncomplete:boolean};
export type AutomaticWaterRequest={id:string;dayId:string;kind:AutomaticWaterKind;liters:number;stopId?:string;after?:boolean;destinationId?:string;mealEventId?:string;label:string;rank:number};
const round=(n:number)=>Math.round((n+Number.EPSILON)*1000)/1000;
export function deriveAutomaticWater(plan:FoodPlan,dayIds:readonly string[],route:readonly Waypoint[],context:WaterPlanningContext,mealOnly=false){
 const days=[...context.days].sort((a,b)=>+new Date(a.date)-+new Date(b.date));
 const points=consolidateOvernightStops(route,days).points;
 const {rateLpkm,automaticDrinking:configuredDrinking=true}=readPrivateResources(context.logistics).settings;
 const automaticDrinking=!mealOnly&&configuredDrinking;
 const count=context.people;
 const people=Number.isFinite(count)&&count>=1?Math.min(100,Math.floor(count)):1;
 const rate=!automaticDrinking?0:rateLpkm===null?null:rateLpkm*people;
 const requests:AutomaticWaterRequest[]=[];
 const summaries:AutomaticWaterDay[]=[];
 const ranks=new Map<string,Map<string,number>>();
 for(const dayId of dayIds){
  const day=days.find(d=>d.id===dayId);
  const own=points.filter(p=>p.dayId===dayId);
  const inherited=inheritedOvernightForDay(points,days,dayId);
  const visits=[...(inherited?[inherited.point]:[]),...own];
  const rank=new Map(visits.map((p,i)=>[p.id,i*4]));ranks.set(dayId,rank);
  const end=visits.length*4+4;
  const warnings:string[]=[];
  let uncertaintyRank:number|null=null;
  const warn=(message:string,at:number)=>{warnings.push(message);uncertaintyRank=uncertaintyRank===null?at:Math.min(uncertaintyRank,at);};
  const local:AutomaticWaterRequest[]=[];
  const add=(kind:AutomaticWaterKind,liters:number,position:number,key:string,label:string,stopId?:string,after?:boolean,destinationId?:string)=>{
   if(round(liters)>0)local.push({id:`auto-water:${dayId}:${kind}:${key}`,dayId,kind,liters:round(liters),rank:position,label,stopId,after,destinationId});
  };
  let knownKm=0,missing=0,roundedDrinking=0;
  if(rate===null)warn('Choose a drinking-water estimate before relying on projected remaining water.',3);
  for(let i=1;i<visits.length;i++){
   const from=visits[i-1],to=visits[i];
   const adjacent=points.indexOf(to)===points.indexOf(from)+1;
   const trail=adjacent&&!from.manualToNext?usableTrailSegment(from,to):null;
   if(!trail||!Number.isFinite(trail.distanceM)||trail.distanceM<0){missing++;if(automaticDrinking)warn(`Route distance before ${to.name} is unknown; water remaining there may be overestimated.`,rank.get(from.id)!+3);continue;}
   knownKm+=trail.distanceM/1000;
   if(rate!==null){
    // Round cumulatively so short legs do not inflate demand.
    const cumulative=round(knownKm*rate);
    add('drinking',cumulative-roundedDrinking,rank.get(from.id)!+3,`${from.id}:${to.id}`,`Drinking water · before ${to.name}`,from.id,true,to.id);
    roundedDrinking=cumulative;
   }
  }
  const saved=day?.distanceKm;
  const validSaved=typeof saved==='number'&&Number.isFinite(saved)&&saved>=0&&saved<=1000;
  const complete=visits.length>1&&missing===0;
  // A saved day total is usable only without mapped legs. A partially routed day
  // may have a stale generated total; do not silently spread it across gaps.
  const dailyOnly=visits.length<=1&&validSaved;
  const distance=complete?knownKm:dailyOnly?saved:knownKm>0?knownKm:null;
  if(!complete&&automaticDrinking){
   if(dailyOnly&&saved>0)warn('Saved daily distance is not mapped; drinking water is estimated at day end.',end);
   else if(!dailyOnly)warn('Route distance is incomplete; drinking-water estimates cover only measured legs.',visits.length<=1?end:uncertaintyRank??end);
  }
  if(rate!==null&&dailyOnly&&saved>0)add('drinking',round(saved*rate),end,'daily','Drinking water · unplaced estimate');
  if((plan.water?.events??[]).some(e=>e.dayId===dayId&&!e.waypointId&&!e.afterWaypointId&&(e.liters>0||e.allocation==='full')))warn('Unplaced water events count toward daily totals. The remaining-water projection assumes they occur at day end; actual balances may differ.',end);
  if((plan.resupplyPlan?.events??[]).some(e=>e.dayId===dayId&&e.waterInventoryLinked&&!['draft','missed','cancelled'].includes(e.status)&&!e.waypointId&&e.lines.some(l=>l.category==='water')))warn('Unplaced water receipts are included in an end-of-day projection only; assign them to a stop to assess route availability.',end);
  let mealWaterUnknown=false;
  for(const meal of plan.mealEvents??[]){
   if(meal.dayId!==dayId||!meal.waterFromMeal)continue;
   const amount=mealWaterQuantity(plan,meal);
   const pos=meal.stopId?rank.get(meal.stopId):undefined;
   const at=pos===undefined?end:pos+2;
   if(amount===null){mealWaterUnknown=true;warn('One or more meals have unspecified preparation water.',at);continue;}
   if(amount<=0)continue;
   if(pos===undefined)warn('Unplaced water events count toward daily totals. The remaining-water projection assumes they occur at day end; actual balances may differ.',end);
   local.push({id:`meal-water:${meal.id}`,dayId,kind:'meal',mealEventId:meal.id,liters:amount,rank:at,label:meal.label,...(pos!==undefined?{stopId:meal.stopId}:{})});
  }
  const manual=(plan.water?.events??[]).filter(e=>e.dayId===dayId&&e.kind==='consume');
  const active=local.filter(r=>r.liters>0);requests.push(...active);
  summaries.push({dayId,distanceKm:distance===null?null:round(distance),drinkingLiters:!automaticDrinking?0:rate===null||distance===null?null:round(active.filter(r=>r.kind==='drinking').reduce((n,r)=>n+r.liters,0)),cookingLiters:round(manual.filter(e=>e.purpose==='cooking').reduce((n,e)=>n+e.liters,0)+active.filter(r=>r.kind==='meal').reduce((n,r)=>n+r.liters,0)),...(mealWaterUnknown?{mealWaterUnknown:true}:{}),manualLiters:round(manual.filter(e=>e.purpose!=='cooking').reduce((n,e)=>n+e.liters,0)),incomplete:warnings.length>0,warnings:[...new Set(warnings)],uncertaintyRank,distanceIncomplete:!complete});
 }
 return {requests,days:summaries,ranks,rateLpkm,people,automaticDrinking};
}
export type AutomaticWaterReport=ReturnType<typeof deriveAutomaticWater>;
/** Project mapped events in route order, retaining saved order within each stop/gap.
 * Stop events and manual gap events precede the outgoing walking estimate.
 * Day-only records stay unplaced at day end. Never change the persisted order. */
export function withAutomaticWater(water:WaterPlan,automation:AutomaticWaterReport):WaterPlan{
 const events:WaterEvent[]=[];
 const usedIds=new Set(water.events.map(e=>e.id));
 for(const day of automation.days){
  const rank=automation.ranks.get(day.dayId)!;
  const end=rank.size*4+4;
  const rows:{event:WaterEvent;rank:number;order:number}[]=water.events.filter(e=>e.dayId===day.dayId).map(e=>{
   const anchor=e.afterWaypointId??e.waypointId;const pos=anchor?rank.get(anchor):undefined;
   return {event:e,rank:pos===undefined?end:pos+(e.afterWaypointId?2.5:1),order:e.position};
  });
  for(const r of automation.requests.filter(r=>r.dayId===day.dayId)){
   let id=r.id;while(usedIds.has(id))id+=':derived';usedIds.add(id);
   rows.push({rank:r.rank,order:Number.MAX_SAFE_INTEGER,event:{id,dayId:r.dayId,position:0,kind:'consume',liters:r.liters,containerId:'',purpose:r.kind==='meal'?'cooking':'drinking',automatic:{kind:r.kind,label:r.label,destinationId:r.destinationId,...(r.mealEventId?{mealEventId:r.mealEventId}:{})},...(r.stopId?r.after?{afterWaypointId:r.stopId}:{waypointId:r.stopId}:{})}});
  }
  rows.sort((a,b)=>a.rank-b.rank||a.order-b.order||a.event.id.localeCompare(b.event.id));
  events.push(...rows.map((r,i)=>({...r.event,position:i+1})));
 }
 return {...water,events:[...events,...water.events.filter(e=>!automation.ranks.has(e.dayId))]};
}


