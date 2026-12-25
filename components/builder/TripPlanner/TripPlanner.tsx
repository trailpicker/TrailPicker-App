"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Pencil } from "lucide-react";
import PlannerDialog from "@/components/ui/PlannerDialog";
import { isBuildReplacement } from "@/lib/build-save-status";
import {TripFoodDraftProvider} from "@/components/builder/TripFoodDraft";
import ConsumablesTimeline from "@/components/builder/ConsumablesTimeline";
import FoodConsumablesPlanner from "@/components/builder/FoodConsumablesPlanner";
import { analyzePack, type PackInputItem } from "@/lib/pack-analysis";
import WeatherPanel from "./WeatherPanel";
import { weatherPoints } from "@/lib/weather/locations";
import TripSummaryCard from "./TripSummaryCard";
import TripEditForm from "./TripEditForm";
import TripPlanningWorkspace from "./TripPlanningWorkspace";
import { type PlannerBuild } from "@/lib/trip-planner";
import { useWorkspace } from "../workspace/WorkspaceContext";
import type { CompatibilityIssue } from "@/lib/compatibility";

export default function TripPlanner({
  build,
  issues,
  items,
  readOnly = false,
  compatibilityDetails,
}: {
  build: PlannerBuild;
  issues: CompatibilityIssue[];
  items: PackInputItem[];
  readOnly?: boolean;
  compatibilityDetails?: ReactNode;
}) {
  const workspace = useWorkspace();
  const editTitleId = useId();
  const [analysisTab, setAnalysisTab] = useState<"compatibility" | "weight">("compatibility");
  useEffect(() => {
    if (workspace?.active !== "analysis") return;
    const sync = () => {
      const hash = window.location.hash;
      if (hash === "#compatibility-details") setAnalysisTab("compatibility");
      if (hash === "#carried-weight" || hash === "#consumable-analysis-heading") setAnalysisTab("weight");
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("trailpicker:analysis-anchor", sync);
    return () => { window.removeEventListener("hashchange", sync); window.removeEventListener("trailpicker:analysis-anchor", sync); };
  }, [workspace?.active]);
  const [editing, setEditing] = useState(!readOnly && !build.startDate);
  const lastEpoch=useRef(build.draftEpoch);
  useEffect(()=>{if(lastEpoch.current!==build.draftEpoch){lastEpoch.current=build.draftEpoch;setEditing(false);}},[build.draftEpoch]);
  // A full replace/restore invalidates editor defaults, including the
  // destination picker. Close that editor before the refreshed server props arrive.
  useEffect(() => {
    const onReplaced = (event: Event) => {
      if (!isBuildReplacement(event,build.id,build.draftEpoch)) return;
      setEditing(false);
    };
    window.addEventListener("trailpicker:build-replaced", onReplaced);
    return () => window.removeEventListener("trailpicker:build-replaced", onReplaced);
  }, [build.id,build.draftEpoch]);

  const points = weatherPoints(build);
  const pack = useMemo(() => analyzePack(items), [items]);
  const temperatures = [
    build.minTemperature,
    ...build.days.map((d) => d.minTemperature),
  ].filter((x): x is number => x != null);

  const displayBuild = {
    ...build,
    minTemperature: temperatures.length
      ? Math.min(...temperatures)
      : null,
  };

  const overview = <>{editing ? (
          <TripEditForm
            build={build}
            onSaved={() => setEditing(false)}
            onCancel={
              build.startDate
                ? () => setEditing(false)
                : undefined
            }
          />
        ) : (
          <TripSummaryCard
            build={displayBuild}
            issues={issues}
            onEdit={
              readOnly ? undefined : () => setEditing(true)
            }
          />
        )}</>;
  const route = <TripPlanningWorkspace
        tripStart={build.startDate ? new Date(build.startDate).toISOString().slice(0, 10) : undefined}
        tripEnd={build.endDate ? new Date(build.endDate).toISOString().slice(0, 10) : undefined}
        buildId={build.id}
        waypoints={build.routeWaypoints}
        lat={build.locationLat}
        lng={build.locationLng}
        days={build.days}
        weatherPoints={points}
        readOnly={readOnly}
        buildName={build.name || build.location || "Trip"}
        people={build.people}
        tripLogistics={build.tripLogistics}
        packLines={pack.lines}
        editTokens={build.editTokens} draftEpoch={build.draftEpoch}
      />;
  const forecast = <WeatherPanel
        points={points}
        tripStart={
          build.startDate
            ? new Date(build.startDate).toISOString().slice(0, 10)
            : undefined
        }
        tripEnd={
          build.endDate
            ? new Date(build.endDate).toISOString().slice(0, 10)
            : undefined
        }
      />;
  const supplies = readOnly ? <ConsumablesTimeline pack={pack} trip={build} /> : <FoodConsumablesPlanner pack={pack} trip={build} />;

  return (
    <TripFoodDraftProvider key={`${build.id}:${build.draftEpoch ?? ""}`} trip={build} pack={pack} gear={readOnly?undefined:pack.lines}>
      {workspace && !readOnly ? <>
        <div className="tp-route-workspace" hidden={workspace.active!=="route"}>{route}</div>
        <div id="consumables" className="tp-full-workspace" hidden={workspace.active!=="supplies"}>{supplies}</div>
        <div className="tp-full-workspace" hidden={workspace.active!=="analysis"}>
          <nav aria-label="Analysis sections" className="flex gap-6 border-b border-gray-300">
            {([['compatibility','Compatibility'],['weight','Carried weight']] as const).map(([id,label]) => <button key={id} type="button" aria-pressed={analysisTab===id} onClick={()=>setAnalysisTab(id)} className={`border-b-2 px-1 py-3 text-sm font-semibold ${analysisTab===id?'border-green-800 text-green-900':'border-transparent text-gray-600 hover:text-green-900'}`}>{label}</button>)}
          </nav>
          <div hidden={analysisTab!=="compatibility"}>{compatibilityDetails}</div>
          <div hidden={analysisTab!=="weight"} className="pt-3" ref={workspace.setAnalysisHost}/>
        </div>
        {workspace.infoHost && createPortal(<button type="button" onClick={()=>setEditing(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-50"><Pencil className="h-3.5 w-3.5" aria-hidden="true"/>Edit trip</button>,workspace.infoHost)}
        {editing && <PlannerDialog size="wide" labelledBy={editTitleId} onDismiss={()=>{}} dismissOnBackdrop={false}>
          <span id={editTitleId} className="sr-only">Edit trip details</span>
          <TripEditForm build={build} onSaved={()=>setEditing(false)} onCancel={()=>setEditing(false)}/>
        </PlannerDialog>}
      </> : <div className="mx-auto mt-4 max-w-screen-2xl space-y-8 px-4 pb-20">
        <nav aria-label="Trip sections" className="border-b border-gray-200">
          <div className="flex items-center gap-8 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {["overview","route","analysis","weather","consumables"].map(section=><a key={section} href={`#${section}`} className="shrink-0 border-b-2 border-transparent px-1 py-3 text-sm font-medium capitalize text-gray-600 transition-colors hover:border-green-700 hover:text-green-900">{section === "route" ? "Route & itinerary" : section === "analysis" ? "Route analysis" : section}</a>)}
          </div>
        </nav>
        <div id="overview" className="scroll-mt-20">{overview}</div>
        {route}
        {forecast}
        <div id="consumables" className="scroll-mt-20">{supplies}</div>
      </div>}
    </TripFoodDraftProvider>
  );
}

