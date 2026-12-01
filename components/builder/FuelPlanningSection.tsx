"use client";

import { inventoryField as field, inventoryLabel as lbl } from "./InventoryEditorStyles";

import StopSelectPicker from "@/components/builder/TripPlanner/StopSelectPicker";
import {fuelGearKind,isUnusedAutoFuelSupply} from "@/lib/fuel-builder-links";
import type { PackLine } from "@/lib/pack-analysis";
import { countsFuelContents, fuelCategory, FUEL_CATEGORY_OPTIONS, type FuelCategory, type FuelPlan, type FuelSupply } from "@/lib/fuel-system";

const numeric = (value:string,max=100000):number|null => value.trim()==="" ? null : (Number.isFinite(Number(value)) ? Math.max(0,Math.min(max, Number(value))) : null);
const fmt = (n:number|null|undefined)=>n===null||n===undefined?"unknown":`${Number(n.toFixed(2))} g`;

export default function FuelPlanningSection({ fuel, gear, onChange, inventoryTarget }:{
  inventoryTarget:import("@/lib/inventory-workspace").InventoryTarget|null;fuel:FuelPlan;projectedFuel?:FuelPlan;days:readonly {id:string;date?:Date|string}[];gear:readonly PackLine[];onChange:(value:FuelPlan)=>void;
}){
  const targetKind=inventoryTarget?.kind;
  const focusId=inventoryTarget&&"id" in inventoryTarget?inventoryTarget.id:null;
  const editSupply=(id:string,patch:Partial<FuelSupply>)=>onChange({...fuel,supplies:fuel.supplies.map(s=>s.id===id?{...s,...patch}:s)});
  return <div className="space-y-5">
    {(targetKind==="fuel")&&<section aria-labelledby="cooking-system-heading" className="space-y-3">
      <h4 id="cooking-system-heading" className="sr-only">Fuel and cooking equipment settings</h4>
      {(targetKind==="fuel")&&<div className="space-y-3" aria-label="Fuel supplies">
      {!fuel.supplies.length&&<p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-xs text-gray-600">No fuel supplies. Fuel items in Builder appear here automatically, or add a separate supply.</p>}
      {fuel.supplies.filter(s=>s.id===focusId).map(s=>{
        const gearLine=gear.find(g=>g.id===s.linkedGearItemId&&g.quantity>0&&g.weightClass!=="worn");
        const linked=!!gearLine;
        const auto=!!gearLine&&fuelGearKind(gearLine)==='fuel';
        const incompatible=s.startingGrams!==null&&s.capacityGrams!==null&&s.startingGrams>s.capacityGrams;
        const linkedCount=gearLine?fuel.supplies.filter(x=>x.linkedGearItemId===gearLine.id).length:0;
        const gearChoices=gear.filter(g=>fuelGearKind(g)==='fuel'&&(g.id===s.linkedGearItemId||fuel.supplies.filter(x=>x.linkedGearItemId===g.id&&x.id!==s.id&&!isUnusedAutoFuelSupply(x,fuel)).length<g.quantity));
        return <div key={s.id} className="space-y-3">
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              {!linked&&<label className={lbl}>Supply name<input className={field} maxLength={120} value={s.name} onChange={e=>editSupply(s.id,{name:e.target.value})}/></label>}
              <StopSelectPicker label="Fuel type" value={fuelCategory(s.fuelType)} options={FUEL_CATEGORY_OPTIONS} onChange={value=>{
                const category=value as FuelCategory;
                if(!FUEL_CATEGORY_OPTIONS.some(option=>option.value===category)||category===fuelCategory(s.fuelType))return;
                editSupply(s.id,{fuelType:category});
              }}/>
              <label className={lbl}>Starting fuel (g)<input className={field} type="number" min="0" max={s.capacityGrams??100000} step="0.1" placeholder="Unknown" value={s.startingGrams??""} onChange={e=>editSupply(s.id,{startingGrams:numeric(e.target.value)})}/></label>
              {!auto&&<StopSelectPicker label="Linked Builder gear (optional)" value={s.linkedGearItemId??''} options={[{value:'',label:'Not linked'},...gearChoices.map(g=>({value:g.id,label:g.name})),...(s.linkedGearItemId&&!gearChoices.some(g=>g.id===s.linkedGearItemId)?[{value:s.linkedGearItemId,label:gearLine?.name??'Missing Builder gear'}]:[])]} onChange={value=>{
                if(value===(s.linkedGearItemId??''))return;
                editSupply(s.id,{linkedGearItemId:value||undefined,countContainerInPack:value?false:s.countContainerInPack,countContentsInPack:value?undefined:true});
              }}/>}
            </div>
            {linked&&<StopSelectPicker label="Builder weight" value={s.countContentsInPack===undefined?'unconfirmed':s.countContentsInPack?'empty':'full'} options={[...(s.countContentsInPack===undefined?[{value:'unconfirmed',label:`Not confirmed (${countsFuelContents(fuel,s)?'fuel added separately':'fuel included'})`}]:[]),{value:'full',label:'Includes fuel'},{value:'empty',label:'Empty container only'}]} onChange={value=>{if(value==='full'||value==='empty')editSupply(s.id,{countContentsInPack:value==='empty'});}}/>}
            {linked&&s.countContentsInPack===false&&<p className="text-xs text-gray-500">Fuel is already included in Builder weight; it will not be added twice.</p>}
            {s.capacityGrams!==null&&<p className="text-xs text-gray-500">Recorded capacity: {fmt(s.capacityGrams)}. <button type="button" className="font-medium text-green-800 hover:underline" onClick={()=>editSupply(s.id,{capacityGrams:null})}>Remove recorded limit</button></p>}
          </div>
          {(incompatible||!!s.linkedGearItemId&&!linked||linkedCount>(gearLine?.quantity??0)&&linked||s.countContainerInPack&&s.tareGrams===null||linked&&s.startingGrams!==null&&s.countContentsInPack===undefined)&&<div className="space-y-1 border-t border-gray-100 pt-3 text-xs text-amber-800">
            {incompatible&&<p role="alert">Starting fuel exceeds the recorded capacity.</p>}
            {s.linkedGearItemId&&!linked&&<p role="alert">Linked Builder gear is missing. Review this recorded supply before saving.</p>}
            {linked&&linkedCount>(gearLine?.quantity??0)&&<p role="alert">Recorded supplies exceed the Builder quantity. Review the existing records.</p>}
            {s.countContainerInPack&&s.tareGrams===null&&<p>Container weight is unknown.</p>}
            {linked&&s.startingGrams!==null&&s.countContentsInPack===undefined&&<p>Confirm whether the Builder weight includes fuel.</p>}
          </div>}
        </div>;
      })}
      </div>}
    </section>}

  </div>;
}


