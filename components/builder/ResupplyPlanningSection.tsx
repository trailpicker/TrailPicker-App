"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, MapPin, PackagePlus, Plus, Trash2 } from "lucide-react";
import type { FoodItem, FoodPlan, FoodForecast } from "@/lib/food-plan";
import { linkedFoodArrivals, linkedFoodConflicts } from "@/lib/resupply-food";
import {materializeResupplyLedgers} from "@/lib/resupply-ledger";
import {auditResupplyPlan,repairResupplyMetadata} from "@/lib/resupply-audit";
import {analyzeResupplyForecast,compareResupplyScenario} from "@/lib/resupply-forecast";
import {applyResupplyPackage,deleteResupplyPackage,preparationChecklist,reconcileResupplyEvent,
  saveResupplyPackage} from "@/lib/resupply-logistics";
import {projectWaterPlan} from "@/lib/water-system";
import {FUEL_TYPES,FUEL_CONTAINER_TYPES,projectFuelPlan} from "@/lib/fuel-system";
import {
  emptyResupplyPlan, moveResupplyEvent, orderedResupplyEvents, resupplyPlanIssues,
  setResupplyDay, type ResupplyEvent, type ResupplyLine, type ResupplyPlan, type ResupplyScenario,
  type ResupplyStatus, type ResupplyStop, RESUPPLY_STATUSES,
} from "@/lib/resupply-plan";

const field="w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-700/10";
const small="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:border-green-300 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-40";
const label="block space-y-1 text-xs font-semibold text-gray-700";
const uid=()=>crypto.randomUUID();
const num=(s:string,max:number)=>s.trim()===''?null:(Number.isFinite(Number(s))?Math.max(0,Math.min(max,Number(s))):null);
const categoryLabel:Record<ResupplyLine['category'],string>={food:'Food',water:'Water',fuel:'Fuel'};
const statusLabel:Record<ResupplyStatus,string>={draft:'Draft',planned:'Planned',arranged:'Arranged',confirmed:'Confirmed',
  'partially-collected':'Partially collected',collected:'Collected',missed:'Missed',cancelled:'Cancelled'};
const maxFor=(category:ResupplyLine['category'])=>category==='water'?1000:100000;
const newLine=(category:ResupplyLine['category']):ResupplyLine=>({id:uid(),category,description:categoryLabel[category],quantity:null,unit:category==='water'?'L':category==='fuel'?'g':'units'});

