"use client";

import { AlertTriangle, Flame, Plus, Trash2 } from "lucide-react";
import type { PackLine } from "@/lib/pack-analysis";
import FuelEventsSection from "@/components/builder/FuelEventsSection";
import FuelMealsSection from "@/components/builder/FuelMealsSection";
import FuelForecastSection from "@/components/builder/FuelForecastSection";
import FuelScenariosSection from "@/components/builder/FuelScenariosSection";
import FuelAuditSection from "@/components/builder/FuelAuditSection";
import type {FoodPlan} from "@/lib/food-plan";
import { FUEL_CONTAINER_TYPES, FUEL_TYPES, hasFuelConsumptionEvents, projectFuelPlan, type FuelPlan, type FuelSupply } from "@/lib/fuel-system";

const field = "w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none hover:border-gray-300 focus:border-green-700 focus:ring-2 focus:ring-green-700/10";
const lbl = "block min-w-0 space-y-1 text-xs font-semibold text-gray-700";
const small = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-800 hover:border-green-300 hover:bg-green-50";
const numeric = (value:string,max=100000):number|null => value.trim()==="" ? null : (Number.isFinite(Number(value)) ? Math.max(0,Math.min(max, Number(value))) : null);
const fmt = (n:number|null|undefined)=>n===null||n===undefined?"unknown":`${Number(n.toFixed(2))} g`;
const pretty=(value:string)=>value.replaceAll("-"," ");

