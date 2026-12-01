/** System 3: deterministic, advisory-only refill, gear, and what-if helpers.
 * These functions NEVER save changes, verify potability, or invent consumable events.
 */
import type { WaterContainer, WaterPlan, WaterEvent } from "./water-system";

const round=(n:number)=>Math.round((n+Number.EPSILON)*1000)/1000;
export type WaterFillStep={containerId:string;name:string;addLiters:number;resultLiters:number};
export type WaterFillAdvice={targetLiters:number;startingCleanLiters:number;additionalNeededLiters:number;
  suggestedAddLiters:number;unmetLiters:number;cleanCapacityLiters:number;steps:WaterFillStep[]};

/** Optimistic container packing advice for an explicitly entered target.
 * `starting` uses actual trip-start contents; `empty` is ONLY a hypothetical post-refill loadout.
 * Never adds untreated water to clean storage or changes recorded inventory.
 */
export function adviseCleanContainerFill(containers:readonly WaterContainer[],targetLiters:number,mode:"starting"|"empty"):WaterFillAdvice{
  const clean=containers.filter(c=>c.kind==="clean");
  const cap=round(clean.reduce((n,c)=>n+c.capacityL,0));
  const starting=round(mode==="starting"?clean.reduce((n,c)=>n+c.startingLiters,0):0);
  const target=Number.isFinite(targetLiters)&&targetLiters>=0?round(Math.min(targetLiters,100000)):0;
  let remaining=round(Math.max(0,target-starting));
  const steps:WaterFillStep[]=[];
  for(const container of [...clean].sort((a,b)=>{
    const freeA=a.capacityL-(mode==="starting"?a.startingLiters:0);
    const freeB=b.capacityL-(mode==="starting"?b.startingLiters:0);
    return freeB-freeA||a.id.localeCompare(b.id);
  })){
    const now=mode==="starting"?container.startingLiters:0;
    const add=round(Math.min(remaining,Math.max(0,container.capacityL-now)));
    if(add>0)steps.push({containerId:container.id,name:container.name,addLiters:add,resultLiters:round(now+add)});
    remaining=round(Math.max(0,remaining-add));
  }
  return {targetLiters:target,startingCleanLiters:starting,additionalNeededLiters:round(Math.max(0,target-starting)),
    suggestedAddLiters:round(steps.reduce((n,s)=>n+s.addLiters,0)),unmetLiters:remaining,cleanCapacityLiters:cap,steps};
}

export type WaterWhatIf={ missedSourceId?:string; demandMultiplier:1|1.25|1.5 };
/** A scenario is a deep-enough independent plan for read-only simulation; stored event objects are never mutated. */
export function simulateMissedRefill(plan:WaterPlan|undefined,missedSourceId?:string):WaterPlan|undefined{
  if(!plan||!missedSourceId)return plan;
  return {...plan, events:(plan.events??[]).filter(e=>e.kind!=="refill"||e.waypointId!==missedSourceId)};
}
export type WaterGearLine={id:string;name:string;quantity:number;category?:string};
export type TreatmentGearIssue={eventId:string;message:string};
/** Cross-check explicit link integrity only. Gear naming alone cannot verify equipment suitability. */
export function reviewTreatmentGear(plan:WaterPlan|undefined,gear:readonly WaterGearLine[]):TreatmentGearIssue[]{
  if(!plan)return [];
  const results:TreatmentGearIssue[]=[];
  const gearById=new Map(gear.map(g=>[g.id,g]));
  const filters=new Map((plan.filters??[]).map(f=>[f.id,f]));
  for(const event of plan.events??[]){
    if(event.kind!=="treat"&&!(event.kind==="refill"&&event.treatmentMethod))continue;
    const linked=event.treatmentGearItemId?gearById.get(event.treatmentGearItemId):undefined;
    if(event.treatmentGearItemId&&(!linked||linked.quantity<=0))
      results.push({eventId:event.id,message:"Treatment gear is missing or has zero quantity in Builder."});
    if(event.treatmentMethod==="filter"&&event.filterId){
      const filter=filters.get(event.filterId);
      if(!filter)results.push({eventId:event.id,message:"Linked filter record is missing."});
      else if(filter.linkedGearItemId&&event.treatmentGearItemId&&filter.linkedGearItemId!==event.treatmentGearItemId)
        results.push({eventId:event.id,message:"Filter record and treatment event reference different Builder gear."});
      else if(filter.linkedGearItemId&&(!gearById.get(filter.linkedGearItemId)||gearById.get(filter.linkedGearItemId)!.quantity<=0))
        results.push({eventId:event.id,message:"Filter's linked Builder gear is missing or has zero quantity."});
    }
  }
  return results;
}
/** Event-order rule for refill scenarios: drop all refill events linked to the selected waypoint.
 * The what-if represents an unavailable source, not an automatic reroute or newly recorded consumption.
 */
export function scenarioScheduledEvents(plan:WaterPlan|undefined,options:WaterWhatIf):readonly WaterEvent[]{
  return simulateMissedRefill(plan,options.missedSourceId)?.events??[];
}


