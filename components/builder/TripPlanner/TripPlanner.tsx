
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

  return (
    <TripFoodDraftProvider key={`${build.id}:${build.draftEpoch ?? ""}`} trip={build} pack={pack} gear={readOnly?undefined:pack.lines}>
    <div className="mx-auto mt-4 max-w-screen-2xl space-y-8 px-4 pb-20">
      {/* Section navigation */}
      <nav
        aria-label="Trip sections"
        className="border-b border-gray-200"
      >
        <div className="flex items-center gap-8 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[
            "overview",
            "route",
            "analysis",
            "weather",
            "consumables",
          ].map((section) => (
            <a
              key={section}
              href={`#${section}`}
              className="shrink-0 border-b-2 border-transparent px-1 py-3 text-sm font-medium capitalize text-gray-600 transition-colors hover:border-green-700 hover:text-green-900"
            >
              {section === "route" ? "Route & itinerary" : section === "analysis" ? "Route analysis" : section}
            </a>
          ))}
        </div>
      </nav>

      {/* Overview */}
      <div id="overview" className="scroll-mt-20">
        {editing ? (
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
        )}
      </div>

      {/* One connected route and day-planning workspace */}
      <TripPlanningWorkspace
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
      />

      {/* Weather */}
      <WeatherPanel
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
      />

      {/* Consumables */}
      <div id="consumables" className="scroll-mt-20">
        {readOnly ? <ConsumablesTimeline pack={pack} trip={build} /> : <FoodConsumablesPlanner pack={pack} trip={build} />}
      </div>

    </div>
    </TripFoodDraftProvider>
  );
}

