"use client";

import { useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import type { WaterPlan } from "@/lib/water-system";
import { projectWaterPlan } from "@/lib/water-system";
import type { Waypoint } from "@/lib/trip-planner";
import type { MealParticipant } from "@/lib/food-plan";

const fmt = (n: number) => `${Number(n.toFixed(3))} L`;

/** Read-only results moved out of Plan. Never invents demand for unknown hiking time. */
export default function WaterForecastSection({ water, dayIds, points, participants }: {
  water: WaterPlan | undefined; dayIds: readonly string[]; points: readonly Waypoint[]; participants: readonly MealParticipant[];
}) {
  const report = useMemo(() => projectWaterPlan(water,dayIds,points),[water,dayIds,points]);
  if (!water?.containers.length) return <p className="text-xs text-gray-500">Add a water container in Plan to see a detailed daily water balance.</p>;
  return <div className="space-y-4">
    <div>
      <h4 className="text-sm font-bold text-gray-950">Daily water balance</h4>
      <p className="mt-1 text-xs text-gray-500">Recorded events only. Estimates of drinking and cooking needs are not automatically deducted.</p>
      <div className="mt-3 overflow-x-auto rounded-lg border border-gray-200">
        <table className="w-full text-left text-xs"><thead className="bg-gray-50 text-gray-600"><tr>
          {['Day','Start','Refilled','Used','Clean end','Untreated end','Warnings'].map(heading=><th key={heading} className="px-3 py-2">{heading}</th>)}
        </tr></thead><tbody className="divide-y divide-gray-100">
          {report.days.map((day,i)=><tr key={day.dayId}>
            <th className="whitespace-nowrap px-3 py-2">Day {i+1}</th>
            <td className="px-3 py-2">{fmt(day.startLiters)}</td><td className="px-3 py-2">{fmt(day.refilledLiters)}</td>
            <td className="px-3 py-2">{fmt(day.usedLiters)}</td><td className="px-3 py-2">{fmt(day.cleanEndLiters)}</td>
            <td className="px-3 py-2">{fmt(day.untreatedEndLiters)}</td>
            <td className="px-3 py-2">{day.warnings.length?<span className="font-semibold text-amber-800">{day.warnings.length} warning(s)</span>:"None"}</td>
          </tr>)}
        </tbody></table>
      </div>
    </div>
    {report.consumedByParticipant!==undefined&&<div>
      <h4 className="text-sm font-bold text-gray-950">Consumption by participant</h4>
      <p className="mt-1 text-xs text-gray-500">Only fulfilled, explicitly assigned use events appear here.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {report.consumedByParticipant.map(p=><span key={p.participantId} className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-800">{participants.find(x=>x.id===p.participantId)?.name??"Removed participant"}: <strong>{fmt(p.liters)}</strong></span>)}
        <span className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-800">Shared / unassigned: <strong>{fmt(report.unattributedConsumptionLiters??0)}</strong></span>
      </div>
    </div>}
    {report.days.flatMap((day,i)=>day.warnings.map((warning,j)=><p key={`${day.dayId}:${j}`} className="flex items-start gap-2 text-xs text-amber-800"><AlertTriangle className="h-3.5 w-3.5 shrink-0"/>Day {i+1}: {warning}</p>))}
    {report.warnings.map((warning,i)=><p key={i} className="text-xs text-amber-800">{warning}</p>)}
  </div>;
}
