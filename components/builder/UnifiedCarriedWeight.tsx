"use client";

import {useMemo,useState} from 'react';
import {AlertTriangle,ChevronDown,ChevronUp,Layers3,Scale} from 'lucide-react';
import type {FoodPlan} from '@/lib/food-plan';
import type {PackAnalysis} from '@/lib/pack-analysis';
import type {ResupplyLedgerStop} from '@/lib/resupply-ledger';
import {MASS_COMPONENTS,projectUnifiedCarriedMass,type MassComponent} from '@/lib/unified-consumables-mass';
import {normalizeConsumablesTimeline} from '@/lib/unified-consumables';
import {explainUnifiedForecast} from '@/lib/unified-forecast-explain';
import {weightText} from '@/lib/user-preferences';
import {useDisplayPreferences} from '@/components/settings/DisplayPreferencesProvider';

type Day={id:string;date:Date|string};
const labels:Record<MassComponent,string>={
 'builder-base':'Builder base gear','builder-consumables':'Builder consumable gear',
 'food-contents':'Food contents','food-packaging':'Food packaging (retained)',
 'water-contents':'Water contents','fuel-contents':'Fuel contents','fuel-containers':'Fuel container tare',
 'other-contents':'Other supply contents','other-packaging':'Other containers / packaging','other-waste':'Retained waste',
};
const signed=(n:number,format:(n:number)=>string)=>`${n>0?'+':n<0?'−':''}${format(Math.abs(n))}`;

