/** A single source-ledger evaluation for an immutable plan/day/route snapshot.
 * Virtual pickups are derived once, never saved. A fresh snapshot gets a fresh
 * context: no module-level cache, no cross-build sharing, no stale identity keys.
 */
import {deriveAutomaticWater,withAutomaticWater,type WaterPlanningContext} from './automatic-water';
import type {Waypoint} from './trip-planner';
import type {FoodPlan} from './food-plan';
import {materializeResupplyLedgers,type CapturedLedgerProjections,type ResupplyLedgerStop} from './resupply-ledger';
import {projectWaterPlan} from './water-system';
import {projectFuelPlan} from './fuel-system';
import {withMealFuel} from './meal-resources';
export type WaterBalanceStatus="estimated"|"conditional"|"unknown";
export function createConsumablesSources(plan:FoodPlan,dayIds:readonly string[],route:readonly ResupplyLedgerStop[],context?:WaterPlanningContext){
  const capture:CapturedLedgerProjections={};
  const mealOnly=!context&&(plan.mealEvents??[]).some(m=>m.waterFromMeal);
  // Date-free reports use supplied day order, without inventing drinking demand.
  const mealContext:WaterPlanningContext|undefined=mealOnly?{days:dayIds.map((id,i)=>({id,date:new Date(i*86400000)})),logistics:null,people:1}:undefined;
  const effectiveContext=context??mealContext;
  const automation=effectiveContext?deriveAutomaticWater(plan,dayIds,route as readonly Waypoint[],effectiveContext,mealOnly):undefined;
  const linked=materializeResupplyLedgers(plan.resupplyPlan,plan.water,plan.fuelPlan,dayIds,route,capture,automation?water=>withAutomaticWater(water,automation):undefined,fuel=>withMealFuel(fuel,plan,dayIds,route,automation?.ranks));
  const water=linked.water??plan.water;
  const fuel=linked.fuel??plan.fuelPlan;
  // Track the first uncertain position on each day; earlier recorded balances remain useful.
  const waterProjection=capture.water??projectWaterPlan(water,dayIds,route);
  const eventMap=new Map(water?.events.map(e=>[e.id,e])??[]);
  const sourceUncertaintyPositions=new Map<string,number>();
  const nonSourceRanks=new Map<string,number>();
  const waterUncertainty=new Map<string,readonly string[]>();
  const uncertaintyRanks=new Map<string,number>();
  const reasons=new Set<string>();
  const pickups=new Map((plan.resupplyPlan?.events??[]).map(e=>[e.id,e]));
  const sourceRanks=new Map<string,number>();
  const inheritedConditional=new Set<string>();
  let unknownBefore=false,conditionalBefore=false;
  for(const dayId of dayIds){
    const day=automation?.days.find(d=>d.dayId===dayId);
    const rank=automation?.ranks.get(dayId);
    const end=(rank?.size??0)*4+4;
    let first=unknownBefore?0:day?.uncertaintyRank??Infinity;
    let sourceFirst=conditionalBefore?0:Infinity;
    if(conditionalBefore)inheritedConditional.add(dayId);
    for(const warning of day?.warnings??[])reasons.add(warning);
    for(const receipt of linked.receipts){
      if(receipt.category!=='water'||receipt.requested!==null)continue;
      const pickup=pickups.get(receipt.eventId);
      if(pickup?.dayId!==dayId)continue;
      const pos=pickup.waypointId?rank?.get(pickup.waypointId):undefined;
      first=Math.min(first,pos===undefined?end:pos+1);
      reasons.add('One or more water receipts have unknown quantities.');
    }
    // Availability uncertainty starts with a credited conditional refill, not its arrival.
    const conditional=waterProjection.eventBalances?.filter(b=>b.dayId===dayId&&b.sourceAvailability==='conditional')??[];
    nonSourceRanks.set(dayId,first);
    for(const balance of conditional){
      const event=eventMap.get(balance.id);
      if(!event)continue;
      const anchor=event.waypointId;
      const pos=anchor?rank?.get(anchor):undefined;
      sourceFirst=Math.min(sourceFirst,pos===undefined?end:pos+1);
      sourceUncertaintyPositions.set(dayId,Math.min(sourceUncertaintyPositions.get(dayId)??Infinity,event.position));
      reasons.add('Projected refills depend on unknown, assumed or seasonal source availability.');
    }
    sourceRanks.set(dayId,sourceFirst);
    if(Number.isFinite(first))unknownBefore=true;
    if(Number.isFinite(sourceFirst))conditionalBefore=true;
    const combined=Math.min(first,sourceFirst);
    if(Number.isFinite(combined))uncertaintyRanks.set(dayId,combined);
    if(reasons.size)waterUncertainty.set(dayId,[...reasons]);
  }
  function waterEventBalanceStatus(dayId:string,eventId:string,before=false):WaterBalanceStatus{
    const first=uncertaintyRanks.get(dayId);if(first===undefined)return "estimated";
    const event=eventMap.get(eventId);const rank=automation?.ranks.get(dayId);
    if(!event)return "unknown";
    const anchor=event.afterWaypointId??event.waypointId;const pos=anchor?rank?.get(anchor):undefined;
    const at=pos===undefined?(rank?.size??0)*4+4:pos+(event.afterWaypointId?(event.automatic?3:2.5):event.automatic?.kind==='meal'?2:1);
    const other=nonSourceRanks.get(dayId)??Infinity;
    const source=sourceUncertaintyPositions.get(dayId)??Infinity;
    if(at>=other)return "unknown";
    return inheritedConditional.has(dayId)||(before?event.position>source:event.position>=source)?"conditional":"estimated";
  }
  function waterEventUncertain(dayId:string,eventId:string,before=false){return waterEventBalanceStatus(dayId,eventId,before)!=="estimated";}
  function waterArrivalStatus(dayId:string,stopId:string):WaterBalanceStatus{
    const position=automation?.ranks.get(dayId)?.get(stopId);
    if(position===undefined||position>=(nonSourceRanks.get(dayId)??Infinity))return "unknown";
    return position>=(sourceRanks.get(dayId)??Infinity)?"conditional":"estimated";
  }
  return {linked,automation,waterUncertainty,uncertaintyRanks,waterEventUncertain,waterEventBalanceStatus,waterArrivalStatus,nonSourceRanks,waterPlan:water,fuelPlan:fuel,
    water:waterProjection,fuel:capture.fuel??(fuel?projectFuelPlan(fuel,dayIds):null)};
}
export type ConsumablesSources=ReturnType<typeof createConsumablesSources>;

