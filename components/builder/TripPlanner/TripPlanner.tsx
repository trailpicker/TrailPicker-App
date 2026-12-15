
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
}: {
  build: PlannerBuild;
  issues: CompatibilityIssue[];
  items: PackInputItem[];
  readOnly?: boolean;
}) {
  const workspace = useWorkspace();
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
          <div className="tp-section-heading"><div><h2 className="text-xl font-bold text-gray-950">Trip analysis</h2><p className="text-sm text-gray-500">Carried weight and resource changes throughout the trip.</p></div><button className="tp-control" type="button" onClick={()=>workspace.navigate({workspace:"route",panel:"terrain"})}>Terrain & hiking time</button></div>
          <div ref={workspace.setAnalysisHost}/>
        </div>
        <div id="overview" className="tp-full-workspace" hidden={workspace.active!=="info"}>
          <div className="mx-auto max-w-5xl space-y-5">{overview}<div id="trip-information" ref={workspace.setInfoHost}/></div>
        </div>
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
