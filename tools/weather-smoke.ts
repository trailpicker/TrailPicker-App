/** Live ECCC diagnostic: quick view, parallel range/detail, warm repeat.
 * Usage: npx tsx tools/weather-smoke.ts [latitude longitude [YYYY-MM-DD]]
 * Runs one waypoint per invocation to avoid unnecessary upstream requests.
 */
import { getWeather, validateQuery, weatherMetrics } from "../lib/weather/service";
import { mergeWeather, needsTemperatureRange } from "../lib/weather/merge";

async function main() {
  const [lat = "50.12", lng = "-122.95", date = ""] = process.argv.slice(2);
  const query = validateQuery(new URLSearchParams({ lat, lng, ...(date ? { date } : {}) }));
  console.log(`Waypoint ${query.lat}, ${query.lng} (${query.zone}) ${query.date || "upcoming forecast"}`);
  console.log("Direct backend diagnostic; excludes browser, API route and database rate-limit overhead. Fresh process starts with empty in-memory cache.");
  async function measure(label: string, options: { summary?: boolean; range?: boolean } = {}) {
    const metrics = weatherMetrics(), started = performance.now();
    const data = await getWeather(query, { ...options, metrics });
    console.log(JSON.stringify({ label, elapsedMs:Math.round(performance.now()-started),
      models:data.modelsAvailable, alertStatus:data.alerts.status, displayed:data.hourly.length,
      received:data.temperatureSamples.length, published:data.expectedTemperatureTimes.length,
      deadlineReached:data.deadlineReached, ...Object.fromEntries(Object.entries(metrics).map(([key,value])=>[key,Math.round(value)])) }));
    return data;
  }
  const summary = await measure("summary", { summary:true });
  const [range, detail] = await Promise.all([measure("temperature range", { range:true }), measure("detail")]);
  const full = mergeWeather(mergeWeather(summary, range), detail);
  console.table(full.daily.map(day => ({ date:day.date, low:day.low, high:day.high,
    received:day.temperatureCoverage?.received, expected:day.temperatureCoverage?.expected, remainingDay:day.temperatureCoverage?.remainingDay })));
  await measure("warm summary", { summary:true });
  if (!full.hourly.length || full.alerts.status !== "ok" || needsTemperatureRange(full)) {
    console.warn("Incomplete forecast: check the stage timings, model availability and skipped/failed request counts.");
    process.exitCode = 1;
  }
}
main().catch(error => { console.error("Weather smoke test failed:", error); process.exitCode = 1; });
