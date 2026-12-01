"use client";

import { inventoryField as input, inventoryLabel as label } from "./InventoryEditorStyles";

import FormSelect from "@/components/ui/FormSelect";
import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import type { PackLine } from "@/lib/pack-analysis";
import type { Waypoint, PlannerDay } from "@/lib/trip-planner";
import { alignWaterEventsToItinerary } from "@/lib/water-itinerary";
import {
  projectWaterPlan, isFilterCapacityTracked, type WaterPlan, type WaterContainer,
  type WaterKind, type WaterTreatmentSupply, type WaterFilter,
} from "@/lib/water-system";

const format = (amount: number) => `${Number(amount.toFixed(3))} L`;
const safeNum = (raw: string, maximum = 100, minimum = 0) => {
  const value=Number(raw);
  return raw.trim()==="" || !Number.isFinite(value) ? minimum : Math.max(minimum,Math.min(maximum,value));
};
const blank = ():WaterPlan => ({startingLiters:0,countInPack:true,reserveLiters:0,containers:[],events:[]});

export default function WaterSystemSection({projection,water,onChange,days,points,gear,inventoryTarget}: {
  projection:ReturnType<typeof projectWaterPlan>;
  water:WaterPlan|undefined;onChange:(next:WaterPlan)=>void;days:readonly PlannerDay[];
  points:readonly Waypoint[];gear:readonly PackLine[];inventoryTarget:import("@/lib/inventory-workspace").InventoryTarget|null;
}) {
  const plan=water??blank();
  const targetId=inventoryTarget&&"id" in inventoryTarget?inventoryTarget.id:null;
  const targetKind=inventoryTarget?.kind;
  const dayIds=useMemo(()=>days.map(d=>d.id),[days]);
  const commit=(next:WaterPlan)=>onChange(alignWaterEventsToItinerary(next,dayIds,points));
  const report=projection;
  const containers=plan.containers??[];
  const events=plan.events??[];
  const treatmentSupplies=plan.treatmentSupplies??[];
  const supplyBalances=new Map((report.treatmentSupplyBalances??[]).map(s=>[s.id,s]));
  const filters=plan.filters??[];
  const filterBalances=new Map((report.filterBalances??[]).map(f=>[f.id,f]));
  const applyFilters=(updated:WaterFilter[])=>commit({...plan,filters:updated});
  const updateFilter=(id:string,patch:Partial<WaterFilter>)=>applyFilters(filters.map(f=>f.id===id?{...f,...patch}:f));
  const applySupplies=(updated:WaterTreatmentSupply[])=>commit({...plan,treatmentSupplies:updated});
  const updateSupply=(id:string,patch:Partial<WaterTreatmentSupply>)=>applySupplies(treatmentSupplies.map(s=>s.id===id?{...s,...patch}:s));
  const applyContainers=(updated:WaterContainer[])=>commit({...plan,containers:updated,startingLiters:Number(updated.reduce((n,c)=>n+c.startingLiters,0).toFixed(3))});
  const updateContainer=(id:string,patch:Partial<WaterContainer>)=>{
    const next=containers.map(c=>c.id===id?{...c,...patch}:c);
    applyContainers(next.map(c=>c.startingLiters>c.capacityL?{...c,startingLiters:c.capacityL}:c));
  };
  
  return <div className="space-y-4" aria-label="Water planning">
    <section aria-labelledby="water-carry-heading" className="space-y-3">
      <h4 id="water-carry-heading" className="sr-only">Water inventory settings</h4>
      {(targetKind==="container")&&<div className="space-y-3">
      {!containers.length&&<div className="rounded-lg border border-dashed border-gray-200 bg-gray-50 px-4 py-5 text-center">
        <p className="text-sm font-semibold text-gray-900">No water containers yet</p>
        <p className="mt-1 text-xs text-gray-500">Add a container in Inventory to set your carrying capacity.</p>
      </div>}
      <div className="grid gap-3">
        {containers.filter(c=>c.id===targetId).map(c=><div key={c.id} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>Container name<input className={input} maxLength={100} value={c.name} onChange={e=>updateContainer(c.id,{name:e.target.value})}/></label>
            <label className={label}>Water type<FormSelect className={input} disabled={events.some(ev=>ev.containerId===c.id||ev.targetContainerId===c.id||!!ev.allocation&&c.kind==='clean'&&containers.filter(item=>item.kind==='clean').length===1)} value={c.kind} onChange={e=>{
              const kind=e.target.value as WaterKind;
              if(events.some(ev=>ev.containerId===c.id||ev.targetContainerId===c.id||!!ev.allocation&&c.kind==='clean'&&containers.filter(item=>item.kind==='clean').length===1))return;
              updateContainer(c.id,{kind});
            }}><option value="clean">Clean</option><option value="untreated">Untreated</option></FormSelect></label>
            <label className={label}>Capacity (L)<input className={input} type="number" min="0.05" max="100" step="0.05" value={c.capacityL} onChange={e=>updateContainer(c.id,{capacityL:safeNum(e.target.value,100,0.05)})}/></label>
            <label className={label}>Starting water (L)<input className={input} type="number" min="0" max={c.capacityL} step="0.05" value={c.startingLiters} onChange={e=>updateContainer(c.id,{startingLiters:safeNum(e.target.value,c.capacityL)})}/></label>
          </div>
          <details className="group border-t border-gray-200 pt-2"><summary className="flex min-h-8 cursor-pointer list-none items-center justify-between text-xs font-medium text-gray-600 [&::-webkit-details-marker]:hidden">More options<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true"/></summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className={label}>Linked Builder gear (optional)<FormSelect className={input} value={c.linkedGearItemId??""} onChange={e=>updateContainer(c.id,{linkedGearItemId:e.target.value||undefined})}>
              <option value="">Not linked</option>{c.linkedGearItemId&&!gear.some(g=>g.id===c.linkedGearItemId)&&<option value={c.linkedGearItemId}>Removed Builder gear</option>}
              {gear.filter(g=>g.quantity>0).map(g=><option value={g.id} key={g.id}>{g.name}</option>)}
            </FormSelect></label>
            <label className={label}>Notes (optional)<input className={input} maxLength={300} placeholder="Filter, bottle markings, etc." value={c.notes??""} onChange={e=>updateContainer(c.id,{notes:e.target.value||undefined})}/></label>
          </div>
          </details>
          {events.some(e=>e.containerId===c.id||e.targetContainerId===c.id||!!e.allocation&&c.kind==='clean'&&containers.filter(item=>item.kind==='clean').length===1)&&<p className="text-xs text-gray-500">Remove linked events before changing this container&apos;s type or deleting it.</p>}
        </div>)}
      </div>
      </div>}
      {(targetKind==="treatment")&&<div className="space-y-3" aria-label="Chemical treatment supply inventory">
        <div className="grid gap-3">{treatmentSupplies.filter(s=>s.id===targetId).map(supply=><div key={supply.id} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={`${label} sm:col-span-2`}>Supply name<input className={input} maxLength={100} value={supply.name} onChange={e=>updateSupply(supply.id,{name:e.target.value})}/></label>
            <label className={label}>Starting units<input className={input} type="number" min="0" max="100000" step="1" value={supply.startingUnits} onChange={e=>updateSupply(supply.id,{startingUnits:Math.round(safeNum(e.target.value,100000))})}/></label>
            <label className={label}>Rated coverage per unit (L)<input className={input} type="number" min="0.05" max="100" step="any" placeholder="Not specified" defaultValue={supply.litersPerUnit??""} onChange={e=>{const n=e.target.valueAsNumber;updateSupply(supply.id,{litersPerUnit:Number.isFinite(n)&&n>=0.05&&n<=100?n:null});}} onBlur={e=>{const n=e.target.valueAsNumber;if(!Number.isFinite(n)||n<0.05||n>100)e.target.value="";}}/></label>
          </div>
          <p className="text-xs text-gray-500">Use the coverage specified in the product instructions. Coverage alone does not verify water safety.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>Linked Builder gear (optional)<FormSelect className={input} value={supply.linkedGearItemId??""} onChange={e=>updateSupply(supply.id,{linkedGearItemId:e.target.value||undefined})}>
              <option value="">Not linked</option>{supply.linkedGearItemId&&!gear.some(g=>g.id===supply.linkedGearItemId)&&<option value={supply.linkedGearItemId}>Removed Builder gear</option>}
              {gear.filter(g=>g.quantity>0).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
            </FormSelect></label>
            <label className={label}>Notes (optional)<input className={input} maxLength={300} value={supply.notes??""} onChange={e=>updateSupply(supply.id,{notes:e.target.value||undefined})}/></label>
          </div>
          <p className="mt-2 text-xs text-gray-600">Used: <strong>{supplyBalances.get(supply.id)?.usedUnits??0}</strong> · Remaining: <strong>{supplyBalances.get(supply.id)?.remainingUnits??supply.startingUnits}</strong> units{events.some(e=>e.treatmentSupplyId===supply.id)?" · Remove linked events before deleting supply":""}</p>
        </div>)}</div>
      </div>}
      {(targetKind==="filter")&&<div className="space-y-3" aria-label="Filter lifetime inventory">
        <div className="grid gap-3">{filters.filter(f=>f.id===targetId).map(filter=><div key={filter.id} className="space-y-3">
          <div className="grid gap-3">
            <label className={label}>Filter name<input className={input} maxLength={100} value={filter.name} onChange={e=>updateFilter(filter.id,{name:e.target.value})}/></label>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className={label}>Linked Builder gear (optional)<FormSelect className={input} value={filter.linkedGearItemId??""} onChange={e=>updateFilter(filter.id,{linkedGearItemId:e.target.value||undefined})}>
              <option value="">Not linked</option>{filter.linkedGearItemId&&!gear.some(g=>g.id===filter.linkedGearItemId)&&<option value={filter.linkedGearItemId}>Removed Builder gear</option>}
              {gear.filter(g=>g.quantity>0).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
            </FormSelect></label>
            <label className={label}>Notes (optional)<input className={input} maxLength={300} value={filter.notes??""} onChange={e=>updateFilter(filter.id,{notes:e.target.value||undefined})}/></label>
          </div>
          <div className="space-y-3 border-t border-gray-200 pt-3">
              <h4 className="sr-only">Water filter lifetime</h4>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-gray-700">Track filter capacity</span>
                <button type="button" role="switch" aria-label="Track filter capacity" aria-checked={isFilterCapacityTracked(filter)} onClick={()=>updateFilter(filter.id,{capacityTrackingEnabled:!isFilterCapacityTracked(filter)})} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800 ${isFilterCapacityTracked(filter)?'bg-green-800':'bg-gray-300'}`}><span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${isFilterCapacityTracked(filter)?'translate-x-5':'translate-x-0'}`}/></button>
              </div>
              {isFilterCapacityTracked(filter)&&<>
                <label className={label}>Remaining rated capacity (L)<input type="number" className={input} min="0" max="100000" step="0.1" value={filter.remainingCapacityLiters} onChange={e=>updateFilter(filter.id,{remainingCapacityLiters:safeNum(e.target.value,100000)})}/></label>
                <p className="text-xs text-gray-500">Zero means exhausted. Rated capacity does not verify water safety.</p>
                <p className="text-xs text-gray-600">Tracked forecast use: <strong>{format(filterBalances.get(filter.id)?.usedLiters??0)}</strong> · Recorded remaining: <strong>{format(filterBalances.get(filter.id)?.remainingLiters??filter.remainingCapacityLiters)}</strong></p>
              </>}
          </div>
          {events.some(e=>e.filterId===filter.id)&&<p className="mt-2 text-xs text-gray-500">Remove associated events before deleting.</p>}
        </div>)}</div>
      </div>}
    </section>
  </div>;
}

