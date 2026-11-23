"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Copy, Download, FileUp, Library, Minus, Package, Plus, RotateCcw, Search, SlidersHorizontal, Trash2, X, CloudUpload, ArchiveRestore, ShieldAlert, Settings2, Info } from "lucide-react";
import {
  FOOD_CATEGORIES, FOOD_UNIT_TYPES, type FoodCategory, type FoodForecast,
  type FoodItem, type FoodPlan, type FoodUnitType, type FoodPackagingDisposal,
} from "@/lib/food-plan";
import {
  applyFoodBatch, archiveFoods, restoreArchivedFood, convertFoodMeasurement, foodInventoryBalances, foodQuantityLabel, FOOD_CATEGORY_LABELS,
  FOOD_UNIT_LABELS, FOOD_UNIT_OPTION_LABELS, normalizeFoodName,
} from "@/lib/food-inventory";
import { emptyFoodLibrary, parseFoodInventoryCSV, applyFoodImport, templateKeyForImport, FOOD_LIBRARY_KEY, mergeFoodTemplates, parseBulkFoodLines, readFoodInventoryJSON, readFoodLibraryJSON, type FoodBundle, type FoodLibrary, type FoodTemplate, type ImportConflictStrategy } from "@/lib/food-library";
import { getRemoteFoodLibrary, putRemoteFoodLibrary } from "@/lib/food-library-actions";
import type { PackLine } from "@/lib/pack-analysis";
import StopSelectPicker from "@/components/builder/TripPlanner/StopSelectPicker";
import {
  FOOD_INVENTORY_IMPORT, FOOD_INVENTORY_EXPORT_REQUEST, FOOD_INVENTORY_PENDING_PREFIX,
  type FoodInventoryImportRequest, type FoodInventoryExportRequest,
} from "@/lib/food-inventory-toolbar-events";

const input = "w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition-colors placeholder:text-gray-400 hover:border-gray-300 focus:border-green-700 focus:ring-2 focus:ring-green-700/10 disabled:bg-gray-50";
const btn = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 transition-colors hover:border-green-300 hover:bg-green-50 hover:text-green-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:cursor-not-allowed disabled:opacity-40";
const label = "block min-w-0 space-y-1.5 text-xs font-semibold text-gray-700";
const newId = () => crypto.randomUUID();
const clamp = (text: string, max = 10000) => text.trim() === "" || !Number.isFinite(Number(text)) ? 0 : Math.max(0, Math.min(max, Number(Number(text).toFixed(3))));
const snapshot = (food: FoodItem):FoodTemplate => { const {id,...rest}=food;void id;return {...rest,customFields:rest.customFields?.map(f=>({...f}))}; };
const templateKey=(f:FoodTemplate) => `${normalizeFoodName(f.name)}\u0000${f.unitType??'item'}\u0000${f.customUnit??''}`;

