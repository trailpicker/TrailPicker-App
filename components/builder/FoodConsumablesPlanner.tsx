"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, Check, Droplets, Flame, Info, Save,
  LockKeyhole, ArrowLeft, PackagePlus, Utensils, Boxes,
} from "lucide-react";
import { saveTripFoodPlan } from "@/lib/tracked-build-actions";
import { readWaypoints, type PlannerBuild } from "@/lib/trip-planner";
import { readPrivateResources } from "@/lib/trip-resources";
import { type PackAnalysis } from "@/lib/pack-analysis";
import WaterPlanningSection from "@/components/builder/WaterPlanningSection";
import WaterSystemSection from "@/components/builder/WaterSystemSection";
import WaterRateSettings from "@/components/builder/WaterRateSettings";
import WaterForecastSection from "@/components/builder/WaterForecastSection";
import FuelPlanningSection from "@/components/builder/FuelPlanningSection";
import ResupplyPlanningSection from "@/components/builder/ResupplyPlanningSection";
import OtherConsumablesSection from "@/components/builder/OtherConsumablesSection";
import UnifiedConsumptionTimeline from "@/components/builder/UnifiedConsumptionTimeline";
import UnifiedCarriedWeight from "@/components/builder/UnifiedCarriedWeight";
import UnifiedVisualAnalysis from "@/components/builder/UnifiedVisualAnalysis";
import UnifiedForecastScenarios from "@/components/builder/UnifiedForecastScenarios";
import {pruneOtherParticipants,projectOtherStartingMass,projectOtherConsumables} from "@/lib/other-consumables";
import {pruneResupplyParticipants} from "@/lib/resupply-logistics";
import { projectFuelPlan } from "@/lib/fuel-system";
import { materializeResupplyLedgers } from "@/lib/resupply-ledger";
import FoodInventorySection from "@/components/builder/FoodInventorySection";
import MealPlanningSection from "@/components/builder/MealPlanningSection";
import { useDisplayPreferences } from "@/components/settings/DisplayPreferencesProvider";
import { weightText } from "@/lib/user-preferences";
import { FOOD_INVENTORY_IMPORT } from "@/lib/food-inventory-toolbar-events";
import { MEAL_TEMPLATE_IMPORT } from "@/lib/meal-template-toolbar-events";
import {
  projectFoodPlan, readFoodPlan, type FoodPlan,
} from "@/lib/food-plan";

const detail = "text-xs leading-5 text-gray-500";
const resourceTabs = [
  { id: "food", label: "Food & meals", icon: Utensils },
  { id: "water", label: "Water", icon: Droplets },
  { id: "fuel", label: "Fuel", icon: Flame },
  { id: "other", label: "Other", icon: Boxes },
] as const;
type Resource = (typeof resourceTabs)[number]["id"];
const defaultWater = { startingLiters:0, countInPack:true, reserveLiters:0, containers:[], events:[] };

