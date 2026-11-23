"use client";

import {useMemo,useState} from 'react';
import {AlertTriangle,FlaskConical,Layers3,Plus,Trash2} from 'lucide-react';
import type {FuelPlan,FuelScenario,FuelType} from '@/lib/fuel-system';
import {FUEL_TYPES,projectFuelPlan} from '@/lib/fuel-system';
import {compareFuelScenario,fuelBundleOptions,optimizeFuelBundle} from '@/lib/fuel-scenarios';

const field='w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-700/10';
const label='block min-w-0 space-y-1 text-xs font-semibold text-gray-700';
const action='inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-800 hover:border-green-300 hover:bg-green-50';
const fmt=(n:number|null|undefined)=>n==null?'unknown':`${Number(n.toFixed(2))} g`;
const numeric=(s:string,min:number,max:number):number|null=>s.trim()===''?null:(Number.isFinite(Number(s))?Math.max(min,Math.min(max,Number(s))):null);
const pretty=(s:string)=>s.replaceAll('-',' ');
const blankScenario=():FuelScenario=>({id:crypto.randomUUID(),name:'Alternative fuel plan',consumptionPercent:100,reserveGrams:null,startingOverrides:[]});

export default function FuelScenariosSection({fuel,days,onChange}: {
  fuel:FuelPlan;days:readonly {id:string}[];onChange:(next:FuelPlan)=>void;
}) {
  const ids=days.map(day=>day.id);
  const [selectedId,setSelectedId]=useState('');
  const [manualTarget,setManualTarget]=useState('');
  const [fuelType,setFuelType]=useState<FuelType|null>(null);
  const [maxContainers,setMaxContainers]=useState(5);
  const scenarios=fuel.scenarios??[];
  const active=scenarios.find(s=>s.id===selectedId)??scenarios[0];
  const update=(patch:Partial<FuelScenario>)=>{
    if(!active)return;
    onChange({...fuel,scenarios:scenarios.map(s=>s.id===active.id?{...s,...patch}:s)});
  };
  const scheduledResupplies=(fuel.events??[]).filter(e=>e.kind==='resupply');
  const scenario=useMemo(()=>active?compareFuelScenario(fuel,active,ids):null,
    // day IDs are serialized to keep the memo stable across harmless parent re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fuel,active,ids.join('|')]);
  const ledger=useMemo(()=>projectFuelPlan(fuel,ids),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fuel,ids.join('|')]);
  const candidateOptions=useMemo(()=>fuelBundleOptions(fuel.supplies),[fuel.supplies]);
  const selectedFuelType=fuelType??candidateOptions[0]?.fuelType??null;
  const target=manualTarget.trim()!==''?numeric(manualTarget,0,100000):
    (ledger.hasUnknownDemand?null:ledger.totalRequestedKnownGrams+fuel.reserveGrams);
  const bundle=useMemo(()=>optimizeFuelBundle(candidateOptions,target,selectedFuelType,{maxContainers}),
    [candidateOptions,target,selectedFuelType,maxContainers]);
  return <section aria-label="Fuel scenarios and bundle comparison" className="space-y-4 rounded-xl border border-gray-200 bg-white p-4">
    <div className="space-y-1">
      <h4 className="flex items-center gap-2 text-sm font-bold text-gray-900"><FlaskConical className="h-4 w-4 text-orange-600"/> Fuel plans & scenarios</h4>
      <p className="text-xs leading-5 text-gray-600">Compare alternatives without touching your actual fuel supplies or chronological events. The model compares <strong>recorded</strong> consumption, not cooking demand that has not been scheduled.</p>
    </div>
    <div className="space-y-3 rounded-xl border border-gray-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className="text-xs font-bold text-gray-900">Saved what-if scenarios</h5>
        <button type="button" className={action} disabled={scenarios.length>=12} onClick={()=>{
          const next=blankScenario();onChange({...fuel,scenarios:[...scenarios,next]});setSelectedId(next.id);
        }}><Plus className="h-3.5 w-3.5"/> Add scenario</button>
      </div>
      {scenarios.length===0?<p className="text-xs text-gray-600">Create a scenario to compare changes in demand, starting fuel or planned resupplies.</p>:<>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <label className={label}>Select scenario
            <select className={field} value={active?.id??''} onChange={e=>setSelectedId(e.target.value)}>
              {scenarios.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <button type="button" className={`${action} self-end text-red-700`} onClick={()=>{
            if(!active)return;
            const remaining=scenarios.filter(s=>s.id!==active.id);
            onChange({...fuel,scenarios:remaining});setSelectedId(remaining[0]?.id??'');
          }}><Trash2 className="h-3.5 w-3.5"/> Remove</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={label}>Scenario name
            <input className={field} maxLength={120} value={active?.name??''} onChange={e=>update({name:e.target.value})}/>
          </label>
          <label className={label}>Recorded demand (% of original)
            <input className={field} type="number" min="0" max="300" step="5" value={active?.consumptionPercent??100} onChange={e=>update({consumptionPercent:numeric(e.target.value,0,300)??100})}/>
          </label>
          <label className={label}>Alternative reserve (g, blank = use saved)
            <input className={field} type="number" min="0" max="100000" step="1" placeholder={String(fuel.reserveGrams)} value={active?.reserveGrams??''} onChange={e=>update({reserveGrams:numeric(e.target.value,0,100000)})}/>
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Skip a planned resupply
            <select className={field} value={active?.omitResupplyEventId??''} onChange={e=>update({
              omitResupplyEventId:e.target.value||undefined,
              ...(active?.moveResupply?.eventId===e.target.value?{moveResupply:undefined}:{})})}>
              <option value="">Keep all arrivals</option>
              {scheduledResupplies.map(e=><option key={e.id} value={e.id}>{fuel.supplies.find(s=>s.id===e.supplyId)?.name??e.supplyId} · {e.dayId}</option>)}
            </select>
          </label>
          <label className={label}>Move a resupply to another day
            <select className={field} value={active?.moveResupply?.eventId??''} onChange={e=>update({
              moveResupply:e.target.value?{eventId:e.target.value,dayId:active?.moveResupply?.dayId??ids[0]??''}:undefined,
              ...(active?.omitResupplyEventId===e.target.value?{omitResupplyEventId:undefined}:{})})}>
              <option value="">No change</option>
              {scheduledResupplies.map(e=><option key={e.id} value={e.id}>{fuel.supplies.find(s=>s.id===e.supplyId)?.name??e.supplyId} · {e.dayId}</option>)}
            </select>
          </label>
          {active?.moveResupply&&<label className={label}>New resupply arrival (start of day)
            <select className={field} value={active.moveResupply.dayId} onChange={e=>update({moveResupply:{...active.moveResupply!,dayId:e.target.value}})}>
              {days.map((d,i)=><option key={d.id} value={d.id}>Day {i+1}</option>)}
            </select>
          </label>}
        </div>
        <details className="space-y-3 rounded-lg border border-gray-200 p-3">
          <summary className="cursor-pointer text-xs font-semibold text-gray-800">Optional starting-quantity changes by fuel supply</summary>
          <div className="grid gap-3 pt-3 sm:grid-cols-2">{fuel.supplies.map(s=>{
            const override=active?.startingOverrides.find(o=>o.supplyId===s.id);
            const max=s.capacityGrams??100000;
            return <label key={s.id} className={label}>{s.name} (saved: {fmt(s.startingGrams)})
              <input type="number" min="0" max={max} step="0.1" className={field} placeholder="Keep saved quantity"
                value={override?.grams??''} onChange={e=>{
                  const grams=numeric(e.target.value,0,max);
                  update({startingOverrides:[...(active?.startingOverrides??[]).filter(o=>o.supplyId!==s.id),
                    ...(grams===null?[]:[{supplyId:s.id,grams}])]});
                }}/>
            </label>;
          })}</div>
          <p className="pt-2 text-xs text-gray-500">Setting 0 g leaves the physical empty container in the scenario. No equipment is added or removed from Builder.</p>
        </details>
        {scenario&&<div className="space-y-3 rounded-lg bg-gray-50 p-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="text-xs text-gray-700">Starting fuel<br/><strong className="text-base">{fmt(scenario.scenarioInitialGrams)}</strong><br/>Saved: {fmt(scenario.baselineInitialGrams)}</div>
            <div className="text-xs text-gray-700">Fuel at trip end<br/><strong className="text-base">{fmt(scenario.scenarioFinalGrams)}</strong><br/>Saved: {fmt(scenario.baselineFinalGrams)}</div>
            <div className="text-xs text-gray-700">Recorded-demand status<br/><strong className="text-base">{scenario.status==='uncertain'?'Uncertain':scenario.status==='known-shortage'?'Known shortfall':'No known shortfall'}</strong><br/>Max reserve gap: {fmt(scenario.scenarioMaxReserveGapGrams)}</div>
          </div>
          <div className="overflow-x-auto"><table className="w-full min-w-[540px] text-left text-xs"><thead><tr className="border-b border-gray-200 text-gray-600"><th className="p-2">Day</th><th className="p-2">Saved end</th><th className="p-2">Scenario end</th><th className="p-2">Scenario shortfall</th><th className="p-2">Reserve gap</th></tr></thead><tbody>{scenario.days.map((d,i)=><tr key={d.dayId} className="border-b border-gray-100"><td className="p-2">{i+1}</td><td className="p-2">{fmt(d.baselineEndGrams)}</td><td className="p-2">{fmt(d.scenarioEndGrams)}</td><td className="p-2">{fmt(d.scenarioShortfallGrams)}</td><td className="p-2">{fmt(d.scenarioReserveGapGrams)}</td></tr>)}</tbody></table></div>
          {scenario.warnings.map((w,i)=><p key={i} className="flex gap-1.5 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0"/>{w}</p>)}
        </div>}
      </>}
    </div>
    <div className="space-y-3 rounded-xl border border-gray-200 p-3">
      <h5 className="flex items-center gap-2 text-xs font-bold text-gray-900"><Layers3 className="h-4 w-4"/> Hypothetical starting-canister combinations</h5>
      <p className="text-xs leading-5 text-gray-600">Compare combinations of your <strong>measured starting supplies</strong>. Each supply acts as a repeatable container example. Only one fuel type is compared at a time. These are quantity and physical-mass comparisons, <strong>not</strong> verified purchases, stove matches, or itinerary-resupply plans.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={label}>Fuel type
          <select className={field} value={selectedFuelType??''} onChange={e=>setFuelType(e.target.value as FuelType)}>
            <option value="">Select type</option>{FUEL_TYPES.map(t=><option key={t} value={t}>{pretty(t)}</option>)}
          </select>
        </label>
        <label className={label}>Target fuel (g, blank = known scheduled use + reserve)
          <input className={field} type="number" min="0" max="100000" step="1" placeholder={ledger.hasUnknownDemand?'Enter a target (unknown usage)':''+Math.round(ledger.totalRequestedKnownGrams+fuel.reserveGrams)} value={manualTarget} onChange={e=>setManualTarget(e.target.value)}/>
        </label>
        <label className={label}>Maximum containers
          <select className={field} value={maxContainers} onChange={e=>setMaxContainers(Number(e.target.value))}>
            {[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-gray-600">Compared target: <strong>{fmt(bundle.targetGrams)}</strong>. {ledger.hasUnknownDemand&&manualTarget.trim()===''?'Unknown daily fuel use means no automatic target.':''}</p>
      {bundle.alternatives.length>0&&<div className="overflow-x-auto"><table className="w-full min-w-[520px] text-xs"><thead><tr className="border-b border-gray-200 text-left text-gray-600"><th className="p-2">Combination</th><th className="p-2 text-right">Fuel</th><th className="p-2 text-right">Physical packed mass</th><th className="p-2 text-right">Surplus</th></tr></thead><tbody>{bundle.alternatives.map((option,i)=><tr key={i} className="border-b border-gray-100"><td className="p-2">{option.counts.map(c=>`${c.count} × ${c.name}`).join(' + ')||'No containers'}</td><td className="p-2 text-right">{fmt(option.fuelGrams)}</td><td className="p-2 text-right font-semibold">{fmt(option.totalPhysicalGrams)}</td><td className="p-2 text-right">{fmt(option.surplusFuelGrams)}</td></tr>)}</tbody></table></div>}
      {bundle.warnings.map((w,i)=><p key={i} className="flex gap-1.5 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0"/>{w}</p>)}
      <p className="text-xs text-gray-500">Changing this comparison never adds supplies or containers to your trip. Physical weight includes fuel and empty container mass even if the container is already counted in Builder. Reconcile any hypothetical combination in Builder before using it.</p>
    </div>
  </section>;
}