export default function ResupplyPlanningSection({plan,onChange,days,stops,foods,foodPlan,forecast,gear,participants,baseGrams,builderConsumablesGrams,unknownPackMass}:{
  plan:ResupplyPlan|undefined;
  onChange:(next:ResupplyPlan)=>void;
  days:readonly {id:string;date:Date}[];
  stops:readonly (ResupplyStop & {kind?:string})[];
  foods:readonly FoodItem[];
  foodPlan:FoodPlan;
  forecast:FoodForecast;
  gear:readonly {id:string;name:string}[];
  baseGrams:number; builderConsumablesGrams:number; unknownPackMass:boolean;
  participants:readonly {id:string;name:string}[];
}){
  const current=plan??emptyResupplyPlan();
  const [linkNotice,setLinkNotice]=useState('');
  const [templatesExpanded,setTemplatesExpanded]=useState(false);
  const [forecastExpanded,setForecastExpanded]=useState(false);
  const [scenarioExpanded,setScenarioExpanded]=useState(false);
  const [auditExpanded,setAuditExpanded]=useState(false);
  const [expandedEventIds,setExpandedEventIds]=useState<string[]>([]);
  const [selectedScenarioId,setSelectedScenarioId]=useState('');
  const dayIds=useMemo(()=>days.map(d=>d.id),[days]);
  const events=useMemo(()=>orderedResupplyEvents(current,dayIds),[current,dayIds]);
  const issues=useMemo(()=>resupplyPlanIssues(current,dayIds,stops,foods.map(f=>f.id),participants.map(p=>p.id)),[current,dayIds,stops,foods,participants]);
  const linked=useMemo(()=>linkedFoodArrivals(current),[current]);
  // The unified ledger requires every route stop to have a concrete kind.
  const forecastRoute=useMemo(()=>stops.map(point=>({...point,kind:point.kind??'waypoint'})),[stops]);
  const integrated=useMemo(()=>materializeResupplyLedgers(current,foodPlan.water,foodPlan.fuelPlan,dayIds,forecastRoute),[current,foodPlan.water,foodPlan.fuelPlan,dayIds,forecastRoute]);
  const waterForecast=useMemo(()=>integrated.water?projectWaterPlan(integrated.water,dayIds,stops):null,[integrated,dayIds,stops]);
  const fuelForecast=useMemo(()=>integrated.fuel?projectFuelPlan(integrated.fuel,dayIds):null,[integrated,dayIds]);
  const audit=useMemo(()=>auditResupplyPlan({...foodPlan,resupplyPlan:current},dayIds,forecastRoute,participants.map(p=>p.id),gear.map(g=>g.id)),
    [foodPlan,current,dayIds,forecastRoute,participants,gear]);
  const overview=useMemo(()=>analyzeResupplyForecast(foodPlan,dayIds,forecastRoute,baseGrams,builderConsumablesGrams,unknownPackMass),
    [foodPlan,dayIds,forecastRoute,baseGrams,builderConsumablesGrams,unknownPackMass]);
  const scenarios=current.scenarios??[];
  const selectedScenario=scenarios.find(s=>s.id===selectedScenarioId)??scenarios[0];
  const scenarioResult=useMemo(()=>selectedScenario?compareResupplyScenario(foodPlan,selectedScenario,dayIds,forecastRoute,baseGrams,builderConsumablesGrams,unknownPackMass):null,
    [foodPlan,selectedScenario,dayIds,forecastRoute,baseGrams,builderConsumablesGrams,unknownPackMass]);
  const fuelByLine=new Map(integrated.receipts.map(r=>[r.lineId,r]));
  const linkWarningsByEvent=new Map<string,string[]>();
  for(const issue of integrated.issues){const previous=linkWarningsByEvent.get(issue.eventId)??[];previous.push(issue.message);linkWarningsByEvent.set(issue.eventId,previous);}
  const waterContainers=foodPlan.water?.containers??[];
  const trace=forecast.foodPickupTrace??[];
  const issuesByEvent=new Map<string,typeof issues>();
  for(const issue of issues){const list=issuesByEvent.get(issue.eventId)??[];list.push(issue);issuesByEvent.set(issue.eventId,list);}
  const edit=(id:string,patch:Partial<ResupplyEvent>)=>onChange({...current,events:current.events.map(e=>e.id===id?{...e,...patch}:e)});
  const editLine=(eventId:string,lineId:string,patch:Partial<ResupplyLine>)=>onChange({...current,
    events:current.events.map(e=>e.id===eventId?{...e,lines:e.lines.map(l=>l.id===lineId?{...l,...patch}:l)}:e)});
  const replaceLine=(eventId:string,lineId:string,replacement:ResupplyLine)=>onChange({...current,
    events:current.events.map(e=>e.id===eventId?{...e,lines:e.lines.map(l=>l.id===lineId?replacement:l)}:e)});
  const add=()=>{
    if(!days.length||current.events.length>=250)return;
    const dayId=days[0].id;
    const order=Math.max(-1,...current.events.filter(e=>e.dayId===dayId).map(e=>e.order))+1;
    const id=uid();
    onChange({...current,events:[...current.events,{id,dayId,order,name:'Resupply pickup',status:'planned',notes:'',lines:[]}]});
    setExpandedEventIds(ids=>[...ids,id]);
  };
  const saveTemplate=(event:ResupplyEvent)=>{
    try {onChange(saveResupplyPackage(current,event.id,uid(),event.name+' package'));setTemplatesExpanded(true);setLinkNotice('');}
    catch(error){setLinkNotice(error instanceof Error?error.message:'Could not save package.');}
  };
  const applyTemplate=(event:ResupplyEvent,templateId:string)=>{
    if(!templateId)return;
    if(event.lines.length&&!window.confirm('Replace the planned contents in this pickup? Existing received amounts and assignments will be cleared.'))return;
    try {onChange(applyResupplyPackage(current,event.id,templateId,uid));setLinkNotice('');}
    catch(error){setLinkNotice(error instanceof Error?error.message:'Could not apply package.');}
  };
  const editScenario=(id:string,patch:Partial<ResupplyScenario>)=>onChange({...current,
    scenarios:(current.scenarios??[]).map(s=>s.id===id?{...s,...patch}:s)});
  const addScenario=()=>{
    if(scenarios.length>=12)return;
    const id=uid();const target=events[0]?.id;
    const scenario:ResupplyScenario=target?{id,name:'Missed pickup',kind:'missed',eventId:target}:
      {id,name:'Carry linked food from Day 1',kind:'upfront-food'};
    onChange({...current,scenarios:[...scenarios,scenario]});setSelectedScenarioId(id);setScenarioExpanded(true);
  };
  const eventCount=events.length;
  const totalLines=events.reduce((sum,e)=>sum+e.lines.length,0);
  const grams=(n:number|null)=>n===null?'Unknown':`${Math.round(n)} g`;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-base font-bold text-gray-950">Resupply planning</h3>
        <p className="mt-1 text-sm text-gray-500">Schedule pickups, record intended contents, and connect them to your existing itinerary.</p>
      </div>
      <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">{eventCount} pickups · {totalLines} items</span>
    </div>
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
      <strong>Unified resupply planning.</strong> Food, Water and Fuel keep their own authoritative ledgers. Projected deficits and upper-bound carried mass are estimates, not confirmation of pickup availability. Scenarios never rewrite the live inventory.
    </div>
    {linkNotice&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">{linkNotice}</div>}
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4" aria-label="Resupply integrity audit">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h4 className="text-sm font-bold text-gray-950">Plan integrity</h4>
          <p className="mt-1 text-xs text-gray-600" aria-live="polite">{audit.errors} blocking issues · {audit.warnings} warnings · {audit.infos} informational notices across {audit.checkedPickups} pickups</p></div>
        <div className="flex flex-wrap gap-2">
          {audit.safelyRepairable>0&&<button type="button" className={small} onClick={()=>{
            if(window.confirm('Detach references to deleted stops, templates, and participants, and discard scenarios targeting removed pickups? Supply quantities, receipts, and day assignments will remain unchanged.')){
              onChange(repairResupplyMetadata(current,stops,participants.map(p=>p.id)));
              setAuditExpanded(true);
            }
          }}>Repair deleted references ({audit.safelyRepairable})</button>}
          <button type="button" className={small} aria-expanded={auditExpanded} onClick={()=>setAuditExpanded(v=>!v)}>{auditExpanded?'Hide details':'Review findings'}</button>
        </div>
      </div>
      {audit.errors>0&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">Resolve blocking inventory-link or reference errors before relying on resupply forecasts.</p>}
      {audit.warnings>0&&<p className="text-xs text-amber-800">Forecasts may assume unconfirmed pickups or contain uncertain quantities. Warnings are not proof of availability.</p>}
      {auditExpanded&&<div className="max-h-72 space-y-2 overflow-y-auto" aria-label="Resupply audit findings">
        {audit.findings.length===0?<p className="text-xs text-green-800">No issues detected by the resupply audit.</p>:
          audit.findings.map(f=><div key={f.id} className={`rounded-lg border p-2 text-xs ${f.severity==='error'?'border-red-200 bg-red-50 text-red-900':f.severity==='warning'?'border-amber-200 bg-amber-50 text-amber-900':'border-gray-200 bg-gray-50 text-gray-700'}`}>
            <strong className="uppercase">{f.severity}</strong> · {f.eventId?`${events.find(e=>e.id===f.eventId)?.name??'Removed pickup'}: `:''}{f.message}
          </div>)}
      </div>}
      <p className="text-xs text-gray-500">Audit checks are read-only. Repair only detaches deleted metadata links when explicitly requested. It never changes recorded supply quantities or receipts.</p>
    </section>
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4" aria-label="Resupply segment forecast">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h4 className="text-sm font-bold text-gray-950">Resupply segment forecast</h4>
          <p className="mt-1 text-xs text-gray-600">Food, water and fuel availability between pickup days, including modeled shortages and the known carried-weight upper bound.</p></div>
        <button type="button" className={small} aria-expanded={forecastExpanded} onClick={()=>setForecastExpanded(v=>!v)}>{forecastExpanded?'Hide segment & daily detail':'Show segment & daily detail'}</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg bg-gray-50 p-3"><p className="text-xs text-gray-500">Known pack-mass upper bound</p><p className="mt-1 text-lg font-bold text-gray-900">{grams(overview.maxPackUpperBoundGrams)}</p></div>
        <div className="rounded-lg bg-gray-50 p-3"><p className="text-xs text-gray-500">Days with recorded shortages</p><p className="mt-1 text-lg font-bold text-gray-900">{overview.daysWithKnownShortage}</p></div>
        <div className="rounded-lg bg-gray-50 p-3"><p className="text-xs text-gray-500">Days with uncertainty</p><p className="mt-1 text-lg font-bold text-gray-900">{overview.daysWithUncertainty}</p></div>
      </div>
      {overview.unconfirmedPickups>0&&<p className="text-xs text-amber-800">{overview.unconfirmedPickups} planned or arranged pickup(s) are not yet confirmed. Forecasts assume those deliveries arrive.</p>}
      <div className="grid gap-2 sm:grid-cols-3">
        <p className="text-xs text-gray-700">Food shortage: <strong>{overview.totalFoodShortfallUnits} item units</strong></p>
        <p className="text-xs text-gray-700">Water shortage: <strong>{overview.totalWaterShortfallLiters} L</strong></p>
        <p className="text-xs text-gray-700">Fuel shortage: <strong>{overview.totalFuelShortfallGrams} g</strong></p>
      </div>
      {forecastExpanded&&<div className="space-y-2">{overview.segments.map((segment,i)=><div key={segment.id} className="rounded-lg border border-gray-100 bg-gray-50 p-3 text-xs">
        <div className="flex flex-wrap justify-between gap-2"><strong>{i===0?'Departure → first pickup':segment.pickupIds.length?'Next pickup interval':'After final pickup'} · Day {segment.startDay}{segment.endDay!==segment.startDay?`–${segment.endDay}`:''}</strong>
          <span className="font-semibold">Peak bound: {grams(segment.peakUpperBoundGrams)}</span></div>
        <p className="mt-1 text-gray-600">Consumption in interval: {segment.foodConsumedGrams} g food · {segment.waterUsedLiters} L water · {segment.fuelConsumedGrams} g fuel</p>
        <p className="mt-1 text-gray-600">{segment.pickupIds.length} pickup(s) on final day · end food: {grams(segment.endFoodKnownGrams)} · water: {segment.endWaterLiters===null?'Unknown':`${segment.endWaterLiters} L`} · fuel: {segment.endFuelGrams===null?'Unknown':`${segment.endFuelGrams} g`}</p>
        {(segment.uncertain||segment.foodShortfallUnits>0||segment.waterShortfallLiters>0||segment.fuelShortfallGrams>0)&&<p className="mt-1 text-amber-800">{segment.uncertain?'Quantities or masses uncertain. ':''}{segment.foodShortfallUnits>0?`Food deficit ${segment.foodShortfallUnits} units. `:''}{segment.waterShortfallLiters>0?`Water deficit ${segment.waterShortfallLiters} L. `:''}{segment.fuelShortfallGrams>0?`Fuel deficit ${segment.fuelShortfallGrams} g.`:''}</p>}
      </div>)}</div>}
      {forecastExpanded&&<div className="overflow-x-auto rounded-lg border border-gray-200"><table className="min-w-[610px] w-full text-left text-xs">
        <thead className="bg-gray-50 text-gray-700"><tr>{['Day','Pickups','Food end','Water end','Fuel end','Peak bound','Warnings'].map(x=><th key={x} className="px-3 py-2">{x}</th>)}</tr></thead>
        <tbody>{overview.days.map(d=><tr key={d.dayId} className="border-t border-gray-100">
          <td className="px-3 py-2">{d.day}</td><td className="px-3 py-2">{d.pickupIds.length}</td>
          <td className="px-3 py-2">{grams(d.foodEndKnownGrams)}</td><td className="px-3 py-2">{d.waterEndLiters===null?'Unknown':`${d.waterEndLiters} L`}</td>
          <td className="px-3 py-2">{d.fuelEndGrams===null?'Unknown':`${d.fuelEndGrams} g`}</td><td className="px-3 py-2">{grams(d.packPeakUpperBoundGrams)}</td>
          <td className="px-3 py-2">{d.uncertain?'Uncertain':d.foodShortfallUnits+d.fuelShortfallGrams+d.waterShortfallLiters>0?'Shortage':'—'}</td>
        </tr>)}</tbody>
      </table></div>}
      <p className="text-xs leading-5 text-gray-500">Pickup-day segments use end-of-day inventory, not precise same-day timing. Weight is a conservative upper bound combining separate ledgers, and is unavailable when known quantities or mass are incomplete. No external source or pickup is guaranteed.</p>
    </section>
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4" aria-label="Resupply what-if scenarios">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h4 className="text-sm font-bold text-gray-950">Resupply what-if scenarios</h4>
          <p className="mt-1 text-xs text-gray-600">Read-only comparisons. Saved scenario settings never change the active receipts or inventory.</p></div>
        <div className="flex gap-2"><button type="button" className={small} disabled={scenarios.length>=12} onClick={addScenario}>+ Add scenario</button>
          <button type="button" className={small} aria-expanded={scenarioExpanded} onClick={()=>setScenarioExpanded(v=>!v)}>{scenarioExpanded?'Hide':'Compare'} ({scenarios.length})</button></div>
      </div>
      {scenarioExpanded&&<div className="space-y-3">
        {scenarios.length===0?<p className="text-xs text-gray-500">Add a scenario to compare missed pickups, delays, partial collection, or carrying linked food from the start.</p>:<>
          <label className={label}>Scenario to compare<select className={field} value={selectedScenario?.id??''} onChange={ev=>setSelectedScenarioId(ev.target.value)}>
            {scenarios.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
          {selectedScenario&&<div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>Scenario name<input className={field} maxLength={100} value={selectedScenario.name} onChange={ev=>editScenario(selectedScenario.id,{name:ev.target.value})}/></label>
            <label className={label}>Compare<select className={field} value={selectedScenario.kind} onChange={ev=>{
              const kind=ev.target.value as ResupplyScenario['kind'];
              const next:ResupplyScenario=kind==='upfront-food'?{id:selectedScenario.id,name:selectedScenario.name,kind}:
                {id:selectedScenario.id,name:selectedScenario.name,kind,eventId:selectedScenario.eventId??events[0]?.id??'',
                  ...(kind==='delay'?{delayDays:1}:{}),...(kind==='partial'?{receiptPercent:50}:{})};
              onChange({...current,scenarios:scenarios.map(s=>s.id===selectedScenario.id?next:s)});
            }}><option value="missed">Missed pickup</option><option value="delay">Delayed pickup</option><option value="partial">Partial pickup</option><option value="upfront-food">Carry linked food from Day 1</option></select></label>
            {selectedScenario.kind!=='upfront-food'&&<label className={label}>Affected pickup<select className={field} value={selectedScenario.eventId??''} onChange={ev=>editScenario(selectedScenario.id,{eventId:ev.target.value})}>
              {!events.some(e=>e.id===selectedScenario.eventId)&&<option value={selectedScenario.eventId??''}>Removed pickup (choose another)</option>}
              {events.map(e=><option key={e.id} value={e.id}>{e.name} · Day {days.findIndex(d=>d.id===e.dayId)+1}</option>)}
            </select></label>}
            {selectedScenario.kind==='delay'&&<label className={label}>Delay by days (1–7)<input className={field} type="number" min={1} max={7} step={1} value={selectedScenario.delayDays??1} onChange={ev=>editScenario(selectedScenario.id,{delayDays:Math.max(1,Math.min(7,Math.round(Number(ev.target.value)||1)))})}/></label>}
            {selectedScenario.kind==='partial'&&<label className={label}>Quantity received (%)<input className={field} type="number" min={0} max={100} step={1} value={selectedScenario.receiptPercent??50} onChange={ev=>editScenario(selectedScenario.id,{receiptPercent:Math.max(0,Math.min(100,Math.round(Number(ev.target.value)||0)))})}/></label>}
            <div className="flex items-end"><button type="button" className={small} onClick={()=>onChange({...current,scenarios:scenarios.filter(s=>s.id!==selectedScenario.id)})}>Remove scenario</button></div>
          </div>}
          {scenarioResult&&<div className="space-y-2 rounded-lg bg-gray-50 p-3 text-xs">
            <p className="font-semibold text-gray-900">Live plan compared with “{scenarioResult.scenario.name}”</p>
            {!scenarioResult.comparisonValid&&<p className="font-semibold text-red-800">Comparison incomplete: one or more linked inventory transactions could not be simulated safely. Resolve the warnings before relying on these figures.</p>}
            <div className="overflow-x-auto"><table className="min-w-[460px] w-full text-left">
              <thead><tr><th className="py-1">Metric</th><th>Live plan</th><th>Scenario</th></tr></thead><tbody>
                <tr><td className="py-1">Known peak weight bound</td><td>{grams(scenarioResult.baseline.maxPackUpperBoundGrams)}</td><td>{grams(scenarioResult.alternative.maxPackUpperBoundGrams)}</td></tr>
                <tr><td className="py-1">Days with shortages</td><td>{scenarioResult.baseline.daysWithKnownShortage}</td><td>{scenarioResult.alternative.daysWithKnownShortage}</td></tr>
                <tr><td className="py-1">Food deficit (units)</td><td>{scenarioResult.baseline.totalFoodShortfallUnits}</td><td>{scenarioResult.alternative.totalFoodShortfallUnits}</td></tr>
                <tr><td className="py-1">Water deficit (L)</td><td>{scenarioResult.baseline.totalWaterShortfallLiters}</td><td>{scenarioResult.alternative.totalWaterShortfallLiters}</td></tr>
                <tr><td className="py-1">Fuel deficit (g)</td><td>{scenarioResult.baseline.totalFuelShortfallGrams}</td><td>{scenarioResult.alternative.totalFuelShortfallGrams}</td></tr>
                <tr><td className="py-1">Days uncertain</td><td>{scenarioResult.baseline.daysWithUncertainty}</td><td>{scenarioResult.alternative.daysWithUncertainty}</td></tr>
              </tbody></table></div>
            {scenarioResult.warnings.map((warning,i)=><p className="text-amber-800" key={i}>{warning}</p>)}
            <p className="text-gray-600">Forecasts reflect explicit inventory links only. Delays are conservatively placed after existing events on the destination day, and may invalidate a link; warnings identify those cases.</p>
          </div>}
        </>}
      </div>}
    </section>
    {(current.templates?.length??0)>0&&<section className="rounded-xl border border-gray-200 bg-white p-3 space-y-2" aria-label="Reusable resupply packages">
      <button type="button" className={small} aria-expanded={templatesExpanded} onClick={()=>setTemplatesExpanded(value=>!value)}>
        Reusable packages ({current.templates?.length??0}) · {templatesExpanded?'Hide':'Manage'}
      </button>
      {templatesExpanded&&<div className="space-y-2">{(current.templates??[]).map(template=><div key={template.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-gray-50 p-2">
        <input className={`${field} flex-1`} maxLength={100} aria-label="Package template name" value={template.name} onChange={ev=>onChange({...current,templates:(current.templates??[]).map(t=>t.id===template.id?{...t,name:ev.target.value}:t)})}/>
        <span className="text-xs text-gray-500">{template.lines.length} items</span>
        <button type="button" className={small} onClick={()=>onChange(deleteResupplyPackage(current,template.id))}>Delete template</button>
      </div>)}
      <p className="text-xs text-gray-500">Templates save quantities and item descriptions, not receipts, participant assignments, or ledger positions. After applying one, configure inventory links and event positions again.</p></div>}
    </section>}
    {events.length===0?<div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center">
      <PackagePlus className="mx-auto h-6 w-6 text-gray-500"/>
      <p className="mt-2 text-sm font-medium text-gray-800">No unified resupplies yet</p>
      <p className="mt-1 text-xs text-gray-500">Start with a day and a pickup name. Stops and times are optional.</p>
    </div>:
    <div className="space-y-4">{events.map(e=>{
      const onDay=events.filter(x=>x.dayId===e.dayId);
      const at=onDay.findIndex(x=>x.id===e.id);
      const index=days.findIndex(d=>d.id===e.dayId);
      const eventIssues=issuesByEvent.get(e.id)??[];
      const reconciliation=reconcileResupplyEvent(e,participants);
      return <article key={e.id} className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-green-800"/>
            <span className="text-xs font-semibold text-gray-600">{index<0?'Deleted itinerary day':`Day ${index+1}`} · Pickup {at+1}</span>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" className={small} aria-expanded={expandedEventIds.includes(e.id)} onClick={()=>setExpandedEventIds(ids=>ids.includes(e.id)?ids.filter(x=>x!==e.id):[...ids,e.id])}>{expandedEventIds.includes(e.id)?'Close':'Edit'} pickup</button>
            <button type="button" className={small} disabled={at<=0} onClick={()=>onChange(moveResupplyEvent(current,e.id,-1))} aria-label={`Move ${e.name} earlier`}><ArrowUp className="h-3.5 w-3.5"/> Earlier</button>
            <button type="button" className={small} disabled={at===onDay.length-1} onClick={()=>onChange(moveResupplyEvent(current,e.id,1))} aria-label={`Move ${e.name} later`}><ArrowDown className="h-3.5 w-3.5"/> Later</button>
            <button type="button" className="ml-1 inline-flex h-9 w-9 items-center justify-center rounded-lg text-red-700 hover:bg-red-50" aria-label={`Delete ${e.name}`} onClick={()=>onChange({...current,events:current.events.filter(x=>x.id!==e.id),...(current.scenarios?{scenarios:current.scenarios.filter(s=>s.eventId!==e.id)}:{})})}><Trash2 className="h-4 w-4"/></button>
          </div>
        </div>
        <p className="mb-3 text-xs text-gray-600"><strong className="text-gray-900">{e.name}</strong> · {statusLabel[e.status]} · {e.lines.length} item(s){e.time?` · ${e.time}`:''}</p>
        {expandedEventIds.includes(e.id)&&<div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={`${label} sm:col-span-2`}>Pickup name
            <input className={field} maxLength={100} value={e.name} onChange={ev=>edit(e.id,{name:ev.target.value})}/>
          </label>
          <label className={label}>Day
            <select className={field} value={e.dayId} onChange={ev=>onChange(setResupplyDay(current,e.id,ev.target.value))}>
              {index<0&&<option value={e.dayId}>Deleted day (choose another)</option>}
              {days.map((d,i)=><option key={d.id} value={d.id}>Day {i+1} · {new Date(d.date).toLocaleDateString()}</option>)}
            </select>
          </label>
          <label className={label}>Status
            <select className={field} value={e.status} onChange={ev=>edit(e.id,{status:ev.target.value as ResupplyStatus})}>
              {RESUPPLY_STATUSES.map(status=><option key={status} value={status}>{statusLabel[status]}</option>)}
            </select>
          </label>
          <label className={`${label} sm:col-span-2`}>Existing itinerary stop (optional)
            <select className={field} value={e.waypointId??''} onChange={ev=>{
              const point=stops.find(p=>p.id===ev.target.value);
              if(point?.dayId&&point.dayId!==e.dayId){const moved=setResupplyDay(current,e.id,point.dayId);
                onChange({...moved,events:moved.events.map(x=>x.id===e.id?{...x,waypointId:point.id}:x)});
              }else edit(e.id,{waypointId:point?.id});
            }}>
              <option value="">No linked stop</option>
              {e.waypointId&&!stops.some(s=>s.id===e.waypointId)&&<option value={e.waypointId}>Removed stop (select another)</option>}
              {stops.map(s=><option key={s.id} value={s.id}>{s.name||'Unnamed stop'}{s.dayId&&days.some(d=>d.id===s.dayId)?` · Day ${days.findIndex(d=>d.id===s.dayId)+1}`:''}</option>)}
            </select>
          </label>
          <label className={label}>Pickup time (optional)
            <input className={field} type="time" value={e.time??''} onChange={ev=>edit(e.id,{time:ev.target.value||undefined})}/>
          </label>
          <label className={`${label} sm:col-span-2 lg:col-span-4`}>Notes
            <textarea className={field} rows={2} maxLength={1000} value={e.notes} onChange={ev=>edit(e.id,{notes:ev.target.value})} placeholder="Collection instructions, location details, or uncertainty"/>
          </label>
        </div>
        <div className="mt-4 space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-gray-950">Package &amp; pickup logistics</h4>
            <span className="text-xs text-gray-600">{reconciliation.checklistComplete}/{reconciliation.checklistTotal} preparation tasks complete</span>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <button type="button" className={small} disabled={!e.lines.length} onClick={()=>saveTemplate(e)}>Save contents as reusable package</button>
            {(current.templates?.length??0)>0&&<label className={label}>Use saved package
              <select className={field} value="" onChange={ev=>applyTemplate(e,ev.target.value)}>
                <option value="">Choose to replace planned contents</option>
                {(current.templates??[]).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={label}>Pickup instructions (private)
              <textarea className={field} maxLength={500} rows={2} value={e.logistics?.pickupInstructions??''} onChange={ev=>edit(e.id,{logistics:{...e.logistics,pickupInstructions:ev.target.value}})} placeholder="Where to collect and access details"/>
            </label>
            <label className={label}>Contact or organization (private)
              <input className={field} maxLength={120} value={e.logistics?.contact??''} onChange={ev=>edit(e.id,{logistics:{...e.logistics,contact:ev.target.value}})} placeholder="Optional pickup contact"/>
            </label>
            <label className={label}>Package reference (private)
              <input className={field} maxLength={100} value={e.logistics?.reference??''} onChange={ev=>edit(e.id,{logistics:{...e.logistics,reference:ev.target.value}})} placeholder="Package label or reference"/>
            </label>
            <label className={label}>Collection deadline / window
              <input className={field} maxLength={100} value={e.logistics?.deadline??''} onChange={ev=>edit(e.id,{logistics:{...e.logistics,deadline:ev.target.value}})} placeholder="e.g. Day 3 before 17:00"/>
            </label>
            <label className={label}>Packed package shipping mass (g, optional)
              <input className={field} type="number" min="0" max="1000000" step="any" placeholder="Unknown" value={e.logistics?.packageWeightGrams??''} onChange={ev=>edit(e.id,{logistics:{...e.logistics,packageWeightGrams:num(ev.target.value,1000000)}})}/>
              <span className="font-normal text-gray-500">For preparing the pickup only; not added to carried weight or food packaging.</span>
            </label>
          </div>
          <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="text-xs font-bold text-gray-900">Preparation checklist</h5>
              <button type="button" className={small} onClick={()=>edit(e.id,{checklist:preparationChecklist(e,uid)})}>Generate from contents</button>
            </div>
            {(e.checklist??[]).map(item=><div className="flex items-center gap-2" key={item.id}>
              <input type="checkbox" checked={item.done} aria-label={`Complete ${item.label}`} onChange={ev=>edit(e.id,{checklist:e.checklist?.map(t=>t.id===item.id?{...t,done:ev.target.checked}:t)})}/>
              <input className={field} maxLength={160} value={item.label} aria-label="Preparation task" onChange={ev=>edit(e.id,{checklist:e.checklist?.map(t=>t.id===item.id?{...t,label:ev.target.value}:t)})}/>
              <button type="button" className={small} onClick={()=>edit(e.id,{checklist:e.checklist?.filter(t=>t.id!==item.id)})} aria-label={`Remove task ${item.label}`}><Trash2 className="h-3.5 w-3.5"/></button>
            </div>)}
            <button type="button" className={small} disabled={(e.checklist?.length??0)>=80} onClick={()=>edit(e.id,{checklist:[...(e.checklist??[]),{id:uid(),label:'New preparation task',done:false}]})}>+ Add task</button>
          </div>
          {reconciliation.phase==='received'&&<div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-950">
            <strong>Actual receipt reconciliation:</strong> {reconciliation.missingReceipts} item(s) have unknown received quantities.
            {reconciliation.lines.filter(x=>x.shortfall!==null&&x.shortfall>0).map(x=><p key={x.id}>{x.description}: {x.shortfall} {x.unit} fewer than planned.</p>)}
            {reconciliation.lines.filter(x=>x.surplus!==null&&x.surplus>0).map(x=><p key={x.id}>{x.description}: {x.surplus} {x.unit} more than planned.</p>)}
          </div>}
          {reconciliation.issues.length>0&&<p className="text-xs text-amber-800">{reconciliation.issues[0]}{reconciliation.issues.length>1?` (+${reconciliation.issues.length-1} more)`:''}</p>}
        </div>
        <div className="mt-4 rounded-lg border border-green-100 bg-green-50/50 p-3 space-y-3">
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-gray-900">
            <input type="checkbox" className="accent-green-800" checked={e.foodInventoryLinked??false} onChange={ev=>{
              const trial={...current,events:current.events.map(x=>x.id===e.id?{...x,foodInventoryLinked:ev.target.checked}:x)};
              const conflicts=ev.target.checked?linkedFoodConflicts(trial,foods):[];
              if(conflicts.length){setLinkNotice(conflicts[0]);return;}
              setLinkNotice('');onChange(trial);
            }}/>
            Link this pickup&apos;s food to inventory
          </label>
          <p className="text-xs leading-5 text-gray-600">Opt-in for each pickup. Linked food is added once when its meal-position anchor is reached. Changing, deleting, or missing the pickup recalculates the stock.</p>
          {e.foodInventoryLinked&&<>
            <label className={label}>Food becomes available
              <select className={field} value={e.foodPosition??''} onChange={ev=>edit(e.id,{foodPosition:(ev.target.value||undefined) as ResupplyEvent['foodPosition']})}>
                <option value="">After dinner / next day (conservative)</option>
                <option value="before-breakfast">Before breakfast</option>
                <option value="after-breakfast">After breakfast, before lunch</option>
                <option value="after-lunch">After lunch, before dinner</option>
                <option value="after-dinner">After dinner</option>
              </select>
            </label>
            <p className="text-xs text-gray-600">Pickup clock time is not assumed to establish meal order because meals have no exact times. Snacks are conservatively calculated before linked pickups until explicitly timed meal support is added.</p>
          </>}
          {e.foodInventoryLinked&&['partially-collected','collected'].includes(e.status)&&<button type="button" className={small} onClick={()=>edit(e.id,{lines:e.lines.map(l=>l.category==='food'?{...l,receivedQuantity:l.quantity}:l)})}>
            Record planned amounts as received
          </button>}
          {e.foodInventoryLinked&&<div className="rounded-lg bg-white p-3 text-xs space-y-1">
            <p className="font-semibold text-gray-900">Forecast credited to this pickup</p>
            {trace.filter(t=>t.eventId===e.id).length ? trace.filter(t=>t.eventId===e.id).map(t=>{
              const item=foods.find(f=>f.id===t.foodId);
              return <p key={t.lineId}>{item?.name??'Removed food'}: {t.quantity===null?'unknown quantity':`+${t.quantity} ${item?.unitType==='g'?'g':'units'}`} · {t.before} → {t.after}{t.uncertain?' · uncertain':''}</p>;
            }):<p className="text-gray-600">No known food was credited. Link a food item and check pickup status/received quantities.</p>}
            {linked.some(t=>t.eventId===e.id&&t.uncertain)&&<p className="text-amber-800">Unknown receipts are not silently credited as planned amounts.</p>}
          </div>}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/50 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <input type="checkbox" className="accent-green-800" checked={e.waterInventoryLinked??false} onChange={ev=>edit(e.id,{waterInventoryLinked:ev.target.checked})}/>
              Link water to existing containers
            </label>
            <p className="text-xs text-gray-600">Requires detailed Water Planning, a target container, source classification and exact event position. Water received after consumption cannot satisfy it retroactively.</p>
            {!foodPlan.water&&<p className="text-xs font-medium text-amber-800">Add a water container in the Water section before linking refills.</p>}
            {e.waterInventoryLinked&&<p className="text-xs text-gray-700">End-of-day group water: {waterForecast?.days.find(d=>d.dayId===e.dayId)?.endLiters??'unknown'} L{integrated.waterQuantityUncertain?' · some pickup quantities unknown':''}</p>}
          </div>
          <div className="space-y-2 rounded-lg border border-orange-200 bg-orange-50/50 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <input type="checkbox" className="accent-green-800" checked={e.fuelInventoryLinked??false} onChange={ev=>edit(e.id,{fuelInventoryLinked:ev.target.checked})}/>
              Link new fuel supplies to inventory
            </label>
            <p className="text-xs text-gray-600">Each fuel line creates a new intact scheduled supply. No refilling disposable canisters, and no duplicate contents or tare mass.</p>
            {!foodPlan.fuelPlan&&<p className="text-xs font-medium text-amber-800">Enable Fuel Supplies in the Fuel section first.</p>}
            {e.fuelInventoryLinked&&<p className="text-xs text-gray-700">End-of-day group fuel: {fuelForecast?.days.find(d=>d.dayId===e.dayId)?.endGrams??'unknown'} g</p>}
          </div>
        </div>
        {linkWarningsByEvent.get(e.id)?.length ? <div role="alert" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {linkWarningsByEvent.get(e.id)!.map((warning,i)=><p key={i}>{warning}</p>)}
        </div>:null}
        <div className="mt-4 border-t border-gray-100 pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold text-gray-900">Planned package contents</h4>
            <span className="text-xs text-gray-500">{e.lines.length} line{e.lines.length===1?'':'s'}</span></div>
          {e.lines.length?<div className="space-y-3">{e.lines.map(line=><div key={line.id} className="grid gap-2 rounded-lg border border-gray-100 bg-gray-50 p-3 sm:grid-cols-[7rem_minmax(0,1fr)_7rem_5rem_auto] sm:items-end">
            <label className={label}>Type
              <select className={field} value={line.category} onChange={ev=>{
                const category=ev.target.value as ResupplyLine['category'];
                replaceLine(e.id,line.id,{id:line.id,category,unit:category==='water'?'L':category==='fuel'?'g':'units',description:line.description===categoryLabel[line.category]?categoryLabel[category]:line.description,quantity:line.quantity});
              }}><option value="food">Food</option><option value="water">Water</option><option value="fuel">Fuel</option></select>
            </label>
            <label className={label}>Item or description
              {line.category==='food'&&foods.length>0?<>
                <input className={field} maxLength={120} value={line.description} onChange={ev=>editLine(e.id,line.id,{description:ev.target.value,foodId:undefined})}/>
                <select className={`${field} mt-1`} value={line.foodId??''} onChange={ev=>{
                  const food=foods.find(x=>x.id===ev.target.value);
                  editLine(e.id,line.id,{foodId:food?.id,description:food?.name??line.description,unit:food?.unitType==='g'?'g':'units',receivedQuantity:undefined});
                }}><option value="">Not linked to Food Inventory</option>{line.foodId&&!foods.some(f=>f.id===line.foodId)&&<option value={line.foodId}>Removed food item</option>}{foods.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
              </>:<input className={field} maxLength={120} value={line.description} onChange={ev=>editLine(e.id,line.id,{description:ev.target.value})}/>}
            </label>
            <label className={label}>Quantity
              <input className={field} type="number" step="any" min="0" max={maxFor(line.category)} placeholder="Unknown" value={line.quantity??''} onChange={ev=>editLine(e.id,line.id,{quantity:num(ev.target.value,maxFor(line.category))})}/>
            </label>
            <label className={label}>Unit
              <select className={field} value={line.unit} onChange={ev=>editLine(e.id,line.id,{unit:ev.target.value as ResupplyLine['unit'],foodId:undefined,receivedQuantity:undefined})} disabled={line.category!=='food'}>
                {(line.category==='food'?['units','g']:line.category==='water'?['L']:['g']).map(u=><option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            {line.category==='water'&&e.waterInventoryLinked&&<div className="sm:col-span-full grid gap-2 rounded-lg border border-blue-200 bg-white p-3 sm:grid-cols-3">
              <label className={label}>Destination container
                <select className={field} value={line.waterContainerId??''} onChange={ev=>editLine(e.id,line.id,{waterContainerId:ev.target.value||undefined,waterSourceQuality:undefined})}>
                  <option value="">Select existing container</option>
                  {waterContainers.map(c=><option key={c.id} value={c.id}>{c.name} ({c.kind}, {c.capacityL} L)</option>)}
                </select>
              </label>
              <label className={label}>Declared water classification
                <select className={field} value={line.waterSourceQuality??''} onChange={ev=>editLine(e.id,line.id,{waterSourceQuality:(ev.target.value||undefined) as ResupplyLine['waterSourceQuality']})}>
                  <option value="">Select classification</option>
                  {waterContainers.find(c=>c.id===line.waterContainerId)?.kind==='clean'
                    ?<option value="verified-potable">Verified potable</option>
                    :<><option value="untreated">Untreated</option><option value="unknown">Unknown (treat as untreated)</option></>}
                </select>
              </label>
              <label className={label}>Position in water event timeline
                <input className={field} type="number" min="0" max="9999" step="1" placeholder="e.g. 35" value={line.waterPosition??''} onChange={ev=>editLine(e.id,line.id,{waterPosition:ev.target.value.trim()?Math.max(0,Math.min(9999,Math.floor(Number(ev.target.value)||0))):undefined})}/>
              </label>
              <p className="sm:col-span-full text-xs text-gray-500">Choose a different position from existing water events (smaller means earlier). If a clean container is selected, explicitly verify its water is potable; unknown water belongs in an untreated container. Existing water refills at the same stop/container cannot be credited twice.</p>
            </div>}
            {line.category==='fuel'&&e.fuelInventoryLinked&&<div className="sm:col-span-full grid gap-2 rounded-lg border border-orange-200 bg-white p-3 sm:grid-cols-3">
              <label className={label}>Fuel type
                <select className={field} value={line.fuelType??''} onChange={ev=>editLine(e.id,line.id,{fuelType:(ev.target.value||undefined) as ResupplyLine['fuelType']})}>
                  <option value="">Select fuel</option>{FUEL_TYPES.map(t=><option key={t} value={t}>{t.replaceAll('-',' ')}</option>)}
                </select>
              </label>
              <label className={label}>Container type
                <select className={field} value={line.fuelContainerType??''} onChange={ev=>editLine(e.id,line.id,{fuelContainerType:(ev.target.value||undefined) as ResupplyLine['fuelContainerType']})}>
                  <option value="">Select container</option>{FUEL_CONTAINER_TYPES.map(t=><option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label className={label}>Position in fuel event timeline
                <input className={field} type="number" min="0" max="9999" step="1" placeholder="e.g. 35" value={line.fuelOrder??''} onChange={ev=>editLine(e.id,line.id,{fuelOrder:ev.target.value.trim()?Math.max(0,Math.min(9999,Math.floor(Number(ev.target.value)||0))):undefined})}/>
              </label>
              <label className={label}>Fuel capacity (g, optional)
                <input className={field} type="number" min="0" max="100000" step="any" placeholder="Unknown" value={line.fuelCapacityGrams??''} onChange={ev=>editLine(e.id,line.id,{fuelCapacityGrams:num(ev.target.value,100000)})}/>
              </label>
              <label className={label}>Empty container mass (g, optional)
                <input className={field} type="number" min="0" max="10000" step="any" placeholder="Unknown" value={line.fuelTareGrams??''} onChange={ev=>editLine(e.id,line.id,{fuelTareGrams:num(ev.target.value,10000)})}/>
              </label>
              <label className={label}>Builder gear for this container (optional)
                <select className={field} value={line.fuelLinkedGearItemId??''} onChange={ev=>editLine(e.id,line.id,{fuelLinkedGearItemId:ev.target.value||undefined,fuelCountContainerInPack:false})}>
                  <option value="">Not linked</option>{gear.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </label>
              <label className="sm:col-span-full flex items-center gap-2 text-xs font-medium text-gray-700">
                <input type="checkbox" checked={line.fuelCountContainerInPack??false} disabled={!!line.fuelLinkedGearItemId} className="accent-green-800" onChange={ev=>editLine(e.id,line.id,{fuelCountContainerInPack:ev.target.checked})}/>
                Count the empty container&apos;s mass in the carried-weight forecast (leave off if already in Builder)
              </label>
              <p className="sm:col-span-full text-xs text-gray-500">This creates a new fuel supply, not a refill of an existing disposable canister. Convert any nonzero manual fuel use on this arrival day to ordered consumption events first.</p>
            </div>}
            {((line.category==='food'&&e.foodInventoryLinked)||(line.category==='water'&&e.waterInventoryLinked)||(line.category==='fuel'&&e.fuelInventoryLinked))&&['partially-collected','collected'].includes(e.status)&&<label className={`${label} sm:col-span-full`}>Actually received ({line.unit})
              <input className={field} type="number" step="any" min="0" max={maxFor(line.category)} placeholder="Unknown until recorded" value={line.receivedQuantity??''} onChange={ev=>editLine(e.id,line.id,{receivedQuantity:num(ev.target.value,maxFor(line.category))})}/>
              <span className="text-gray-500">Enter 0 if missing. Blank is unknown, not the planned amount.</span>
            </label>}
            {participants.length>0&&line.category==='fuel'&&<label className={`${label} sm:col-span-full`}>Assigned carrier (intact fuel container)
              <select className={field} value={line.assignedParticipantId??''} onChange={ev=>editLine(e.id,line.id,{assignedParticipantId:ev.target.value||undefined})}>
                <option value="">Shared / unassigned</option>
                {participants.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
              </select>
              <span className="font-normal text-gray-500">Carrier ownership only; the supply is still counted once in Fuel Inventory.</span>
            </label>}
            {participants.length>0&&line.category!=='fuel'&&<div className="sm:col-span-full space-y-2 rounded-lg border border-green-200 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-gray-900">Participant distribution (advisory)</p>
                <button type="button" className={small} disabled={(line.allocations?.length??0)>=participants.length} onClick={()=>{
                  const next=participants.find(p=>!(line.allocations??[]).some(a=>a.participantId===p.id));
                  if(next)editLine(e.id,line.id,{allocations:[...(line.allocations??[]),{participantId:next.id,quantity:null}]});
                }}>+ Assign recipient</button>
              </div>
              {(line.allocations??[]).map(a=><div className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-end gap-2" key={a.participantId}>
                <label className={label}>Recipient
                  <select className={field} value={a.participantId} onChange={ev=>{
                    if((line.allocations??[]).some(x=>x.participantId===ev.target.value))return;
                    editLine(e.id,line.id,{allocations:line.allocations?.map(x=>x.participantId===a.participantId?{...x,participantId:ev.target.value}:x)});
                  }}>{participants.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select>
                </label>
                <label className={label}>Amount ({line.unit})
                  <input className={field} type="number" step="any" min="0" max={maxFor(line.category)} placeholder="Unknown" value={a.quantity??''} onChange={ev=>editLine(e.id,line.id,{allocations:line.allocations?.map(x=>x.participantId===a.participantId?{...x,quantity:num(ev.target.value,maxFor(line.category))}:x)})}/>
                </label>
                <button type="button" className={small} aria-label="Remove recipient" onClick={()=>editLine(e.id,line.id,{allocations:line.allocations?.filter(x=>x.participantId!==a.participantId)})}><Trash2 className="h-3.5 w-3.5"/></button>
              </div>)}
              <p className="text-xs text-gray-500">Distribution is not a second inventory receipt. Known assigned: {reconciliation.lines.find(x=>x.id===line.id)?.assigned??0} {line.unit}; unassigned: {reconciliation.lines.find(x=>x.id===line.id)?.unassigned??'unknown'} {line.unit}. Unknown quantities remain unknown.</p>
            </div>}
            {fuelByLine.has(line.id)&&<p className="sm:col-span-full text-xs font-medium text-gray-700">Linked {line.category} receipt: {fuelByLine.get(line.id)!.requested===null?'unknown':`${fuelByLine.get(line.id)!.requested} ${line.unit}`} expected/received; {fuelByLine.get(line.id)!.fulfilled===null?'unknown':`${fuelByLine.get(line.id)!.fulfilled} ${line.unit}`} processed. {fuelByLine.get(line.id)!.warnings.join(' ')}</p>}
            <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-red-700 hover:bg-red-50" aria-label={`Remove ${line.description}`} onClick={()=>edit(e.id,{lines:e.lines.filter(x=>x.id!==line.id)})}><Trash2 className="h-4 w-4"/></button>
          </div>)}</div>:<p className="text-xs text-gray-500">No contents recorded. You can fill this in later.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {(['food','water','fuel'] as const).map(category=><button key={category} type="button" className={small} disabled={e.lines.length>=80} onClick={()=>edit(e.id,{lines:[...e.lines,newLine(category)]})}><Plus className="h-3.5 w-3.5"/> Add {category}</button>)}
          </div>
        </div>
        {eventIssues.length>0&&<div className="mt-4 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {eventIssues.slice(0,8).map((issue,i)=><p key={`${issue.code}-${i}`}><AlertTriangle className="mr-1 inline h-3 w-3"/>{issue.message}</p>)}
          {eventIssues.length>8&&<p>+{eventIssues.length-8} more warnings</p>}
        </div>}
        </div>}
      </article>;
    })}</div>}
    <button type="button" className={small} disabled={!days.length||eventCount>=250} onClick={add}><Plus className="h-4 w-4"/> Add resupply pickup</button>
    {!days.length&&<p className="text-xs text-amber-800">Add itinerary days before scheduling a resupply.</p>}
    <p className="text-xs leading-5 text-gray-500">Daily order is controlled by the Earlier/Later buttons. Times and route-stop positions are checked for conflicts, but don&apos;t silently reorder your entries. This plan is saved privately with your consumables data.</p>
  </div>;
}


