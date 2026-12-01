/** Merge range refinement without replacing the displayed secondary forecast. */
import { dateKey } from "./core";
import { assessModel, summarizeModel, type ModelDay, type ModelHour } from "./model-forecast";
import type { WeatherResult } from "./service";

export function needsTemperatureRange(data: WeatherResult | undefined): boolean {
  if (data?.provider === "engine") return false;
  if (!data?.expectedTemperatureTimes?.length) return false;
  const received = new Set(data.temperatureSamples.filter(h => h.temperature !== null).map(h => h.time));
  return data.expectedTemperatureTimes.some(time => !received.has(time));
}
export function rangeLabel(day: ModelDay | undefined): string {
  const coverage = day?.temperatureCoverage;
  if (!coverage?.received) return "Temperature range unavailable";
  const count = `${coverage.received}/${coverage.expected} steps`;
  if (coverage.received < coverage.expected) return `Sampled range · ${count}`;
  return `${coverage.remainingDay ? "Remaining-day range" : "Model range"} · ${count}`;
}
function sameForecast(a: WeatherResult, b: WeatherResult) {
  return a.query.lat === b.query.lat && a.query.lng === b.query.lng && a.query.date === b.query.date && a.query.zone === b.query.zone && a.modelRunKey === b.modelRunKey;
}
/** A range response is supplementary; a new summary/detail response owns display
 * fields. Never combine two different model runs or two different waypoints. */
export function mergeWeather(previous: WeatherResult | undefined, incoming: WeatherResult): WeatherResult {
  if (!previous || incoming.provider === "engine" || previous.provider === "engine") return incoming;
  if (!sameForecast(previous, incoming)) return incoming.sampleDensity === "range" ? previous : incoming;
  const primary = incoming.sampleDensity === "range" ? previous : incoming;
  const expected = new Set(primary.expectedTemperatureTimes);
  const temperature = new Map<string, ModelHour>();
  for (const hour of [...previous.temperatureSamples, ...incoming.temperatureSamples]) {
    if (hour.temperature === null || !expected.has(hour.time)) continue;
    const old = temperature.get(hour.time);
    // A later successful higher-resolution sample is preferable to a fallback.
    if (!old || hour.resolutionKm <= old.resolutionKm) temperature.set(hour.time, hour);
  }
  const temperatureSamples = [...temperature.values()].sort((a,b) => a.time.localeCompare(b.time));
  const displayed = new Map(primary.hourly.map(h => [h.time, h]));
  // Retrying a partial detailed response should retain previously verified
  // secondary fields, but only when all independent layer runs still match.
  if (incoming.sampleDensity === "detail" && previous.sampleDensity === "detail" && previous.secondaryRunKey === incoming.secondaryRunKey) {
    for (const old of previous.hourly) {
      const row = displayed.get(old.time);
      if (!row) { displayed.set(old.time, old); continue; }
      if (row.model !== old.model || row.run !== old.run) continue;
      displayed.set(old.time, { ...row, wind: row.wind ?? old.wind, gust: row.gust ?? old.gust,
        pop: row.pop ?? old.pop, cloudCover: row.cloudCover ?? old.cloudCover,
        condition: (row.pop ?? old.pop ?? 0) >= 60 ? "Precipitation possible" : row.condition });
    }
  }
  const hourly = primary.displayTimes.flatMap(time => {
    const row = displayed.get(time), sample = temperature.get(time);
    if (!sample) return row ? [row] : [];
    // Do not attach secondary fields from a different model/run to this sample.
    return [row?.model === sample.model && row.run === sample.run ? { ...row, temperature: sample.temperature } : sample];
  });
  const combined = new Map(temperatureSamples.map(h => [h.time, h]));
  for (const hour of hourly) combined.set(hour.time, hour);
  const all = [...combined.values()];
  // Use the most recently checked alert result, but never resurrect stale alerts
  // after a failed refresh. Range requests normally share the alert cache.
  const alerts = Date.parse(incoming.generated) >= Date.parse(previous.generated) ? incoming.alerts : previous.alerts;
  const now = Date.parse(primary.generated);
  const incomplete = primary.modelsAvailable.length < 3 || !all.length || alerts.status !== "ok" || temperatureSamples.length < expected.size;
  return { ...primary, alerts, temperatureSamples, hourly,
    daily: summarizeModel(all, primary.query.zone, primary.expectedTemperatureTimes, now),
    assessment: assessModel(all, !primary.query.date || primary.query.date === dateKey(now, primary.query.zone) ? alerts.items.length : 0,
      incomplete, { requestedSamples: Math.max(primary.requestedSamples, expected.size), alertsAvailable: alerts.status === "ok" }),
    forecastStale: !all.length, hourlyStale: !hourly.length };
}

