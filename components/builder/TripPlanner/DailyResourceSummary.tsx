"use client";
import {Droplets,Flame,Utensils,ChevronDown,AlertTriangle,Clock,MapPin,Info} from 'lucide-react';
import type {FoodPlan} from '@/lib/food-plan';
import type {ConsumablesReport,ReportBalance,ReportDayBalances} from '@/lib/consumables-report';
import type {Waypoint} from '@/lib/trip-planner';
import {type ResourceFilter} from '@/lib/itinerary-consumables';
import type {FuelPlan} from '@/lib/fuel-system';
import type {MealFuelRow} from '@/lib/fuel-meals';
import {plannedFoodMass} from '@/lib/meal-resources';
import {dailyFuelUse,dailyWaterWarning} from '@/lib/daily-resource-summary';
const grams=(n:number|null|undefined)=>n==null?'Unknown':`${Number(n.toFixed(2))} g`;
const liters=(n:number|null|undefined)=>n==null?'Unknown':`${Number(n.toFixed(2))} L`;
// The opening balance keeps the same precision as the itinerary ledger.
const startingFood=(n:number)=>`${Number((n/1000).toFixed(2))} kg`;
const startingWater=(n:number)=>`${Number(n.toFixed(2))} L`;
const startingFuel=(n:number)=>`${Number(n.toFixed(1))} g`;

