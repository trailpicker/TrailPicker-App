"use client";

import { useState } from "react";
import type { FoodPlan } from "@/lib/food-plan";
import type { CompatItem } from "@/lib/compatibility";
import type { PlannerBuild } from "@/lib/trip-planner";
import { evaluatePackIntelligence, type IntelligenceItem } from "@/lib/pack-intelligence";
import { useWorkspace } from "./workspace/WorkspaceContext";
import { FindingList, FindingSummary, FindingDiagnostics } from "./AnalysisFindingCard";
import { useIgnoredFindings } from "./useIgnoredFindings";

type Props = {
  buildId?: string;
  trip: PlannerBuild;
  items: CompatItem[];
  readOnly?: boolean;
  foodPlan?: FoodPlan;
};

export default function CompatibilityDetails({ buildId, trip, items, readOnly = false, foodPlan }: Props) {
  const compact = Boolean(useWorkspace());
  const findings = evaluatePackIntelligence(trip, items as IntelligenceItem[], trip.days, null, undefined, readOnly?undefined:foodPlan).findings;
  const { ignoredIds, toggleIgnore, storageError } = useIgnoredFindings(buildId ?? "", findings, !!buildId && !readOnly);
  const [showIgnored, setShowIgnored] = useState(false);
  const active = findings.filter(f => !ignoredIds.has(f.id));
  const shown = showIgnored ? findings : active;

  if (compact) return <section id="compatibility-details" className="mt-4 min-w-0 scroll-mt-24" aria-labelledby="compatibility-title"><FindingDiagnostics findings={findings} ignoredIds={ignoredIds} buildId={!readOnly?buildId:undefined} onToggleIgnore={!readOnly && buildId ? toggleIgnore : undefined} storageError={Boolean(storageError)}/></section>;

  return (
    <section id="compatibility-details" className={compact ? "mt-4 scroll-mt-24" : "mt-10 scroll-mt-24"} aria-labelledby="compatibility-title">
      {compact && <FindingSummary findings={active}/> }
      <div className={`flex flex-wrap items-center justify-between gap-3 ${compact ? "mt-3" : "border-t border-gray-200 pt-8"}`}>
        <div>
          <h2 id="compatibility-title" className={compact ? "sr-only" : "text-xs font-semibold uppercase tracking-wide text-gray-400"}>
            Compatibility
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            {compact && <span className="mr-2 font-semibold text-gray-900">{showIgnored ? "All findings" : "Active findings"}</span>}{active.length} active · {ignoredIds.size} acknowledged
          </p>
        </div>
        {!readOnly && ignoredIds.size > 0 && <button type="button" onClick={() => setShowIgnored(v => !v)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50">
          {showIgnored ? "Hide ignored" : `Show ignored (${ignoredIds.size})`}
        </button>}
      </div>
      {storageError && <p role="alert" className="mt-3 text-sm text-amber-800">Could not save ignored findings in this browser.</p>}
      <div className="mt-4">
        <FindingList
          buildId={!readOnly?buildId:undefined}
          compact={compact}
          findings={shown}
          ignoredIds={ignoredIds}
          onToggleIgnore={!readOnly && buildId ? toggleIgnore : undefined}
          empty={findings.length ? "All current findings are acknowledged. They may still need attention." : "No analysis findings flagged this build."}
        />
      </div>
    </section>
  );
}



