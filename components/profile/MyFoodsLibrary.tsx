'use client';

import {useEffect,useRef,useState} from 'react';
import {Download, FileUp, Library, Plus, Search, ShoppingBasket, Trash2, X} from 'lucide-react';
import {FOOD_CATEGORIES,FOOD_UNIT_TYPES,type FoodCategory,type FoodUnitType} from '@/lib/food-plan';
import {foodQuantityLabel,FOOD_CATEGORY_LABELS,FOOD_UNIT_OPTION_LABELS,normalizeFoodName} from '@/lib/food-inventory';
import {emptyFoodLibrary,FOOD_LIBRARY_KEY,mergeReusableFoods,readFoodLibraryJSON,templateKeyForImport,type FoodLibrary,type FoodTemplate,type FoodBundle} from '@/lib/food-library';
import {getRemoteFoodLibrary,putRemoteFoodLibrary,type RemoteFoodLibrary} from '@/lib/food-library-actions';
import StopSelectPicker from '@/components/builder/TripPlanner/StopSelectPicker';

const field='w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-700/10';
const label='block space-y-1.5 text-xs font-semibold text-slate-700';
const button='inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40';
const primary='inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-green-800 px-4 py-2 text-sm font-semibold text-white hover:bg-green-900 disabled:opacity-40';
const blankFood=():FoodTemplate=>({name:'',startingUnits:1,unitType:'item',gramsPerUnit:null,countInPack:true});
const numberValue=(s:string,max:number)=>Math.min(max,Math.max(0,Number(s)||0));

