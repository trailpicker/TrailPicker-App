"use client";

import {useMemo,useState} from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Info, Layers3, Search } from "lucide-react";
import type {FoodPlan} from "@/lib/food-plan";
import {normalizeConsumablesTimeline,type UnifiedCategory,type UnifiedEvent} from "@/lib/unified-consumables";
import type {ResupplyLedgerStop} from "@/lib/resupply-ledger";

type Day={id:string;date:Date|string};
const categories:Record<UnifiedCategory,string>={food:'Food',water:'Water',fuel:'Fuel',other:'Other',resupply:'Pickup markers'};
const number=(n:number|null|undefined,unit:string)=>n===null||n===undefined?'Unknown':`${Number(n.toFixed(3)).toLocaleString()} ${unit}`.trim();
const kindLabel:Record<UnifiedEvent['kind'],string>={add:'Added',consume:'Consumed',discard:'Discarded',transfer:'Transferred',treat:'Treatment',handoff:'Handoff',pickup:'Pickup',unknown:'Unconfirmed'};

/** Read-only shared source explorer. Does not save, mutate, or approximate a total pack weight. */
export default function UnifiedConsumptionTimeline({plan,days,route}:{plan:FoodPlan;days:readonly Day[];route:readonly ResupplyLedgerStop[]}){
  const dayIds=useMemo(()=>days.map(d=>d.id),[days]);
  const report=useMemo(()=>normalizeConsumablesTimeline(plan,dayIds,route),[plan,dayIds,route]);
  const [requestedDay,setRequestedDay]=useState('all');
  const [category,setCategory]=useState<UnifiedCategory|'all'>('all');
  const [selected,setSelected]=useState<string|null>(null);
  const [open,setOpen]=useState(false);
  const [filter,setFilter]=useState('');
  const shownDays=report.days.filter(d=>requestedDay==='all'||d.dayId===requestedDay);
  const matches=report.events.filter(e=>(requestedDay==='all'||e.dayId===requestedDay)&&
    (category==='all'||e.category===category)&&
    (!filter||`${e.label} ${e.kind} ${e.origin}`.toLowerCase().includes(filter.toLowerCase())));
  const detail=report.events.find(e=>e.id===selected);
  const unknownDayCount=report.days.filter(d=>d.missingData).length;
  const unorderedDayCount=report.days.filter(d=>d.warnings.some(w=>w.startsWith('Cross-system'))).length;
  return <section className="min-w-0 space-y-3" aria-label="Unified consumables event timeline">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 text-base font-semibold text-gray-950"><Layers3 className="h-4 w-4 text-green-700" aria-hidden="true"/> Consumption timeline</h3>
        <p className="mt-1 text-xs leading-5 text-gray-500">Read-only events from Food, Water, Fuel, Other Consumables and Resupply. Inventory is not credited twice.</p>
      </div>
      <button type="button" aria-expanded={open} aria-controls="unified-consumables-timeline" onClick={()=>setOpen(!open)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:border-green-400 hover:bg-green-50">
        {open?'Hide timeline':'Explore events'}{open?<ChevronUp className="h-4 w-4"/>:<ChevronDown className="h-4 w-4"/>}
      </button>
    </div>
    <div className="flex flex-wrap gap-2 text-xs">
      <span className="rounded-full bg-gray-100 px-3 py-1.5 text-gray-700">{report.eventCount} source-linked entries</span>
      {unknownDayCount>0&&<span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-900">{unknownDayCount} incomplete day{unknownDayCount===1?'':'s'}</span>}
      {unorderedDayCount>0&&<span className="rounded-full bg-blue-50 px-3 py-1.5 text-blue-900">{unorderedDayCount} day{unorderedDayCount===1?'':'s'} with unresolved cross-system order</span>}
    </div>
    {open&&<div id="unified-consumables-timeline" className="space-y-4 rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
      <div className="flex flex-wrap gap-2">
        <label className="min-w-[130px] flex-1 space-y-1 text-xs font-semibold text-gray-700">Trip day
          <select className="w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm" value={dayIds.includes(requestedDay)?requestedDay:'all'} onChange={event=>{setRequestedDay(event.target.value);setSelected(null);}}>
            <option value="all">All days</option>
            {days.map((d,i)=><option key={d.id} value={d.id}>Day {i+1}</option>)}
          </select>
        </label>
        <label className="min-w-[130px] flex-1 space-y-1 text-xs font-semibold text-gray-700">Source
          <select className="w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm" value={category} onChange={event=>{setCategory(event.target.value as UnifiedCategory|'all');setSelected(null);}}>
            <option value="all">All sources</option>
            {(Object.keys(categories) as UnifiedCategory[]).map(c=><option key={c} value={c}>{categories[c]}</option>)}
          </select>
        </label>
        <label className="min-w-[130px] flex-1 space-y-1 text-xs font-semibold text-gray-700">Find event
          <span className="flex items-center gap-2 rounded-lg border border-gray-200 px-2"><Search className="h-4 w-4 text-gray-400" aria-hidden="true"/>
            <input type="search" value={filter} onChange={event=>setFilter(event.target.value)} placeholder="Search events" className="min-w-0 w-full py-2 text-sm outline-none"/>
          </span>
        </label>
      </div>
      <p className="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-900"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/>
        Each system&apos;s ledger order is preserved. Rows across different systems are grouped for inspection, not presented as a verified clock sequence. Precise cross-system ordering is part of the next forecasting stages.</p>
      <div className="space-y-4">
        {shownDays.map(day=>{
          const list=matches.filter(e=>e.dayId===day.dayId);
          if(!list.length)return null;
          const originalIndex=dayIds.indexOf(day.dayId);
          return <div key={day.dayId} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-1">
              <h4 className="text-sm font-semibold text-gray-900">Day {originalIndex+1}</h4>
              <span className="text-xs text-gray-500">{list.length} event{list.length===1?'':'s'}</span>
            </div>
            {day.warnings.map((warning,j)=><p className="flex items-start gap-2 text-xs leading-5 text-amber-800" key={j}><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true"/>{warning}</p>)}
            <div className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {list.map(event=><button key={event.id} type="button" onClick={()=>setSelected(selected===event.id?null:event.id)}
                aria-expanded={selected===event.id} className={`flex w-full flex-wrap items-center justify-between gap-2 px-3 py-3 text-left text-sm hover:bg-green-50 ${selected===event.id?'bg-green-50':''}`}>
                <span className="min-w-0 space-y-1">
                  <span className="block text-xs font-medium text-gray-500">{categories[event.category]} · {kindLabel[event.kind]}</span>
                  <span className="block break-words font-semibold text-gray-900">{event.label}</span>
                </span>
                <span className="text-right text-xs tabular-nums text-gray-700">
                  {event.kind==='pickup'?'No inventory debit':event.delta===null?'Unknown change':`${event.delta>0?'+':''}${number(event.delta,event.unit)}`}
                  {event.evidence==='unknown'&&<span className="block text-amber-700">Unconfirmed</span>}
                </span>
              </button>)}
            </div>
          </div>;
        })}
        {!matches.length&&<p className="rounded-lg bg-gray-50 px-3 py-4 text-sm text-gray-500">No matching source events for this selection.</p>}
      </div>
      {detail&&<div className="space-y-2 rounded-lg border border-green-200 bg-green-50 p-3 text-xs leading-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold text-green-950">Event source · {detail.label}</h4>
          <button type="button" onClick={()=>setSelected(null)} className="font-semibold text-green-900 underline">Close</button></div>
        <dl className="grid gap-2 sm:grid-cols-2">
          <div><dt className="text-green-900">Source ledger</dt><dd className="break-all font-medium">{detail.origin} · {detail.sourceId}</dd></div>
          <div><dt className="text-green-900">Recorded timing</dt><dd className="font-medium">{detail.timing}{detail.clock?` (${detail.clock})`:''} · position {detail.localPosition}</dd></div>
          <div><dt className="text-green-900">Requested / received</dt><dd className="font-medium">{number(detail.requested,detail.unit)} / {number(detail.fulfilled,detail.unit)}</dd></div>
          <div><dt className="text-green-900">{detail.balanceScope==='category'?'Total category balance after':'Item balance after'}</dt><dd className="font-medium">{detail.balanceAfter===undefined?'Not exposed':number(detail.balanceAfter,detail.unit)}</dd></div>
          {detail.pickupId&&<div><dt className="text-green-900">Pickup ID</dt><dd className="break-all font-medium">{detail.pickupId}</dd></div>}
          {detail.waypointId&&<div><dt className="text-green-900">Waypoint ID</dt><dd className="break-all font-medium">{detail.waypointId}</dd></div>}
        </dl>
        {detail.warnings.map((w,i)=><p key={i} className="text-amber-900">{w}</p>)}
        {detail.knownMassDeltaGrams!==undefined&&<p className="font-medium">Known Other Consumables mass change: {number(detail.knownMassDeltaGrams,'g')}</p>}
        <p className="text-green-900">Source-linked inspection only. Cross-system total mass and exact waypoint balances arrive in later System 7 phases.</p>
      </div>}
      {report.issues.length>0&&<details className="rounded-lg border border-amber-200 bg-amber-50 p-3"><summary className="cursor-pointer text-xs font-semibold text-amber-900">Source issues ({report.issues.length})</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-amber-900">{report.issues.slice(0,50).map((x,i)=><li key={i}>{x.message}</li>)}</ul>
      </details>}
    </div>}
  </section>;
}

