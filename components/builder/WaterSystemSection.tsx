"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDownUp, Droplets, Plus, Trash2 } from "lucide-react";
import type { PackLine } from "@/lib/pack-analysis";
import type { Waypoint, PlannerDay } from "@/lib/trip-planner";
import type { MealParticipant, FoodPlan } from "@/lib/food-plan";
import { summarizeMealWater, scheduleUnallocatedMealWater } from "@/lib/water-meals";
import { auditWaterItinerary, alignWaterEventsToItinerary } from "@/lib/water-itinerary";
import { estimateWaterDemand } from "@/lib/water-demand";
import {
  projectWaterPlan, type WaterPlan, type WaterContainer,
  type WaterEvent, type WaterEventKind, type WaterKind, type WaterSourceQuality, type WaterTreatmentMethod, type WaterTreatmentSupply, type WaterFilter,
} from "@/lib/water-system";
import { reviewTreatmentGear } from "@/lib/water-advisory";

const input = "w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-700/10";
const button = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 transition-colors hover:border-green-300 hover:bg-green-50 disabled:opacity-40";
const label = "block min-w-0 space-y-1 text-xs font-semibold text-gray-700";
const format = (amount: number) => `${Number(amount.toFixed(3))} L`;
const safeNum = (raw: string, maximum = 100, minimum = 0) => {
  const value=Number(raw);
  return raw.trim()==="" || !Number.isFinite(value) ? minimum : Math.max(minimum,Math.min(maximum,value));
};
const newId = () => crypto.randomUUID();
const kinds:WaterEventKind[]=["refill","consume","treat","transfer","discard"];
const purposes=["drinking","cooking","hot-drink","cleaning","other"] as const;
const blank = ():WaterPlan => ({startingLiters:0,countInPack:true,reserveLiters:0,containers:[],events:[]});