function SupplyQuantity({balance,format}:{balance:ReportBalance|undefined;format:(value:number)=>string}) {
 const known=balance?.recorded!=null;
 return <div className="mt-1 min-w-0">
  <p className={`break-words [overflow-wrap:anywhere] font-semibold leading-tight tabular-nums text-base @min-[320px]:text-lg @min-[440px]:text-xl ${known?'text-gray-950':'text-gray-500'}`}>{balance?.recorded==null?'Unknown':format(balance.recorded)}</p>
  {known&&!balance?.complete&&<p className="mt-0.5 text-[11px] text-gray-500">Uncertain</p>}
 </div>;
}
/** Shared presentation for the start and end of each day. Values remain recorded planning balances. */
export function SupplySummary({title,balances}:{title:'Starting supplies'|'Remaining supplies';balances:ReportDayBalances['start']|undefined}){
 return <div className="space-y-2">
   <h4 className="text-sm font-medium text-gray-900">{title}</h4>
   <div className="grid grid-cols-3 gap-2">
    <div className="min-w-0"><p className="flex items-center gap-1.5 text-xs text-gray-500"><Utensils className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/>Food</p><SupplyQuantity balance={balances?.food} format={startingFood}/></div>
    <div className="min-w-0"><p className="flex items-center gap-1.5 text-xs text-gray-500"><Droplets className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/>Water</p><SupplyQuantity balance={balances?.water} format={startingWater}/></div>
    <div className="min-w-0"><p className="flex items-center gap-1.5 text-xs text-gray-500"><Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/>Fuel</p><SupplyQuantity balance={balances?.fuel} format={startingFuel}/></div>
   </div>
  </div>;
}
export default function DailyResourceSummary({dayId,dayNumber,plan,report,rateLpkm,filter,allowFuelSetup=false}:{allowFuelSetup?:boolean;mealFuelRows?:readonly MealFuelRow[];dayId:string;dayNumber:number;plan:FoodPlan;report:ConsumablesReport<Waypoint>;rateLpkm:number|null;filter:ResourceFilter;blocked:boolean;onChange:(next:(current:FoodPlan)=>FoodPlan)=>void}){
 const emptyFuel:FuelPlan={mode:'supplies',version:1,supplies:[],days:[],countContentsInPack:true,reserveGrams:0};
 const fuel=plan.fuelPlan??(allowFuelSetup?emptyFuel:undefined);
 const fuelDay=report.sources.fuel?.days.find(day=>day.dayId===dayId);
 const fuelUse=dailyFuelUse(plan,report.timeline?.events??[],dayId);
 const water=plan.water;
 const waterDay=report.sources.automation?.days.find(day=>day.dayId===dayId);
 const showFuel=(!!fuel||fuelUse.buckets.meal.count>0||fuelUse.buckets.water.count>0)&&(filter==='all'||filter==='fuel');
 const showWater=filter==='all'||filter==='water';
 const showFood=filter==='all'||filter==='food';
 const meals=(plan.mealEvents??[]).filter(m=>m.dayId===dayId);
 const foodMass=showFood&&plan.foods&&plan.meals?plannedFoodMass(plan,dayId):null;
 const foodTimingIssue=report.timeline?.issues.some(i=>i.dayId===dayId&&i.code==='food-timing-unplaced');
 const start=report.dayBalances(dayId)?.start;
 const card="@container min-w-0 space-y-3 rounded-xl border border-gray-200 bg-white p-3.5";
 const warnings=report.sources.waterUncertainty.get(dayId)??[];
 const auto=report.sources.automation?.automaticDrinking!==false;
 const waterTotal=waterDay?.drinkingLiters==null||waterDay.mealWaterUnknown?null:waterDay.drinkingLiters+waterDay.cookingLiters+waterDay.manualLiters;
 const warning=showWater?dailyWaterWarning(report,dayId):null;
 return <section className={card} aria-label={`Day ${dayNumber} supplies and planned consumption`}>
  <SupplySummary title="Starting supplies" balances={start}/>
  {(showFood||showWater||showFuel)&&<div className="space-y-3 border-t border-gray-100 pt-3">
   <h4 className="text-xs font-medium text-gray-600">Planned daily use</h4>
   {showFood&&<div className="space-y-1.5" aria-label={`Day ${dayNumber} food plan`}><div className="flex items-start gap-2.5"><Utensils className="mt-0.5 h-4 w-4 shrink-0 text-green-800" aria-hidden="true"/><div className="min-w-0 flex-1"><p className="text-sm font-medium text-gray-900">Food</p><p className="text-[11px] text-gray-500">{meals.length?`${meals.length} meal${meals.length===1?'':'s'} planned`:'No meals planned'}</p></div><span className="text-sm font-semibold tabular-nums text-gray-900">{meals.length?grams(foodMass):'Not planned'}</span></div>{foodTimingIssue&&<p className="pl-6 text-[11px] text-gray-500">Food uses meal-slot order until all meals and pickups are placed.</p>}</div>}
   {showWater&&<div aria-label={`Day ${dayNumber} water plan`} className="space-y-1.5">
    <div className="flex items-start gap-2.5">
     <Droplets className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" aria-hidden="true"/>
     <div className="min-w-0 flex-1"><p className="text-sm font-medium text-gray-900">Water</p>
      <p className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] leading-4 text-gray-500">
       {auto&&<span>Estimated drinking <span className="font-medium text-gray-700">{liters(waterDay?.drinkingLiters)}</span></span>}
       {!!waterDay?.cookingLiters&&<span>Cooking <span className="font-medium text-gray-700">{liters(waterDay.cookingLiters)}</span></span>}
       {!!waterDay?.manualLiters&&<span>{auto?'Additional use':'Manual use'} <span className="font-medium text-gray-700">{liters(waterDay.manualLiters)}</span></span>}
       {waterDay?.mealWaterUnknown&&<span>Meal water unspecified</span>}
       {!auto&&!waterDay?.manualLiters&&!waterDay?.cookingLiters&&!waterDay?.mealWaterUnknown&&<span>No water-use events planned</span>}
      </p>
     </div>
     <span className="shrink-0 text-right text-sm font-semibold tabular-nums text-gray-950">{waterTotal===null?'Unknown':liters(waterTotal)}{warnings.length>0&&waterTotal!==null&&<span className="block text-[10px] font-normal text-gray-500">Partial forecast</span>}</span>
    </div>
    {!water&&<p className="pl-6 text-xs text-amber-800">Add water containers in Consumables inventory.</p>}
    {waterDay&&rateLpkm!==report.sources.automation?.rateLpkm&&<p className="pl-6 text-xs text-gray-500">Save settings to update the forecast.</p>}
   </div>}
   {showFuel&&<div aria-label={`Day ${dayNumber} fuel plan`} className="space-y-2">
    <div className="flex items-start gap-2.5"><Flame className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden="true"/><div className="min-w-0 flex-1"><p className="text-sm font-medium text-gray-900">Fuel</p><p className="text-[11px] text-gray-500">{fuelUse.legacy?'Existing daily total':fuelUse.buckets.meal.count||fuelUse.buckets.water.count||fuelUse.buckets.additional.count?'From planned events':'No fuel-use events planned'}</p></div><span className="text-right text-sm font-semibold tabular-nums text-gray-900">{fuelUse.unknown?(fuelUse.known?`${grams(fuelUse.known)} + unknown`:'Unknown'):fuelUse.known||Object.values(fuelUse.buckets).some(b=>b.count)?grams(fuelUse.known):'Not planned'}{fuelUse.estimated&&<span className="block text-[10px] font-normal text-gray-500">Includes estimates</span>}</span></div>
    {!fuelUse.legacy&&<div className="space-y-1 pl-6">{([{key:'meal',label:'Meals'},{key:'water',label:'Water treatment'},{key:'additional',label:'Additional use'}] as const).filter(x=>fuelUse.buckets[x.key].count>0).map(({key,label})=>{const b=fuelUse.buckets[key];return <div key={key} className="flex justify-between gap-2 text-xs text-gray-500"><span>{label}</span><span className="tabular-nums">{b.unknown?(b.known?`${grams(b.known)} + unknown`:'Unknown'):grams(b.known)}{b.estimated?' (est.)':''}</span></div>;})}</div>}
    {fuelUse.legacy&&<p className="pl-6 text-[11px] text-gray-500">Preserved from the previous plan. Convert it through Add fuel event before planning additional use.</p>}
    {!plan.fuelPlan&&<p className="pl-6 text-xs text-amber-800">Add fuel supplies in Inventory to assess the remaining balance.</p>}
    {fuelDay?.shortfallGrams!=null&&fuelDay.shortfallGrams>0&&<p className="pl-6 text-xs text-amber-800" role="note">Fuel shortfall: {grams(fuelDay.shortfallGrams)}</p>}
    {fuelDay?.requestedGrams!=null&&fuelDay.shortfallGrams===null&&<p className="pl-6 text-xs text-amber-800" role="note">Available fuel is uncertain.</p>}
   </div>}
  </div>}
  {warning&&<details className="group rounded-lg border border-amber-100 bg-amber-50/60 px-2.5 py-2 text-xs text-amber-900">
   <summary className="cursor-pointer list-none rounded-sm focus-visible:outline-2 focus-visible:outline-amber-700 [&::-webkit-details-marker]:hidden">
    <span className="flex items-center gap-2 font-medium"><AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/><span className="min-w-0 flex-1">{warning.title}</span>{warning.amount!==null&&<span className="shrink-0 font-semibold tabular-nums">{liters(warning.amount)}</span>}<ChevronDown className="h-3.5 w-3.5 shrink-0 group-open:rotate-180" aria-hidden="true"/></span>
    <span className="mt-1 block pl-5 leading-relaxed">{warning.summary}</span>
   </summary>
   <div className="mt-2 space-y-2 border-t border-amber-100 pt-2.5 text-gray-900">
    {warning.locations.length>0&&<div><p className="font-semibold text-gray-900">Affected locations</p><ul className="mt-1.5 space-y-1.5">{warning.locations.map(location=><li key={location} className="flex min-w-0 items-start gap-2"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true"/><span className="min-w-0 break-words text-gray-700">{location}</span></li>)}</ul></div>}
    {warning.reasons.length>0&&<div><p className="font-semibold text-gray-900">Why is this uncertain?</p><ul className="mt-1.5 space-y-2">{warning.reasons.map(reason=>{
     const Icon=reason.title==='Unplaced water events'?Clock:reason.title==='Uncertain refill availability'||reason.title==='Unknown refill quantities'||reason.title==='Drinking estimate missing'||reason.title==='Meal water unspecified'?Droplets:reason.title==='Unmapped daily distance'||reason.title==='Incomplete route distance'?MapPin:Info;
     return <li key={JSON.stringify([reason.title,reason.detail])} className="flex min-w-0 items-start gap-2"><Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true"/><div className="min-w-0 flex-1"><p className="font-medium text-gray-900">{reason.title}</p><p className="mt-0.5 break-words leading-relaxed text-gray-600">{reason.detail}</p></div></li>;
    })}</ul></div>}
    {warning.reasons.length===0&&<p className="leading-relaxed text-gray-600">Based on the recorded supply and planned consumption, not confirmed trail conditions.</p>}
   </div>
  </details>}

 </section>;
}





