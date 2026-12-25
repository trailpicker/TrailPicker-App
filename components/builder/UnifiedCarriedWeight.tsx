"use client";

import {useState} from 'react';
import {ArrowUpRight,ChevronRight,Info} from 'lucide-react';
import type {ConsumablesReport} from '@/lib/consumables-report';
import type {MassComponent,MassSnapshot} from '@/lib/unified-consumables-mass';
import {massGroups,VISUAL_GROUP_COMPONENTS,type VisualMassGroup} from '@/lib/unified-visual-analysis';
import {weightText} from '@/lib/user-preferences';
import {useDisplayPreferences} from '@/components/settings/DisplayPreferencesProvider';
import {WorkspaceTableRow, WorkspaceTableRows} from './WorkspaceTable';
import StopSelectPicker from './TripPlanner/StopSelectPicker';

const labels:Record<MassComponent,string>={
  'builder-base':'Base gear','builder-consumables':'Consumable gear',
  'food-contents':'Food contents','food-packaging':'Food packaging',
  'water-contents':'Water contents','fuel-contents':'Fuel contents','fuel-containers':'Fuel container tare',
};
const groupNames:Record<VisualMassGroup,string>={builder:'Gear',food:'Food',water:'Water',fuel:'Fuel',retained:'Packaging & containers'};
const groupColors:Record<VisualMassGroup,string>={builder:'#397dd6',food:'#ce8a49',water:'#2c91b8',fuel:'#a36ab3',retained:'#aa7d59'};
const modes=[{id:'weight',label:'Weight'},{id:'changes',label:'Changes'}] as const;
type ChartMode=typeof modes[number]['id'];
type FormatWeight=(grams:number)=>string;
const signed=(n:number,format:FormatWeight)=>`${n>0?'+':n<0?'−':''}${format(Math.abs(n))}`;
const pct=(n:number,max:number)=>`${Math.min(100,Math.max(0,n)/(max||1)*100)}%`;
const componentWeight=(snapshot:MassSnapshot,parts:readonly MassComponent[],format:FormatWeight)=>{
  const grams=parts.reduce((sum,key)=>sum+snapshot.components[key],0);
  const incomplete=parts.some(key=>snapshot.incompleteComponents.includes(key));
  return incomplete?(grams>0?`${format(grams)} (partial)`:'Unknown'):format(grams);
};
// A readable 4-interval weight scale or 2 intervals on each side of zero.
function chartLimit(maximum:number,intervals:number){
  const raw=Math.max(1,maximum/intervals);
  const power=10**Math.floor(Math.log10(raw));
  const step=([1,2,2.5,5,10].find(n=>n*power>=raw)??10)*power;
  return step*intervals;
}

function WeightStack({snapshot,phase,max,format}:{snapshot:MassSnapshot;phase:'start'|'end';max:number;format:FormatWeight}){
  return <div className="flex h-full min-w-0 flex-1 items-end justify-center">
    <div data-weight-phase={phase} className="relative w-full max-w-8" style={{height:pct(snapshot.knownGrams,max)}}>
      <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold tabular-nums text-gray-700">{snapshot.incomplete&&snapshot.knownGrams===0?'—':format(snapshot.knownGrams)}</span>
      <div className="flex h-full flex-col-reverse overflow-hidden rounded-t-[3px]">
      {massGroups(snapshot).map(group=><div key={group.key} data-weight-segment={group.key} className="shrink-0" title={`${groupNames[group.key]}: ${componentWeight(snapshot,VISUAL_GROUP_COMPONENTS[group.key],format)}`} style={{height:pct(group.grams,snapshot.knownGrams),backgroundColor:groupColors[group.key]}}/>)}
      </div>
    </div>
  </div>;
}

