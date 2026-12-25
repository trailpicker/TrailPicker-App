"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Copy, CopyCheck, Plus, Save, Share2, ChevronDown, LayoutTemplate } from "lucide-react";
import BuildSettings from "@/components/builder/BuildSettings";
import BuildDataTools from "@/components/builder/BuildDataTools";
import { useRouter } from "next/navigation";
import { useWorkspace } from "./workspace/WorkspaceContext";
import { getSaveStatus } from "@/lib/build-save-status";
import { duplicateBuild, setBuildVisibility } from "@/lib/tracked-build-actions";

type Props = {
  buildId: string;
  buildName: string;
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
  activeTab: "gear" | "trip";
  gpxDays: { id: string; date: Date | string }[];
};

const btnClass =
  "flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:border-gray-400 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50";

export default function ShareBar({ buildId, buildName, isPublic, createdAt, updatedAt, activeTab, gpxDays }: Props) {
  const [copied, setCopied] = useState(false);
  const workspace = useWorkspace();
  const router = useRouter();
  const [panel, setPanel] = useState<"share" | "tools" | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const shareTrigger = useRef<HTMLButtonElement>(null);
  const toolsTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!panel) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setPanel(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || root.current?.querySelector("dialog[open], [role=menu]")) return;
      setPanel(null);
      (panel === "share" ? shareTrigger : toolsTrigger).current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [panel]);
  function classic() {
    const status = getSaveStatus(buildId);
    if (status.state !== "saved" || document.querySelector('[data-route-unsaved="true"]')) {
      if (!window.confirm("Leave the experimental workspace? Unsaved changes may be lost.")) return;
    }
    window.location.assign(`/build/${encodeURIComponent(buildId)}${workspace?.active === "gear" ? "" : "?tab=trip"}`);
  }
  function changeVisibility(next: boolean) {
    if (pending || next === isPublic) return;
    setError("");
    startTransition(async () => {
      try { await setBuildVisibility(buildId, next); router.refresh(); }
      catch { setError("Could not save visibility. Please try again."); }
    });
  }
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/build/${buildId}` : `/build/${buildId}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // The URL remains selectable if clipboard permission is blocked.
    }
  }

  const tools = <>
      <BuildDataTools
        buildId={buildId}
        buildName={buildName}
        createdAt={createdAt}
        updatedAt={updatedAt}
        activeTab={activeTab}
        gpxDays={gpxDays}
        buttonClassName={btnClass}
      />

      <BuildSettings buildId={buildId} buildName={buildName} isPublic={isPublic} buttonClassName={btnClass} />

      <form action={duplicateBuild}>
        <input type="hidden" name="buildId" value={buildId} />
        <button type="submit" className={btnClass}>
          <Save className="h-4 w-4" aria-hidden="true" />
          Save As
        </button>
      </form>

      <Link href="/build" className={btnClass}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        New Build
      </Link>
  </>;
  if (workspace) return (
    <div ref={root} className="tp-header-actions">
      <button ref={shareTrigger} type="button" className="tp-control" aria-expanded={panel === "share"} aria-controls="tp-share-panel" onClick={() => setPanel(v => v === "share" ? null : "share")}><Share2 className="h-4 w-4"/> Share</button>
      <button ref={toolsTrigger} type="button" className="tp-control" aria-expanded={panel === "tools"} aria-controls="tp-tools-panel" onClick={() => setPanel(v => v === "tools" ? null : "tools")}>Build tools <ChevronDown className="h-4 w-4"/></button>
      <section id="tp-share-panel" className="tp-header-popover tp-share-panel" hidden={panel !== "share"} aria-label="Share trip">
        <h2 className="text-sm font-semibold text-gray-950">Share trip</h2>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1" role="group" aria-label="Build visibility">
          {([false, true] as const).map(value => <button key={String(value)} type="button" disabled={pending} aria-pressed={isPublic === value} onClick={() => changeVisibility(value)} className={`rounded-md px-3 py-2 text-sm font-medium ${isPublic === value ? "bg-white text-green-900 shadow-sm" : "text-gray-600"}`}>{value ? "Public" : "Private"}</button>)}
        </div>
        <p className="text-xs text-gray-500">{isPublic ? "Anyone with the link can view this build. Only you can edit it." : "Only you can view and edit this build."}</p>
        <p className="text-xs text-gray-500">Public sharing includes gear, trip dates, location and itinerary notes.</p>
        <label htmlFor="tp-trip-link" className="text-xs font-semibold text-gray-700">Trip link</label>
        <div className="flex gap-2"><input id="tp-trip-link" readOnly value={shareUrl} onFocus={e => e.currentTarget.select()} className="min-w-0 flex-1 rounded-md border border-gray-200 bg-gray-50 px-2 text-sm"/><button type="button" className="tp-control" onClick={copyLink}>{copied ? <CopyCheck className="h-4 w-4"/> : <Copy className="h-4 w-4"/>}{copied ? "Copied" : "Copy link"}</button></div>
        {pending && <p role="status" className="text-xs text-gray-500">Saving…</p>}
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      </section>
      <section id="tp-tools-panel" className="tp-header-popover tp-tools-panel" hidden={panel !== "tools"} aria-label="Build tools">
        {tools}
        <button type="button" className={btnClass} onClick={classic}><LayoutTemplate className="h-4 w-4"/>Classic layout</button>
      </section>
    </div>
  );
  return (
    <div className="flex flex-wrap items-center gap-2.5 px-5 py-4">
      <div className="flex min-w-[280px] max-md:min-w-0 max-md:basis-full flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 shadow-inner shadow-gray-100/70">
        <button
          type="button"
          onClick={copyLink}
          title={isPublic ? "Copy public link" : "Copy private link"}
          className="shrink-0 rounded-md p-1 text-gray-400 transition hover:bg-white hover:text-green-800"
        >
          {copied ? <CopyCheck className="h-4 w-4 text-green-700" /> : <Copy className="h-4 w-4" />}
        </button>
        <input
          readOnly
          value={shareUrl}
          onFocus={(event) => event.currentTarget.select()}
          className="w-full max-md:min-w-0 truncate bg-transparent text-sm text-gray-700 outline-none"
        />
        <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${isPublic ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-600"}`}>
          {isPublic ? "Public" : "Private"}
        </span>
      </div>

      {tools}
    </div>
  );
}


