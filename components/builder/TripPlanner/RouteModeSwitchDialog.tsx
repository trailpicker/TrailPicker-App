"use client";

import { useEffect, useId, useRef } from "react";
import { AlertTriangle, Check, Info, LoaderCircle, X } from "lucide-react";

export default function RouteModeSwitchDialog({busy, routing, outdated, error, onCancel, onDiscard, onSave}: {
  busy: boolean; routing: boolean; outdated: boolean; error: string;
  onCancel: () => void; onDiscard: () => void; onSave: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const title = useId();
  const description = useId();
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const previouslyFocused = document.activeElement;
    node.showModal();
    cancel.current?.focus();
    return () => {
      if (node.open) node.close();
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus();
    };
  }, []);

  return <dialog ref={dialog} aria-labelledby={title} aria-describedby={description}
    onCancel={event=>{event.preventDefault();if(!busy)onCancel();}}
    className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[480px] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-gray-950/45 backdrop:backdrop-blur-[1px]">
    <div className="p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><AlertTriangle className="h-5 w-5" aria-hidden="true"/></div>
        <button type="button" aria-label="Close dialog" disabled={busy} onClick={onCancel} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40"><X className="h-4 w-4" aria-hidden="true"/></button>
      </div>
      <h2 id={title} className="mt-4 text-lg font-bold tracking-tight text-gray-950 sm:text-xl">Unsaved route changes</h2>
      <p id={description} className="mt-2 text-sm leading-6 text-gray-600">You have unsaved changes to your route. Save or discard them before switching to Consumables.</p>
      <div className="mt-4 flex items-start gap-2.5 rounded-lg bg-gray-50 p-3 text-xs leading-5 text-gray-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden="true"/>
        <p>Consumables uses your saved itinerary to calculate supply balances and event locations.</p>
      </div>
      {outdated&&<p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">The saved route changed elsewhere. Discard this draft to use the latest saved route, or cancel to review your changes.</p>}
      {error&&<p role="alert" className="mt-3 break-words rounded-lg bg-red-50 p-3 text-xs leading-5 text-red-800">{error}</p>}
      {routing&&!busy&&!outdated&&<p role="status" className="mt-3 flex items-center gap-2 text-xs text-gray-600"><LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true"/> Finishing trail routing before saving…</p>}
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 pt-4" aria-busy={busy}>
        <button ref={cancel} type="button" disabled={busy} onClick={onCancel} className="mr-auto rounded-lg px-3 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40">Cancel</button>
        <button type="button" disabled={busy} onClick={onDiscard} className="rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40">Discard changes</button>
        <button type="button" disabled={busy||routing||outdated} onClick={onSave} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-green-900 px-3 py-2.5 text-sm font-semibold text-white hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:cursor-not-allowed disabled:opacity-50">
          {busy?<LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true"/>:<Check className="h-4 w-4" aria-hidden="true"/>}{busy?"Saving…":"Save & switch"}
        </button>
      </div>
    </div>
  </dialog>;
}

