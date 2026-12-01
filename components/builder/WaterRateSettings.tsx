"use client";

import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import type {AutomaticWaterDay} from "@/lib/automatic-water";
import {readPrivateResources,isWaterDistanceRate} from "@/lib/trip-resources";
import {saveTripWaterSettings} from "@/lib/tracked-build-actions";
import {clearBuildDirty,failBuildSave,isBuildReplacement,markBuildDirty} from "@/lib/build-save-status";

const key="logistics:water";

/** One trip-wide draft, shared by every open day and retained when map modes change. */
export function useWaterAllowance({buildId,logistics,editToken,draftEpoch}:{buildId:string;logistics:unknown;editToken?:string;draftEpoch?:string}){
 const stored=readPrivateResources(logistics).settings;
 const signature=JSON.stringify(stored);
 const [settings,setSettings]=useState(stored);
 const [automaticDrinking,setAutomaticDrinking]=useState(stored.automaticDrinking!==false);
 const [raw,setRaw]=useState(stored.rateLpkm===null?"":String(stored.rateLpkm));
 const [dirty,setDirty]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState("");
 const token=useRef(editToken), pending=useRef(false), replaced=useRef(false);
 const valid=raw.trim()===""||isWaterDistanceRate(Number(raw));
 const rateLpkm=valid?(raw.trim()===""?null:Number(raw)):settings.rateLpkm;
 useEffect(()=>{
  if(!dirty&&!pending.current&&!replaced.current){
   const next=JSON.parse(signature) as typeof stored;
   token.current=editToken;setSettings(next);setAutomaticDrinking(next.automaticDrinking!==false);setRaw(next.rateLpkm===null?"":String(next.rateLpkm));
  }
  // Do not overwrite an unsaved draft with an unrelated server refresh.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[signature,editToken]);
 useEffect(()=>{
  const replace=(event:Event)=>{if(isBuildReplacement(event,buildId,draftEpoch)){replaced.current=true;setDirty(false);setError("");clearBuildDirty(buildId,key);}};
  window.addEventListener("trailpicker:build-replaced",replace);
  return()=>window.removeEventListener("trailpicker:build-replaced",replace);
 },[buildId,draftEpoch]);
 function change(value:string){
  if(pending.current||replaced.current)return;
  setRaw(value);setDirty(true);setError("");markBuildDirty(buildId,key,"Water estimate waiting to save…");
 }
 function toggle(){if(pending.current||replaced.current)return;setAutomaticDrinking(v=>!v);setDirty(true);setError("");markBuildDirty(buildId,key,"Water settings waiting to save…");}
 const router=useRouter();
 async function save(){
  if(!dirty||(!valid&&automaticDrinking)||pending.current||replaced.current)return;
  pending.current=true;setSaving(true);setError("");
  try{
   const next={...settings,rateLpkm,automaticDrinking};const form=new FormData();form.set("buildId",buildId);form.set("waterSettings",JSON.stringify(next));if(token.current)form.set("expectedEditToken",token.current);
   const result=await saveTripWaterSettings(form);
   if(replaced.current)return;
   if(result?.editToken)token.current=result.editToken;
   setSettings(next);setRaw(next.rateLpkm===null?"":String(next.rateLpkm));setDirty(false);clearBuildDirty(buildId,key);router.refresh();
  }catch(cause){if(!replaced.current){const message=cause instanceof Error?cause.message:"Could not save water estimate.";setError(message);failBuildSave(buildId,key,message);}}
  finally{pending.current=false;setSaving(false);}
 }
 function cancel(){if(pending.current||replaced.current)return;setAutomaticDrinking(settings.automaticDrinking!==false);setRaw(settings.rateLpkm===null?"":String(settings.rateLpkm));setDirty(false);setError("");clearBuildDirty(buildId,key);}
 return {rateLpkm,automaticDrinking,toggle,raw,valid,dirty,saving,error,change,save,cancel};
}
// These are selectable example assumptions, not validated hydration guidance.
const estimates=[{label:"Lower",rate:0.15},{label:"Middle",rate:0.21},{label:"Higher",rate:0.30}] as const;
type Allowance=ReturnType<typeof useWaterAllowance>;
type DistanceDay=Pick<AutomaticWaterDay,"distanceKm"|"warnings"> & Partial<Pick<AutomaticWaterDay,"distanceIncomplete">>;
export function drinkingEstimateScope(days:readonly DistanceDay[],expectedDays:number){
 const known=days.filter(d=>typeof d.distanceKm==="number"&&Number.isFinite(d.distanceKm)&&d.distanceKm>=0);
 const km=known.length?known.reduce((sum,d)=>sum+d.distanceKm!,0):null;
 const partial=expectedDays===0||known.length!==expectedDays||days.some(d=>d.distanceIncomplete??d.warnings.some(w=>/route distance/i.test(w)));
 return {km,partial};
}
const liters=(value:number|null)=>value===null?"—":`${value.toLocaleString("en-CA",{minimumFractionDigits:1,maximumFractionDigits:1})} L`;
export default function WaterRateSettings({allowance:a,disabled=false,people,days=[],expectedDays=0,scopeLabel="Entire trip"}:{allowance:Allowance;disabled?:boolean;people:number;days?:readonly DistanceDay[];expectedDays?:number;scopeLabel?:string}){
 const {km,partial}=drinkingEstimateScope(days,expectedDays);
 const amount=(rate:number|null)=>km===null||rate===null?null:km*rate;
 const perPerson=a.valid?amount(a.rateLpkm):null;
 const group=perPerson===null?null:perPerson*people;
 const locked=disabled||a.saving;
 const custom=a.valid&&a.rateLpkm!==null&&!estimates.some(option=>option.rate===a.rateLpkm);
 return <div className="min-w-0 space-y-3.5 font-sans text-gray-900">
  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
   <h4 className="text-[15px] font-semibold tracking-[-0.25px]">Drinking water</h4>
   <span className="text-xs text-gray-500">{scopeLabel} · {people} {people===1?'person':'people'}</span>
  </div>
  <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2.5">
   <div className="min-w-0"><p className="text-sm font-medium">Automatic drinking</p><p className="mt-0.5 text-xs text-gray-500">{a.automaticDrinking?'Estimate water use along your route.':'Add drinking events yourself.'}</p></div>
   <button type="button" role="switch" aria-label="Automatic drinking" aria-checked={a.automaticDrinking} disabled={locked} onClick={a.toggle} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800 ${a.automaticDrinking?'bg-green-800':'bg-gray-300'}`}><span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${a.automaticDrinking?'translate-x-5':'translate-x-0'}`}/></button>
  </div>
  {a.automaticDrinking?<>
  <div className="space-y-2">
   <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
    <p className="text-xs font-medium text-gray-600">Choose estimated drinking water per person</p>
   </div>
   <div role="group" aria-label="Drinking water estimates" className="grid grid-cols-3 gap-2">
    {estimates.map(option=>{const selected=a.valid&&a.rateLpkm===option.rate;const value=amount(option.rate);return <button key={option.label} type="button" aria-pressed={selected} aria-label={`${option.label} estimate, ${km===null?'distance unknown':liters(value)+' per person'}${partial&&km!==null?', known distance only':''}`} disabled={locked} onClick={()=>a.change(String(option.rate))} className={`relative flex min-h-[88px] min-w-0 flex-col items-center justify-center gap-1 rounded-[10px] border px-1.5 py-3 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:cursor-default disabled:opacity-50 ${selected?'border-green-300 bg-green-50 text-green-800':'border-gray-200 bg-white text-gray-900 hover:border-gray-300 hover:bg-gray-50'}`}>
     <span className="max-w-full break-words text-[22px] font-bold leading-[1.15] tracking-[-0.7px] tabular-nums">{value===null?'—':<>{value.toLocaleString("en-CA",{minimumFractionDigits:1,maximumFractionDigits:1})}<span className="text-[15px] font-medium tracking-normal"> L</span></>}</span>
     <span className="text-xs font-semibold leading-4">{option.label}</span><span className="text-[11px] leading-4 text-gray-500">per person</span>
    </button>;})}
   </div>
  </div>
  <div className="rounded-[10px] bg-gray-50 px-3.5 py-3.5" aria-live="polite">
   <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
    <div className="text-xs font-medium text-gray-600">{partial&&km!==null?'Estimated group total · known distance only':'Estimated total for your group'}</div>
    {custom&&<span className="rounded-md border border-gray-200 bg-white/70 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">Custom estimate in use</span>}
   </div>
   <div className="mt-1.5 break-words text-[34px] font-bold leading-[1.1] tracking-[-1.5px] tabular-nums text-green-800">{group===null?'—':<>{group.toLocaleString("en-CA",{minimumFractionDigits:1,maximumFractionDigits:1})}<span className="text-xl font-medium tracking-[-0.3px]"> L</span></>}</div>
   <p className="mt-1.5 text-xs leading-[1.5] text-gray-600">{perPerson!==null?`${liters(perPerson)}/person × ${people} ${people===1?'person':'people'}`:!a.valid?'Enter a valid custom rate.':a.rateLpkm===null?'Choose an estimate to get started.':'Set route distance to calculate the total.'}{km!==null&&<span className="text-gray-500"> · {km.toLocaleString("en-CA",{maximumFractionDigits:2})} km {partial?'of known distance':'walking'}</span>}</p>
  </div>
  {partial&&<p className="text-xs leading-relaxed text-amber-800">{km===null?'Route distance is unavailable. Water totals cannot be calculated yet.':'Route distance is incomplete. These quantities exclude unknown distances.'}</p>}
  <p className="text-xs leading-[1.5] text-gray-500">Trip-wide planning estimates; actual needs vary with conditions and exertion. Add cooking water manually using Add event.</p>
  </>:<p className="text-xs leading-relaxed text-gray-500">Automatic drinking is off. Add drinking, cooking and other water use through Add event. Refills still update your planned balance.</p>}
  {a.automaticDrinking&&!a.valid&&<p role="alert" className="text-xs text-red-700">Enter a valid positive number in Advanced settings.</p>}
  {a.dirty&&<div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-200 pt-3"><span className="mr-auto text-xs text-gray-500">Save to update the itinerary.</span><button type="button" disabled={a.saving} onClick={a.cancel} className="min-h-9 rounded-lg px-3 text-xs font-medium text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:opacity-50">Cancel</button><button type="button" disabled={locked||(!a.valid&&a.automaticDrinking)} onClick={()=>void a.save()} className="min-h-9 rounded-lg bg-green-800 px-3.5 text-xs font-semibold text-white hover:bg-green-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:cursor-default disabled:opacity-50">{a.saving?"Saving…":"Save settings"}</button></div>}
  {a.error&&<p role="alert" className="text-xs text-red-700">{a.error}</p>}
 </div>;
}
/** Rendered only inside the existing trip resource Advanced settings disclosure. */
export function WaterRateAdvanced({allowance:a,disabled=false}:{allowance:Allowance;disabled?:boolean}){
 if(!a.automaticDrinking)return null;
 return <label className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs font-medium text-gray-600">
   <span>Custom drinking estimate</span>
   <span className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-2 focus-within:border-green-300 focus-within:ring-1 focus-within:ring-green-300">
    <input aria-label="Drinking water estimate (L/km/person)" type="number" min="0.001" max="10" step="any" placeholder="Set rate" value={a.raw} disabled={disabled||a.saving} aria-invalid={!a.valid} onChange={e=>a.change(e.target.value)} className="w-20 min-w-0 bg-transparent text-right text-sm tabular-nums outline-none placeholder:text-gray-400 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"/>
    <span className="shrink-0 text-xs font-normal text-gray-500">L/km/person</span>
   </span>
 </label>;
}
