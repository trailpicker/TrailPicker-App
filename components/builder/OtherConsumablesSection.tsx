"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, PackagePlus, Plus, Trash2, ChevronDown, ArrowUp, ArrowDown, Download, FileUp, BookmarkPlus } from "lucide-react";
import type { PackLine } from "@/lib/pack-analysis";
import type { MealParticipant } from "@/lib/food-plan";
import type {ResupplyPlan} from "@/lib/resupply-plan";
import {
  emptyOtherConsumablesPlan, OTHER_CATEGORIES, OTHER_UNITS, projectOtherStartingMass, projectOtherConsumables,
  saveOtherSupplyTemplate, addOtherSupplyFromTemplate, saveOtherUsageTemplate, applyOtherUsageTemplate,
  exportOtherTemplateLibrary, importOtherTemplateLibrary,
  type OtherConsumablesPlan, type OtherConsumableSupply, type OtherConsumableEvent, type OtherConsumableEventKind, type OtherUnit,
} from "@/lib/other-consumables";

const field = "w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none hover:border-gray-300 focus:border-green-700 focus:ring-2 focus:ring-green-700/10";
const label = "block min-w-0 space-y-1 text-xs font-semibold text-gray-700";
const iconDelete = "inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-green-700";
const action = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 hover:border-green-300 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:cursor-not-allowed disabled:opacity-40";
const numeric = (v:string):number|null => v.trim()==='' ? null : Number.isFinite(Number(v)) ? Math.max(0,Math.min(100000,Number(v))) : null;
const unitLabels:Record<OtherUnit,string> = {piece:"Pieces",g:"Grams",kg:"Kilograms",mL:"Millilitres",L:"Litres",use:"Uses",custom:"Custom unit"};
function makeSupply():OtherConsumableSupply {
  return {id:crypto.randomUUID(),name:"",category:"Miscellaneous",unit:"piece",gramsPerUnit:null,
    startingQuantity:1,tareGrams:null,countContentsInPack:true,countTareInPack:false};
}

