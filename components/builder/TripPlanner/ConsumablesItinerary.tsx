"use client";

import {mealWaterQuantity,mealFuelCoverage,plannedFoodMass} from '@/lib/meal-resources';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Droplets, Flame, Package, Utensils, X, Pencil, Search, SlidersHorizontal } from "lucide-react";
import { useTripFoodDraft } from "@/components/builder/TripFoodDraft";
import type { PackLine } from "@/lib/pack-analysis";
import type { PlannerDay, Waypoint } from "@/lib/trip-planner";
import type { RouteWorkspaceControls } from "./TripRoute";
import { CONSUMABLE_MODE_REQUEST, type ConsumableModeRequest, type EventScope, type ModeEvent, type ResourceFilter } from "@/lib/itinerary-consumables";
import { consolidateOvernightStops, inheritedOvernightForDay } from "@/lib/overnight-handoffs";
import { calculateDayItinerary } from "@/lib/itinerary-timing";
import { clockLabel } from "@/lib/route-analysis-insights";
import { compactDayRouteSummary } from "@/lib/route-day-summary";
import { waypointType } from "@/lib/waypoint-map";
import { waterAvailabilityLabel } from "@/lib/water-itinerary";
import {matchesLedgerRow} from "@/lib/itinerary-ledger-view";
import {presentItineraryEvent, isTimelineEvent, refillProjection, itineraryEventWarnings} from "@/lib/itinerary-event-presentation";
import DailyResourceSummary, {SupplySummary} from "./DailyResourceSummary";
import {waterArrivalBalances} from "@/lib/water-assessment-view";
import {readPrivateResources} from "@/lib/trip-resources";
import StopSelectPicker from "./StopSelectPicker";
import WaypointIcon from "./WaypointIcon";
import EventAddMenu from "./EventAddMenu";
import ConsumableEventDialog from "./ConsumableEventDialog";

import ResupplyPickupDialog from "./ResupplyPickupDialog";
import {summarizePickupContents} from "@/lib/resupply-edit";
import { itineraryStopDistances } from "@/lib/itinerary-stop-distance";
import ItineraryWarnings from "./ItineraryWarnings";

