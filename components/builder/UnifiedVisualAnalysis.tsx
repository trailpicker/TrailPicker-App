"use client";

import {useMemo,useState} from 'react';
import {AlertTriangle,ArrowDownRight,ArrowUpRight,BarChart3,ChevronDown,ChevronUp,Info,MapPin,Package,Users} from 'lucide-react';
import type {FoodPlan} from '@/lib/food-plan';
import type {PackAnalysis} from '@/lib/pack-analysis';
import type {Waypoint} from '@/lib/trip-planner';
import {normalizeConsumablesTimeline,type UnifiedCategory} from '@/lib/unified-consumables';
import {projectUnifiedCarriedMass} from '@/lib/unified-consumables-mass';
import {explainUnifiedForecast} from '@/lib/unified-forecast-explain';
import {createUnifiedVisualAnalysis,VISUAL_MASS_GROUPS,type VisualEvent,type VisualMassGroup} from '@/lib/unified-visual-analysis';
import {weightText} from '@/lib/user-preferences';
import {useDisplayPreferences} from '@/components/settings/DisplayPreferencesProvider';

type Day={id:string;date:Date|string};
const groupNames:Record<VisualMassGroup,string>={builder:'Builder gear',food:'Food',water:'Water',fuel:'Fuel',other:'Other contents',retained:'Packaging & waste'};
const groupColors:Record<VisualMassGroup,string>={builder:'#64748b',food:'#ce8a49',water:'#2c91b8',fuel:'#a36ab3',other:'#5c9a64',retained:'#aa7d59'};
const sourceNames:Record<UnifiedCategory|'builder',string>={food:'Food',water:'Water',fuel:'Fuel',other:'Other',resupply:'Resupply',builder:'Builder adjustment'};
const signed=(v:number,formatter:(g:number)=>string)=>`${v>0?'+':v<0?'−':''}${formatter(Math.abs(v))}`;
const inventory=(n:number|null,unit:string)=>n===null?'Unknown':`${Number(n.toFixed(3)).toLocaleString()} ${unit}`.trim();

