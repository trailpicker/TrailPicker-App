"use client";

import { inventoryField as input, inventoryLabel as label } from "./InventoryEditorStyles";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronDown, Copy, Library, Minus, Package, Plus, RotateCcw, Search, SlidersHorizontal, Trash2, X, ArchiveRestore, Settings2, Info } from "lucide-react";
import {
  FOOD_CATEGORIES, FOOD_UNIT_TYPES, type FoodCategory, type FoodForecast,
  type FoodItem, type FoodPlan, type FoodUnitType, type FoodPackagingDisposal,
} from "@/lib/food-plan";
import {
  applyFoodBatch, archiveFoods, restoreArchivedFood, convertFoodMeasurement, foodInventoryBalances, foodQuantityLabel, FOOD_CATEGORY_LABELS,
  FOOD_UNIT_LABELS, FOOD_UNIT_OPTION_LABELS, normalizeFoodName,
} from "@/lib/food-inventory";
import { emptyFoodLibrary, parseFoodInventoryCSV, applyFoodImport, templateKeyForImport, FOOD_LIBRARY_KEY, mergeReusableFoods, mergeFoodTemplates, parseBulkFoodLines, readFoodInventoryJSON, readFoodLibraryJSON, type FoodBundle, type FoodLibrary, type FoodTemplate, type ImportConflictStrategy } from "@/lib/food-library";
import { getRemoteFoodLibrary, putRemoteFoodLibrary } from "@/lib/food-library-actions";
import StopSelectPicker from "@/components/builder/TripPlanner/StopSelectPicker";
import {
  FOOD_INVENTORY_IMPORT, FOOD_INVENTORY_EXPORT_REQUEST, FOOD_INVENTORY_PENDING_PREFIX,
  type FoodInventoryImportRequest, type FoodInventoryExportRequest,
} from "@/lib/food-inventory-toolbar-events";

const btn = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 transition-colors hover:border-green-300 hover:bg-green-50 hover:text-green-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:cursor-not-allowed disabled:opacity-40";
const newId = () => crypto.randomUUID();
const clamp = (text: string, max = 10000) => text.trim() === "" || !Number.isFinite(Number(text)) ? 0 : Math.max(0, Math.min(max, Number(Number(text).toFixed(3))));
const snapshot = (food: FoodItem):FoodTemplate => { const {id,...rest}=food;void id;return {...rest,customFields:rest.customFields?.map(f=>({...f}))}; };
const templateKey=templateKeyForImport;

