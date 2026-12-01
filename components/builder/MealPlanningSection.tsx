'use client';

import {useEffect,useMemo,useRef,useState} from 'react';
import Select, {type SelectProps} from '../ui/Select';
import { ChevronDown, Copy, Flame, Plus, Save, Trash2, RefreshCw, Library, X, CookingPot, Settings2 } from 'lucide-react';
import {
 MEAL_REQUIREMENTS,MEAL_SLOTS,mealServingCount,
 type FoodPlan,type FoodForecast,type MealEvent,type MealSlot,type PlannedMeal,type MealRequirement,
} from '@/lib/food-plan';
import { addMealEvent, addMealIngredient, applyMealRecipe, copyMealEvents, deleteMealEvent, emptyMealLibrary, mealBalances, mealShortages, mealSlotTitle, recipeFromEvent, effectiveMealQuantity, configureMealRepeat, removeMealRepeat, detachRepeatedMeal, syncMealRepeatRules, r3, updateMealEvent, validateMealLibrary, type MealLibrary, type MealRecipe, type RepeatOptions } from '@/lib/meal-planning';
import {foodQuantityLabel} from '@/lib/food-inventory';
import {getRemoteMealLibrary,saveMyMeal,importMyMeals} from '@/lib/meal-template-actions';
import MyMealsTripPicker from './MyMealsTripPicker';
import {MEAL_TEMPLATE_IMPORT,MEAL_TEMPLATE_EXPORT_REQUEST,MEAL_TEMPLATE_PENDING_PREFIX,type MealTemplateImportRequest,type MealTemplateExportRequest} from '@/lib/meal-template-toolbar-events';
import {mealLocationChoices} from "@/lib/meal-itinerary";
import type {Waypoint} from "@/lib/trip-planner";
import type {PackLine} from '@/lib/pack-analysis';
import FuelMealsSection from './FuelMealsSection';
import type {FuelPlan,projectFuelPlan} from '@/lib/fuel-system';

const input='w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none hover:border-gray-300 focus:border-green-700 focus:ring-2 focus:ring-green-700/10';
const btn='inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 transition-colors hover:border-green-300 hover:bg-green-50 hover:text-green-900 disabled:cursor-not-allowed disabled:opacity-40';
const tiny='inline-flex items-center gap-1.5 text-xs font-semibold text-green-800 hover:text-green-950 disabled:opacity-40';
const newId=()=>crypto.randomUUID();
const count=(raw:string,minimum=0.01,maximum=10000)=>{
 const v=Number(raw);return !raw.trim()||!Number.isFinite(v)?minimum:r3(Math.max(minimum,Math.min(maximum,v)));
};
const LOCAL_KEY='trailpicker:meal-templates:v112';


// Preserve the meal editor's prop names and layout while sharing the selector.
function CustomSelect(props: SelectProps) {
 return <Select {...props} hideLabel showSelectedDetail={false}/>;
}

