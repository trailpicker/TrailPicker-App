'use client';

import {useMemo,useState} from 'react';
import {AlertTriangle,ArrowRight,ChevronDown,ChevronUp,GitCompare,Info,PackageSearch} from 'lucide-react';
import type {FoodPlan} from '@/lib/food-plan';
import type {PackAnalysis} from '@/lib/pack-analysis';
import type {Waypoint} from '@/lib/trip-planner';
import {compareUnifiedConsumablesScenario,type DemandCategory,type UnifiedScenario} from '@/lib/unified-forecast-scenarios';
import {weightText} from '@/lib/user-preferences';
import {useDisplayPreferences} from '@/components/settings/DisplayPreferencesProvider';

type Day={id:string;date:Date|string};
type Mode='demand'|'missed'|'delay'|'partial'|'upfront-food'|'saved'|'fuel-saved';
const detail='rounded-xl border border-gray-200 bg-white p-3 sm:p-4';
const modeLabels:Record<Mode,string>={demand:'Usage changes',missed:'Missed pickup',delay:'Delayed pickup',partial:'Partial pickup',
  'upfront-food':'Carry food from start',saved:'Saved pickup scenario','fuel-saved':'Saved fuel scenario'};
export default function UnifiedForecastScenarios({plan,days,route,pack}:{plan:FoodPlan;days:readonly Day[];route:readonly Waypoint[];pack:PackAnalysis}){
  const {weightUnit}=useDisplayPreferences();
  const format=(n:number)=>weightText(Math.max(0,n),weightUnit);
  const signed=(n:number)=>`${n>0?'+':n<0?'−':''}${format(Math.abs(n))}`;
  const [open,setOpen]=useState(false);
  const [mode,setMode]=useState<Mode>('demand');
  const [category,setCategory]=useState<DemandCategory>('all');
  const [percent,setPercent]=useState(125);
  const [receiptPercent,setReceiptPercent]=useState(50);
  const [delayDays,setDelayDays]=useState(1);
  const [requestedPickup,setRequestedPickup]=useState('');
  const [requestedSaved,setRequestedSaved]=useState('');
  const [requestedFuelSaved,setRequestedFuelSaved]=useState('');
  const [showAllDays,setShowAllDays]=useState(false);
  const dayIds=useMemo(()=>days.map(d=>d.id),[days]);
  const pickups=plan.resupplyPlan?.events??[];
  const selectedPickup=pickups.find(e=>e.id===requestedPickup)??pickups[0];
  const saved=plan.resupplyPlan?.scenarios??[];
  const savedScenario=saved.find(s=>s.id===requestedSaved)??saved[0];
  const fuelSaved=plan.fuelPlan?.scenarios??[];
  const fuelSavedScenario=fuelSaved.find(s=>s.id===requestedFuelSaved)??fuelSaved[0];
  const scenario=useMemo<UnifiedScenario>(()=>mode==='demand'?{kind:'demand',category,percent}:
    mode==='fuel-saved'&&fuelSavedScenario?{kind:'fuel-preset',fuel:fuelSavedScenario}:
    {kind:'pickup',pickup:mode==='saved'&&savedScenario?savedScenario:
      mode==='upfront-food'?{id:'preview-upfront',name:'Carry linked food from the start',kind:'upfront-food'}:
      mode==='missed'?{id:'preview-missed',name:'Miss this pickup',kind:'missed',eventId:selectedPickup?.id}:
      mode==='delay'?{id:'preview-delay',name:'Delay this pickup',kind:'delay',eventId:selectedPickup?.id,delayDays}:
      {id:'preview-partial',name:'Receive part of this pickup',kind:'partial',eventId:selectedPickup?.id,receiptPercent}},
    [mode,category,percent,fuelSavedScenario,savedScenario,selectedPickup?.id,delayDays,receiptPercent]);
  const result=useMemo(()=>open?compareUnifiedConsumablesScenario(plan,scenario,dayIds,route,pack):null,
    [open,plan,scenario,dayIds,route,pack]);
  const selectedPickupValid=!!selectedPickup;
  const options:Mode[]=['demand','missed','delay','partial','upfront-food',...(saved.length?['saved' as const]:[]),...(fuelSaved.length?['fuel-saved' as const]:[])];
  const visible=result?.days.slice(0,showAllDays?undefined:8)??[];
  return <section className="min-w-0 space-y-3 border-t border-gray-200 pt-4" aria-label="Consumption forecast scenarios">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h4 className="flex items-center gap-2 text-sm font-bold text-gray-950"><GitCompare className="h-4 w-4 text-green-800" aria-hidden="true"/> Forecast intelligence & scenarios</h4>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-gray-500">Compare your recorded trip with alternative usage and pickup schedules. No changes are saved or applied.</p>
      </div>
      <button type="button" aria-expanded={open} aria-controls="unified-scenario-panel" onClick={()=>setOpen(v=>!v)}
        className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:border-green-400 hover:bg-green-50">
        {open?'Hide scenarios':'Explore scenarios'} {open?<ChevronUp className="h-4 w-4"/>:<ChevronDown className="h-4 w-4"/>}
      </button>
    </div>
    {open&&<div id="unified-scenario-panel" className="min-w-0 space-y-4 rounded-xl border border-gray-200 bg-gray-50 p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block min-w-0 space-y-1 text-xs font-semibold text-gray-700">Scenario
          <select value={mode} onChange={e=>{setMode(e.target.value as Mode);setShowAllDays(false);}} className="block w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm">
            {options.map(o=><option key={o} value={o}>{modeLabels[o]}</option>)}
          </select>
        </label>
        {mode==='demand'?<label className="block min-w-0 space-y-1 text-xs font-semibold text-gray-700">Recorded consumption category
          <select value={category} onChange={e=>setCategory(e.target.value as DemandCategory)} className="block w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm">
            <option value="all">Food, water, fuel, and other</option><option value="food">Scheduled meals</option><option value="water">Water use</option><option value="fuel">Recorded fuel use</option><option value="other">Other supply use</option>
          </select>
        </label>:mode==='saved'?<label className="block min-w-0 space-y-1 text-xs font-semibold text-gray-700">Existing saved resupply scenario
          <select value={savedScenario?.id??''} onChange={e=>setRequestedSaved(e.target.value)} className="block w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm">
            {saved.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}
          </select>
        </label>:mode==='fuel-saved'?<label className="block min-w-0 space-y-1 text-xs font-semibold text-gray-700">Existing saved Fuel scenario
          <select value={fuelSavedScenario?.id??''} onChange={e=>setRequestedFuelSaved(e.target.value)} className="block w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm">
            {fuelSaved.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>:mode==='upfront-food'?<div className="flex items-center rounded-lg bg-white px-3 text-xs text-gray-600">Moves linked food receipts only, not water or fuel.</div>:
        <label className="block min-w-0 space-y-1 text-xs font-semibold text-gray-700">Pickup
          <select value={selectedPickup?.id??''} onChange={e=>setRequestedPickup(e.target.value)} className="block w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm">
            {pickups.map(p=><option key={p.id} value={p.id}>{p.name} · {days.findIndex(d=>d.id===p.dayId)+1 > 0?`Day ${days.findIndex(d=>d.id===p.dayId)+1}`:'Removed day'}</option>)}
          </select>
          {!selectedPickupValid&&<span className="text-amber-800">Add a unified pickup before comparing this scenario.</span>}
        </label>}
      </div>
      {mode==='demand'&&<label className="block space-y-1 text-xs font-semibold text-gray-700">Recorded usage: {percent}% of the saved plan
        <input type="range" min="50" max="200" step="25" value={percent} onChange={e=>setPercent(Number(e.target.value))} className="w-full accent-green-700"/>
        <span className="block font-normal text-gray-500">100% = unchanged. This scales scheduled debits, not advisory meal demand or missing records.</span>
      </label>}
      {mode==='delay'&&<label className="block space-y-1 text-xs font-semibold text-gray-700">Delay in itinerary days
        <select value={delayDays} onChange={e=>setDelayDays(Number(e.target.value))} className="block w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm">{[1,2,3,4,5,6,7].map(n=><option value={n} key={n}>{n} day{n===1?'':'s'}</option>)}</select>
      </label>}
      {mode==='partial'&&<label className="block space-y-1 text-xs font-semibold text-gray-700">Amount collected: {receiptPercent}%
        <input type="range" min="0" max="100" step="10" value={receiptPercent} onChange={e=>setReceiptPercent(Number(e.target.value))} className="w-full accent-green-700"/>
        <span className="block font-normal text-gray-500">Unknown receipt quantities remain unknown.</span>
      </label>}
      {result&&<>
        {!result.valid&&<p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900"><AlertTriangle className="h-4 w-4 shrink-0"/> This scenario cannot be evaluated: no applicable source records changed. Results below are unchanged baseline values.</p>}
        <div className="grid gap-2 sm:grid-cols-3">
          <div className={detail}><p className="text-[11px] font-semibold text-gray-500">Known shortage events</p>
            <div className="mt-2 flex items-center gap-2 text-sm font-semibold tabular-nums"><span>{result.baselineKnownShortages}</span><ArrowRight className="h-4 w-4 text-gray-400"/><span className={result.alternativeKnownShortages>result.baselineKnownShortages?'text-red-800':result.alternativeKnownShortages<result.baselineKnownShortages?'text-green-800':'text-gray-900'}>{result.alternativeKnownShortages}</span></div>
            <p className="mt-1 text-[11px] text-gray-500">Event count, not shortage quantity</p></div>
          <div className={detail}><p className="text-[11px] font-semibold text-gray-500">Final carried mass</p>
            <p className="mt-2 text-sm font-semibold tabular-nums">{result.endDifferenceGrams===null?'Incomplete':signed(result.endDifferenceGrams)}</p>
            <p className="mt-1 text-[11px] text-gray-500">Difference; only shown with complete measured totals</p></div>
          <div className={detail}><p className="text-[11px] font-semibold text-gray-500">Peak carried mass</p>
            <p className="mt-2 text-sm font-semibold tabular-nums">{result.peakDifferenceGrams===null?'Incomplete':signed(result.peakDifferenceGrams)}</p>
            <p className="mt-1 text-[11px] text-gray-500">Difference between conservative day-level peak bounds</p></div>
        </div>
        <div className={detail}>
          <h5 className="text-sm font-bold text-gray-900">Day-by-day comparison</h5>
          <p className="mt-1 text-xs text-gray-500">Known day-end subtotals are displayed even if total mass is incomplete. A dash means the difference cannot be trusted as a complete weight change.</p>
          <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[460px] text-left text-xs">
            <thead><tr className="border-b text-gray-500"><th className="pb-2">Day</th><th className="pb-2">Baseline known</th><th className="pb-2">Scenario known</th><th className="pb-2">Complete difference</th><th className="pb-2">Shortage events</th></tr></thead>
            <tbody>{visible.map(d=><tr key={d.dayId} className="border-b border-gray-100"><td className="py-2 font-semibold">{d.dayNumber}</td>
              <td className="py-2 tabular-nums">{format(d.baselineKnownEndGrams)}{d.baselineUnknown?' +?':''}</td>
              <td className="py-2 tabular-nums">{format(d.alternativeKnownEndGrams)}{d.alternativeUnknown?' +?':''}</td>
              <td className="py-2 tabular-nums">{d.endDifferenceGrams===null?'—':signed(d.endDifferenceGrams)}</td>
              <td className="py-2 tabular-nums">{d.baselineKnownShortageEvents} → {d.alternativeKnownShortageEvents}</td></tr>)}</tbody>
          </table></div>
          {result.days.length>8&&<button type="button" className="mt-2 text-xs font-semibold text-green-800 underline" onClick={()=>setShowAllDays(v=>!v)}>{showAllDays?'Show fewer days':`Show all ${result.days.length} days`}</button>}
        </div>
        <div className={detail}>
          <h5 className="flex items-center gap-2 text-sm font-bold"><PackageSearch className="h-4 w-4 text-green-800"/> Forecast readiness & missing inputs</h5>
          <p className="mt-1 text-xs text-gray-600">Baseline: {result.baselineReadiness.blocking} blocking, {result.baselineReadiness.unknownQuantity} unknown quantities, {result.baselineReadiness.unknownMass} missing-mass notices, {result.baselineReadiness.ambiguousOrder} ordering notices.</p>
          <p className="mt-1 text-xs text-gray-600">Scenario: {result.alternativeReadiness.blocking} blocking and {result.alternativeReadiness.issueCount} total notices.</p>
          {result.newlyBlocking.length>0&&<p className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-900">{result.newlyBlocking.length} new shortage notice(s) among the most important issues.</p>}
          {result.resolvedBlocking.length>0&&<p className="mt-2 rounded-lg bg-green-50 p-2 text-xs text-green-900">{result.resolvedBlocking.length} prior shortage notice(s) are no longer present among the most important issues.</p>}
          <div className="mt-3 space-y-2">{result.alternativeReadiness.top.slice(0,6).map(issue=><details className="rounded-lg border border-gray-200 p-2.5" key={issue.id}><summary className="cursor-pointer text-xs font-semibold text-gray-800">{issue.severity==='blocking'?'Shortage':issue.type==='unknown-mass'?'Unknown weight':issue.type==='unknown-quantity'?'Unknown quantity':'Notice'} · {issue.title}</summary>
            <p className="mt-2 text-xs leading-5 text-gray-600">{issue.reason}</p><p className="mt-1 text-xs text-green-900">Suggested next step: {issue.nextStep}</p>
            {issue.sourceId&&<p className="mt-1 break-all text-[11px] text-gray-500">Source: {issue.sourceId}</p>}</details>)}
            {result.alternativeReadiness.issueCount===0&&<p className="text-xs text-gray-600">No source diagnostics for this scenario. This does not guarantee actual supplies or conditions.</p>}
          </div>
        </div>
        <details className={detail}><summary className="cursor-pointer text-xs font-semibold text-gray-800">Assumptions and limitations ({result.warnings.length})</summary><ul className="mt-2 list-inside list-disc space-y-1 text-xs leading-5 text-gray-600">{result.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>
        <p className="flex items-start gap-2 text-xs leading-5 text-gray-600"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/> These are in-memory comparisons, not saved scenario changes. Unknown data remains unknown; independent source ledgers may not share an exact within-day clock.</p>
      </>}
    </div>}
  </section>;
}
