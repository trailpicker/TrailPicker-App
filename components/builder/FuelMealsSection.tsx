"use client";

import {AlertTriangle,Flame,Plus,Trash2} from 'lucide-react';
import type {PackLine} from '@/lib/pack-analysis';
import type {FoodPlan} from '@/lib/food-plan';
import {FUEL_TYPES,FUEL_CONTAINER_TYPES,type FuelPlan,type FuelStove,type FuelMealBudget} from '@/lib/fuel-system';
import {projectFuelMeals,scheduleMealFuel,assessStoveGear} from '@/lib/fuel-meals';

const input='w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-green-700 focus:ring-2 focus:ring-green-700/10';
const label='block min-w-0 space-y-1 text-xs font-semibold text-gray-700';
const button='inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:border-green-300 hover:bg-green-50 disabled:opacity-40';
const fmt=(n:number|null|undefined)=>n==null?'unknown':`${Number(n.toFixed(2))} g`;
const numberOrNull=(value:string,max=100000)=>value.trim()===''?null:Math.max(0,Math.min(max,Number(value)||0));
const title=(value:string)=>value.replaceAll('-',' ');

export default function FuelMealsSection({fuel,foodPlan,days,gear,onChange}:{
 fuel:FuelPlan;foodPlan:FoodPlan;days:readonly {id:string}[];gear:readonly PackLine[];onChange:(next:FuelPlan)=>void;
}){
 const dayIds=days.map(d=>d.id);
 const report=projectFuelMeals(foodPlan,fuel,dayIds,gear);
 const stoves=fuel.stoves??[];
 const budgets=fuel.mealBudgets??[];
 const editStove=(id:string,patch:Partial<FuelStove>)=>onChange({...fuel,stoves:stoves.map(s=>s.id===id?{...s,...patch}:s)});
 const removeStove=(id:string)=>onChange({...fuel,
   stoves:stoves.filter(s=>s.id!==id),
   mealBudgets:budgets.map(b=>b.stoveId===id?{...b,stoveId:undefined}:b),
   events:(fuel.events??[]).map(e=>e.stoveId===id?{...e,stoveId:undefined}:e),
 });
 const setBudget=(id:string,patch:Partial<FuelMealBudget>)=>{
   const present=budgets.find(b=>b.mealEventId===id);
   const updated:FuelMealBudget={...(present??{mealEventId:id}),...patch};
   onChange({...fuel,mealBudgets:present?budgets.map(b=>b.mealEventId===id?updated:b):[...budgets,updated]});
 };
 return <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4" aria-label="Stoves and meal fuel budgets">
   <div className="space-y-1"><h4 className="text-sm font-bold text-gray-900">Stoves & meal-linked fuel</h4>
     <p className="text-xs leading-5 text-gray-600">Stoves are linked to Builder, not recreated as gear. Compatible fuel and connection types are user-confirmed facts, not detected automatically. Fuel-per-litre is an optional personal or manufacturer-based planning assumption, not guaranteed stove performance.</p>
   </div>
   <div className="flex flex-wrap items-center justify-between gap-2">
     <p className="text-xs font-semibold text-gray-800">Recorded cooking systems ({stoves.length})</p>
     <button type="button" className={button} disabled={stoves.length>=30} onClick={()=>onChange({...fuel,stoves:[...stoves,{id:crypto.randomUUID(),name:`Stove ${stoves.length+1}`,compatibleFuelTypes:[]}]})}><Plus className="h-3.5 w-3.5"/> Link stove</button>
   </div>
   {!stoves.length&&<p className="rounded-lg border border-dashed border-gray-200 p-3 text-xs text-gray-600">No stove recorded. Add one to document compatibility and optionally estimate fuel used to heat water.</p>}
   <div className="space-y-3">{stoves.map(stove=>{
     const gearWarnings=assessStoveGear(stove,gear);
     return <div key={stove.id} className="space-y-3 rounded-lg border border-gray-200 bg-gray-50/50 p-3">
       <div className="flex items-center justify-between gap-2"><p className="flex items-center gap-1.5 text-xs font-semibold text-gray-900"><Flame className="h-4 w-4 text-orange-600"/>{stove.name}</p>
         <button type="button" aria-label={`Remove ${stove.name}`} className={button} onClick={()=>removeStove(stove.id)}><Trash2 className="h-3.5 w-3.5"/> Remove</button></div>
       <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
         <label className={label}>Stove label<input className={input} maxLength={120} value={stove.name} onChange={e=>editStove(stove.id,{name:e.target.value})}/></label>
         <label className={label}>Existing Builder item<select className={input} value={stove.linkedGearItemId??''} onChange={e=>editStove(stove.id,{linkedGearItemId:e.target.value||undefined})}>
           <option value="">Not linked</option>{gear.map(g=><option key={g.id} value={g.id}>{g.name} · Qty {g.quantity}</option>)}
         </select></label>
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
       {gearWarnings.map((warn,i)=><p key={i} className="text-xs text-amber-800"><AlertTriangle className="mr-1 inline h-3.5 w-3.5"/>{warn}</p>)}
     </div>;
   })}</div>
   <div className="border-t border-gray-100 pt-4 space-y-3">
     <div><h5 className="text-xs font-semibold text-gray-900">Cooking demand from the active Meal Planning scenario</h5>
       <p className="mt-1 text-xs leading-5 text-gray-600">Water preparation volume is shown for reference. It is <strong>not automatically assumed heated</strong>. Enter the total water you intend to heat, or a manual fuel estimate. Estimates do not debit inventory until you explicitly schedule consumption.</p></div>
     <div className="grid gap-2 sm:grid-cols-3">
       <p className="rounded-lg bg-gray-50 p-3 text-xs text-gray-700">Known estimated demand<br/><strong className="text-base">{fmt(report.totalEstimatedKnownGrams)}</strong></p>
       <p className="rounded-lg bg-gray-50 p-3 text-xs text-gray-700">Linked scheduled use<br/><strong className="text-base">{fmt(report.totalScheduledKnownGrams)}</strong></p>
       <p className="rounded-lg bg-gray-50 p-3 text-xs text-gray-700">Unassigned consumption events<br/><strong className="text-base">{report.unassignedFuelEventIds.length}</strong></p>
     </div>
     {!report.rows.length&&<p className="text-xs text-gray-500">No active meals. Schedule meals in Meal Planning above to estimate fuel demand.</p>}
     <div className="space-y-3">{report.rows.map(row=>{
       const budget=budgets.find(b=>b.mealEventId===row.mealEventId);
       const scheduledDay=fuel.days.find(d=>d.dayId===row.dayId);
       const canSchedule=row.missingGrams!==null&&row.missingGrams>0&&
         (scheduledDay?.gramsUsed===null||scheduledDay?.gramsUsed===undefined|| (fuel.events??[]).some(e=>e.kind==='consume'&&e.dayId===row.dayId));
       return <div key={row.mealEventId} className="space-y-3 rounded-lg border border-gray-200 p-3">
         <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold text-gray-900">{row.label} · {title(row.slot)} · Day {dayIds.indexOf(row.dayId)+1} · {row.serves} participant{row.serves===1?'':'s'}</p>
           <span className="text-xs text-gray-600">Estimated {fmt(row.estimatedGrams)} · linked {fmt(row.scheduledGrams)}</span></div>
         <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
           <label className={label}>Stove<select className={input} value={budget?.stoveId??''} onChange={e=>setBudget(row.mealEventId,{stoveId:e.target.value||undefined})}>
             <option value="">Not selected</option>{stoves.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
           </select></label>
           <label className={label}>Total water heated (L)<input className={input} type="number" min="0" max="1000" step="0.05" placeholder="Unknown" value={budget?.heatedLiters??''} onChange={e=>setBudget(row.mealEventId,{heatedLiters:numberOrNull(e.target.value,1000)})}/></label>
           <label className={label}>Manual fuel estimate (g, overrides rate)<input className={input} type="number" min="0" max="100000" step="0.1" placeholder="Use stove rate" value={budget?.manualGrams??''} onChange={e=>setBudget(row.mealEventId,{manualGrams:numberOrNull(e.target.value)})}/></label>
           <label className={label}>Total simmer duration (minutes)<input className={input} type="number" min="0" max="5000" step="1" placeholder="Not estimated" value={budget?.simmerMinutes??''} onChange={e=>setBudget(row.mealEventId,{simmerMinutes:numberOrNull(e.target.value,5000)})}/></label>
           <label className={label}>Snow melted (L, extra energy only)<input className={input} type="number" min="0" max="1000" step="0.1" placeholder="Not estimated" value={budget?.snowMeltLiters??''} onChange={e=>setBudget(row.mealEventId,{snowMeltLiters:numberOrNull(e.target.value,1000)})}/></label>
         </div>
         <p className="text-xs text-gray-500">Recorded rates are summed by activity; snow-melting fuel is additional to heating liquid water. An unknown rate leaves the total estimate unknown unless manually overridden. Day adjustments and user-defined uncertainty appear in Forecasting below.</p>
         {row.estimatedMinGrams!==null&&<p className="text-xs font-medium text-gray-700">Estimated interval: {fmt(row.estimatedMinGrams)} – {fmt(row.estimatedMaxGrams)}</p>}
         {row.waterPrepLiters!==null&&<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
           <span>Meal preparation water: {row.waterPrepLiters} L, separately recorded in Water Planning</span>
           <button type="button" className={button} onClick={()=>setBudget(row.mealEventId,{heatedLiters:row.waterPrepLiters})}>Use prep water as heating assumption</button>
         </div>}
         <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-gray-600">Linked event fulfillment: {fmt(row.fulfilledGrams)} · missing scheduled amount: {fmt(row.missingGrams)}</p>
           <button type="button" className={button} disabled={!canSchedule} title={!canSchedule?'Set known fuel demand and convert any existing daily total first':''} onClick={()=>{
             onChange(scheduleMealFuel(foodPlan,fuel,dayIds,row.mealEventId,()=>crypto.randomUUID()));
           }}><Plus className="h-3.5 w-3.5"/> Schedule missing fuel</button></div>
         {!canSchedule&&row.missingGrams!==null&&row.missingGrams>0&&scheduledDay?.gramsUsed!=null&&
           <p className="text-xs text-amber-800">A daily fuel total already exists. Convert it to an event first so this meal is not counted twice.</p>}
         {row.warnings.map((warning,i)=><p key={i} className="text-xs text-amber-800"><AlertTriangle className="mr-1 inline h-3.5 w-3.5"/>{warning}</p>)}
       </div>;
     })}</div>
     {report.warnings.map((warning,i)=><p key={i} role="status" className="text-xs text-amber-800">{warning}</p>)}
     <p className="text-xs leading-5 text-gray-500">Neither the water requirement nor the fuel estimate is a cooking instruction or a safety guarantee. Consult stove and fuel manufacturers for approved fuels, connections and operating conditions. Unlinked daily consumption and event amounts remain real ledger debits.</p>
   </div>
 </section>;
}
