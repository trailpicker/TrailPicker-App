"use client";
import FormSelect from "@/components/ui/FormSelect";
import {placeFuelEvent,reservedOrders,type StopAnchor} from "@/lib/itinerary-consumables";

import {useState} from 'react';
import {CookingPot,Link2,Plus,Trash2} from 'lucide-react';
import {fuelGearKind} from '@/lib/fuel-builder-links';
import type {PackLine} from '@/lib/pack-analysis';
import type {FoodPlan} from '@/lib/food-plan';
import {FUEL_TYPES,FUEL_CONTAINER_TYPES,type FuelPlan,type FuelStove,type FuelMealBudget} from '@/lib/fuel-system';
import {projectFuelMeals,scheduleMealFuel} from '@/lib/fuel-meals';

const input='w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-green-700 focus:ring-2 focus:ring-green-700/10';
const label='block min-w-0 space-y-1 text-xs font-semibold text-gray-700';
const button='inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:border-green-300 hover:bg-green-50 disabled:opacity-40';
const fmt=(n:number|null|undefined)=>n==null?'unknown':`${Number(n.toFixed(2))} g`;
const numberOrNull=(value:string,max=100000)=>value.trim()===''?null:Math.max(0,Math.min(max,Number(value)||0));
const title=(value:string)=>value.replaceAll('-',' ');