export default function FoodInventorySection({buildId,plan,exportFoods=plan.foods,onChange,forecast,days,format,inventoryTarget,onClose,onRevealImport,onFocusFood}:{
  buildId:string;plan:FoodPlan;exportFoods?:FoodItem[];onChange:(p:FoodPlan)=>void;forecast:FoodForecast;
  days:{id:string,date:Date}[];format:(grams:number)=>string;
  inventoryTarget:import("@/lib/inventory-workspace").InventoryTarget|null;onClose?:()=>void;onRevealImport?:()=>void;onFocusFood?:(id:string)=>void;
}) {
  const mode=inventoryTarget?.kind;
  const focus=inventoryTarget?.kind==='food'?inventoryTarget.id:null;
  const [name,setName]=useState('');
  const [notice,setNotice]=useState('');
  const [editing,setEditing]=useState<string|null>(null);
  const [confirmation,setConfirmation]=useState<string|null>(null);
  const [undo,setUndo]=useState<{before:FoodPlan;after:string}|null>(null);
  const [search,setSearch]=useState('');
  const [category,setCategory]=useState<FoodCategory|'all'>('all');
  const [attentionOnly,setAttentionOnly]=useState(false);
  const [sort,setSort]=useState<'manual'|'name'|'weight'|'packed'|'unassigned'>('manual');
  const [selectionMode,setSelectionMode]=useState(mode==='food-batch-edit');
  const [selected,setSelected]=useState<string[]>([]);
  const [batchOpen,setBatchOpen]=useState(false);
  const [batchCategory,setBatchCategory]=useState<FoodCategory|'unchanged'>('unchanged');
  const [batchQuantityMode,setBatchQuantityMode]=useState<'none'|'set'|'add'>('none');
  const [batchQuantity,setBatchQuantity]=useState('');
  const [batchWeightEnabled,setBatchWeightEnabled]=useState(false);
  const [batchWeight,setBatchWeight]=useState('');
  const [batchPaste,setBatchPaste]=useState('');
  const [library,setLibrary]=useState<FoodLibrary>(emptyFoodLibrary);
  const [libraryMode,setLibraryMode]=useState<'loading'|'guest'|'account'|'offline'>('loading');
  const [librarySaving,setLibrarySaving]=useState(false);
  const libraryBusy=useRef(false);
  const libraryReady=libraryMode!=='loading';
  const [importPreview,setImportPreview]=useState<{name:string;source:string;items:FoodTemplate[]}|null>(null);
  const [importSelection,setImportSelection]=useState<number[]>([]);
  const [importStrategy,setImportStrategy]=useState<ImportConflictStrategy>('skip');
  const [libraryQuery,setLibraryQuery]=useState('');
  const [bundleName,setBundleName]=useState('');
  const [advancedFood,setAdvancedFood]=useState<string|null>(null);
  const [disposalDraftFood,setDisposalDraftFood]=useState<string|null>(null);
  const [disposalDraftDay,setDisposalDraftDay]=useState('');

  useEffect(()=>{
    let active=true;
    let local=emptyFoodLibrary();
    try {
      const saved=localStorage.getItem(FOOD_LIBRARY_KEY);
      if(saved) local=readFoodLibraryJSON(saved);
    } catch { queueMicrotask(() => { if(active) setNotice('The previous local library could not be read. A backup may need importing.'); }); }
    void getRemoteFoodLibrary().then(remote=>{
      if(!active)return;
      if(remote) {
        setLibrary(remote.library);setLibraryMode('account');
      } else {setLibrary(local);setLibraryMode('guest');}
    }).catch(()=>{
      if(!active)return;
      setLibrary(local);setLibraryMode('offline');
      setNotice('Could not reach your account library. Browser-local library is available, but it is NOT synced.');
    });
    return ()=>{active=false;};
  },[]);
  async function saveLibraryEntries(incoming:FoodLibrary) {
    if(!libraryReady||libraryBusy.current)return false;
    libraryBusy.current=true;setLibrarySaving(true);
    try {
      if(libraryMode==='account'){
        const remote=await getRemoteFoodLibrary();if(!remote)throw Error('Sign in to save to My Foods.');
        const next=mergeReusableFoods(remote.library,incoming,true);
        const saved=await putRemoteFoodLibrary(JSON.stringify(next),remote.revision);
        setLibrary(saved.library);
      }else{
        const raw=localStorage.getItem(FOOD_LIBRARY_KEY);
        const latest=raw?readFoodLibraryJSON(raw):library;
        const next=mergeReusableFoods(latest,incoming,true);
        localStorage.setItem(FOOD_LIBRARY_KEY,JSON.stringify(next));setLibrary(next);
      }
      setNotice(libraryMode==='account'?'Saved to My Foods.':'Saved to My Foods in this browser (not synced).');
      return true;
    }catch(error){setNotice(error instanceof Error?error.message:'Could not save to My Foods.');return false;}
    finally{libraryBusy.current=false;setLibrarySaving(false);}
  }

  useEffect(()=>{if(mode==='food-library'&&libraryMode==='account'){let current=true;void getRemoteFoodLibrary().then(remote=>{if(current&&remote)setLibrary(remote.library);}).catch(()=>{if(current)setNotice('Could not refresh My Foods.');});return()=>{current=false;};}},[mode,libraryMode]);
  const balances=useMemo(()=>foodInventoryBalances(plan),[plan]);
  const byId=useMemo(()=>new Map(balances.map(b=>[b.foodId,b])),[balances]);
  const shortDay=useMemo(()=>new Map(plan.foods.map(f=>[f.id,forecast.days.find(d=>d.shortfalls.some(s=>s.foodId===f.id))?.day])),[plan.foods,forecast.days]);
  const issues=useMemo(()=>new Set(balances.filter(b=>b.weightUnknown || b.supplyUncertain || b.shortfall>0 || shortDay.get(b.foodId)!==undefined).map(b=>b.foodId)),[balances,shortDay]);
  const filteredFoods=useMemo(()=>{
    const q=normalizeFoodName(search);
    const matches=plan.foods.filter(f=>{
      const fields=f.customFields?.map(x=>x.value).join(' ')??'';
      return (!q || normalizeFoodName(`${f.name} ${f.notes??''} ${fields}`).includes(q)) &&
        (category==='all' || (f.category??'other')===category) && (!attentionOnly || issues.has(f.id));
    });
    return sort==='manual' ? matches : [...matches].sort((a,b)=>{
      if (sort==='name') return a.name.localeCompare(b.name);
      const va=sort==='weight' ? (byId.get(a.id)?.knownWeightGrams??0) : sort==='packed' ? a.startingUnits : (byId.get(a.id)?.unassigned??0);
      const vb=sort==='weight' ? (byId.get(b.id)?.knownWeightGrams??0) : sort==='packed' ? b.startingUnits : (byId.get(b.id)?.unassigned??0);
      return vb-va || a.name.localeCompare(b.name);
    });
  },[plan.foods,search,category,attentionOnly,issues,sort,byId]);
  const visible=focus?plan.foods.filter(f=>f.id===focus):filteredFoods;
  const [previousTarget,setPreviousTarget]=useState({mode,focus});
  if(previousTarget.mode!==mode||previousTarget.focus!==focus){
    setPreviousTarget({mode,focus});
    setSelectionMode(mode==='food-batch-edit');setSelected([]);setBatchOpen(false);setConfirmation(null);setAdvancedFood(null);
  }
  const selectedSet=useMemo(()=>new Set(selected.filter(id=>plan.foods.some(f=>f.id===id))),[selected,plan.foods]);
  const savedMatches=useMemo(()=>library.foods.filter(f=>normalizeFoodName(f.name).includes(normalizeFoodName(name))).slice(0,5),[library.foods,name]);
  const libraryList=useMemo(()=>library.foods.filter(f=>normalizeFoodName(f.name).includes(normalizeFoodName(libraryQuery))),[library.foods,libraryQuery]);
  const duplicate=plan.foods.find(f=>normalizeFoodName(f.name)===normalizeFoodName(name));
  const selectedFoods=plan.foods.filter(f=>selectedSet.has(f.id));

  function commit(next:FoodPlan, message?:string) {
    onChange(next);
    setUndo(null);
    setConfirmation(null);
    if (message!==undefined) setNotice(message);
  }
  function updateFood(id:string, patch:Partial<FoodItem>) {
    commit({...plan,foods:plan.foods.map(f=>f.id===id?{...f,...patch}:f)});
  }
  function addTemplate(entry:FoodTemplate) {
    const result=mergeFoodTemplates(plan.foods,[entry],newId);
    if (result.added) { commit({...plan,foods:result.foods},`Added ${entry.name} from your food library.`);setName(''); }
    else setNotice(`${entry.name} is already packed, or the inventory has reached its 150-item limit.`);
  }
  function addFood() {
    const food=name.trim();
    if (!food || plan.foods.length>=150) return;
    if (duplicate) {setEditing(duplicate.id);setNotice(`${duplicate.name} already exists. Adjust its packed quantity instead of creating an accidental duplicate.`);return;}
    const item:FoodItem={id:newId(),name:food,unitType:'item',gramsPerUnit:null,startingUnits:1,countInPack:true};
    commit({...plan,foods:[...plan.foods,item]},'Food added. Quantity and weight can be filled in later.');
    setName('');
  }
  function adjustQuantity(food:FoodItem,delta:number) {
    updateFood(food.id,{startingUnits:Math.max(0,Math.min(10000,Number((food.startingUnits+delta).toFixed(3))))});
  }
  function changeUnit(food:FoodItem,to:FoodUnitType) {
    try {
      const next=convertFoodMeasurement(plan,food.id,to);
      if(next!==plan) commit(next,'Unit changed. Verify quantity and packaging mass if switching measurement types.');
    } catch(error) {setNotice(error instanceof Error?error.message:'Could not convert the food unit.');}
  }
  function duplicateFood(food:FoodItem) {
    if(plan.foods.length>=150) return setNotice('Inventory is full (150 foods).');
    const copy={...food,id:newId(),name:`${food.name} (copy)`.slice(0,120),customFields:food.customFields?.map(f=>({...f}))};
    commit({...plan,foods:[...plan.foods,copy]},`Duplicated ${food.name}. Meal assignments were not copied.`);
    setEditing(copy.id);onFocusFood?.(copy.id);
  }
  function deleteFoods(ids:string[]) {
    try {
      const next=archiveFoods(plan,new Set(ids),new Date().toISOString());
      setUndo({before:plan,after:JSON.stringify(next)});onChange(next);
      setConfirmation(null);setEditing(null);setSelected([]);
      setNotice(`Archived ${ids.length} food ${ids.length===1?'entry':'entries'}. Linked meal assignments are retained in the trip trash and can be restored after saving.`);
    } catch(error) {setNotice(error instanceof Error?error.message:'Could not archive food safely.');}
  }
  function permanentlyDeleteArchive(id:string){
    commit({...plan,foodTrash:plan.foodTrash?.filter(e=>e.id!==id)},'Archived food permanently removed. This cannot be undone after saving the trip.');
    setConfirmation(null);
  }
  function restoreFood(id:string){
    try {
      const result=restoreArchivedFood(plan,id,new Set(days.map(d=>d.id)),newId);
      commit(result.plan,`Food restored with ${result.restoredMeals} meals. ${result.skippedMeals} meal references to removed trip days were skipped.`);
      setEditing(id);
    }catch(error){setNotice(error instanceof Error?error.message:'Could not restore archived food.');}
  }
  function saveToLibrary(foods:FoodItem[]) {
    void saveLibraryEntries({version:1,foods:foods.map(snapshot),bundles:[]});
  }
  async function saveBundle() {
    const trimmed=bundleName.trim();
    if(!trimmed||!selectedFoods.length||selectedFoods.length>40)return;
    if(await saveLibraryEntries({version:1,foods:[],bundles:[{id:newId(),name:trimmed.slice(0,80),items:selectedFoods.map(snapshot)}]}))setBundleName('');
  }
  function addBundle(bundle:FoodBundle) {
    setImportPreview({name:bundle.name,source:'Food bundle',items:bundle.items});
    setImportSelection(bundle.items.map((_,i)=>i));setImportStrategy('add-quantity');
    onRevealImport?.();
    setNotice('Review the bundle before adding its foods. Existing foods can be combined instead of silently skipped.');
  }
  function addBulkPaste() {
    try {
      const entries=parseBulkFoodLines(batchPaste);
      const result=mergeFoodTemplates(plan.foods,entries,newId);
      if(result.added) commit({...plan,foods:result.foods},`Added ${result.added} foods; ${result.skipped} duplicates or over the inventory limit skipped.`);
      else setNotice('No new entries added. Check for duplicates or a full inventory.');
      setBatchPaste('');
    } catch(error) {setNotice(error instanceof Error?error.message:'Could not process these food entries.');}
  }
  function applyBatch() {
    if(!selectedSet.size) return;
    const edit:Parameters<typeof applyFoodBatch>[2]={};
    if(batchCategory!=='unchanged') edit.category=batchCategory;
    if(batchQuantityMode!=='none') {
      if(batchQuantity.trim()==='' || !Number.isFinite(Number(batchQuantity)) || (batchQuantityMode==='set' && Number(batchQuantity)<0)) return setNotice('Enter a valid quantity for batch editing.');
      edit.quantityMode=batchQuantityMode;edit.quantity=Number(batchQuantity);
    }
    if(batchWeightEnabled) {
      if(batchWeight.trim()!=='' && (!Number.isFinite(Number(batchWeight)) || Number(batchWeight)<0 || Number(batchWeight)>100000)) return setNotice('Unit weight must be 0–100000 g or blank for unknown.');
      edit.gramsPerUnit=batchWeight.trim()===''?null:Number(batchWeight);
    }
    if(!Object.keys(edit).length) return setNotice('Choose at least one batch change.');
    commit({...plan,foods:applyFoodBatch(plan.foods,selectedSet,edit)},`Updated ${selectedSet.size} selected foods. Bulk gram unit weights remain 1 g.`);
    setBatchOpen(false);
  }
  function setCustomUnit(food:FoodItem,name:string) {
    updateFood(food.id,{customUnit:name.slice(0,32)});
  }
  function updateCustomField(food:FoodItem,index:number,patch:{label?:string;value?:string}) {
    const fields=(food.customFields??[]).map((f,i)=>i===index?{...f,...patch}:f);
    updateFood(food.id,{customFields:fields});
  }
  function addPackagingDisposal(food:FoodItem,dayId:string) {
    if(!dayId) return setNotice('Set trip dates before scheduling packaging disposal.');
    if((plan.packagingDisposals?.length??0)>=1000) return setNotice('Packaging disposal limit reached.');
    const existing=plan.packagingDisposals?.filter(d=>d.foodId===food.id)??[];
    const mass=(food.packageGrams??0)*(food.unitType==='g'?(food.startingUnits>0?1:0):food.startingUnits);
    const suggested=Math.max(0,Number((mass-existing.reduce((n,d)=>n+d.grams,0)).toFixed(3)));
    const disposal:FoodPackagingDisposal={id:newId(),dayId,foodId:food.id,grams:Math.max(0.01,suggested)};
    commit({...plan,packagingDisposals:[...(plan.packagingDisposals??[]),disposal]},'Packaging disposal added. Review its grams and the forecast warning if it exceeds available packaging.');
    setDisposalDraftFood(null);
  }
  function removeDisposal(id:string) {commit({...plan,packagingDisposals:plan.packagingDisposals?.filter(d=>d.id!==id)});}
  function reviewImportedInventory(fileName:string, text:string) {
    try {
      if(new TextEncoder().encode(text).length>250000) throw Error('Inventory import exceeds the 250 KB limit.');
      const isCsv=fileName.toLowerCase().endsWith('.csv');
      const imported=isCsv?parseFoodInventoryCSV(text):readFoodInventoryJSON(text);
      setImportPreview({name:fileName,source:isCsv?'CSV':'JSON',items:imported});
      setImportSelection(imported.map((_,i)=>i));setImportStrategy('skip');
      setNotice('Review the imported foods below. No changes are applied until you confirm.');
    }catch(e){setImportPreview(null);setNotice(e instanceof Error?e.message:'Could not read inventory import.');}
  }

  useEffect(() => {
    function receiveImport(event:Event) {
      const request=(event as CustomEvent<FoodInventoryImportRequest>).detail;
      if(request?.buildId!==buildId) return;
      onRevealImport?.();
      reviewImportedInventory(request.fileName,request.text);
    }
    function receiveExport(event:Event) {
      const request=(event as CustomEvent<FoodInventoryExportRequest>).detail;
      if(request?.buildId===buildId) request.respond(exportFoods);
    }
    window.addEventListener(FOOD_INVENTORY_IMPORT,receiveImport);
    window.addEventListener(FOOD_INVENTORY_EXPORT_REQUEST,receiveExport);
    // Import may have been selected in Gear before Trip Planner mounted.
    const pendingKey=`${FOOD_INVENTORY_PENDING_PREFIX}${buildId}`;
    const pending=sessionStorage.getItem(pendingKey);
    if(pending){
      sessionStorage.removeItem(pendingKey);
      try {
        const request=JSON.parse(pending) as FoodInventoryImportRequest;
        if(request.buildId===buildId) receiveImport(new CustomEvent(FOOD_INVENTORY_IMPORT,{detail:request}));
      }catch {queueMicrotask(() => setNotice('Could not recover the pending food import. Choose the file again.'));}
    }
    return ()=>{
      window.removeEventListener(FOOD_INVENTORY_IMPORT,receiveImport);
      window.removeEventListener(FOOD_INVENTORY_EXPORT_REQUEST,receiveExport);
    };
    // Intentional: the import handler only reads state setters and a static build ID.
  },[buildId,exportFoods,onRevealImport]);
  function commitImport(){
    if(!importPreview)return;
    try {
      const result=applyFoodImport(plan.foods,importPreview.items,new Set(importSelection),importStrategy,newId);
      commit({...plan,foods:result.foods},`Imported ${result.added} new foods, updated ${result.updated}, skipped ${result.skipped}. ${result.warnings.slice(0,2).join(' ')}`);
      setImportPreview(null);
    }catch(error){setNotice(error instanceof Error?error.message:'Import failed; inventory was not changed.');}
  }
  function toggleSelect(id:string){setSelected(old=>old.includes(id)?old.filter(v=>v!==id):[...old,id]);}

  return (
    <>
      <section id="food-inventory" className="scroll-mt-20 space-y-3" aria-label="Food editor">
        <div className="min-w-0">
          {(mode==='food-add')&&<form className="flex flex-col gap-2 sm:flex-row" onSubmit={event=>{event.preventDefault();addFood();}}>
            <div className="relative min-w-0 flex-1">
              <input className={input} aria-label="Food name to add" maxLength={120} placeholder="Add a food, e.g. Oatmeal" value={name} onChange={event=>setName(event.target.value)} />
              {name.trim().length>=2 && !duplicate && savedMatches.length>0 && <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-xl" aria-label="Saved food suggestions">
                {savedMatches.map((item,i)=><button key={`${templateKey(item)}-${i}`} type="button" className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs hover:bg-green-50" onClick={()=>addTemplate(item)}>
                  <span className="font-medium text-gray-800">{item.name}</span><span className="text-gray-500">From library · {foodQuantityLabel(item,item.startingUnits)}</span>
                </button>)}
              </div>}
            </div>
            <button type="submit" disabled={!name.trim()||plan.foods.length>=150} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-green-800 bg-green-800 px-4 py-2 text-sm font-semibold text-white hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-40"><Plus className="h-4 w-4" aria-hidden="true"/>Add food</button>
          </form>}
          {(mode==='food-add')&&duplicate && name.trim() && <div className="mt-2 flex items-center gap-2 text-xs text-amber-800"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true"/> Already in inventory: {duplicate.name}. <button type="button" className="font-semibold underline" onClick={()=>{adjustQuantity(duplicate,duplicate.unitType==='g'?25:1);setName('');}}>Increase packed quantity instead</button></div>}
          {mode==='food-library'&&!libraryReady&&<p role="status" className="text-xs text-gray-500">Loading My Foods…</p>}
          {((mode==='food-library'&&libraryReady))&&<div className="space-y-3" aria-label="Add from My Foods">
            <div className="flex justify-end"><Link href="/profile/foods" target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-green-800 hover:underline">Manage My Foods</Link></div>
            {libraryMode!=='account'&&<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500"><span>Browser library · sign in to manage and sync it in My Foods.</span><button type="button" className={btn} onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(library,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='trailpicker-food-library.json';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Backup browser library</button></div>}
            <input className={input} placeholder="Search saved foods or kits" aria-label="Search My Foods" value={libraryQuery} onChange={e=>setLibraryQuery(e.target.value)}/>
            <div className="max-h-64 divide-y divide-gray-100 overflow-y-auto">
              {libraryList.map((food,i)=><div key={`${templateKey(food)}-${i}`} className="flex items-center justify-between gap-2 py-2"><div className="min-w-0"><p className="truncate text-sm font-medium">{food.name}</p><p className="text-xs text-gray-500">{foodQuantityLabel(food,food.startingUnits)} · {food.gramsPerUnit===null?'Unknown weight':`${food.gramsPerUnit} g/unit`}</p></div><button type="button" className={btn} disabled={plan.foods.length>=150} onClick={()=>addTemplate(food)}><Plus className="h-3.5 w-3.5"/> Add</button></div>)}
              {library.bundles.filter(b=>normalizeFoodName(b.name).includes(normalizeFoodName(libraryQuery))).map(b=><div key={b.id} className="flex items-center justify-between gap-2 py-2"><div><p className="text-sm font-medium">{b.name}</p><p className="text-xs text-gray-500">Kit · {b.items.length} foods</p></div><button type="button" className={btn} onClick={()=>addBundle(b)}><Plus className="h-3.5 w-3.5"/> Add kit</button></div>)}
              {!libraryList.length&&!library.bundles.some(b=>normalizeFoodName(b.name).includes(normalizeFoodName(libraryQuery)))&&<p className="py-6 text-center text-sm text-gray-500">{libraryQuery.trim()?"No matching saved foods or kits.":"No saved foods or kits yet."}</p>}
            </div>
          </div>}
          {(mode==='food-batch-add') && <div className="space-y-3">
            <textarea className={`${input} min-h-28`} aria-label="Batch food entry" value={batchPaste} onChange={event=>setBatchPaste(event.target.value)} placeholder={'Oatmeal\nEnergy bar | 6 | bar | 55\nTrail mix | 500 | g'} />
            <p className="text-xs text-gray-500">One per line. Optional: Name | Starting quantity | Unit | Content weight in grams. Duplicates are skipped.</p>
            <div className="flex justify-end gap-2"><button type="button" className={btn} onClick={()=>onClose?.()}>Cancel</button><button type="button" className="inline-flex min-h-10 items-center justify-center rounded-lg bg-green-800 px-4 py-2 text-sm font-semibold text-white hover:bg-green-900 disabled:opacity-40" disabled={!batchPaste.trim()} onClick={addBulkPaste}>Add foods</button></div>
          </div>}
          {importPreview && (mode==='food-import') && <div className="mt-4 space-y-3 rounded-xl border border-green-200 bg-green-50/30 p-4" role="region" aria-label="Food import preview">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="text-sm font-bold text-gray-900">Review imported foods</h4><p className="mt-1 text-xs text-gray-600">{importPreview.name} · {importPreview.items.length} {importPreview.source} entries. No changes are applied until you confirm.</p></div><button type="button" className={btn} onClick={()=>setImportPreview(null)}>Cancel import</button></div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[15rem] flex-1 sm:max-w-sm">
                <StopSelectPicker label="When a food already exists" value={importStrategy} onChange={value=>setImportStrategy(value as ImportConflictStrategy)} options={[
                  {value:'skip',label:'Keep existing, skip duplicate'},
                  {value:'add-quantity',label:'Add imported quantities'},
                  {value:'replace',label:'Replace details, keep existing ID'},
                  {value:'keep-both',label:'Keep both (rename imported copy)'},
                ]}/>
              </div>
              <button type="button" className={btn} onClick={()=>setImportSelection(importPreview.items.map((_,i)=>i))}>Select all</button>
              <button type="button" className={btn} onClick={()=>setImportSelection([])}>Select none</button>
            </div>
            <p className="text-xs text-gray-600">Replacing details preserves linked meal IDs, but can change weights or cause a shortage. Adding quantities keeps existing weights; review differences first.</p>
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-gray-200 bg-white p-2">
              {importPreview.items.map((food,i)=>{
                const existing=plan.foods.find(f=>templateKeyForImport(f)===templateKeyForImport(food));
                return <label key={`${i}-${food.name}`} className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-2 text-xs hover:bg-gray-50">
                  <input className="mt-0.5 accent-green-800" type="checkbox" checked={importSelection.includes(i)} onChange={e=>setImportSelection(p=>e.target.checked?[...p,i]:p.filter(n=>n!==i))}/>
                  <span className="min-w-0 flex-1"><span className="block font-semibold text-gray-900">{food.name}</span><span className="text-gray-600">{foodQuantityLabel(food,food.startingUnits)} · {food.gramsPerUnit===null?'unknown weight':`${food.gramsPerUnit} g/unit`}</span></span>
                  <span className={`shrink-0 font-semibold ${existing?'text-amber-800':'text-green-800'}`}>{existing?'Already exists':'New'}</span>
                </label>;
              })}
            </div>
            <button type="button" className="inline-flex min-h-9 items-center rounded-lg bg-green-800 px-4 text-xs font-semibold text-white hover:bg-green-900 disabled:opacity-40" disabled={!importSelection.length} onClick={commitImport}>Import {importSelection.length} selected foods</button>
          </div>}
          {notice && <div role="status" className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700"><span>{notice}</span><button type="button" aria-label="Dismiss inventory notice" onClick={()=>setNotice('')} className="font-semibold text-green-800">Dismiss</button></div>}
          {undo && JSON.stringify(plan)===undo.after && <div className="mt-3 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"><span>Food removed. Changes are not saved yet.</span><button type="button" className={`${btn} !border-amber-300`} onClick={()=>{onChange(undo.before);setUndo(null);setNotice('Deletion undone.');}}><RotateCcw className="h-3.5 w-3.5"/> Undo deletion</button></div>}
          {(mode==='food-batch-edit')&&<div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[11rem] flex-[2_1_12rem]"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true"/><input value={search} onChange={e=>setSearch(e.target.value)} className={`${input} pl-8`} placeholder="Search food or notes" aria-label="Search inventory" /></div>
            <div className="min-w-[10rem] flex-1 sm:max-w-[12rem]"><StopSelectPicker label="Filter food category" hideLabel value={category} onChange={value=>setCategory(value as FoodCategory|'all')} options={[{value:'all',label:'All categories'},...FOOD_CATEGORIES.map(cat=>({value:cat,label:FOOD_CATEGORY_LABELS[cat]}))]}/></div>
            <div className="min-w-[10rem] flex-1 sm:max-w-[12rem]"><StopSelectPicker label="Sort food inventory" hideLabel value={sort} onChange={value=>setSort(value as typeof sort)} options={[{value:'manual',label:'Original order'},{value:'name',label:'Name A–Z'},{value:'weight',label:'Heaviest first'},{value:'packed',label:'Highest packed qty'},{value:'unassigned',label:'Most unassigned'}]}/></div>
            <div className="min-w-[9rem]"><StopSelectPicker label="Filter inventory status" hideLabel value={attentionOnly?'attention':'all'} onChange={v=>setAttentionOnly(v==='attention')} options={[{value:'all',label:'All statuses'},{value:'attention',label:`Needs attention (${issues.size})`}]}/></div>
            <button type="button" className={`${btn} ${selectionMode?'!border-green-700 !bg-green-50':''}`} onClick={()=>{setSelectionMode(v=>!v);setSelected([]);setBatchOpen(false);}}><SlidersHorizontal className="h-3.5 w-3.5"/> Batch edit</button>
          </div>}
          {(mode==='food-batch-edit')&&selectionMode && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs">
            <span className="font-semibold text-gray-800">{selectedSet.size} selected</span>
            <button type="button" className={btn} onClick={()=>setSelected(visible.map(f=>f.id))}>Select visible</button>
            <button type="button" className={btn} onClick={()=>setSelected([])}>Clear</button>
            <button type="button" className={btn} disabled={!selectedSet.size} onClick={()=>setBatchOpen(v=>!v)}>Edit selected</button>
            <button type="button" className={btn} disabled={!selectedSet.size||!libraryReady||librarySaving} onClick={()=>saveToLibrary(selectedFoods)}>Save selected to My Foods</button>
            <button type="button" className={`${btn} !text-red-700`} disabled={!selectedSet.size} onClick={()=>setConfirmation('selected')}>Archive selected</button>
            {confirmation==='selected' && <div className="w-full space-y-2 rounded-lg border border-red-200 bg-red-50 p-3"><p className="font-semibold text-red-800">Delete {selectedSet.size} foods? Linked meals and food resupply records will be preserved in the trip trash.</p><div className="flex gap-2"><button type="button" className={btn} onClick={()=>deleteFoods([...selectedSet])}>Archive food</button><button type="button" className={btn} onClick={()=>setConfirmation(null)}>Cancel</button></div></div>}
            {batchOpen && <div className="grid w-full gap-3 border-t border-gray-200 pt-3 sm:grid-cols-3">
              <div><StopSelectPicker label="Category" value={batchCategory} onChange={value=>setBatchCategory(value as FoodCategory|'unchanged')} options={[{value:'unchanged',label:'Keep categories'},...FOOD_CATEGORIES.map(c=>({value:c,label:FOOD_CATEGORY_LABELS[c]}))]}/></div>
              <div><StopSelectPicker label="Packed quantity" value={batchQuantityMode} onChange={value=>setBatchQuantityMode(value as typeof batchQuantityMode)} options={[{value:'none',label:'Keep quantities'},{value:'add',label:'Increase by'},{value:'set',label:'Set to'}]}/>{batchQuantityMode!=='none' && <input className={`${input} mt-2`} aria-label="Batch quantity" type="number" step="0.25" value={batchQuantity} onChange={e=>setBatchQuantity(e.target.value)} />}</div>
              <label className={label}><span><input type="checkbox" className="mr-1 accent-green-800" checked={batchWeightEnabled} onChange={e=>setBatchWeightEnabled(e.target.checked)}/>Set content weight per unit</span><input className={input} aria-label="Batch unit weight grams" type="number" min="0" max="100000" step="0.1" placeholder="Blank = unknown" disabled={!batchWeightEnabled} value={batchWeight} onChange={e=>setBatchWeight(e.target.value)}/></label>
              <div className="sm:col-span-3"><button type="button" className={btn} onClick={applyBatch}>Apply to {selectedSet.size} selected foods</button><span className="ml-2 text-xs text-gray-500">Bulk gram unit weights stay at 1 g.</span></div>
            </div>}
            {selectedSet.size>0 && <div className="w-full border-t border-gray-200 pt-3"><label className={label}>Save selection as a reusable bundle<div className="mt-1 flex flex-wrap gap-2"><input className={`${input} max-w-sm`} maxLength={80} value={bundleName} placeholder="e.g. Three-day breakfast kit" onChange={e=>setBundleName(e.target.value)}/><button type="button" className={btn} onClick={saveBundle} disabled={!bundleName.trim()||selectedSet.size>40||library.bundles.length>=60||librarySaving||!libraryReady}>Save bundle</button></div></label></div>}
          </div>}
          {(mode==='food'||mode==='food-batch-edit')&&(plan.foods.length===0 ? <div className="py-10 text-center"><Package className="mx-auto h-7 w-7 text-gray-400" aria-hidden="true"/><p className="mt-3 text-sm font-semibold text-gray-900">No food packed yet</p><p className="mt-1 text-sm text-gray-500">Enter a name and press Enter. Everything else is optional.</p></div>:
            visible.length===0 ? <p className="py-8 text-center text-sm text-gray-500">No foods match these filters.</p> :
            <div className={focus?"min-w-0":"mt-4 overflow-x-auto"}>
              <table className={`w-full text-left text-sm ${focus?"":"min-w-[750px]"}`} aria-label="Packed food and meal allocation"><thead hidden={!!focus}><tr className="border-b border-gray-200 text-xs font-semibold text-gray-500">
                {selectionMode && <th scope="col" className="px-2 py-3">Select</th>}
                <th scope="col" className="px-2 py-3">Food</th><th scope="col" className="px-2 py-3">Packed</th><th scope="col" className="px-2 py-3">Scheduled</th><th scope="col" className="px-2 py-3">Unassigned</th><th scope="col" className="px-2 py-3">Starting weight</th><th scope="col" className="px-2 py-3 text-right">Details</th>
              </tr></thead>
              {visible.map(food=>{
                const b=byId.get(food.id)!;
                const open=focus===food.id||editing===food.id;
                const isBulk=food.unitType==='g';
                const linkedMeals=plan.meals.filter(m=>m.foodId===food.id).length;
                const linkedResupplies=(plan.resupplyPlan?.events??[]).filter(event=>
                  event.foodInventoryLinked&&event.lines.some(line=>line.category==='food'&&line.foodId===food.id)
                ).length;
                const linkedDisposals=plan.packagingDisposals?.filter(d=>d.foodId===food.id)??[];
                const step=isBulk?25:1;
                const firstShort=shortDay.get(food.id);
                return <tbody className="border-b border-gray-100 last:border-b-0" key={food.id}>
                  <tr hidden={!!focus} className="align-middle">
                    {selectionMode && <td className="px-2 py-3"><input type="checkbox" className="accent-green-800" aria-label={`Select ${food.name}`} checked={selectedSet.has(food.id)} onChange={()=>toggleSelect(food.id)}/></td>}
                    <td className="px-2 py-3"><p className="max-w-[200px] truncate font-semibold text-gray-950" title={food.name}>{food.name}</p><p className="mt-1 text-[11px] text-gray-500">{food.category?FOOD_CATEGORY_LABELS[food.category]+' · ':''}{isBulk?'Bulk · grams':b.weightUnknown?'Weight unknown':`${format(food.gramsPerUnit??0)} per ${food.unitType==='custom'?food.customUnit:FOOD_UNIT_LABELS[food.unitType??'item']}`}</p></td>
                    <td className="px-2 py-3"><div className="flex items-center gap-1"><button type="button" className="flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 disabled:opacity-30" aria-label={`Decrease ${food.name}`} disabled={food.startingUnits<=0} onClick={()=>adjustQuantity(food,-step)}><Minus className="h-3.5 w-3.5"/></button><span className="min-w-[55px] whitespace-nowrap text-center text-xs font-semibold tabular-nums">{foodQuantityLabel(food,food.startingUnits)}</span><button type="button" className="flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 disabled:opacity-30" disabled={food.startingUnits>=10000} aria-label={`Increase ${food.name}`} onClick={()=>adjustQuantity(food,step)}><Plus className="h-3.5 w-3.5"/></button></div></td>
                    <td className="px-2 py-3 text-xs tabular-nums">{foodQuantityLabel(food,b.scheduled)}</td>
                    <td className="px-2 py-3 text-xs tabular-nums">{b.shortfall>0?<span className="font-semibold text-amber-800">Short {foodQuantityLabel(food,b.shortfall)}</span>:foodQuantityLabel(food,b.unassigned)}{b.restock>0 && <p className="mt-1 text-[11px] text-gray-500">Incl. {foodQuantityLabel(food,b.restock)} resupply</p>}{firstShort!==undefined && <p className="mt-1 text-[11px] font-semibold text-amber-800">Short on day {firstShort}</p>}{b.supplyUncertain&&<p className="mt-1 text-[11px] font-semibold text-amber-800">Pickup quantity uncertain</p>}</td>
                    <td className="px-2 py-3 text-xs tabular-nums">{format(b.knownWeightGrams)}{b.weightUnknown?' + ?':''}{b.packagingWeightGrams>0 && <p className="mt-1 text-[11px] text-gray-500">Incl. {format(b.packagingWeightGrams)} packaging</p>}</td>
                    <td className="px-2 py-3 text-right"><button type="button" className={`${btn} !min-h-8`} aria-expanded={open} aria-controls={`food-details-${food.id}`} onClick={()=>{setEditing(open?null:food.id);setConfirmation(null);setAdvancedFood(null);setDisposalDraftFood(null);}}>{open?'Close':'Edit'}<ChevronDown className={`h-3.5 w-3.5 ${open?'rotate-180':''}`}/></button></td>
                  </tr>
                  {open && <tr id={`food-details-${food.id}`}><td colSpan={selectionMode?7:6} className={focus?"p-0":"px-2 pb-4"}>
                    <div className={focus?"space-y-4":"space-y-4 rounded-xl border border-gray-200 bg-gray-50/70 p-4 sm:p-5"}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        {!focus&&<h4 className="text-sm font-bold text-gray-950">Food details</h4>}
                        <div className="flex items-center gap-2">
                          <div className="w-36">
                            <StopSelectPicker label="Food actions" hideLabel placeholder="Actions" value="" options={[
                              ...(libraryReady&&!librarySaving?[{value:'library',label:'Save to My Foods',icon:<Library className="h-4 w-4"/>}]:[]),
                              {value:'duplicate',label:'Duplicate food',icon:<Copy className="h-4 w-4"/>},
                              {value:'archive',label:'Archive food',icon:<Trash2 className="h-4 w-4"/>},
                            ]} onChange={action=>{
                              if(action==='library' && libraryReady)saveToLibrary([food]);
                              if(action==='duplicate')duplicateFood(food);
                              if(action==='archive')setConfirmation(food.id);
                            }}/>
                          </div>

                        </div>
                      </div>
                      <div className={focus?"grid gap-3 sm:grid-cols-2":"grid gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
                        <label className={`${label} sm:col-span-2`}>Food name<input className={input} maxLength={120} value={food.name} onChange={e=>updateFood(food.id,{name:e.target.value})} onBlur={()=>{if(!food.name.trim())updateFood(food.id,{name:'Unnamed food'});}}/></label>
                        <label className={label}>{isBulk?'Packed bulk (g)':'Packed quantity'}<input className={input} type="number" min="0" max="10000" step={isBulk?'1':'0.25'} value={food.startingUnits} onChange={e=>updateFood(food.id,{startingUnits:clamp(e.target.value)})}/></label>
                        <div><StopSelectPicker label="Measurement" value={food.unitType??'item'} onChange={value=>changeUnit(food,value as FoodUnitType)} options={FOOD_UNIT_TYPES.map(unit=>({value:unit,label:FOOD_UNIT_OPTION_LABELS[unit]}))}/></div>
                        {!isBulk && <label className={label}>Content weight per unit (g)<input className={input} type="number" min="0" max="100000" step="0.1" value={food.gramsPerUnit??''} placeholder="Unknown" onChange={e=>updateFood(food.id,{gramsPerUnit:e.target.value===''?null:clamp(e.target.value,100000)})}/></label>}
                        <div><StopSelectPicker label="Category (optional)" value={food.category??''} onChange={value=>updateFood(food.id,{category:(value||undefined) as FoodCategory|undefined})} options={[{value:'',label:'Uncategorized'},...FOOD_CATEGORIES.map(cat=>({value:cat,label:FOOD_CATEGORY_LABELS[cat]}))]}/></div>
                        <label className={`${label} sm:col-span-2`}>Notes (optional)<input className={input} maxLength={300} placeholder="Preparation or storage notes" value={food.notes??''} onChange={e=>updateFood(food.id,{notes:e.target.value})}/></label>
                        {food.unitType==='custom' && <label className={label}>Custom unit (singular)<input className={input} maxLength={32} value={food.customUnit??''} placeholder="e.g. tortilla" onChange={e=>setCustomUnit(food,e.target.value)} onBlur={()=>{if(!(food.customUnit??'').trim())setCustomUnit(food,'portion');}}/></label>}
                        {food.unitType==='custom' && <label className={label}>Plural label<input className={input} maxLength={32} value={food.customUnitPlural??''} placeholder={`${food.customUnit??'portion'}s`} onChange={e=>updateFood(food.id,{customUnitPlural:e.target.value||undefined})}/></label>}
                      </div>
                      <div className="border-t border-gray-200 pt-3">
                        <button type="button" aria-expanded={advancedFood===food.id} onClick={()=>setAdvancedFood(current=>current===food.id?null:food.id)} className="flex w-full items-center justify-between rounded-lg py-1 text-left text-xs font-semibold text-gray-800 hover:text-green-900 focus-visible:outline-2 focus-visible:outline-green-700">
                          <span className="flex items-center gap-2"><Settings2 className="h-4 w-4 text-gray-500"/>Advanced details{(linkedDisposals.length>0||food.packageGrams!==undefined||Boolean(food.customFields?.length))&&<span className="font-normal text-gray-500">· Configured</span>}</span>
                          <ChevronDown className={`h-4 w-4 text-gray-500 transition-transform ${advancedFood===food.id?'rotate-180':''}`}/>
                        </button>
                        {advancedFood===food.id && <div className="mt-3 space-y-4 rounded-lg border border-gray-200 bg-white p-4">
                          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-end">
                            <label className={label}>Packaging weight (g) {isBulk?'per supply batch':'per unit'}<input className={input} type="number" min="0" max="10000" step="0.1" value={food.packageGrams??''} placeholder="Optional" onChange={e=>updateFood(food.id,{packageGrams:e.target.value===''?undefined:clamp(e.target.value)})}/></label>
                            <p className="flex items-start gap-2 text-xs leading-5 text-gray-500"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0"/>Packaging weight is counted separately until you log its disposal. Avoid adding packaging already recorded in Gear.</p>
                          </div>
                          <div className="space-y-3 border-t border-gray-100 pt-3">
                            <div className="flex flex-wrap items-center justify-between gap-2"><div><h5 className="text-xs font-semibold text-gray-900">Packaging disposal</h5><p className="mt-1 text-xs text-gray-500">Record discarded packaging on a trip day.</p></div>
                              <button type="button" className={btn} disabled={!days.length||!food.packageGrams} onClick={()=>{setDisposalDraftFood(food.id);setDisposalDraftDay(days[0]?.id??'');}}><Plus className="h-3.5 w-3.5"/>Log disposal</button>
                            </div>
                            {disposalDraftFood===food.id && <div className="flex flex-wrap items-end gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
                              <div className="w-44"><StopSelectPicker label="Discard on day" value={disposalDraftDay} onChange={setDisposalDraftDay} options={days.map((day,i)=>({value:day.id,label:`Day ${i+1}`}))}/></div>
                              <button type="button" className="inline-flex min-h-9 items-center rounded-lg bg-green-800 px-3 text-xs font-semibold text-white hover:bg-green-900 disabled:opacity-40" disabled={!disposalDraftDay} onClick={()=>addPackagingDisposal(food,disposalDraftDay)}>Add event</button>
                              <button type="button" className={btn} onClick={()=>setDisposalDraftFood(null)}>Cancel</button>
                            </div>}
                            {linkedDisposals.map(d=><div key={d.id} className="flex flex-wrap items-end gap-2">
                              <div className="w-40"><StopSelectPicker label="Disposal day" value={d.dayId} onChange={value=>commit({...plan,packagingDisposals:plan.packagingDisposals?.map(row=>row.id===d.id?{...row,dayId:value}:row)})} options={days.map((day,i)=>({value:day.id,label:`Day ${i+1}`}))}/></div>
                              <label className={`${label} w-36`}>Discarded (g)<input className={input} type="number" min="0.01" max="100000" step="0.1" value={d.grams} onChange={e=>commit({...plan,packagingDisposals:plan.packagingDisposals?.map(row=>row.id===d.id?{...row,grams:Math.max(0.01,clamp(e.target.value,100000))}:row)})}/></label>
                              <button type="button" className={btn} aria-label="Remove packaging disposal" onClick={()=>removeDisposal(d.id)}><Trash2 className="h-3.5 w-3.5"/></button>
                            </div>)}
                          </div>
                          {(food.customFields?.length??0)>0 && <div className="space-y-2 border-t border-gray-100 pt-3"><h5 className="text-xs font-semibold text-gray-900">Existing custom details</h5>
                            {(food.customFields??[]).map((field,i)=><div key={i} className="flex flex-wrap gap-2"><input className={`${input} max-w-[12rem]`} aria-label={`Custom field ${i+1} label`} maxLength={40} value={field.label} onChange={e=>updateCustomField(food,i,{label:e.target.value})}/><input className={`${input} flex-1`} aria-label={`Custom field ${i+1} value`} maxLength={120} value={field.value} onChange={e=>updateCustomField(food,i,{value:e.target.value})}/><button type="button" aria-label={`Remove custom field ${i+1}`} className={btn} onClick={()=>updateFood(food.id,{customFields:food.customFields?.filter((_,n)=>n!==i)})}><X className="h-3.5 w-3.5"/></button></div>)}
                          </div>}
                        </div>}
                      </div>
                      {(linkedMeals>0||linkedResupplies>0||linkedDisposals.length>0) && <p className="border-t border-gray-200 pt-3 text-xs text-gray-500">{linkedMeals} meal assignments · {linkedResupplies} resupplies · {linkedDisposals.length} packaging disposals</p>}
                      {confirmation===food.id && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"><span>Archive food and linked assignments to trip trash?</span><div className="flex gap-2"><button type="button" className={`${btn} !border-red-300 !text-red-700`} onClick={()=>deleteFoods([food.id])}>Archive food</button><button type="button" className={btn} onClick={()=>setConfirmation(null)}>Cancel</button></div></div>}
                    </div>
                  </td></tr>}
                </tbody>;
              })}
              </table>
            </div>)}

        </div>
      </section>
      {(mode==='food-trash')&&(plan.foodTrash?.length??0)>0 && <section className="space-y-3" aria-labelledby="food-trash-heading">
        <div><h3 id="food-trash-heading" className="text-base font-bold text-gray-950">Recently removed food</h3><p className="mt-1 text-sm text-gray-500">Archived with this trip, including linked meals and packaging disposals. Restore later even after saving or reloading.</p></div>
        <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white px-4 sm:px-5">
          {(plan.foodTrash??[]).slice().reverse().map(entry=><div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><p className="text-sm font-semibold text-gray-900">{entry.food.name}</p><p className="text-xs text-gray-500">{entry.meals.length} meal assignments · {entry.packagingDisposals.length} disposal records</p></div>
            <div className="flex flex-wrap gap-2"><button type="button" className={btn} onClick={()=>restoreFood(entry.id)} disabled={plan.foods.length>=150}><ArchiveRestore className="h-4 w-4"/> Restore food</button>
              {confirmation===`purge-${entry.id}`?<><span className="self-center text-xs font-medium text-red-700">Permanent?</span><button type="button" className={`${btn} !text-red-700`} onClick={()=>permanentlyDeleteArchive(entry.id)}>Confirm</button><button type="button" className={btn} onClick={()=>setConfirmation(null)}>Cancel</button></>:<button type="button" className={btn} onClick={()=>setConfirmation(`purge-${entry.id}`)}><Trash2 className="h-3.5 w-3.5"/> Delete permanently</button>}</div>
          </div>)}
          <p className="py-3 text-xs text-gray-500">Up to 30 archived foods are retained; older entries are never silently discarded. The trash is saved with the trip. Removed days or stops cannot be recreated automatically.</p>
        </div>
      </section>}
    </>
  );
}


