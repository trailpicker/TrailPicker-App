"use client";

import type { WeatherResult } from "./service";
import { abortable } from "./cache";

// Each caller owns its subscription. Switching a waypoint cancels the HTTP
// request only when the last consumer leaves, so another panel can keep using it.
const MAX_ENTRIES = 32;
const FRESH_FOR_MS = 90_000;
const saved = new Map<string, { data: WeatherResult; at: number }>();
type Pending = { controller: AbortController; promise: Promise<WeatherResult>; subscribers: number };
const pending = new Map<string, Pending>();

export async function loadWaypointWeather(url: string, force = false, signal?: AbortSignal): Promise<WeatherResult> {
  signal?.throwIfAborted();
  if (!force) {
    const hit = saved.get(url);
    if (hit && Date.now() - hit.at < (hit.data.deadlineReached || hit.data.forecastStale ? 10_000 : FRESH_FOR_MS)) {
      saved.delete(url); saved.set(url, hit);
      return hit.data;
    }
  }
  let current = pending.get(url);
  if (!current) {
    const controller = new AbortController();
    const work: Pending = { controller, subscribers:0, promise: Promise.resolve().then(async () => {
      const response = await fetch(url, { cache: "no-store", signal: controller.signal });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error || `Forecast unavailable (${response.status}).`);
      }
      const data = await response.json() as WeatherResult;
      controller.signal.throwIfAborted();
      saved.delete(url);
      saved.set(url, { data, at: Date.now() });
      while (saved.size > MAX_ENTRIES) saved.delete(saved.keys().next().value!);
      return data;
    }).finally(() => { if (pending.get(url) === work) pending.delete(url); }) };
    pending.set(url, work); current = work;
  }
  current.subscribers++;
  try { return await abortable(current.promise, signal); }
  finally {
    if (--current.subscribers === 0 && pending.get(url) === current) {
      pending.delete(url); current.controller.abort();
    }
  }
}