function downloadText(text: string, fileName: string, mime: string) {
  const url=URL.createObjectURL(new Blob([text],{type:mime}));
  try {
    const anchor=document.createElement('a'); anchor.href=url;anchor.download=fileName;
    document.body.appendChild(anchor);anchor.click();anchor.remove();
  } finally {
    // Defer revocation to let browsers begin the download.
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
}

export default function FoodInventorySection({buildId,plan,onChange,forecast,days,format,builderConsumables=[]}:{
  buildId:string;plan:FoodPlan;onChange:(p:FoodPlan)=>void;forecast:FoodForecast;
  days:{id:string,date:Date}[];format:(grams:number)=>string;
  builderConsumables?:PackLine[];
}) {
  const [name,setName]=useState('');
  const [notice,setNotice]=useState('');
  const [editing,setEditing]=useState<string|null>(null);
  const [confirmation,setConfirmation]=useState<string|null>(null);
  const [undo,setUndo]=useState<FoodPlan|null>(null);
  const [search,setSearch]=useState('');
  const [category,setCategory]=useState<FoodCategory|'all'>('all');
  const [attentionOnly,setAttentionOnly]=useState(false);
  const [sort,setSort]=useState<'manual'|'name'|'weight'|'packed'|'unassigned'>('manual');
  const [selectionMode,setSelectionMode]=useState(false);
  const [selected,setSelected]=useState<string[]>([]);
  const [batchOpen,setBatchOpen]=useState(false);
  const [batchCategory,setBatchCategory]=useState<FoodCategory|'unchanged'>('unchanged');
  const [batchQuantityMode,setBatchQuantityMode]=useState<'none'|'set'|'add'>('none');
  const [batchQuantity,setBatchQuantity]=useState('');
  const [batchWeightEnabled,setBatchWeightEnabled]=useState(false);
  const [batchWeight,setBatchWeight]=useState('');
  const [batchPaste,setBatchPaste]=useState('');
  const [batchPasteOpen,setBatchPasteOpen]=useState(false);
  const [libraryOpen,setLibraryOpen]=useState(false);
  const [library,setLibrary]=useState<FoodLibrary>(emptyFoodLibrary);
  const [libraryMode,setLibraryMode]=useState<'loading'|'guest'|'account'|'offline'>('loading');
  const [cloudRevision,setCloudRevision]=useState(0);
  const [cloudDirty,setCloudDirty]=useState(false);
  const [cloudSaving,setCloudSaving]=useState(false);
  const [localBackup,setLocalBackup]=useState<FoodLibrary>(emptyFoodLibrary);
  const libraryReady=libraryMode!=='loading';
  const [importPreview,setImportPreview]=useState<{name:string;source:string;items:FoodTemplate[]}|null>(null);
  const [importSelection,setImportSelection]=useState<number[]>([]);
  const [importStrategy,setImportStrategy]=useState<ImportConflictStrategy>('skip');
  const [editingBundle,setEditingBundle]=useState<string|null>(null);
  const [editingLibraryFood,setEditingLibraryFood]=useState<string|null>(null);
  const libraryMutationRef=useRef(0);
  const [libraryQuery,setLibraryQuery]=useState('');
  const [bundleName,setBundleName]=useState('');
  const [advancedFood,setAdvancedFood]=useState<string|null>(null);
  const [disposalDraftFood,setDisposalDraftFood]=useState<string|null>(null);
  const [disposalDraftDay,setDisposalDraftDay]=useState('');
  const [bundleFoodSelections,setBundleFoodSelections]=useState<Record<string,string>>({});
  const libraryFile=useRef<HTMLInputElement|null>(null);

  useEffect(()=>{
    let active=true;
    let local=emptyFoodLibrary();
    try {
      const saved=localStorage.getItem(FOOD_LIBRARY_KEY);
      if(saved) local=readFoodLibraryJSON(saved);
    } catch { queueMicrotask(() => { if(active) setNotice('The previous local library could not be read. A backup may need importing.'); }); }
    queueMicrotask(() => { if(active) setLocalBackup(local); });
    void getRemoteFoodLibrary().then(remote=>{
      if(!active)return;
      if(remote) {
        setLibrary(remote.library);setCloudRevision(remote.revision);setLibraryMode('account');
      } else {setLibrary(local);setLibraryMode('guest');}
    }).catch(()=>{
      if(!active)return;
      setLibrary(local);setLibraryMode('offline');
      setNotice('Could not reach your account library. Browser-local library is available, but it is NOT synced.');
    });
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(libraryMode==='loading'||libraryMode==='account')return;
    try { localStorage.setItem(FOOD_LIBRARY_KEY,JSON.stringify(library)); }
    catch { queueMicrotask(() => setNotice('Could not store the food library in this browser. Export it as a backup.')); }
  },[library,libraryMode]);
  function changeLibrary(next:FoodLibrary) {
    try {
      // Never persist an intermediate invalid guest library that would make the
      // entire localStorage snapshot unreadable on the next visit.
      const validated=readFoodLibraryJSON(JSON.stringify(next));
      const identities=validated.foods.map(templateKeyForImport);
      if(new Set(identities).size!==identities.length) throw Error('A saved food already has that name and unit. Use a distinct name.');
      setLibrary(validated);
      libraryMutationRef.current++;
      if(libraryMode==='account')setCloudDirty(true);
    }catch(error) {setNotice(error instanceof Error?error.message:'Could not update the food library.');}
  }
  async function saveCloudLibrary(){
    if(libraryMode!=='account'||cloudSaving||!cloudDirty)return;
    setCloudSaving(true);
    const mutationAtSave=libraryMutationRef.current;
    const librarySnapshot=JSON.stringify(library);
    try{
      const result=await putRemoteFoodLibrary(librarySnapshot,cloudRevision);
      setCloudRevision(result.revision);
      // Edits made while the request was in flight are still unsaved.
      if(libraryMutationRef.current===mutationAtSave)setCloudDirty(false);
      setNotice('Food library saved to your account.');
    }catch(error){setNotice(error instanceof Error?error.message:'Could not sync the library. Export a backup before reloading.');}
    finally{setCloudSaving(false);}
  }
  async function mergeWithLatestCloud(){
    if(libraryMode!=='account')return;
    try {
      const remote=await getRemoteFoodLibrary();if(!remote)return;
      const foods=[...remote.library.foods],known=new Set(foods.map(templateKey));
      let unresolved=0;
      for(const f of library.foods){
        const key=templateKey(f);
        if(known.has(key)) {if(JSON.stringify(foods.find(x=>templateKey(x)===key))!==JSON.stringify(f)) unresolved++;continue;}
        if(foods.length<150){foods.push(f);known.add(key);}
      }
      const bundles=[...remote.library.bundles],bundled=new Set(bundles.map(b=>normalizeFoodName(b.name)));
      for(const b of library.bundles)if(!bundled.has(normalizeFoodName(b.name))&&bundles.length<60){bundles.push({...b,id:newId()});bundled.add(normalizeFoodName(b.name));}
      setLibrary({...remote.library,foods,bundles});libraryMutationRef.current++;
      setCloudRevision(remote.revision);setCloudDirty(true);
      setNotice(`Merged new entries with the latest cloud library. ${unresolved} same-named foods had different details: cloud versions were kept. Export a backup to inspect differences before saving.`);
    }catch(error){setNotice(error instanceof Error?error.message:'Could not merge cloud library.');}
  }
  function mergeBrowserLibrary() {
    const foods=[...library.foods],known=new Set(foods.map(templateKey));
    for(const f of localBackup.foods) if(foods.length<150&&!known.has(templateKey(f))){foods.push(f);known.add(templateKey(f));}
    const bundles=[...library.bundles],existing=new Set(bundles.map(b=>normalizeFoodName(b.name)));
    for(const b of localBackup.bundles) if(bundles.length<60&&!existing.has(normalizeFoodName(b.name))){bundles.push({...b,id:newId()});existing.add(normalizeFoodName(b.name));}
    changeLibrary({version:1,foods,bundles});
    setNotice('Browser library merged without overwriting saved account foods. Save your account library to sync.');
  }
  async function reloadCloudLibrary(){
    if(libraryMode!=='account')return;
    if(cloudDirty) {setNotice('Your local library edits are unsaved. Export a backup or save/resolve them before reloading.');return;}
    try {const result=await getRemoteFoodLibrary();if(!result)return;
      setLibrary(result.library);setCloudRevision(result.revision);setNotice('Loaded the latest account library.');
    }catch(error){setNotice(error instanceof Error?error.message:'Could not refresh account library.');}
  }

  const balances=useMemo(()=>foodInventoryBalances(plan),[plan]);
  const byId=useMemo(()=>new Map(balances.map(b=>[b.foodId,b])),[balances]);
  const shortDay=useMemo(()=>new Map(plan.foods.map(f=>[f.id,forecast.days.find(d=>d.shortfalls.some(s=>s.foodId===f.id))?.day])),[plan.foods,forecast.days]);
  const issues=useMemo(()=>new Set(balances.filter(b=>b.weightUnknown || b.supplyUncertain || b.shortfall>0 || shortDay.get(b.foodId)!==undefined).map(b=>b.foodId)),[balances,shortDay]);
  const visible=useMemo(()=>{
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
  const selectedSet=useMemo(()=>new Set(selected.filter(id=>plan.foods.some(f=>f.id===id))),[selected,plan.foods]);
  const savedMatches=useMemo(()=>library.foods.filter(f=>normalizeFoodName(f.name).includes(normalizeFoodName(name))).slice(0,5),[library.foods,name]);
  const libraryList=useMemo(()=>library.foods.filter(f=>normalizeFoodName(f.name).includes(normalizeFoodName(libraryQuery))),[library.foods,libraryQuery]);
  const duplicate=plan.foods.find(f=>normalizeFoodName(f.name)===normalizeFoodName(name));
  const potentialDoubleCounts=builderConsumables.filter(line=>
    plan.foods.some(food=>food.countInPack && normalizeFoodName(food.name)===normalizeFoodName(line.name)) ||
    (plan.foods.some(food=>food.countInPack) && /^(food|snack|meal|nutrition|consumable food)$/i.test(line.category.trim())));
  const unknownCount=balances.filter(b=>b.weightUnknown).length;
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
    setEditing(copy.id);
  }
  function deleteFoods(ids:string[]) {
    try {
      const next=archiveFoods(plan,new Set(ids),new Date().toISOString());
      setUndo(plan);onChange(next);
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
    if(!libraryReady) return;
    const result=[...library.foods];
    for(const food of foods){
      const entry=snapshot(food);
      const idx=result.findIndex(f=>templateKey(f)===templateKey(entry));
      if(idx>=0) result[idx]=entry;
      else if(result.length<150) result.push(entry);
    }
    changeLibrary({...library,foods:result});
    setLibraryOpen(true);
    setNotice(libraryMode==='account'?`Added ${foods.length} foods to your reusable library. Click Save library to sync them across devices.`:`Saved ${foods.length} foods to this browser's reusable library.`);
  }
  function saveBundle() {
    const bundleNameTrimmed=bundleName.trim();
    if(!bundleNameTrimmed || selectedFoods.length===0 || selectedFoods.length>40 || library.bundles.length>=60) return;
    const bundle:FoodBundle={id:newId(),name:bundleNameTrimmed.slice(0,80),items:selectedFoods.map(snapshot)};
    changeLibrary({...library,bundles:[...library.bundles,bundle]});
    setBundleName('');setLibraryOpen(true);setNotice(libraryMode==='account'?'Bundle added to your library. Click Save library to sync it.':'Food bundle saved in this browser.');
  }
  function addBundle(bundle:FoodBundle) {
    setImportPreview({name:bundle.name,source:'Food bundle',items:bundle.items});
    setImportSelection(bundle.items.map((_,i)=>i));setImportStrategy('add-quantity');
    setLibraryOpen(false);
    setNotice('Review the bundle before adding its foods. Existing foods can be combined instead of silently skipped.');
  }
  function addBulkPaste() {
    try {
      const entries=parseBulkFoodLines(batchPaste);
      const result=mergeFoodTemplates(plan.foods,entries,newId);
      if(result.added) commit({...plan,foods:result.foods},`Added ${result.added} foods; ${result.skipped} duplicates or over the inventory limit skipped.`);
      else setNotice('No new entries added. Check for duplicates or a full inventory.');
      setBatchPaste('');setBatchPasteOpen(false);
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
      reviewImportedInventory(request.fileName,request.text);
      window.requestAnimationFrame(()=>document.getElementById('food-inventory')?.scrollIntoView({behavior:'smooth',block:'start'}));
    }
    function receiveExport(event:Event) {
      const request=(event as CustomEvent<FoodInventoryExportRequest>).detail;
      if(request?.buildId===buildId) request.respond(plan.foods);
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
  },[buildId,plan.foods]);
  function commitImport(){
    if(!importPreview)return;
    try {
      const result=applyFoodImport(plan.foods,importPreview.items,new Set(importSelection),importStrategy,newId);
      commit({...plan,foods:result.foods},`Imported ${result.added} new foods, updated ${result.updated}, skipped ${result.skipped}. ${result.warnings.slice(0,2).join(' ')}`);
      setImportPreview(null);
    }catch(error){setNotice(error instanceof Error?error.message:'Import failed; inventory was not changed.');}
  }
  function editSavedFood(index:number,patch:Partial<FoodTemplate>){
    changeLibrary({...library,foods:library.foods.map((item,i)=>i===index?{...item,...patch}:item)});
  }
  function editBundle(id:string, patch:Partial<FoodBundle>){
    changeLibrary({...library,bundles:library.bundles.map(bundle=>bundle.id===id?{...bundle,...patch}:bundle)});
  }
  async function importLibrary(file:File|undefined) {
    if(!file) return;
    try {
      if(file.size>5000000) throw Error('Library file is too large (5 MB maximum).');
      const incoming=readFoodLibraryJSON(await file.text());
      const foods=[...library.foods];
      const existing=new Set(foods.map(templateKey));
      for(const f of incoming.foods) if(foods.length<150&&!existing.has(templateKey(f))){foods.push(f);existing.add(templateKey(f));}
      const bundles=[...library.bundles];
      const known=new Set(bundles.map(b=>normalizeFoodName(b.name)));
      for(const b of incoming.bundles) if(bundles.length<60&&!known.has(normalizeFoodName(b.name))){bundles.push({...b,id:newId()});known.add(normalizeFoodName(b.name));}
      changeLibrary({version:1,foods,bundles});
      setNotice(`Library merged: ${foods.length} foods and ${bundles.length} bundles. Existing entries preserved.${libraryMode==='account'?' Click Save library to sync.':''}`);
    }catch(e){setNotice(e instanceof Error?e.message:'Could not import library.');}
    if(libraryFile.current) libraryFile.current.value='';
  }
  function toggleSelect(id:string){setSelected(old=>old.includes(id)?old.filter(v=>v!==id):[...old,id]);}

  return (
    <>
      <section id="food-inventory" className="scroll-mt-20 space-y-3" aria-labelledby="food-inventory-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="food-inventory-heading" className="text-base font-bold text-gray-950">Food inventory</h3>
            <p className="mt-1 text-sm text-gray-500">Quickly add supplies, then manage quantities, packaging and meal allocations without duplicate gear entries.</p>
          </div>
          <span className="text-xs font-medium text-gray-500">{plan.foods.length} {plan.foods.length===1?'food':'foods'}</span>
        </div>
        <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={event=>{event.preventDefault();addFood();}}>
            <div className="relative min-w-0 flex-1">
              <input className={input} aria-label="Food name to add" maxLength={120} placeholder="Add a food, e.g. Oatmeal" value={name} onChange={event=>setName(event.target.value)} />
              {name.trim().length>=2 && !duplicate && savedMatches.length>0 && <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-xl" aria-label="Saved food suggestions">
                {savedMatches.map((item,i)=><button key={`${templateKey(item)}-${i}`} type="button" className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs hover:bg-green-50" onClick={()=>addTemplate(item)}>
                  <span className="font-medium text-gray-800">{item.name}</span><span className="text-gray-500">From library · {foodQuantityLabel(item,item.startingUnits)}</span>
                </button>)}
              </div>}
            </div>
            <button type="submit" disabled={!name.trim()||plan.foods.length>=150} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-green-800 bg-green-800 px-4 py-2 text-sm font-semibold text-white hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-40"><Plus className="h-4 w-4" aria-hidden="true"/>Add food</button>
          </form>
          {duplicate && name.trim() && <div className="mt-2 flex items-center gap-2 text-xs text-amber-800"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true"/> Already in inventory: {duplicate.name}. <button type="button" className="font-semibold underline" onClick={()=>{adjustQuantity(duplicate,duplicate.unitType==='g'?25:1);setName('');}}>Increase packed quantity instead</button></div>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className={btn} onClick={()=>setBatchPasteOpen(v=>!v)}><Plus className="h-3.5 w-3.5"/> Batch add</button>
            <button type="button" className={btn} disabled={!libraryReady} onClick={()=>setLibraryOpen(v=>!v)}><Library className="h-3.5 w-3.5"/> Food library ({library.foods.length}){cloudDirty?' · Unsaved':''} <ChevronDown className="h-3 w-3"/></button>
          </div>
          {batchPasteOpen && <div className="mt-3 space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <p className="text-xs font-semibold text-gray-800">Add multiple foods</p>
            <textarea className={`${input} min-h-28`} aria-label="Batch food entry" value={batchPaste} onChange={event=>setBatchPaste(event.target.value)} placeholder={'Oatmeal\nEnergy bar | 6 | bar | 55\nTrail mix | 500 | g'} />
            <p className="text-xs text-gray-500">One per line. Optional: Name | Starting quantity | Unit | Content weight in grams. Duplicates are skipped.</p>
            <div className="flex gap-2"><button type="button" className={btn} disabled={!batchPaste.trim()} onClick={addBulkPaste}>Add entries</button><button type="button" className={btn} onClick={()=>setBatchPasteOpen(false)}>Cancel</button></div>
          </div>}
          {importPreview && <div className="mt-4 space-y-3 rounded-xl border border-green-200 bg-green-50/30 p-4" role="region" aria-label="Food import preview">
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
          <div className="mt-5 grid grid-cols-2 gap-y-3 border-y border-gray-100 py-4 sm:grid-cols-4">
            <div className="pr-3"><p className="text-xs text-gray-500">Starting food weight</p><p className="mt-1 text-lg font-bold tabular-nums text-gray-950">{format(forecast.startingFoodKnownGrams)}{forecast.missingFoodWeights?' + ?':''}</p></div>
            <div className="border-l border-gray-100 pl-3"><p className="text-xs text-gray-500">Foods scheduled</p><p className="mt-1 text-lg font-bold tabular-nums text-gray-950">{balances.filter(b=>b.scheduled>0).length}</p></div>
            <div className="pr-3 sm:border-l sm:border-gray-100 sm:pl-3"><p className="text-xs text-gray-500">Foods with spare stock</p><p className="mt-1 text-lg font-bold tabular-nums text-gray-950">{balances.filter(b=>b.unassigned>0).length}</p></div>
            <div className="border-l border-gray-100 pl-3"><p className="text-xs text-gray-500">Needs attention</p><p className={`mt-1 text-lg font-bold tabular-nums ${issues.size?'text-amber-800':'text-gray-950'}`}>{issues.size}</p></div>
          </div>
          {notice && <div role="status" className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700"><span>{notice}</span><button type="button" aria-label="Dismiss inventory notice" onClick={()=>setNotice('')} className="font-semibold text-green-800">Dismiss</button></div>}
          {undo && <div className="mt-3 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"><span>Food removed. Changes are not saved yet.</span><button type="button" className={`${btn} !border-amber-300`} onClick={()=>{onChange(undo);setUndo(null);setNotice('Deletion undone.');}}><RotateCcw className="h-3.5 w-3.5"/> Undo deletion</button></div>}
          {potentialDoubleCounts.length>0 && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-900" role="alert">
            <div className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-4 w-4"/> Potential double-counting with Builder</div>
            <p className="mt-1">These Builder consumables may represent food already counted here: {potentialDoubleCounts.map(line=>line.name).join(', ')}. Check their quantities in Builder. TrailPicker does not automatically delete gear or change its weight classification.</p>
          </div>}
          {unknownCount>0 && <p className="mt-2 text-xs text-amber-800">{unknownCount} packed {unknownCount===1?'food has':'foods have'} unknown weight. Weight totals are incomplete.</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[11rem] flex-[2_1_12rem]"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true"/><input value={search} onChange={e=>setSearch(e.target.value)} className={`${input} pl-8`} placeholder="Search food or notes" aria-label="Search inventory" /></div>
            <div className="min-w-[10rem] flex-1 sm:max-w-[12rem]"><StopSelectPicker label="Filter food category" hideLabel value={category} onChange={value=>setCategory(value as FoodCategory|'all')} options={[{value:'all',label:'All categories'},...FOOD_CATEGORIES.map(cat=>({value:cat,label:FOOD_CATEGORY_LABELS[cat]}))]}/></div>
            <div className="min-w-[10rem] flex-1 sm:max-w-[12rem]"><StopSelectPicker label="Sort food inventory" hideLabel value={sort} onChange={value=>setSort(value as typeof sort)} options={[{value:'manual',label:'Original order'},{value:'name',label:'Name A–Z'},{value:'weight',label:'Heaviest first'},{value:'packed',label:'Highest packed qty'},{value:'unassigned',label:'Most unassigned'}]}/></div>
            <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={attentionOnly} onChange={e=>setAttentionOnly(e.target.checked)} className="accent-green-800"/>Needs attention</label>
            <button type="button" className={`${btn} ${selectionMode?'!border-green-700 !bg-green-50':''}`} onClick={()=>{setSelectionMode(v=>!v);setSelected([]);setBatchOpen(false);}}><SlidersHorizontal className="h-3.5 w-3.5"/> Batch edit</button>
          </div>
          {selectionMode && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs">
            <span className="font-semibold text-gray-800">{selectedSet.size} selected</span>
            <button type="button" className={btn} onClick={()=>setSelected(visible.map(f=>f.id))}>Select visible</button>
            <button type="button" className={btn} onClick={()=>setSelected([])}>Clear</button>
            <button type="button" className={btn} disabled={!selectedSet.size} onClick={()=>setBatchOpen(v=>!v)}>Edit selected</button>
            <button type="button" className={btn} disabled={!selectedSet.size||!libraryReady} onClick={()=>saveToLibrary(selectedFoods)}>Save selected to library</button>
            <button type="button" className={`${btn} !text-red-700`} disabled={!selectedSet.size} onClick={()=>setConfirmation('selected')}>Archive selected</button>
            {confirmation==='selected' && <div className="w-full space-y-2 rounded-lg border border-red-200 bg-red-50 p-3"><p className="font-semibold text-red-800">Delete {selectedSet.size} foods? Linked meals and food resupply records will be preserved in the trip trash.</p><div className="flex gap-2"><button type="button" className={btn} onClick={()=>deleteFoods([...selectedSet])}>Archive food</button><button type="button" className={btn} onClick={()=>setConfirmation(null)}>Cancel</button></div></div>}
            {batchOpen && <div className="grid w-full gap-3 border-t border-gray-200 pt-3 sm:grid-cols-3">
              <div><StopSelectPicker label="Category" value={batchCategory} onChange={value=>setBatchCategory(value as FoodCategory|'unchanged')} options={[{value:'unchanged',label:'Keep categories'},...FOOD_CATEGORIES.map(c=>({value:c,label:FOOD_CATEGORY_LABELS[c]}))]}/></div>
              <div><StopSelectPicker label="Packed quantity" value={batchQuantityMode} onChange={value=>setBatchQuantityMode(value as typeof batchQuantityMode)} options={[{value:'none',label:'Keep quantities'},{value:'add',label:'Increase by'},{value:'set',label:'Set to'}]}/>{batchQuantityMode!=='none' && <input className={`${input} mt-2`} aria-label="Batch quantity" type="number" step="0.25" value={batchQuantity} onChange={e=>setBatchQuantity(e.target.value)} />}</div>
              <label className={label}><span><input type="checkbox" className="mr-1 accent-green-800" checked={batchWeightEnabled} onChange={e=>setBatchWeightEnabled(e.target.checked)}/>Set content weight per unit</span><input className={input} aria-label="Batch unit weight grams" type="number" min="0" max="100000" step="0.1" placeholder="Blank = unknown" disabled={!batchWeightEnabled} value={batchWeight} onChange={e=>setBatchWeight(e.target.value)}/></label>
              <div className="sm:col-span-3"><button type="button" className={btn} onClick={applyBatch}>Apply to {selectedSet.size} selected foods</button><span className="ml-2 text-xs text-gray-500">Bulk gram unit weights stay at 1 g.</span></div>
            </div>}
            {selectedSet.size>0 && <div className="w-full border-t border-gray-200 pt-3"><label className={label}>Save selection as a reusable bundle<div className="mt-1 flex flex-wrap gap-2"><input className={`${input} max-w-sm`} maxLength={80} value={bundleName} placeholder="e.g. Three-day breakfast kit" onChange={e=>setBundleName(e.target.value)}/><button type="button" className={btn} onClick={saveBundle} disabled={!bundleName.trim()||selectedSet.size>40||library.bundles.length>=60}>Save bundle</button></div></label></div>}
          </div>}
          {plan.foods.length===0 ? <div className="py-10 text-center"><Package className="mx-auto h-7 w-7 text-gray-400" aria-hidden="true"/><p className="mt-3 text-sm font-semibold text-gray-900">No food packed yet</p><p className="mt-1 text-sm text-gray-500">Enter a name and press Enter. Everything else is optional.</p></div>:
            visible.length===0 ? <p className="py-8 text-center text-sm text-gray-500">No foods match these filters.</p> :
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[750px] text-left text-sm" aria-label="Packed food and meal allocation"><thead><tr className="border-b border-gray-200 text-xs font-semibold text-gray-500">
                {selectionMode && <th scope="col" className="px-2 py-3">Select</th>}
                <th scope="col" className="px-2 py-3">Food</th><th scope="col" className="px-2 py-3">Packed</th><th scope="col" className="px-2 py-3">Scheduled</th><th scope="col" className="px-2 py-3">Unassigned</th><th scope="col" className="px-2 py-3">Starting weight</th><th scope="col" className="px-2 py-3 text-right">Details</th>
              </tr></thead>
              {visible.map(food=>{
                const b=byId.get(food.id)!;
                const open=editing===food.id;
                const isBulk=food.unitType==='g';
                const linkedMeals=plan.meals.filter(m=>m.foodId===food.id).length;
                const linkedResupplies=(plan.resupplyPlan?.events??[]).filter(event=>
                  event.foodInventoryLinked&&event.lines.some(line=>line.category==='food'&&line.foodId===food.id)
                ).length;
                const linkedDisposals=plan.packagingDisposals?.filter(d=>d.foodId===food.id)??[];
                const step=isBulk?25:1;
                const firstShort=shortDay.get(food.id);
                return <tbody className="border-b border-gray-100 last:border-b-0" key={food.id}>
                  <tr className="align-middle">
                    {selectionMode && <td className="px-2 py-3"><input type="checkbox" className="accent-green-800" aria-label={`Select ${food.name}`} checked={selectedSet.has(food.id)} onChange={()=>toggleSelect(food.id)}/></td>}
                    <td className="px-2 py-3"><p className="max-w-[200px] truncate font-semibold text-gray-950" title={food.name}>{food.name}</p><p className="mt-1 text-[11px] text-gray-500">{food.category?FOOD_CATEGORY_LABELS[food.category]+' · ':''}{isBulk?'Bulk · grams':b.weightUnknown?'Weight unknown':`${format(food.gramsPerUnit??0)} per ${food.unitType==='custom'?food.customUnit:FOOD_UNIT_LABELS[food.unitType??'item']}`}</p></td>
                    <td className="px-2 py-3"><div className="flex items-center gap-1"><button type="button" className="flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 disabled:opacity-30" aria-label={`Decrease ${food.name}`} disabled={food.startingUnits<=0} onClick={()=>adjustQuantity(food,-step)}><Minus className="h-3.5 w-3.5"/></button><span className="min-w-[55px] whitespace-nowrap text-center text-xs font-semibold tabular-nums">{foodQuantityLabel(food,food.startingUnits)}</span><button type="button" className="flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 disabled:opacity-30" disabled={food.startingUnits>=10000} aria-label={`Increase ${food.name}`} onClick={()=>adjustQuantity(food,step)}><Plus className="h-3.5 w-3.5"/></button></div></td>
                    <td className="px-2 py-3 text-xs tabular-nums">{foodQuantityLabel(food,b.scheduled)}</td>
                    <td className="px-2 py-3 text-xs tabular-nums">{b.shortfall>0?<span className="font-semibold text-amber-800">Short {foodQuantityLabel(food,b.shortfall)}</span>:foodQuantityLabel(food,b.unassigned)}{b.restock>0 && <p className="mt-1 text-[11px] text-gray-500">Incl. {foodQuantityLabel(food,b.restock)} resupply</p>}{firstShort!==undefined && <p className="mt-1 text-[11px] font-semibold text-amber-800">Short on day {firstShort}</p>}{b.supplyUncertain&&<p className="mt-1 text-[11px] font-semibold text-amber-800">Pickup quantity uncertain</p>}</td>
                    <td className="px-2 py-3 text-xs tabular-nums">{format(b.knownWeightGrams)}{b.weightUnknown?' + ?':''}{b.packagingWeightGrams>0 && <p className="mt-1 text-[11px] text-gray-500">Incl. {format(b.packagingWeightGrams)} packaging</p>}</td>
                    <td className="px-2 py-3 text-right"><button type="button" className={`${btn} !min-h-8`} aria-expanded={open} aria-controls={`food-details-${food.id}`} onClick={()=>{setEditing(open?null:food.id);setConfirmation(null);setAdvancedFood(null);setDisposalDraftFood(null);}}>{open?'Close':'Edit'}<ChevronDown className={`h-3.5 w-3.5 ${open?'rotate-180':''}`}/></button></td>
                  </tr>
                  {open && <tr id={`food-details-${food.id}`}><td colSpan={selectionMode?7:6} className="px-2 pb-4">
                    <div className="space-y-4 rounded-xl border border-gray-200 bg-gray-50/70 p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div><h4 className="text-sm font-bold text-gray-950">Food details</h4><p className="mt-1 text-xs text-gray-500">Edit the essentials. Extra accounting stays out of the way.</p></div>
                        <div className="flex items-center gap-2">
                          <div className="w-36">
                            <StopSelectPicker label="Food actions" hideLabel placeholder="Actions" value="" options={[
                              ...(libraryReady?[{value:'library',label:'Save to library',icon:<Library className="h-4 w-4"/>}]:[]),
                              {value:'duplicate',label:'Duplicate food',icon:<Copy className="h-4 w-4"/>},
                              {value:'archive',label:'Archive food',icon:<Trash2 className="h-4 w-4"/>},
                            ]} onChange={action=>{
                              if(action==='library' && libraryReady)saveToLibrary([food]);
                              if(action==='duplicate')duplicateFood(food);
                              if(action==='archive')setConfirmation(food.id);
                            }}/>
                          </div>
                          <button type="button" className={btn} onClick={()=>{setEditing(null);setAdvancedFood(null);}}>Done</button>
                        </div>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                            {forecast.days.some(d=>d.packagingDisposalShortfallGrams>0) && <p className="text-xs font-semibold text-amber-800">A disposal exceeds available packaging on its day. Review the forecast.</p>}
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
            </div>}
          <p className="mt-3 text-xs leading-5 text-gray-500">Unassigned includes future resupplies, which may not be available on an earlier day. Day-specific shortages appear in amber. Packed food lives here; empty containers and cooking equipment belong in Builder.</p>
        </div>
      </section>
      {(plan.foodTrash?.length??0)>0 && <section className="space-y-3" aria-labelledby="food-trash-heading">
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
      {libraryOpen && <section className="space-y-3" aria-labelledby="food-library-heading">
        <div><h3 id="food-library-heading" className="text-base font-bold text-gray-950">Reusable food library</h3><p className="mt-1 text-sm text-gray-500">Save reusable foods and food kits. Signed-in libraries sync to your account; guest libraries are stored in this browser.</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
            <div><p className="text-sm font-semibold text-gray-900">{libraryMode==='account'?'Account-synced library':libraryMode==='guest'?'Guest library (this browser)':libraryMode==='loading'?'Loading library':'Offline browser library'}</p>
              <p className="mt-1 text-xs text-gray-500">{libraryMode==='account'?(cloudDirty?'Unsaved library changes. Save before leaving or switching devices.':`Cloud revision ${cloudRevision} · synced`):'Account sync is unavailable until you are signed in and the library can be reached.'}</p></div>
            <div className="flex flex-wrap gap-2">
              {libraryMode==='account' && <><button type="button" className={btn} disabled={!cloudDirty||cloudSaving} onClick={()=>{void saveCloudLibrary();}}><CloudUpload className="h-4 w-4"/>{cloudSaving?'Saving…':'Save library'}</button>
                <button type="button" className={btn} onClick={()=>{void mergeWithLatestCloud();}}>Merge latest cloud</button>
                <button type="button" className={btn} disabled={cloudDirty} onClick={()=>{void reloadCloudLibrary();}}>Reload cloud</button>
                {(localBackup.foods.length>0||localBackup.bundles.length>0)&&<button type="button" className={btn} onClick={mergeBrowserLibrary}>Merge old browser library</button>}</>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2"><input className={`${input} min-w-[12rem] flex-1`} placeholder="Search saved foods" aria-label="Search food library" value={libraryQuery} onChange={e=>setLibraryQuery(e.target.value)}/><button type="button" className={btn} disabled={!libraryReady} onClick={()=>libraryFile.current?.click()}><FileUp className="h-3.5 w-3.5"/> Import library</button><button type="button" className={btn} onClick={()=>downloadText(JSON.stringify(library,null,2),'trailpicker-food-library.json','application/json')}><Download className="h-3.5 w-3.5"/> Backup library</button><input ref={libraryFile} type="file" className="hidden" accept=".json,application/json" aria-label="Import food library JSON" onChange={e=>{void importLibrary(e.target.files?.[0]);}}/></div>
          {libraryList.length===0 ? <p className="py-6 text-sm text-gray-500">No saved foods yet. Save an item from its details or select multiple foods to create a bundle.</p> :
            <div className="mt-3 divide-y divide-gray-100">{libraryList.map(f=>{
              const index=library.foods.indexOf(f);
              return <div key={index} className="space-y-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><p className="text-sm font-semibold text-gray-900">{f.name}</p><p className="text-xs text-gray-500">{foodQuantityLabel(f,f.startingUnits)} · {f.gramsPerUnit===null?'Unknown content weight':`${f.gramsPerUnit} g/unit`}</p></div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btn} disabled={plan.foods.length>=150} onClick={()=>addTemplate(f)}><Plus className="h-3.5 w-3.5"/> Add to trip</button>
                    <button type="button" className={btn} onClick={()=>setEditingLibraryFood(v=>v===String(index)?null:String(index))}>{editingLibraryFood===String(index)?'Done':'Edit'}</button>
                    <button type="button" className={btn} aria-label={`Remove ${f.name} from library`} onClick={()=>changeLibrary({...library,foods:library.foods.filter((_,i)=>i!==index)})}><Trash2 className="h-3.5 w-3.5"/></button>
                  </div>
                </div>
                {editingLibraryFood===String(index)&&<div className="grid gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 sm:grid-cols-2">
                  <label className={label}>Name<input className={input} maxLength={120} value={f.name} onChange={e=>editSavedFood(index,{name:e.target.value})}/></label>
                  <label className={label}>Default packed amount<input className={input} type="number" min="0" max="10000" step="0.25" value={f.startingUnits} onChange={e=>editSavedFood(index,{startingUnits:clamp(e.target.value)})}/></label>
                  <label className={label}>Food content weight (g/unit)<input className={input} type="number" min="0" max="100000" step="0.1" disabled={f.unitType==='g'} value={f.gramsPerUnit??''} placeholder="Unknown" onChange={e=>editSavedFood(index,{gramsPerUnit:f.unitType==='g'?1:e.target.value===''?null:clamp(e.target.value,100000)})}/></label>
                  <label className={label}>Additional packaging (g)<input className={input} type="number" min="0" max="10000" step="0.1" value={f.packageGrams??''} placeholder="Optional" onChange={e=>editSavedFood(index,{packageGrams:e.target.value===''?undefined:clamp(e.target.value)})}/></label>
                  <div><StopSelectPicker label="Category" value={f.category??''} onChange={value=>editSavedFood(index,{category:(value||undefined) as FoodCategory|undefined})} options={[{value:'',label:'Uncategorized'},...FOOD_CATEGORIES.map(category=>({value:category,label:FOOD_CATEGORY_LABELS[category]}))]}/></div>
                  <label className={label}>Notes<input className={input} maxLength={300} value={f.notes??''} onChange={e=>editSavedFood(index,{notes:e.target.value})}/></label>
                </div>}
              </div>;
            })}</div>}
          <div className="mt-5 space-y-2 border-t border-gray-200 pt-4"><h4 className="text-sm font-bold text-gray-900">Food bundles</h4><p className="text-xs text-gray-500">Save multiple selected inventory foods as a reusable kit, then add the kit to another trip.</p>
            {library.bundles.length===0?<p className="text-xs text-gray-500">No bundles saved yet.</p>:library.bundles.map(bundle=><div key={bundle.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-100 px-3 py-2"><div><p className="text-sm font-semibold text-gray-900">{bundle.name}</p><p className="text-xs text-gray-500">{bundle.items.length} foods</p></div><div className="flex gap-2"><button type="button" className={btn} onClick={()=>addBundle(bundle)} disabled={plan.foods.length>=150}>Add bundle</button><button type="button" className={btn} aria-label={`Remove bundle ${bundle.name}`} onClick={()=>changeLibrary({...library,bundles:library.bundles.filter(b=>b.id!==bundle.id)})}><Trash2 className="h-3.5 w-3.5"/></button><button type="button" className={btn} onClick={()=>setEditingBundle(v=>v===bundle.id?null:bundle.id)}>{editingBundle===bundle.id?'Close details':'Edit bundle'}</button></div>
              {editingBundle===bundle.id&&<div className="mt-3 w-full space-y-3 border-t border-gray-200 pt-3">
                <label className={label}>Bundle name<input className={input} maxLength={80} value={bundle.name} onChange={e=>editBundle(bundle.id,{name:e.target.value.slice(0,80)})}/></label>
                <p className="text-xs text-gray-500">Edit the item quantities in this reusable kit without changing existing trip inventories.</p>
                {bundle.items.map((food,i)=><div key={`${i}-${food.name}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2"><span className="flex-1 text-xs font-semibold text-gray-800">{food.name} · {food.unitType??'item'}</span><input className={`${input} !w-28`} aria-label={`Bundle quantity for ${food.name}`} type="number" min="0" max="10000" step="0.25" value={food.startingUnits} onChange={e=>editBundle(bundle.id,{items:bundle.items.map((f,j)=>j===i?{...f,startingUnits:clamp(e.target.value)}:f)})}/><button type="button" className={btn} aria-label={`Remove ${food.name} from bundle`} onClick={()=>editBundle(bundle.id,{items:bundle.items.filter((_,j)=>j!==i)})}><X className="h-3.5 w-3.5"/></button></div>)}
                <div className="flex flex-wrap items-end gap-2"><div className="min-w-[12rem] flex-1"><StopSelectPicker label="Choose food to add to bundle" hideLabel value={bundleFoodSelections[bundle.id]??''} onChange={value=>setBundleFoodSelections(current=>({...current,[bundle.id]:value}))} options={[{value:'',label:'Add inventory food…'},...plan.foods.map(f=>({value:f.id,label:f.name}))]}/></div><button type="button" className={btn} disabled={bundle.items.length>=40||!bundleFoodSelections[bundle.id]} onClick={()=>{const food=plan.foods.find(f=>f.id===bundleFoodSelections[bundle.id]);if(food && bundle.items.length<40)editBundle(bundle.id,{items:[...bundle.items,snapshot(food)]});setBundleFoodSelections(current=>({...current,[bundle.id]:''}));}}>Add selected food</button></div>
              </div>}
            </div>)}
          </div>
          <p className="mt-4 text-xs text-gray-500">Trip inventory uses the Trip Planner&apos;s Save changes button. Account libraries use Save library, with conflict detection when another device edits them. Guests can export a backup.</p>
        </div>
      </section>}
    </>
  );
}



