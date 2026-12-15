"use client";
import { useEffect, useMemo, useState } from "react";
import type { Waypoint } from "@/lib/trip-planner";
import type { BreakSettings } from "@/lib/route-analysis-insights";
import { evaluatePackIntelligence, type IntelligenceItem } from "@/lib/pack-intelligence";
import type { PlannerBuild } from "@/lib/trip-planner";
import { useIgnoredFindings } from "./useIgnoredFindings";
import BuildSaveStatus from "@/components/builder/BuildSaveStatus";
import Link from "next/link";
import {useWorkspace} from "./workspace/WorkspaceContext";
import type { ConsumablesReport } from "@/lib/consumables-report";
import type { FoodPlan } from "@/lib/food-plan";
import type { CompatItem } from "@/lib/compatibility";

type Props = {
  buildId?: string;
  trip: PlannerBuild;
  items: CompatItem[];
  totalWeight: number;
  foodPlan?: FoodPlan;
};

const styles = {
  ok: { bar: "bg-emerald-50 border-emerald-200 text-emerald-900", dot: "bg-emerald-500", label: "No issues detected" },
  warning: { bar: "bg-amber-50 border-amber-200 text-amber-900", dot: "bg-amber-500", label: "Action recommended" },
  error: { bar: "bg-red-50 border-red-200 text-red-900", dot: "bg-red-500", label: "Fix compatibility issue" },
  incomplete: { bar: "bg-slate-50 border-slate-200 text-slate-900", dot: "bg-slate-500", label: "Missing information" },
  notes: { bar: "bg-sky-50 border-sky-200 text-sky-900", dot: "bg-sky-500", label: "Planning advice" },
};

export default function CompatibilityBar({ buildId, trip, items, totalWeight, foodPlan }: Props) {
  const workspace=useWorkspace();
  const [live, setLive] = useState<{points:Waypoint[];paceKmh:number;breakSettings:BreakSettings}|null>(null);
  useEffect(() => {
    const handle = (event:Event) => {
      const details=(event as CustomEvent).detail as {buildId?:string;points?:Waypoint[];paceKmh?:number;breakSettings?:BreakSettings}|undefined;
      if (details && details.buildId === buildId && Array.isArray(details.points) && typeof details.paceKmh === 'number' && details.breakSettings) {
        setLive({points:details.points,paceKmh:details.paceKmh,breakSettings:details.breakSettings});
      }
    };
    window.addEventListener('trailpicker:route-timing',handle);
    return () => window.removeEventListener('trailpicker:route-timing',handle);
  },[buildId]);
  const [liveFood, setLiveFood] = useState<{buildId:string;plan:FoodPlan;report?:ConsumablesReport<Waypoint>}|null>(null);
  useEffect(() => {
    const handle = (event:Event) => {
      const detail=(event as CustomEvent<{buildId:string;plan:FoodPlan|null;report?:ConsumablesReport<Waypoint>}>).detail;
      if(detail && detail.buildId===buildId) setLiveFood(detail.plan?{buildId:detail.buildId,plan:detail.plan,report:detail.report}:null);
    };
    window.addEventListener('trailpicker:food-draft',handle);
    return () => window.removeEventListener('trailpicker:food-draft',handle);
  },[buildId]);
  const findings = useMemo(()=>evaluatePackIntelligence(
    live ? {...trip,routeWaypoints:live.points} : trip,
    items as IntelligenceItem[], trip.days, null,
    live ? {paceKmh:live.paceKmh,breaks:live.breakSettings} : undefined,
    liveFood?.buildId===buildId ? liveFood?.plan??foodPlan : foodPlan,
    {savedRouteWaypoints:trip.routeWaypoints,report:liveFood?.buildId===buildId?liveFood?.report:undefined},
  ).findings,[trip,items,live,liveFood,buildId,foodPlan]);
  const { ignoredIds } = useIgnoredFindings(buildId ?? "", findings, !!buildId);
  const active = findings.filter(f => !ignoredIds.has(f.id));
  const summary = {
    errors: active.filter(f => f.level === "critical").length,
    warnings: active.filter(f => f.level === "review").length,
    unknowns: active.filter(f => f.level === "unknown").length,
    total: active.length,
  };
  const status = summary.errors ? "error" : summary.warnings ? "warning" : summary.unknowns ? "incomplete" : summary.total ? "notes" : "ok";
  const style = styles[findings.length && active.length === 0 ? "notes" : status];
  // Details render only in the gear tab. The bar also renders on trip/analysis tabs.
  const detailsHref = buildId ? `/build/${encodeURIComponent(buildId)}?tab=gear#compatibility-details` : "#compatibility-details";

  return (
    <div className={`flex items-center justify-between gap-3 border px-5 py-3 text-sm max-md:flex-wrap ${style.bar}`}>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${style.dot}`} />
        <span className="font-semibold">{findings.length && !active.length ? "All findings acknowledged" : style.label}</span>
        <span className="text-xs opacity-80">
          {summary.errors > 0 ? `${summary.errors} issue${summary.errors === 1 ? "" : "s"} · ` : ""}
          {summary.warnings > 0 ? `${summary.warnings} warning${summary.warnings === 1 ? "" : "s"} · ` : ""}
          {summary.unknowns > 0 ? `${summary.unknowns} missing information · ` : ""}
          {summary.total === 0 ? "No active findings (not a safety guarantee)" : `${summary.total} active finding${summary.total === 1 ? "" : "s"}`}
        </span>
        {ignoredIds.size > 0 && <span className="text-xs opacity-80">{ignoredIds.size} ignored</span>}
        {findings.length > 0 && <Link href={workspace?"#compatibility-details":detailsHref} onClick={workspace?event=>{event.preventDefault();workspace.navigate({workspace:"gear",anchor:"compatibility-details"});}:undefined} className="font-semibold underline underline-offset-2">See what to fix</Link>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-md bg-white/60 px-3 py-1 text-xs font-semibold">
          Known weight: {(totalWeight / 1000).toFixed(1)} kg
        </span>
        {buildId && <BuildSaveStatus buildId={buildId} />}
      </div>
    </div>
  );
}