export default function MyFoodsLibrary({initial,foodIndex,kitId,create}:{initial:RemoteFoodLibrary;foodIndex?:number;kitId?:string;create?:string}){
  const [remote,setRemote]=useState(initial);
  const [query,setQuery]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const busyRef=useRef(false);
  const [foodDraft,setFoodDraft]=useState<{index:number;food:FoodTemplate}|null>(() => {
    if (foodIndex !== undefined && initial.library.foods[foodIndex]) return {index:foodIndex,food:{...initial.library.foods[foodIndex]}};
    return create==="food" && initial.library.foods.length<150 ? {index:-1,food:blankFood()} : null;
  });
  const [kitDraft,setKitDraft]=useState<FoodBundle|null>(() => {
    const kit = initial.library.bundles.find(b=>b.id===kitId);
    if (kit) return structuredClone(kit);
    return create==="kit" && initial.library.bundles.length<60 ? {id:crypto.randomUUID(),name:"",items:[]} : null;
  });
  const [kitFood,setKitFood]=useState('');
  const [browserLibrary,setBrowserLibrary]=useState<FoodLibrary>(emptyFoodLibrary);
  const upload=useRef<HTMLInputElement>(null);
  const library=remote.library;
  useEffect(()=>{
    let active=true;
    queueMicrotask(()=>{
      if(!active)return;
      try{const raw=localStorage.getItem(FOOD_LIBRARY_KEY);if(raw)setBrowserLibrary(readFoodLibraryJSON(raw));}
      catch{setNotice('The old browser library could not be read. Import a backup if available.');}
    });
    return()=>{active=false;};
  },[]);

  async function save(next:FoodLibrary){
    if(busyRef.current)return false;
    busyRef.current=true;setBusy(true);setNotice('');
    try{
      const valid=readFoodLibraryJSON(JSON.stringify(next));
      if(new Set(valid.foods.map(templateKeyForImport)).size!==valid.foods.length)throw Error('A food with this name and measurement already exists.');
      const updated=await putRemoteFoodLibrary(JSON.stringify(valid),remote.revision);
      setRemote(updated);setNotice('My Foods updated.');return true;
    }catch(e){setNotice(e instanceof Error?e.message:'Could not save My Foods.');return false;}
    finally{busyRef.current=false;setBusy(false);}
  }
  async function refresh(){
    if(busyRef.current||foodDraft||kitDraft)return;
    busyRef.current=true;setBusy(true);
    try{const current=await getRemoteFoodLibrary();if(!current)throw Error('Sign in to manage My Foods.');setRemote(current);setNotice('Loaded latest My Foods.');}
    catch(e){setNotice(e instanceof Error?e.message:'Could not refresh My Foods.');}
    finally{busyRef.current=false;setBusy(false);}
  }
  const patchFood=(patch:Partial<FoodTemplate>)=>setFoodDraft(d=>d?{...d,food:{...d.food,...patch}}:d);
  async function submitFood(){
    if(!foodDraft)return;
    const f={...foodDraft.food,name:foodDraft.food.name.trim()};
    if(!f.name)return setNotice('Enter a food name.');
    const foods=foodDraft.index<0?[...library.foods,f]:library.foods.map((item,i)=>i===foodDraft.index?f:item);
    if(await save({...library,foods}))setFoodDraft(null);
  }
  async function submitKit(){
    if(!kitDraft)return;
    const b={...kitDraft,name:kitDraft.name.trim()};
    if(!b.name||!b.items.length)return setNotice('A kit needs a name and at least one food.');
    if(library.bundles.some(x=>x.id!==b.id&&normalizeFoodName(x.name)===normalizeFoodName(b.name)))return setNotice('A kit with this name already exists.');
    const bundles=library.bundles.some(x=>x.id===b.id)?library.bundles.map(x=>x.id===b.id?b:x):[...library.bundles,b];
    if(await save({...library,bundles})){setKitDraft(null);setKitFood('');}
  }
  async function merge(incoming:FoodLibrary){
    try{await save(mergeReusableFoods(library,incoming));}catch(e){setNotice(e instanceof Error?e.message:'Could not merge library.');}
  }
  async function importFile(file:File|undefined){
    if(!file)return;
    try{if(file.size>5000000)throw Error('Library exceeds 5 MB.');await merge(readFoodLibraryJSON(await file.text()));}
    catch(e){setNotice(e instanceof Error?e.message:'Could not import library.');}
    finally{if(upload.current)upload.current.value='';}
  }
  function backup(){
    const url=URL.createObjectURL(new Blob([JSON.stringify(library,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='trailpicker-food-library.json';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const matches=(text:string)=>normalizeFoodName(text).includes(normalizeFoodName(query));
  const editing=!!foodDraft||!!kitDraft;
  return <section className="min-w-0 space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-bold tracking-tight text-slate-950">Food &amp; kits</h2><p className="mt-1 text-sm text-slate-500">Reusable foods and kits for your trips.</p></div><div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy||editing||library.bundles.length>=60} onClick={()=>{setKitDraft({id:crypto.randomUUID(),name:'',items:[]});setKitFood('');}}><Library className="h-4 w-4"/> Create kit</button><button type="button" className={primary} disabled={busy||editing||library.foods.length>=150} onClick={()=>setFoodDraft({index:-1,food:blankFood()})}><Plus className="h-4 w-4"/> Add food</button></div></header>
    {notice&&<p role="status" className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">{notice}</p>}
    {foodDraft&&<div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><h3 className="text-lg font-semibold">{foodDraft.index<0?'New food':'Edit saved food'}</h3><fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
      <label className={`${label} sm:col-span-2`}>Food name<input className={field} maxLength={120} value={foodDraft.food.name} onChange={e=>patchFood({name:e.target.value})}/></label>
      <label className={label}>Default quantity<input className={field} type="number" min="0" max="10000" step="0.25" value={foodDraft.food.startingUnits} onChange={e=>patchFood({startingUnits:numberValue(e.target.value,10000)})}/></label>
      <StopSelectPicker label="Measurement" value={foodDraft.food.unitType??'item'} options={FOOD_UNIT_TYPES.map(v=>({value:v,label:FOOD_UNIT_OPTION_LABELS[v]}))} onChange={v=>patchFood({unitType:v as FoodUnitType,gramsPerUnit:v==='g'?1:foodDraft.food.unitType==='g'?null:foodDraft.food.gramsPerUnit,customUnit:v==='custom'?foodDraft.food.customUnit||'portion':undefined,customUnitPlural:v==='custom'?foodDraft.food.customUnitPlural:undefined})}/>
      {foodDraft.food.unitType==='custom'&&<><label className={label}>Custom unit<input className={field} maxLength={32} value={foodDraft.food.customUnit??''} onChange={e=>patchFood({customUnit:e.target.value})}/></label><label className={label}>Plural (optional)<input className={field} maxLength={32} value={foodDraft.food.customUnitPlural??''} onChange={e=>patchFood({customUnitPlural:e.target.value||undefined})}/></label></>}
      {foodDraft.food.unitType!=='g'&&<label className={label}>Content weight (g/unit)<input className={field} type="number" min="0" max="100000" step="0.1" value={foodDraft.food.gramsPerUnit??''} placeholder="Unknown" onChange={e=>patchFood({gramsPerUnit:e.target.value===''?null:numberValue(e.target.value,100000)})}/></label>}
      <label className={label}>Packaging weight (g) {foodDraft.food.unitType==='g'?'per batch':'per unit'}<input className={field} type="number" min="0" max="10000" step="0.1" value={foodDraft.food.packageGrams??''} placeholder="Optional" onChange={e=>patchFood({packageGrams:e.target.value===''?undefined:numberValue(e.target.value,10000)})}/></label>
      <StopSelectPicker label="Category" value={foodDraft.food.category??''} options={[{value:'',label:'Uncategorized'},...FOOD_CATEGORIES.map(v=>({value:v,label:FOOD_CATEGORY_LABELS[v]}))]} onChange={v=>patchFood({category:(v||undefined) as FoodCategory|undefined})}/>
      <label className={`${label} sm:col-span-2`}>Notes<textarea className={field} rows={2} maxLength={300} value={foodDraft.food.notes??''} onChange={e=>patchFood({notes:e.target.value})}/></label>
    </fieldset><p className="text-xs text-slate-500">Changes only affect future imports, not food already packed in a trip.</p><div className="flex justify-end gap-2"><button type="button" className={button} disabled={busy} onClick={()=>setFoodDraft(null)}>Cancel</button><button type="button" className={primary} disabled={busy||!foodDraft.food.name.trim()} onClick={()=>void submitFood()}>{busy?'Saving…':'Save food'}</button></div></div>}
    {kitDraft&&<div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><h3 className="text-lg font-semibold">Food kit</h3><fieldset disabled={busy} className="space-y-4"><label className={label}>Kit name<input className={field} maxLength={80} value={kitDraft.name} onChange={e=>setKitDraft(d=>d?{...d,name:e.target.value}:d)}/></label><div className="space-y-2">{kitDraft.items.map((f,i)=><div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2"><span className="min-w-0 flex-1 text-sm font-medium">{f.name} · {foodQuantityLabel(f,1)}</span><input className={`${field} !w-24`} type="number" min="0" max="10000" step="0.25" aria-label={`Quantity for ${f.name}`} value={f.startingUnits} onChange={e=>setKitDraft(d=>d?{...d,items:d.items.map((x,j)=>j===i?{...x,startingUnits:numberValue(e.target.value,10000)}:x)}:d)}/><button type="button" className={button} aria-label={`Remove ${f.name}`} onClick={()=>setKitDraft(d=>d?{...d,items:d.items.filter((_,j)=>j!==i)}:d)}><X className="h-4 w-4"/></button></div>)}</div><div className="flex items-end gap-2"><div className="min-w-0 flex-1"><StopSelectPicker label="Add saved food" value={kitFood} options={[{value:'',label:'Choose food'},...library.foods.map((f,i)=>({value:String(i),label:f.name}))]} onChange={setKitFood}/></div><button type="button" className={button} disabled={!kitFood||kitDraft.items.length>=40} onClick={()=>{const f=library.foods[Number(kitFood)];if(f)setKitDraft(d=>d?{...d,items:[...d.items,{...f}]}:d);setKitFood('');}}>Add</button></div></fieldset><div className="flex justify-end gap-2"><button type="button" className={button} disabled={busy} onClick={()=>setKitDraft(null)}>Cancel</button><button type="button" className={primary} disabled={busy||!kitDraft.name.trim()||!kitDraft.items.length} onClick={()=>void submitKit()}>{busy?'Saving…':'Save kit'}</button></div></div>}
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center gap-2"><label className="relative min-w-40 flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400"/><input className={`${field} pl-9`} placeholder="Search foods or kits" aria-label="Search My Foods" value={query} onChange={e=>setQuery(e.target.value)}/></label><button className={button} type="button" onClick={backup}><Download className="h-4 w-4"/> Backup</button><button className={button} type="button" disabled={busy||editing} onClick={()=>upload.current?.click()}><FileUp className="h-4 w-4"/> Import</button><input ref={upload} type="file" accept=".json,application/json" className="hidden" onChange={e=>void importFile(e.target.files?.[0])}/><button type="button" className={button} disabled={busy||editing} onClick={()=>void refresh()}>Refresh</button></div>
    {!!(browserLibrary.foods.length||browserLibrary.bundles.length)&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600"><span>Old browser library: {browserLibrary.foods.length} foods · {browserLibrary.bundles.length} kits. Existing account entries are preserved.</span><button className={button} disabled={busy||editing} type="button" onClick={()=>void merge(browserLibrary)}>Import browser library</button></div>}
    <h3 className="text-base font-semibold">Saved foods <span className="text-sm font-normal text-slate-500">({library.foods.length})</span></h3>
    {!library.foods.some(f=>matches(`${f.name} ${f.notes??''}`))&&<p className="py-4 text-center text-sm text-slate-500">No matching foods.</p>}
    <div className="divide-y divide-slate-100">{library.foods.map((f,i)=>matches(`${f.name} ${f.notes??''}`)&&<div key={i} className="flex flex-wrap items-center gap-3 py-3"><ShoppingBasket className="h-5 w-5 shrink-0 text-slate-400"/><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{f.name}</p><p className="text-xs text-slate-500">{foodQuantityLabel(f,f.startingUnits)} · {f.gramsPerUnit===null?'Unknown weight':`${f.gramsPerUnit} g/unit`}{f.category?` · ${FOOD_CATEGORY_LABELS[f.category]}`:''}</p></div><button type="button" className={button} disabled={busy||editing} onClick={()=>setFoodDraft({index:i,food:{...f}})}>Edit</button><button type="button" className={button} aria-label={`Delete ${f.name}`} disabled={busy||editing} onClick={()=>{if(window.confirm(`Remove ${f.name} from My Foods? Existing trips and kits are unchanged.`))void save({...library,foods:library.foods.filter((_,j)=>j!==i)});}}><Trash2 className="h-4 w-4"/></button></div>)}</div>
    <h3 className="border-t border-slate-100 pt-4 text-base font-semibold">Food kits <span className="text-sm font-normal text-slate-500">({library.bundles.length})</span></h3>
    {!library.bundles.some(b=>matches(b.name))&&<p className="py-4 text-center text-sm text-slate-500">No matching kits.</p>}
    <div className="divide-y divide-slate-100">{library.bundles.filter(b=>matches(b.name)).map(b=><div key={b.id} className="flex flex-wrap items-center gap-3 py-3"><Library className="h-5 w-5 text-slate-400"/><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{b.name}</p><p className="text-xs text-slate-500">{b.items.length} foods</p></div><button type="button" className={button} disabled={busy||editing} onClick={()=>{setKitDraft({...b,items:b.items.map(f=>({...f}))});setKitFood('');}}>Edit</button><button type="button" className={button} disabled={busy||editing} aria-label={`Delete kit ${b.name}`} onClick={()=>{if(window.confirm(`Remove kit ${b.name}? Existing trips are unchanged.`))void save({...library,bundles:library.bundles.filter(x=>x.id!==b.id)});}}><Trash2 className="h-4 w-4"/></button></div>)}</div></div>
  </section>;
}


