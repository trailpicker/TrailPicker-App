/** Phase 6: non-mutating fuel plan consistency review. Advisory, not safety certification. */
import {isSpecificFuelType, orderedFuelEvents, projectFuelPlan, type FuelPlan} from './fuel-system';

export type FuelAuditIssue={
  code:string; severity:'error'|'warning'|'info';message:string;
  dayId?:string;eventId?:string;supplyId?:string;
};
export type FuelAuditContext={
  dayIds:readonly string[];
  /** Stops must be in the order of the existing itinerary, not alphabetic order. */
  waypoints?:readonly {id:string;name:string;dayId?:string|null;time?:string|null}[];
  gear?:readonly {id:string;name:string;quantity:number}[];
  participants?:readonly {id:string;name:string}[];
  projection?:ReturnType<typeof projectFuelPlan>;
  meals?:readonly {id:string;dayId:string}[];
};
export type FuelAudit={issues:FuelAuditIssue[];errors:number;warnings:number;infos:number};

/** A clear plan means no *detected inconsistencies*, not a guarantee of sufficient fuel. */
export function auditFuelPlan(plan:FuelPlan,context:FuelAuditContext):FuelAudit{
  const issues:FuelAuditIssue[]=[];
  const add=(code:string,severity:FuelAuditIssue['severity'],message:string,detail:Partial<FuelAuditIssue>={})=>
    issues.push({code,severity,message,...detail});
  const days=new Set(context.dayIds);
  const stops=context.waypoints??[];
  const stopsById=new Map(stops.map((s,i)=>[s.id,{...s,index:i}]));
  const gear=context.gear??[];
  const gearById=new Map(gear.map(g=>[g.id,g]));
  const people=new Set((context.participants??[]).map(p=>p.id));
  const meals=new Map((context.meals??[]).map(m=>[m.id,m]));
  const stoves=new Map((plan.stoves??[]).map(s=>[s.id,s]));
  const supplies=new Map(plan.supplies.map(s=>[s.id,s]));
  const linkedGearCount=new Map<string,number>();
  for(const supply of plan.supplies){
    if(supply.startingGrams===null)add('unknown-supply','info',`${supply.name}: starting contents are unknown.`,{supplyId:supply.id});
    if(supply.countContainerInPack&&supply.tareGrams===null)
      add('unknown-tare','warning',`${supply.name}: container mass is included, but tare is unknown.`,{supplyId:supply.id});
    if(supply.linkedGearItemId){
      linkedGearCount.set(supply.linkedGearItemId,(linkedGearCount.get(supply.linkedGearItemId)??0)+1);
      const item=gearById.get(supply.linkedGearItemId);
      if(!item||item.quantity<=0)add('missing-container-gear','warning',`${supply.name}: linked Builder gear is missing or its quantity is zero.`,{supplyId:supply.id});
      if(supply.countContainerInPack)add('duplicate-tare','warning',`${supply.name}: both Builder gear and Fuel Planning are set to count this container's tare.`,{supplyId:supply.id});
    }
    if(supply.participantId&&context.participants&&!people.has(supply.participantId))
      add('missing-owner','warning',`${supply.name}: assigned participant is no longer in the roster.`,{supplyId:supply.id});
    if(supply.availableDayId&&!days.has(supply.availableDayId))
      add('missing-arrival-day','error',`${supply.name}: its available day was removed.`,{supplyId:supply.id});
  }
  for(const [id,count] of linkedGearCount){
    const item=gearById.get(id);
    if(item&&count>item.quantity)add('duplicate-container-reference','warning',`${count} fuel supplies link to ${item.name}, but Builder quantity is ${item.quantity}.`);
  }
  for(const stove of plan.stoves??[]){
    if(!stove.linkedGearItemId){add('unlinked-stove','info',`${stove.name}: stove is not linked to Builder gear.`);continue;}
    const item=gearById.get(stove.linkedGearItemId);
    if(!item||item.quantity<=0)add('missing-stove-gear','warning',`${stove.name}: linked stove gear is missing or unavailable.`);
  }
  for(const budget of plan.mealBudgets??[]){
    if(context.meals&&!meals.has(budget.mealEventId))
      add('missing-meal-budget','warning',`A fuel budget points to a deleted meal (${budget.mealEventId}).`);
    if(budget.stoveId&&!stoves.has(budget.stoveId))
      add('missing-budget-stove','warning',`A meal fuel budget points to a removed stove.`);
  }
  const events=orderedFuelEvents(plan.events??[],context.dayIds);
  let prevDay:string|null=null,prevStopIndex=-1,previousTime:string|undefined;
  for(const event of events){
    if(event.dayId!==prevDay){prevDay=event.dayId;prevStopIndex=-1;previousTime=undefined;}
    if(event.time){
      if(previousTime&&event.time<previousTime)add('clock-order-conflict','warning',`Fuel event ${event.id} has an earlier clock time than a preceding event. Ledger order still controls fuel use.`,{dayId:event.dayId,eventId:event.id});
      previousTime=event.time;
    }
    if(!days.has(event.dayId))add('missing-event-day','error',`Fuel event ${event.id} refers to a deleted day.`,{eventId:event.id});
    if(event.waypointId||event.afterWaypointId){
      const stop=stopsById.get((event.waypointId??event.afterWaypointId)!);
      if(!stop&&context.waypoints)add('missing-stop','warning',`Fuel event ${event.id} links to a deleted route stop.`,{dayId:event.dayId,eventId:event.id});
      else if(stop){
        if(stop.dayId&&stop.dayId!==event.dayId)add('stop-day-mismatch','warning',`Fuel event ${event.id} is linked to a stop on another day.`,{dayId:event.dayId,eventId:event.id});
        const rank=stop.index*2+(event.afterWaypointId?1:0);
        if(prevStopIndex>rank)add('stop-order-conflict','warning',`Fuel event ${event.id} appears after a later itinerary stop; check ledger order.`,{dayId:event.dayId,eventId:event.id});
        prevStopIndex=rank;
        if(event.time&&stop.time&&event.time<stop.time)
          add('stop-time-conflict','info',`Fuel event ${event.id} is timed before its linked stop; verify the intended order.`,{dayId:event.dayId,eventId:event.id});
      }
    }
    if(event.kind==='consume'){
      if(event.mealEventId){
        const meal=meals.get(event.mealEventId);
        if(context.meals&&!meal)add('missing-event-meal','warning',`Consumption event ${event.id} links to a deleted meal.`,{dayId:event.dayId,eventId:event.id});
        else if(meal&&meal.dayId!==event.dayId)add('meal-day-mismatch','warning',`Consumption event ${event.id} and its meal have different days.`,{dayId:event.dayId,eventId:event.id});
      }
      if(event.stoveId&&!stoves.has(event.stoveId))add('missing-event-stove','warning',`Consumption event ${event.id} references a removed stove.`,{dayId:event.dayId,eventId:event.id});
      const supply=event.supplyId==='auto'?undefined:supplies.get(event.supplyId);
      const stove=event.stoveId?stoves.get(event.stoveId):undefined;
      if(supply&&stove){
        if(stove.compatibleFuelTypes.length&&!isSpecificFuelType(supply.fuelType))
          add('fuel-type-unverified','warning','Specific fuel type is not recorded; compatibility is not verified.',{dayId:event.dayId,eventId:event.id,supplyId:supply.id});
        else if(stove.compatibleFuelTypes.length&&isSpecificFuelType(supply.fuelType)&&!stove.compatibleFuelTypes.includes(supply.fuelType))
          add('fuel-incompatible','error',`${stove.name} is not documented as compatible with ${supply.fuelType}.`,{dayId:event.dayId,eventId:event.id,supplyId:supply.id});
        if(stove.compatibleContainerTypes?.length&&!stove.compatibleContainerTypes.includes(supply.containerType))
          add('connector-incompatible','error',`${stove.name} is not documented as compatible with ${supply.containerType} containers.`,{dayId:event.dayId,eventId:event.id,supplyId:supply.id});
      }
    }
  }
  const forecast=context.projection??projectFuelPlan(plan,context.dayIds);
  for(const day of forecast.days){
    if(day.shortfallGrams!==null&&day.shortfallGrams>0)
      add('known-shortfall','error',`Known scheduled fuel shortfall: ${day.shortfallGrams} g.`,{dayId:day.dayId});
    if(day.reserveGapGrams!==null&&day.reserveGapGrams>0)
      add('reserve-gap','warning',`Remaining fuel is ${day.reserveGapGrams} g below the selected reserve.`,{dayId:day.dayId});
    if(day.uncertain)add('unknown-balance','info',`Fuel balance cannot be confirmed for this day.`,{dayId:day.dayId});
  }
  return {issues,errors:issues.filter(i=>i.severity==='error').length,
    warnings:issues.filter(i=>i.severity==='warning').length,
    infos:issues.filter(i=>i.severity==='info').length};
}



