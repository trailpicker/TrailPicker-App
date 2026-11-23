"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Droplets, Save, ChevronDown } from "lucide-react";
import type { Waypoint } from "@/lib/trip-planner";
import { projectWaterPlan, type WaterPlan } from "@/lib/water-system";
import { analyzeScheduledWaterRoute } from "@/lib/water-route-plan";
import { adviseCleanContainerFill, simulateMissedRefill } from "@/lib/water-advisory";
import { summarizeWaterStopBalances, auditWaterItinerary } from "@/lib/water-itinerary";
import { calculateWaterLegs, readPrivateResources, type ResourceSettings } from "@/lib/trip-resources";
import { saveTripWaterSettings } from "@/lib/tracked-build-actions";
import {
  ROUTE_WATER_POINTS_CHANGED, ROUTE_WATER_POINTS_REQUEST,
  type RouteWaterPointsChanged, type RouteWaterPointsRequest,
} from "@/lib/route-water-events";

const input = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-green-700 focus:outline-none";

export default function WaterPlanningSection({ buildId, routePoints, logistics, detailedWater, tripDayIds, participantCount, readOnly=false }: {
  buildId: string; routePoints: Waypoint[]; logistics: unknown; detailedWater?: WaterPlan;
  tripDayIds: readonly string[]; participantCount: number; readOnly?:boolean;
}) {
  const router = useRouter();
  const saved = readPrivateResources(logistics).settings;
  const serverKey = JSON.stringify(saved);
  const [settings, setSettings] = useState<ResourceSettings>(() => saved);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const [whatIfMultiplier,setWhatIfMultiplier]=useState<1|1.25|1.5>(1.25);
  const [missedRefill,setMissedRefill]=useState("");
  const [source, setSource] = useState<RouteWaterPointsChanged | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!dirty) queueMicrotask(() => {
      if (!cancelled) setSettings(readPrivateResources(logistics).settings);
    });
    return () => { cancelled = true; };
    // Server props are authoritative only when local settings aren't dirty.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) setSource(current => current?.buildId === buildId ? current : null); });
    const update = (event: Event) => {
      const detail = (event as CustomEvent<RouteWaterPointsChanged>).detail;
      if (detail?.buildId === buildId) setSource(detail);
    };
    window.addEventListener(ROUTE_WATER_POINTS_CHANGED, update);
    const request: RouteWaterPointsRequest = { buildId, respond: setSource };
    window.dispatchEvent(new CustomEvent(ROUTE_WATER_POINTS_REQUEST, { detail: request }));
    return () => { active = false; window.removeEventListener(ROUTE_WATER_POINTS_CHANGED, update); };
  }, [buildId]);
  const points = source?.buildId === buildId ? source.points : routePoints;
  const usingDetailed = !!detailedWater;
  const effectiveSettings = useMemo(() => usingDetailed ? {
    ...settings,
    capacityL: (detailedWater?.containers ?? []).reduce((sum,c)=>sum+c.capacityL,0),
    reserveL: detailedWater?.reserveLiters ?? 0,
  } : settings, [settings,detailedWater,usingDetailed]);
  const legs = useMemo(() => calculateWaterLegs(points, effectiveSettings), [points, effectiveSettings]);
  const stepData = useMemo(() => points.slice(0,-1).map((stop,i)=>{
    const next=points[i+1];
    const leg=calculateWaterLegs([stop,next],effectiveSettings)[0];
    return {fromId:stop.id,toId:next.id,movingHours:leg?.movingHours??null,distanceKm:leg?.distanceKm??null};
  }),[points,effectiveSettings]);
  const projection = useMemo(()=>projectWaterPlan(detailedWater,tripDayIds,points),[detailedWater,tripDayIds,points]);
  const stopBalance = useMemo(()=>new Map(summarizeWaterStopBalances(detailedWater,projection).map(s=>[s.stopId,s])),[detailedWater,projection]);
  const stopAudit = useMemo(()=>auditWaterItinerary(detailedWater,tripDayIds,points),[detailedWater,tripDayIds,points]);
  const scheduledRoute = useMemo(()=>analyzeScheduledWaterRoute(points,stepData,detailedWater,projection,participantCount,settings.rateLph),
    [points,stepData,detailedWater,projection,participantCount,settings.rateLph]);
  const refillOptions=points.filter(p=>p.kind==="water"&&(detailedWater?.events??[]).some(e=>e.kind==="refill"&&e.waypointId===p.id));
  const effectiveMissed=refillOptions.some(p=>p.id===missedRefill)?missedRefill:"";
  const scenarioRows=useMemo(()=>{
    if(!usingDetailed)return [];
    const build=(title:string,scenarioPlan:WaterPlan|undefined,rate:number)=>{
      const scenarioProjection=projectWaterPlan(scenarioPlan,tripDayIds,points);
      const scenarioRoute=analyzeScheduledWaterRoute(points,stepData,scenarioPlan,scenarioProjection,participantCount,rate);
      return {title,ledgerShortage:scenarioProjection.totalShortfallLiters,overCapacity:scenarioRoute.overCapacityIntervals,
        unknown:scenarioRoute.unknownIntervals,sourceCount:scenarioRoute.intervals.length,
        worstGap:Math.max(0,...scenarioRoute.intervals.map(i=>i.capacityGapLiters??0))};
    };
    const baseline=build("Current plan",detailedWater,settings.rateLph);
    const elevated=build(`Demand ×${whatIfMultiplier}`,detailedWater,settings.rateLph*whatIfMultiplier);
    if(!effectiveMissed)return [baseline,elevated];
    const removed=simulateMissedRefill(detailedWater,effectiveMissed);
    return [baseline,elevated,build("Missed refill",removed,settings.rateLph),
      build(`Missed + demand ×${whatIfMultiplier}`,removed,settings.rateLph*whatIfMultiplier)];
  },[usingDetailed,detailedWater,tripDayIds,points,stepData,participantCount,settings.rateLph,whatIfMultiplier,effectiveMissed]);
  const refillLoadouts=useMemo(()=>scheduledRoute.intervals.map((interval,i)=>interval.requiredLiters===null?null:
    adviseCleanContainerFill(detailedWater?.containers??[],interval.requiredLiters,i===0?"starting":"empty")),
    [scheduledRoute,detailedWater]);
  const refills = points.filter(p => p.kind === "water" && p.resource?.refillConfirmed && p.resource?.waterReliability !== "unavailable").length;
  const waterStops = points.filter(p=>p.kind==="water");
  const scheduledRefills = new Map<string,{events:number;liters:number}>();
  for(const event of detailedWater?.events??[]){
    if(event.kind!=="refill"||!event.waypointId)continue;
    const previous=scheduledRefills.get(event.waypointId)??{events:0,liters:0};
    scheduledRefills.set(event.waypointId,{events:previous.events+1,liters:previous.liters+event.liters});
  }
  const scheduledWaterStops=waterStops.filter(p=>scheduledRefills.has(p.id)).length;
  const update = (key: keyof ResourceSettings, value: string, min: number, max: number) => {
    const n = Number(value);
    if (value.trim() === "" || !Number.isFinite(n)) return;
    setSettings(current => ({ ...current, [key]: Math.max(min, Math.min(max, n)) }));
    setDirty(true); setMessage("");
  };
  async function save() {
    if (!dirty || saving) return;
    setSaving(true); setMessage("");
    try {
      const form = new FormData();
      form.set("buildId", buildId);
      form.set("waterSettings", JSON.stringify(settings));
      await saveTripWaterSettings(form);
      setDirty(false); setMessage("Water settings saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save water settings.");
    } finally { setSaving(false); }
  }
  return <section aria-label="Water planning" className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="flex items-center gap-2 text-base font-bold text-gray-950"><Droplets className="h-4 w-4 text-blue-700"/>Water planning</h3>
        <p className="mt-1 text-xs text-gray-500">Carry estimates based on your mapped route and selected refill stops.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        {!readOnly&&dirty && <><span className="text-xs font-medium text-amber-800">Unsaved settings</span>
          <button type="button" onClick={save} disabled={saving}
            className="inline-flex items-center gap-1 rounded-lg bg-green-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"><Save className="h-3.5 w-3.5"/>{saving ? "Saving…" : "Save water"}</button></>}
        {!readOnly&&<button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          onClick={() => setOpen(value => !value)} aria-expanded={open}><ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}/>Water settings</button>}
      </div>
    </div>
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-700">
      <span>Capacity: <strong>{effectiveSettings.capacityL} L</strong></span>
      <span>Reserve: <strong>{effectiveSettings.reserveL} L</strong></span>
      <span>Potential refill stops: <strong>{refills}</strong></span>
      {usingDetailed&&<span>Scheduled in events: <strong>{scheduledWaterStops}</strong></span>}
    </div>
    {!readOnly&&open && <div className="mt-4 grid gap-3 border-t border-gray-100 pt-3 sm:grid-cols-3">
      {([ ["rateLph", "Usage assumption (L/hour)", 0.1, 2, 0.1],
          ...(!usingDetailed ? [["reserveL", "Reserve (L)", 0, 5, 0.25],
          ["capacityL", "Carry capacity (L)", 0.25, 20, 0.25]] as const : []) ] as const).map(([key, label, min, max, step]) =>
        <label className="block space-y-1 text-xs font-medium text-gray-700" key={key}>{label}
          <input type="number" inputMode="decimal" min={min} max={max} step={step} className={input}
            value={settings[key]} onChange={e => update(key, e.target.value, min, max)}/>
        </label>)}
      <p role="status" className="text-xs text-gray-600 sm:col-span-3">{message || (dirty ? "Save your new water settings before leaving the page." : "Saved water settings")}</p>
    </div>}
    {!legs.length ? <p className="mt-3 text-xs text-gray-500">Add at least two itinerary stops to estimate water between them.</p> :
      <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b border-gray-200 text-gray-600"><th className="py-2 pr-3">From → to</th><th className="py-2 pr-3">Trail distance</th><th className="py-2 pr-3">Moving hours</th><th className="py-2">Estimated need</th></tr></thead><tbody>
        {legs.map((leg, i) => <tr key={i} className="border-b border-gray-100"><td className="py-2 pr-3 font-medium">{leg.from} → {leg.to}</td><td className="py-2 pr-3">{leg.distanceKm === null ? "Unknown" : `${leg.distanceKm} km`}</td><td className="py-2 pr-3">{leg.movingHours === null ? "Unknown" : `${leg.movingHours} h`}</td><td className="py-2">
          {leg.requiredL === null ? <span className="text-gray-500">Incomplete route data</span> : <span className={leg.exceedsCapacity ? "font-semibold text-amber-800" : "font-semibold text-gray-900"}>{leg.requiredL} L including reserve{leg.exceedsCapacity ? " · Above capacity" : ""}</span>}
          <span className="block text-gray-500">{leg.note}</span>
        </td></tr>)}
      </tbody></table></div>}
    {usingDetailed && <div className="mt-4 space-y-3 border-t border-gray-100 pt-3">
      <p className="text-xs text-gray-500">Capacity and reserve come from your container plan. Route legs are hypothetical: they split at mapped, confirmed potential sources even if you have not scheduled an actual refill.</p>
      <h4 className="text-xs font-bold text-gray-900">Mapped water stops vs scheduled refills</h4>
      {!waterStops.length?<p className="text-xs text-gray-500">No water stops mapped. Add them in the route itinerary, then link refill events in Food &amp; Consumables.</p>:
      <div className="overflow-x-auto rounded-lg border border-gray-200"><table className="w-full text-left text-xs"><thead className="bg-gray-50 text-gray-600"><tr><th className="px-3 py-2">Mapped stop</th><th className="px-3 py-2">Reported availability</th><th className="px-3 py-2">Events scheduled</th><th className="px-3 py-2">Balance after linked events</th></tr></thead><tbody className="divide-y divide-gray-100">{waterStops.map(stop=>{
        const scheduled=scheduledRefills.get(stop.id);
        const reliability=stop.resource?.waterReliability??"unknown";
        const ready=stop.resource?.refillConfirmed&&reliability!=="unavailable";
        return <tr key={stop.id}><th className="px-3 py-2 font-medium">{stop.name}</th><td className={`px-3 py-2 ${!ready?"text-amber-800":"text-gray-700"}`}>{reliability}{stop.resource?.refillConfirmed?" · manually confirmed":" · unconfirmed"}</td><td className="px-3 py-2">{scheduled?`${scheduled.events} event(s), ${Number(scheduled.liters.toFixed(3))} L requested`:"No refill event"}{scheduled&&!ready&&<span className="block font-semibold text-amber-800">Scheduled at an unconfirmed or unavailable source</span>}</td><td className="px-3 py-2">{stopBalance.get(stop.id)?<><span className="block">{stopBalance.get(stop.id)!.cleanAfterLiters} L clean</span><span className="block text-gray-500">{stopBalance.get(stop.id)!.untreatedAfterLiters} L untreated</span></>:<span className="text-gray-500">No linked events</span>}</td></tr>;
      })}</tbody></table></div>}
      {!!stopAudit.reorderedCount&&<p className="text-xs font-semibold text-amber-800">{stopAudit.reorderedCount} water event position(s) disagree with the route order. Linked water events are aligned automatically in Water Schedule.</p>}
      <p className="text-xs text-gray-500">The balances shown are after the last water event linked to each stop, using the saved event order. Unlinked consumption cannot be placed on the map; these are not predictions of actual water availability at the source.</p>
      {refills>scheduledWaterStops&&<p className="text-xs text-amber-800">Some potential refill stops have no scheduled refill event. Do not treat those stops as replenishing the actual water inventory.</p>}
      <div className="border-t border-gray-100 pt-4 space-y-2" aria-label="Scheduled refill route assessment">
        <h4 className="text-xs font-bold text-gray-900">Scheduled refill route assessment</h4>
        <p className="text-xs text-gray-500">Groups consecutive route segments between explicitly scheduled mapped refills, not every potential stream. Estimates use {participantCount} participant(s), {settings.rateLph} L/hour/person, and your container capacity and clean-water reserve. They are not automatic consumption or a guarantee of water availability. Event order is separate from map order.</p>
        {!scheduledRoute.intervals.length?<p className="text-xs text-gray-500">A continuous route with at least two stops is needed to compare scheduled refills.</p>:
        <div className="overflow-x-auto rounded-lg border border-gray-200"><table className="w-full text-left text-xs"><thead className="bg-gray-50 text-gray-600"><tr>{["Between stops","Measured moving time","Advisory group need","Capacity gap","Refill at end","Clean container loadout","Risk notes"].map(h=><th key={h} className="px-3 py-2">{h}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">
          {scheduledRoute.intervals.map((interval,i)=><tr key={`${interval.fromId}:${interval.toId}:${i}`}>
            <td className="px-3 py-2 font-medium">{interval.fromName} → {interval.toName}</td>
            <td className="px-3 py-2 whitespace-nowrap">{interval.movingHours===null?"Unknown":`${interval.movingHours} h`}</td>
            <td className="px-3 py-2 whitespace-nowrap">{interval.requiredLiters===null?"Unknown":`${interval.requiredLiters} L`}</td>
            <td className={`px-3 py-2 whitespace-nowrap ${(interval.capacityGapLiters??0)>0?"font-semibold text-amber-800":"text-gray-700"}`}>{interval.capacityGapLiters===null?"Unknown":`${interval.capacityGapLiters} L`}</td>
            <td className="px-3 py-2">{interval.refillSourceStatus==="not-scheduled"?"No scheduled refill":`${interval.refillRequestedLiters} L requested, ${interval.refillFulfilledLiters} L fulfilled`}
              {interval.refillSourceStatus!=="not-scheduled"&&<span className="block text-gray-500">{interval.refillSourceStatus.replace("scheduled-","")}</span>}</td>
            <td className="px-3 py-2">{refillLoadouts[i] ? <>
              <span className="block font-medium text-gray-900">{i===0?"Add at departure":"Hypothetical after refill"}: {refillLoadouts[i]!.suggestedAddLiters} L</span>
              {refillLoadouts[i]!.steps.map(step=><span key={step.containerId} className="block text-gray-600">{step.name}: +{step.addLiters} L</span>)}
              {refillLoadouts[i]!.unmetLiters>0&&<span className="block font-semibold text-amber-800">Clean-storage gap: {refillLoadouts[i]!.unmetLiters} L</span>}
              {!refillLoadouts[i]!.steps.length&&<span className="block text-gray-500">No fill needed</span>}
            </>:<span className="text-gray-500">Unknown route demand</span>}</td>
            <td className="px-3 py-2">{interval.warnings.length?<span className="font-medium text-amber-800">{interval.warnings.join(" ")}</span>:"No additional flags"}</td>
          </tr>)}
        </tbody></table></div>}
        {!!scheduledRoute.unmatchedRefillEvents&&<p className="text-xs text-amber-800">{scheduledRoute.unmatchedRefillEvents} refill event(s) link to a stop not in the current route; those do not divide the route assessment.</p>}
        <p className="text-xs text-gray-500">Container loadout suggestions use clean containers only. The first interval starts from recorded initial contents; later intervals show hypothetical full-load requirements from empty containers, not actual remaining stock. No water events are created automatically. Treatment may be needed for collected water, and no source is guaranteed.</p>
      </div>
      <div className="border-t border-gray-100 pt-4 space-y-3" aria-label="What-if water scenarios">
        <div><h4 className="text-xs font-bold text-gray-900">Water what-if scenarios</h4>
          <p className="mt-1 text-xs text-gray-500">Compare higher route demand and a missed scheduled refill without changing saved events. Demand multipliers affect the route advisory only, not actual recorded water use; removing a refill affects the chronological ledger. Results are planning estimates, not guarantees.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-xs font-semibold text-gray-700">Demand sensitivity<select className={input} value={whatIfMultiplier} onChange={e=>setWhatIfMultiplier(Number(e.target.value) as 1|1.25|1.5)}>
            <option value={1}>Same usage</option><option value={1.25}>25% higher</option><option value={1.5}>50% higher</option>
          </select></label>
          <label className="block space-y-1 text-xs font-semibold text-gray-700">What if this refill is unavailable?<select className={input} value={effectiveMissed} onChange={e=>setMissedRefill(e.target.value)}>
            <option value="">All scheduled refills available</option>{refillOptions.map(stop=><option key={stop.id} value={stop.id}>{stop.name}</option>)}
          </select></label>
        </div>
        <div className="overflow-x-auto rounded-lg border border-gray-200"><table className="w-full text-left text-xs"><thead className="bg-gray-50 text-gray-600"><tr>{["Scenario","Recorded-event shortage","Intervals over total capacity","Largest capacity gap","Unknown intervals"].map(h=><th key={h} className="px-3 py-2">{h}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">
          {scenarioRows.map(row=><tr key={row.title}><th className="px-3 py-2 font-medium">{row.title}</th>
            <td className={`px-3 py-2 ${row.ledgerShortage>0?"font-semibold text-amber-800":""}`}>{row.ledgerShortage} L</td>
            <td className={`px-3 py-2 ${row.overCapacity>0?"font-semibold text-amber-800":""}`}>{row.overCapacity}</td>
            <td className="px-3 py-2">{row.worstGap} L</td><td className="px-3 py-2">{row.unknown}</td></tr>)}
        </tbody></table></div>
        <p className="text-xs text-gray-500">A missed source removes its refill events but does not automatically add drinking events. Route advice is recalculated for intervals without that refill. This is a comparison, not an automatic resupply plan. Full route data and verified source conditions are still required.</p>
      </div>
    </div>}
    {source?.draft && <p className="mt-2 text-xs text-amber-800">Estimates use unsaved route edits. Save route to keep the waypoint changes.</p>}
    <p className="mt-3 text-xs leading-5 text-gray-500">Planning estimates only. Check water availability and safety independently; conditions and needs can vary. Unverified water sources are not guaranteed refills.</p>
  </section>;
}



