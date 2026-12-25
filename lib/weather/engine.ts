/** Adapter for Weather Engine schema 1.0. Imported by the server weather service only. */
import { readBoundedText } from '../request-limits';
import { WeatherCache } from './cache';
import { MODELS, assessModel, type ModelHour, type ModelDay } from './model-forecast';
import type { Alert } from './core';

type Query = { lat: number; lng: number; date: string; zone: string };
type Alerts = { status: 'ok'; checked: string; items: Alert[] } | { status: 'unavailable'; checked: null; items: Alert[] };
const invalid = () => new Error('Invalid Weather Engine forecast response.');
function record(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw invalid();
  return v as Record<string, unknown>;
}
function list(v: unknown): unknown[] { if (!Array.isArray(v)) throw invalid(); return v; }
function number(v: unknown, min = -Infinity, max = Infinity): number | null {
  if (v === null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw invalid();
  return v;
}
function count(v: unknown, max: number): number {
  const n = number(v, 0, max); if (n === null || !Number.isInteger(n)) throw invalid(); return n;
}
function instant(v: unknown): string {
  if (typeof v !== 'string' || !Number.isFinite(Date.parse(v)) || !/(Z|[+-]\d\d:\d\d)$/.test(v)) throw invalid();
  return new Date(v).toISOString();
}
function flags(v: unknown): string[] {
  return list(v).map(x => { if (typeof x !== 'string') throw invalid(); return x; });
}
const modelDef = (id: unknown) => MODELS.find(m => m.id === id);
const keys = ['temperature_c','humidity_pct','wind_kmh','gust_kmh','cloud_pct','snow_depth_cm','precip_mm'] as const;
export function parseEngineForecast(raw: unknown, query: Query) {
  const data = record(raw), loc = record(data.location);
  if (data.schema_version !== '1.0' || loc.lat !== query.lat || loc.lon !== query.lng || loc.timezone !== query.zone) throw invalid();
  const generated = instant(data.generated_at), modelData = record(data.models);
  const models = MODELS.flatMap(m => modelData[m.id] ? [{id:m.id, run:instant(record(modelData[m.id]).run)}] : []);
  const runs = new Map(models.map(m => [m.id,m.run]));
  const available: ModelHour[] = [], expected: string[] = [];
  const rows = list(data.hourly);
  if (rows.length !== 240) throw invalid();
  const coverage = record(data.coverage), fields = record(coverage.fields);
  if (coverage.requested_hours !== rows.length) throw invalid();
  const fieldCounts = Object.fromEntries(keys.map(k => [k,0]));
  let prior = Math.ceil(Date.parse(generated)/3600000)*3600000 - 3600000;
  for (const value of rows) {
    const row = record(value), time = instant(row.valid_time), stamp = Date.parse(time);
    if (stamp !== prior + 3600000 || !Number.isFinite(stamp)) throw invalid();
    prior = stamp; expected.push(time);
    const temperature = number(row.temperature_c), humidity = number(row.humidity_pct,0,100), wind = number(row.wind_kmh,0), gust = number(row.gust_kmh,0), cloud = number(row.cloud_pct,0,100), snowDepth = number(row.snow_depth_cm,0), precipMm = number(row.precip_mm,0);
    for (const k of keys) if (row[k] !== null) fieldCounts[k]++;
    const qualityFlags = flags(row.quality_flags), estimatedFields = flags(row.estimated_fields);
    if (row.model === null) {
      if (keys.some(k => row[k] !== null) || row.run !== null || !qualityFlags.includes('no_eligible_model')) throw invalid();
      continue;
    }
    const model = modelDef(row.model), run = instant(row.run);
    if (!model || runs.get(model.id) !== run) throw invalid();
    const sourceHour = count(row.source_hour, model.horizonHours);
    if (Date.parse(run) + sourceHour*3600000 !== stamp || (row.precip_interval_hours !== 1 && !(sourceHour === 0 && row.precip_interval_hours === null && precipMm === null))) throw invalid();
    available.push({ time, temperature, wind, gust, pop:null, condition:'Deterministic model estimate', model:model.id, resolutionKm:model.km, run, sampled:true,
      cloudCover:cloud ?? undefined, humidity, snowDepth, precipMm, qualityFlags, estimatedFields, sourceHour });
  }
  if (coverage.available_hours !== available.length || keys.some(k => fields[k] !== fieldCounts[k])) throw invalid();
  const days: ModelDay[] = [];
  const engineLocalTimes: Record<string,string> = {};
  const dayBounds: {date:string; start:number; end:number}[] = [];
  for (const value of rows) {
    const row = record(value), time = instant(row.valid_time);
    const local = row.local_time;
    if (typeof local !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(local) || instant(local)!==time) throw invalid();
    engineLocalTimes[time]=local;
  }
  const localDate = (time:string) => engineLocalTimes[time]?.slice(0,10);
  let generatedDate = '';
  const seen = new Set<string>();
  for (const value of list(data.daily)) {
    const row = record(value), date = row.date;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || seen.has(date)) throw invalid();
    seen.add(date);
    const start = Date.parse(instant(row.start_time)), end = Date.parse(instant(row.end_time));
    if (end <= start || end-start > 26*3600000 || dayBounds.some(b=>start<b.end && end>b.start)) throw invalid();
    dayBounds.push({date,start,end});
    if (Date.parse(generated)>=start && Date.parse(generated)<end) generatedDate=date;
    const inDay = (time:string) => Date.parse(time)>=start && Date.parse(time)<end;
    if (expected.some(time=>inDay(time)!==(localDate(time)===date))) throw invalid();
    const dayHours = available.filter(h => inDay(h.time));
    const expectedSamples = count(row.expected_samples,26), samples = count(row.available_samples,expectedSamples);
    const tempSamples = count(record(row.sample_coverage).temperature_c,expectedSamples);
    const coveredHours = number(row.precip_covered_hours,0,26);
    if (coveredHours === null || typeof row.complete !== 'boolean' || dayHours.length !== samples || tempSamples !== dayHours.filter(h => h.temperature !== null).length) throw invalid();
    const modelNames = [...new Set(dayHours.map(h=>h.model))];
    const precipMm = number(row.precip_mm,0);
    days.push({date, high:number(row.temperature_max_c), low:number(row.temperature_min_c), wind:number(row.wind_max_kmh,0), gust:number(row.gust_max_kmh,0), pop:null,
      cloudCover:number(row.cloud_avg_pct,0,100) ?? undefined, humidity:number(row.humidity_avg_pct,0,100), snowDepth:number(row.snow_depth_last_cm,0), precipMm,
      precipCoveredHours:coveredHours, dayHours:number(row.day_hours,0,26) ?? expectedSamples, complete:row.complete, qualityFlags:flags(row.quality_flags),
      summary:'Deterministic model estimates; precipitation amount is liquid-water equivalent.', model:modelNames.join(' / '), samples, sampledExtrema:true,
      temperatureCoverage:{received:tempSamples,expected:expectedSamples,remainingDay:Date.parse(generated)>=start && Date.parse(generated)<end}});
  }
  if (expected.some(time=>!seen.has(localDate(time)))) throw invalid();
  const transitions = list(data.transitions).map(value=>{const t=record(value), from=modelDef(t.from), to=modelDef(t.to); if(!from||!to) throw invalid(); return {validTime:instant(t.valid_time),from:from.id,to:to.id};});
  return {generated,generatedDate,engineLocalTimes,models,available,expected,days,transitions,warnings:flags(data.warnings),coverage:{requested:rows.length,available:available.length}};
}
export type EngineForecast = ReturnType<typeof parseEngineForecast>;
const cache = new WeatherCache(64);
let running = 0;
const queue: (() => void)[] = [];
async function withEngineSlot<T>(signal:AbortSignal, work:()=>Promise<T>):Promise<T> {
  signal.throwIfAborted();
  if (queue.length >= 32) throw new Error('Weather Engine is busy.');
  await new Promise<void>((resolve,reject)=>{
    const abort = () => { const i=queue.indexOf(start); if(i>=0){queue.splice(i,1);reject(signal.reason);} };
    const start = () => { signal.removeEventListener('abort',abort);running++;resolve(); };
    if(running<2) start(); else {queue.push(start);signal.addEventListener('abort',abort,{once:true});}
  });
  try {signal.throwIfAborted();return await work();}
  finally {running--;queue.shift()?.();}
}
// Presence of either variable opts in; a broken configuration must never silently use GeoMet.
export function engineConfigured() { return Boolean(process.env.WEATHER_ENGINE_URL || process.env.WEATHER_ENGINE_API_KEY); }
export async function fetchEngine(query: Query, signal?: AbortSignal, onAccess?: (kind:'hit'|'join'|'miss')=>void, onRequest?: (elapsed:number,failed:boolean)=>void) {
  const base = process.env.WEATHER_ENGINE_URL, key = process.env.WEATHER_ENGINE_API_KEY;
  if (!base || !key || !/^[\x20-\x7e]{32,256}$/.test(key)) throw new Error('Weather Engine is not configured.');
  const endpoint = new URL(base);
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash || (endpoint.protocol !== 'https:' && !(endpoint.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)))) throw new Error('Weather Engine must use HTTPS or local loopback HTTP.');
  const url = new URL('/v1/forecast',endpoint);
  url.search = new URLSearchParams({lat:String(query.lat),lon:String(query.lng),hours:'240',timezone:query.zone,spatial:'idw',provenance:'false'}).toString();
  const result = await cache.get(url.href, 90_000,0,sharedSignal=>withEngineSlot(sharedSignal,async()=>{
    const start=performance.now(); let failed=true;
    try {
      const response = await fetch(url,{headers:{Authorization:`Bearer ${key}`,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.any([sharedSignal,AbortSignal.timeout(25_000)])});
      if (!response.ok) throw new Error(`Weather Engine HTTP ${response.status}`);
      const parsed = parseEngineForecast(JSON.parse(await readBoundedText(response,2_000_000)),query);
      failed=false; return parsed;
    } finally { onRequest?.(performance.now()-start,failed); }
  }),signal,onAccess);
  return result.value;
}
export function engineWeather(forecast: EngineForecast, query: Query, alerts: Alerts) {
  const matching = (time:string) => !query.date || forecast.engineLocalTimes[time]?.slice(0,10) === query.date;
  const hourly = forecast.available.filter(h=>matching(h.time));
  const expectedTemperatureTimes = forecast.expected.filter(matching);
  const daily = forecast.days.filter(d=>!query.date || d.date===query.date);
  const incomplete = hourly.length < expectedTemperatureTimes.length || alerts.status !== 'ok';
  const assessment = assessModel(hourly, !query.date || query.date===forecast.generatedDate ? alerts.items.length : 0, incomplete,{requestedSamples:expectedTemperatureTimes.length,alertsAvailable:alerts.status==='ok'});
  return { query, alerts, sampleDensity:'detail' as const, modelsAvailable:forecast.models.map(m=>m.id), hourly, daily,
    provider:'engine' as const, engineLocalTimes:forecast.engineLocalTimes, engineCoverage:{requested:expectedTemperatureTimes.length,available:hourly.length}, engineTransitions:forecast.transitions.filter(t=>matching(t.validTime)), engineWarnings:forecast.warnings.map(w=>{const model=MODELS.find(m=>w.startsWith(`${m.id}:`));return model ? `${model.id}: source data notice` : "Weather Engine source data notice";}),
    modelRunKey:forecast.models.map(m=>`${m.id}@${m.run}`).join(','), secondaryRunKey:'engine:1.0', expectedTemperatureTimes, temperatureSamples:hourly, displayTimes:hourly.map(h=>h.time), requestedSamples:expectedTemperatureTimes.length,
    deadlineReached:false, assessment, forecastStale:!hourly.length, hourlyStale:!hourly.length, generated:forecast.generated,
    limitation:'ECCC deterministic grid model estimates, not observations or elevation-corrected mountain forecasts. Precipitation is liquid-water equivalent, not probability or snowfall. GDPS hours may be interpolated. Partial days and missing fields remain explicitly labelled.' };
}

