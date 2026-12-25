import { anonymousCaller, enforceRequestBudget, RequestBudgetError } from "@/lib/request-budget";
import {
  getWeather,
  mountain,
  validateQuery,
  WeatherInputError,
  weatherMetrics,
} from "@/lib/weather/service";
export const runtime = "nodejs";
// GeoMet cold-cache sampling involves multiple bounded WMS requests.
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const started = Date.now(), metrics = weatherMetrics();
  const timing = () => [
    `weather;dur=${Date.now() - started}`,
    ...(["metadataMs", "temperatureMs", "secondaryMs", "alertMs", "queueMs", "upstreamMs"] as const).map(k => `${k};dur=${Math.round(metrics[k])}`),
    ...(["requests", "failures", "hits", "joins", "misses", "skipped"] as const).map(k => `${k};desc="${metrics[k]}"`),
  ].join(", ");
  const headers = { "Cache-Control": "no-store", "Server-Timing": "" };
  try {
    const params = new URL(request.url).searchParams,
      query = validateQuery(params);
    await enforceRequestBudget("weather", anonymousCaller(request.headers));
    const data =
      params.get("model") === "1"
        ? await mountain(query.lat, query.lng, query.date, query.zone, Date.now(), request.signal, metrics)
        : await getWeather(query, { summary: params.get("view") === "summary", range: params.get("view") === "range", signal: request.signal, metrics });
    headers["Server-Timing"] = timing();
    return Response.json(data, { headers });
  } catch (error) {
    console.error("[Weather API]", error);
    headers["Server-Timing"] = timing();
    return Response.json(
      {
        error:
          error instanceof WeatherInputError || error instanceof RequestBudgetError
            ? error.message
            : "Weather is temporarily unavailable. Please retry.",
      },
      { status: error instanceof WeatherInputError ? 400 : error instanceof RequestBudgetError ? error.status : 503, headers: error instanceof RequestBudgetError && error.status === 429 ? { ...headers, "Retry-After": "60" } : headers },
    );
  }
}