export default function FoodConsumablesPlanner({ pack, trip }: { pack: PackAnalysis; trip: PlannerBuild }) {
  const router = useRouter();
  const { weightUnit } = useDisplayPreferences();
  const format = (grams: number) => weightText(Math.max(0, grams), weightUnit);
  const signature = JSON.stringify(trip.tripLogistics ?? null);
  const [plan, setPlanState] = useState<FoodPlan>(() => readFoodPlan(trip.tripLogistics));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  // Keep the Food editor mounted in hidden panels: it owns the account food library
  // and the meal-template import/export listeners used by the Builder toolbar.
  const [resource, setResource] = useState<Resource>("food");
  const [resupplyOpen, setResupplyOpen] = useState(false);
  const resourceTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // The Builder import menu can dispatch these events from any selected resource.
  // Reveal the destination before scrolling so previews and imported templates
  // never land inside a hidden Food panel.
  useEffect(() => {
    const revealFood = (event: Event) => {
      if (event.type === FOOD_INVENTORY_IMPORT) {
        const request = (event as CustomEvent<{buildId?: string}>).detail;
        if (request?.buildId && request.buildId !== trip.id) return;
      }
      setResource("food");
      setResupplyOpen(false);
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        document.getElementById(event.type === FOOD_INVENTORY_IMPORT ? "food-inventory" : "meal-planning")?.scrollIntoView({behavior:"smooth",block:"start"});
      }));
    };
    window.addEventListener(FOOD_INVENTORY_IMPORT,revealFood);
    window.addEventListener(MEAL_TEMPLATE_IMPORT,revealFood);
    return () => {
      window.removeEventListener(FOOD_INVENTORY_IMPORT,revealFood);
      window.removeEventListener(MEAL_TEMPLATE_IMPORT,revealFood);
    };
  }, [trip.id]);

  useEffect(() => {
    let cancelled = false;
    if (!dirty) queueMicrotask(() => {
      if (!cancelled) setPlanState(readFoodPlan(JSON.parse(signature)));
    });
    return () => { cancelled = true; };
    // Only server-side logistics changes should resynchronize an unedited draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  useEffect(() => {
    const onReplace = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== trip.id) return;
      setDirty(false); setStatus("");
    };
    window.addEventListener("trailpicker:build-replaced", onReplace);
    return () => window.removeEventListener("trailpicker:build-replaced", onReplace);
  }, [trip.id]);

  const days = useMemo(() => [...trip.days].sort((a, b) => +new Date(a.date) - +new Date(b.date)), [trip.days]);
  const dayIds = useMemo(() => days.map(day => day.id), [days]);
  const route = useMemo(() => readWaypoints(trip.routeWaypoints), [trip.routeWaypoints]);
  const unified = useMemo(()=>materializeResupplyLedgers(plan.resupplyPlan,plan.water,plan.fuelPlan,dayIds,route),[plan.resupplyPlan,plan.water,plan.fuelPlan,dayIds,route]);
  const fuelReport = useMemo(() => unified.fuel ? projectFuelPlan(unified.fuel,dayIds):null,[unified.fuel,dayIds]);
  const forecast = useMemo(() => projectFoodPlan(plan, dayIds, route, pack.baseGrams, pack.consumableGrams), [plan, dayIds, route, pack.baseGrams, pack.consumableGrams]);
  const otherMass = useMemo(()=>projectOtherStartingMass(plan.otherConsumables),[plan.otherConsumables]);
  const otherProjection=useMemo(()=>projectOtherConsumables(plan.otherConsumables,dayIds,plan.resupplyPlan?.events??[]),[plan.otherConsumables,plan.resupplyPlan,dayIds]);
  const unknownMass = otherMass.hasUnknownMass || otherProjection.days.some(d=>d.unknownDuringDay) || forecast.missingFoodWeights || (fuelReport?.hasUnknownStartingFuel ?? false) || (unified.fuel?.supplies.some(s => s.countContainerInPack && s.tareGrams === null) ?? false) || pack.lines.some(line => line.weightClass === "consumable" && line.grams === null);
  const maxCarried = Math.max(1, ...forecast.days.map(day => Math.max(day.packStartKnownGrams,day.packEndKnownGrams,day.packPeakKnownGrams??0)));
  const water = plan.water ?? defaultWater;
  const updatePlan = (incoming: FoodPlan) => {
    // Participant removal must not strand water allocations on deleted roster IDs.
    let next = incoming;
    if (next.water?.events) {
      const people = new Set((next.mealParticipants ?? []).map(p => p.id));
      next = {...next, water: {...next.water, events: next.water.events.map(event => {
        if (!event.participantId || people.has(event.participantId)) return event;
        const { participantId: _removed, ...shared } = event;
        void _removed;
        return shared;
      })}};
    }
    if(next.fuelPlan){
      const people=new Set((next.mealParticipants??[]).map(p=>p.id));
      const mealIds=new Set((next.mealEvents??[]).map(m=>m.id));
      next={...next,fuelPlan:{...next.fuelPlan,
        ...(next.fuelPlan.mealBudgets?{mealBudgets:next.fuelPlan.mealBudgets.filter(b=>mealIds.has(b.mealEventId))}:{}),
        supplies:next.fuelPlan.supplies.map(s=>s.participantId&&!people.has(s.participantId)?{...s,participantId:undefined}:s),
        ...(next.fuelPlan.events?{events:next.fuelPlan.events.map(e=>{
          let updated=e.participantId&&!people.has(e.participantId)?{...e,participantId:undefined}:e;
          if(updated.mealEventId&&!mealIds.has(updated.mealEventId))updated={...updated,mealEventId:undefined};
          return updated;
        })}:{})}};
    }
    if(next.resupplyPlan){
      const valid=new Set((next.mealParticipants??[]).map(p=>p.id));
      next={...next,resupplyPlan:pruneResupplyParticipants(next.resupplyPlan,valid)};
    }
    if(next.otherConsumables){
      const valid=new Set((next.mealParticipants??[]).map(p=>p.id));
      next={...next,otherConsumables:pruneOtherParticipants(next.otherConsumables,valid)};
    }
    setPlanState(next); setDirty(true); setStatus("");
  };
  const updateWater = (next: NonNullable<FoodPlan['water']>) => updatePlan({...plan,water:next});
  async function save() {
    if (!dirty || saving) return;
    setSaving(true); setStatus("");
    try {
      const form = new FormData();
      form.set("buildId", trip.id); form.set("foodPlan", JSON.stringify(plan));
      await saveTripFoodPlan(form);
      setDirty(false); setStatus("Consumables plan saved.");
      router.refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not save your plan. Unsaved changes are still here.");
    } finally { setSaving(false); }
  }
  const openResource = (next: Resource) => {
    setResource(next);
    setResupplyOpen(false);
  };
  const onResourceKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const nextIndex = event.key === "ArrowRight" ? (index + 1) % resourceTabs.length
      : event.key === "ArrowLeft" ? (index - 1 + resourceTabs.length) % resourceTabs.length
      : event.key === "Home" ? 0
      : event.key === "End" ? resourceTabs.length - 1 : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    openResource(resourceTabs[nextIndex].id);
    resourceTabRefs.current[nextIndex]?.focus();
  };
  const sectionCard = "min-w-0 rounded-xl border border-gray-200 bg-white p-4 sm:p-5";

  return (
    <section aria-labelledby="food-consumables-heading" className="min-w-0 scroll-mt-20 border-b border-gray-200 pb-6 text-gray-800">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="food-consumables-heading" className="text-xl font-bold text-gray-950">Food & consumables</h2>
          <p className="mt-1 text-sm text-gray-500">Prepare supplies and meals; see how they change across the trip.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-gray-500">
          {dirty ? (
            <button type="button" onClick={save} disabled={saving}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-green-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:opacity-50">
              <Save className="h-3.5 w-3.5" aria-hidden="true" /> {saving ? "Saving…" : "Save changes"}
            </button>
          ) : <span className="inline-flex items-center gap-1.5"><Check aria-hidden="true" className="h-3.5 w-3.5 text-green-700" /> Saved</span>}
          <span className="inline-flex items-center gap-1.5"><LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" /> Private when sharing</span>
        </div>
      </header>
      {status && <p role="status" className="mb-4 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">{status}</p>}

      {/* Compact reference figures. The interactive editors start immediately below. */}
      <div className="mb-6 grid min-w-0 grid-cols-2 overflow-hidden rounded-xl border border-gray-200 bg-white sm:grid-cols-4">
        <div className="border-b border-r border-gray-100 p-3 sm:border-b-0 sm:p-4">
          <p className="text-xs text-gray-500">Starting carried weight</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-gray-950">{format(forecast.initialCarriedKnownGrams)}{unknownMass ? <span className="ml-1 text-xs font-normal text-gray-500">+ unknown</span> : null}</p>
        </div>
        <div className="border-b border-gray-100 p-3 sm:border-b-0 sm:border-r sm:p-4">
          <p className="text-xs text-gray-500">Food packed</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-gray-950">{format(forecast.startingFoodKnownGrams)}{forecast.missingFoodWeights ? " +?" : ""}</p>
        </div>
        <div className="border-r border-gray-100 p-3 sm:p-4">
          <p className="text-xs text-gray-500">Water at start</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-gray-950">{water.containers.reduce((n,c)=>n+c.startingLiters,0)} L</p>
        </div>
        <div className="p-3 sm:p-4">
          <p className="text-xs text-gray-500">Fuel at start</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-gray-950">{format(fuelReport?.initialKnownGrams ?? 0)}{fuelReport?.hasUnknownStartingFuel ? " +?" : ""}</p>
        </div>
      </div>

      <section aria-labelledby="consumables-plan-heading" className="min-w-0 space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 id="consumables-plan-heading" className="text-lg font-bold text-gray-950">Plan</h3>
            <p className="mt-1 text-sm text-gray-500">Choose what to carry, plan meals, and arrange replenishment.</p>
          </div>
          <button type="button" aria-expanded={resupplyOpen} aria-controls="consumables-resupply-editor"
            onClick={() => setResupplyOpen(open => !open)}
            className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 ${resupplyOpen ? "border-green-800 bg-green-50 text-green-900" : "border-gray-200 bg-white text-gray-800 hover:bg-gray-50"}`}>
            <PackagePlus className="h-4 w-4" aria-hidden="true" /> Resupply
            <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-xs tabular-nums text-gray-600">{plan.resupplyPlan?.events.length ?? 0}</span>
          </button>
        </header>

        <div id="consumables-resupply-editor" hidden={!resupplyOpen} className="min-w-0 space-y-4">
            <button type="button" onClick={() => setResupplyOpen(false)} className="inline-flex items-center gap-2 text-sm font-semibold text-green-900 hover:underline focus-visible:outline-2 focus-visible:outline-green-700">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to {resourceTabs.find(tab => tab.id === resource)?.label}
            </button>
            <div className="min-w-0 space-y-3">
              <div>
                <h4 className="text-base font-bold text-gray-950">Resupply</h4>
                <p className="mt-1 text-sm text-gray-500">Schedule food, water and fuel pickups against trip days and itinerary stops.</p>
              </div>
              <div className={sectionCard}>
                <ResupplyPlanningSection plan={plan.resupplyPlan} onChange={resupplyPlan=>updatePlan({...plan,resupplyPlan})}
                  days={days} stops={route} foods={plan.foods} foodPlan={plan} forecast={forecast} gear={pack.lines}
                  baseGrams={pack.baseGrams} builderConsumablesGrams={pack.consumableGrams}
                  unknownPackMass={pack.lines.some(line=>line.grams===null)} participants={plan.mealParticipants??[]}/>
              </div>
            </div>
        </div>
        <div hidden={resupplyOpen} className="min-w-0 space-y-4">
            <div role="tablist" aria-label="Supply type" className="flex min-w-0 flex-wrap gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1">
              {resourceTabs.map((tab, index) => <button key={tab.id} ref={node=>{resourceTabRefs.current[index]=node;}}
                id={`consumables-resource-tab-${tab.id}`} type="button" role="tab" aria-controls={resource === tab.id || tab.id === "food" ? `consumables-resource-panel-${tab.id}` : undefined}
                aria-selected={resource===tab.id} tabIndex={resource===tab.id?0:-1} onKeyDown={event=>onResourceKeyDown(event,index)}
                onClick={()=>openResource(tab.id)}
                className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 ${resource===tab.id ? "bg-white text-green-900 shadow-sm ring-1 ring-gray-200" : "text-gray-600 hover:bg-white/70 hover:text-gray-900"}`}>
                <tab.icon className="h-4 w-4" aria-hidden="true" /> {tab.label}
              </button>)}
            </div>

            {/* Intentionally always mounted: saved-food and meal-template toolbar requests
                are delivered as global events even when a different resource is selected. */}
            <div id="consumables-resource-panel-food" role="tabpanel" aria-labelledby="consumables-resource-tab-food" hidden={resource!=="food"} className="min-w-0 space-y-5">
              <FoodInventorySection buildId={trip.id} plan={plan} onChange={updatePlan} forecast={forecast} days={days} format={format} builderConsumables={pack.lines.filter(line=>line.weightClass === "consumable")} />
              <MealPlanningSection buildId={trip.id} plan={plan} onChange={updatePlan} days={days} route={route} gear={pack.lines} people={trip.people} />
            </div>

            {resource === "water" && (
              <div id="consumables-resource-panel-water" role="tabpanel" aria-labelledby="consumables-resource-tab-water" className="min-w-0 space-y-3">
                <div><h4 className="text-base font-bold text-gray-950">Water</h4><p className="mt-1 text-sm text-gray-500">Carry water, estimate needs, and plan your refills.</p></div>
                <div className={sectionCard}>
                  {unified.water&&unified.water.events.length>water.events.length&&<p className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">Resupply refills are already included in the water forecast. Edit those pickups in Resupply, not a second time here.</p>}
                  <WaterSystemSection foodPlan={plan} water={water} onChange={updateWater} days={days} points={route} gear={pack.lines} participants={plan.mealParticipants??[]} partyCount={trip.people} rateLph={readPrivateResources(trip.tripLogistics).settings.rateLph} routeRateEditor={<WaterRateSettings buildId={trip.id} logistics={trip.tripLogistics}/>} />
                </div>
              </div>
            )}

            {resource === "fuel" && (
              <div id="consumables-resource-panel-fuel" role="tabpanel" aria-labelledby="consumables-resource-tab-fuel" className="min-w-0 space-y-3">
                <div><h4 className="text-base font-bold text-gray-950">Fuel</h4><p className="mt-1 text-sm text-gray-500">Starting fuel, cooking requirements and daily use.</p></div>
                <div className={`${sectionCard} space-y-4`}>
                  {plan.fuelPlan ? <FuelPlanningSection fuel={plan.fuelPlan} projectedFuel={unified.fuel} foodPlan={plan} days={days} gear={pack.lines} waypoints={route} participants={plan.mealParticipants??[]} onChange={fuelPlan=>updatePlan({...plan,fuelPlan})}/> : <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <p className="text-xs text-gray-600">No fuel supplies configured. Create a fuel inventory to plan canisters and cooking usage.</p>
                    <button type="button" className="rounded-lg border border-green-300 bg-white px-3 py-2 text-xs font-semibold text-green-900 hover:bg-green-100" onClick={()=>updatePlan({...plan,fuelPlan:{mode:'supplies',version:1,supplies:[],days:[],countContentsInPack:true,reserveGrams:0}})}>Create fuel plan</button>
                  </div>}
                </div>
              </div>
            )}

            {resource === "other" && (
              <div id="consumables-resource-panel-other" role="tabpanel" aria-labelledby="consumables-resource-tab-other" className="min-w-0 space-y-3">
                <div><h4 className="text-base font-bold text-gray-950">Other consumables</h4><p className="mt-1 text-sm text-gray-500">Additional supplies and optional usage tracking.</p></div>
                <div className={sectionCard}>
                  <OtherConsumablesSection value={plan.otherConsumables} onChange={otherConsumables=>updatePlan({...plan,otherConsumables})}
                    gear={pack.lines} participants={plan.mealParticipants??[]} format={format} days={days.map(day=>({id:day.id,date:day.date.toISOString().slice(0,10)}))} stops={route} resupplies={plan.resupplyPlan}/>
                </div>
              </div>
            )}
        </div>
      </section>

      <div className="mt-8 space-y-5">
        <section className="min-w-0 space-y-3" aria-labelledby="consumable-forecast-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 id="consumable-forecast-heading" className="text-base font-bold text-gray-950">Consumption forecast</h3>
              <p className="mt-1 text-sm text-gray-500">Carried weight calculated from your manual supplies and daily usage.</p>
            </div>
            <span className="text-xs font-medium tabular-nums text-gray-500">Start: {format(forecast.initialCarriedKnownGrams)}{unknownMass ? " + unknown" : ""}</span>
          </div>
          <div>
            <UnifiedConsumptionTimeline plan={plan} days={days} route={route} />
            <details className="mt-4 min-w-0 rounded-xl border border-gray-200 bg-white p-4 sm:p-5" aria-label="Detailed water forecast">
              <summary className="cursor-pointer text-sm font-bold text-gray-950">Water analysis · daily balance, consumption and route assessment</summary>
              <div className="mt-4 space-y-4">
                <WaterForecastSection water={unified.water} dayIds={dayIds} points={route} participants={plan.mealParticipants??[]}/>
                <WaterPlanningSection buildId={trip.id} routePoints={route} logistics={trip.tripLogistics} detailedWater={unified.water} tripDayIds={dayIds} participantCount={plan.mealParticipants?.length||Math.max(1,trip.people||1)} readOnly />
              </div>
            </details>
            {forecast.days.length ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="list" aria-label="Daily carried weight forecast">
                {forecast.days.map(day => (
                  <div key={day.dayId} role="listitem" className="min-w-0 rounded-xl border border-gray-200 bg-white p-4">
                    <span className="block text-sm font-semibold text-gray-950">Day {day.day}</span>
                    <strong className="mt-3 block text-xl font-semibold tabular-nums tracking-tight text-gray-950">{format(day.packStartKnownGrams)}{unknownMass ? " +?" : ""}</strong>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-green-800" style={{ width: `${Math.max(0, Math.min(100, day.packStartKnownGrams / maxCarried * 100))}%` }} /></div>
                    <div className="mt-3 space-y-1.5 border-t border-gray-100 pt-3 text-xs text-gray-600">
                      <p>Food: {day.foodConsumedGrams ? `−${format(day.foodConsumedGrams)} consumed` : "unchanged"}</p>
                      {(day.unifiedFoodAddedGrams??0)>0&&<p>Unified food pickup: +{format(day.unifiedFoodAddedGrams??0)}</p>}
                      {day.foodResupplyUncertain&&<p className="font-semibold text-amber-800">Food receipt quantity uncertain</p>}
                      {day.foodPeakKnownGrams!==undefined&&<p>Peak food carried: {format(day.foodPeakKnownGrams)} (including packaging)</p>}
                      <p>Water remaining: {day.waterEndLiters.toFixed(2)} L</p>{day.waterPeakLiters !== undefined && <p>Peak water carried: {day.waterPeakLiters.toFixed(2)} L</p>}
                      <p>Other supplies remaining: {format(day.otherEndKnownGrams??otherMass.knownGrams)}{day.otherUnknown?" + unknown":""}</p>
                      <p>Fuel remaining: {format(day.fuelEndGrams)}{day.fuelUncertain ? " + unknown" : ""}</p>
                    </div>
                    {(day.shortfalls.length > 0 || day.fuelShortfallGrams > 0 || day.waterShortfallLiters > 0) && <p className="mt-2 text-xs font-semibold text-amber-800">Recorded supplies run short on this day</p>}
                  </div>
                ))}
              </div>
            ) : <p className="mt-4 text-sm text-gray-500">Add itinerary days in Overview to see how carried supplies change.</p>}
            {(forecast.orphanedMeals > 0 || unknownMass || forecast.fuelUncertain || forecast.days.some(day => day.shortfalls.length || day.foodResupplyUncertain || day.fuelShortfallGrams || day.waterShortfallLiters)) && (
              <p role="status" className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-xs leading-5 text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {forecast.orphanedMeals > 0 ? "Some entries refer to removed or unassigned days/stops. " : ""}
                  {unknownMass ? "Some item weights are unknown. " : ""}
                  {forecast.fuelUncertain ? "Fuel quantities or daily usage are uncertain. " : ""}
                  {forecast.days.some(day=>day.foodResupplyUncertain) ? "Food pickup amounts are uncertain and are not assumed received. " : ""}
                  {forecast.days.some(day => day.shortfalls.length || day.fuelShortfallGrams || day.waterShortfallLiters) ? "One or more recorded supplies fall short of the amounts scheduled." : ""}
                </span>
              </p>
            )}
            <UnifiedVisualAnalysis plan={plan} days={days} route={route} pack={pack} />
            <UnifiedForecastScenarios plan={plan} days={days} route={route} pack={pack} />
            <UnifiedCarriedWeight plan={plan} days={days} route={route} pack={pack} />
            <p className={`mt-3 flex items-start gap-2 border-t border-gray-100 pt-3 ${detail}`}>
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Known masses only. Food, water, fuel, and other supplies use their recorded inventory and events. Linked resupply arrivals use their configured position. Snack timing has no exact clock time; peak water carry is estimated separately.
            </p>
          </div>
        </section>
      </div>
    </section>
  );
}



