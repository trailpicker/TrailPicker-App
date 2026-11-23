"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Save } from "lucide-react";
import { readPrivateResources } from "@/lib/trip-resources";
import { saveTripWaterSettings } from "@/lib/tracked-build-actions";

/** The route's water-rate setting is stored with route resources, not in FoodPlan.water. */
export default function WaterRateSettings({ buildId, logistics }: { buildId: string; logistics: unknown }) {
  const router = useRouter();
  const stored = readPrivateResources(logistics).settings;
  const signature = JSON.stringify(stored);
  const [settings, setSettings] = useState(stored);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    if (!dirty) queueMicrotask(() => {
      if (!cancelled) setSettings(readPrivateResources(logistics).settings);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  async function save() {
    if (!dirty || saving) return;
    setSaving(true); setError("");
    try {
      const form = new FormData();
      form.set("buildId", buildId);
      form.set("waterSettings", JSON.stringify(settings));
      await saveTripWaterSettings(form);
      setDirty(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save water usage settings.");
    } finally { setSaving(false); }
  }
  return <div className="rounded-lg border border-gray-200 bg-gray-50/60 p-3 sm:p-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <label className="block max-w-xs flex-1 space-y-1 text-xs font-semibold text-gray-800">
        Hiking water estimate (L/hour/person)
        <input type="number" min="0.1" max="2" step="0.1" inputMode="decimal"
          className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-green-700 focus:outline-none"
          value={settings.rateLph} onChange={event=>{
            const value=Number(event.target.value);
            if (!event.target.value.trim() || !Number.isFinite(value)) return;
            setSettings(s=>({...s,rateLph:Math.max(0.1,Math.min(2,value))}));
            setDirty(true);setError("");
          }}/>
      </label>
      {dirty?<button type="button" disabled={saving} onClick={save} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-green-900 px-3 py-2 text-xs font-semibold text-white hover:bg-green-800 disabled:opacity-50"><Save className="h-3.5 w-3.5"/>{saving?"Saving…":"Save route rate"}</button>:
        <span className="inline-flex items-center gap-1 text-xs text-gray-500"><Check className="h-3.5 w-3.5"/>Route setting saved</span>}
    </div>
    <p className="mt-2 text-xs text-gray-500">Used with hiking duration and the trip&apos;s participant count. This route setting saves separately from the Consumables plan.</p>
    {error&&<p role="alert" className="mt-2 text-xs text-amber-800">{error}</p>}
  </div>;
}

