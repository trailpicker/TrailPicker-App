'use client';

import {useEffect,useId,useRef,useState,type MouseEvent} from 'react';
import Link from 'next/link';
import {BookOpen,Search,UtensilsCrossed,X} from 'lucide-react';
import {mealSlotTitle,type MealRecipe} from '@/lib/meal-planning';

export default function MyMealsTripPicker({recipes,dayLabel,onSelect,onClose}:{recipes:MealRecipe[];dayLabel:string;onSelect:(recipe:MealRecipe)=>void;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const titleId=useId();
 const [query,setQuery]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{const node=dialog.current;node?.showModal();return()=>{if(node?.open)node.close();};},[]);
 const filtered=recipes.filter(r=>`${r.name} ${r.ingredients.map(i=>i.foodName).join(' ')}`.toLowerCase().includes(query.toLowerCase()));
 const backdrop=(event:MouseEvent<HTMLDialogElement>)=>{if(busy)return;const rect=event.currentTarget.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)onClose();};
 return <dialog ref={dialog} aria-labelledby={titleId} onCancel={e=>{e.preventDefault();if(!busy)onClose();}} onClick={backdrop} className="m-auto w-[calc(100%-2rem)] max-w-lg max-h-[85dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/40">
  <div className="space-y-4 p-5">
   <div className="flex items-start justify-between gap-4"><div><h3 id={titleId} className="flex items-center gap-2 text-lg font-bold text-slate-900"><UtensilsCrossed className="h-5 w-5 text-green-900"/> Add from My Meals</h3><p className="mt-1 text-sm text-slate-500">{dayLabel} · Copy a saved recipe into this trip.</p></div><button type="button" aria-label="Close My Meals" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" onClick={onClose}><X className="h-4 w-4"/></button></div>
   <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3"><Search className="h-4 w-4 text-slate-400"/><input autoFocus className="w-full py-3 text-sm outline-none" placeholder="Search recipes or ingredients" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <div className="max-h-[50vh] space-y-2 overflow-y-auto">{filtered.map(recipe=><button type="button" disabled={busy} key={recipe.id} onClick={()=>{setBusy(true);onSelect(recipe);onClose();}} className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-green-400 hover:bg-green-50 disabled:opacity-40">
    <div className="min-w-0"><p className="text-sm font-semibold text-slate-900">{recipe.name}</p><p className="mt-1 truncate text-xs text-slate-500">{recipe.ingredients.map(i=>i.foodName).join(' · ')}</p></div><span className="shrink-0 text-xs font-medium text-slate-500">{mealSlotTitle[recipe.slot]}</span>
   </button>)}{!filtered.length&&<div className="py-8 text-center"><BookOpen className="mx-auto h-7 w-7 text-slate-300"/><p className="mt-2 text-sm text-slate-500">{recipes.length?'No matches':'No saved meals yet.'}</p></div>}</div>
   <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3"><span className="text-xs text-slate-500">New ingredients have zero packed stock until you add supplies.</span><Link href="/profile/meals" className="shrink-0 text-xs font-semibold text-green-900 hover:underline">Manage My Meals</Link></div>
  </div>
 </dialog>;
}

