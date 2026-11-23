"use client";

import { useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  hasFuelConsumptionEvents, moveFuelEvent, orderedFuelEvents, projectFuelPlan,
  type FuelEvent, type FuelEventKind, type FuelPlan,
} from "@/lib/fuel-system";
import {assessStoveSupply} from "@/lib/fuel-meals";

const field="w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs text-gray-900 focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-700/10";
const label="block min-w-0 space-y-1 text-xs font-semibold text-gray-700";
const button="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-800 hover:border-green-300 hover:bg-green-50 disabled:opacity-40";
const grams=(n:number|null|undefined)=>n==null?"unknown":`${Number(n.toFixed(2))} g`;
const numeric=(s:string):number|null=>s.trim()===""?null:Math.max(0,Math.min(100000,Number(s)||0));
type Day={id:string;date?:Date|string};
type Point={id:string;name:string;dayId?:string|null;kind:string;time?:string|null};
type Person={id:string;name:string};
type MealLink={id:string;dayId:string;label:string;scenarioId:string};

export default function FuelEventsSection({fuel,days,waypoints,participants,mealEvents,activeMealScenarioId,onChange}:{
  fuel:FuelPlan;days:readonly Day[];waypoints:readonly Point[];participants:readonly Person[];mealEvents:readonly MealLink[];activeMealScenarioId:string;onChange:(fuel:FuelPlan)=>void;
}){
  const ordered=orderedFuelEvents(fuel.events??[],days.map(d=>d.id));
  const forecast=projectFuelPlan(fuel,days.map(d=>d.id));
  const results=new Map((forecast.eventResults??[]).map(r=>[r.eventId,r]));
  const change=(next:FuelEvent[])=>onChange({...fuel,events:next});
  const update=(id:string,patch:Partial<FuelEvent>)=>change((fuel.events??[]).map(e=>e.id===id?{...e,...patch}:e));
  const nextOrder=(dayId:string)=>Math.min(9999,Math.max(0,...(fuel.events??[]).filter(e=>e.dayId===dayId).map(e=>e.order))+10);
  const add=(kind:FuelEventKind,dayId:string,supplyId:string)=>{
    if(!dayId||!supplyId||(fuel.events?.length??0)>=1000)return;
    const supply=fuel.supplies.find(s=>s.id===supplyId);
    if(!supply)return;
    const id=crypto.randomUUID();
    const events=fuel.events??[];
    const event:FuelEvent={id,dayId,order:nextOrder(dayId),kind,supplyId,
      ...(kind==="consume"?{grams:0}:{}),
      ...(kind==="handoff"&&participants.length?{participantId:participants[0].id}:{}),
      ...(kind==="resupply"?{waypointId:waypoints.find(p=>p.dayId===dayId&&p.kind==="resupply")?.id}:{}),
    };
    if(kind==="resupply"){
      if(supply.arrivalEventId)return;
      onChange({...fuel,events:[...events,event],supplies:fuel.supplies.map(s=>s.id===supplyId?{
        ...s,arrivalEventId:id,availableDayId:undefined}:s)});
      return;
    }
    if(kind==="consume"){
      const old=fuel.days.find(d=>d.dayId===dayId);
      // Converting a known daily total to the first event preserves the full
      // amount but removes the day total; it must never be consumed twice.
      if(!hasFuelConsumptionEvents(fuel,dayId)&&old?.gramsUsed!=null){
        event.grams=old.gramsUsed;
        event.supplyId='auto';
        if(old.preferredSupplyId)event.preferredSupplyId=old.preferredSupplyId;
        onChange({...fuel,events:[...events,event],days:fuel.days.map(d=>d.dayId===dayId?{...d,gramsUsed:null}:d)});
        return;
      }
    }
    change([...events,event]);
  };
  const remove=(event:FuelEvent)=>{
    const next=(fuel.events??[]).filter(e=>e.id!==event.id);
    if(event.kind==="resupply"){
      // Removing the exact-stop activation falls back to START of the same
      // day, never to trip start. Keep the supply and its quantity intact.
      const supplies=fuel.supplies.map(s=>s.arrivalEventId===event.id?{
        ...s,arrivalEventId:undefined,availableDayId:event.dayId}:s);
      onChange({...fuel,events:next,supplies,
        scenarios:fuel.scenarios?.map(s=>({...s,
          ...(s.omitResupplyEventId===event.id?{omitResupplyEventId:undefined}:{}),
          ...(s.moveResupply?.eventId===event.id?{moveResupply:undefined}:{})
        }))});
    }else change(next);
  };
  return <section className="space-y-4 rounded-xl border border-gray-200 bg-gray-50/70 p-4" aria-label="Chronological fuel ledger">
    <div className="space-y-1">
      <h4 className="text-sm font-bold text-gray-900">Chronological fuel events</h4>
      <p className="text-xs leading-5 text-gray-600">Optional detailed events. Adding the first consumption event on a day converts that day&apos;s manual total; it never counts both. To move a consumption event to another day, clear that day&apos;s manual total first. Resupply activates one new supply at its event position. Handoffs change who carries a supply, not the fuel inside it.</p>
    </div>
    <EventAdder fuel={fuel} days={days} participants={participants} add={add}/>
    <p className="text-xs text-gray-500">When scheduling a supply arrival, choose a supply you intend to obtain later. This changes its availability from its current day to the event’s position. Removing that arrival changes it back to the start of the same day.</p>
    {!ordered.length&&<p className="rounded-lg border border-dashed border-gray-300 bg-white p-3 text-xs text-gray-600">No detailed fuel events. Daily totals above continue to work without them.</p>}
    <div className="space-y-3">
      {ordered.map(e=>{
        const index=days.findIndex(d=>d.id===e.dayId);
        const position=ordered.filter(x=>x.dayId===e.dayId).findIndex(x=>x.id===e.id);
        const length=ordered.filter(x=>x.dayId===e.dayId).length;
        const r=results.get(e.id);
        const waypoint=waypoints.find(p=>p.id===e.waypointId);
        const staleStop=!!e.waypointId&&!waypoint;
        const conflictingStop=!!waypoint?.dayId&&waypoint.dayId!==e.dayId;
        const stove=(fuel.stoves??[]).find(s=>s.id===e.stoveId);
        const stoveWarnings=e.kind==='consume'&&e.stoveId
          ?e.supplyId==='auto'?['Automatic fuel allocation prevents verifying a single fuel/container pairing for this stove.']:
            assessStoveSupply(stove,fuel.supplies.find(s=>s.id===e.supplyId))
          :[];
        return <div key={e.id} className="rounded-lg border border-gray-200 bg-white p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><p className="text-sm font-semibold capitalize text-gray-900">{e.kind==='handoff'?'Container handoff':e.kind==='resupply'?'New supply arrival':e.kind==='discard'?'Remove empty container':'Fuel consumption'}</p>
              <p className="text-xs text-gray-500">Day {index+1} · Order {e.order}{e.time?` · ${e.time}`:''}</p></div>
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Move fuel event earlier" title="Move earlier" disabled={position<=0} className={button} onClick={()=>change(moveFuelEvent(fuel.events??[],e.id,-1,days.map(d=>d.id)))}><ArrowUp className="h-3.5 w-3.5"/></button>
              <button type="button" aria-label="Move fuel event later" title="Move later" disabled={position>=length-1} className={button} onClick={()=>change(moveFuelEvent(fuel.events??[],e.id,1,days.map(d=>d.id)))}><ArrowDown className="h-3.5 w-3.5"/></button>
              <button type="button" aria-label="Remove fuel event" title="Remove event" className={button} onClick={()=>remove(e)}><Trash2 className="h-3.5 w-3.5"/></button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className={label}>Day<select className={field} value={e.dayId} onChange={ev=>update(e.id,{dayId:ev.target.value,order:nextOrder(ev.target.value),...(e.mealEventId?{mealEventId:undefined}:{})})}>
              {days.map((day,i)=><option value={day.id} key={day.id} disabled={e.kind==='consume'&&e.dayId!==day.id&&fuel.days.some(d=>d.dayId===day.id&&d.gramsUsed!==null)}>Day {i+1}</option>)}
            </select></label>
            <label className={label}>Supply<select className={field} value={e.supplyId} disabled={e.kind==='resupply'} onChange={ev=>update(e.id,{supplyId:ev.target.value,preferredSupplyId:undefined})}>
              {e.kind==='consume'&&<option value="auto">Auto allocate across available supplies</option>}
              {fuel.supplies.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}
            </select></label>
            {e.kind==='consume'&&e.supplyId==='auto'&&<label className={label}>Preferred supply (optional)
              <select className={field} value={e.preferredSupplyId??""} onChange={ev=>update(e.id,{preferredSupplyId:ev.target.value||undefined})}>
                <option value="">Use available supplies in order</option>
                {fuel.supplies.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
              </select></label>}
            {e.kind==='consume'&&<label className={label}>Used (g, blank = unknown)
              <input className={field} type="number" min="0" max="100000" step="0.1" value={e.grams??""} onChange={ev=>update(e.id,{grams:numeric(ev.target.value)})}/>
            </label>}
            {e.kind==='consume'&&<label className={label}>Cooking meal (optional)
              <select className={field} value={e.mealEventId??''} onChange={ev=>update(e.id,{mealEventId:ev.target.value||undefined})}>
                <option value="">Not linked to a meal</option>
                {mealEvents.filter(m=>m.dayId===e.dayId).map(m=><option key={m.id} value={m.id}>{m.label}{m.scenarioId!==activeMealScenarioId?' (inactive scenario)':''}</option>)}
                {e.mealEventId&&!mealEvents.some(m=>m.id===e.mealEventId&&m.dayId===e.dayId)&&<option value={e.mealEventId}>Linked meal is on another day / deleted</option>}
              </select>
            </label>}
            {e.kind==='consume'&&<label className={label}>Cooking stove (optional)
              <select className={field} value={e.stoveId??''} onChange={ev=>update(e.id,{stoveId:ev.target.value||undefined})}>
                <option value="">Unspecified stove</option>
                {(fuel.stoves??[]).map(stove=><option key={stove.id} value={stove.id}>{stove.name}</option>)}
              </select>
            </label>}
            {e.kind==='handoff'&&<label className={label}>New owner
              <select className={field} value={e.participantId??""} onChange={ev=>update(e.id,{participantId:ev.target.value||undefined})}>
                <option value="">Shared / group</option>
                {participants.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>}
            <label className={label}>Itinerary stop (optional)
              <select className={field} value={e.waypointId??""} onChange={ev=>update(e.id,{waypointId:ev.target.value||undefined})}>
                <option value="">Not attached</option>
                {waypoints.map(p=><option key={p.id} value={p.id}>{p.name}{p.dayId!==e.dayId?' (check day)':''}</option>)}
              </select>
            </label>
            <label className={label}>Optional time (order still controls)
              <input className={field} type="time" value={e.time??""} onChange={ev=>update(e.id,{time:ev.target.value||undefined})}/>
            </label>
          </div>
          <label className={label}>Notes<input className={field} maxLength={400} value={e.notes??""} onChange={ev=>update(e.id,{notes:ev.target.value})}/></label>
          {r&&<p className="text-xs font-medium text-gray-700">{e.kind==='consume'?`Requested ${grams(r.requestedGrams)} · Fulfilled ${grams(r.fulfilledGrams)} · Shortfall ${grams(r.shortfallGrams)} · `:''}{e.supplyId==='auto'?'Allocated across available supplies':`Supply remaining: ${grams(r.remainingSupplyGrams)}`} · Trip total: {grams(r.remainingTotalGrams)}</p>}
          {(staleStop||conflictingStop||r?.warnings.length||stoveWarnings.length)?<div role="status" className="space-y-1 text-xs text-amber-800">
            {staleStop&&<p className="flex gap-1"><AlertTriangle className="h-3.5 w-3.5"/>Linked itinerary stop no longer exists.</p>}
            {conflictingStop&&<p className="flex gap-1"><AlertTriangle className="h-3.5 w-3.5"/>This stop is assigned to a different itinerary day.</p>}
            {r?.warnings.map((warning,i)=><p key={i} className="flex gap-1"><AlertTriangle className="h-3.5 w-3.5"/>{warning}</p>)}
            {stoveWarnings.map((warning,i)=><p key={`stove-${i}`} className="flex gap-1"><AlertTriangle className="h-3.5 w-3.5"/>{warning}</p>)}
          </div>:null}
        </div>;
      })}
    </div>
    {forecast.supplies.length>0&&<div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3">
      <h5 className="text-xs font-semibold text-gray-900">Supply balances after the trip</h5>
      {forecast.supplies.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-2 text-xs text-gray-700">
        <span className="font-medium">{s.name} <span className="font-normal text-gray-500">· {participants.find(p=>p.id===s.ownerId)?.name??(s.ownerId?'Unassigned participant':'Shared / group')} · {s.isAvailable?'Carried':'Not carried'}</span></span>
        <span className="tabular-nums">{grams(s.remainingGrams)}</span>
      </div>)}
    </div>}
    <p className="text-xs leading-5 text-gray-500">Physical fuel transfers or disposable-canister refilling are not supported. A handoff models one intact supply changing owner. Discard events are for confirmed empty containers; Builder equipment weight must be managed in Builder.</p>
  </section>;
}

function EventAdder({fuel,days,participants,add}:{fuel:FuelPlan;days:readonly Day[];participants:readonly Person[];add:(kind:FuelEventKind,dayId:string,supplyId:string)=>void}){
  // Own controlled selection prevents reading DOM state by ID (multiple planners can exist).
  const [dayId,setDay]=useState(days[0]?.id??"");
  const [supplyId,setSupply]=useState(fuel.supplies[0]?.id??"");
  const day=days.some(d=>d.id===dayId)?dayId:days[0]?.id??"";
  const supply=fuel.supplies.some(s=>s.id===supplyId)?supplyId:fuel.supplies[0]?.id??"";
  const arrivalEligible=fuel.supplies.find(s=>s.id===supply&&!s.arrivalEventId);
  return <div className="space-y-2">
    <div className="grid gap-2 sm:grid-cols-2">
      <label className={label}>Selected day<select className={field} value={day} onChange={e=>setDay(e.target.value)}>{days.map((d,i)=><option key={d.id} value={d.id}>Day {i+1}</option>)}</select></label>
      <label className={label}>Selected supply<select className={field} value={supply} onChange={e=>setSupply(e.target.value)}>{fuel.supplies.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={!day||!supply} onClick={()=>add('consume',day,supply)}><Plus className="h-3.5 w-3.5"/>Use fuel</button>
      <button type="button" className={button} disabled={!day||!arrivalEligible} onClick={()=>add('resupply',day,supply)}><Plus className="h-3.5 w-3.5"/>Schedule supply arrival</button>
      <button type="button" className={button} disabled={!day||!supply||!participants.length} onClick={()=>add('handoff',day,supply)}><Plus className="h-3.5 w-3.5"/>Handoff</button>
      <button type="button" className={button} disabled={!day||!supply} onClick={()=>add('discard',day,supply)}><Plus className="h-3.5 w-3.5"/>Remove empty container</button>
    </div>
    {!participants.length&&<p className="text-xs text-gray-500">Add named participants in Meal Planning to assign fuel supplies and handoffs.</p>}
  </div>;
}