/** Source-audited read-only view; never edits consumables or creates a second stock ledger. */
export default function UnifiedCarriedWeight({plan,days,route,pack}:{plan:FoodPlan;days:readonly Day[];
 route:readonly ResupplyLedgerStop[];pack:PackAnalysis}) {
  const {weightUnit}=useDisplayPreferences();
  const format=(g:number)=>weightText(Math.max(0,g),weightUnit);
  const dayIds=useMemo(()=>days.map(d=>d.id),[days]);
  const report=useMemo(()=>projectUnifiedCarriedMass(plan,dayIds,route,pack),[plan,dayIds,route,pack]);
  const [selectedDay,setSelectedDay]=useState('');
  const [expanded,setExpanded]=useState(false);
  const [details,setDetails]=useState(false);
  const [sourceDetails,setSourceDetails]=useState<string|null>(null);
  const [allContributions,setAllContributions]=useState(false);
  const explanation=useMemo(()=>explainUnifiedForecast(plan,report,normalizeConsumablesTimeline(plan,dayIds,route)),[plan,report,dayIds,route]);
  const row=report.days.find(d=>d.dayId===selectedDay)??report.days[0];
  const why=explanation.days.find(d=>d.dayId===row?.dayId);
  const focus=why?.contributions.find(c=>c.id===sourceDetails);
  const unknown=report.days.filter(d=>d.start.incomplete||d.end.incomplete).length;
  const mismatches=report.issues.filter(i=>i.code.includes('mismatch')||i.code.includes('reconciliation')).length;
  return <section className="min-w-0 space-y-3 border-t border-gray-200 pt-4" aria-label="Unified carried-weight accounting">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h4 className="flex items-center gap-2 text-sm font-bold text-gray-950"><Scale className="h-4 w-4 text-green-800" aria-hidden="true"/> Carried-weight breakdown</h4>
        <p className="mt-1 text-xs leading-5 text-gray-500">One read-only breakdown of Builder gear, food, water, fuel, packaging and retained waste.</p>
      </div>
      <button type="button" aria-expanded={expanded} aria-controls="unified-mass-inspector" onClick={()=>setExpanded(v=>!v)}
        className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-800 hover:border-green-400 hover:bg-green-50">
        {expanded?'Hide breakdown':'Inspect weight'}{expanded?<ChevronUp className="h-4 w-4"/>:<ChevronDown className="h-4 w-4"/>}
      </button>
    </div>
    <div className="flex flex-wrap gap-2 text-xs">
      <span className="rounded-full bg-gray-100 px-3 py-1.5 text-gray-700">Starting known mass: {format(report.initial.knownGrams)}{report.initial.incomplete?' + unknown':''}</span>
      {unknown>0&&<span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-900">{unknown} incomplete day{unknown===1?'':'s'}</span>}
      {mismatches>0&&<span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-900">{mismatches} reconciliation notice{mismatches===1?'':'s'}</span>}
    </div>
    {expanded&&<div id="unified-mass-inspector" className="min-w-0 space-y-4 rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
      {row? <>
        <label className="block max-w-xs space-y-1 text-xs font-semibold text-gray-700">Trip day
          <select className="block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm" value={dayIds.includes(selectedDay)?selectedDay:row.dayId} onChange={e=>{setSelectedDay(e.target.value);setDetails(false);setSourceDetails(null);setAllContributions(false);}}>
            {days.map((d,i)=><option key={d.id} value={d.id}>Day {i+1}</option>)}
          </select>
        </label>
        <div className="grid gap-2 sm:grid-cols-3">
          {([{label:'Start of day',value:row.start.knownGrams,incomplete:row.start.incomplete},
             {label:'End of day',value:row.end.knownGrams,incomplete:row.end.incomplete},
             {label:'Conservative peak bound',value:row.peakUpperKnownGrams,incomplete:row.start.incomplete||row.end.incomplete}] as const).map(item=><div key={item.label} className="min-w-0 rounded-lg bg-gray-50 p-3">
            <p className="text-xs font-medium text-gray-600">{item.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-gray-950">{item.value===null?'Unavailable':format(item.value)}{item.incomplete?' +?':''}</p>
          </div>)}
        </div>
        <p className="text-xs text-gray-600">Net known change since previous day end: <strong className="tabular-nums text-gray-900">{signed(row.netKnownChangeGrams,format)}</strong>. Unknown contributions remain excluded rather than assumed to be zero.</p>
        {why&&<section aria-label="Explain this day's forecast" className="min-w-0 space-y-3 rounded-xl border border-green-200 bg-green-50/40 p-3 sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h5 className="text-sm font-bold text-gray-950">Why did the weight change?</h5>
              <p className="mt-1 text-xs leading-5 text-gray-600">Trace each recorded change to its source item and event. No independent inventory deductions.</p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${why.complete?'bg-green-100 text-green-900':'bg-amber-100 text-amber-950'}`}>{why.complete?'Measured inputs complete':'Known subtotal only'}</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-lg bg-white p-3"><p className="text-xs text-gray-500">Previous close / trip start</p><p className="mt-1 text-base font-bold tabular-nums">{format(why.knownOpeningGrams)}</p></div>
            <div className="rounded-lg bg-white p-3"><p className="text-xs text-gray-500">Recorded net change</p><p className="mt-1 text-base font-bold tabular-nums">{signed(why.netKnownDeltaGrams,format)}</p></div>
            <div className="rounded-lg bg-white p-3"><p className="text-xs text-gray-500">Day end</p><p className="mt-1 text-base font-bold tabular-nums">{format(why.knownClosingGrams)}</p></div>
          </div>
          {why.openingToStartKnownGrams!==0&&<p className="text-xs text-gray-700">Events before the day&apos;s opening snapshot: <strong>{signed(why.openingToStartKnownGrams,format)}</strong>. Those changes are included in the net change above.</p>}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h6 className="text-xs font-semibold uppercase tracking-wide text-gray-600">Source-linked changes</h6>
              {why.contributions.length>5&&<button type="button" className="text-xs font-semibold text-green-800 underline" onClick={()=>{setAllContributions(v=>!v);setSourceDetails(null);}}>{allContributions?'Show largest changes':'Show all events'}</button>}
            </div>
            {(allContributions?why.contributions:why.largestChanges).map(change=><button key={change.id} type="button" onClick={()=>setSourceDetails(sourceDetails===change.id?null:change.id)} aria-expanded={sourceDetails===change.id}
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs ${sourceDetails===change.id?'border-green-400 bg-white':'border-gray-200 bg-white/80 hover:border-green-300'}`}>
              <span className="min-w-0 flex-1"><span className="block font-semibold text-gray-900">{change.itemName??change.label}</span><span className="mt-0.5 block text-gray-500">{change.label} · {change.sourceSystem}{change.incomplete?' · incomplete':''}</span></span>
              <span className="shrink-0 font-bold tabular-nums text-gray-900">{signed(change.knownDeltaGrams,format)}{change.incomplete?' +?':''}</span>
            </button>)}
            {!why.contributions.length&&<p className="rounded-lg bg-white p-3 text-xs text-gray-600">No modeled mass-changing inventory events on this day.</p>}
            {focus&&<div className="space-y-2 rounded-lg border border-green-300 bg-white p-3 text-xs leading-5" aria-label="Selected forecast contribution">
              <div className="flex justify-between gap-3"><h6 className="font-bold text-gray-950">{focus.itemName??focus.label} · calculation</h6><button type="button" className="font-semibold text-green-900 underline" onClick={()=>setSourceDetails(null)}>Close</button></div>
              <p className="text-gray-700">{focus.calculation}</p>
              <dl className="grid gap-2 sm:grid-cols-2">
                <div><dt className="text-gray-500">Original event</dt><dd className="break-all font-medium">{focus.sourceSystem} · {focus.sourceId}</dd></div>
                <div><dt className="text-gray-500">Modeled mass change</dt><dd className="font-medium tabular-nums">{signed(focus.knownDeltaGrams,format)}{focus.incomplete?' (partial)':''}</dd></div>
                {focus.requested!==null&&<div><dt className="text-gray-500">Requested</dt><dd className="font-medium">{focus.requested} {focus.unit}</dd></div>}
                {focus.fulfilled!==null&&<div><dt className="text-gray-500">Fulfilled</dt><dd className="font-medium">{focus.fulfilled} {focus.unit}</dd></div>}
                {focus.balanceAfter!==undefined&&<div><dt className="text-gray-500">Remaining {focus.balanceScope==='category'?'across category':'for item'}</dt><dd className="font-medium">{focus.balanceAfter===null?'Unknown':`${focus.balanceAfter} ${focus.unit}`}</dd></div>}
                {focus.pickupId&&<div><dt className="text-gray-500">Resupply pickup</dt><dd className="break-all font-medium">{focus.pickupId}</dd></div>}
                {focus.waypointId&&<div><dt className="text-gray-500">Itinerary waypoint</dt><dd className="break-all font-medium">{focus.waypointId}</dd></div>}
                {focus.participantId&&<div><dt className="text-gray-500">Participant</dt><dd className="break-all font-medium">{focus.participantId}</dd></div>}
              </dl>
              {focus.warnings.map((warning,i)=><p key={i} className="text-amber-900">{warning}</p>)}
              <p className="text-gray-500">Read-only inspection. Edit the source inventory or itinerary event to change this forecast.</p>
            </div>}
            {Math.abs(why.unattributedKnownDeltaGrams)>0.05&&<p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">Unexplained known mass difference: <strong>{signed(why.unattributedKnownDeltaGrams,format)}</strong>. No invented transaction is used to fill the gap.</p>}
          </div>
          {why.diagnostics.length>0&&<div className="space-y-2">
            <h6 className="text-xs font-semibold uppercase tracking-wide text-gray-600">Shortages and missing evidence ({why.diagnostics.length})</h6>
            {why.diagnostics.filter(d=>d.severity==='blocking').map(d=><div key={d.id} className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-950"><strong>{d.title}</strong><p className="mt-1">{d.description}</p><p className="mt-1">Next: {d.nextStep}</p></div>)}
            <details className="rounded-lg border border-amber-200 bg-white p-3"><summary className="cursor-pointer text-xs font-semibold text-amber-900">Other notices ({why.diagnostics.filter(d=>d.severity!=='blocking').length})</summary>
              <div className="mt-2 space-y-2">{why.diagnostics.filter(d=>d.severity!=='blocking').map(d=><div key={d.id} className="border-t border-gray-100 pt-2 text-xs text-gray-700"><p className="font-semibold text-gray-900">{d.title}</p><p className="mt-1">{d.description}</p><p className="mt-1 text-gray-500">Next: {d.nextStep}</p></div>)}</div>
            </details>
          </div>}
          {why.partialOrder&&<p className="text-xs text-amber-900">Events from different inventories cannot all be placed on a verified clock timeline. These explanations describe recorded contributions, not their exact combined sequence.</p>}
        </section>}
        <div className="min-w-0 overflow-x-auto rounded-lg border border-gray-200">
          <table className="w-full min-w-[380px] text-left text-xs">
            <thead className="bg-gray-50 text-gray-600"><tr><th scope="col" className="px-3 py-2">Mass source</th><th scope="col" className="px-3 py-2 text-right">Day start</th><th scope="col" className="px-3 py-2 text-right">Day end</th></tr></thead>
            <tbody className="divide-y divide-gray-100">{MASS_COMPONENTS.map(k=><tr key={k}><th scope="row" className="px-3 py-2 font-medium text-gray-800">{labels[k]}</th>
              <td className="px-3 py-2 text-right tabular-nums text-gray-700">{format(row.start.components[k])}</td>
              <td className="px-3 py-2 text-right tabular-nums text-gray-700">{format(row.end.components[k])}</td></tr>)}</tbody>
            <tfoot className="border-t border-gray-200 bg-gray-50 font-bold text-gray-950"><tr><th scope="row" className="px-3 py-2">Known subtotal</th><td className="px-3 py-2 text-right tabular-nums">{format(row.start.knownGrams)}</td><td className="px-3 py-2 text-right tabular-nums">{format(row.end.knownGrams)}</td></tr></tfoot>
          </table>
        </div>
        {row.start.missingReasons.length+row.end.missingReasons.length>0&&<div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden="true"/> Incomplete mass information</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">{[...new Set([...row.start.missingReasons,...row.end.missingReasons])].map(x=><li key={x}>{x}</li>)}</ul>
        </div>}
        <details open={details} onToggle={e=>setDetails(e.currentTarget.open)} className="rounded-lg border border-gray-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-gray-900">Source-linked mass changes ({row.changes.length})</summary>
          <div className="mt-2 space-y-2">{row.changes.map(change=><div key={change.id} className="flex flex-wrap items-start justify-between gap-2 border-b border-gray-100 py-2 text-xs">
            <div className="min-w-0 flex-1"><p className="font-semibold text-gray-900">{change.label}</p><p className="mt-1 text-gray-600">{change.reason}</p><p className="mt-1 break-all text-gray-400">{change.source} · {change.sourceId}{change.pickupId?` · pickup ${change.pickupId}`:''}</p></div>
            <div className="text-right font-semibold tabular-nums text-gray-800">{signed(change.knownDeltaGrams,format)}{change.incomplete?' +?':''}</div>
          </div>)}
          {Math.abs(row.unattributedKnownDeltaGrams)>0.05&&<p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Unreconciled source difference: {signed(row.unattributedKnownDeltaGrams,format)}. This is flagged, not assigned to an imaginary event.</p>}
          {!row.changes.length&&<p className="text-xs text-gray-500">No recorded supply events on this day.</p>}</div>
        </details>
        <p className="flex items-start gap-2 text-xs leading-5 text-gray-600"><Layers3 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/> The peak is a day-level conservative estimate, not an exact clock-time load. Worn gear is excluded; linked Builder containers are deducted from overlapping tare only when their gear row is counted. Missing measurements make these subtotals incomplete.</p>
      </> : <p className="text-sm text-gray-500">Add itinerary days to inspect mass changes.</p>}
      {report.issues.length>0&&<details className="rounded-lg border border-amber-200 p-3"><summary className="cursor-pointer text-xs font-semibold text-amber-900">Mass accounting notices ({report.issues.length})</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-900">{report.issues.slice(0,50).map((issue,i)=><li key={i}>{issue.message}</li>)}</ul></details>}
    </div>}
  </section>;
}