export function CookingEquipmentSection({fuel,gear,onChange,focusId}:{fuel:FuelPlan;gear:readonly PackLine[];onChange:(next:FuelPlan)=>void;focusId:string}){
const stoves=fuel.stoves??[];
const budgets=fuel.mealBudgets??[];
const editStove=(id:string,patch:Partial<FuelStove>)=>onChange({...fuel,stoves:stoves.map(s=>s.id===id?{...s,...patch}:s)});
const removeStove=(id:string)=>onChange({...fuel,
  stoves:stoves.filter(s=>s.id!==id),
  mealBudgets:budgets.map(b=>b.stoveId===id?{...b,stoveId:undefined}:b),
  events:(fuel.events??[]).map(e=>e.stoveId===id?{...e,stoveId:undefined}:e),
});
return <div className="space-y-3" aria-label="Cooking equipment">
  {!stoves.length&&<p className="rounded-lg border border-dashed border-gray-200 p-3 text-xs text-gray-600">No stove recorded. Add one to document compatibility and optionally estimate fuel used to heat water.</p>}
  <div className="space-y-3">{stoves.filter(s=>s.id===focusId).map(stove=>{
    const linked=gear.find(g=>g.id===stove.linkedGearItemId&&fuelGearKind(g)==='stove');
    return <div key={stove.id} className="rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600"><CookingPot className="h-4 w-4"/></span>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-gray-900">{linked?.name??stove.name}</p><p className="mt-0.5 text-xs text-gray-500">Stove{linked&&<span className="ml-2 inline-flex items-center gap-1 text-green-800"><Link2 className="h-3 w-3"/> Builder</span>}</p></div>
        {!linked&&<button type="button" aria-label={`Remove ${stove.name}`} className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-700" onClick={()=>removeStove(stove.id)}><Trash2 className="h-4 w-4"/></button>}
      </div>
      <div className="space-y-4 border-t border-gray-100 p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className={label}>Stove label<input className={input} maxLength={120} value={stove.name} readOnly={!!linked} onChange={e=>editStove(stove.id,{name:e.target.value})}/></label>
        <label className={label}>Existing Builder item<FormSelect className={input} value={stove.linkedGearItemId??''} disabled={!!linked} onChange={e=>editStove(stove.id,{linkedGearItemId:e.target.value||undefined})}>
          <option value="">Not linked</option>{gear.filter(g=>g.id===stove.linkedGearItemId||(fuelGearKind(g)==='stove'&&!stoves.some(s=>s.linkedGearItemId===g.id))).map(g=><option key={g.id} value={g.id}>{g.name} · Qty {g.quantity}</option>)}
        </FormSelect></label>
        <label className={label}>Fuel assumption (g per litre heated)<input className={input} type="number" min="0.001" max="10000" step="0.1" placeholder="Unknown" value={stove.gramsPerLiter??''} onChange={e=>editStove(stove.id,{gramsPerLiter:e.target.value.trim()===''?null:Math.max(0.001,numberOrNull(e.target.value,10000)??0.001)})}/></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <fieldset className="space-y-1.5"><legend className="text-xs font-semibold text-gray-700">Verified compatible fuel types</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-2">{FUEL_TYPES.map(type=><label key={type} className="flex items-center gap-1 text-xs text-gray-700"><input type="checkbox" className="accent-green-800" checked={stove.compatibleFuelTypes.includes(type)} onChange={e=>editStove(stove.id,{compatibleFuelTypes:e.target.checked?[...stove.compatibleFuelTypes,type]:stove.compatibleFuelTypes.filter(v=>v!==type)})}/>{title(type)}</label>)}</div>
        </fieldset>
        <fieldset className="space-y-1.5"><legend className="text-xs font-semibold text-gray-700">Verified container / connection types</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-2">{FUEL_CONTAINER_TYPES.map(type=><label key={type} className="flex items-center gap-1 text-xs text-gray-700"><input type="checkbox" className="accent-green-800" checked={!!stove.compatibleContainerTypes?.includes(type)} onChange={e=>editStove(stove.id,{compatibleContainerTypes:e.target.checked?[...(stove.compatibleContainerTypes??[]),type]:(stove.compatibleContainerTypes??[]).filter(v=>v!==type)})}/>{title(type)}</label>)}</div>
        </fieldset>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>Simmer rate (g/min, optional)<input className={input} type="number" min="0.001" max="1000" step="0.01" placeholder="Unknown" value={stove.gramsPerSimmerMinute??''} onChange={e=>editStove(stove.id,{gramsPerSimmerMinute:e.target.value.trim()===''?null:Math.max(0.001,numberOrNull(e.target.value,1000)??0.001)})}/></label>
        <label className={label}>Additional snow-melt rate (g/L, optional)<input className={input} type="number" min="0.001" max="10000" step="0.1" placeholder="Unknown" value={stove.extraGramsPerSnowMeltLiter??''} onChange={e=>editStove(stove.id,{extraGramsPerSnowMeltLiter:e.target.value.trim()===''?null:Math.max(0.001,numberOrNull(e.target.value,10000)??0.001)})}/></label>
      </div>
      <label className={label}>Documented assumptions / notes<input className={input} maxLength={400} value={stove.notes??''} onChange={e=>editStove(stove.id,{notes:e.target.value})}/></label>
      </div>
    </div>;
  })}</div>
  <div className="space-y-1">
    <p className="text-xs leading-5 text-gray-600">Stoves are linked to Builder, not recreated as gear. Compatible fuel and connection types are user-confirmed facts, not detected automatically. Fuel-per-litre is an optional personal or manufacturer-based planning assumption, not guaranteed stove performance.</p>
  </div>
</div>;
}

export default function FuelMealsSection({projection,projectedFuel,fuel,foodPlan,days,gear,onChange,mealEventId,points=[]}:{
points?:readonly StopAnchor[];mealEventId:string;projection?:Parameters<typeof projectFuelMeals>[4];projectedFuel?:FuelPlan;fuel:FuelPlan;foodPlan:FoodPlan;days:readonly {id:string}[];gear:readonly PackLine[];onChange:(next:FuelPlan)=>void;
}){
const dayIds=days.map(d=>d.id);
const report=projectFuelMeals(foodPlan,projectedFuel??fuel,dayIds,gear,projection);
const stoves=fuel.stoves??[];
const budgets=fuel.mealBudgets??[];
const [error,setError]=useState('');
const setBudget=(id:string,patch:Partial<FuelMealBudget>)=>{
  const present=budgets.find(b=>b.mealEventId===id);
  const updated:FuelMealBudget={...(present??{mealEventId:id}),...patch};
  onChange({...fuel,mealBudgets:present?budgets.map(b=>b.mealEventId===id?updated:b):[...budgets,updated]});
};
const rows=report.rows.filter(row=>row.mealEventId===mealEventId);
return <details className="rounded-lg border border-gray-200 bg-white">
 <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-gray-900">Fuel estimate{rows.length===1?` · ${fmt(rows[0].estimatedGrams)}`:''}</summary>
 <section className="space-y-3 p-3 pt-0" aria-label="Meal fuel estimates">
  {!rows.length&&<p className="text-xs text-gray-500">No meal available.</p>}
  {rows.map(row=>{
      const budget=budgets.find(b=>b.mealEventId===row.mealEventId);
      const scheduledDay=fuel.days.find(d=>d.dayId===row.dayId);
      const canSchedule=row.missingGrams!==null&&row.missingGrams>0&&
        (scheduledDay?.gramsUsed===null||scheduledDay?.gramsUsed===undefined|| (fuel.events??[]).some(e=>e.kind==='consume'&&e.dayId===row.dayId));
      return <div key={row.mealEventId} className="space-y-3 rounded-lg border border-gray-200 p-3">
        <p className="text-xs text-gray-600">Scheduled {fmt(row.scheduledGrams)} · Fulfilled {fmt(row.fulfilledGrams)}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={label}>Stove<FormSelect className={input} value={budget?.stoveId??''} onChange={e=>setBudget(row.mealEventId,{stoveId:e.target.value||undefined})}>
            <option value="">Not selected</option>{stoves.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </FormSelect></label>
          <label className={label}>Total water heated (L)<input className={input} type="number" min="0" max="1000" step="0.05" placeholder="Unknown" value={budget?.heatedLiters??''} onChange={e=>setBudget(row.mealEventId,{heatedLiters:numberOrNull(e.target.value,1000)})}/></label>
          <label className={label}>Manual fuel estimate (g, overrides rate)<input className={input} type="number" min="0" max="100000" step="0.1" placeholder="Use stove rate" value={budget?.manualGrams??''} onChange={e=>setBudget(row.mealEventId,{manualGrams:numberOrNull(e.target.value)})}/></label>
          </div><details className="space-y-2"><summary className="cursor-pointer text-xs font-semibold text-gray-700">Advanced cooking parameters</summary><div className="grid gap-3 sm:grid-cols-2"><label className={label}>Total simmer duration (minutes)<input className={input} type="number" min="0" max="5000" step="1" placeholder="Not estimated" value={budget?.simmerMinutes??''} onChange={e=>setBudget(row.mealEventId,{simmerMinutes:numberOrNull(e.target.value,5000)})}/></label>
          <label className={label}>Snow melted (L, extra energy only)<input className={input} type="number" min="0" max="1000" step="0.1" placeholder="Not estimated" value={budget?.snowMeltLiters??''} onChange={e=>setBudget(row.mealEventId,{snowMeltLiters:numberOrNull(e.target.value,1000)})}/></label>
        </div></details>
        <p className="text-xs text-gray-500">Estimates do not deduct inventory until scheduled.</p>
        {row.estimatedMinGrams!==null&&<p className="text-xs font-medium text-gray-700">Estimated interval: {fmt(row.estimatedMinGrams)} – {fmt(row.estimatedMaxGrams)}</p>}
        {row.waterPrepLiters!==null&&<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
          <span>Meal preparation water: {row.waterPrepLiters} L, separately recorded in Water Planning</span>
          <button type="button" className={button} onClick={()=>setBudget(row.mealEventId,{heatedLiters:row.waterPrepLiters})}>Use prep water as heating assumption</button>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-gray-600">Linked event fulfillment: {fmt(row.fulfilledGrams)} · missing scheduled amount: {fmt(row.missingGrams)}</p>
          <button type="button" className={button} disabled={!canSchedule} title={!canSchedule?'Set known fuel demand and convert any existing daily total first':''} onClick={()=>{
            try{
              const id=crypto.randomUUID();const next=scheduleMealFuel(foodPlan,fuel,dayIds,row.mealEventId,()=>id);
              const event=next.events?.find(e=>e.id===id);if(!event)throw Error('Could not create fuel event.');
              const meal=foodPlan.mealEvents?.find(e=>e.id===row.mealEventId);
              const waypointId=points.some(p=>p.id===meal?.stopId&&p.dayId===row.dayId)?meal?.stopId:undefined;
              const events=placeFuelEvent(fuel.events??[],{...event,...(waypointId?{waypointId}:{})},points,reservedOrders(foodPlan.resupplyPlan,'fuel',row.dayId));
              onChange({...next,events});setError('');}catch(cause){setError(cause instanceof Error?cause.message:'Could not schedule fuel.');}
          }}><Plus className="h-3.5 w-3.5"/> Schedule missing fuel</button></div>
        {!canSchedule&&row.missingGrams!==null&&row.missingGrams>0&&scheduledDay?.gramsUsed!=null&&
          <p className="text-xs text-amber-800">A daily fuel total already exists. Convert it to an event first so this meal is not counted twice.</p>}
      </div>;
    })}
    {error&&<p role="alert" className="text-xs text-red-700">{error}</p>}
    <p className="text-xs text-gray-500">Planning estimate only; not a safety or compatibility guarantee.</p>
  </section>
</details>;
}