/** One selected day for the two views. All values are projections of the shared report. */
export default function UnifiedCarriedWeight({report:shared,onInspectEvents,flatWorkspace=false}:{report:ConsumablesReport;onInspectEvents:()=>void;flatWorkspace?:boolean}){
  const {weightUnit}=useDisplayPreferences();
  const format:FormatWeight=g=>weightText(Math.max(0,g),weightUnit);
  const {plan,mass,visual,explained}=shared;
  const [selectedDay,setSelectedDay]=useState('');
  const [chartMode,setChartMode]=useState<ChartMode>('weight');
  const rowsById=new Map(mass.days.map(row=>[row.dayId,row]));
  const day=visual.days.find(d=>d.dayId===selectedDay)??visual.days[0];
  const row=day?rowsById.get(day.dayId):undefined;
  const why=explained.days.find(d=>d.dayId===day?.dayId);
  const groups=row?massGroups(row.end):[];
  const initial=mass.initial,final=mass.days.at(-1)?.end;
  const hasUnknown=initial.incomplete||visual.missingDayCount>0||!!final?.incomplete;
  const changes=chartMode==='changes';
  const hasWeightData=visual.days.some(d=>d.knownStartGrams>0||d.knownEndGrams>0||d.knownIncreaseGrams>0||d.knownDecreaseGrams>0);
  const chartMaximum=Math.max(0,...visual.days.map(d=>changes?Math.max(d.knownIncreaseGrams,d.knownDecreaseGrams):Math.max(d.knownStartGrams,d.knownEndGrams)));
  const max=chartLimit(chartMaximum,changes?2:4);
  const ticks=changes?[max,max/2,0,-max/2,-max]:[max,max*.75,max*.5,max*.25,0];
  const ledgerIds=new Set(shared.timeline.days.find(d=>d.dayId===day?.dayId)?.events.map(e=>e.id)??[]);
  const massOnly=why?.contributions.filter(c=>!ledgerIds.has(c.eventId))??[];
  const metric=(snapshot:MassSnapshot|undefined)=>snapshot?(snapshot.incomplete&&snapshot.knownGrams===0?'—':format(snapshot.knownGrams)):'Unavailable';
  const tripChange=final?(!hasWeightData&&hasUnknown?'—':signed(final.knownGrams-initial.knownGrams,format)):'Unavailable';
  const rowGrid='grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] items-baseline gap-x-2 sm:grid-cols-[minmax(0,1fr)_5.75rem_5.75rem] sm:gap-x-3';
  return <section className={`min-w-0 space-y-4 ${flatWorkspace ? "" : "rounded-xl border border-gray-200 bg-white p-4 sm:p-5"}`} aria-label="Unified carried-weight accounting">
    <div className="grid grid-cols-3 divide-x divide-gray-100 border-b border-gray-100 pb-4" aria-label="Trip weight summary">
      {[{label:'Starting weight',value:metric(initial)},{label:'Ending weight',value:metric(final)},{label:'Net change',value:tripChange}].map(m=><div key={m.label} className="min-w-0 px-3 first:pl-0 sm:px-5"><p className="text-xs text-gray-500">{m.label}</p><p className="mt-1.5 break-words text-lg font-bold tabular-nums text-gray-950 sm:text-2xl">{m.value}</p></div>)}
    </div>
    {!day||!row?<p className="rounded-lg border border-dashed border-gray-200 p-3 text-sm text-gray-600">Add itinerary days in Overview to see how carried supplies change.</p>:<>
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(310px,1fr)]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Weight chart view" className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">{modes.map(m=><button key={m.id} type="button" aria-pressed={chartMode===m.id} onClick={()=>setChartMode(m.id)} className={`rounded-md px-3 py-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-green-700 ${chartMode===m.id?'bg-white text-green-900 shadow-sm':'text-gray-600 hover:text-gray-950'}`}>{m.label}</button>)}</div>
            {chartMaximum>0&&<span className="text-xs text-gray-500">Select a day</span>}
          </div>
          {chartMaximum===0?<div data-weight-empty className="flex min-h-[260px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-gray-200 bg-gray-50/50 p-6 text-center">
            <svg className="h-8 w-8 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3v18h18M8 16v-4m5 4V8m5 8v-6"/></svg>
            <p className="text-sm font-semibold text-gray-800">{!hasWeightData&&hasUnknown?'No weight data yet':changes?'No known weight changes':'No carried weight recorded'}</p>
            <p className="max-w-xs text-xs leading-5 text-gray-500">{!hasWeightData&&hasUnknown?'Add known weights in Builder or Inventory to see how your carried weight changes.':hasUnknown?'Missing weights or quantities may affect this projection.':'The recorded quantities for this view are zero.'}</p>
          </div>:<><div className="flex min-w-0 gap-2" role="group" aria-label={changes?'Daily recorded weight changes':'Daily carried weight chart'}>
            <div className="relative mt-5 h-56 w-fit shrink-0 text-right text-[10px] tabular-nums text-gray-500" aria-hidden="true">
              <span className="invisible">{signed(-max,format)}</span>
              {ticks.map((t,i)=><span key={i} className="absolute right-0 whitespace-nowrap" style={{top:`${i*25}%`,transform:'translateY(-50%)'}}>{changes?signed(t,format):format(t)}</span>)}
            </div>
            <div className="min-w-0 flex-1 overflow-x-auto pb-1 pt-5">
              <div className="relative flex gap-1" style={{minWidth:`${visual.days.length*148}px`}}>
                <div className="pointer-events-none absolute inset-x-0 top-0 h-56" aria-hidden="true">{ticks.map((t,i)=><div key={i} className={`absolute inset-x-0 border-t ${changes&&t===0?'border-gray-300':'border-gray-100'}`} style={{top:`${i*25}%`}}/>)}</div>
                {visual.days.map(d=>{
                  const m=rowsById.get(d.dayId);if(!m)return null;
                  const peak=m.peakUpperKnownGrams===null?'':`; estimated peak upper bound of known weight ${format(m.peakUpperKnownGrams)} (not a timed maximum)`;
                  const description=`Day ${d.dayNumber}: ${changes?`added ${format(d.knownIncreaseGrams)}, removed ${format(d.knownDecreaseGrams)}, net change ${signed(d.netKnownDeltaGrams,format)}`:`start ${metric(m.start)}, end ${metric(m.end)}`}${d.incomplete?'; incomplete estimate':''}${peak}`;
                  return <button key={d.dayId} type="button" aria-pressed={d.dayId===day.dayId} aria-label={description} title={description} onClick={()=>setSelectedDay(d.dayId)} className={`relative flex min-w-[144px] flex-1 flex-col items-center rounded-md px-2 focus-visible:outline-2 focus-visible:outline-green-700 ${d.dayId===day.dayId?'':'hover:bg-gray-50/50'}`}>
                    <div className="flex h-56 w-full justify-center gap-2" aria-hidden="true">
                      {changes?<div className="flex h-full w-full max-w-24 flex-col">
                        <div className="flex h-1/2 items-end justify-center border-b border-gray-300"><div data-weight-change="added" className="relative w-8 max-w-full rounded-t bg-[#278cac]" style={{height:pct(d.knownIncreaseGrams,max)}}>{d.knownIncreaseGrams>0&&<span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold tabular-nums text-[#278cac]">{signed(d.knownIncreaseGrams,format)}</span>}</div></div>
                        <div className="flex h-1/2 items-start justify-center"><div data-weight-change="removed" className="w-8 max-w-full rounded-b bg-[#c47860]" style={{height:pct(d.knownDecreaseGrams,max)}}/></div>
                      </div>:<div className="flex h-full w-full max-w-32 justify-center gap-2"><WeightStack snapshot={m.start} phase="start" max={max} format={format}/><WeightStack snapshot={m.end} phase="end" max={max} format={format}/></div>}
                    </div>
                    {changes?<span className="mt-1.5 text-[11px] font-medium tabular-nums text-gray-700">{signed(d.netKnownDeltaGrams,format)}</span>:<span className="mt-1.5 grid w-full max-w-32 grid-cols-2 gap-2 text-[10px] leading-4 text-gray-500" aria-hidden="true"><span>Start</span><span>End</span></span>}
                    <span className={`mt-2 rounded-md px-4 py-1.5 text-xs font-semibold ${d.dayId===day.dayId?'bg-green-50 text-green-800':'text-gray-500'}`}>Day {d.dayNumber}</span>
                  </button>;
                })}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-gray-600">
            {changes?<><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#278cac]"/>Added</span><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#c47860]"/>Removed</span></>:Object.entries(groupNames).map(([key,name])=><span key={key} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{backgroundColor:groupColors[key as VisualMassGroup]}}/>{name}</span>)}
          </div>
          <p className="text-center text-xs text-gray-500">{changes?'Day labels show net change since the previous day end (or trip start).':'Start and end of each day.'}</p></>}

        </div>
        <div className="min-w-0 space-y-3 border-t border-gray-100 pt-3 xl:border-l xl:border-t-0 xl:pl-4 xl:pt-0">
          <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="text-sm font-bold text-gray-950">Daily breakdown</h5><div className="w-32"><StopSelectPicker label="Trip day" hideLabel value={day.dayId} options={visual.days.map(d=>({value:d.dayId,label:`Day ${d.dayNumber}`}))} onChange={setSelectedDay}/></div></div>
          <WorkspaceTableRows divided={flatWorkspace} className="space-y-1 text-sm" role="group" aria-label={`Day ${day.dayNumber} weight breakdown`}>
            <WorkspaceTableRow className={`${rowGrid} pb-1 text-gray-500`}><span>Weight source</span><span className="text-right">Start</span><span className="text-right">End</span></WorkspaceTableRow>
            {groups.map(g=>{
              const parts=VISUAL_GROUP_COMPONENTS[g.key];
              const values=<><span className="text-right font-medium tabular-nums">{componentWeight(row.start,parts,format)}</span><span className="text-right font-medium tabular-nums">{componentWeight(row.end,parts,format)}</span></>;
              const name=<span className="flex min-w-0 items-center gap-1.5"><span className="h-2 w-2 shrink-0 rounded-sm" style={{backgroundColor:groupColors[g.key]}}/>{groupNames[g.key]}</span>;
              return parts.length>1?<details key={g.key} data-weight-group={g.key} className="group text-gray-700"><summary className={`${rowGrid} cursor-pointer list-none py-1.5 [&::-webkit-details-marker]:hidden`}><span className="flex min-w-0 items-center gap-0.5">{name}<ChevronRight className="h-3 w-3 shrink-0 text-gray-400 group-open:rotate-90" aria-hidden="true"/></span>{values}</summary><div className="space-y-1 pb-1 pl-3 text-[11px] text-gray-500">{parts.map(k=><div key={k} className={rowGrid}><span>{labels[k]}</span><span className="text-right tabular-nums">{componentWeight(row.start,[k],format)}</span><span className="text-right tabular-nums">{componentWeight(row.end,[k],format)}</span></div>)}</div></details>:<WorkspaceTableRow key={g.key} data-weight-group={g.key} className={`${rowGrid} py-1.5 text-gray-700`}>{name}{values}</WorkspaceTableRow>;
            })}
            <WorkspaceTableRow className={`${rowGrid} border-t border-gray-200 pt-2 font-bold text-gray-950`}><span>{row.start.incomplete||row.end.incomplete?'Known total':'Total'}</span><span className="text-right tabular-nums">{metric(row.start)}</span><span className="text-right tabular-nums">{metric(row.end)}</span></WorkspaceTableRow>
          </WorkspaceTableRows>
          <div className="border-t border-gray-100 pt-2">
            <dl className="grid grid-cols-3 gap-2 text-xs"><div><dt className="text-gray-500">Added</dt><dd className="mt-0.5 font-semibold tabular-nums text-[#278cac]">{signed(day.knownIncreaseGrams,format)}</dd></div><div><dt className="text-gray-500">Removed</dt><dd className="mt-0.5 font-semibold tabular-nums text-[#c47860]">{signed(-day.knownDecreaseGrams,format)}</dd></div><div><dt className="text-gray-500">Net change</dt><dd className="mt-0.5 font-semibold tabular-nums text-gray-900" title="Net known change since the previous day end, or trip start">{signed(day.netKnownDeltaGrams,format)}</dd></div></dl>
            <button type="button" onClick={onInspectEvents} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-green-800 hover:underline focus-visible:outline-2 focus-visible:outline-green-700">Inspect events in itinerary <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true"/></button>
            {(massOnly.length>0||day.participantChanges.length>0||Math.abs(day.unattributedKnownDeltaGrams)>0.05||(why?.openingToStartKnownGrams??0)!==0)&&<details key={day.dayId} className="mt-2 text-xs text-gray-600"><summary className="cursor-pointer font-medium text-gray-700">Weight adjustments</summary><div className="mt-2 space-y-2">
              {(why?.openingToStartKnownGrams??0)!==0&&<p>Before day start: {signed(why!.openingToStartKnownGrams,format)} (included in net change).</p>}
              {Math.abs(day.unattributedKnownDeltaGrams)>0.05&&<p>Unattributed change: {signed(day.unattributedKnownDeltaGrams,format)}. Check the underlying inventory and events.</p>}
              {massOnly.length>0&&<div className="space-y-1"><h6 className="font-semibold">Mass-only adjustments ({massOnly.length})</h6>{massOnly.map(c=><div key={c.id} className="border-t border-gray-100 pt-1"><div className="flex justify-between gap-2"><strong>{c.label}</strong><span>{c.incomplete&&c.knownDeltaGrams===0?'Unknown':signed(c.knownDeltaGrams,format)}</span></div><p>{c.calculation}</p></div>)}</div>}
              {day.participantChanges.length>0&&<div><h6 className="font-semibold">Participant-linked changes</h6><p>Assigned changes, not individual pack weights.</p>{day.participantChanges.map(p=><div key={p.participantId} className="flex justify-between gap-2"><span>{plan.mealParticipants?.find(x=>x.id===p.participantId)?.name??'Unnamed participant'} ({p.count} events)</span><strong>{signed(p.grams,format)}</strong></div>)}</div>}
            </div></details>}
          </div>
        </div>
      </div>
    </>}
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-t border-gray-100 pt-3 text-xs leading-5 text-gray-500">
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <Info className={`mt-0.5 h-4 w-4 shrink-0 ${hasUnknown?'text-amber-700':'text-gray-400'}`} aria-hidden="true"/>
        <span>{hasUnknown?<><strong className="font-semibold text-amber-800">Partial estimate.</strong> Missing weights and quantities are excluded from the totals; projected balances may differ.</>:'Worn gear is excluded from carried weight.'}</span>
      </div>
      <details className="group max-w-full sm:max-w-[46%]"><summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-gray-700 sm:justify-end [&::-webkit-details-marker]:hidden">How weight is calculated <ChevronRight className="h-3.5 w-3.5 text-gray-400 group-open:rotate-90" aria-hidden="true"/></summary><p className="mt-2 max-w-xl">Carried weight includes packed gear, consumables and their containers. Worn equipment is excluded, and linked equipment is counted only once. Daily weights represent start and end snapshots, not the maximum weight between stops. Net change is measured from the previous day end (or trip start).</p>{mass.untrackedSystemNotes.map(note=><p key={note} className="mt-1">{note}</p>)}</details>
    </div>
  </section>;
}
