'use client';

import FormSelect from "@/components/ui/FormSelect";
import {useMemo,useRef,useState} from 'react';
import {BookOpen,Check,ChefHat,ChevronLeft,Download,Plus,Search,Trash2,Upload,UtensilsCrossed,X} from 'lucide-react';
import {deleteMyMeal,importMyMeals,saveMyMeal} from '@/lib/meal-template-actions';
import {MEAL_REQUIREMENTS,MEAL_SLOTS,type MealSlot,type MealRequirement} from '@/lib/food-plan';
import {mealSlotTitle,type MealLibrary,type MealRecipe,type MealRecipeIngredient,validateMealLibrary} from '@/lib/meal-planning';

const field='w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/10';
const secondary='inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 disabled:opacity-40';
const primary='inline-flex items-center justify-center gap-2 rounded-xl bg-green-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-40';
const unitOptions=['g','item','bar','packet','pouch','serving','piece','bag','custom'];
const requirementTitles:Record<MealRequirement,string>={stove:'Stove',pot:'Cookware',water:'Water storage','cold-soak':'Cold-soak container','no-cook':'No cooking'};
const newIngredient=():MealRecipeIngredient=>({foodName:'',unitType:'g',units:50,gramsPerUnit:1});
const newMeal=():MealRecipe=>({id:crypto.randomUUID(),name:'',label:'',slot:'lunch',notes:'',audience:'group',serves:1,portionMode:'total',heated:false,requirements:[],ingredients:[newIngredient()]});