type Edit={category:'water'|'fuel'|'food'|'resupply';scope:EventScope;initialRefill?:boolean};
const filters=[['all','All',Package],['food','Food',Utensils],['water','Water',Droplets],['fuel','Fuel',Flame],['resupply','Resupply',Package]] as const;
const categoryInfo={food:{Icon:Utensils,color:'text-green-800',name:'Meal'},water:{Icon:Droplets,color:'text-sky-700',name:'Water event'},fuel:{Icon:Flame,color:'text-amber-800',name:'Fuel event'},resupply:{Icon:Package,color:'text-gray-600',name:'Resupply'}};
const small='inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-green-800 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40';
const dateLabel=(date:PlannerDay['date'])=>new Date(date).toLocaleDateString('en-CA',{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'});

export default function ConsumablesItinerary({buildId,route,days,packLines,people,tripLogistics,renderDaySummary,rateLpkmOverride,rateEditor,rateAdvancedEditor}:{buildId:string;tripLogistics?:unknown;rateLpkmOverride?:number|null;rateEditor?:(scope:{dayIds:string[];label:string})=>ReactNode;rateAdvancedEditor?:ReactNode;route:RouteWorkspaceControls;days:PlannerDay[];packLines:PackLine[];people:number;renderDaySummary:(day:PlannerDay)=>ReactNode}){
 const {plan,report,updatePlan,saving,dirty,status,save,commitEventPlan}=useTripFoodDraft();
 const [editor,setEditor]=useState<Edit|null>(null);
 const [settingsOpen,setSettingsOpen]=useState(true);
 const [collapsedUnplaced,setCollapsedUnplaced]=useState<ReadonlySet<string>>(()=>new Set());
 const [search,setSearch]=useState('');
 const [requestedDay,setRequestedDay]=useState('all');
 const searchInput=useRef<HTMLInputElement>(null);
 const scroll=useRef<HTMLDivElement>(null);
 const selectedNode=useRef<HTMLDivElement>(null);
 const orderedDays=useMemo(()=>[...days].sort((a,b)=>+new Date(a.date)-+new Date(b.date)),[days]);
 const points=useMemo(()=>consolidateOvernightStops(route.points,orderedDays).points,[route.points,orderedDays]);
 const inherited=useMemo(()=>new Map(orderedDays.flatMap(d=>{const h=inheritedOvernightForDay(points,orderedDays,d.id);return h?[[d.id,h.point.id] as const]:[];})),[points,orderedDays]);
 const events=useMemo(()=>report.itineraryEvents(points,inherited).filter(isTimelineEvent),[report,points,inherited]);
 const rateLpkm=rateLpkmOverride!==undefined?rateLpkmOverride:readPrivateResources(tripLogistics).settings.rateLpkm;
 const blocked=route.readOnly||route.dirty||route.pending;
 const arrivals=useMemo(()=>waterArrivalBalances(report,true),[report]);
 const distanceByDay=useMemo(()=>new Map(orderedDays.map(day=>[day.id,itineraryStopDistances(route.points,orderedDays,day.id)])),[route.points,orderedDays]);
 const filter=route.resourceFilter;
 const shownFilters=filters;
 const selectedDay=route.activeDayId??points.find(p=>p.id===route.selectedId)?.dayId;
 const selectionKey=JSON.stringify([selectedDay,route.selectedId]);
 const [previousSelection,setPreviousSelection]=useState('');
 if(previousSelection!==selectionKey){
   setPreviousSelection(selectionKey);
   if(selectedDay&&route.selectedId&&requestedDay!=='all'&&requestedDay!==selectedDay)setRequestedDay(selectedDay);
 }
 // Dirty or pending geometry must not retain an open resource editor.
 if(blocked&&editor)setEditor(null);
 const mapRequest=route.mapSelectionRequest??0;
 const [lastMapSelection,setLastMapSelection]=useState(mapRequest);
 if(lastMapSelection!==mapRequest){
   setLastMapSelection(mapRequest);
   setSearch('');
   if(selectedDay&&requestedDay!=='all'&&requestedDay!==selectedDay)setRequestedDay(selectedDay);
 }
 const [handledWaterRequest,setHandledWaterRequest]=useState<number|null>(null);
 const waterRequest=route.waterEditorRequest;
 if(waterRequest&&!blocked&&handledWaterRequest!==waterRequest.request){
   const point=points.find(p=>p.id===waterRequest.id&&p.kind==='water');
   if(point?.dayId){
     setHandledWaterRequest(waterRequest.request);
     setSearch('');setRequestedDay('all');
     const refill=plan.water?.events.find(e=>e.kind==='refill'&&e.dayId===point.dayId&&e.waypointId===point.id);
     setEditor({category:'water',scope:{dayId:point.dayId,stopId:point.id,eventId:refill?.id},initialRefill:true});
   }
 }
 const dayFilter=orderedDays.some(day=>day.id===requestedDay)?requestedDay:'all';
 const searching=search.trim().length>0;
 const matchingEvents=useMemo(()=>events.filter(event=>matchesLedgerRow(event,filter,search)),[events,filter,search]);
 const matchingIds=new Set(matchingEvents);
 const matchingCount=matchingEvents.filter(event=>dayFilter==='all'||event.dayId===dayFilter).length;
 const hasResupplyStop=filter==='resupply'&&!searching&&points.some(p=>p.kind==='resupply'&&(dayFilter==='all'||p.dayId===dayFilter));
 const orphanedPickups=(plan.resupplyPlan?.events??[]).filter(e=>!orderedDays.some(d=>d.id===e.dayId));
 const expandedSelection=useRef('');
 const {selectedId,expandedDayIds,setDayExpanded}=route;
 useEffect(()=>{
   if(expandedSelection.current===selectionKey)return;
   expandedSelection.current=selectionKey;
   if(selectedDay&&selectedId&&!expandedDayIds.includes(selectedDay))setDayExpanded(selectedDay,true);
 },[selectionKey,selectedDay,selectedId,expandedDayIds,setDayExpanded]);
 useEffect(()=>{if(route.selectedId)selectedNode.current?.scrollIntoView({block:'nearest',behavior:'smooth'});},[route.selectedId,selectedDay,route.expandedDayIds,route.mapSelectionRequest,search,dayFilter]);
 // An in-flight or dirty route is never used to create resource references.

 // Explicit navigation from Analysis or Consumption should not retain an old search/day restriction.
 useEffect(()=>{const reset=(event:Event)=>{if((event as CustomEvent<ConsumableModeRequest>).detail?.buildId!==buildId)return;setSearch('');setRequestedDay('all');setEditor(null);};window.addEventListener(CONSUMABLE_MODE_REQUEST,reset);return()=>window.removeEventListener(CONSUMABLE_MODE_REQUEST,reset);},[buildId]);
 useEffect(()=>{const close=()=>{setEditor(null);};window.addEventListener('trailpicker:build-replaced',close);return()=>window.removeEventListener('trailpicker:build-replaced',close);},[]);
 const visible=(event:ModeEvent)=>matchingIds.has(event);
 function open(category:Edit['category'],scope:EventScope){if(blocked)return;setEditor({category,scope});}
 function editEvent(event:ModeEvent){if(event.derived||blocked)return;if(event.category==='resupply'){open('resupply',{dayId:event.dayId,stopId:event.stopId,eventId:event.id});return;}open(event.category,{dayId:event.dayId,stopId:event.stopId,after:event.after,eventId:event.id});}
 function eventRows(rows:ModeEvent[],unplaced=false){const warnings=itineraryEventWarnings(rows,filter);const timing=unplaced?warnings.find(warning=>warning.id==='unplaced-timing'):undefined;return rows.length>0&&<><div className={`divide-y divide-gray-100 ${unplaced?'':'border-t border-gray-100'}`}>{rows.map(event=>{
  const {Icon,color}=categoryInfo[event.category];
  const display=presentItineraryEvent(event,filter);
  const refill=refillProjection(event);
  const remainingLabel=(liters:number,clean=false)=>{
    const status=report.sources.waterEventBalanceStatus(event.dayId,event.outcome!.sourceId);
    return status==='unknown'?'Remaining water uncertain':`${Number(liters.toFixed(2))} L${clean?' clean':''} remaining (${status==='conditional'?'conditional':'est.'})`;
  };
  const meal=event.category==='food'?plan.mealEvents?.find(m=>m.id===event.id):undefined;
  const mealWater=meal?mealWaterQuantity(plan,meal):null;
  const mealFuel=meal?mealFuelCoverage(plan,meal):'separate';
  const foodMass=meal?plannedFoodMass(plan,meal.dayId,meal.id):null;
  const pickup=event.category==='resupply'?plan.resupplyPlan?.events.find(p=>p.id===event.id):undefined;
  if(pickup){const contents=summarizePickupContents(pickup,filter);const point=points.find(p=>p.id===event.stopId);const label=point?'Resupply':pickup.name;
   return <div key={`resupply:${pickup.id}`} className="space-y-2.5 px-3 py-3">
    <div className="flex items-center gap-2"><Package className="h-4 w-4 shrink-0 text-gray-600"/><div className="min-w-0 flex-1"><p className="break-words text-xs font-semibold text-gray-900">{label}</p><p className="text-[11px] capitalize text-gray-500">{pickup.status.replaceAll('-',' ')}</p></div>
    {!route.readOnly&&<button type="button" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-green-900 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40" disabled={blocked} aria-label={`Edit ${pickup.name}`} onClick={()=>editEvent(event)}><Pencil className="h-4 w-4"/></button>}</div>
    {contents.length?<div className="space-y-2 pl-6">{contents.map(row=>{const info=categoryInfo[row.category];return <div key={row.category} className="flex items-center gap-2 text-xs"><info.Icon className={`h-3.5 w-3.5 ${info.color}`}/><span className="capitalize text-gray-700">{row.category}</span><span className={`ml-auto text-right font-semibold tabular-nums ${info.color}`}>{row.amount}</span></div>;})}</div>:<p className="pl-6 text-xs text-gray-500">No supplies added</p>}
   </div>;}

  if(event.outcome?.origin==='automatic-water'&&event.after&&event.outcome.kind==='consume')return <div key={`walking:${event.id}`} className="min-w-0 space-y-1 px-3 py-2.5">
    <div className="flex items-center gap-2 text-xs"><Droplets className="h-3.5 w-3.5 shrink-0 text-sky-600"/><span className="min-w-0 flex-1 text-gray-700">Estimated drinking</span><span className="font-medium tabular-nums text-sky-800">{display.amount}</span></div>
    {!unplaced&&event.outcome.cleanBalanceAfter!=null&&<p className="pl-5 text-[11px] text-gray-500">{remainingLabel(event.outcome.cleanBalanceAfter)}</p>}
   </div>;
  return <div key={`${event.category}:${event.derived?'derived':'native'}:${event.id}`} className="min-w-0 px-3 py-2.5">
    <div className="flex min-w-0 items-center gap-2.5">
      <Icon className={`h-4 w-4 shrink-0 ${color}`} aria-hidden="true"/>
      <div className="min-w-0 flex-1"><p className="break-words text-xs font-semibold capitalize text-gray-900">{display.label}</p>
        {display.detail&&<p className="mt-0.5 break-words text-[11px] text-gray-500">{display.detail}</p>}
        {!unplaced&&!refill&&event.category==='water'&&event.outcome?.balanceAfter!=null&&<p className="mt-0.5 text-[11px] text-gray-500">{remainingLabel(event.outcome.cleanBalanceAfter??event.outcome.balanceAfter,event.outcome.cleanBalanceAfter!=null)}</p>}
      </div>
      {display.amount&&<span className={`max-w-[38%] break-words text-right text-xs font-semibold tabular-nums ${color}`}>{display.amount}{refill?<span className="block text-[10px] font-normal text-gray-500">{event.outcome?.balanceAfter!=null?remainingLabel(event.outcome.cleanBalanceAfter??event.outcome.balanceAfter,event.outcome.cleanBalanceAfter!=null):'Projected refill'}</span>:display.amountNote&&<span className="block text-[10px] font-normal text-gray-500">{display.amountNote}</span>}</span>}
      {!route.readOnly&&!event.derived&&<button type="button" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-green-900 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40" disabled={blocked} title={`Edit ${display.label}`} aria-label={`Edit ${display.label}`} onClick={()=>editEvent(event)}><Pencil className="h-4 w-4" aria-hidden="true"/></button>}
    </div>
    {meal&&<div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-6 text-[11px] tabular-nums">
      {(filter==='all'||filter==='food')&&<span className="inline-flex items-center gap-1 text-green-800"><Utensils className="h-3 w-3"/>{foodMass===null?'Food not quantified':`−${Number(foodMass.toFixed(1))} g`}</span>}
      {(filter==='all'||filter==='water')&&meal.waterFromMeal&&mealWater!==0&&<span className="inline-flex items-center gap-1 text-sky-800"><Droplets className="h-3 w-3"/>{mealWater===null?'Water unspecified':`−${mealWater} L`}</span>}
      {(filter==='all'||filter==='fuel')&&meal.fuelFromMeal&&mealFuel==='meal'&&meal.fuelGrams!==0&&<span className="inline-flex items-center gap-1 text-orange-800"><Flame className="h-3 w-3"/>{meal.fuelGrams===undefined?'Fuel unspecified':`−${meal.fuelGrams} g${meal.fuelAmountBasis==='estimate'?' (est.)':''}`}</span>}
      {(filter==='all'||filter==='fuel')&&meal.fuelFromMeal&&mealFuel!=='meal'&&<span className="text-gray-500">{mealFuel==='daily'?'Fuel in daily total':mealFuel==='linked'?'Fuel in linked events':''}</span>}
    </div>}
  </div>;
 })}</div><ItineraryWarnings warnings={warnings.filter(warning=>!timing||warning.id!==timing.id)}/>{timing&&<p className="border-t border-gray-100 px-3 py-2 text-[11px] leading-relaxed text-gray-500">{timing.detail}</p>}</>;}
 function addActions(scope:EventScope,point?:Waypoint,inheritedVisit=false){if(route.readOnly||searching)return null;const available=(['food','water','fuel'] as const).filter(id=>(filter==='all'||id===filter)&&(!inheritedVisit||id==='food')&&(!scope.after||id!=='food'));
 const pickupAction=!inheritedVisit&&!scope.after&&point?.kind==='resupply'&&(filter==='all'||filter==='resupply');
 if(!available.length&&!pickupAction)return null;
 return <div className="border-t border-gray-100 px-3 py-1.5">
   <div className="flex flex-wrap items-center gap-2">
     {available.length>0&&<EventAddMenu categories={available} disabled={blocked} className={small} label={point?`Add event at ${point.name}`:'Add unplaced event'} onChoose={category=>open(category,scope)}/>}
     {!inheritedVisit&&!scope.after&&point?.kind==='water'&&(filter==='all'||filter==='water')&&!plan.water?.events.some(e=>e.kind==='refill'&&e.dayId===scope.dayId&&e.waypointId===point.id)&&<button type="button" className={small} disabled={blocked} onClick={()=>{const existing=plan.water?.events.find(e=>e.kind==='refill'&&e.dayId===scope.dayId&&e.waypointId===point.id);setEditor({category:'water',scope:{...scope,eventId:existing?.id},initialRefill:true});}}><Droplets className="h-3.5 w-3.5"/> Plan refill</button>}
     {pickupAction&&<button type="button" disabled={blocked} className={small} onClick={()=>open('resupply',scope)}><Package className="h-3.5 w-3.5"/> {plan.resupplyPlan?.events.some(e=>e.dayId===scope.dayId&&e.waypointId===scope.stopId)?'Edit resupply':'Plan resupply'}</button>}
   </div>
 </div>;
 }
 function endingBalances(dayId:string){
  return <div role="region" aria-label="Remaining supplies" className="@container min-w-0 rounded-lg border border-gray-200 bg-white p-3"><SupplySummary title="Remaining supplies" balances={report.dayBalances(dayId)?.end}/></div>;
 }

 return <div ref={scroll} className="min-w-0 space-y-3 xl:h-full xl:overflow-y-auto xl:overscroll-contain xl:pr-2" aria-label="Consumables itinerary">
  <div className="sticky top-0 z-10 space-y-2 border-b border-gray-200 bg-[#f6f7f8] pb-2.5 pt-1">
    <div className="flex flex-wrap items-center gap-1 rounded-lg border border-gray-200 bg-white p-1" role="group" aria-label="Resource filter">
      {shownFilters.map(([id,label,Icon])=>(
        <button type="button" key={id} aria-pressed={filter===id}
          className={`inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-green-700 ${filter===id?'bg-green-50 font-semibold text-green-900':'text-gray-600 hover:bg-gray-100 hover:text-gray-900'}`}
          onClick={()=>route.setResourceFilter(id as ResourceFilter)}>
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/>{label}
        </button>
      ))}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-[112px] flex-[1]">
        <StopSelectPicker label="Trip day" hideLabel value={dayFilter}
          options={[{value:'all',label:'All days'},...orderedDays.map((day,index)=>({value:day.id,label:`Day ${index+1}`}))]}
          onChange={next=>{setRequestedDay(next);if(next!=='all')route.setDayExpanded(next,true);}}/>
      </div>
      <div className="flex h-[38px] min-w-[160px] flex-[2] items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 focus-within:border-green-600 focus-within:ring-1 focus-within:ring-green-600">
        <Search className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true"/>
        <input ref={searchInput} type="search" aria-label="Find event" placeholder="Search events" value={search}
          onChange={event=>setSearch(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"/>
        {search.length>0&&<button type="button" aria-label="Clear search" title="Clear search"
          className="-mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-green-700"
          onClick={()=>{setSearch('');searchInput.current?.focus();}}><X className="h-4 w-4" aria-hidden="true"/></button>}
      </div>
    </div>

  {status&&!route.readOnly&&<div role="alert" className="flex items-center gap-2 text-xs text-red-700"><span>{status}</span><button type="button" className={small} disabled={saving} onClick={()=>void save()}>Retry</button></div>}{!status&&(saving||dirty)&&!route.readOnly&&<p className="text-xs text-gray-500" role="status">{saving?'Saving supplies…':'Unsaved supplies'}</p>}</div>
  {!searching&&!route.readOnly&&(filter==='all'||filter==='water'||filter==='fuel')&&<section aria-label="Trip resource settings" className="min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-[0_2px_5px_#11182706]">
   <div className="flex items-center justify-between gap-2 px-4 py-3">
    <h3 className="text-[15px] font-semibold tracking-[-0.25px] text-gray-900">Settings</h3>
    {settingsOpen?<button type="button" aria-label="Close resource settings" aria-controls="consumables-resource-settings" aria-expanded={true} onClick={()=>setSettingsOpen(false)} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-green-700"><X className="h-4 w-4" aria-hidden="true"/></button>:<button type="button" aria-expanded={false} aria-controls="consumables-resource-settings" onClick={()=>setSettingsOpen(true)} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-green-900 transition-colors hover:border-green-200 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-700"><SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true"/>Show settings</button>}
   </div>
   <div id="consumables-resource-settings" hidden={!settingsOpen} className="space-y-3.5 border-t border-gray-200 px-4 pb-3 pt-4">
   {(filter==='all'||filter==='water')&&rateEditor?.(dayFilter==='all'?{dayIds:orderedDays.map(day=>day.id),label:'Entire trip'}:{dayIds:[dayFilter],label:`Day ${orderedDays.findIndex(day=>day.id===dayFilter)+1}`})}
   <details className="group/water-advanced border-t border-gray-200 pt-2 text-xs text-gray-600"><summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-2 rounded-md font-medium text-gray-600 transition-colors hover:text-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 [&::-webkit-details-marker]:hidden"><span>Advanced settings</span><ChevronDown className="h-4 w-4 shrink-0 text-gray-500 transition-transform group-open/water-advanced:rotate-180" aria-hidden="true"/></summary><div className="space-y-3 pb-1 pt-2">
    {(filter==='all'||filter==='water')&&rateAdvancedEditor}
    {(filter==='all'||filter==='water')&&<label className="flex items-center justify-between gap-2">Minimum clean-water reserve (L)<input className="w-24 rounded-md border border-gray-200 px-2 py-1.5 text-sm" type="number" min="0" max="100" step="0.25" disabled={blocked} value={plan.water?.reserveLiters??0} onChange={e=>{const value=Number(e.target.value);if(Number.isFinite(value)&&value>=0&&value<=100)updatePlan(current=>({...current,water:{...(current.water??{startingLiters:0,countInPack:true,containers:[],events:[]}),reserveLiters:value}}),true);}}/></label>}
    {(filter==='all'||filter==='fuel')&&<label className="flex items-center justify-between gap-2">Minimum fuel reserve (g)<input className="w-24 rounded-md border border-gray-200 px-2 py-1.5 text-sm" type="number" min="0" max="100000" step="1" disabled={blocked} value={plan.fuelPlan?.reserveGrams??0} onChange={e=>{const value=Number(e.target.value);if(Number.isFinite(value)&&value>=0&&value<=100000)updatePlan(current=>({...current,fuelPlan:{...(current.fuelPlan??{mode:'supplies',version:1,supplies:[],days:[],countContentsInPack:true,reserveGrams:0}),reserveGrams:value}}),true);}}/></label>}
   </div></details>
   </div>
  </section>}
  {!orderedDays.length&&<p className="rounded-lg border border-gray-200 p-3 text-sm text-gray-600">Set trip dates to plan daily events.</p>}
  {(searching||filter!=='all'&&filter!=='water')&&!matchingCount&&!hasResupplyStop&&<p className="rounded-lg bg-white p-3 text-xs text-gray-600">No matching events.</p>}
  {orderedDays.map((day,index)=>{if(dayFilter!=='all'&&day.id!==dayFilter)return null;const openDay=searching||route.expandedDayIds.includes(day.id);const stops=points.filter(p=>p.dayId===day.id);const handoff=inheritedOvernightForDay(points,orderedDays,day.id);const dayEvents=events.filter(e=>e.dayId===day.id);if(searching&&!dayEvents.some(visible))return null;const free=dayEvents.filter(e=>e.stopId===null&&visible(e));const dayScope={dayId:day.id,stopId:null};const metrics=route.metrics.dayMetrics.find(m=>m.dayId===day.id);const summary=metrics?compactDayRouteSummary(metrics):null;const timing=openDay?calculateDayItinerary(points,day,route.paceKmh,route.breakSettings,orderedDays):null;
  const distanceById=distanceByDay.get(day.id)??new Map<string,number>();
  const visits=[...(handoff?[{point:handoff.point,inherited:true}]:[]),...stops.map(point=>({point,inherited:false}))];
  return <section key={day.id} className={`space-y-2 rounded-lg pb-3 ${route.activeDayId===day.id?'bg-green-50/45':''}`}>
    <header className="rounded-lg px-2 py-2">
      <button type="button" className="flex w-full items-start gap-2 rounded-md text-left hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-green-700" aria-expanded={openDay} disabled={searching} onClick={()=>route.setDayExpanded(day.id,!openDay)}>
        <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-gray-600 ${openDay?'':'-rotate-90'}`} aria-hidden="true"/>
        <h3 className="min-w-0 flex-1 text-base font-bold text-gray-950">{dateLabel(day.date)}</h3>
      </button>
      <div className="mt-1 min-w-0 pl-6">
        {renderDaySummary(day)}
        {summary&&<p className="mt-1 text-xs text-green-900" title={summary.title}>{summary.text}</p>}
      </div>
    </header>
    {openDay&&<div className="space-y-2 px-1">{!searching&&<DailyResourceSummary dayId={day.id} dayNumber={index+1} plan={plan} report={report} allowFuelSetup={!!rateEditor} rateLpkm={rateLpkm} filter={filter} blocked={blocked} onChange={change=>updatePlan(change,true)}/>} {visits.map(({point,inherited:inheritedVisit},i)=>{const scope={dayId:day.id,stopId:point.id};const rows=dayEvents.filter(e=>e.stopId===point.id&&!e.after&&visible(e)&&(!inheritedVisit||e.category==='food'||e.outcome?.origin==='automatic-water'));const t=timing?.stops.find(t=>t.id===point.id);const selected=route.selectedId===point.id&&selectedDay===day.id;const color=waypointType(point.kind).color;const gapScope={dayId:day.id,stopId:point.id,after:true};const gapRows=dayEvents.filter(e=>e.stopId===point.id&&e.after&&visible(e));const next=visits[i+1]?.point;const arrival=arrivals.get(day.id)?.get(point.id);const showArrival=!searching&&(filter==='all'||filter==='water')&&arrival!==undefined;
      return <Fragment key={`${day.id}:${point.id}`}>{((!searching&&(filter!=='resupply'||point.kind==='resupply'&&!inheritedVisit))||rows.length>0||gapRows.length>0)&&<div ref={selected?selectedNode:undefined} className={`overflow-hidden rounded-xl border bg-white shadow-sm ${selected?'border-green-500 ring-1 ring-green-200':'border-gray-200'}`}><button type="button" onClick={()=>inheritedVisit?route.selectOvernightStart(point,day.id):route.selectStop(point)} className="flex w-full items-center gap-2.5 p-3 text-left hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-green-700"><span style={{backgroundColor:color}} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white"><WaypointIcon kind={point.kind}/></span><span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold text-gray-950">{point.name}</span><span className="block text-xs text-gray-500">{inheritedVisit&&handoff?`0.0 km · Start · Shared with Day ${handoff.fromDayNumber}`:`${distanceById.get(point.id)===undefined?`${route.points.findIndex(p=>p.id===point.id)+1}.`:`${(distanceById.get(point.id)!/1000).toFixed(1)} km ·`} ${waypointType(point.kind).label}`}</span>{point.kind==='water'&&!inheritedVisit&&<span className="block text-[11px] text-gray-500">{waterAvailabilityLabel(point.resource)}</span>}{showArrival&&<span className="mt-0.5 block text-[11px] font-medium text-sky-800">{arrival===null?'Water on arrival uncertain':`${Number(arrival.toFixed(2))} L clean on arrival (${report.sources.waterArrivalStatus(day.id,point.id)==='conditional'?'conditional':'est.'})`}</span>}</span>{(t?.scheduledMinutes??t?.arrivalMinutes)!=null&&<span className="shrink-0 text-right text-xs text-gray-700"><span className="block font-medium">{clockLabel((t?.scheduledMinutes??t?.arrivalMinutes)! )}</span><span className="text-[10px] text-gray-500">{t?.scheduledMinutes!=null?'Scheduled':'Est. arrival'}</span></span>}</button>{eventRows(rows)}{addActions(scope,point,inheritedVisit)}</div>}
      {(gapRows.length>0||!inheritedVisit&&!searching&&(filter==="all"||filter==="water"||filter==="fuel"))&&<div className="ml-4 min-w-0 border-l-2 border-gray-200 pl-3"><div className="flex min-w-0 items-center justify-between gap-1 py-1"><p className="min-w-0 text-[11px] text-gray-500">{next?"Between stops":"After last stop"}</p>{!inheritedVisit&&!route.readOnly&&!searching&&(filter==="all"||filter==="water"||filter==="fuel")&&<EventAddMenu categories={(['water','fuel'] as const).filter(id=>filter==='all'||filter===id)} disabled={blocked} className={small} label={`Add event after ${point.name}`} onChoose={category=>open(category,gapScope)}/>}</div>{gapRows.length>0&&<div className="overflow-hidden rounded-lg border border-gray-200 bg-white">{eventRows(gapRows)}</div>}</div>}
      </Fragment>;
     })}
     {!visits.length&&!searching&&!route.readOnly&&(filter==='all'||filter==='food'||filter==='water'||filter==='fuel')&&<div className="flex justify-end"><EventAddMenu categories={(['food','water','fuel'] as const).filter(id=>filter==='all'||filter===id)} disabled={blocked} className={small} label="Add day event" onChoose={category=>{setCollapsedUnplaced(previous=>{const next=new Set(previous);next.delete(day.id);return next;});open(category,dayScope);}}/></div>}
     {free.length>0&&<div className="min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <button type="button" aria-expanded={searching||!collapsedUnplaced.has(day.id)} onClick={()=>setCollapsedUnplaced(previous=>{const next=new Set(previous);if(next.has(day.id))next.delete(day.id);else next.add(day.id);return next;})} disabled={searching} className="flex w-full min-w-0 items-center gap-2.5 p-3 text-left hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-green-700"><span className="min-w-0 flex-1 text-sm font-semibold text-gray-900">Unplaced events <span className="font-normal text-gray-500">({free.length})</span></span><ChevronDown className={`h-4 w-4 shrink-0 text-gray-500 ${searching||!collapsedUnplaced.has(day.id)?'rotate-180':''}`} aria-hidden="true"/></button>
      {(searching||!collapsedUnplaced.has(day.id))&&<div className="border-t border-gray-100">{eventRows(free,true)}</div>}
     </div>}
     {!searching&&endingBalances(day.id)}</div>}
   </section>;
  })}
  {!searching&&(filter==='all'||filter==='resupply')&&orphanedPickups.length>0&&<section className="rounded-lg border border-gray-200 bg-white p-3">
   <h3 className="mb-2 text-sm font-semibold">Pickups without a trip day</h3>
   {orphanedPickups.map(pickup=><div key={pickup.id} className="flex items-center justify-between gap-2 py-1 text-xs"><span>{pickup.name}</span>{!route.readOnly&&<button type="button" className={small} disabled={blocked} onClick={()=>open('resupply',{dayId:pickup.dayId,stopId:pickup.waypointId??null,eventId:pickup.id})}>Edit pickup</button>}</div>)}
 </section>}
 {editor&&editor.category!=='resupply'&&!blocked&&<ConsumableEventDialog key={`${editor.category}:${editor.scope.dayId}:${editor.scope.stopId}:${!!editor.scope.after}:${editor.scope.eventId??'new'}`} category={editor.category} scope={editor.scope} days={orderedDays} points={points} people={people} packLines={packLines} disabled={blocked} initialRefill={editor.initialRefill} report={report} onClose={()=>setEditor(null)}/>}
 {editor?.category==='resupply'&&!blocked&&<ResupplyPickupDialog key={`${editor.scope.dayId}:${editor.scope.stopId}:${editor.scope.eventId??'new'}`} scope={editor.scope} days={orderedDays} report={report} plan={plan} commitEventPlan={commitEventPlan} dirty={dirty} saving={saving} save={save} onClose={()=>setEditor(null)}/>}
 </div>;
}






