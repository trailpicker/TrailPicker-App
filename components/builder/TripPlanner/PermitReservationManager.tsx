"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import {createPortal} from "react-dom";
import {useWorkspace} from "../workspace/WorkspaceContext";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Pencil, Plus, Ticket, Trash2, X } from "lucide-react";
import PlannerDialog, { plannerDialogHeader, plannerDialogClose } from "@/components/ui/PlannerDialog";
import DateRangePicker from "@/components/build/DateRangePicker";
import StopSelectPicker from "./StopSelectPicker";
import { saveTripBooking } from "@/lib/tracked-build-actions";
import { readArrangements, type TripArrangement, type ArrangementCategory, type ArrangementStatus } from "@/lib/trip-arrangements";
import { readPrivateResources, type CampBooking, type BookingStatus } from "@/lib/trip-resources";
import { bookingDateMismatch } from "@/lib/itinerary-bookings";
import type { PlannerDay, Waypoint } from "@/lib/trip-planner";

const field = "w-full min-h-10 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-700/10";
const label = "block space-y-1.5 text-xs font-medium text-gray-700";
const btn = "inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50";
const statuses = [{value:"not_required",label:"Not required"},{value:"planned",label:"Planned"},{value:"pending",label:"Pending"},{value:"confirmed",label:"Confirmed"}];
const types = [{value:"permit",label:"Permit"},{value:"campsite",label:"Campsite"},{value:"hut",label:"Accommodation"},{value:"transportation",label:"Transportation"},{value:"rental",label:"Equipment rental"},{value:"other",label:"Other"}];
const date = (v: Date|string|undefined) => v ? new Date(v).toISOString().slice(0,10) : "";
const statusText = (v: string) => statuses.find(s=>s.value===v)?.label ?? "Planned";
const typeText = (a:TripArrangement) => types.find(t=>t.value===(a.kind==="permit"?"permit":a.category))?.label ?? "Other";
const campStatus = (v:BookingStatus):ArrangementStatus => v==="confirmed"?"confirmed":v==="not_required"?"not_required":v==="requested"?"pending":"planned";
const fromCamp = (b:CampBooking):TripArrangement => ({id:b.id,kind:"reservation",category:"campsite",name:b.campground,status:campStatus(b.status),startDate:b.arrival,endDate:b.departure,provider:b.provider,confirmation:b.confirmation,bookingUrl:b.bookingUrl??"",notes:b.notes,dayId:b.dayId,waypointId:b.waypointId});
const toCampStatus = (v:ArrangementStatus):BookingStatus => v==="confirmed"?"confirmed":v==="not_required"?"not_required":v==="pending"?"requested":"to_book";
type Row = { source:"camp"|"arrangement"; entry:TripArrangement };
type Context = { rows:Row[]; points:readonly Waypoint[]; days:PlannerDay[]; disabled:boolean; open:(stop?:Waypoint,row?:Row)=>void; };
const BookingContext=createContext<Context|null>(null);