export default function OtherConsumablesSection({
  value,onChange,gear,participants,format,days,stops,resupplies
}: {
  value?:OtherConsumablesPlan;
  onChange:(plan:OtherConsumablesPlan)=>void;
  gear:readonly PackLine[];
  participants:readonly MealParticipant[];
  format:(grams:number)=>string;
  days:readonly {id:string;date:string}[];
  stops:readonly {id:string;name?:string;dayId?:string|null}[];
  resupplies?:ResupplyPlan;
}) {
  const plan=value??emptyOtherConsumablesPlan();
  const [expanded,setExpanded]=useState<string[]>([]);
  const [templateOpen,setTemplateOpen]=useState(false);
  const [templateNotice,setTemplateNotice]=useState('');
  const [search,setSearch]=useState('');
  const [selectedSupplyTemplate,setSelectedSupplyTemplate]=useState('');
  const [selectedUsageTemplate,setSelectedUsageTemplate]=useState('');
  const [usageSupply,setUsageSupply]=useState('');
  const [usageDay,setUsageDay]=useState('');
  const [allDays,setAllDays]=useState(false);
  const mass=useMemo(()=>projectOtherStartingMass(plan),[plan]);
  const forecast=useMemo(()=>projectOtherConsumables(plan,days.map(d=>d.id),resupplies?.events??[]),[plan,days,resupplies]);
  const events=plan.events??[];
  const dayOrder=new Map(days.map((d,i)=>[d.id,i]));
  const ordered=[...events].sort((a,b)=>(dayOrder.get(a.dayId)??999)-(dayOrder.get(b.dayId)??999)||a.order-b.order||a.id.localeCompare(b.id));
  const changeEvent=(id:string,patch:Partial<OtherConsumableEvent>)=>onChange({...plan,events:events.map(e=>e.id===id?{...e,...patch}:e)});
  const nextPosition=(dayId:string)=>Math.max(-1,...events.filter(e=>e.dayId===dayId).map(e=>e.order))+1;
  const addEvent=()=>{
    if(!plan.supplies.length||!days.length||events.length>=1000)return;
    const dayId=days[0].id;
    const event:OtherConsumableEvent={id:crypto.randomUUID(),dayId,supplyId:plan.supplies[0].id,order:nextPosition(dayId),kind:'use',quantity:1};
    onChange({...plan,events:[...events,event]});
  };
  const moveEvent=(id:string,direction:-1|1)=>{
    const e=events.find(row=>row.id===id);if(!e)return;
    const current=ordered.filter(row=>row.dayId===e.dayId);
    const at=current.findIndex(row=>row.id===id),target=at+direction;
    if(target<0||target>=current.length)return;
    [current[at],current[target]]=[current[target],current[at]];
    const order=new Map(current.map((item,i)=>[item.id,i]));
    onChange({...plan,events:events.map(item=>order.has(item.id)?{...item,order:order.get(item.id)!}:item)});
  };
  const update=(id:string,changes:Partial<OtherConsumableSupply>)=>onChange({...plan,supplies:plan.supplies.map(s=>s.id===id?{...s,...changes}:s)});
  const remove=(id:string)=>{onChange({...plan,supplies:plan.supplies.filter(s=>s.id!==id),events:events.filter(e=>e.supplyId!==id)});setExpanded(ids=>ids.filter(x=>x!==id));};
  const add=()=>{if(plan.supplies.length>=200)return;const item=makeSupply();onChange({...plan,supplies:[...plan.supplies,item]});setExpanded(ids=>[...ids,item.id]);};
  const toggle=(id:string)=>setExpanded(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);
  const gearById=new Map(gear.map(g=>[g.id,g]));
  const filteredSupplies=plan.supplies.filter(s=>`${s.name} ${s.category}`.toLowerCase().includes(search.toLowerCase().trim()));
  const withNotice=(fn:()=>OtherConsumablesPlan,success:string)=>{
    try{onChange(fn());setTemplateNotice(success);}catch(error){setTemplateNotice(error instanceof Error?error.message:'Could not update templates.');}
  };
  const downloadTemplates=()=>{
    try{
      const url=URL.createObjectURL(new Blob([exportOtherTemplateLibrary(plan)],{type:'application/json'}));
      const link=document.createElement('a');link.href=url;link.download='trailpicker-other-consumables-templates.json';
      document.body.appendChild(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),2000);
      setTemplateNotice('Template library exported. This file does not include trip inventory or event history.');
    }catch{setTemplateNotice('Could not export template library.');}
  };
  const importTemplates=async(file:File|undefined)=>{
    if(!file)return;
    if(file.size>256000){setTemplateNotice('Template file is too large (maximum 256 KB).');return;}
    try{const next=importOtherTemplateLibrary(plan,await file.text(),()=>crypto.randomUUID());onChange(next);setTemplateNotice('Imported reusable templates without copying inventories or trip history.');}
    catch(error){setTemplateNotice(error instanceof Error?error.message:'Invalid template file.');}
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg bg-gray-50 p-3">
      <div className="space-y-1">
        <p className="text-xs font-semibold text-gray-600">Starting other-consumables mass</p>
        <p className="text-xl font-semibold tabular-nums text-gray-950">{format(mass.knownGrams)}{mass.hasUnknownMass?" + unknown":""}</p>
        <p className="text-xs text-gray-500">Contents {format(mass.contentsKnownGrams)} · Counted packaging {format(mass.tareKnownGrams)}. Included in starting and daily pack-weight forecasts.</p>
      </div>
      <button type="button" className={action} disabled={plan.supplies.length>=200} onClick={add}><PackagePlus aria-hidden="true" className="h-4 w-4"/> Add supply</button>
    </div>
    <div className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="text-sm font-semibold text-gray-950">Reusable templates</p><p className="text-xs text-gray-500">Save item definitions and daily use presets. Templates do not store trip events, receipts or gear links.</p></div>
        <button className={action} type="button" aria-expanded={templateOpen} onClick={()=>setTemplateOpen(x=>!x)}>{templateOpen?'Hide library':'Manage library'}<ChevronDown className={`h-4 w-4 ${templateOpen?'rotate-180':''}`}/></button>
      </div>
      {templateOpen&&<div className="space-y-4 border-t border-gray-100 pt-3">
        <div className="flex flex-wrap gap-2">
          <button className={action} type="button" onClick={downloadTemplates}><Download className="h-4 w-4"/>Export templates JSON</button>
          <label className={`${action} cursor-pointer`}><FileUp className="h-4 w-4"/>Import templates JSON
            <input className="sr-only" type="file" accept="application/json,.json" onChange={e=>{void importTemplates(e.target.files?.[0]);e.target.value='';}}/>
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <label className={label}>Saved supply definitions ({plan.supplyTemplates?.length??0})
              <select className={field} value={selectedSupplyTemplate} onChange={e=>setSelectedSupplyTemplate(e.target.value)}>
                <option value="">Select an item template</option>{(plan.supplyTemplates??[]).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={action} disabled={!selectedSupplyTemplate||plan.supplies.length>=200} onClick={()=>withNotice(()=>addOtherSupplyFromTemplate(plan,selectedSupplyTemplate,crypto.randomUUID()),'Added a new supply from the saved definition.')}>Add to inventory</button>
              <button type="button" className={iconDelete} disabled={!selectedSupplyTemplate} aria-label="Delete selected supply template" onClick={()=>{onChange({...plan,supplyTemplates:(plan.supplyTemplates??[]).filter(t=>t.id!==selectedSupplyTemplate)});setSelectedSupplyTemplate('');}}><Trash2 className="h-4 w-4"/></button>
            </div>
          </div>
          <div className="space-y-2">
            <label className={label}>Daily usage presets ({plan.usageTemplates?.length??0})
              <select className={field} value={selectedUsageTemplate} onChange={e=>setSelectedUsageTemplate(e.target.value)}>
                <option value="">Select a usage preset</option>{(plan.usageTemplates??[]).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className={label}>Apply to supply
              <select className={field} value={usageSupply} onChange={e=>setUsageSupply(e.target.value)}>
                <option value="">Choose a supply</option>{plan.supplies.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className={label}>Trip day
              <select className={field} value={usageDay} onChange={e=>setUsageDay(e.target.value)} disabled={allDays}>
                <option value="">Choose a day</option>{days.map((d,i)=><option key={d.id} value={d.id}>Day {i+1} · {d.date}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-gray-700"><input type="checkbox" checked={allDays} onChange={e=>setAllDays(e.target.checked)}/>Apply to every trip day</label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={action} disabled={!selectedUsageTemplate||!usageSupply||(!allDays&&!usageDay)||!days.length} onClick={()=>withNotice(()=>applyOtherUsageTemplate(plan,selectedUsageTemplate,usageSupply,allDays?days.map(d=>d.id):[usageDay],()=>crypto.randomUUID()),'Usage events added. Applying the same preset again skips previously generated events.')}>Apply usage</button>
              <button type="button" className={iconDelete} disabled={!selectedUsageTemplate} aria-label="Delete selected usage template" onClick={()=>{onChange({...plan,usageTemplates:(plan.usageTemplates??[]).filter(t=>t.id!==selectedUsageTemplate)});setSelectedUsageTemplate('');}}><Trash2 className="h-4 w-4"/></button>
            </div>
          </div>
        </div>
      </div>}
      {templateNotice&&<p role="status" className="rounded-lg bg-gray-50 p-2 text-xs text-gray-700">{templateNotice}</p>}
    </div>
    {plan.supplies.length>0&&<label className={label}>Find supplies
      <input className={field} type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name or category"/>
    </label>}
    {plan.supplies.length===0&&<p className="rounded-lg border border-dashed border-gray-200 p-5 text-sm text-gray-600">No other supplies yet. Add sunscreen, toiletries, wipes, or any other changing-quantity item, then record optional usage and replenishment events.</p>}
    <div className="space-y-3">
      {filteredSupplies.map(s=>{
        const detail=mass.supplies.find(row=>row.supplyId===s.id);
        const unknown=!!detail?.hasUnknownContents||!!detail?.hasUnknownTare;
        const invalidCap=s.capacity!==null&&s.capacity!==undefined&&s.startingQuantity!==null&&s.startingQuantity>s.capacity;
        const missingGear=!!s.linkedGearItemId&&!gearById.has(s.linkedGearItemId);
        const missingParticipant=!!s.participantId&&!participants.some(p=>p.id===s.participantId);
        const open=expanded.includes(s.id);
        return <article key={s.id} className="min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
            <div className="min-w-0 flex-1">
              <h4 className="truncate text-sm font-semibold text-gray-950">{s.name.trim()||"New consumable"}</h4>
              <p className="mt-1 text-xs text-gray-500">{s.category} · {s.startingQuantity===null?"Unknown quantity":`${s.startingQuantity} ${s.unit==='custom'?(s.customUnit||"units"):s.unit}`} · {format(detail?.totalKnownGrams??0)}{unknown?" + unknown":""}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" className={action} title="Save reusable supply definition" disabled={!s.name.trim()||(plan.supplyTemplates?.length??0)>=100} onClick={()=>withNotice(()=>saveOtherSupplyTemplate(plan,s.id,crypto.randomUUID()),'Saved supply definition without trip-specific references.')}><BookmarkPlus aria-hidden="true" className="h-4 w-4"/>Save template</button>
              <button type="button" className={action} onClick={()=>toggle(s.id)} aria-expanded={open} aria-controls={`other-supply-${s.id}`}>{open?"Close":"Edit"}<ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 transition-transform ${open?"rotate-180":""}`}/></button>
              <button type="button" aria-label={`Delete ${s.name||"new consumable"}`} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700" onClick={()=>{if(window.confirm(`Remove ${s.name||"this supply"} from Other Consumables?`))remove(s.id);}}><Trash2 aria-hidden="true" className="h-4 w-4"/></button>
            </div>
          </div>
          {open&&<div id={`other-supply-${s.id}`} className="space-y-4 border-t border-gray-100 p-3 sm:p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className={label}>Supply name
                <input className={field} maxLength={120} value={s.name} placeholder="e.g. Sunscreen" onChange={e=>update(s.id,{name:e.target.value})}/>
              </label>
              <label className={label}>Category
                <input className={field} list="other-consumable-categories" maxLength={60} value={s.category} onChange={e=>update(s.id,{category:e.target.value})}/>
              </label>
              <label className={label}>Quantity unit
                <select className={field} value={s.unit} onChange={e=>{
                  const unit=e.target.value as OtherUnit;
                  update(s.id,{unit,gramsPerUnit:unit==='g'?1:unit==='kg'?1000:null,
                    startingQuantity:(unit==='piece'||unit==='use')&&s.startingQuantity!==null?Math.floor(s.startingQuantity):s.startingQuantity,
                    capacity:(unit==='piece'||unit==='use')&&s.capacity!=null?Math.floor(s.capacity):s.capacity,
                    customUnit:unit==='custom'?'units':undefined});
                }}>{OTHER_UNITS.map(u=><option key={u} value={u}>{unitLabels[u]}</option>)}</select>
              </label>
              {s.unit==='custom'&&<label className={label}>Custom unit label
                <input className={field} maxLength={32} value={s.customUnit??''} onChange={e=>update(s.id,{customUnit:e.target.value})} placeholder="e.g. wipes"/>
              </label>}
              <label className={label}>Starting quantity (blank = unknown)
                <input type="number" className={field} min="0" max="100000" step={s.unit==='piece'||s.unit==='use'?"1":"any"} value={s.startingQuantity??''} placeholder="Unknown" onChange={e=>update(s.id,{startingQuantity:numeric(e.target.value)})}/>
              </label>
              <label className={label}>Full capacity (optional)
                <input type="number" className={field} min="0" max="100000" step={s.unit==='piece'||s.unit==='use'?"1":"any"} value={s.capacity??''} placeholder="Not specified" onChange={e=>update(s.id,{capacity:numeric(e.target.value)})}/>
              </label>
              <label className={label}>Contents mass per unit (g)
                <input type="number" className={field} min="0" max="100000" step="any" disabled={s.unit==='g'||s.unit==='kg'} value={s.gramsPerUnit??''} placeholder="Unknown" onChange={e=>update(s.id,{gramsPerUnit:numeric(e.target.value)})}/>
              </label>
              <label className={label}>Empty container / package (g)
                <input type="number" className={field} min="0" max="100000" step="any" value={s.tareGrams??''} placeholder="Unknown" onChange={e=>update(s.id,{tareGrams:numeric(e.target.value)})}/>
              </label>
              <label className={label}>Carried by
                <select className={field} value={s.participantId??''} onChange={e=>update(s.id,{participantId:e.target.value||undefined})}>
                  <option value="">Shared / unassigned</option>
                  {missingParticipant&&<option value={s.participantId}>Removed participant (reassign)</option>}
                  {participants.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label className={label}>Container/equipment in Builder
                <select className={field} value={s.linkedGearItemId??''} onChange={e=>update(s.id,{linkedGearItemId:e.target.value||undefined,countTareInPack:false})}>
                  <option value="">Not linked</option>
                  {missingGear&&<option value={s.linkedGearItemId}>Removed gear item (relink)</option>}
                  {gear.map(g=><option key={g.id} value={g.id}>{g.name} · {g.quantity} in Builder</option>)}
                </select>
              </label>
            </div>
            <label className={label}>What happens to used contents?
              <select className={field} value={s.usedMassFate??'leaves-pack'} onChange={e=>update(s.id,{usedMassFate:e.target.value as OtherConsumableSupply['usedMassFate']})}>
                <option value="leaves-pack">Contents leave the pack</option>
                <option value="retained-waste">Used contents remain as carried waste</option>
              </select>
            </label>
            <div className="space-y-2 rounded-lg border border-gray-100 bg-gray-50 p-3 text-xs text-gray-700">
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-green-800" checked={s.countContentsInPack} onChange={e=>update(s.id,{countContentsInPack:e.target.checked})}/>Count contents toward carried weight</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-green-800" disabled={!!s.linkedGearItemId} checked={s.countTareInPack} onChange={e=>update(s.id,{countTareInPack:e.target.checked})}/>Count empty packaging weight separately</label>
              <p className="leading-5 text-gray-500">When packaging is linked to a Builder item, its tare is counted in Builder, not here. If the Builder item&apos;s weight already includes the full contents, uncheck contents too. Missing mass is never assumed to be zero in the completeness indicator.</p>
            </div>
            <label className={label}>Notes
              <textarea className={field} rows={2} maxLength={500} value={s.notes??''} placeholder="Optional details" onChange={e=>update(s.id,{notes:e.target.value})}/>
            </label>
            {(invalidCap||missingGear||missingParticipant||(!s.name.trim())||(!s.category.trim())||(!s.customUnit?.trim()&&s.unit==='custom'))&&<div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true"/><span>{invalidCap?"Starting amount exceeds capacity; update one before saving. ":""}{missingGear?"Builder equipment link no longer exists. ":""}{missingParticipant?"Participant no longer exists. ":""}{!s.name.trim()?"Enter a supply name. ":""}{!s.category.trim()?"Enter a category. ":""}{s.unit==='custom'&&!s.customUnit?.trim()?"Enter a custom unit label.":""}</span></div>}
          </div>}
        </article>;
      })}
    </div>
    <datalist id="other-consumable-categories">{OTHER_CATEGORIES.map(c=><option key={c} value={c}/>)}</datalist>
    <section className="space-y-3 border-t border-gray-200 pt-5" aria-label="Other consumables usage and replenishment">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h4 className="text-sm font-semibold text-gray-950">Usage, replenishment & disposal</h4>
          <p className="mt-1 text-xs leading-5 text-gray-500">Optional ordered transactions. Use daily totals or add multiple entries per day. Replenishment may reference an existing Resupply pickup for its schedule and status.</p>
        </div>
        <button type="button" className={action} disabled={!days.length||!plan.supplies.length||events.length>=1000} onClick={addEvent}><Plus aria-hidden="true" className="h-4 w-4"/> Add event</button>
      </div>
      {ordered.length===0&&<p className="rounded-lg border border-dashed border-gray-200 p-3 text-xs text-gray-600">No events. Starting quantities stay unchanged for the trip until you record usage or replenishment.</p>}
      <div className="space-y-3">
        {ordered.map(e=>{
          const current=plan.supplies.find(s=>s.id===e.supplyId);
          const unit=current?.unit==='custom'?current.customUnit:current?.unit;
          const linked=e.resupplyEventId?resupplies?.events.find(r=>r.id===e.resupplyEventId):undefined;
          const at=ordered.filter(item=>item.dayId===e.dayId).findIndex(item=>item.id===e.id);
          const count=ordered.filter(item=>item.dayId===e.dayId).length;
          const result=forecast.trace.find(t=>t.eventId===e.id);
          const warnings=forecast.issues.filter(i=>i.eventId===e.id);
          return <article key={e.id} className="space-y-3 rounded-xl border border-gray-200 p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-gray-800">{current?.name||'Missing supply'} · {e.kind.replaceAll('-',' ')}</p>
              <div className="flex items-center gap-1">
                <button type="button" className={action} aria-label="Move earlier" disabled={at===0} onClick={()=>moveEvent(e.id,-1)}><ArrowUp className="h-3.5 w-3.5"/></button>
                <button type="button" className={action} aria-label="Move later" disabled={at>=count-1} onClick={()=>moveEvent(e.id,1)}><ArrowDown className="h-3.5 w-3.5"/></button>
                {e.kind==='use'&&<button type="button" className={action} title="Save this amount as a reusable daily usage preset" onClick={()=>withNotice(()=>saveOtherUsageTemplate(plan,e.supplyId,e.quantity,`${current?.name||'Consumable'} · ${e.quantity??'unknown'} ${unit||'units'} per day`,crypto.randomUUID()),'Saved daily usage preset.')}><BookmarkPlus className="h-3.5 w-3.5"/>Save preset</button>}
                <button type="button" className={iconDelete} aria-label="Delete event" onClick={()=>onChange({...plan,events:events.filter(row=>row.id!==e.id)})}><Trash2 aria-hidden="true" className="h-4 w-4"/></button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={label}>Trip day
                <select className={field} value={e.dayId} onChange={event=>{
                  const dayId=event.target.value;
                  changeEvent(e.id,{dayId,order:nextPosition(dayId),waypointId:undefined,resupplyEventId:undefined});
                }}>{days.map((day,i)=><option key={day.id} value={day.id}>Day {i+1} · {day.date}</option>)}</select>
              </label>
              <label className={label}>Supply
                <select className={field} value={e.supplyId} onChange={event=>changeEvent(e.id,{supplyId:event.target.value,templateId:undefined})}>{plan.supplies.map(s=><option key={s.id} value={s.id}>{s.name||'Untitled supply'}</option>)}</select>
              </label>
              <label className={label}>Event type
                <select className={field} value={e.kind} onChange={event=>{
                  const kind=event.target.value as OtherConsumableEventKind;
                  changeEvent(e.id,{kind,quantity:kind==='discard-packaging'?0:1,templateId:undefined,...(kind==='replenish'?{}:{resupplyEventId:undefined})});
                }}>
                  <option value="use">Use supplies</option><option value="replenish">Replenish supplies</option><option value="discard-packaging">Discard empty packaging</option><option value="discard-waste">Discard carried waste</option>
                </select>
              </label>
              {e.kind!=='discard-packaging'&&<label className={label}>Quantity {e.kind==='discard-waste'?'(grams)':`(${unit||'units'})`}
                <input type="number" className={field} min="0" max="100000" step={e.kind==='discard-waste'||(current?.unit!=='piece'&&current?.unit!=='use')?'any':'1'} value={e.quantity??''} placeholder="Unknown" onChange={event=>{
                  const value=numeric(event.target.value);changeEvent(e.id,{quantity:value===null?null:(current&&(current.unit==='piece'||current.unit==='use')&&e.kind!=='discard-waste'?Math.floor(value):value)});
                }}/>
              </label>}
              <label className={label}>Time (optional)
                <input type="time" className={field} value={e.time??''} onChange={event=>changeEvent(e.id,{time:event.target.value||undefined})}/>
              </label>
              <label className={label}>Existing itinerary stop
                <select className={field} value={e.waypointId??''} onChange={event=>changeEvent(e.id,{waypointId:event.target.value||undefined})}>
                  <option value="">No stop linked</option>
                  {stops.filter(stop=>!stop.dayId||stop.dayId===e.dayId).map(stop=><option key={stop.id} value={stop.id}>{stop.name||'Unnamed stop'}</option>)}
                </select>
              </label>
              {e.kind==='replenish'&&<label className={label}>Unified resupply pickup (optional)
                <select className={field} value={e.resupplyEventId??''} onChange={event=>{
                  const resupplyEventId=event.target.value||undefined;
                  const pickup=resupplies?.events.find(r=>r.id===resupplyEventId);
                  changeEvent(e.id,{resupplyEventId,...(pickup&&pickup.dayId!==e.dayId?{dayId:pickup.dayId,order:nextPosition(pickup.dayId),waypointId:pickup.waypointId}:{})});
                }}><option value="">Independent replenishment</option>
                  {resupplies?.events.map(r=><option key={r.id} value={r.id}>{r.name} · {r.status}</option>)}
                </select>
              </label>}
              <label className={label}>Notes
                <input className={field} maxLength={500} value={e.notes??''} onChange={event=>changeEvent(e.id,{notes:event.target.value})}/>
              </label>
            </div>
            <p className="text-xs text-gray-600">{result?`Available ${result.before===null?'unknown':result.before} → ${result.after===null?'unknown':result.after} ${unit||'units'}. Mass change: ${result.knownMassDeltaGrams===null?'unknown':`${result.knownMassDeltaGrams<0?'−':result.knownMassDeltaGrams>0?'+':''}${format(Math.abs(result.knownMassDeltaGrams))}`}.`:'No credited effect in this forecast.'}{linked?` Linked pickup: ${linked.status}.`:''}</p>
            {warnings.map((warning,i)=><p key={`${warning.code}-${i}`} role="alert" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{warning.message}</p>)}
          </article>;
        })}
      </div>
      <div className="space-y-1 rounded-lg bg-gray-50 p-3 text-xs text-gray-700">
        <p className="font-semibold">Day-by-day Other Consumables forecast</p>
        {forecast.days.map((day,i)=><p key={day.dayId}>Day {i+1}: {format(day.knownStartGrams)} → {format(day.knownEndGrams)}{day.unknownDuringDay?' + unknown':''} · peak known subtotal {format(day.peakKnownGrams)}</p>)}
      </div>
      <p className="text-xs leading-5 text-gray-500">Packaging stays carried until empty packaging is discarded. Retained waste stays carried until its own disposal event. Linked Builder equipment mass is only changed in Builder. All edits use the existing Save changes control.</p>
    </section>
    {mass.hasUnknownMass&&<div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0"/>At least one carried supply has an unknown quantity or mass. Displayed weight is a known subtotal, not a complete estimate.</div>}
  </div>;
}

