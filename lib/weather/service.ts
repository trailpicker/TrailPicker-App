import { engineConfigured, fetchEngine, engineWeather } from "./engine";
import { readBoundedText } from "../request-limits";
import tzlookup from "tz-lookup";
import canada from "./canada.json";
import { WeatherCache, limited, mapWeather } from "./cache";
import { array, obj, text, contains, parseAlerts, dateKey, validDate, modelTimes, modelValue, modelURL } from "./core";
import type { Alert } from "./core";
import { MODELS, allTemperatureTimes, chooseTimes, chooseSummaryTimes, modelPriority, summarizeModel, assessModel, type Schedule, type ModelHour, type ModelDef } from "./model-forecast";

// Verified field values are immutable within a published run, not an assembled
// summary/detail response. Keep metadata/alerts in a separate bounded cache.
const cache = new WeatherCache(128);
const fields = new WeatherCache(8192);
export type WeatherMetrics = { requests: number; failures: number; queueMs: number; upstreamMs: number; hits: number; joins: number; misses: number; skipped: number; metadataMs: number; temperatureMs: number; secondaryMs: number; alertMs: number };
export function weatherMetrics(): WeatherMetrics {
  return { requests:0, failures:0, queueMs:0, upstreamMs:0, hits:0, joins:0, misses:0, skipped:0, metadataMs:0, temperatureMs:0, secondaryMs:0, alertMs:0 };
}
type Context = { signal: AbortSignal; priority: number; metrics: WeatherMetrics };
const access = (ctx: Context) => (kind: "hit" | "join" | "miss") => { ctx.metrics[kind === "hit" ? "hits" : kind === "join" ? "joins" : "misses"]++; };