export default function MealPlanningSection({buildId,plan,projection,onChange,days,route,people,gear,selectedDayId,onClose,fuelProjection,projectedFuel}: {
fuelProjection?:ReturnType<typeof projectFuelPlan>;projectedFuel?:FuelPlan;projection?:FoodForecast;selectedDayId?:string;onClose:()=>void;buildId:string;plan:FoodPlan;onChange:(next:FoodPlan)=>void;days:{id:string;date:Date}[]; people:number;
route:Waypoint[];gear:PackLine[];
}){
 const [expanded,setExpanded]=useState<string[]>([]);
 const [notice,setNotice]=useState('');
 const [foodNames,setFoodNames]=useState<Record<string,string>>({});
 const [newFoodEditors,setNewFoodEditors]=useState<string[]>([]);
 
const [mealLibrary,setMealLibrary]=useState<MealLibrary>(emptyMealLibrary);
const [libraryMode,setLibraryMode]=useState<'loading'|'guest'|'account'|'offline'>('loading');
const [pickerDay,setPickerDay]=useState<string|null>(null);
const [repeatEditor,setRepeatEditor]=useState<string|null>(null);
const [repeatDraft,setRepeatDraft]=useState<RepeatOptions|null>(null);
const pendingImport=useRef<MealTemplateImportRequest|null>(null);
const importRecipesRef=useRef<(request:MealTemplateImportRequest)=>void>(()=>{});
const sorted=useMemo(()=>[...days].sort((a,b)=>+new Date(a.date)-+new Date(b.date)),[days]);
const activeEvents=useMemo(()=>(plan.mealEvents??[]),[plan.mealEvents]);
const problems=useMemo(()=>mealShortages(plan,sorted.map(d=>d.id),route,projection),[plan,sorted,route,projection]);
const balance=useMemo(()=>mealBalances(plan),[plan]);

const daysById=new Map(sorted.map((d,i)=>[d.id,i]));
const firstDay=selectedDayId&&daysById.has(selectedDayId)?selectedDayId:sorted[0]?.id;
const foodMap=new Map(plan.foods.map(f=>[f.id,f]));
const requirements:Record<MealRequirement,string>={stove:'Stove',pot:'Pot / cookware',water:'Water storage', 'cold-soak':'Cold-soak container', 'no-cook':'No cooking'};
const slots=MEAL_SLOTS;

useEffect(()=>{
  let alive=true;let local=emptyMealLibrary();
  try{const json=localStorage.getItem(LOCAL_KEY);if(json)local=validateMealLibrary(JSON.parse(json));}
  catch{queueMicrotask(()=>{if(alive)setNotice('Could not read saved meals in this browser. Import a JSON backup if available.');});}
  void getRemoteMealLibrary().then(remote=>{
   if(!alive)return;
   if(remote){setMealLibrary(remote.library);setLibraryMode('account');}
   else{setMealLibrary(local);setLibraryMode('guest');}
  }).catch(()=>{
   if(!alive)return;setMealLibrary(local);setLibraryMode('offline');
   setNotice('My Meals is temporarily unavailable. Browser-only recipes are not synced.');
  });
  return()=>{alive=false;};
 },[]);
 useEffect(()=>{
  if(libraryMode==='loading'||libraryMode==='account')return;
  try{localStorage.setItem(LOCAL_KEY,JSON.stringify(mealLibrary));}
  catch{queueMicrotask(()=>setNotice('Could not save recipes in this browser. Export a backup.'));}
 },[mealLibrary,libraryMode]);
 const commit=(next:FoodPlan,message?:string)=>{onChange(syncMealRepeatRules(next,sorted,newId));if(message)setNotice(message);else setNotice('');};
 // New trip days are included automatically by repeat patterns marked "through trip end".
 useEffect(()=>{
  if(!plan.mealRepeats?.length)return;
  try{const updated=syncMealRepeatRules(plan,sorted,newId);
   if(JSON.stringify(updated.mealEvents)!==JSON.stringify(plan.mealEvents)||JSON.stringify(updated.meals)!==JSON.stringify(plan.meals))onChange(updated);
  }catch(e){const message=e instanceof Error?e.message:'Unable to synchronize repeating meals.';queueMicrotask(()=>setNotice(message));}
 },[plan,sorted,onChange]);
 const handle=(fn:()=>void)=>{try{fn();}catch(e){setNotice(e instanceof Error?e.message:'Could not update meal plan.');}};
 const changeLibrary=(next:MealLibrary)=>handle(()=>{
  const valid=validateMealLibrary(next);setMealLibrary(valid);
 });
 const ingredients=(id:string)=>plan.meals.filter(m=>m.eventId===id);
 const toggle=(id:string)=>setExpanded(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);
 const onNewEvent=(dayId:string,slot:MealSlot)=>handle(()=>{
  const next=addMealEvent(plan,dayId,slot,newId,Math.max(1,Math.min(100,people||1)));const id=next.mealEvents![next.mealEvents!.length-1].id;
  commit(next);setExpanded(p=>[...p,id]);
 });
 const setEvent=(id:string,patch:Partial<MealEvent>)=>handle(()=>commit(updateMealEvent(plan,id,patch)));
 const setIngredient=(id:string,patch:Partial<PlannedMeal>)=>handle(()=>{
  const meal=plan.meals.find(m=>m.id===id),event=plan.mealEvents?.find(e=>e.id===meal?.eventId);
  if(!meal||!event)throw Error('Meal ingredient no longer exists.');
  const updated={...meal,...patch};
  if(effectiveMealQuantity(plan,event,updated.units)>10000)throw Error('Group quantity exceeds 10,000 units. Lower the per-person portion.');
  commit({...plan,meals:plan.meals.map(m=>m.id===id?updated:m)});
 });
 const addFood=(event:MealEvent)=>handle(()=>{
  const name=(foodNames[event.id]??'').trim();if(!name)return;
  const already=plan.foods.find(f=>f.name.toLocaleLowerCase()===name.toLocaleLowerCase());
  if(already){commit(addMealIngredient(plan,event.id,already.id,already.unitType==='g'?50:1,newId));}
  else{
   if(plan.foods.length>=150)throw Error('Food Inventory is full. Choose an existing food.');
   const id=newId();const next={...plan,foods:[...plan.foods,{id,name,startingUnits:1,gramsPerUnit:null,countInPack:true,unitType:'item' as const}]};
   commit(addMealIngredient(next,event.id,id,1,newId),`Added ${name} to the shared inventory and scheduled it.`);
  }
  setFoodNames(p=>({...p,[event.id]:''}));
  setNewFoodEditors(p=>p.filter(id=>id!==event.id));
 });
 const addIngredient=(event:MealEvent,foodId:string)=>handle(()=>{
  const food=foodMap.get(foodId);if(!food)return;
  commit(addMealIngredient(plan,event.id,food.id,food.unitType==='g'?50:1,newId));
 });
 const saveRecipe=async(event:MealEvent)=>{
  try{
   if(libraryMode==='loading')throw Error('Your meal library is loading.');
   const recipe=recipeFromEvent(plan,event.id,newId);
   recipe.name=event.label.trim().slice(0,100)||mealSlotTitle[event.slot];
   if(libraryMode==='account'){
    const remote=await saveMyMeal(recipe);
    setMealLibrary(remote.library);
    setNotice('Saved to My Meals. You can reuse it on any trip.');
   }else{
    if(mealLibrary.recipes.length>=80)throw Error('My Meals is full (80).');
    changeLibrary({version:1,recipes:[...mealLibrary.recipes,recipe]});
    setNotice('Saved in this browser. Sign in and import browser recipes from Profile → My Meals to sync.');
   }
  }catch(error){setNotice(error instanceof Error?error.message:'Could not save your meal.');}
 };
 const addFromTemplate=(r:MealRecipe,dayId:string)=>handle(()=>{
  const {plan:next,createdFoods}=applyMealRecipe(plan,r,dayId,newId);
  commit(next,createdFoods.length?`Meal added. New inventory foods (${createdFoods.join(', ')}) have zero packed stock. Set their quantities before your trip.`:'Saved meal added using existing inventory foods.');
  const newEvent=next.mealEvents?.[next.mealEvents.length-1];if(newEvent)setExpanded(p=>[...p,newEvent.id]);
 });
 const importRecipes=(request:MealTemplateImportRequest)=>{
  void (async()=>{
   try{
    if(request.text.length>300000)throw Error('File exceeds 300 KB.');
    if(libraryMode==='account'){
     const result=await importMyMeals(request.text);
     setMealLibrary(result.remote.library);
     setNotice(`${result.added} saved meals imported to your account.`);
    }else{
     const incoming=validateMealLibrary(JSON.parse(request.text));
     const known=new Set(mealLibrary.recipes.map(r=>r.id));
     const extras=incoming.recipes.filter(r=>!known.has(r.id)).slice(0,80-mealLibrary.recipes.length);
     changeLibrary({version:1,recipes:[...mealLibrary.recipes,...extras]});
     setNotice(`${extras.length} recipes imported to this browser.`);
    }
   }catch(error){setNotice(error instanceof Error?error.message:'My Meals import failed.');}
  })();
 };
 useEffect(()=>{importRecipesRef.current=importRecipes;});
 useEffect(()=>{
  const receiveImport=(event:Event)=>{
   const request=(event as CustomEvent<MealTemplateImportRequest>).detail;
   if(!request||typeof request.text!=='string'||typeof request.fileName!=='string')return;
   if(libraryMode==='loading'){pendingImport.current=request;return;}
   importRecipesRef.current(request);
  };
  const receiveExport=(event:Event)=>{
   const request=(event as CustomEvent<MealTemplateExportRequest>).detail;
   if(libraryMode!=='loading'&&request&&typeof request.respond==='function')request.respond(mealLibrary);
  };
  window.addEventListener(MEAL_TEMPLATE_IMPORT,receiveImport);
  window.addEventListener(MEAL_TEMPLATE_EXPORT_REQUEST,receiveExport);
  return()=>{window.removeEventListener(MEAL_TEMPLATE_IMPORT,receiveImport);window.removeEventListener(MEAL_TEMPLATE_EXPORT_REQUEST,receiveExport);};
 },[libraryMode,mealLibrary]);
 useEffect(()=>{
  if(libraryMode==='loading')return;
  let cancelled=false;
  // Consume the external handoff only after this effect survives StrictMode replay.
  queueMicrotask(()=>{
  if(cancelled)return;
  const key=`${MEAL_TEMPLATE_PENDING_PREFIX}${buildId}`;
  const pending=pendingImport.current;
  if(pending){pendingImport.current=null;importRecipesRef.current(pending);return;}
  try{
   const raw=sessionStorage.getItem(key);
   if(!raw)return;
   sessionStorage.removeItem(key);
   const request=JSON.parse(raw) as MealTemplateImportRequest;
   if(!request||typeof request.text!=='string'||typeof request.fileName!=='string')throw Error('Invalid pending My Meals import.');
   importRecipesRef.current(request);
  }catch(e){setNotice(e instanceof Error?e.message:'Could not import saved meals.');}
  });
  return()=>{cancelled=true;};
 },[libraryMode,buildId]);
 const openRepeat=(event:MealEvent)=>{
  const rule=plan.mealRepeats?.find(r=>r.sourceEventId===event.id);
  setRepeatEditor(v=>v===event.id?null:event.id);
  setRepeatDraft({firstDayId:rule?.firstDayId??sorted[0]?.id??event.dayId,
    lastDayId:rule?.followTripEnd?sorted[sorted.length-1]?.id??event.dayId:rule?.lastDayId??sorted[sorted.length-1]?.id??event.dayId,
    weekdays:rule?.weekdays??[0,1,2,3,4,5,6],skipDayIds:rule?.skipDayIds??[],followTripEnd:rule?.followTripEnd??true});
 };
 const deleteOrSkip=(event:MealEvent)=>handle(()=>{
  const rule=plan.mealRepeats?.find(r=>r.id===(event.repeatKey??event.overrideKey)&&r.sourceEventId!==event.id);
  if(rule){
   commit(configureMealRepeat(plan,rule.sourceEventId,sorted,{...rule,skipDayIds:[...new Set([...rule.skipDayIds,event.dayId])]},newId),'Skipped this day in the repeat pattern.');
  }else commit(deleteMealEvent(plan,event.id));
 });
 return <section id="meal-planning" className="min-w-0 space-y-3" aria-label="Meal planning">
  <header className="flex flex-wrap items-center justify-between gap-2 pb-2">
   <h2 className="text-base font-semibold text-gray-950">Meals</h2>
   <div className="flex flex-wrap items-center gap-2">
    {firstDay&&sorted.length>1&&<details className="relative">
     <summary className={`${btn} list-none [&::-webkit-details-marker]:hidden`} aria-label="Copy meals"><Copy className="h-3.5 w-3.5"/> Copy meals <ChevronDown className="h-3.5 w-3.5"/></summary>
     <div className="absolute right-0 z-20 mt-2 min-w-60 space-y-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
      {(daysById.get(firstDay)??0)>0&&<button type="button" className="flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');handle(()=>commit(copyMealEvents(plan,sorted[(daysById.get(firstDay)??0)-1].id,[firstDay],newId),'Copied previous-day meals without replacing existing meals.'));}}><Copy className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"/><span><span className="block font-medium text-slate-900">Copy previous day</span><span className="block text-xs text-slate-500">Bring yesterday’s meals into this day.</span></span></button>}
      <button type="button" disabled={!activeEvents.some(event=>event.dayId===firstDay)} className="flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');handle(()=>commit(copyMealEvents(plan,firstDay,sorted.filter(d=>d.id!==firstDay).map(d=>d.id),newId),'Copied all meals on this day to the other days.'));}}><Copy className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"/><span><span className="block font-medium text-slate-900">Copy this day to other days</span><span className="block text-xs text-slate-500">Reuse today’s meals across the rest of the trip.</span></span></button>
     </div>
    </details>}
    {firstDay&&<button className={btn} type="button" onClick={()=>setPickerDay(firstDay)}><Library className="h-3.5 w-3.5"/> My Meals</button>}
    <button type="button" aria-label="Close meals" className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-950" onClick={onClose}><X className="h-5 w-5"/></button>
   </div>
  </header>
  {notice&&<p role="status" className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">{notice}</p>}
  {!sorted.length ? <p className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-5 text-sm">Set trip dates in Overview to schedule meals.</p> : <>
   {sorted.filter(day=>day.id===firstDay).map(day=>{
    const events=activeEvents.filter(e=>e.dayId===day.id);
    return <div key={day.id} className="space-y-3" id={`meal-day-${day.id}`}>
     {slots.map(slot=>{
      const group=events.filter(e=>e.slot===slot);
      return <div key={slot} className="space-y-2 border-t border-gray-100 pt-3 first:border-t-0 first:pt-0">
       <div className="flex flex-wrap items-center justify-between gap-2"><div><h5 className="text-sm font-semibold text-gray-950">{mealSlotTitle[slot]} <span className="font-normal text-gray-500">({group.length})</span></h5></div>
        <button className={tiny} type="button" onClick={()=>onNewEvent(day.id,slot)}><Plus className="h-3.5 w-3.5"/> Add {mealSlotTitle[slot].toLowerCase()} meal</button></div>
       {group.map(event=>{
        const rows=ingredients(event.id);
        const open=expanded.includes(event.id);
        const repeatRule=plan.mealRepeats?.find(r=>r.sourceEventId===event.id);
        const generated=!!event.repeatKey&&!repeatRule&&!!plan.mealRepeats?.some(r=>r.id===event.repeatKey);
        const dayWarning=problems.filter(p=>p.dayId===day.id&&rows.some(m=>m.foodId===p.foodId));
        return <div key={event.id}
         className={`rounded-lg border ${dayWarning.length?'border-red-200':'border-gray-200'} bg-white`}>
         <div className="flex flex-wrap items-center gap-2 p-3">
          <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={open} onClick={()=>toggle(event.id)}>
          <span className="text-sm font-semibold">{event.label||mealSlotTitle[event.slot]}</span>
          <span className="ml-2 text-xs text-gray-500">{rows.length} {rows.length===1?'ingredient':'ingredients'} · {event.audience==='group'?`Shared · ${mealServingCount(plan,event)} ${mealServingCount(plan,event)===1?'person':'people'}`:event.personName}</span>
          {event.stopId&&<span className="ml-2 text-xs font-medium text-green-800">· At {route.find(point=>point.id===event.stopId)?.name??'removed stop'}</span>}
          {event.repeatKey&&<span className="ml-2 text-xs text-green-800">Repeating</span>}{event.overrideKey&&<span className="ml-2 text-xs text-amber-800">Edited exception</span>}
          {dayWarning.length>0&&<span className="ml-2 text-xs font-semibold text-red-700">Check food supply</span>}
          </button>
          <button type="button" className={btn} onClick={()=>toggle(event.id)}>{open?'Close':'Edit'}<ChevronDown className={`h-3.5 w-3.5 ${open?'rotate-180':''}`}/></button>
          <button type="button" className={btn} aria-label={`Delete ${event.label}`} onClick={()=>deleteOrSkip(event)}><Trash2 className="h-3.5 w-3.5"/></button>
         </div>
         {open&&generated?<div className="space-y-2 border-t border-gray-100 p-3 text-xs text-gray-700">This meal is synchronized from its repeat source. Edit the source to update every copy, or make this day independent.
          <button type="button" className={btn} onClick={()=>handle(()=>commit(detachRepeatedMeal(plan,event.id),'This day is now an independent meal.'))}>Edit only this day</button>
          {plan.fuelPlan&&<FuelMealsSection mealEventId={event.id} fuel={plan.fuelPlan} projectedFuel={projectedFuel} projection={fuelProjection} foodPlan={plan} days={sorted} gear={gear} points={route} onChange={fuelPlan=>onChange({...plan,fuelPlan})}/>}
         </div>:null}
         {open&&!generated&&<div className="space-y-4 border-t border-gray-100 p-3 sm:p-4">
          <div className="grid gap-3 sm:grid-cols-2">
           <label className="text-xs font-semibold">Meal name<input className={`${input} mt-1`} maxLength={80} value={event.label} onChange={e=>setEvent(event.id,{label:e.target.value})} placeholder="Second breakfast, late dinner"/></label>
           <label className="block text-xs font-semibold text-slate-700">Assign to stop<CustomSelect className="mt-1" ariaLabel="Assign to stop" value={event.stopId??''} onChange={value=>setEvent(event.id,{stopId:value||undefined})} placeholder="No assigned stop" options={[{value:'',label:'No assigned stop'},...mealLocationChoices(route,sorted,event.dayId).map(point=>({value:point.id,label:point.name}))]}/></label>
           {event.audience==='person'?<div className="text-xs font-semibold">Servings<p className="mt-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-normal text-gray-700">1 person</p></div>
           :<label className="text-xs font-semibold">Servings<input type="number" className={`${input} mt-1`} min="1" max="100" value={event.serves} onChange={e=>setEvent(event.id,{serves:Math.max(1,Math.round(count(e.target.value,1,100)))})}/></label>}
           <label className="text-xs font-semibold text-slate-700">Ingredient quantities<CustomSelect className="mt-1" ariaLabel="Ingredient quantities" value={event.portionMode??'total'} onChange={value=>setEvent(event.id,{portionMode:value as 'total'|'per-person'})} options={[{value:'per-person',label:'Per person',description:'Multiply each ingredient by servings.'},{value:'total',label:'Total for meal',description:'Use one total quantity for this meal.'}]}/></label>
          </div>
          <div className="space-y-3 border-t border-gray-100 pt-3">
           <h6 className="text-sm font-semibold text-gray-950">Ingredients</h6>
           {!rows.length&&<p className="rounded-lg border border-dashed border-gray-200 py-3 text-center text-xs text-gray-500">No ingredients added</p>}
           {rows.map(m=>{const food=foodMap.get(m.foodId);const b=balance.find(x=>x.foodId===m.foodId);return <div key={m.id} className="flex flex-wrap items-center gap-2">
            <CustomSelect className="min-w-[10rem] flex-[2_1_12rem]" ariaLabel="Assigned food" value={m.foodId} onChange={value=>setIngredient(m.id,{foodId:value,units:foodMap.get(value)?.unitType==='g'?50:1})} options={plan.foods.map(f=>({value:f.id,label:f.name}))}/>
            <input className={`${input} !w-25`} type="number" min="0.01" max="10000" step="any" value={m.units} aria-label={`${food?.name??'Food'} meal quantity`} onChange={e=>setIngredient(m.id,{units:count(e.target.value)})}/>
            <span className="text-xs text-gray-500">{food?.unitType==='g'?'g':food?foodQuantityLabel(food,1).replace(/^1 /,''):''}</span>
            <span className={`text-xs ${b&&b.shortfall>0?'text-red-700':'text-gray-500'}`}>{event.portionMode==='per-person'&&event.audience==='group'?`× ${mealServingCount(plan,event)} = ${food?foodQuantityLabel(food,effectiveMealQuantity(plan,event,m.units)):''} total · `:''}{b&&food?`${foodQuantityLabel(food,b.unassigned)} unassigned`:''}</span>
            <button type="button" className={btn} aria-label="Remove ingredient" onClick={()=>commit({...plan,meals:plan.meals.filter(x=>x.id!==m.id)})}><Trash2 className="h-3.5 w-3.5"/></button>
           </div>;})}
           <div className="flex flex-wrap items-center gap-2">
            <CustomSelect className="w-full max-w-xs text-xs" buttonClassName={!plan.foods.length?'cursor-not-allowed opacity-40':''} ariaLabel="Select food from inventory" value="" placeholder="Select food" onChange={value=>addIngredient(event,value)} options={plan.foods.length?plan.foods.map(food=>({value:food.id,label:food.name})):([{value:'',label:'No foods in inventory',disabled:true}])}/>
            <button className={btn} type="button" aria-expanded={newFoodEditors.includes(event.id)} onClick={()=>setNewFoodEditors(p=>p.includes(event.id)?p.filter(id=>id!==event.id):[...p,event.id])}><Plus className="h-3.5 w-3.5"/> Add new food</button>
           </div>
           {newFoodEditors.includes(event.id)&&<div className="flex flex-wrap items-center gap-2">
            <input className={`${input} flex-1 min-w-[10rem]`} maxLength={120} placeholder="Food name" aria-label="New food name" value={foodNames[event.id]??''} onChange={e=>setFoodNames(p=>({...p,[event.id]:e.target.value}))} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addFood(event);}}}/>
            <button className={btn} type="button" disabled={!(foodNames[event.id]??'').trim()} onClick={()=>addFood(event)}>Add to inventory + meal</button>
           </div>}
          </div>
          <details className="group border-t border-gray-100 pt-3">
           <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-gray-900 [&::-webkit-details-marker]:hidden"><CookingPot className="h-4 w-4 text-gray-500"/> Preparation <ChevronDown className="ml-auto h-4 w-4 text-gray-500 group-open:rotate-180"/></summary>
           <div className="mt-3 space-y-3">
            <div className="grid items-start gap-3 sm:grid-cols-2">
             <label className="text-xs font-semibold">Preparation water (L) <input className={`${input} mt-1`} type="number" min="0" max="100" step="0.05" placeholder="Not specified" value={event.waterLiters??''} onChange={e=>setEvent(event.id,{waterLiters:e.target.value.trim()?count(e.target.value,0,100):undefined})}/><span className="mt-1 block text-gray-500">{event.portionMode==='per-person'?'Per person; multiplied by servings':'Total water for this meal'}. Preparation reference only. Add a cooking water event in the itinerary to deduct it.</span></label>
             <label className="inline-flex items-center gap-2 pt-6 text-xs"><input className="accent-green-800" type="checkbox" checked={event.heated} onChange={e=>setEvent(event.id,{heated:e.target.checked})}/> Requires heating <Flame className="h-3.5 w-3.5 text-orange-600"/></label>
            </div>
            <div><h6 className="mb-2 text-xs font-semibold">Preparation requirements</h6><div className="flex flex-wrap gap-3">{MEAL_REQUIREMENTS.map(req=><label key={req} className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" className="accent-green-800" checked={event.requirements.includes(req)} onChange={e=>setEvent(event.id,{requirements:e.target.checked?[...event.requirements,req]:event.requirements.filter(x=>x!==req)})}/>{requirements[req]}</label>)}</div>
            </div>
            <label className="block text-xs font-semibold">Notes<textarea className={`${input} mt-1`} rows={2} maxLength={600} value={event.notes} onChange={e=>setEvent(event.id,{notes:e.target.value})} placeholder="Rehydrate 10 minutes, keep sealed..."/></label>
           </div>
          </details>
          {plan.fuelPlan&&<FuelMealsSection mealEventId={event.id} fuel={plan.fuelPlan} projectedFuel={projectedFuel} projection={fuelProjection} foodPlan={plan} days={sorted} gear={gear} points={route} onChange={fuelPlan=>onChange({...plan,fuelPlan})}/>}
          <details className="group border-t border-gray-100 pt-3">
           <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-gray-900 [&::-webkit-details-marker]:hidden"><Settings2 className="h-4 w-4 text-gray-500"/> Advanced settings <ChevronDown className="ml-auto h-4 w-4 text-gray-500 group-open:rotate-180"/></summary>
           <div className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
             <label className="text-xs font-semibold text-slate-700">Meal type<CustomSelect className="mt-1" ariaLabel="Meal type" value={event.slot} onChange={value=>setEvent(event.id,{slot:value as MealSlot})} options={slots.map(s=>({value:s,label:mealSlotTitle[s]}))}/></label>
             <label className="text-xs font-semibold text-slate-700">Allocation<CustomSelect className="mt-1" ariaLabel="Allocation" value={event.audience} onChange={value=>setEvent(event.id,{audience:value as 'group'|'person',...(value==='person'?{personName:event.personName||'Hiker 1'}:{personName:undefined})})} options={[{value:'group',label:'Shared group meal'},{value:'person',label:'Personal meal'}]}/></label>
             {event.audience==='person'&&<label className="text-xs font-semibold text-slate-700">Person<input className={`${input} mt-1`} maxLength={80} value={event.personName??''} onChange={e=>setEvent(event.id,{personName:e.target.value})}/></label>}
            </div>
            <div className="flex flex-wrap gap-2">
             <button className={btn} type="button" onClick={()=>openRepeat(event)}><RefreshCw className="h-3.5 w-3.5"/> {repeatRule?'Edit repeat pattern':'Set repeat pattern'}</button>
             {repeatRule&&<button className={btn} type="button" onClick={()=>handle(()=>commit(removeMealRepeat(plan,event.id),'Repeating stopped; generated copies removed.'))}>Stop repeating</button>}
            </div>
          {repeatEditor===event.id&&repeatDraft&&<div className="space-y-3 rounded-lg border border-green-200 bg-green-50/30 p-3 text-xs">
           <p className="font-semibold">Repeat this meal · selected days</p>
           <div className="grid gap-2 sm:grid-cols-2"><label>From day<CustomSelect className="mt-1" ariaLabel="From day" value={repeatDraft.firstDayId} onChange={value=>setRepeatDraft(p=>p?{...p,firstDayId:value}:p)} options={sorted.map((d,i)=>({value:d.id,label:`Day ${i+1}`}))}/></label><label>Through day<CustomSelect className="mt-1" ariaLabel="Through day" value={repeatDraft.lastDayId} onChange={value=>setRepeatDraft(p=>p?{...p,lastDayId:value}:p)} options={sorted.map((d,i)=>({value:d.id,label:`Day ${i+1}`}))}/></label></div>
           <div className="flex flex-wrap gap-2">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((w,i)=><label key={w} className="flex items-center gap-1 rounded-md border bg-white px-2 py-1"><input className="accent-green-800" type="checkbox" checked={repeatDraft.weekdays.includes(i)} onChange={e=>setRepeatDraft(p=>p?{...p,weekdays:e.target.checked?[...p.weekdays,i]:p.weekdays.filter(x=>x!==i)}:p)}/>{w}</label>)}</div>
           <label className="inline-flex items-center gap-2"><input type="checkbox" className="accent-green-800" checked={repeatDraft.followTripEnd??false} onChange={e=>setRepeatDraft(p=>p?{...p,followTripEnd:e.target.checked}:p)}/> Extend repeats when the trip gains more days</label>
           <p className="font-medium">Skip specific days (exceptions)</p><div className="flex flex-wrap gap-2">{sorted.filter(d=>d.id!==event.dayId).map((d,i)=><label key={d.id} className="flex items-center gap-1 rounded-md border bg-white px-2 py-1"><input className="accent-green-800" type="checkbox" checked={repeatDraft.skipDayIds.includes(d.id)} onChange={e=>setRepeatDraft(p=>p?{...p,skipDayIds:e.target.checked?[...p.skipDayIds,d.id]:p.skipDayIds.filter(x=>x!==d.id)}:p)}/>Day {(daysById.get(d.id)??i)+1}</label>)}</div>
           <div className="flex gap-2"><button type="button" className={btn} onClick={()=>handle(()=>{commit(configureMealRepeat(plan,event.id,sorted,repeatDraft,newId),'Repeat pattern saved. Source edits refresh its generated copies.');setRepeatEditor(null);})}>Apply repeat rule</button><button type="button" className={btn} onClick={()=>setRepeatEditor(null)}>Cancel</button></div>
          </div>}
           </div>
          </details>
          <div className="flex justify-end border-t border-gray-100 pt-3">
           <button className={btn} type="button" disabled={libraryMode==='loading'||rows.length===0} onClick={()=>void saveRecipe(event)}><Save className="h-3.5 w-3.5"/> Save to My Meals</button>
          </div>
         </div>}
        </div>;
       })}
      </div>;
     })}
    </div>;
   })}
  </>}
  {pickerDay&&<MyMealsTripPicker recipes={mealLibrary.recipes} dayLabel={`Day ${(daysById.get(pickerDay)??0)+1}`}
   onSelect={recipe=>addFromTemplate(recipe,pickerDay)} onClose={()=>setPickerDay(null)}/>}
 </section>;
}


