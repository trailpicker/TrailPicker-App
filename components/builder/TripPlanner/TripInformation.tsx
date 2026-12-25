"use client";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, NotebookPen, Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import PlannerDialog, { plannerDialogHeader, plannerDialogClose } from "@/components/ui/PlannerDialog";
import { tripNotesText } from "@/lib/trip-planner";
import { saveTripLogistics } from "@/lib/tracked-build-actions";
import {useWorkspace} from "../workspace/WorkspaceContext";
import { BookingList } from "./PermitReservationManager";

export default function TripInformation({buildId,value,editToken}:{buildId:string;value:unknown;editToken?:string}) {
  const router=useRouter(), titleId=useId();
  const workspace=useWorkspace();
  const [open,setOpen]=useState(Boolean(workspace));
  const [draft,setDraft]=useState<string|null>(null);
  const [viewing,setViewing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [token,setToken]=useState(editToken);
  const initial=()=>tripNotesText(value);
  const [notes,setNotes]=useState(initial);
  const signature=initial();
  const previewRef=useRef<HTMLParagraphElement>(null);
  const [truncated,setTruncated]=useState(false);

  const synced=useRef({signature,editToken});
  useEffect(()=>{if(draft===null&&!busy&&(synced.current.signature!==signature||synced.current.editToken!==editToken)){
    synced.current={signature,editToken};setNotes(signature);setToken(editToken);
  }},[signature,editToken,draft,busy]);
  useEffect(()=>{
    const preview=previewRef.current;
    if(!open||!notes||!preview){setTruncated(false);return;}
    const measure=()=>setTruncated(preview.scrollHeight>preview.clientHeight+1);
    measure();
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;
    observer?.observe(preview);
    window.addEventListener("resize",measure);
    // Font loading can change wrapping without changing the clamped box height.
    document.fonts?.addEventListener("loadingdone",measure);
    return ()=>{observer?.disconnect();window.removeEventListener("resize",measure);document.fonts?.removeEventListener("loadingdone",measure);};
  },[open,notes]);

  function editNotes(){setViewing(false);setDraft(notes);setError("");}
  function closeNotes(){if(!busy){setViewing(false);setDraft(null);}}
  async function save(){
    if(draft===null||busy)return;
    setBusy(true);setError("");
    try{
      const f=new FormData();f.set("buildId",buildId);f.set("scope","notes");f.set("notes",draft);if(token)f.set("expectedEditToken",token);
      const result=await saveTripLogistics(f);setToken(result.editToken);setNotes(draft.trim());setDraft(null);router.refresh();
    }catch(e){setError(e instanceof Error?e.message:"Could not save notes.");}finally{setBusy(false);}
  }

  return <section id="trip-information" className="mb-4 min-w-0" aria-label="Trip information">
    <button type="button" onClick={()=>setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 rounded-lg px-1 pb-3 pt-1 text-left text-lg font-bold leading-6 text-gray-950 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-green-700 sm:px-2">
      <ChevronDown className={`h-5 w-5 shrink-0 text-gray-600 transition-transform ${open?"":"-rotate-90"}`} aria-hidden="true"/>Trip information
    </button>
    {open&&<div className="px-1 sm:px-2"><div className="min-w-0 rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-start gap-2.5 px-3 py-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-600 text-white"><NotebookPen className="h-4 w-4" aria-hidden="true"/></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-gray-900">Trip notes</h3>
          <p ref={previewRef} className="mt-0.5 line-clamp-3 max-h-[3.75rem] whitespace-pre-wrap break-words text-xs leading-5 text-gray-500 [overflow-wrap:anywhere]">{notes||"No notes added"}</p>
          {truncated&&<button type="button" onClick={()=>setViewing(true)} className="mt-1 rounded text-xs font-medium text-green-800 hover:underline focus-visible:outline-2 focus-visible:outline-green-700">View notes</button>}
        </div>
        <button type="button" className="shrink-0 rounded-lg border border-gray-200 p-2 text-gray-600 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-green-700" aria-label="Edit trip notes" onClick={editNotes}><Pencil className="h-4 w-4" aria-hidden="true"/></button>
      </div>
      <BookingList/>
    </div></div>}
    {(viewing||draft!==null)&&<PlannerDialog labelledBy={titleId} onDismiss={closeNotes}>
      <header className={plannerDialogHeader}><h3 id={titleId} className="font-semibold text-gray-950">Trip notes</h3><button type="button" className={plannerDialogClose} aria-label="Close" disabled={busy} onClick={closeNotes}><X className="h-4 w-4"/></button></header>
      <div className="min-w-0 space-y-2 p-5">
        {viewing?<p className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-700 [overflow-wrap:anywhere]">{notes}</p>:<textarea aria-label="Trip notes" rows={6} maxLength={5000} className="w-full resize-y rounded-lg border border-gray-200 p-3 text-sm" value={draft??""} onChange={e=>setDraft(e.target.value)}/>}
        {!viewing&&(draft?.trim().length??0)>5000&&<p role="alert" className="text-xs text-red-700">Shorten the combined notes to 5,000 characters before saving. Your existing notes are unchanged until you save.</p>}<p className="text-xs text-gray-500">Private when sharing.</p>{error&&!viewing&&<p role="alert" className="text-xs text-red-700">{error}</p>}
      </div>
      <footer className="flex justify-end gap-3 border-t border-gray-100 p-4">
        {viewing?<><button type="button" onClick={closeNotes} className="text-sm text-gray-600">Close</button><button type="button" onClick={editNotes} className="rounded-lg bg-green-900 px-4 py-2 text-sm font-semibold text-white">Edit notes</button></>:<><button type="button" disabled={busy} onClick={closeNotes} className="text-sm text-gray-600">Cancel</button><button type="button" disabled={busy||(draft?.trim().length??0)>5000} onClick={()=>void save()} className="rounded-lg bg-green-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy?"Saving…":"Save changes"}</button></>}
      </footer>
    </PlannerDialog>}
  </section>;
}




