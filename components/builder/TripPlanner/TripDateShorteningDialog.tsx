"use client";
import {useEffect,useId,useRef} from 'react';
import {AlertTriangle,MapPin,Package,Ticket,Utensils,Droplets,Flame,Notebook,ClipboardList,X} from 'lucide-react';
import type {DateImpact} from '@/lib/trip-date-change';

const plural=(n:number,label:string,suffix='s')=>`${n} ${label}${n===1?'':suffix}`;
export default function TripDateShorteningDialog({impact,busy,error,onCancel,onConfirm}:{impact:DateImpact;busy:boolean;error:string;onCancel:()=>void;onConfirm:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),cancel=useRef<HTMLButtonElement>(null),title=useId(),description=useId();
 useEffect(()=>{const node=dialog.current;if(!node)return;const previous=document.activeElement;node.showModal();cancel.current?.focus();return()=>{if(node.open)node.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};},[]);
 const groups=[{title:'Will be unassigned',color:'text-gray-900',rows:[{Icon:MapPin,n:impact.unassigned.stops,label:plural(impact.unassigned.stops,'route stop')},{Icon:Package,n:impact.unassigned.pickups,label:plural(impact.unassigned.pickups,'resupply pickup')},{Icon:Ticket,n:impact.unassigned.reservations,label:plural(impact.unassigned.reservations,'permit or reservation')}]},{title:'Will be removed',color:'text-red-800',rows:[{Icon:Utensils,n:impact.removed.meals,label:plural(impact.removed.meals,'meal assignment')},{Icon:Droplets,n:impact.removed.water,label:plural(impact.removed.water,'water event')},{Icon:Flame,n:impact.removed.fuel,label:`${impact.removed.fuel} fuel ${impact.removed.fuel===1?'entry':'entries'}`},{Icon:Notebook,n:impact.removed.dayDetails,label:`${impact.removed.dayDetails} ${impact.removed.dayDetails===1?'day':'days'} of saved details`},{Icon:ClipboardList,n:impact.removed.other,label:plural(impact.removed.other,'other scheduled record')}]}].filter(g=>g.rows.some(r=>r.n));
 const affected=impact.newDays===0?'All itinerary days':impact.newDays+1===impact.oldDays?`Day ${impact.oldDays}`:`Days ${impact.newDays+1}–${impact.oldDays}`;
 return <dialog ref={dialog} aria-labelledby={title} aria-describedby={description} onCancel={e=>{e.preventDefault();if(!busy)onCancel();}} className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[480px] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-gray-950/45">
  <div className="space-y-4 p-5 sm:p-6">
   <header className="flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><AlertTriangle className="h-5 w-5" aria-hidden="true"/></span><h2 id={title} className="flex-1 text-lg font-bold text-gray-950">Shorten trip?</h2><button type="button" disabled={busy} aria-label="Close dialog" onClick={onCancel} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-40"><X className="h-4 w-4"/></button></header>
   <p id={description} className="text-sm leading-6 text-gray-600">Your trip will change from {impact.oldDays} {impact.oldDays===1?'day':'days'} to {impact.newDays} {impact.newDays===1?'day':'days'}. {affected} will be affected.</p>
   <div className="divide-y divide-gray-200 rounded-lg bg-gray-50 px-4">{groups.map(g=><section key={g.title} className="space-y-2 py-3"><h3 className={`text-sm font-semibold ${g.color}`}>{g.title}</h3>{g.rows.filter(r=>r.n).map(({Icon,label})=><div key={label} className="flex items-center gap-2 text-sm text-gray-700"><Icon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true"/>{label}</div>)}</section>)}</div>
   <p className="text-xs leading-5 text-gray-500">You can move events to other days before shortening your trip. Booking dates and starting inventory will be kept.</p>
   {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
   <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 pt-4"><button ref={cancel} type="button" disabled={busy} onClick={onCancel} className="rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">Cancel</button><button type="button" disabled={busy} onClick={onConfirm} className="rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50">{busy?'Saving…':'Shorten trip'}</button></footer>
  </div>
 </dialog>;
}