export default function MyMealsLibrary({initialLibrary,recipeId,createMeal}:{initialLibrary:MealLibrary;recipeId?:string;createMeal?:boolean}){
 const [library,setLibrary]=useState(initialLibrary);
 const [query,setQuery]=useState('');
 const [slot,setSlot]=useState('all');
 const [editing,setEditing]=useState<MealRecipe|null>(() => {
   const recipe = initialLibrary.recipes.find(r=>r.id===recipeId);
   if (recipe) return structuredClone(recipe);
   return createMeal && initialLibrary.recipes.length<80 ? newMeal() : null;
 });
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const fileRef=useRef<HTMLInputElement>(null);
 const browserKey='trailpicker:meal-templates:v112';
 const visible=useMemo(()=>library.recipes.filter(r=>(slot==='all'||r.slot===slot)&&`${r.name} ${r.label} ${r.ingredients.map(i=>i.foodName).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name)),[library,query,slot]);
 const patch=(value:Partial<MealRecipe>)=>setEditing(current=>current?{...current,...value}:null);
 const patchIngredient=(index:number,change:Partial<MealRecipeIngredient>)=>setEditing(current=>current?{...current,ingredients:current.ingredients.map((item,i)=>i===index?{...item,...change}:item)}:null);
 const submit=async()=>{
  if(!editing||busy)return;
  setError('');setMessage('');
  try{
   const prepared={...editing,name:editing.name.trim(),label:(editing.label||editing.name).trim(),ingredients:editing.ingredients.map(i=>({...i,foodName:i.foodName.trim()}))};
   if(!prepared.name)throw Error('Enter a meal name.');
   if(!prepared.ingredients.length)throw Error('Add at least one ingredient.');
   const validated=validateMealLibrary({version:1,recipes:[prepared]}).recipes[0];
   setBusy(true);
   const remote=await saveMyMeal(validated);
   setLibrary(remote.library);setEditing(null);setMessage('Meal saved to your account.');
  }catch(e){setError(e instanceof Error?e.message:'Could not save meal.');}
  finally{setBusy(false);}
 };
 const remove=async(recipe:MealRecipe)=>{
  if(busy||!window.confirm(`Delete “${recipe.name}” from My Meals? Meals already added to trips will remain.`))return;
  setBusy(true);setError('');setMessage('');
  try{const remote=await deleteMyMeal(recipe.id);setLibrary(remote.library);setMessage('Saved recipe deleted. Existing trip meals are unchanged.');}
  catch(e){setError(e instanceof Error?e.message:'Could not delete meal.');}
  finally{setBusy(false);}
 };
 const importText=async(text:string)=>{
  setBusy(true);setError('');setMessage('');
  try{const result=await importMyMeals(text);setLibrary(result.remote.library);setMessage(`${result.added} saved ${result.added===1?'meal':'meals'} imported. Existing account recipes were preserved.`);}
  catch(e){setError(e instanceof Error?e.message:'Could not import meals.');}
  finally{setBusy(false);}
 };
 const importBrowser=()=>{const raw=localStorage.getItem(browserKey);if(!raw){setMessage('No older browser-only recipes were found.');return;}void importText(raw);};
 const exportMeals=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(library,null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='trailpicker-my-meals.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };

 return <div className="space-y-6">
  <div className="flex flex-wrap items-end justify-between gap-4">
   <div><h2 className="text-xl font-bold tracking-tight text-slate-950">Meals</h2>
    <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Save your trail meals once, then add a copy to any trip. Trip-specific portions and ingredients won&apos;t change your saved recipes.</p></div>
   <button type="button" className={primary} onClick={()=>{setEditing(newMeal());setError('');}}><Plus className="h-4 w-4"/> Create meal</button>
  </div>
  {message&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{message}</p>}
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
  {editing?<section aria-label="Meal editor" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
    <div className="mb-6 flex items-center justify-between gap-3"><button type="button" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-green-900" onClick={()=>setEditing(null)}><ChevronLeft className="h-4 w-4"/> My Meals</button>
     <button type="button" aria-label="Close editor" onClick={()=>setEditing(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4"/></button></div>
    <h3 className="mb-5 text-xl font-bold text-slate-950">{library.recipes.some(r=>r.id===editing.id)?'Edit saved meal':'New saved meal'}</h3>
    <div className="grid gap-4 sm:grid-cols-2">
     <label className="text-xs font-semibold text-slate-700">Recipe name<input className={`${field} mt-1.5`} value={editing.name} maxLength={100} onChange={e=>patch({name:e.target.value})} placeholder="e.g. Oatmeal & coffee"/></label>
     <label className="text-xs font-semibold text-slate-700">Meal category<FormSelect className={`${field} mt-1.5`} value={editing.slot} onChange={e=>patch({slot:e.target.value as MealSlot})}>{MEAL_SLOTS.map(s=><option key={s} value={s}>{mealSlotTitle[s]}</option>)}</FormSelect></label>
     <label className="text-xs font-semibold text-slate-700">Servings<input className={`${field} mt-1.5`} type="number" min={1} max={100} value={editing.serves} onChange={e=>patch({serves:Math.min(100,Math.max(1,Math.round(Number(e.target.value)||1)))})}/></label>
     <label className="text-xs font-semibold text-slate-700">Ingredient quantities<FormSelect className={`${field} mt-1.5`} value={editing.portionMode??'total'} onChange={e=>patch({portionMode:e.target.value as 'total'|'per-person'})}><option value="total">Total for the meal</option><option value="per-person">Per person</option></FormSelect></label>
     <label className="text-xs font-semibold text-slate-700">Audience<FormSelect className={`${field} mt-1.5`} value={editing.audience} onChange={e=>patch({audience:e.target.value as 'group'|'person',personName:e.target.value==='person'?(editing.personName??'Hiker 1'):undefined})}><option value="group">Shared meal</option><option value="person">Individual meal</option></FormSelect></label>
     {editing.audience==='person'&&<label className="text-xs font-semibold text-slate-700">Person label<input className={`${field} mt-1.5`} maxLength={80} value={editing.personName??''} onChange={e=>patch({personName:e.target.value})}/></label>}
     <label className="text-xs font-semibold text-slate-700">Preparation water (L)<input className={`${field} mt-1.5`} type="number" min={0} max={100} step="0.05" placeholder="Optional" value={editing.waterLiters??''} onChange={e=>patch({waterLiters:e.target.value===''?undefined:Number(e.target.value)})}/></label>
    </div>
    <div className="mt-6 space-y-3"><div className="flex items-center justify-between gap-2"><h4 className="text-sm font-bold text-slate-900">Ingredients</h4><button type="button" className={secondary} disabled={editing.ingredients.length>=40} onClick={()=>patch({ingredients:[...editing.ingredients,newIngredient()]})}><Plus className="h-4 w-4"/> Add ingredient</button></div>
     {editing.ingredients.map((ingredient,index)=><div key={index} className="grid items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_95px_110px_95px_auto]">
      <label className="text-xs font-semibold text-slate-600">Food<input className={`${field} mt-1`} value={ingredient.foodName} maxLength={120} placeholder="e.g. Oats" onChange={e=>patchIngredient(index,{foodName:e.target.value})}/></label>
      <label className="text-xs font-semibold text-slate-600">Quantity<input className={`${field} mt-1`} type="number" min="0.01" max="10000" step="any" value={ingredient.units} onChange={e=>patchIngredient(index,{units:Number(e.target.value)})}/></label>
      <label className="text-xs font-semibold text-slate-600">Unit<FormSelect className={`${field} mt-1`} value={ingredient.unitType} onChange={e=>patchIngredient(index,{unitType:e.target.value,customUnit:e.target.value==='custom'?(ingredient.customUnit||'unit'):undefined,gramsPerUnit:e.target.value==='g'?1:ingredient.gramsPerUnit})}>{unitOptions.map(unit=><option key={unit} value={unit}>{unit}</option>)}</FormSelect></label>
      <label className="text-xs font-semibold text-slate-600">g / unit<input className={`${field} mt-1`} type="number" min="0" max="100000" step="any" value={ingredient.gramsPerUnit??''} disabled={ingredient.unitType==='g'} placeholder="Unknown" onChange={e=>patchIngredient(index,{gramsPerUnit:e.target.value===''?null:Number(e.target.value)})}/></label>
      <button type="button" aria-label={`Remove ingredient ${index+1}`} className="rounded-lg p-2.5 text-slate-500 hover:bg-red-50 hover:text-red-700" onClick={()=>patch({ingredients:editing.ingredients.filter((_,i)=>i!==index)})}><Trash2 className="h-4 w-4"/></button>
      {ingredient.unitType==='custom'&&<label className="text-xs font-semibold text-slate-600 sm:col-span-full">Custom unit<input className={`${field} mt-1`} maxLength={32} value={ingredient.customUnit??''} onChange={e=>patchIngredient(index,{customUnit:e.target.value})}/></label>}
     </div>)}
    </div>
    <div className="mt-6 grid gap-4 sm:grid-cols-2">
     <label className="text-xs font-semibold text-slate-700">Meal title on trips (optional)<input className={`${field} mt-1.5`} value={editing.label} maxLength={80} onChange={e=>patch({label:e.target.value})} placeholder="Uses recipe name if blank"/></label>
     <label className="text-xs font-semibold text-slate-700">Preparation notes<textarea className={`${field} mt-1.5`} rows={2} maxLength={600} value={editing.notes} onChange={e=>patch({notes:e.target.value})}/></label>
    </div>
    <div className="mt-4 space-y-2"><label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={editing.heated} onChange={e=>patch({heated:e.target.checked})}/> Requires heating</label><div className="flex flex-wrap gap-3">{MEAL_REQUIREMENTS.map(req=><label key={req} className="inline-flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={editing.requirements.includes(req)} onChange={e=>patch({requirements:e.target.checked?[...editing.requirements,req]:editing.requirements.filter(x=>x!==req)})}/>{requirementTitles[req]}</label>)}</div></div>
    <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-5"><button type="button" className={secondary} disabled={busy} onClick={()=>setEditing(null)}>Cancel</button><button type="button" className={primary} disabled={busy} onClick={()=>void submit()}><Check className="h-4 w-4"/>{busy?'Saving…':'Save to My Meals'}</button></div>
   </section>:<>
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
     <label className="flex min-w-[190px] flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3"><Search className="h-4 w-4 text-slate-400"/><input className="w-full py-3 text-sm outline-none" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search saved meals" aria-label="Search My Meals"/></label>
     <FormSelect className={`${field} !w-auto`} aria-label="Filter meals by category" value={slot} onChange={e=>setSlot(e.target.value)}><option value="all">All meal types</option>{MEAL_SLOTS.map(s=><option key={s} value={s}>{mealSlotTitle[s]}</option>)}</FormSelect>
     <span className="px-2 text-xs font-medium text-slate-500">{library.recipes.length} saved</span>
    </div>
    {visible.length?<div className="grid gap-4 md:grid-cols-2">{visible.map(recipe=><article key={recipe.id} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
     <div className="flex items-start justify-between gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800"><UtensilsCrossed className="h-5 w-5"/></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{mealSlotTitle[recipe.slot]}</span></div>
     <div><h3 className="text-lg font-bold text-slate-950">{recipe.name}</h3><p className="mt-1 text-xs text-slate-500">{recipe.ingredients.length} {recipe.ingredients.length===1?'ingredient':'ingredients'} · {recipe.serves} {recipe.serves===1?'serving':'servings'}{recipe.portionMode==='per-person'?' · Per-person quantities':''}</p></div>
     <p className="min-h-10 text-sm leading-5 text-slate-600">{recipe.ingredients.map(i=>i.foodName).join(' · ')||'No ingredients'}</p>
     <div className="mt-auto flex gap-2 border-t border-slate-100 pt-4"><button type="button" className={`${secondary} flex-1`} onClick={()=>{setEditing(structuredClone(recipe));setError('');}}>Edit recipe</button><button type="button" className={secondary} aria-label={`Delete ${recipe.name}`} title="Delete saved recipe" disabled={busy} onClick={()=>void remove(recipe)}><Trash2 className="h-4 w-4"/></button></div>
    </article>)}</div>:<div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><ChefHat className="mx-auto h-9 w-9 text-slate-300"/><h3 className="mt-3 text-lg font-bold text-slate-950">{library.recipes.length?'No matching meals':'Your recipe library is empty'}</h3><p className="mx-auto mt-2 max-w-md text-sm text-slate-500">{library.recipes.length?'Try a different search or category.':'Create a recipe here or save a meal from your next trip. Your recipes will be available when assigning meals in the itinerary.'}</p>{!library.recipes.length&&<button type="button" className={`${primary} mt-5`} onClick={()=>setEditing(newMeal())}><Plus className="h-4 w-4"/> Create your first meal</button>}</div>}
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3"><div className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-slate-400"/><p className="text-xs text-slate-500">Existing account templates appear here automatically. Old browser recipes can be imported.</p></div>
     <div className="flex flex-wrap gap-2"><button type="button" className={secondary} disabled={busy} onClick={importBrowser}>Import browser recipes</button><input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;if(file.size>300000){setError('File exceeds 300 KB.');return;}await importText(await file.text());}}/><button type="button" className={secondary} disabled={busy} onClick={()=>fileRef.current?.click()}><Upload className="h-4 w-4"/> Import JSON</button><button type="button" className={secondary} onClick={exportMeals}><Download className="h-4 w-4"/> Export</button></div>
    </div>
   </>}
 </div>;
}