export default function WaterSystemSection({water,onChange,days,points,gear,participants,partyCount,rateLph,foodPlan,routeRateEditor}: {
  water:WaterPlan|undefined;onChange:(next:WaterPlan)=>void;days:readonly PlannerDay[];routeRateEditor?:ReactNode;
  points:readonly Waypoint[];gear:readonly PackLine[];participants:readonly MealParticipant[];partyCount:number;rateLph:number;foodPlan:FoodPlan;
}) {
  const plan=water??blank();
  const dayIds=useMemo(()=>days.map(d=>d.id),[days]);
  const commit=(next:WaterPlan)=>onChange(alignWaterEventsToItinerary(next,dayIds,points));
  const [editing,setEditing]=useState<string|null>(null);
  const [mealWaterNotice,setMealWaterNotice]=useState("");
  const [newDay,setNewDay]=useState("");
  const report=useMemo(()=>projectWaterPlan(plan,dayIds,points),[plan,dayIds,points]);
  const demand=plan.demand??{campLPerPersonDay:0,cookingLPerPersonDay:0};
  const groupSize=participants.length||Math.max(1,Math.min(100,partyCount||1));
  const mealWater=useMemo(()=>summarizeMealWater(foodPlan,report,dayIds),[foodPlan,report,dayIds]);
  const mealDayQuantities=useMemo(()=>new Map(mealWater.days.filter(d=>d.quantifiedMeals>0).map(d=>[d.dayId,d.plannedLiters])),[mealWater]);
  const demandReport=useMemo(()=>estimateWaterDemand(days,plan,report,groupSize,rateLph,mealDayQuantities),[days,plan,report,groupSize,rateLph,mealDayQuantities]);
  const itineraryAudit=useMemo(()=>auditWaterItinerary(plan,dayIds,points),[plan,dayIds,points]);
  useEffect(()=>{
    if(itineraryAudit.reorderedCount>0)onChange(alignWaterEventsToItinerary(plan,dayIds,points));
  },[itineraryAudit.reorderedCount,plan,dayIds,points,onChange]);
  const balances=new Map((report.eventBalances??[]).map(e=>[e.id,e]));
  const containers=plan.containers??[];
  const events=plan.events??[];
  const treatmentSupplies=plan.treatmentSupplies??[];
  const supplyBalances=new Map((report.treatmentSupplyBalances??[]).map(s=>[s.id,s]));
  const filters=plan.filters??[];
  const filterBalances=new Map((report.filterBalances??[]).map(f=>[f.id,f]));
  const gearIssues=useMemo(()=>reviewTreatmentGear(plan,gear),[plan,gear]);
  const applyFilters=(updated:WaterFilter[])=>commit({...plan,filters:updated});
  const updateFilter=(id:string,patch:Partial<WaterFilter>)=>applyFilters(filters.map(f=>f.id===id?{...f,...patch}:f));
  const applySupplies=(updated:WaterTreatmentSupply[])=>commit({...plan,treatmentSupplies:updated});
  const updateSupply=(id:string,patch:Partial<WaterTreatmentSupply>)=>applySupplies(treatmentSupplies.map(s=>s.id===id?{...s,...patch}:s));
  const dayNames=new Map(days.map((d,i)=>[d.id,`Day ${i+1}`]));
  const waterStops=points.filter(p=>p.kind==="water" && p.dayId && dayNames.has(p.dayId));
  const capacity=report.capacityLiters;
  const starting=plan.startingLiters;
  const displayDay=newDay && dayNames.has(newDay)?newDay:days[0]?.id??"";
  const scheduledRefillStops=new Set(events.filter(e=>e.kind==="refill"&&!!e.waypointId).map(e=>e.waypointId));
  const knownDemand=demandReport.days.filter(d=>d.estimatedLiters!==null);
  const totalKnownDemand=knownDemand.reduce((sum,d)=>sum+(d.estimatedLiters??0),0);
  const sortedEvents=[...events].sort((a,b)=>(dayIds.indexOf(a.dayId)-dayIds.indexOf(b.dayId)) || a.position-b.position || a.id.localeCompare(b.id));
  const active=events.find(e=>e.id===editing);
  const changeDemand=(patch:Partial<NonNullable<WaterPlan["demand"]>>)=>commit({...plan,demand:{...demand,...patch}});
  function moveEvent(id:string,direction:-1|1){
    const target=events.find(e=>e.id===id);
    if(!target)return;
    const ordered=[...events.filter(e=>e.dayId===target.dayId)].sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id));
    const from=ordered.findIndex(e=>e.id===id), to=from+direction;
    if(from<0||to<0||to>=ordered.length)return;
    [ordered[from],ordered[to]]=[ordered[to],ordered[from]];
    const positions=new Map(ordered.map((e,i)=>[e.id,i+1]));
    commit({...plan,events:events.map(e=>positions.has(e.id)?{...e,position:positions.get(e.id)!}:e)});
  }
  const applyContainers=(updated:WaterContainer[])=>commit({...plan,containers:updated,startingLiters:Number(updated.reduce((n,c)=>n+c.startingLiters,0).toFixed(3))});
  const updateContainer=(id:string,patch:Partial<WaterContainer>)=>{
    const next=containers.map(c=>c.id===id?{...c,...patch}:c);
    applyContainers(next.map(c=>c.startingLiters>c.capacityL?{...c,startingLiters:c.capacityL}:c));
  };
  const updateEvent=(id:string,patch:Partial<WaterEvent>)=>commit({...plan,events:events.map(e=>e.id===id?{...e,...patch}:e)});
  function createEvent(kind:WaterEventKind, at?:{dayId:string;waypointId:string}){
    const targetDay=at?.dayId??displayDay;
    if(!targetDay||!dayNames.has(targetDay)||!containers.length||events.length>=2000)return;
    const clean=containers.find(c=>c.kind==="clean");
    const dirty=containers.find(c=>c.kind==="untreated");
    if(kind==="consume"&&!clean)return;
    const source=(kind==="treat"?dirty:kind==="consume"?clean:containers[0])??containers[0];
    const target=(kind==="treat"?clean:containers.find(c=>c.id!==source.id&&c.kind===source.kind));
    if((kind==="treat"||kind==="transfer")&&!target)return;
    const nextPosition=Math.min(9999,Math.max(0,...events.filter(e=>e.dayId===targetDay).map(e=>e.position))+10);
    const item:WaterEvent={id:newId(),dayId:targetDay,position:nextPosition,kind,liters:0.25,containerId:source.id,
      ...(target&&(kind==="treat"||kind==="transfer")?{targetContainerId:target.id}:{}),
      ...(kind==="consume"?{purpose:"drinking" as const}:{}),
      ...(kind==="refill"?{sourceQuality:source.kind==="clean"?"unknown" as const:"untreated" as const}:{}),
    };
    commit({...plan,events:[...events,{...item,...(at?{waypointId:at.waypointId}:{})}]});setNewDay(targetDay);setEditing(item.id);
  }
  function changeKind(event:WaterEvent,kind:WaterEventKind){
    const clean=containers.find(c=>c.kind==="clean");
    const dirty=containers.find(c=>c.kind==="untreated");
    const from=kind==="consume"?clean:kind==="treat"?dirty:containers.find(c=>c.id===event.containerId)??containers[0];
    if(!from)return;
    const to=kind==="treat"?clean:kind==="transfer"?containers.find(c=>c.kind===from.kind&&c.id!==from.id):undefined;
    if((kind==="transfer"||kind==="treat")&&!to)return;
    const replacement:WaterEvent={id:event.id,dayId:event.dayId,position:event.position,kind,liters:event.liters,containerId:from.id,
      ...(to?{targetContainerId:to.id}:{}),
      ...(kind==="consume"?{purpose:"drinking"}:{}),
      ...(kind==="refill"?{sourceQuality:from.kind==="clean"?"unknown":"untreated"}:{}),
    };
    commit({...plan,events:events.map(e=>e.id===event.id?replacement:e)});
  }
  const availableTargets=(event:WaterEvent)=>{
    const from=containers.find(c=>c.id===event.containerId);
    return containers.filter(c=>c.id!==event.containerId&&(event.kind==="treat"?from?.kind==="untreated"&&c.kind==="clean":c.kind===from?.kind));
  };
  const card="rounded-lg border border-gray-200 bg-gray-50/60 p-3 sm:p-4";
  return <div className="space-y-4" aria-label="Water planning">
    <section aria-labelledby="water-overview-title" className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="mb-3"><h4 id="water-overview-title" className="text-base font-bold text-gray-950">Overview</h4><p className="mt-1 text-xs text-gray-500">Your current loadout and estimated water needs.</p></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={card}><p className="text-xs font-medium text-gray-500">Starting water</p><p className="mt-1 text-xl font-semibold tabular-nums text-gray-950">{format(starting)}</p></div>
        <div className={card}><p className="text-xs font-medium text-gray-500">Total capacity</p><p className="mt-1 text-xl font-semibold tabular-nums text-gray-950">{capacity===null?"Not configured":format(capacity)}</p></div>
        <div className={card}><p className="text-xs font-medium text-gray-500">Estimated trip demand</p><p className="mt-1 text-xl font-semibold tabular-nums text-gray-950">{!knownDemand.length?"Not estimated":format(totalKnownDemand)}</p></div>
      </div>
      {demandReport.unknownDays>0&&<p role="status" className="mt-3 text-xs text-amber-800">Water demand cannot be fully estimated: {demandReport.unknownDays} day(s) have no usable hiking duration.</p>}
      <p className="mt-2 text-xs text-gray-500">Estimated demand is separate from recorded usage. A zero recorded-event shortfall does not mean the route is covered.</p>
    </section>
    <section aria-labelledby="water-carry-heading" className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 space-y-4">
      <div><h4 id="water-carry-heading" className="text-base font-bold text-gray-950">Carrying &amp; treatment</h4><p className="mt-1 text-xs text-gray-500">Add bottles and bladders; treatment equipment is optional.</p></div>
      <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
        <div><h4 className="text-sm font-bold text-gray-950">Containers</h4><p className="mt-1 text-xs text-gray-500">Clean and untreated water are tracked separately. Containers may reference existing Builder gear; their empty weight remains in Builder.</p></div>
        <button type="button" className={button} disabled={containers.length>=24} onClick={()=>applyContainers([...containers,{id:newId(),name:`Container ${containers.length+1}`,capacityL:1,startingLiters:0,kind:"clean"}])}><Plus className="h-3.5 w-3.5"/>Add container</button>
      </div>
      {!containers.length&&<p className="text-xs text-amber-800">Add at least one container before scheduling water.</p>}
      <div className="grid gap-3">
        {containers.map(c=><div key={c.id} className={card}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_7rem_7rem_auto]">
            <label className={label}>Container name<input className={input} maxLength={100} value={c.name} onChange={e=>updateContainer(c.id,{name:e.target.value})}/></label>
            <label className={label}>Water type<select className={input} value={c.kind} onChange={e=>{
              const kind=e.target.value as WaterKind;
              if(events.some(ev=>ev.containerId===c.id||ev.targetContainerId===c.id))return;
              updateContainer(c.id,{kind});
            }}><option value="clean">Clean</option><option value="untreated">Untreated</option></select></label>
            <label className={label}>Capacity (L)<input className={input} type="number" min="0.05" max="100" step="0.05" value={c.capacityL} onChange={e=>updateContainer(c.id,{capacityL:safeNum(e.target.value,100,0.05)})}/></label>
            <label className={label}>At start (L)<input className={input} type="number" min="0" max={c.capacityL} step="0.05" value={c.startingLiters} onChange={e=>updateContainer(c.id,{startingLiters:safeNum(e.target.value,c.capacityL)})}/></label>
            <button type="button" className="self-end rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-30" disabled={events.some(e=>e.containerId===c.id||e.targetContainerId===c.id)} aria-label={`Remove ${c.name}`} onClick={()=>applyContainers(containers.filter(x=>x.id!==c.id))}><Trash2 className="h-4 w-4"/></button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className={label}>Linked Builder equipment (optional)<select className={input} value={c.linkedGearItemId??""} onChange={e=>updateContainer(c.id,{linkedGearItemId:e.target.value||undefined})}>
              <option value="">Not linked</option>{c.linkedGearItemId&&!gear.some(g=>g.id===c.linkedGearItemId)&&<option value={c.linkedGearItemId}>Removed Builder gear</option>}
              {gear.filter(g=>g.quantity>0).map(g=><option value={g.id} key={g.id}>{g.name}</option>)}
            </select></label>
            <label className={label}>Notes<input className={input} maxLength={300} placeholder="Filter, bottle markings, etc." value={c.notes??""} onChange={e=>updateContainer(c.id,{notes:e.target.value||undefined})}/></label>
          </div>
          {events.some(e=>e.containerId===c.id||e.targetContainerId===c.id)&&<p className="mt-2 text-xs text-gray-500">Remove associated events before changing this container type or deleting it.</p>}
        </div>)}
      </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={label}>Clean water reserve (L)<input className={input} type="number" min="0" max="100" step="0.25" value={plan.reserveLiters??0} onChange={e=>commit({...plan,reserveLiters:safeNum(e.target.value)})}/></label>
        <div className="sm:col-span-2 self-end text-xs text-gray-500">Reserve warnings compare clean water remaining at the end of each day. They are planning alerts, not guarantees about access or safety.</div>
      </div>
      </div>
      <details className="rounded-lg border border-gray-200 bg-gray-50/50 p-3 sm:p-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-gray-900">Treatment equipment <span className="text-xs font-normal text-gray-500">Optional · {treatmentSupplies.length} chemical supplies · {filters.length} filters</span></summary>
        <div className="mt-4 space-y-4">
      <div className="border-t border-gray-100 pt-4 space-y-3" aria-label="Chemical treatment supply inventory">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="text-sm font-bold text-gray-950">Chemical treatment supplies</h4>
          <p className="mt-1 text-xs text-gray-500">Optional finite tablet inventory for chemical-treatment events. Enter product-specific litres covered per unit from its instructions; do not infer effectiveness from this estimate.</p></div>
          <button type="button" className={button} disabled={treatmentSupplies.length>=30} onClick={()=>applySupplies([...treatmentSupplies,{id:newId(),name:`Treatment tablets ${treatmentSupplies.length+1}`,startingUnits:10,litersPerUnit:1}])}><Plus className="h-3.5 w-3.5"/>Add supply</button>
        </div>
        <div className="grid gap-3">{treatmentSupplies.map(supply=><div key={supply.id} className={card}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_7rem_7rem_auto]">
            <label className={label}>Supply name<input className={input} maxLength={100} value={supply.name} onChange={e=>updateSupply(supply.id,{name:e.target.value})}/></label>
            <label className={label}>Starting units<input className={input} type="number" min="0" max="100000" step="1" value={supply.startingUnits} onChange={e=>updateSupply(supply.id,{startingUnits:Math.round(safeNum(e.target.value,100000))})}/></label>
            <label className={label}>L per unit<input className={input} type="number" min="0.05" max="100" step="0.05" value={supply.litersPerUnit} onChange={e=>updateSupply(supply.id,{litersPerUnit:safeNum(e.target.value,100,0.05)})}/></label>
            <button type="button" aria-label={`Remove ${supply.name}`} className="self-end rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-30" disabled={events.some(e=>e.treatmentSupplyId===supply.id)} onClick={()=>applySupplies(treatmentSupplies.filter(s=>s.id!==supply.id))}><Trash2 className="h-4 w-4"/></button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className={label}>Linked Builder gear (optional)<select className={input} value={supply.linkedGearItemId??""} onChange={e=>updateSupply(supply.id,{linkedGearItemId:e.target.value||undefined})}>
              <option value="">Not linked</option>{supply.linkedGearItemId&&!gear.some(g=>g.id===supply.linkedGearItemId)&&<option value={supply.linkedGearItemId}>Removed Builder gear</option>}
              {gear.filter(g=>g.quantity>0).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
            </select></label>
            <label className={label}>Notes<input className={input} maxLength={300} value={supply.notes??""} onChange={e=>updateSupply(supply.id,{notes:e.target.value||undefined})}/></label>
          </div>
          <p className="mt-2 text-xs text-gray-600">Used: <strong>{supplyBalances.get(supply.id)?.usedUnits??0}</strong> · Remaining: <strong>{supplyBalances.get(supply.id)?.remainingUnits??supply.startingUnits}</strong> units{events.some(e=>e.treatmentSupplyId===supply.id)?" · Remove linked events before deleting supply":""}</p>
        </div>)}</div>
      </div>
      <div className="border-t border-gray-100 pt-4 space-y-3" aria-label="Filter lifetime inventory">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="text-sm font-bold text-gray-950">Water filter lifetime</h4>
          <p className="mt-1 text-xs text-gray-500">Optional remaining manufacturer-rated filtering volume. Enter the rated capacity remaining yourself; this does not assess performance, condition, or water safety.</p></div>
          <button type="button" className={button} disabled={filters.length>=24} onClick={()=>applyFilters([...filters,{id:newId(),name:`Water filter ${filters.length+1}`,remainingCapacityLiters:100}])}><Plus className="h-3.5 w-3.5"/>Add filter</button>
        </div>
        <div className="grid gap-3">{filters.map(filter=><div key={filter.id} className={card}>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]">
            <label className={label}>Filter name<input className={input} maxLength={100} value={filter.name} onChange={e=>updateFilter(filter.id,{name:e.target.value})}/></label>
            <label className={label}>Rated capacity remaining at trip start (L)<input type="number" className={input} min="0" max="100000" step="0.1" value={filter.remainingCapacityLiters} onChange={e=>updateFilter(filter.id,{remainingCapacityLiters:safeNum(e.target.value,100000)})}/></label>
            <button type="button" aria-label={`Remove ${filter.name}`} className="self-end rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-30" disabled={events.some(e=>e.filterId===filter.id)} onClick={()=>applyFilters(filters.filter(f=>f.id!==filter.id))}><Trash2 className="h-4 w-4"/></button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className={label}>Linked Builder gear (optional)<select className={input} value={filter.linkedGearItemId??""} onChange={e=>updateFilter(filter.id,{linkedGearItemId:e.target.value||undefined})}>
              <option value="">Not linked</option>{filter.linkedGearItemId&&!gear.some(g=>g.id===filter.linkedGearItemId)&&<option value={filter.linkedGearItemId}>Removed Builder gear</option>}
              {gear.filter(g=>g.quantity>0).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
            </select></label>
            <label className={label}>Notes<input className={input} maxLength={300} value={filter.notes??""} onChange={e=>updateFilter(filter.id,{notes:e.target.value||undefined})}/></label>
          </div>
          <p className="mt-2 text-xs text-gray-600">Forecast use: <strong>{format(filterBalances.get(filter.id)?.usedLiters??0)}</strong> · Remaining: <strong>{format(filterBalances.get(filter.id)?.remainingLiters??filter.remainingCapacityLiters)}</strong>{events.some(e=>e.filterId===filter.id)?" · Remove associated events before deleting":""}</p>
        </div>)}</div>
        {!!gearIssues.length&&<div className="space-y-1">{gearIssues.map((issue,i)=><p key={`${issue.eventId}:${i}`} className="flex gap-2 text-xs text-amber-800"><AlertTriangle className="h-3.5 w-3.5 shrink-0"/>Event {issue.eventId.slice(0,8)}: {issue.message}</p>)}</div>}
      </div>
        </div>
      </details>
      <details className="text-xs text-gray-500"><summary className="cursor-pointer font-medium">Pack weight accounting</summary>
        <label className="mt-3 flex items-center gap-2 text-xs text-gray-700"><input type="checkbox" checked={plan.countInPack} onChange={e=>commit({...plan,countInPack:e.target.checked})} className="accent-green-800"/>Include water contents in pack mass</label>
        <p className="mt-1">Leave on unless the water contents are already included as another Builder consumable. Empty containers are counted in Builder separately.</p>
      </details>
    </section>
    <section aria-labelledby="water-requirements-heading" className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 space-y-4">
      <div><h4 id="water-requirements-heading" className="text-base font-bold text-gray-950">Water requirements</h4><p className="mt-1 text-xs text-gray-500">Estimate drinking, cooking and camp water before scheduling refills.</p></div>
      {routeRateEditor}
      <div className="space-y-3" aria-label="Water demand estimation">
        <div><h4 className="text-sm font-bold text-gray-950">Expected water needs</h4><p className="mt-1 text-xs text-gray-500">Advisory estimates only. Uses saved route usage setting ({rateLph} L/hour/person), each day&apos;s planned hiking duration, and {groupSize} participant(s). These are estimates, not automatic consumption events.</p></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Other camp water / person / day (L)<input type="number" className={input} min="0" max="20" step="0.1" value={demand.campLPerPersonDay} onChange={e=>changeDemand({campLPerPersonDay:safeNum(e.target.value,20)})}/></label>
          <label className={label}>Cooking water / person / day (L)<input type="number" className={input} min="0" max="20" step="0.1" value={demand.cookingLPerPersonDay} onChange={e=>changeDemand({cookingLPerPersonDay:safeNum(e.target.value,20)})}/></label>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {demandReport.days.map((day,i)=><div key={day.dayId} className="rounded-lg border border-gray-200 bg-gray-50/50 p-3">
            <div className="flex items-start justify-between gap-2"><p className="text-sm font-semibold text-gray-900">Day {i+1}</p><span className="text-xs text-gray-500">{day.hours===null?"Duration unknown":`${day.hours} h hiking`}</span></div>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs">
              <span>Expected: <strong>{day.estimatedLiters===null?"Unknown":format(day.estimatedLiters)}</strong></span>
              <span>Scheduled: <strong>{format(day.scheduledLiters)}</strong></span>
            </div>
            {day.differenceLiters!==null&&day.differenceLiters>0&&<p className="mt-2 text-xs text-amber-800">{format(day.differenceLiters)} estimated use not yet scheduled. This is not a recorded supply shortage.</p>}
            {day.hours===null&&<p className="mt-2 text-xs text-amber-800">Set this day&apos;s hiking duration to estimate demand.</p>}
          </div>)}
          {!demandReport.days.length&&<p className="text-xs text-gray-500">Add trip days in the itinerary to estimate water use.</p>}
        </div>
        <p className="text-xs text-gray-500">Unscheduled demand is not a recorded shortage: quantities depend on your personal requirements, exertion and conditions. A day without duration remains unknown rather than assuming zero demand. Use the route water settings to change the hourly assumption.</p>
      </div>
      <details className="rounded-lg border border-gray-200 p-3 space-y-3" aria-label="Meal water reconciliation">
        <summary className="cursor-pointer text-xs font-semibold text-gray-800">Cooking water breakdown · {format(mealWater.days.reduce((n,d)=>n+d.plannedLiters,0))} from quantified meals</summary>
        <div className="mt-3 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3"><h4 className="text-sm font-bold text-gray-950">Meal preparation water</h4>
          <button type="button" className={button} disabled={!containers.some(c=>c.kind==="clean")||!mealWater.days.some(d=>d.unscheduledLiters>=0.001)} onClick={()=>{
            try { const next=scheduleUnallocatedMealWater(foodPlan,report,dayIds,newId);if(next.water){commit(next.water);setMealWaterNotice("Added scheduled cooking-water events. Review event order and container contents before saving.");} }
            catch(error){setMealWaterNotice(error instanceof Error?error.message:"Could not schedule meal water.");}
          }}><Plus className="h-3.5 w-3.5"/>Schedule missing meal water</button></div>
        {mealWaterNotice&&<p role="status" className="text-xs font-semibold text-green-800">{mealWaterNotice}</p>}<p className="text-xs text-gray-500">Based on the active meal scenario and quantities entered in Meal Planning. Water is deducted only by recorded water-use events with purpose Cooking. Meal quantities replace the general cooking allowance in the daily estimate for days with quantified meals.</p>
        <div className="overflow-x-auto rounded-lg border border-gray-200"><table className="w-full text-left text-xs"><thead className="bg-gray-50 text-gray-600"><tr>{["Day","Quantified meal need","Cooking water scheduled","Actually fulfilled","Still to schedule","Unquantified meals"].map(h=><th key={h} className="px-3 py-2">{h}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{mealWater.days.map((d,i)=><tr key={d.dayId}><th className="px-3 py-2">Day {i+1}</th><td className="px-3 py-2">{format(d.plannedLiters)}</td><td className="px-3 py-2">{format(d.scheduledLiters)}</td><td className="px-3 py-2">{format(d.fulfilledLiters)}</td><td className={`px-3 py-2 ${d.unscheduledLiters>0?"font-semibold text-amber-800":""}`}>{format(d.unscheduledLiters)}</td><td className={`px-3 py-2 ${d.unquantifiedMeals>0?"text-amber-800":""}`}>{d.unquantifiedMeals}</td></tr>)}</tbody></table></div>
        <p className="text-xs text-gray-500">A scheduled but unfulfilled cooking event is not sufficient water. Drinking and treatment remain separate. Unknown meal requirements are never assumed to be zero.</p>
        </div>
      </details>
    </section>
    <section aria-labelledby="water-schedule-heading" className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 space-y-4">
      <div><h4 id="water-schedule-heading" className="text-base font-bold text-gray-950">Water schedule</h4><p className="mt-1 text-xs text-gray-500">Choose a trip day, then add or edit refills and water events.</p></div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="text-sm font-bold text-gray-950">Planned water events</h4><p className="mt-1 text-xs text-gray-500">Add refills and usage on the selected day. Linked events follow itinerary order.</p></div>
          <div className="flex flex-wrap items-center gap-2"><select aria-label="New event day" value={displayDay} className={`${input} !w-auto`} disabled={!days.length} onChange={e=>setNewDay(e.target.value)}>{days.map((d,i)=><option key={d.id} value={d.id}>Day {i+1}</option>)}</select>
            <button type="button" className={button} disabled={!displayDay||!containers.some(c=>c.kind==="clean")} onClick={()=>createEvent("consume")}><Plus className="h-3.5 w-3.5"/>Use water</button>
            <button type="button" className={button} disabled={!displayDay||!containers.length} onClick={()=>createEvent("refill")}><Droplets className="h-3.5 w-3.5"/>Refill</button>
          </div>
        </div>
        <details className="mt-3 rounded-lg border border-gray-200 p-3"><summary className="cursor-pointer text-xs font-semibold text-gray-800">Additional event types</summary>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={button} disabled={!containers.some(c=>c.kind==="untreated")||!containers.some(c=>c.kind==="clean")} onClick={()=>createEvent("treat")}>Add treatment transfer</button>
          <button type="button" className={button} disabled={!containers.some(c=>containers.some(d=>d.id!==c.id&&d.kind===c.kind))} onClick={()=>createEvent("transfer")}><ArrowDownUp className="h-3.5 w-3.5"/>Transfer</button>
          <button type="button" className={button} disabled={!containers.length||!displayDay} onClick={()=>createEvent("discard")}>Discard</button>
        </div>
      </details>
      {waterStops.some(p=>p.dayId===displayDay)&&<div className="rounded-lg border border-gray-200 p-3 space-y-2">
        <h5 className="text-xs font-bold text-gray-900">Mapped water stops on this day</h5>
        {waterStops.filter(p=>p.dayId===displayDay).map(stop=><div key={stop.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2">
          <div className="min-w-0"><p className="text-xs font-semibold text-gray-900">{stop.name}</p><p className="text-xs text-gray-500">{stop.resource?.waterReliability??"Unknown reliability"} · {stop.resource?.refillConfirmed?"Marked confirmed":"Unconfirmed"}</p></div>
          {scheduledRefillStops.has(stop.id)?<span className="text-xs font-semibold text-green-800">Refill scheduled</span>:<button type="button" className={button} disabled={!containers.length} onClick={()=>createEvent("refill",{dayId:stop.dayId!,waypointId:stop.id})}><Plus className="h-3.5 w-3.5"/>Plan refill</button>}
        </div>)}
        <p className="text-xs text-gray-500">Mapped stops are only possible sources. Planning a refill does not verify water availability or quality.</p>
      </div>}
        <div className="mt-4 space-y-2" role="list" aria-label="Scheduled water events on selected day">
          {sortedEvents.filter(event=>event.dayId===displayDay).map(event=>{
            const balance=balances.get(event.id);
            const linkedStop=points.find(stop=>stop.id===event.waypointId);
            const siblings=sortedEvents.filter(e=>e.dayId===event.dayId);
            return <div role="listitem" key={event.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50/50 p-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-semibold capitalize text-gray-950">{event.kind}{event.purpose?` · ${event.purpose}`:""} · {format(event.liters)}</p>
                <p className="text-xs text-gray-600">{containers.find(c=>c.id===event.containerId)?.name??"Missing container"}{linkedStop?` · ${linkedStop.name}`:""}</p>
                <p className="text-xs text-gray-500">{format(balance?.fulfilledLiters??0)} fulfilled · {format(balance?.cleanAfterLiters??0)} clean after</p>
                {(balance?.shortfallLiters??0)>0&&<p className="text-xs font-semibold text-amber-800">{format(balance!.shortfallLiters)} short in the event ledger</p>}
                {(balance?.overflowLiters??0)>0&&<p className="text-xs font-semibold text-amber-800">{format(balance!.overflowLiters)} overflow</p>}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" className={button} aria-label={`Move ${event.kind} earlier`} disabled={!!event.waypointId||siblings[0]?.id===event.id} onClick={()=>moveEvent(event.id,-1)}>↑</button>
                <button type="button" className={button} aria-label={`Move ${event.kind} later`} disabled={!!event.waypointId||siblings.at(-1)?.id===event.id} onClick={()=>moveEvent(event.id,1)}>↓</button>
                <button type="button" className={button} onClick={()=>setEditing(editing===event.id?null:event.id)}>{editing===event.id?"Close":"Edit"}</button>
              </div>
            </div>;
          })}
          {!sortedEvents.some(event=>event.dayId===displayDay)&&<p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-xs text-gray-500">No water events on this day. Add a refill or usage event above.</p>}
        </div>
        {active?.dayId===displayDay&&<div className={`mt-3 ${card}`} aria-label="Edit water event">
          <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="text-xs font-bold text-gray-950">Edit water event</h5><button type="button" className={`${button} text-red-700`} onClick={()=>{commit({...plan,events:events.filter(e=>e.id!==active.id)});setEditing(null);}}><Trash2 className="h-3.5 w-3.5"/>Remove event</button></div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className={label}>Day<select className={input} value={active.dayId} onChange={e=>{setNewDay(e.target.value);updateEvent(active.id,{dayId:e.target.value,waypointId:undefined});}}>{days.map((d,i)=><option value={d.id} key={d.id}>Day {i+1}</option>)}</select></label>
            <label className={label}>Order within day<input className={input} type="number" min="0" max="9999" step="1" value={active.position} onChange={e=>updateEvent(active.id,{position:Math.round(safeNum(e.target.value,9999))})}/></label>
            <label className={label}>Event<select className={input} value={active.kind} onChange={e=>changeKind(active,e.target.value as WaterEventKind)}>{kinds.map(k=><option key={k} value={k}>{k[0].toUpperCase()+k.slice(1)}</option>)}</select></label>
            <label className={label}>Litres<input className={input} type="number" min="0.001" max="100" step="0.05" value={active.liters} onChange={e=>updateEvent(active.id,{liters:safeNum(e.target.value,100,0.001)})}/></label>
            <label className={label}>{active.kind==="refill"?"Fill container":"Source container"}<select className={input} value={active.containerId} onChange={e=>{
              const selected=containers.find(c=>c.id===e.target.value);
              const targets=containers.filter(c=>c.id!==e.target.value&&(active.kind==="treat"?selected?.kind==="untreated"&&c.kind==="clean":c.kind===selected?.kind));
              updateEvent(active.id,{containerId:e.target.value,...(["treat","transfer"].includes(active.kind)?{targetContainerId:targets[0]?.id}:{}) , ...(active.kind==="refill"?{sourceQuality:selected?.kind==="untreated"?"untreated":"unknown"}:{})});
            }}>{containers.filter(c=>active.kind!=="consume"||c.kind==="clean").filter(c=>active.kind!=="treat"||c.kind==="untreated").map(c=><option key={c.id} value={c.id}>{c.name} ({c.kind})</option>)}</select></label>
            {(active.kind==="transfer"||active.kind==="treat")&&<label className={label}>Destination container<select className={input} value={active.targetContainerId??""} onChange={e=>updateEvent(active.id,{targetContainerId:e.target.value})}>{availableTargets(active).map(c=><option key={c.id} value={c.id}>{c.name} ({c.kind})</option>)}</select></label>}
            {active.kind==="refill"&&<>
              <label className={label}>Source status<select className={input} value={active.sourceQuality??"unknown"} onChange={e=>updateEvent(active.id,{sourceQuality:e.target.value as WaterSourceQuality})}>
                <option value="unknown">Unknown / unverified</option>{containers.find(c=>c.id===active.containerId)?.kind==="untreated"&&<option value="untreated">Untreated source</option>}
                {containers.find(c=>c.id===active.containerId)?.kind==="clean"&&<option value="verified-potable">Confirmed potable (manual)</option>}
              </select></label>
              <label className={label}>Mapped water stop<select className={input} value={active.waypointId??""} onChange={e=>updateEvent(active.id,{waypointId:e.target.value||undefined})}><option value="">Not mapped</option>{waterStops.filter(p=>p.dayId===active.dayId).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            </>}
            {active.kind==="treat"&&<>
              <label className={label}>Treatment method<select className={input} value={active.treatmentMethod??""} onChange={e=>updateEvent(active.id,{treatmentMethod:(e.target.value||undefined) as WaterTreatmentMethod|undefined,...(!e.target.value?{treatmentGearItemId:undefined}:{}),...(e.target.value!=="chemical"?{treatmentSupplyId:undefined}:{}),...(e.target.value!=="filter"?{filterId:undefined}:{})})}>
                <option value="">Not specified</option><option value="filter">Filter</option><option value="chemical">Chemical</option><option value="boil">Boil</option><option value="uv">UV</option><option value="other">Other</option>
              </select></label>
              <label className={label}>Treatment equipment<select className={input} value={active.treatmentGearItemId??""} onChange={e=>updateEvent(active.id,{treatmentGearItemId:e.target.value||undefined})} disabled={!active.treatmentMethod}>
                <option value="">Not linked</option>{active.treatmentGearItemId&&!gear.some(g=>g.id===active.treatmentGearItemId)&&<option value={active.treatmentGearItemId}>Removed Builder gear</option>}
                {gear.filter(g=>g.quantity>0).map(g=><option value={g.id} key={g.id}>{g.name}</option>)}
              </select></label>
              <label className={label}>Planned wait (min)<input className={input} type="number" min="0" max="1440" step="1" value={active.treatmentWaitMinutes??0} onChange={e=>updateEvent(active.id,{treatmentWaitMinutes:Math.round(safeNum(e.target.value,1440))})}/></label>
              {active.treatmentMethod==="filter"&&<label className={label}>Filter lifetime record<select className={input} value={active.filterId??""} onChange={e=>updateEvent(active.id,{filterId:e.target.value||undefined})}>
                <option value="">Untracked filter lifetime</option>{filters.map(f=><option key={f.id} value={f.id}>{f.name} ({format(filterBalances.get(f.id)?.remainingLiters??f.remainingCapacityLiters)} at trip end)</option>)}
              </select></label>}
              {active.treatmentMethod==="chemical"&&<label className={label}>Treatment supply<select className={input} value={active.treatmentSupplyId??""} onChange={e=>updateEvent(active.id,{treatmentSupplyId:e.target.value||undefined})}>
                <option value="">Untracked supply</option>{treatmentSupplies.map(s=><option key={s.id} value={s.id}>{s.name} ({supplyBalances.get(s.id)?.remainingUnits??s.startingUnits} left at trip end)</option>)}
              </select></label>}
            </>}
            {active.kind==="consume"&&<>
              <label className={label}>Purpose<select className={input} value={active.purpose??"drinking"} onChange={e=>updateEvent(active.id,{purpose:e.target.value as WaterEvent["purpose"]})}>{purposes.map(p=><option key={p} value={p}>{p}</option>)}</select></label>
              <label className={label}>Participant<select className={input} value={active.participantId??""} onChange={e=>updateEvent(active.id,{participantId:e.target.value||undefined})}><option value="">Shared / not specified</option>{participants.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            </>}
            {active.kind!=="refill"&&<label className={label}>Itinerary stop (optional)<select className={input} value={active.waypointId??""} onChange={e=>updateEvent(active.id,{waypointId:e.target.value||undefined})}><option value="">Not linked / between stops</option>{points.filter(p=>p.dayId===active.dayId).map(p=><option key={p.id} value={p.id}>{p.name}{p.time?` · ${p.time}`:""}</option>)}</select></label>}
            <label className={`${label} sm:col-span-2 lg:col-span-3`}>Notes<input className={input} maxLength={400} value={active.note??""} placeholder="Water treatment, timing or source confirmation notes" onChange={e=>updateEvent(active.id,{note:e.target.value||undefined})}/></label>
          </div>
          {active.kind==="refill"&&<p className="mt-3 flex items-start gap-2 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0"/>A mapped stream or an unverified source is not proof of potable water. Set source status deliberately and plan treatment separately.</p>}
          {active.kind==="treat"&&<p className="mt-3 text-xs text-gray-500">This transfer assumes treatment was effective. Follow the equipment instructions and verify source suitability. Linked tablets and filter records deduct finite manufacturer-entered capacities. Unlinked filter life and boiling fuel are not tracked. Planned transfers never verify potability.</p>}
          {!!balances.get(active.id)?.warnings.length&&<ul className="mt-3 list-disc pl-5 text-xs text-amber-800">{balances.get(active.id)!.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>}
          {!!active.treatmentGearItemId&&!gear.some(g=>g.id===active.treatmentGearItemId)&&<p className="mt-2 text-xs font-semibold text-amber-800">Linked treatment equipment is missing from Builder.</p>}
        </div>}
      </div>
      {itineraryAudit.warnings.filter(w=>!w.includes("linked event position(s)")).map((warning,i)=><p role="status" key={i} className="text-xs text-amber-800">{warning}</p>)}
    </section>
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 sm:p-4" aria-label="Water outlook preview">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-bold text-gray-950">Water outlook</p><span className="text-xs text-gray-500">Full water analysis is in Forecast</span></div>
      <p className="mt-2 text-xs text-gray-700">Recorded event shortfall: <strong>{format(report.totalShortfallLiters)}</strong>. {demandReport.unknownDays?`${demandReport.unknownDays} day(s) lack demand estimates.`:"Compare this ledger with estimated needs before relying on it."}</p>
      {!!report.warnings.length&&<p className="mt-1 text-xs text-amber-800">{report.warnings.length} water planning warning(s) in Forecast.</p>}
    </div>
  </div>;
}

