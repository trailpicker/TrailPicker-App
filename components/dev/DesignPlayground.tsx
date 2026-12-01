"use client";

import { useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Droplets, Flag, Flame, Pencil, Plus, Utensils, X } from "lucide-react";
import Select from "@/components/ui/Select";

const palette = [
  ["Primary", "brand", "#14532d"], ["Accent", "brand-accent", "#166534"],
  ["Selected", "selected", "#f0fdf4"], ["Canvas", "canvas", "#f9fafb"],
  ["Surface", "surface", "#ffffff"], ["Border", "border", "#e5e7eb"],
  ["Text", "text", "#111827"], ["Secondary", "text-secondary", "#4b5563"],
  ["Muted", "text-muted", "#6b7280"], ["Water", "water", "#0369a1"],
  ["Fuel", "fuel", "#c2410c"], ["Warning", "warning", "#92400e"],
  ["Danger", "danger", "#b91c1c"], ["Info", "info", "#1d4ed8"],
] as const;
const choices = ["Relaxed", "Steady", "Brisk"] as const;

export default function DesignPlayground() {
  const [pace, setPace] = useState<string>("Steady");
  const [enabled, setEnabled] = useState(true);
  const [day, setDay] = useState("all");
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogTrigger = useRef<HTMLButtonElement>(null);
  const action = (label: string) => setNotice(`${label} selected (preview only).`);
  return (
    <div className="min-h-full bg-[var(--tp-canvas)] text-[var(--tp-text)] text-sm" style={{ fontFamily: "var(--tp-font)" }}>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-8">
        <header className="space-y-2">
          <p className="tp-secondary">Developer workspace · @admin</p>
          <h1 className="tp-heading-page">Design system</h1>
          <p className="text-[var(--tp-text-secondary)] max-w-2xl">Review the shared visual foundation before migrating existing pages. All controls here are demonstrations; they do not modify your trips or account.</p>
        </header>
        <section aria-labelledby="colors" className="space-y-3">
          <h2 id="colors" className="tp-heading-section">Colors</h2>
          <div className="tp-card grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
            {palette.map(([name, token, hex]) => <div key={token} className="min-w-0 space-y-1"><div className="h-12 rounded-lg border border-[var(--tp-border)]" style={{ background: `var(--tp-${token})` }} /><p className="font-medium">{name}</p><p className="tp-meta">{hex}</p><p className="tp-meta break-all">--tp-{token}</p></div>)}
          </div>
        </section>
        <div className="grid gap-6 lg:grid-cols-2">
          <section aria-labelledby="type" className="space-y-3">
            <h2 id="type" className="tp-heading-section">Typography</h2>
            <div className="tp-card space-y-4">
              <div><p className="tp-heading-page">Trip Planner</p><p className="tp-meta">Page title · 30 / 700</p></div>
              <div><p className="tp-heading-section">Route &amp; Itinerary</p><p className="tp-meta">Section · 20 / 600</p></div>
              <div><p className="tp-heading-card">Hiking settings</p><p className="tp-meta">Card · 16 / 600</p></div>
              <div><p className="font-semibold">Saturday, December 5</p><p>Plan your route, stops and supplies.</p><p className="tp-secondary">Secondary label · 12 / 400</p><p className="tp-meta">Metadata · 11 / 400</p></div>
              <div className="border-t border-[var(--tp-border)] pt-3"><p className="tp-stat">25.70 <span className="text-sm font-medium">km</span></p><p className="tp-secondary">Statistic · 32 / 700 · tabular numerals</p></div>
            </div>
          </section>
          <section aria-labelledby="spacing" className="space-y-3">
            <h2 id="spacing" className="tp-heading-section">Spacing &amp; surfaces</h2>
            <div className="tp-card space-y-5">
              <div className="flex flex-wrap items-end gap-4">{[1,2,3,4,5,6,8].map(n => <div key={n} className="flex flex-col items-center gap-2"><div className="rounded-sm bg-[var(--tp-brand)]" style={{width:`var(--tp-space-${n})`,height:`var(--tp-space-${n})`}}/><span className="tp-meta">{n*4}px</span></div>)}</div>
              <div className="grid grid-cols-2 gap-3">
                <div className="border border-[var(--tp-border)] p-3 rounded-[var(--tp-radius-control)]">Control · 8px</div>
                <div className="tp-card">Card · 12px</div>
                <div className="border border-[var(--tp-border)] p-3 rounded-[var(--tp-radius-dialog)] shadow-[var(--tp-shadow-overlay)]">Dialog · 16px</div>
                <div className="tp-card tp-card-interactive">Interactive card</div>
              </div>
            </div>
          </section>
          <section aria-labelledby="buttons" className="space-y-3">
            <h2 id="buttons" className="tp-heading-section">Buttons</h2>
            <div className="tp-card space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="tp-button tp-button-primary" onClick={()=>action("Save")}>Save changes</button>
                <button type="button" className="tp-button tp-button-secondary" onClick={()=>action("Edit")}>Edit details</button>
                <button type="button" className="tp-button tp-button-text" onClick={()=>action("Add event")}><Plus size={16}/> Add event</button>
                <button type="button" className="tp-button tp-button-danger" onClick={()=>action("Remove")}>Remove</button>
                <button type="button" aria-label="Edit example" className="tp-button tp-button-icon" onClick={()=>action("Edit icon")}><Pencil size={16}/></button>
              </div>
              <div className="flex flex-wrap items-center gap-2"><button type="button" className="tp-button tp-button-primary" disabled>Disabled</button><button type="button" className="tp-button tp-button-secondary tp-button-compact" onClick={()=>action("Compact")}>Compact</button><button type="button" disabled aria-busy="true" className="tp-button tp-button-primary"><span className="h-3 w-3 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin"/>Saving…</button></div>
              <p className="tp-secondary" role="status">{notice || "Hover, click or tab through the controls to inspect their states."}</p>
            </div>
          </section>
          <section aria-labelledby="forms" className="space-y-3">
            <h2 id="forms" className="tp-heading-section">Form controls</h2>
            <div className="tp-card space-y-4">
              <label className="block"><span className="tp-label">Stop name</span><input className="tp-input" defaultValue="Oboe Creek"/></label>
              <div className="grid grid-cols-2 gap-3"><label className="block"><span className="tp-label">Duration (min)</span><input className="tp-input tabular-nums" type="number" min={0} defaultValue={15}/></label><Select label="Day" value={day} onChange={setDay} options={[{value:"all",label:"All days"},{value:"one",label:"Day 1"},{value:"two",label:"Day 2"}]}/></div>
              <label className="block"><span className="tp-label">Stop note</span><textarea className="tp-input resize-y" rows={2} placeholder="Optional note"/></label>
              <label className="block"><span className="tp-label">Invalid example</span><input className="tp-input" aria-invalid="true" aria-describedby="dev-input-error" defaultValue="−1"/><span id="dev-input-error" className="mt-1 block text-xs text-[var(--tp-danger)]">Enter a non-negative value.</span></label>
              <label className="flex items-center gap-2"><input type="checkbox" defaultChecked className="size-4 accent-[var(--tp-brand-accent)]"/> Include optional stop</label>
              <label className="flex items-center justify-between gap-3"><span>Automatic estimate</span><input className="tp-switch" type="checkbox" role="switch" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/></label>
              <label className="block"><span className="tp-label">Disabled field</span><input className="tp-input" disabled placeholder="Unavailable"/></label>
            </div>
          </section>
          <section aria-labelledby="selection" className="space-y-3">
            <h2 id="selection" className="tp-heading-section">Selection &amp; disclosures</h2>
            <div className="tp-card space-y-4">
              <fieldset><legend className="tp-label">Hiking pace</legend><div className="flex gap-2">{choices.map(choice=><label className="tp-choice" key={choice}><input type="radio" name="dev-pace" value={choice} checked={pace===choice} onChange={()=>setPace(choice)}/><span className="font-medium text-xs">{choice}</span></label>)}</div></fieldset>
              <details className="tp-disclosure border-t border-[var(--tp-border)]"><summary>Advanced settings <ChevronDown size={16}/></summary><label className="block"><span className="tp-label">Custom pace (km/h)</span><input type="number" className="tp-input" step="0.1" min="0" defaultValue="4"/></label></details>
            </div>
          </section>
          <section aria-labelledby="status" className="space-y-3">
            <h2 id="status" className="tp-heading-section">Status &amp; alerts</h2>
            <div className="tp-card space-y-3">
              <div className="flex flex-wrap items-center gap-4"><span className="inline-flex items-center gap-1 text-[var(--tp-food)]"><Utensils size={15}/> Food</span><span className="inline-flex items-center gap-1 text-[var(--tp-water)]"><Droplets size={15}/> Water</span><span className="inline-flex items-center gap-1 text-[var(--tp-fuel)]"><Flame size={15}/> Fuel</span><span className="rounded-full bg-[var(--tp-selected)] px-2 py-1 text-xs font-medium text-[var(--tp-brand)]">Confirmed</span></div>
              <div className="tp-alert flex items-start gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0"/> <span>Estimated shortage before the next stop.</span></div>
              <div className="tp-alert tp-alert-danger">Could not save changes.</div>
              <div className="tp-alert tp-alert-info">Your changes will update the forecast.</div>
            </div>
          </section>
          <section aria-labelledby="card" className="space-y-3">
            <h2 id="card" className="tp-heading-section">Itinerary card</h2>
            <div className="tp-card tp-card-interactive flex items-center gap-3"><span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--tp-brand-accent)] text-white"><Flag size={16}/></span><div className="min-w-0 flex-1"><p className="font-semibold">Trailhead</p><p className="tp-secondary">0.7 km · Trailhead</p></div><div className="text-right tabular-nums"><p className="font-medium">9:14 AM</p><p className="tp-meta">Est. arrival</p></div><button type="button" aria-label="Edit trailhead preview" className="tp-button tp-button-icon shrink-0" onClick={()=>action("Edit trailhead")}><Pencil size={16}/></button></div>
          </section>
          <section aria-labelledby="dialogs" className="space-y-3">
            <h2 id="dialogs" className="tp-heading-section">Dialog</h2>
            <div className="tp-card space-y-3"><p className="tp-secondary">Native modal, keyboard focus, Escape to close, consistent header and footer.</p><button type="button" ref={dialogTrigger} className="tp-button tp-button-secondary" onClick={()=>dialog.current?.showModal()}>Open example dialog</button></div>
          </section>
        </div>
        <dialog ref={dialog} aria-labelledby="dev-dialog-title" className="tp-dialog" onClose={()=>dialogTrigger.current?.focus()}>
          <div className="flex items-center justify-between gap-3 border-b border-[var(--tp-border)] pb-3"><h2 id="dev-dialog-title" className="tp-heading-card">Edit stop</h2><button type="button" className="tp-button tp-button-icon" aria-label="Close dialog" onClick={()=>dialog.current?.close()}><X size={16}/></button></div>
          <div className="py-4"><label className="block"><span className="tp-label">Stop name</span><input className="tp-input" defaultValue="Oboe Creek"/></label></div>
          <div className="flex justify-end gap-2 border-t border-[var(--tp-border)] pt-3"><button type="button" className="tp-button tp-button-secondary" onClick={()=>dialog.current?.close()}>Cancel</button><button type="button" className="tp-button tp-button-primary" onClick={()=>{action("Dialog save");dialog.current?.close();}}>Save changes</button></div>
        </dialog>
        <footer className="border-t border-[var(--tp-border)] pt-4 tp-secondary">v235 · Reference foundation · No existing page migration</footer>
      </div>
    </div>
  );
}