const API = "https://api.weather.gc.ca/collections/";
const GEOMET = "https://geo.weather.gc.ca/geomet";
export class WeatherInputError extends Error {}
export function validateQuery(params: URLSearchParams) {
  const a = params.get("lat"), b = params.get("lng"), date = params.get("date") || "";
  if (!a?.trim() || !b?.trim()) throw new WeatherInputError("Choose a Canadian trip waypoint.");
  const lat = Number(a), lng = Number(b);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 41 || lat > 84 || lng < -142 || lng > -52 || !contains(canada, lat, lng))
    throw new WeatherInputError("Weather is available for Canadian land locations only.");
  if (date && !validDate(date)) throw new WeatherInputError("Invalid weather date (YYYY-MM-DD).");
  return { lat, lng, date, zone: tzlookup(lat, lng) };
}
async function request(url: string, ctx: Context, signal: AbortSignal, xml = false, revalidateSeconds = 0): Promise<unknown> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !["api.weather.gc.ca", "geo.weather.gc.ca"].includes(u.hostname)) throw Error("Invalid ECCC endpoint.");
  const queued = performance.now();
  return limited(async () => {
    ctx.metrics.queueMs += performance.now() - queued;
    const started = performance.now(); ctx.metrics.requests++;
    try {
      const res = await fetch(u, { ...(revalidateSeconds ? { next: { revalidate: revalidateSeconds } } : { cache: "no-store" as const }), redirect:"error", signal:AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        headers:{ Accept: xml ? "application/xml" : "application/json", "User-Agent":"TrailPicker-model-weather/2.1" } });
      if (!res.ok) throw Error(`ECCC HTTP ${res.status}`);
      const raw = await readBoundedText(res, 8_000_000);
      return xml ? raw : JSON.parse(raw);
    } catch (e) { ctx.metrics.failures++; throw e; }
    finally { ctx.metrics.upstreamMs += performance.now() - started; }
  }, signal, ctx.priority);
}
async function collection(url: string, ctx: Context, signal: AbortSignal) {
  const features: unknown[] = []; let next: string | null = url;
  for (let pages = 0; next; pages++) {
    if (pages >= 20) throw Error("ECCC alert pagination incomplete.");
    const data = obj(await request(next, ctx, signal));
    if (!Array.isArray(data.features)) throw Error("Invalid alert collection.");
    features.push(...data.features);
    const link = array(data.links).map(obj).find(l => l.rel === "next");
    next = link ? text(link.href) : null;
    if (next) {
      const u = new URL(next);
      if (u.origin !== "https://api.weather.gc.ca" || u.pathname !== new URL(url).pathname) throw Error("Unexpected ECCC pagination URL.");
      u.searchParams.set("f", "json"); next = u.href;
    }
  }
  return { features };
}
type LayerSchedule = { times: string[]; run: string; runs: string[] };
const unavailableLayers = new Map<string, number>();
async function layerSchedule(layer: string, ctx: Context): Promise<LayerSchedule | null> {
  if ((unavailableLayers.get(layer) ?? 0) > Date.now()) return null;
  try {
    const response = await cache.get(`schedule:${layer}`, 5 * 60_000, 0, async signal => {
      const u = GEOMET + "?" + new URLSearchParams({ SERVICE:"WMS", VERSION:"1.3.0", REQUEST:"GetCapabilities", layer });
      return modelTimes(String(await request(u, ctx, signal, true, 5 * 60)));
    }, ctx.signal, access(ctx));
    return response.value;
  } catch {
    // A short negative cache prevents repeatedly probing a missing layer, but
    // cancellation/deadline of one forecast must not poison other callers.
    if (!ctx.signal.aborted) unavailableLayers.set(layer, Date.now() + 30_000);
    return null;
  }
}
async function schedules(ctx: Context): Promise<Schedule[]> {
  const plans = await Promise.all(MODELS.map(async model => {
    const s = await layerSchedule(model.temperature, ctx);
    return s ? { model, times:s.times, run:s.run } : null;
  }));
  return plans.filter((s): s is Schedule => s !== null);
}
const POP_LAYER = "HRDPS-WEonG_2.5km_Precip-Prob";
const CLOUD_LAYER = "GDPS_15km_TotalCloudCover";
// Invalid HTTP-200 payloads can be retained by the framework fetch cache. A
// retry of that exact field must bypass it; valid model-run values remain cached.
const invalidFields = new Map<string, number>();
async function field(layer: string, lat: number, lng: number, time: string, run: string, ctx: Context): Promise<number | null> {
  try {
    // Exact coordinates: no approximate grid-cell sharing without a verified projection.
    const key = `model:${layer}:${lat}:${lng}:${time}:${run}`;
    const result = await fields.get(key, 6 * 60 * 60_000, 0, async signal => {
      const bypass = (invalidFields.get(key) ?? 0) > Date.now();
      const p = modelValue(await request(modelURL(layer, lat, lng, time, run), ctx, signal, false, bypass ? 0 : 20 * 60));
      if (p.value === null || p.time !== time || p.run !== run) {
        invalidFields.delete(key); invalidFields.set(key, Date.now() + 20 * 60_000);
        if (invalidFields.size > 1024) invalidFields.delete(invalidFields.keys().next().value!);
        throw Error("Model time/run mismatch or missing value.");
      }
      invalidFields.delete(key);
      return p.value;
    }, ctx.signal, access(ctx));
    return result.value;
  } catch { return null; }
}
async function temperatureAt(time: string, plans: Schedule[], lat: number, lng: number, now: number, ctx: Context): Promise<ModelHour | null> {
  for (const s of modelPriority(time, plans, now)) {
    if (ctx.signal.aborted) break;
    const temperature = await field(s.model.temperature, lat, lng, time, s.run, ctx);
    if (temperature === null) continue;
    return { time, temperature: Math.round(temperature * 10) / 10, wind:null, gust:null, pop:null,
      condition:"Deterministic model sample", model:s.model.id, resolutionKm:s.model.km, run:s.run, sampled:true };
  }
  return null;
}
async function enrich(hours: ModelHour[], lat: number, lng: number, ctx: Context, metadata: Map<string, LayerSchedule | null>) {
  // Flatten the independent field jobs. One slow gust no longer stalls the next timestamp.
  type Job = { hour: ModelHour; layer: string; run: string; field: "wind" | "gust" | "pop" | "cloudCover" };
  const jobs: Job[] = [];
  function add(hour: ModelHour, layer: string, kind: Job["field"], sameRun: boolean) {
    const s = metadata.get(layer);
    if (!s || !s.times.includes(hour.time) || (sameRun && !s.runs.includes(hour.run))) { ctx.metrics.skipped++; return; }
    jobs.push({hour, layer, run:sameRun ? hour.run : s.run, field:kind});
  }
  for (const h of hours) {
    const m = MODELS.find(m => m.id === h.model)!;
    add(h, m.wind, "wind", true); add(h, m.gust, "gust", true);
    if (m.id === "HRDPS") add(h, POP_LAYER, "pop", false);
    add(h, CLOUD_LAYER, "cloudCover", false);
  }
  await mapWeather(jobs, 8, async job => {
    const raw = await field(job.layer, lat, lng, job.hour.time, job.run, ctx);
    if (raw === null) return;
    if (job.field === "wind" || job.field === "gust") {
      if (raw >= 0) job.hour[job.field] = Math.round(raw * 3.6);
    } else if (raw >= 0 && raw <= 100) {
      job.hour[job.field] = Math.round(raw);
      if (job.field === "pop" && raw >= 60) job.hour.condition = "Precipitation possible";
    }
  }, ctx.signal);
}
function secondaryLayers(models: ModelDef[]) {
  return [...new Set([...models.flatMap(m => [m.wind, m.gust]), ...(models.some(m => m.id === "HRDPS") ? [POP_LAYER] : []), ...(models.length ? [CLOUD_LAYER] : [])])];
}
async function secondarySchedules(models: ModelDef[], ctx: Context, existing = new Map<string, LayerSchedule | null>()) {
  const layers = secondaryLayers(models).filter(layer => !existing.has(layer));
  await Promise.all(layers.map(async layer => { existing.set(layer, await layerSchedule(layer, ctx)); }));
  return existing;
}
function loadAlerts(lat:number, lng:number, ctx:Context) {
  const alertStarted = performance.now();
  return cache.get(`alerts:${lat}:${lng}`, 120000, 0, signal => collection(API + "weather-alerts/items?" +
    new URLSearchParams({f:"json",limit:"500",bbox:`${lng-.001},${lat-.001},${lng+.001},${lat+.001}`}), ctx, signal), ctx.signal, access(ctx))
    .then(r => ({status:"ok" as const, checked:new Date(r.at).toISOString(), items:parseAlerts(r.value, lat, lng, Date.now())}))
    .catch(() => ({status:"unavailable" as const, checked:null, items:[] as Alert[]}))
    .finally(() => { ctx.metrics.alertMs = performance.now() - alertStarted; });
}
type WeatherOptions = { summary?: boolean; range?: boolean; signal?: AbortSignal; metrics?: WeatherMetrics };
export async function getWeather(query: ReturnType<typeof validateQuery>, options: WeatherOptions = {}): Promise<WeatherResult> {
  if (!engineConfigured()) return getGeoMetWeather(query,options);
  const deadline = AbortSignal.timeout(47_000);
  const ctx: Context = { signal:options.signal ? AbortSignal.any([options.signal,deadline]) : deadline, priority:0, metrics:options.metrics ?? weatherMetrics() };
  const [forecast,alerts] = await Promise.all([
    fetchEngine(query,ctx.signal,access(ctx),(elapsed,failed)=>{ctx.metrics.requests++;ctx.metrics.upstreamMs+=elapsed;if(failed)ctx.metrics.failures++;}),
    loadAlerts(query.lat,query.lng,ctx),
  ]);
  ctx.signal.throwIfAborted();
  return engineWeather(forecast,query,alerts);
}
async function getGeoMetWeather(query: ReturnType<typeof validateQuery>, options: WeatherOptions = {}) {
  const { lat, lng, date, zone } = query, now = Date.now();
  const mode = options.range ? "range" : options.summary ? "summary" : "detail";
  const deadline = AbortSignal.timeout(mode === "summary" ? 15_000 : 47_000);
  const ctx: Context = { signal:options.signal ? AbortSignal.any([options.signal, deadline]) : deadline, priority:mode === "summary" ? 0 : mode === "detail" ? 1 : 2, metrics:options.metrics ?? weatherMetrics() };
  const alertsPromise = loadAlerts(lat, lng, ctx);
  const metadataStarted = performance.now();
  const available = await schedules(ctx);
  ctx.metrics.metadataMs = performance.now() - metadataStarted;
  const expectedTemperatureTimes = allTemperatureTimes(available, zone, date, now);
  const times = mode === "range" ? expectedTemperatureTimes : mode === "summary" ? chooseSummaryTimes(available, zone, date, now) : chooseTimes(available, zone, date, now);
  // Temperature work begins immediately; independent layer discovery overlaps it.
  const likelyModels = [...new Set(times.flatMap(t => modelPriority(t, available, now)[0]?.model ?? []))];
  const metadata = mode === "range" ? Promise.resolve(new Map<string, LayerSchedule | null>()) : secondarySchedules(likelyModels, ctx);
  const temperatureStarted = performance.now();
  const samples = await mapWeather(times, 8, t => temperatureAt(t, available, lat, lng, now, ctx), ctx.signal);
  const hourly = samples.filter((s):s is ModelHour => s !== null).sort((a,b)=>a.time.localeCompare(b.time));
  ctx.metrics.temperatureMs = performance.now() - temperatureStarted;
  const secondaryStarted = performance.now();
  const layerMetadata = await metadata;
  if (mode !== "range") {
    const actualModels = MODELS.filter(m => hourly.some(h => h.model === m.id));
    await secondarySchedules(actualModels, ctx, layerMetadata);
    await enrich(hourly, lat, lng, ctx, layerMetadata);
  }
  ctx.metrics.secondaryMs = performance.now() - secondaryStarted;
  const alerts = await alertsPromise;
  options.signal?.throwIfAborted();
  const daily = summarizeModel(hourly, zone, expectedTemperatureTimes, now);
  const incomplete = available.length !== MODELS.length || !hourly.length || alerts.status !== "ok" || hourly.length < expectedTemperatureTimes.length;
  const assessment = assessModel(hourly, !date || date === dateKey(now, zone) ? alerts.items.length : 0, incomplete, { requestedSamples: expectedTemperatureTimes.length, alertsAvailable: alerts.status === "ok" });
  return { query, alerts, sampleDensity: mode, modelsAvailable:available.map(x=>x.model.id), hourly, daily,
    // Used to merge only data from the same model runs, at the same waypoint.
    modelRunKey: available.map(s => `${s.model.id}@${s.run}`).join(","),
    secondaryRunKey: [...layerMetadata.entries()].map(([layer,s])=>`${layer}@${s?.run ?? "missing"}`).sort().join(","), expectedTemperatureTimes,
    temperatureSamples: hourly.map((h): ModelHour => ({...h, wind:null, gust:null, pop:null, cloudCover:undefined, condition:"Deterministic model sample"})),
    displayTimes: times, requestedSamples:times.length, deadlineReached:deadline.aborted,
    assessment, forecastStale:!hourly.length, hourlyStale:!hourly.length,
    generated:new Date(now).toISOString(),
    limitation:"Deterministic grid model, not a station observation, point-verified forecast, or avalanche assessment. Temperature ranges use published model steps and may miss extrema between steps; today's range covers remaining forecast hours, and the last forecast day can end early. Partial ranges are labelled. Wind, gusts, precipitation probability and cloud cover are sampled separately; missing values are not inferred. Icons are estimates, not observed conditions or precipitation-type forecasts." };
}
/** Backward-compatible single point sample. */
export async function mountain(lat:number,lng:number,date:string,zone:string,now=Date.now(),signal?:AbortSignal,metrics?:WeatherMetrics) {
  if (engineConfigured()) {
    const forecast = await fetchEngine({lat,lng,date,zone},signal);
    const sample = forecast.available.find(h=>!date || forecast.engineLocalTimes[h.time]?.slice(0,10)===date);
    if (!sample) return {status:"outside-range" as const,message:"No Weather Engine forecast samples for that date."};
    if (sample.temperature === null) return {status:"unavailable" as const,message:"Model sample unavailable for this point."};
    return {status:"ok" as const,time:sample.time,run:sample.run,temperature:sample.temperature,wind:sample.wind,model:sample.model,resolutionKm:sample.resolutionKm,message:`${sample.model} ${sample.resolutionKm} km grid estimate; local conditions may differ.`};
  }
  const deadline = AbortSignal.timeout(20_000);
  const ctx: Context = { signal:signal ? AbortSignal.any([signal,deadline]) : deadline, priority:0, metrics:metrics ?? weatherMetrics() };
  const plans = await schedules(ctx);
  const time = chooseTimes(plans,zone,date,now)[0];
  if (!time) return {status:"outside-range" as const,message:"No ECCC model samples for that date."};
  const sample = await temperatureAt(time,plans,lat,lng,now,ctx);
  if (!sample) return {status:"unavailable" as const,message:"Model sample unavailable for this point."};
  const model = MODELS.find(m => m.id === sample.model)!;
  const windSchedule = await layerSchedule(model.wind,ctx);
  if (windSchedule?.runs.includes(sample.run) && windSchedule.times.includes(time)) {
    const raw = await field(model.wind,lat,lng,time,sample.run,ctx);
    if (raw !== null && raw >= 0) sample.wind = Math.round(raw*3.6);
  }
  signal?.throwIfAborted();
  return {status:"ok" as const,time:sample.time,run:sample.run,temperature:sample.temperature!,wind:sample.wind,
    model:sample.model,resolutionKm:sample.resolutionKm,message:`${sample.model} ${sample.resolutionKm} km grid estimate; local conditions may differ.`};
}
type EngineResult = ReturnType<typeof engineWeather>;
export type WeatherResult = Awaited<ReturnType<typeof getGeoMetWeather>> & Partial<Pick<EngineResult,"provider"|"engineCoverage"|"engineTransitions"|"engineWarnings"|"engineLocalTimes">>;