export function BookingProvider({buildId,value,days,points,editToken,disabled,children}:{buildId:string;value:unknown;days:PlannerDay[];points:readonly Waypoint[];editToken?:string;disabled:boolean;children:ReactNode}) {
 const workspace=useWorkspace();
 const router=useRouter(); const titleId=useId();
 const readRows=():Row[]=>[...readArrangements(value).map(entry=>({source:"arrangement" as const,entry})),...readPrivateResources(value).bookings.map(b=>({source:"camp" as const,entry:fromCamp(b)}))];
 const [rows,setRows]=useState(readRows); const [token,setToken]=useState(editToken);
 const [draft,setDraft]=useState<TripArrangement|null>(null); const [selected,setSelected]=useState<Row|null>(null);
 const [details,setDetails]=useState(false); const [busy,setBusy]=useState(false); const [error,setError]=useState("");
 const signature=JSON.stringify(readRows());
 const synced=useRef({signature,editToken});
 useEffect(()=>{
   if(!draft&&!busy&&(synced.current.signature!==signature||synced.current.editToken!==editToken)){
     synced.current={signature,editToken};setRows(JSON.parse(signature) as Row[]);setToken(editToken);
   }
 },[signature,editToken,draft,busy]); // apply deferred refresh after closing; never replace an open draft
 function open(stop?:Waypoint,row?:Row){
   if(disabled||busy)return;
   const i=days.findIndex(d=>d.id===stop?.dayId); const category:ArrangementCategory=stop?.kind==="camp"?"campsite":"other";
   setSelected(row??null);setDetails(false);setError("");
   setDraft(row ? {...row.entry,waypointId:stop?.id??"",dayId:stop?.dayId??"",status:row.entry.status==="cancelled"?"planned":row.entry.status} : {id:"",kind:stop?.kind==="trailhead"?"permit":"reservation",category,name:stop?.kind==="camp"?stop.name:"",status:"planned",startDate:date(i>=0?days[i].date:!stop?days[0]?.date:undefined),endDate:date(i>=0?(stop?.kind==="camp"?days[i+1]?.date:days[i].date):!stop?days.at(-1)?.date:undefined),provider:"",confirmation:"",bookingUrl:"",notes:"",dayId:stop?.dayId??"",waypointId:stop?.id??""});
 }
 function close(){if(!busy){setDraft(null);setSelected(null);setError("");}}
 function update<K extends keyof TripArrangement>(k:K,v:TripArrangement[K]){setDraft(d=>d?{...d,[k]:v}:d);setError("");}
 async function save(operation:"upsert"|"delete"){
   if(!draft||busy||disabled)return;
   if(operation==="delete"&&!window.confirm("Remove this permit or reservation?"))return;
   if(operation==="upsert"&&!draft.name.trim()){setError("Enter a name.");return;}
   const id=draft.id||crypto.randomUUID(); const source=selected?.source??"arrangement";
   const entry={...draft,id,name:draft.name.trim()};
   const payload=source==="camp"?{id,waypointId:entry.waypointId??"",dayId:entry.dayId,campground:entry.name,status:toCampStatus(entry.status),arrival:entry.startDate,departure:entry.endDate,provider:entry.provider,confirmation:entry.confirmation,bookingUrl:entry.bookingUrl,notes:entry.notes}:entry;
   setBusy(true);setError("");
   try{const f=new FormData();f.set("buildId",buildId);f.set("operation",operation);f.set("source",source);f.set("booking",JSON.stringify(payload));if(token)f.set("expectedEditToken",token);
    const result=await saveTripBooking(f);setToken(result.editToken);setRows([...result.arrangements.map(entry=>({source:"arrangement" as const,entry})),...result.bookings.map(b=>({source:"camp" as const,entry:fromCamp(b)}))]);setDraft(null);setSelected(null);router.refresh();
   }catch(e){setError(e instanceof Error?e.message:"Could not save entry.");}finally{setBusy(false);}
 }
 const stop=draft?.waypointId?points.find(p=>p.id===draft.waypointId):undefined;
 const dialog=draft?<PlannerDialog labelledBy={titleId} onDismiss={close} size="lg"><header className={plannerDialogHeader}><div><h3 id={titleId} className="text-base font-bold text-gray-950">{selected?"Edit":"Add"} {draft.kind==="permit"?"permit":"reservation"}</h3><p className="mt-1 text-xs text-gray-500">{stop?.name??"Trip-wide"}</p></div><button type="button" disabled={busy} onClick={close} className={plannerDialogClose} aria-label="Close"><X className="h-4 w-4"/></button></header>
 <div className="space-y-4 p-5">
 <StopSelectPicker label="Type" value={draft.kind==="permit"?"permit":draft.category} disabled={busy||selected?.source==="camp"} options={types} onChange={v=>setDraft(d=>d?{...d,kind:v==="permit"?"permit":"reservation",category:(v==="permit"?"other":v) as ArrangementCategory}:d)}/>
 <label className={label}>Name<input className={field} value={draft.name} maxLength={200} onChange={e=>update("name",e.target.value)} placeholder={draft.kind==="permit"?"Permit name":"Reservation name"}/></label>
 <StopSelectPicker label="Status" value={draft.status} disabled={busy} options={statuses} onChange={v=>update("status",v as ArrangementStatus)}/>
 {draft.status!=="not_required"&&<><div className={label}>{draft.kind==="permit"?"Validity dates":"Booking dates"}<div className="rounded-lg border border-gray-200 px-3 py-1.5"><DateRangePicker startName="bookingStartDate" endName="bookingEndDate" startValue={draft.startDate} endValue={draft.endDate} allowPast disabled={busy} label="Booking dates" onChange={(startDate,endDate)=>setDraft(d=>d?{...d,startDate,endDate}:d)}/></div></div>
 {draft.status==="confirmed"&&<label className={label}>Confirmation number (optional)<input className={field} value={draft.confirmation} maxLength={120} onChange={e=>update("confirmation",e.target.value)}/></label>}
 <button type="button" className="flex w-full items-center justify-between border-t border-gray-100 pt-3 text-sm font-medium text-gray-700" onClick={()=>setDetails(!details)} aria-expanded={details}>More options<ChevronDown className={`h-4 w-4 ${details?"rotate-180":""}`}/></button>
 {details&&<div className="space-y-3"><label className={label}>Provider<input className={field} value={draft.provider} maxLength={150} onChange={e=>update("provider",e.target.value)}/></label>{draft.status!=="confirmed"&&<label className={label}>Confirmation number<input className={field} value={draft.confirmation} maxLength={120} onChange={e=>update("confirmation",e.target.value)}/></label>}<label className={label}>Booking website<input className={field} type="url" value={draft.bookingUrl} maxLength={500} onChange={e=>update("bookingUrl",e.target.value)} placeholder="https://"/></label><label className={label}>Notes<textarea className={field} rows={3} value={draft.notes} maxLength={750} onChange={e=>update("notes",e.target.value)}/></label></div>}</>}
 <p className="text-xs text-gray-500">Private when sharing. This records your plans; it does not book or verify a permit.</p>{error&&<p role="alert" className="text-xs text-red-700">{error}</p>}</div>
 <footer className="flex items-center justify-between gap-2 border-t border-gray-100 p-4"><div>{selected&&<button className="flex items-center gap-1 text-xs font-medium text-red-700" type="button" disabled={busy||disabled} onClick={()=>void save("delete")}><Trash2 className="h-4 w-4"/> Remove</button>}</div><div className="flex gap-2"><button type="button" className={btn} disabled={busy} onClick={close}>Cancel</button><button type="button" className="flex items-center gap-1.5 rounded-lg bg-green-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy||disabled||!draft.name.trim()} onClick={()=>void save("upsert")}><Check className="h-4 w-4"/>{busy?"Saving…":"Save entry"}</button></div></footer></PlannerDialog>:null;
 return <BookingContext.Provider value={{rows,points,days,disabled:disabled||busy,open}}>{children}
 {dialog&&(workspace?createPortal(dialog,document.body):dialog)}
 </BookingContext.Provider>;
}
function scoped(ctx:Context, stop?:Waypoint){return ctx.rows.filter(r=>stop?r.entry.waypointId===stop.id:!r.entry.waypointId||!ctx.points.some(p=>p.id===r.entry.waypointId));}
function review(ctx:Context,r:Row,stop?:Waypoint){return r.entry.status!=="not_required"&&r.entry.status!=="cancelled"&&bookingDateMismatch(r.entry,date(ctx.days.find(d=>d.id===stop?.dayId)?.date),date(ctx.days[0]?.date),date(ctx.days.at(-1)?.date),Boolean(stop||r.entry.waypointId));}
export function useHasStopBooking(stopId:string){const ctx=useContext(BookingContext);return Boolean(ctx?.rows.some(r=>r.entry.waypointId===stopId));}
export function BookingSummary({stop}:{stop:Waypoint}){const ctx=useContext(BookingContext);if(!ctx)return null;const rows=scoped(ctx,stop);return rows.length?<span className="mt-1 flex min-w-0 items-center gap-1 text-xs font-medium text-gray-600"><Ticket className="h-3.5 w-3.5 shrink-0"/><span className="truncate">{rows.map(r=>`${typeText(r.entry)} · ${statusText(r.entry.status)}`).join(" · ")}{rows.some(r=>review(ctx,r,stop))?" · Review dates":""}</span></span>:null;}
export function BookingList({stop}:{stop?:Waypoint}){const ctx=useContext(BookingContext);if(!ctx)return null;const rows=scoped(ctx,stop);
 if(!stop)return <div data-permit-reservations>
  {rows.map(r=><div key={`${r.source}:${r.entry.id}`} className="flex min-w-0 items-center gap-2.5 border-t border-gray-100 px-3 py-2.5">
   <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-600 text-white"><Ticket className="h-4 w-4" aria-hidden="true"/></span>
   <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold text-gray-900">{r.entry.name}</p><p className="text-xs text-gray-500">{typeText(r.entry)}{r.entry.startDate?` · ${r.entry.startDate}${r.entry.endDate&&r.entry.endDate!==r.entry.startDate?` – ${r.entry.endDate}`:""}`:""}</p>{review(ctx,r)&&<p className="text-xs text-amber-800">Review booking dates</p>}</div>
   <span className={`shrink-0 text-xs ${r.entry.status==="confirmed"?"text-green-800":"text-gray-600"}`}>{statusText(r.entry.status)}</span>
   <button type="button" aria-label={`Edit ${r.entry.name}`} disabled={ctx.disabled} onClick={()=>ctx.open(undefined,r)} className="shrink-0 rounded-lg border border-gray-200 p-2 text-gray-600 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40"><Pencil className="h-4 w-4" aria-hidden="true"/></button>
  </div>)}
  <div className="border-t border-gray-100 px-3 py-1.5"><button type="button" disabled={ctx.disabled||ctx.rows.filter(r=>r.source==="arrangement").length>=80} onClick={()=>ctx.open()} className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-green-800 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40"><Plus className="h-4 w-4" aria-hidden="true"/> Add permit or reservation</button>{ctx.disabled&&<p className="px-2 pb-1 text-xs text-gray-500">Save route changes before editing bookings.</p>}</div>
 </div>;
 return <div className="space-y-2" data-permit-reservations><div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700"><Ticket className="h-4 w-4"/>Permits &amp; reservations</span></div>{rows.map(r=><button type="button" key={`${r.source}:${r.entry.id}`} disabled={ctx.disabled} onClick={()=>ctx.open(stop,r)} className="flex w-full items-center gap-2 rounded-lg border border-gray-200 bg-white p-2.5 text-left hover:bg-gray-50 disabled:opacity-50"><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-gray-900">{r.entry.name}</span><span className="block text-xs text-gray-500">{typeText(r.entry)}{r.entry.startDate?` · ${r.entry.startDate}${r.entry.endDate&&r.entry.endDate!==r.entry.startDate?` – ${r.entry.endDate}`:""}`:""}</span>{review(ctx,r,stop)&&<span className="block text-xs text-amber-800">Review booking dates</span>}</span><span className={`text-xs ${r.entry.status==="confirmed"?"text-green-800":"text-gray-600"}`}>{statusText(r.entry.status)}</span><Pencil className="h-3.5 w-3.5 shrink-0 text-gray-500"/></button>)}<button type="button" disabled={ctx.disabled||ctx.rows.filter(r=>r.source==="arrangement").length>=80} onClick={()=>ctx.open(stop)} className="inline-flex items-center gap-1 text-xs font-semibold text-green-800 hover:underline disabled:opacity-50"><Plus className="h-4 w-4"/> Add permit or reservation</button>{ctx.disabled&&<p className="text-xs text-gray-500">Save route changes before editing bookings.</p>}</div>;}



