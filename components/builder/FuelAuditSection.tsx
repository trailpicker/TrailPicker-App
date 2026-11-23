"use client";
import {useMemo} from "react";
import {AlertTriangle, CheckCircle2, Info} from "lucide-react";
import {auditFuelPlan,type FuelAuditContext} from "@/lib/fuel-audit";
import type {FuelPlan} from "@/lib/fuel-system";
export default function FuelAuditSection({fuel,context}:{fuel:FuelPlan;context:FuelAuditContext}){
  const audit=useMemo(()=>auditFuelPlan(fuel,context),[fuel,context]);
  return <section aria-label="Fuel plan audit" className="space-y-2 rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-sm font-bold text-gray-900">Fuel plan consistency check</h4>
      <span className="text-xs font-medium text-gray-600">{audit.errors} issues · {audit.warnings} warnings · {audit.infos} unknowns / notes</span>
    </div>
    {audit.issues.length===0?<p className="flex items-center gap-2 text-xs text-green-800"><CheckCircle2 className="h-4 w-4"/>No inconsistencies detected in recorded data. Fuel quantity and safety are not guaranteed.</p>:
      <details open={audit.errors>0} className="text-xs text-gray-700">
        <summary className="cursor-pointer font-medium text-gray-800">Review {audit.issues.length} finding{audit.issues.length===1?'':'s'}</summary>
        <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto" role="list">
          {audit.issues.map((issue,index)=><li key={`${issue.code}-${issue.eventId??issue.supplyId??issue.dayId??index}-${index}`} className={`flex gap-2 ${issue.severity==='error'?'text-red-800':issue.severity==='warning'?'text-amber-800':'text-gray-600'}`}>
            {issue.severity==='info'?<Info className="mt-0.5 h-3.5 w-3.5 shrink-0"/>:<AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0"/>}<span>{issue.message}{issue.dayId&&context.dayIds.includes(issue.dayId)?` · Day ${context.dayIds.indexOf(issue.dayId)+1}`:''}</span>
          </li>)}
        </ul>
      </details>}
    <p className="text-xs leading-5 text-gray-500">Checks only the data entered here. Missing demand, uncertain resupply, stove connection details and trip conditions still require independent verification.</p>
  </section>;
}