export default function FuelPlanningSection({ fuel, projectedFuel, foodPlan, days, gear, waypoints, participants, onChange }:{
  fuel:FuelPlan;projectedFuel?:FuelPlan;foodPlan:FoodPlan;days:readonly {id:string;date?:Date|string}[];gear:readonly PackLine[];waypoints:readonly {id:string;name:string;kind:string;dayId?:string|null;time?:string|null}[];participants:readonly {id:string;name:string}[];onChange:(value:FuelPlan)=>void;
}){
  const ids=days.map(d=>d.id);
  const projection=projectFuelPlan(projectedFuel??fuel,ids);
  const editSupply=(id:string,patch:Partial<FuelSupply>)=>onChange({...fuel,supplies:fuel.supplies.map(s=>s.id===id?{...s,...patch}:s)});
  const removeSupply=(id:string)=>onChange({...fuel,supplies:fuel.supplies.filter(s=>s.id!==id),
    scenarios:fuel.scenarios?.map(s=>({...s,
      startingOverrides:s.startingOverrides.filter(o=>o.supplyId!==id),
      ...(s.omitResupplyEventId&&fuel.events?.some(e=>e.id===s.omitResupplyEventId&&e.supplyId===id)?{omitResupplyEventId:undefined}:{}),
      ...(s.moveResupply&&fuel.events?.some(e=>e.id===s.moveResupply?.eventId&&e.supplyId===id)?{moveResupply:undefined}:{})
    })),
    events:(fuel.events??[]).filter(e=>e.supplyId!==id).map(e=>e.preferredSupplyId===id?{...e,preferredSupplyId:undefined}:e),
    days:fuel.days.map(d=>d.preferredSupplyId===id?{dayId:d.dayId,gramsUsed:d.gramsUsed}:d)});
  const dayEdit=(dayId:string,patch:{gramsUsed?:number|null;preferredSupplyId?:string})=>{
    const existing=fuel.days.find(d=>d.dayId===dayId)??{dayId,gramsUsed:null};
    const next={...existing,...patch};
    const updated=fuel.days.filter(d=>d.dayId!==dayId);
    onChange({...fuel,days:[...updated,next]});
  };
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3"><p className="text-xs text-gray-500">Known starting fuel</p><p className="mt-1 text-lg font-semibold tabular-nums">{fmt(projection.initialKnownGrams)}{projection.hasUnknownStartingFuel?" + unknown":""}</p></div>
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3"><p className="text-xs text-gray-500">Scheduled demand</p><p className="mt-1 text-lg font-semibold tabular-nums">{fmt(projection.totalRequestedKnownGrams)}{projection.hasUnknownDemand?" + unknown":""}</p></div>
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3"><p className="text-xs text-gray-500">Confirmed shortfall on known days</p><p className="mt-1 text-lg font-semibold tabular-nums">{fmt(projection.totalShortfallKnownGrams)}{projection.warnings.length?"*":""}</p></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={lbl}>Emergency reserve (g)
        <input className={field} type="number" min="0" max="100000" step="1" value={fuel.reserveGrams} onChange={e=>onChange({...fuel,reserveGrams:numeric(e.target.value)??0})}/>
      </label>
      <label className="flex items-end gap-2 pb-3 text-xs font-medium text-gray-700">
        <input type="checkbox" className="accent-green-800" checked={fuel.countContentsInPack} onChange={e=>onChange({...fuel,countContentsInPack:e.target.checked})}/>
        Add fuel contents to carried-weight forecast (turn off if already counted in Builder)
      </label>
    </div>
    <section aria-labelledby="fuel-supply-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h4 id="fuel-supply-heading" className="text-sm font-bold text-gray-900">Fuel supplies</h4><p className="text-xs text-gray-500">Canister and stove gear remain in Builder. Record fuel contents here.</p></div>
        <button type="button" className={small} disabled={fuel.supplies.length>=50} onClick={()=>onChange({...fuel,supplies:[...fuel.supplies,{
          id:crypto.randomUUID(),name:`Fuel supply ${fuel.supplies.length+1}`,fuelType:"other",containerType:"canister",
          capacityGrams:null,startingGrams:null,tareGrams:null,countContainerInPack:false
        }]})}><Plus className="h-4 w-4"/> Add supply</button></div>
      {!fuel.supplies.length&&<p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-xs text-gray-600">No fuel supplies yet. Add a canister, bottle, cartridge or other supply to start.</p>}
      {fuel.supplies.map(s=>{
        const gearLine=gear.find(g=>g.id===s.linkedGearItemId);
        const incompatible=s.startingGrams!==null&&s.capacityGrams!==null&&s.startingGrams>s.capacityGrams;
        return <div key={s.id} className="space-y-3 rounded-lg border border-gray-200 p-3 sm:p-4">
          <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Flame className="h-4 w-4 text-orange-600"/>{s.name||"Fuel supply"}</div>
            <button type="button" aria-label={`Remove ${s.name}`} onClick={()=>removeSupply(s.id)} className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4"/></button></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className={lbl}>Supply name<input className={field} maxLength={120} value={s.name} onChange={e=>editSupply(s.id,{name:e.target.value})}/></label>
            <label className={lbl}>Fuel type<select className={field} value={s.fuelType} onChange={e=>editSupply(s.id,{fuelType:e.target.value as FuelSupply["fuelType"]})}>{FUEL_TYPES.map(t=><option key={t} value={t}>{pretty(t)}</option>)}</select></label>
            <label className={lbl}>Container type<select className={field} value={s.containerType} onChange={e=>editSupply(s.id,{containerType:e.target.value as FuelSupply["containerType"]})}>{FUEL_CONTAINER_TYPES.map(t=><option key={t} value={t}>{pretty(t)}</option>)}</select></label>
            <label className={lbl}>Starting contents (g, blank = unknown)<input className={field} type="number" min="0" max="100000" step="0.1" value={s.startingGrams??""} onChange={e=>editSupply(s.id,{startingGrams:numeric(e.target.value)})}/></label>
            <label className={lbl}>Full capacity (g, optional)<input className={field} type="number" min="0" max="100000" step="0.1" value={s.capacityGrams??""} onChange={e=>editSupply(s.id,{capacityGrams:numeric(e.target.value)})}/></label>
            <label className={lbl}>Empty container weight (g, optional)<input className={field} type="number" min="0" max="10000" step="0.1" value={s.tareGrams??""} onChange={e=>editSupply(s.id,{tareGrams:numeric(e.target.value,10000)})}/></label>
            <label className={lbl}>Available from<select className={field} value={s.arrivalEventId?"scheduled":s.availableDayId??""} disabled={!!s.arrivalEventId} onChange={e=>editSupply(s.id,{availableDayId:e.target.value||undefined})}><option value="">Start of trip</option>{days.map((d,i)=><option key={d.id} value={d.id}>Start of Day {i+1}</option>)}{s.arrivalEventId&&<option value="scheduled">Scheduled in event timeline</option>}</select></label>
            <label className={lbl}>Carried by<select className={field} value={s.participantId??""} onChange={e=>editSupply(s.id,{participantId:e.target.value||undefined})}><option value="">Shared / group</option>{participants.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className={lbl}>Builder gear (optional)<select className={field} value={s.linkedGearItemId??""} onChange={e=>editSupply(s.id,{linkedGearItemId:e.target.value||undefined,countContainerInPack:e.target.value?false:s.countContainerInPack})}><option value="">Not linked</option>{gear.map(g=><option key={g.id} value={g.id}>{g.name} ({g.quantity})</option>)}</select></label>
            <label className="flex items-end gap-2 pb-3 text-xs font-medium text-gray-700"><input type="checkbox" className="accent-green-800" checked={s.countContainerInPack} onChange={e=>editSupply(s.id,{countContainerInPack:e.target.checked})}/>Count empty container tare separately in forecast</label>
          </div>
          <label className={lbl}>Notes<input className={field} maxLength={400} value={s.notes??""} onChange={e=>editSupply(s.id,{notes:e.target.value})} placeholder="Brand, batch, remaining level…"/></label>
          {incompatible&&<p role="alert" className="text-xs text-red-700">Starting fuel exceeds the recorded container capacity. Correct this before saving.</p>}
          {s.linkedGearItemId&&!gearLine&&<p role="alert" className="text-xs text-amber-800">The linked Builder item was removed. Select a different gear item.</p>}
          {s.participantId&&!participants.some(p=>p.id===s.participantId)&&<p role="alert" className="text-xs text-amber-800">The assigned participant was removed. Reassign this supply.</p>}
          {gearLine?.weightClass==="consumable"&&<p className="text-xs text-amber-800">Builder marks this gear as consumable. Check whether its recorded weight already includes fuel or tare to avoid double counting.</p>}
          {s.countContainerInPack&&s.tareGrams===null&&<p className="text-xs text-amber-800">Container tare is unknown, so the carried-weight total is incomplete.</p>}
        </div>;
      })}
    </section>
    <section className="space-y-3" aria-label="Daily fuel schedule">
      <div><h4 className="text-sm font-bold text-gray-900">Daily fuel use</h4><p className="text-xs text-gray-500">Blank means unknown, not zero. Day totals are optional; you don&apos;t need to record individual cooking events.</p></div>
      {!days.length&&<p className="text-xs text-gray-600">Add itinerary days before entering daily use.</p>}
      <div className="space-y-2">
        {days.map((day,i)=>{
          const saved=fuel.days.find(d=>d.dayId===day.id);
          const projectionDay=projection.days[i];
          return <div key={day.id} className="grid gap-3 rounded-lg border border-gray-200 p-3 sm:grid-cols-[100px_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="self-center"><p className="text-sm font-semibold">Day {i+1}</p><p className="text-xs text-gray-500">{fmt(projectionDay?.endGrams)}</p></div>
            <label className={lbl}>Fuel used (g)<input className={field} type="number" min="0" max="100000" step="0.1" disabled={hasFuelConsumptionEvents(fuel,day.id)} value={hasFuelConsumptionEvents(fuel,day.id)?"":saved?.gramsUsed??""} placeholder={hasFuelConsumptionEvents(fuel,day.id)?"Tracked in events below":"Unknown"} onChange={e=>dayEdit(day.id,{gramsUsed:numeric(e.target.value)})}/></label>
            <label className={lbl}>Preferred supply<select className={field} disabled={hasFuelConsumptionEvents(fuel,day.id)} value={saved?.preferredSupplyId??""} onChange={e=>{
              const present=fuel.days.find(d=>d.dayId===day.id);
              dayEdit(day.id,{gramsUsed:present?.gramsUsed??null,preferredSupplyId:e.target.value||undefined});
            }}><option value="">Use available supplies in order</option>{fuel.supplies.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            {projectionDay?.warnings.length>0&&<div className="sm:col-span-3 space-y-1">{projectionDay.warnings.map((w,k)=><p key={k} className="flex gap-1.5 text-xs text-amber-800"><AlertTriangle className="h-3.5 w-3.5 shrink-0"/>{w}</p>)}</div>}
          </div>;
        })}
      </div>
    </section>
    <FuelAuditSection fuel={fuel} context={{dayIds:ids,waypoints,gear,participants,meals:foodPlan.mealEvents,activeMealScenarioId:foodPlan.activeMealScenarioId}}/>
    <div className="space-y-3" aria-label="Detailed fuel planning">
      <details className="rounded-xl border border-gray-200 bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-gray-900">Cooking equipment &amp; meal budgets</summary>
        <div className="p-3 pt-0 sm:p-4 sm:pt-0"><FuelMealsSection fuel={fuel} foodPlan={foodPlan} days={days} gear={gear} onChange={onChange}/></div>
      </details>
      <details className="rounded-xl border border-gray-200 bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-gray-900">Chronological events ({fuel.events?.length??0})</summary>
        <div className="p-3 pt-0 sm:p-4 sm:pt-0"><FuelEventsSection fuel={fuel} days={days} waypoints={waypoints} participants={participants} mealEvents={foodPlan.mealEvents??[]} activeMealScenarioId={foodPlan.activeMealScenarioId??'default'} onChange={onChange}/></div>
      </details>
      <details className="rounded-xl border border-gray-200 bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-gray-900">Fuel estimates &amp; forecasting</summary>
        <div className="p-3 pt-0 sm:p-4 sm:pt-0"><FuelForecastSection fuel={fuel} projectedFuel={projectedFuel} foodPlan={foodPlan} days={days} onChange={onChange}/></div>
      </details>
      <details className="rounded-xl border border-gray-200 bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-gray-900">Saved scenarios ({fuel.scenarios?.length??0})</summary>
        <div className="p-3 pt-0 sm:p-4 sm:pt-0"><FuelScenariosSection fuel={fuel} days={days} onChange={onChange}/></div>
      </details>
    </div>
    {projectedFuel&&projectedFuel.supplies.length>fuel.supplies.length&&<p className="rounded-lg border border-orange-200 bg-orange-50 p-3 text-xs text-orange-900">This summary includes {projectedFuel.supplies.length-fuel.supplies.length} virtual fuel supply arrival(s) from unified Resupply. Edit these in the Resupply section; they are not duplicated in this supply list or event editor.</p>}
    {projection.warnings.length>0&&<div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3">{projection.warnings.map((w,i)=><p key={i} className="text-xs text-amber-900">{w}</p>)}</div>}
    <p className="text-xs leading-5 text-gray-500">Fuel estimates do not certify stove compatibility, safe container refilling, or adequate fuel for the trip. Resupply may now activate a new supply at a specific ordered itinerary event. Fuel mass and empty container mass are separate; Builder stays the source of equipment weight.</p>
  </div>;
}

