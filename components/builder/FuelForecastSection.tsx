"use client";

import {AlertTriangle,BarChart3,CloudSun,ShieldAlert} from 'lucide-react';
import type {FoodPlan} from '@/lib/food-plan';
import type {FuelForecastDaySetting,FuelForecastSettings,FuelPlan} from '@/lib/fuel-system';
import {projectFuelOutlook} from '@/lib/fuel-forecast';

const field='w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-700/10';
const label='block min-w-0 space-y-1 text-xs font-semibold text-gray-700';
const grams=(n:number|null|undefined)=>n==null?'unknown':`${Number(n.toFixed(2))} g`;
const optionalNumber=(s:string,min:number,max:number):number|null=>s.trim()===''?null:Math.max(min,Math.min(max,Number(s)||0));
const defaultSettings=():FuelForecastSettings=>({uncertaintyPercent:null,days:[]});

export default function FuelForecastSection({fuel,projectedFuel,foodPlan,days,onChange}:{
  fuel:FuelPlan;projectedFuel?:FuelPlan;foodPlan:FoodPlan;days:readonly {id:string}[];onChange:(next:FuelPlan)=>void;
}){
  const ids=days.map(d=>d.id);
  const outlook=projectFuelOutlook(foodPlan,projectedFuel??fuel,ids);
  const settings=fuel.forecastSettings??defaultSettings();
  const updateSettings=(next:FuelForecastSettings)=>onChange({...fuel,forecastSettings:next});
  const updateDay=(dayId:string,patch:Partial<FuelForecastDaySetting>)=>{
    const saved=settings.days.find(d=>d.dayId===dayId)??{dayId};
    const changed={...saved,...patch};
    updateSettings({...settings,days:[...settings.days.filter(d=>d.dayId!==dayId),changed]});
  };
  const knownEnds=outlook.days.map(d=>d.endGrams).filter((v):v is number=>v!==null);
  const scale=Math.max(1,...knownEnds,fuel.reserveGrams);
  return <section aria-label="Fuel estimates and forecasting" className="space-y-4 rounded-xl border border-gray-200 bg-white p-4">
    <div className="space-y-1">
      <h4 className="flex items-center gap-2 text-sm font-bold text-gray-900"><CloudSun className="h-4 w-4 text-orange-600"/> Fuel estimates & forecasting</h4>
      {projectedFuel&&projectedFuel.supplies.length>fuel.supplies.length&&<p className="text-xs font-medium text-green-800">Balances include scheduled new supplies from unified Resupply. Manage those arrivals in the Resupply section.</p>}
      <p className="text-xs leading-5 text-gray-600">Set your own uncertainty and environmental adjustment assumptions. Recorded weather, elevation and exposure are context only; TrailPicker does not derive stove efficiency from them. Estimated cooking demand never changes saved fuel inventory.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className={label}>Default estimate uncertainty (%)
        <input className={field} type="number" min="0" max="100" step="1" placeholder="Unknown" value={settings.uncertaintyPercent??''}
          onChange={e=>updateSettings({...settings,uncertaintyPercent:optionalNumber(e.target.value,0,100)})}/>
      </label>
      <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-700">Known meal estimate<br/><strong className="text-base tabular-nums">{grams(outlook.estimatedTotalKnownGrams)}</strong></div>
      <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-700">User-defined estimate interval<br/><strong className="text-base tabular-nums">{outlook.estimatedTotalMinGrams===null?'Unknown':`${grams(outlook.estimatedTotalMinGrams)} – ${grams(outlook.estimatedTotalMaxGrams)}`}</strong></div>
    </div>
    <div className="space-y-3">
      <h5 className="text-xs font-semibold text-gray-900">Day-by-day assumptions</h5>
      {days.map((day,index)=>{
        const saved=settings.days.find(d=>d.dayId===day.id);
        return <div key={day.id} className="space-y-3 rounded-lg border border-gray-200 p-3">
          <p className="text-xs font-bold text-gray-900">Day {index+1}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className={label}>User-estimated change to stove rates (%)
              <input className={field} type="number" min="-90" max="300" step="1" placeholder="No adjustment" value={saved?.environmentalAdjustmentPercent??''}
                onChange={e=>updateDay(day.id,{environmentalAdjustmentPercent:optionalNumber(e.target.value,-90,300)??undefined})}/>
            </label>
            <label className={label}>Uncertainty override (%)
              <input className={field} type="number" min="0" max="100" step="1" placeholder="Use trip default" value={saved?.uncertaintyPercent??''}
                onChange={e=>updateDay(day.id,{uncertaintyPercent:optionalNumber(e.target.value,0,100)??undefined})}/>
            </label>
            <label className={label}>Recorded ambient temperature (°C)
              <input className={field} type="number" min="-80" max="60" step="1" placeholder="Unknown" value={saved?.ambientC??''}
                onChange={e=>updateDay(day.id,{ambientC:optionalNumber(e.target.value,-80,60)})}/>
            </label>
            <label className={label}>Recorded elevation (m)
              <input className={field} type="number" min="-500" max="9000" step="1" placeholder="Unknown" value={saved?.elevationMeters??''}
                onChange={e=>updateDay(day.id,{elevationMeters:optionalNumber(e.target.value,-500,9000)})}/>
            </label>
            <label className={label}>Wind exposure
              <select className={field} value={saved?.windExposure??'unknown'} onChange={e=>updateDay(day.id,{windExposure:e.target.value as FuelForecastDaySetting['windExposure']})}>
                <option value="unknown">Unknown</option><option value="sheltered">Sheltered</option><option value="exposed">Exposed</option>
              </select>
            </label>
            <label className={label}>Notes
              <input className={field} maxLength={400} placeholder="Source of the estimate…" value={saved?.notes??''} onChange={e=>updateDay(day.id,{notes:e.target.value})}/>
            </label>
          </div>
        </div>;
      })}
    </div>
    <div className="space-y-3 border-t border-gray-100 pt-4">
      <h5 className="flex items-center gap-2 text-xs font-semibold text-gray-900"><BarChart3 className="h-4 w-4"/> Forecast and carried-fuel mass</h5>
      <p className="text-xs text-gray-600">Known ledger balances are shown independently of optional meal estimates. Forecast bounds are shown only when every preceding meal allocation and recorded fuel use is sufficiently specified. Mass is contents plus any separately counted tare, not Builder equipment.</p>
      <div className="space-y-2">{outlook.days.map((day,i)=>
        <div key={day.dayId} className="space-y-2 rounded-lg border border-gray-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><strong className="text-gray-900">Day {i+1}</strong><span className="text-gray-600">Recorded end: {grams(day.endGrams)} · fuel carried peak: {grams(day.peakFuelCarriedGrams)}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-gray-100" role="img" aria-label={`Known fuel remaining after Day ${i+1}: ${grams(day.endGrams)}`}>
            {day.endGrams!==null&&<div className="h-full rounded-full bg-green-700" style={{width:`${Math.max(0,Math.min(100,100*day.endGrams/scale))}%`}}/>}
          </div>
          <div className="grid gap-x-4 gap-y-1 text-xs text-gray-600 sm:grid-cols-2">
            <span>Scheduled use: {grams(day.scheduledGrams)}</span>
            <span>Estimated cooking: {grams(day.mealEstimateGrams)}{day.mealEstimateMinGrams!==null?` (${grams(day.mealEstimateMinGrams)}–${grams(day.mealEstimateMaxGrams)})`:''}</span>
            <span>Unallocated cooking estimate: {grams(day.unallocatedGrams)}</span>
            <span>Fuel carried, start → end: {grams(day.fuelCarriedStartGrams)} → {grams(day.fuelCarriedEndGrams)}</span>
            <span>Extra-demand forecast, best: {grams(day.projectedEndBestCaseGrams)}</span>
            <span>Extra-demand forecast, worst: {grams(day.projectedEndWorstCaseGrams)}</span>
            <span>Reserve gap, recorded: {grams(day.reserveGapGrams)}</span>
            <span>Reserve gap, high demand: {grams(day.projectedReserveGapWorstCaseGrams)}</span>
          </div>
          {day.warnings.map((warning,k)=><p key={k} className="flex gap-1.5 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0"/>{warning}</p>)}
        </div>
      )}</div>
    </div>
    <div className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0"/>
      <p>Uncertainty bands are user-defined sensitivity ranges, not measured confidence intervals or evidence that fuel is sufficient. Replayed extra cooking events are assumed to occur after the day’s recorded events. Unverified stove efficiency and fuel type/connector compatibility remain unverified.</p>
    </div>
    {outlook.warnings.map((warning,i)=><p key={i} className="text-xs text-amber-800">{warning}</p>)}
  </section>;
}