/** Read-only visual drill-down. Never creates weight or inventory transactions. */
export default function UnifiedVisualAnalysis({plan,days,route,pack}:{plan:FoodPlan;days:readonly Day[];route:readonly Waypoint[];pack:PackAnalysis}) {
  const {weightUnit}=useDisplayPreferences();
  const format=(g:number)=>weightText(Math.max(0,g),weightUnit);
  const dayIds=useMemo(()=>days.map(d=>d.id),[days]);
  const model=useMemo(()=>{
    const mass=projectUnifiedCarriedMass(plan,dayIds,route,pack);
    const timeline=normalizeConsumablesTimeline(plan,dayIds,route);
    const explanation=explainUnifiedForecast(plan,mass,timeline);
    return createUnifiedVisualAnalysis(mass,explanation,timeline,route);
  },[plan,dayIds,route,pack]);
  const [open,setOpen]=useState(false);
  const [requestedDay,setRequestedDay]=useState<string>('');
  const [chartMode,setChartMode]=useState<'weight'|'composition'|'changes'>('weight');
  const [category,setCategory]=useState<UnifiedCategory|'all'>('all');
  const [selectedEvent,setSelectedEvent]=useState<string|null>(null);
  const [selectedStop,setSelectedStop]=useState('all');
  const [showAll,setShowAll]=useState(false);
  const day=model.days.find(d=>d.dayId===requestedDay)??model.days[0];
  const event=day?.events.find(e=>e.id===selectedEvent);
  const knownMax=Math.max(1,model.maxKnownGrams);
  const stopOptions=day? [...new Map(day.events.filter(e=>e.waypointId).map(e=>[e.waypointId!,{id:e.waypointId!,name:e.waypointName??e.waypointId!}])).values()]:[];
  const stopValue=stopOptions.some(s=>s.id===selectedStop)?selectedStop:'all';
  const rows=(day?.events??[]).filter(e=>(category==='all'||e.category===category)&&(stopValue==='all'||e.waypointId===stopValue));
  const visible=showAll?rows:rows.slice(0,12);
  const focusDay=(id:string)=>{setRequestedDay(id);setSelectedEvent(null);setSelectedStop('all');setShowAll(false);};
  return <section className="min-w-0 space-y-3 border-t border-gray-200 pt-4" aria-label="Consumption visual analysis">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h4 className="flex items-center gap-2 text-sm font-bold text-gray-950"><BarChart3 className="h-4 w-4 text-green-800" aria-hidden="true"/> Visual consumption analysis</h4>
        <p className="mt-1 text-xs leading-5 text-gray-500">Explore daily known weight, inventory sources, pickups and linked itinerary events. Read-only.</p>
      </div>
      <button type="button" aria-expanded={open} aria-controls="unified-visual-analysis" onClick={()=>setOpen(v=>!v)}
        className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:border-green-400 hover:bg-green-50">
        {open?'Hide analysis':'Explore charts'}{open?<ChevronUp className="h-4 w-4"/>:<ChevronDown className="h-4 w-4"/>}
      </button>
    </div>
    <div className="flex flex-wrap gap-2 text-xs text-gray-700">
      <span className="rounded-full bg-gray-100 px-3 py-1.5">{model.days.length} trip days</span>
      <span className="rounded-full bg-gray-100 px-3 py-1.5">{model.pickupMarkerCount} pickup markers</span>
      {model.missingDayCount>0&&<span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-900">{model.missingDayCount} incomplete day{model.missingDayCount===1?'':'s'}</span>}
      {model.ambiguousDayCount>0&&<span className="rounded-full bg-blue-50 px-3 py-1.5 text-blue-900">Cross-system ordering unresolved on {model.ambiguousDayCount} day{model.ambiguousDayCount===1?'':'s'}</span>}
    </div>
    {open&&<div id="unified-visual-analysis" className="min-w-0 space-y-4 rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
      {model.days.length===0?<p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-600">Add itinerary days to see a consumption forecast.</p>:<>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap gap-1 rounded-lg border border-gray-200 bg-gray-50 p-1" aria-label="Weight chart mode">
            {([{id:'weight',label:'Daily weight'},{id:'composition',label:'Contents breakdown'},{id:'changes',label:'Changes'}] as const).map(m=><button key={m.id} type="button"
              aria-pressed={chartMode===m.id} onClick={()=>setChartMode(m.id)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold ${chartMode===m.id?'bg-white text-green-900 shadow-sm':'text-gray-600 hover:text-gray-900'}`}>{m.label}</button>)}
          </div>
          <p className="text-xs text-gray-500">Select a day to inspect its source records</p>
        </div>
        <div className="min-w-0 overflow-x-auto pb-2" role="group" aria-label="Select forecast day">
          <div className="flex min-w-full items-end gap-2" style={{width:'max-content'}}>
            {model.days.map(d=>{
              const active=d.dayId===day?.dayId;
              const height=Math.max(2,d.knownEndGrams/knownMax*108);
              const startHeight=Math.max(2,d.knownStartGrams/knownMax*108);
              const endGroups=d.groups;
              return <button key={d.dayId} type="button" onClick={()=>focusDay(d.dayId)} aria-pressed={active}
                aria-label={`Day ${d.dayNumber}: known end weight ${format(d.knownEndGrams)}${d.incomplete?', incomplete':''}; ${d.pickupCount} pickups`}
                className={`w-[78px] shrink-0 rounded-lg border px-2 pb-2 pt-2 text-center outline-offset-2 transition-colors ${active?'border-green-500 bg-green-50':'border-gray-200 hover:border-green-300 hover:bg-gray-50'}`}>
                <span className="block truncate text-[11px] font-semibold text-gray-700">Day {d.dayNumber}</span>
                <span className="mt-2 flex h-[114px] items-end justify-center gap-[3px] border-b border-gray-200">
                  {chartMode==='weight'?<>
                    <span className="w-[18px] rounded-t bg-gray-300" style={{height:`${startHeight}px`}} title="Known day-start subtotal"/>
                    <span className="w-[18px] rounded-t bg-green-700" style={{height:`${height}px`}} title="Known day-end subtotal"/>
                  </>:chartMode==='composition'?<span className="flex w-[34px] flex-col-reverse overflow-hidden rounded-t" style={{height:`${height}px`}}>
                    {endGroups.filter(x=>x.grams>0).map(g=><span key={g.key} style={{flex:g.grams,backgroundColor:groupColors[g.key]}} title={`${groupNames[g.key]}: ${format(g.grams)}`}/>)}
                  </span>:<span className="flex w-[40px] flex-col-reverse overflow-hidden rounded-t" style={{height:`${Math.max(3,(d.knownIncreaseGrams+d.knownDecreaseGrams)/knownMax*108)}px`}}>
                    {d.knownDecreaseGrams>0&&<span className="bg-rose-400" style={{flex:d.knownDecreaseGrams}} title="Source-linked mass decreases"/>}
                    {d.knownIncreaseGrams>0&&<span className="bg-blue-500" style={{flex:d.knownIncreaseGrams}} title="Source-linked mass increases"/>}
                  </span>}
                </span>
                <span className="mt-1 block truncate text-xs font-semibold tabular-nums text-gray-900">{format(d.knownEndGrams)}{d.incomplete?' +?':''}</span>
                <span className="mt-0.5 block text-[11px] text-gray-500">{d.pickupCount?<><Package className="inline h-3 w-3" aria-hidden="true"/> {d.pickupCount} pickup{d.pickupCount===1?'':'s'}</>:'No pickup'}</span>
              </button>;
            })}
          </div>
        </div>
        <p className="text-xs leading-5 text-gray-500">{chartMode==='weight'?'Grey = known day start; green = known day end.':chartMode==='composition'?'Stacked segments = known day-end mass by source.':'Blue = known source-linked additions; rose = known source-linked reductions.'} Bars are comparable known subtotals, not complete weights when marked +?. They do not depict exact within-day peaks.</p>
        <div className="space-y-3 rounded-xl border border-gray-200 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="text-sm font-bold text-gray-900">Day {day!.dayNumber} · Analysis</h5>
            {day!.incomplete?<span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">Known subtotal only</span>:<span className="rounded-full bg-green-50 px-2 py-1 text-xs font-medium text-green-900">Measured inputs complete</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              {title:'Day start',value:format(day!.knownStartGrams)},
              {title:'Day end',value:format(day!.knownEndGrams)},
              {title:'Net known change',value:signed(day!.netKnownDeltaGrams,format)},
              {title:'Peak upper estimate',value:day!.peakUpperKnownGrams===null?'Unavailable':format(day!.peakUpperKnownGrams)}
            ].map(v=><div key={v.title} className="min-w-0 rounded-lg bg-gray-50 p-2.5"><p className="text-[11px] text-gray-600">{v.title}</p><p className="mt-1 break-words text-sm font-bold tabular-nums text-gray-900">{v.value}</p></div>)}
          </div>
          <p className="flex items-start gap-2 text-xs leading-5 text-blue-900"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/> Daily peak is a conservative upper estimate. The event list preserves source IDs and local positions but cannot prove a global timestamp for independent Food, Water, Fuel, and Other ledgers.</p>
          <div>
            <h6 className="text-xs font-semibold text-gray-700">Known end-of-day mass composition</h6>
            <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-gray-100" role="img" aria-label="Known carried mass composition by source">
              {day!.groups.filter(g=>g.grams>0).map(g=><div key={g.key} style={{width:`${day!.knownEndGrams>0?g.grams/day!.knownEndGrams*100:0}%`,backgroundColor:groupColors[g.key]}} title={`${groupNames[g.key]}: ${format(g.grams)}`}/>)}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {day!.groups.map(g=><div key={g.key} className="flex min-w-0 items-center gap-2 text-xs text-gray-700"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{backgroundColor:groupColors[g.key]}}/><span className="min-w-0 truncate">{groupNames[g.key]}</span><span className="ml-auto tabular-nums font-semibold">{format(g.grams)}</span></div>)}
            </div>
          </div>
          {day!.participantChanges.length>0&&<details className="rounded-lg border border-gray-200 p-3"><summary className="flex cursor-pointer items-center gap-2 text-xs font-semibold"><Users className="h-4 w-4"/> Participant-linked changes</summary>
            <p className="mt-2 text-xs text-gray-600">Changes from events explicitly assigned to participants. This is not a participant's total pack weight; shared and unassigned stock is omitted.</p>
            {day!.participantChanges.map(p=><div key={p.participantId} className="mt-2 flex justify-between gap-2 text-xs"><span className="truncate">{plan.mealParticipants?.find(x=>x.id===p.participantId)?.name??p.participantId} ({p.count} events)</span><strong className="tabular-nums">{signed(p.grams,format)}</strong></div>)}
          </details>}
          {day!.diagnostics.some(d=>d.severity==='blocking')&&<p className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>{day!.diagnostics.filter(d=>d.severity==='blocking').length} source-linked shortage notice(s). Select the event below for its recorded request and fulfillment.</p>}
          {Math.abs(day!.unattributedKnownDeltaGrams)>0.05&&<p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Unattributed known mass: {signed(day!.unattributedKnownDeltaGrams,format)}. This is not assigned to a fictional pickup or consumption event.</p>}
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1"><h5 className="text-sm font-bold text-gray-900">Source events and itinerary stops</h5><p className="mt-1 text-xs text-gray-500">Select an event to inspect its original ledger record and weight calculation.</p></div>
            <label className="space-y-1 text-xs font-semibold text-gray-600">Inventory
              <select className="block min-w-[112px] rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs" value={category} onChange={e=>{setCategory(e.target.value as UnifiedCategory|'all');setSelectedEvent(null);setShowAll(false);}}>
                <option value="all">All sources</option>{(['food','water','fuel','other','resupply'] as const).map(c=><option key={c} value={c}>{sourceNames[c]}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold text-gray-600">Itinerary stop
              <select value={stopValue} onChange={e=>{setSelectedStop(e.target.value);setSelectedEvent(null);setShowAll(false);}} className="block max-w-[180px] rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs">
                <option value="all">All stops / unlinked</option>{stopOptions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          </div>
          <div className="space-y-1.5">
            {visible.map(e=><button key={e.id} type="button" onClick={()=>setSelectedEvent(selectedEvent===e.id?null:e.id)} aria-expanded={selectedEvent===e.id}
              className={`flex w-full flex-wrap items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left text-xs ${selectedEvent===e.id?'border-green-500 bg-green-50':'border-gray-200 hover:border-green-300'}`}>
              <span className="flex min-w-0 flex-1 items-start gap-2">
                {e.isPickupMarker?<Package className="mt-0.5 h-4 w-4 shrink-0 text-blue-800"/>:e.deltaGrams>0?<ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-blue-700"/>:<ArrowDownRight className="mt-0.5 h-4 w-4 shrink-0 text-gray-500"/>}
                <span className="min-w-0"><span className="block font-semibold text-gray-900">{e.label}</span><span className="mt-0.5 block text-gray-500">{sourceNames[e.category]} · {e.kind}{e.clock?` · ${e.clock}`:` · ${e.timing}`}</span>
                  {e.waypointId&&<span className="mt-0.5 block break-words text-blue-800"><MapPin className="inline h-3 w-3"/> {e.waypointName??e.waypointId}</span>}
                </span>
              </span>
              <span className="shrink-0 text-right font-bold tabular-nums text-gray-900">{e.isPickupMarker?'Marker only':signed(e.deltaGrams,format)}{e.massIncomplete&&<span className="block text-amber-800">+ unknown</span>}</span>
            </button>)}
            {rows.length>12&&!showAll&&<button type="button" onClick={()=>setShowAll(true)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-green-800 hover:bg-green-50">Show all {rows.length} events</button>}
            {rows.length===0&&<p className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600">No events match this day and filter.</p>}
            {event&&<div className="space-y-2 rounded-lg border border-green-300 bg-green-50 p-3 text-xs leading-5" role="region" aria-label="Selected event calculation">
              <div className="flex justify-between gap-2"><h6 className="font-bold text-green-950">{event.label} · Source calculation</h6><button type="button" onClick={()=>setSelectedEvent(null)} className="font-semibold text-green-900 underline">Close</button></div>
              <p className="text-gray-800">{event.calculation}</p>
              <dl className="grid gap-2 sm:grid-cols-2">
                <div><dt className="text-green-900">Source record</dt><dd className="break-all font-semibold">{event.sourceSystem} · {event.sourceId}</dd></div>
                <div><dt className="text-green-900">Inventory requested / fulfilled</dt><dd className="font-semibold">{inventory(event.requested,event.unit)} / {inventory(event.fulfilled,event.unit)}</dd></div>
                <div><dt className="text-green-900">Known carried-mass change</dt><dd className="font-semibold">{signed(event.deltaGrams,format)}{event.massIncomplete?' + unknown':''}</dd></div>
                <div><dt className="text-green-900">Evidence</dt><dd className="font-semibold">{event.evidence}</dd></div>
                {event.waypointId&&<div><dt className="text-green-900">Original waypoint</dt><dd className="break-all font-semibold">{event.waypointName??event.waypointId}</dd></div>}
                {event.pickupId&&<div><dt className="text-green-900">Pickup reference</dt><dd className="break-all font-semibold">{event.pickupId}</dd></div>}
              </dl>
              {event.warnings.map((w,i)=><p key={i} className="text-amber-900">{w}</p>)}
              <p className="text-green-900">Source order and references are shown for inspection, not as a verified cross-system event timestamp.</p>
            </div>}
          </div>
        </div>
      </>}
    </div>}
  </section>;
}
