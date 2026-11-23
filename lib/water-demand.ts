/** Advisory water-demand comparisons. Never silently changes inventory or labels a source safe.
 * Hiking duration is explicit trip-day data; unknown duration stays unknown.
 */
import type { WaterPlan, WaterProjection } from "./water-system";

export type DemandInputDay = { id: string; durationMinutes: number | null };
export type WaterDemandDay = {
  dayId: string; hours: number | null; participants: number;
  estimatedLiters: number | null; scheduledLiters: number;
  fulfilledLiters: number; differenceLiters: number | null;
  source: "day-duration" | "unknown";
};
export type WaterDemandReport = { days: WaterDemandDay[]; unknownDays: number; shortageDays: number };
const round = (n:number) => Math.round((n + Number.EPSILON)*1000)/1000;
export function estimateWaterDemand(
  days: readonly DemandInputDay[], plan: WaterPlan|undefined, projection: WaterProjection,
  participantCount: number, rateLphPerPerson: number, mealLitersByDay?: ReadonlyMap<string,number>,
): WaterDemandReport {
  const people=Number.isSafeInteger(participantCount)&&participantCount>=1&&participantCount<=100?participantCount:1;
  const rate=Number.isFinite(rateLphPerPerson)&&rateLphPerPerson>=0.1&&rateLphPerPerson<=2?rateLphPerPerson:0.6;
  const camp=plan?.demand?.campLPerPersonDay??0;
  const cooking=plan?.demand?.cookingLPerPersonDay??0;
  const events=plan?.events??[];
  const balances=new Map((projection.eventBalances??[]).map(e=>[e.id,e]));
  const rows:WaterDemandDay[]=days.map(day=>{
    const duration=day.durationMinutes;
    const hours=duration!==null&&Number.isFinite(duration)&&duration>=0&&duration<=10080?round(duration/60):null;
    const cookingLiters=mealLitersByDay?.has(day.id)?(mealLitersByDay.get(day.id)??0):people*cooking;
    const estimated=hours===null?null:round(people*(hours*rate+camp)+cookingLiters);
    const scheduled=round(events.filter(e=>e.dayId===day.id&&e.kind==="consume").reduce((n,e)=>n+e.liters,0));
    const fulfilled=round(events.filter(e=>e.dayId===day.id&&e.kind==="consume").reduce((n,e)=>n+(balances.get(e.id)?.fulfilledLiters??0),0));
    return {dayId:day.id,hours,participants:people,estimatedLiters:estimated,scheduledLiters:scheduled,
      fulfilledLiters:fulfilled,differenceLiters:estimated===null?null:round(Math.max(0,estimated-scheduled)),
      source:hours===null?"unknown" as const:"day-duration" as const};
  });
  return {days:rows,unknownDays:rows.filter(d=>d.estimatedLiters===null).length,
    shortageDays:rows.filter(d=>d.differenceLiters!==null&&d.differenceLiters>0).length};
}

