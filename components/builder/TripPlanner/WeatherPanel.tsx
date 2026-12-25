"use client";

import FormSelect from "@/components/ui/FormSelect";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Cloud, CloudMoon, CloudRain, CloudSnow, CloudSun, Droplets, MapPin, Moon, RefreshCw, Snowflake, Sun, Sunrise, Sunset, Wind } from "lucide-react";
import type { WeatherResult } from "@/lib/weather/service";
import type { WeatherPoint } from "@/lib/weather/locations";
import { loadWaypointWeather } from "@/lib/weather/client-cache";
import { mergeWeather, needsTemperatureRange, rangeLabel } from "@/lib/weather/merge";
import type { PlanningInputs } from "@/lib/weather/presentation";
import { dateKey } from "@/lib/weather/core";
import { dayCoverage, forecastDays, forecastSlots, selectedForecastDate, temperatureSegments, precipitationBars, precipitationChartState, precipitationScaleMax, precipitationBarHeight, forecastLocationLabels, formatForecastHour, chartLabelSlots, type ForecastSlot } from "@/lib/weather/day-view";
import { useDisplayPreferences } from "@/components/settings/DisplayPreferencesProvider";
import { temperatureNumber, windText } from "@/lib/user-preferences";
import { approximateDaylight, clockLabel, type DaylightResult } from "@/lib/route-analysis-insights";
import StopSelectPicker from "./StopSelectPicker";
import WaypointIcon from "./WaypointIcon";
import { waypointType } from "@/lib/waypoint-map";

type Snapshot = { key: string; data?: WeatherResult; error?: string };

const number = (value: number | null | undefined, unit = "") =>
  value == null ? "—" : `${Math.round(value)}${unit}`;
const amount = (value: number | null | undefined, unit = "mm") =>
  value == null ? "—" : `${value > 0 && value < 0.1 ? "<0.1" : Number(value.toFixed(1))} ${unit}`;
const dailyPrecip = (day: WeatherResult["daily"][number] | undefined) =>
  `${amount(day?.precipMm)}${day?.precipMm != null && (day.precipCoveredHours ?? 0) < (day.dayHours ?? 24) - 0.00001 ? " (partial)" : ""}`;
const shortDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-CA", {
    timeZone: "UTC", weekday: "short", month: "short", day: "numeric",
  });
const timeLabel = (iso: string | null | undefined, zone: string) =>
  iso ? new Date(iso).toLocaleString("en-CA", {
    timeZone: zone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }) : "Unavailable";

// Model-based icons: never present unknown cloud cover as "sunny".
// The PoP layer cannot establish precipitation type; temperature is only a rough hint.
type ModelSample = WeatherResult["hourly"][number];
type SkyKind = "sun" | "partly" | "cloud" | "rain" | "snow" | "mixed" | "precip" | "unknown";
type SkyCondition = { kind: SkyKind; label: string; detail: string };

function skyCondition(samples: readonly ModelSample[]): SkyCondition {
  if (samples.some(s => (s.precipMm ?? 0) >= 0.1)) return { kind: "precip", label: "Modeled precipitation", detail: "Liquid-water equivalent; precipitation type is unknown" };
  const wet = samples.filter(s => s.pop != null && s.pop >= 60)
    .sort((a, b) => (b.pop ?? 0) - (a.pop ?? 0));
  if (wet.length) {
    const temperature = wet[0].temperature;
    if (temperature == null) return { kind: "precip", label: "Precipitation possible", detail: "Based on model precipitation probability" };
    if (temperature <= -1) return { kind: "snow", label: "Snow possible", detail: "Precipitation chance + air temperature estimate" };
    if (temperature >= 3) return { kind: "rain", label: "Rain possible", detail: "Precipitation chance + air temperature estimate" };
    return { kind: "mixed", label: "Rain or snow possible", detail: "Precipitation chance + near-freezing air temperature" };
  }
  const cloud = samples.map(s => s.cloudCover)
    .filter((v): v is number => typeof v === "number" && v >= 0 && v <= 100);
  if (cloud.length) {
    const average = cloud.reduce((sum, value) => sum + value, 0) / cloud.length;
    if (average < 20) return { kind: "sun", label: "Mostly clear", detail: "Estimated from model cloud cover" };
    if (average < 70) return { kind: "partly", label: "Partly cloudy", detail: "Estimated from model cloud cover" };
    return { kind: "cloud", label: "Cloudy", detail: "Estimated from model cloud cover" };
  }
  return { kind: "unknown", label: "Sky conditions unavailable", detail: "Cloud and precipitation data not available for this sample" };
}

// Cloud cover and precipitation amount are separate signals in the engine.
// A wet hour does not turn an entire partly cloudy day into a droplets icon.
function forecastSky(samples: readonly ModelSample[], engine: boolean): SkyCondition {
  if (!engine) return skyCondition(samples);
  const clouds = samples.flatMap(sample => sample.cloudCover != null && Number.isFinite(sample.cloudCover) && sample.cloudCover >= 0 && sample.cloudCover <= 100 ? [sample.cloudCover] : []);
  if (!clouds.length) return skyCondition(samples);
  const mean = clouds.reduce((sum, value) => sum + value, 0) / clouds.length;
  return skyCondition([{...samples[0], cloudCover: mean, precipMm: null, pop: null}]);
}

function SkyIcon({ kind, className = "h-8 w-8", night = false }: { kind: SkyKind; className?: string; night?: boolean }) {
  const props = { className, "aria-hidden": true as const };
  switch (kind) {
    case "sun": return night ? <Moon {...props} className={`${className} text-slate-500`} /> : <Sun {...props} className={`${className} text-amber-600`} />;
    case "partly": return night ? <CloudMoon {...props} className={`${className} text-slate-500`} /> : <CloudSun {...props} className={`${className} text-amber-600`} />;
    case "cloud": return <Cloud {...props} className={`${className} text-slate-500`} />;
    case "rain": return <CloudRain {...props} className={`${className} text-blue-600`} />;
    case "snow": return <CloudSnow {...props} className={`${className} text-sky-600`} />;
    case "mixed": return <CloudSnow {...props} className={`${className} text-sky-600`} />;
    case "precip": return <Droplets {...props} className={`${className} text-blue-600`} />;
    default: return <CircleHelp {...props} className={`${className} text-gray-400`} />;
  }
}

export default function WeatherPanel({ points, date, defaultPointId, controlledPointId, tripStart, tripEnd, daylight, gearIssueCount = 0, onLocationChange }: {
  points: WeatherPoint[];
  date?: string;
  defaultPointId?: string;
  controlledPointId?: string;
  tripStart?: string;
  tripEnd?: string;
  planning?: PlanningInputs;
  daylight?: DaylightResult | null;
  gearIssueCount?: number;
  onLocationChange?: (point: WeatherPoint) => void;
}) {
  const { temperatureUnit, distanceUnit } = useDisplayPreferences();
  const temp = (value: number | null | undefined, withUnit = false) => {
    const converted = temperatureNumber(value, temperatureUnit);
    return converted == null ? "—" : `${Math.round(converted)}°${withUnit ? (temperatureUnit === "f" ? "F" : "C") : ""}`;
  };
  const wind = (value: number | null | undefined) => windText(value, distanceUnit);
  const controlId = useId();
  const [selected, setSelected] = useState(defaultPointId || points[0]?.id || "");
  const [revision, setRevision] = useState(0);
  const forceNext = useRef(false);
  const [snapshot, setSnapshot] = useState<Snapshot>({ key: "" });
  const [updating, setUpdating] = useState(false);
  const [dateChoice, setDateChoice] = useState<{key:string;date:string}>({key:"",date:""});
  const dayStrip = useRef<HTMLDivElement>(null);
  const hourStrip = useRef<HTMLDivElement>(null);
  const [dayArrows, setDayArrows] = useState({prev:false,next:false});
  const [hourArrows, setHourArrows] = useState({prev:false,next:false});
  const [hourChoice, setHourChoice] = useState<{key:string;time:string} | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const [rangeLoading, setRangeLoading] = useState(false);
  const detailController = useRef<AbortController | null>(null);

  const point = points.find(p => p.id === controlledPointId) || points.find(p => p.id === selected) ||
    points.find(p => p.id === defaultPointId) || points[0];
  const coordinates = point ? new URLSearchParams({
    lat: String(point.lat), lng: String(point.lng), ...(date ? { date } : {}),
  }).toString() : "";
  const summaryUrl = coordinates ? `/api/weather?${coordinates}&view=summary` : "";
  const detailUrl = coordinates ? `/api/weather?${coordinates}` : "";

  useEffect(() => {
    if (!summaryUrl) return;
    const controller = new AbortController();
    let active = true;
    detailController.current?.abort();
    detailController.current = null;
    // Cancelled external requests must clear their loading/error state together.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDetailsLoading(false);
    setDetailsError("");
    const force = forceNext.current;
    forceNext.current = false;
    void loadWaypointWeather(summaryUrl, force, controller.signal)
      .then(data => {
        if (!active) return;
        setSnapshot(previous => ({ key: coordinates, data: mergeWeather(previous.key === coordinates ? previous.data : undefined, data) }));
      })
      .catch(error => {
        if (!active) return;
        setSnapshot(previous => ({
          key: coordinates,
          // Keep a previous forecast only for a failed refresh of this point.
          data: previous.key === coordinates ? previous.data : undefined,
          error: error instanceof Error ? error.message : "Forecast unavailable.",
        }));
      })
      .finally(() => { if (active) setUpdating(false); });
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setUpdating(true);
        forceNext.current = true;
        setRevision(n => n + 1);
      }
    }, 10 * 60_000);
    return () => { active = false; controller.abort(); detailController.current?.abort(); window.clearInterval(interval); };
  }, [summaryUrl, coordinates, revision]);

  const isLoading = updating || (Boolean(summaryUrl) && snapshot.key !== coordinates);
  const data = snapshot.key === coordinates ? snapshot.data : undefined;
  const error = snapshot.key === coordinates ? snapshot.error : undefined;

  const rangeNeeded = needsTemperatureRange(data);
  const modelRunKey = data?.modelRunKey;
  /* eslint-disable react-hooks/set-state-in-effect -- Synchronize loading state with the external range request. */
  useEffect(() => {
    if (!coordinates || !modelRunKey || !rangeNeeded || isLoading) { setRangeLoading(false); return; }
    const controller = new AbortController();
    setRangeLoading(true);
    // Range refinement is independent of the visible timestamp density. It is
    // bounded by the server deadline and does not block first paint.
    void loadWaypointWeather(`/api/weather?${coordinates}&view=range`, revision > 0, controller.signal)
      .then(range => {
        if (controller.signal.aborted) return;
        setSnapshot(previous => previous.key === coordinates && previous.data
          ? { ...previous, data: mergeWeather(previous.data, range) } : previous);
      })
      .catch(() => { /* Keep explicitly labelled partial ranges on failure. */ })
      .finally(() => { if (!controller.signal.aborted) setRangeLoading(false); });
    return () => controller.abort();
  }, [coordinates, modelRunKey, rangeNeeded, isLoading, revision]);
  /* eslint-enable react-hooks/set-state-in-effect */

  async function loadDetails(retry = false) {
    if (!detailUrl || detailsLoading || isLoading) return;
    if (!retry && data?.sampleDensity === "detail") return;
    const controller = new AbortController();
    detailController.current?.abort();
    detailController.current = controller;
    setDetailsLoading(true);
    setDetailsError("");
    try {
      const detailed = await loadWaypointWeather(detailUrl, retry, controller.signal);
      if (controller.signal.aborted || detailController.current !== controller) return;
      setSnapshot(previous => previous.key === coordinates ? { key: coordinates, data: mergeWeather(previous.data, detailed) } : previous);
    } catch (cause) {
      if (!controller.signal.aborted && detailController.current === controller)
        setDetailsError(cause instanceof Error ? cause.message : "Detailed samples unavailable.");
    } finally {
      if (detailController.current === controller) { detailController.current = null; setDetailsLoading(false); }
    }
  }

  const zone = data?.query.zone || "UTC";
  const days = useMemo(() => forecastDays(data?.daily || []), [data?.daily]);
  const day = date ? days.find(item => item.date === date) : undefined;
  const hours = data?.hourly.filter(hour => !date || (data?.engineLocalTimes?.[hour.time]?.slice(0,10) ?? dateKey(hour.time, zone)) === date) || [];
  const featuredSky = skyCondition(hours);
  const engine = data?.provider === "engine";
  const selectedDate = date || selectedForecastDate(days, dateChoice.key === coordinates ? dateChoice.date : "", tripStart, tripEnd);
  const selectedDay = days.find(item => item.date === selectedDate);
  const footerModels = selectedDay?.samples ? [...new Set(selectedDay.model.split("/").map(model => model.trim()).filter(Boolean))] : [];
  const precipScale = precipitationScaleMax(data?.hourly ?? []);
  const locationLabels = forecastLocationLabels(points);
  const selectedSlots = forecastSlots(selectedDate, zone, data?.hourly ?? [], data?.expectedTemperatureTimes ?? [], engine, data?.engineLocalTimes);
  const selectedSky = forecastSky(selectedSlots.flatMap(slot => slot.sample ? [slot.sample] : []), engine);
  const pointLat = point?.lat, pointLng = point?.lng;
  const selectedDaylight = useMemo(()=>!date && pointLat != null && pointLng != null && selectedDate ? approximateDaylight(selectedDate,pointLat,pointLng,zone) : null,[date,pointLat,pointLng,selectedDate,zone]);
  const hourKey = `${coordinates}:${selectedDate}`;
  const selectedHour = hourChoice?.key === hourKey ? hourChoice.time : null;
  function chooseHour(time: string, reveal = false) {
    setHourChoice({key:hourKey,time});
    if (reveal) {
      const strip = hourStrip.current;
      const tile = Array.from(strip?.querySelectorAll<HTMLElement>("[data-forecast-hour]") ?? []).find(el=>el.dataset.forecastHour===time);
      if (strip && tile) strip.scrollTo({left:strip.scrollLeft+tile.getBoundingClientRect().left-strip.getBoundingClientRect().left-(strip.clientWidth-tile.clientWidth)/2,behavior:scrollBehavior()});
    }
  }
  const isTripDay = (value:string) => Boolean(tripStart && value >= tripStart && value <= (tripEnd || tripStart));
  const tripCovered = days.some(item => isTripDay(item.date) && item.samples > 0);
  const warningCount = data?.alerts.items.length || 0;
  useEffect(() => {
    const strip = dayStrip.current;
    const button = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !button) return;
    const outer = strip.getBoundingClientRect(), inner = button.getBoundingClientRect();
    if (inner.left < outer.left) strip.scrollLeft += inner.left - outer.left;
    if (inner.right > outer.right) strip.scrollLeft += inner.right - outer.right;
  }, [selectedDate, coordinates]);

  const hasData = Boolean(data);
  const slotCount = selectedSlots.length;
  useEffect(() => {
    const strip = dayStrip.current;
    if (!strip) return;
    return observeStrip(strip, setDayArrows);
  }, [days.length, hasData, date]);
  useEffect(() => {
    const strip = hourStrip.current;
    if (!strip) return;
    return observeStrip(strip, setHourArrows);
  }, [selectedDate, slotCount, hasData, coordinates, date]);

  // The itinerary only needs a quick glance. Keep the detailed model dashboard
  // below for the main Weather section (where `date` is not provided).
  if (date) {
    const forecastAvailable = !!data && !data.forecastStale && !!day;
    const hasNumbers = forecastAvailable && [day.high, day.low, day.pop, day.wind].some(value => value != null);
    const condition = forecastAvailable && hours.length ? featuredSky : {
      kind: "unknown" as const,
      label: "Conditions unavailable",
      detail: "No sky-condition samples for this date",
    };
    const actualAlerts = data?.alerts.items ?? [];
    const alertsUnknown = data?.alerts.status === "unavailable";

    return (
      <section aria-label={`Day forecast for ${shortDate(date)}`} className="min-w-0 text-sm text-gray-800">
        <div className="rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-3 shadow-sm sm:px-4">
          {/* The itinerary owns the only Day forecast heading. Keep the card focused on weather. */}
          <div className="flex items-center justify-end text-xs text-gray-500">
          </div>

          {!point ? (
            <div className="mt-3 flex items-center gap-2 text-sm text-gray-600">
              <CircleHelp aria-hidden="true" className="h-6 w-6 shrink-0 text-gray-400" />
              <span>Add a trip stop to see weather for this day.</span>
            </div>
          ) : !data ? (
            <div role={error ? "alert" : "status"} className="mt-3 flex items-center gap-2 text-sm text-gray-600">
              {error && <CircleHelp aria-hidden="true" className="h-6 w-6 shrink-0 text-gray-400" />}
              <span>{error ? "Forecast couldn't be loaded. Try reopening this day forecast." : "Loading forecast…"}</span>
            </div>
          ) : !forecastAvailable || !hasNumbers ? (
            <div className="mt-3 flex items-center gap-3 py-1 text-gray-600">
              <CircleHelp aria-hidden="true" className="h-9 w-9 shrink-0 text-gray-400" />
              <div>
                <p className="text-sm font-medium text-gray-800">Forecast unavailable</p>
                <p className="text-xs text-gray-500">No forecast available for this day.</p>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
              <div className="flex min-w-0 items-center gap-3">
                <SkyIcon kind={condition.kind} className="h-9 w-9 shrink-0" />
                <div>
                  <p className="text-xl font-semibold tabular-nums tracking-tight text-gray-950">
                    {temp(day.high)} <span className="font-normal text-gray-400">/</span> {temp(day.low)}
                  </p>
                  <p className="text-xs text-gray-500">{condition.label}</p>
                  <p className="text-[11px] text-gray-500">{rangeLabel(day)}{rangeLoading && rangeNeeded ? " · Updating…" : ""}</p>
                </div>
              </div>
              {/* Keep precipitation and wind on the right, wrapping on small screens. */}
              <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-1.5 text-xs text-gray-700">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <CloudRain aria-hidden="true" className="h-4 w-4 text-gray-500" />
                  {data.provider === "engine" ? `Precip. ${dailyPrecip(day)}` : <>Precip. {number(day.pop, "%")}</>}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Wind aria-hidden="true" className="h-4 w-4 text-gray-500" />
                  Wind {wind(day.wind)}
                </span>
              </div>
            </div>
          )}

          {/* The location selector stays full-width and visible, below the forecast like before. */}
          {point && (
            <div className="mt-4 flex min-w-0 items-center gap-2">
              <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-500" />
              <div className="min-w-0 flex-1">
                <StopSelectPicker
                  label="Day forecast location"
                  hideLabel
                  value={point.id}
                  options={points.map(item => ({
                    value: item.id,
                    label: locationLabels.get(item.id) ?? item.name,
                    icon: item.kind ? (
                      <span style={{ color: waypointType(item.kind).color }}>
                        <WaypointIcon kind={item.kind} className="h-4 w-4" />
                      </span>
                    ) : <MapPin className="h-4 w-4 text-gray-500" />,
                  }))}
                  onChange={nextId => {
                    setSelected(nextId);
                    const nextPoint = points.find(entry => entry.id === nextId);
                    if (nextPoint) onLocationChange?.(nextPoint);
                    setDetailsError("");
                  }}
                />
              </div>
            </div>
          )}

          {daylight && (
            <div className="mt-4 border-t border-gray-200/80 pt-3">
              <div className="flex flex-wrap items-center gap-x-7 gap-y-2 text-sm">
                <span className="inline-flex items-center gap-2">
                  <Sunrise className="h-4 w-4 shrink-0 text-green-800" aria-hidden="true" />
                  <span className="text-gray-600">Sunrise</span>
                  <strong className="font-semibold tabular-nums text-gray-900">
                    {daylight.sunriseMinutes != null ? clockLabel(daylight.sunriseMinutes) : "Unavailable"}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-2">
                  <Sunset className="h-4 w-4 shrink-0 text-green-800" aria-hidden="true" />
                  <span className="text-gray-600">Sunset</span>
                  <strong className="font-semibold tabular-nums text-gray-900">
                    {daylight.sunsetMinutes != null ? clockLabel(daylight.sunsetMinutes) : "Unavailable"}
                  </strong>
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-gray-500">Times from {daylight.zone}</p>
            </div>
          )}

          {error && data && <p role="status" className="mt-2 text-xs text-amber-800">Could not refresh; showing previously loaded data.</p>}
          {alertsUnknown && (
            <p role="status" className="mt-2 text-xs text-amber-900">Official weather alert status couldn&apos;t be checked.</p>
          )}
          {actualAlerts.length > 0 && (
            <details className="group mt-4 rounded-lg border border-gray-200/80 bg-white px-3 py-3 text-xs text-gray-800">
              <summary className="flex cursor-pointer list-none items-center gap-2 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 [&::-webkit-details-marker]:hidden">
                <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-600" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-gray-900">
                    {actualAlerts.length} active ECCC {actualAlerts.length === 1 ? "alert" : "alerts"}
                  </span>
                  <span className="mt-0.5 block truncate text-gray-500">
                    {actualAlerts.length === 1 ? actualAlerts[0].area : "Current weather alerts for this location"}
                  </span>
                </span>
                <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-500 transition-transform group-open:rotate-180" />
              </summary>
              <div className="mt-3 space-y-3 pl-6 text-gray-700">
                <p className="text-gray-500">These are current alerts, not necessarily alerts for your trip date.</p>
                {actualAlerts.map(alert => (
                  <div key={alert.id}>
                    <p className="font-semibold text-gray-900">{alert.title} · {alert.area}</p>
                    <p className="mt-1 whitespace-pre-wrap leading-relaxed">{alert.text}</p>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      </section>
    );
  }

  return (
    <section id="weather" aria-label="Trip forecast" className="scroll-mt-20 min-w-0 border-b border-gray-200 pb-6 text-sm text-gray-800">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div><h2 className="text-xl font-bold tracking-tight text-gray-950">Weather</h2>
          {data && <p className="mt-1 text-xs text-gray-500" aria-live="polite">{isLoading ? "Checking for updates…" : `Updated ${timeLabel(data.generated, zone)} · Local time`}</p>}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {gearIssueCount > 0 && <a href="#compatibility-details" className="text-xs font-medium text-green-800 hover:underline">Gear checks ({gearIssueCount})</a>}
          <div className="flex min-w-0 max-w-full items-center gap-2" title={point?.name}>
            <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-green-800" />
            <label htmlFor={controlId} className="sr-only">Forecast location</label>
            {point ? <FormSelect id={controlId} value={point.id} aria-label="Forecast location" onChange={event => {
              setSelected(event.target.value);
              const nextPoint = points.find(entry => entry.id === event.target.value);
              if (nextPoint) onLocationChange?.(nextPoint);
            }} className="min-w-0 max-w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium">
              {points.map(item => <option key={item.id} value={item.id}>{locationLabels.get(item.id) ?? item.name}</option>)}
            </FormSelect> : <span className="text-gray-500">No route waypoints available</span>}
          </div>
          <button type="button" title="Refresh forecast" aria-label="Refresh forecast" disabled={!point || isLoading} onClick={() => { setUpdating(true); forceNext.current = true; setRevision(n => n + 1); }} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            <RefreshCw aria-hidden="true" className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>
      {!point ? <p className="rounded-lg border border-dashed border-gray-300 p-5 text-gray-600">Add a Canadian route waypoint to see the forecast.</p>
      : !data ? <div role={error ? "alert" : "status"} className="rounded-lg border border-gray-200 p-5 text-gray-600">{error ? `${error} Use Refresh to try again.` : `Loading forecast for ${locationLabels.get(point.id) ?? point.name}…`}</div>
      : <div className="min-w-0 space-y-5">
        {error && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">Could not refresh. Showing the previously loaded forecast.</p>}
        {data.alerts.status !== "ok" && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">Official alert status unavailable. Do not assume there are no warnings.</p>}
        {warningCount > 0 && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden="true" />{warningCount} active ECCC {warningCount === 1 ? "alert" : "alerts"}</p>
          <p className="mt-1 text-xs">Current alerts for this location, not predictions for your trip date.</p>
          {data.alerts.items.map(alert => <details key={alert.id} className="mt-2 border-t border-amber-200 pt-2"><summary className="cursor-pointer font-medium">{alert.title} · {alert.area}</summary><p className="mt-2 whitespace-pre-wrap text-xs">{alert.text}</p></details>)}
        </div>}
        {tripStart && !tripCovered && <p className="text-xs text-amber-900">Your trip dates are outside the available forecast.</p>}
        <section aria-label="Forecast by day" className="min-w-0">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-950">Daily forecast</h3>
            <div className="flex items-center gap-1.5">
              <span className="mr-1 text-xs text-gray-500">{days.length} days</span>
              <StripArrows label="forecast days" state={dayArrows} strip={dayStrip}/>
            </div>
          </div>
          {days.length ? <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div ref={dayStrip} className="flex min-w-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Select forecast day">
            {days.map(item => {
              const sky = forecastSky(data.hourly.filter(hour => (data.engineLocalTimes?.[hour.time]?.slice(0,10) ?? dateKey(hour.time, zone)) === item.date),engine);
              const coverage = dayCoverage(item,engine);
              const active = item.date === selectedDate;
              return <button key={item.date} type="button" aria-pressed={active} title={sky.detail} aria-label={`${shortDate(item.date)}, ${coverage === "unavailable" ? "forecast unavailable" : `${sky.label}, high ${temp(item.high,true)}, low ${temp(item.low,true)}, ${engine?dailyPrecip(item):number(item.pop,"%")}`}${isTripDay(item.date)?", trip day":""}`} onClick={() => setDateChoice({key:coordinates,date:item.date})} className={`relative flex min-h-[166px] min-w-[103px] shrink-0 basis-[max(103px,calc(100%/7))] snap-start flex-col items-center justify-start gap-2 border-l border-gray-200 px-2 pb-3 pt-4 text-center first:border-l-0 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-green-700 ${active ? "bg-green-50/70 after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-green-700" : "hover:bg-gray-50"}`}>
                <span className="space-y-0.5"><span className="block text-sm font-semibold leading-tight text-gray-950">{new Date(`${item.date}T12:00:00Z`).toLocaleDateString("en-CA",{timeZone:"UTC",weekday:"short"})}</span>
                <span className="block text-xs leading-tight text-gray-500">{new Date(`${item.date}T12:00:00Z`).toLocaleDateString("en-CA",{timeZone:"UTC",month:"short",day:"numeric"})}</span></span>
                <SkyIcon kind={coverage==="unavailable"?"unknown":sky.kind} className="my-0.5 h-10 w-10" />
                <span className="flex items-baseline justify-center gap-1.5 whitespace-nowrap tabular-nums"><span className="text-[23px] font-bold leading-none tracking-tight text-gray-950">{temp(item.high)}</span><span className="text-[15px] font-medium leading-none text-gray-500">{temp(item.low)}</span></span>
                <span className="text-xs tabular-nums text-blue-700">{engine?amount(item.precipMm):number(item.pop,"%")}</span>
                <span className="flex min-h-4 flex-wrap items-center justify-center gap-x-1 text-[10px] leading-4">{isTripDay(item.date)&&<span className="inline-flex items-center gap-1 font-medium text-green-800"><span className="h-1.5 w-1.5 rounded-full bg-green-700"/>Trip day</span>}{coverage!=="available"&&<span className="text-gray-600">{coverage==="partial"?"Partial":"Unavailable"}</span>}</span>
              </button>;
            })}
            </div>
          </div> : <p className="text-sm text-gray-600">No forecast days available.</p>}
        </section>
        {selectedDay && <section aria-label="Selected day forecast" className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-4">
            <div><h3 className="text-lg font-semibold tracking-tight text-gray-950">{new Date(`${selectedDay.date}T12:00:00Z`).toLocaleDateString("en-CA",{timeZone:"UTC",weekday:"long",month:"long",day:"numeric"})}</h3><p className="mt-0.5 text-sm text-gray-500">{dayCoverage(selectedDay,engine)==="unavailable"?"Forecast unavailable":selectedSky.label}{dayCoverage(selectedDay,engine)==="partial"?" · Partial forecast":""}{rangeLoading&&rangeNeeded?" · Updating…":""}</p></div>
            {isTripDay(selectedDay.date)&&<span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-xs font-medium text-green-800"><span className="h-1.5 w-1.5 rounded-full bg-green-700"/>Trip day</span>}
          </div>
          {dayCoverage(selectedDay,engine)==="unavailable" ? <p className="text-sm text-gray-600">No model data is available for this day.</p> : <>
            <div className={`tp-weather-metrics grid grid-cols-2 gap-y-4 border-y sm:grid-cols-3 border-gray-100 py-4 ${engine?"lg:grid-cols-6":"lg:grid-cols-4"}`}>
              {[
                {label:engine?"Precipitation":"Precip. chance",value:engine?dailyPrecip(selectedDay):number(selectedDay.pop,"%"),note:engine?"Daily total":"Daily maximum",Icon:Droplets},
                {label:"Wind",value:wind(selectedDay.wind),note:"Maximum",Icon:Wind},
                {label:"Gusts",value:wind(selectedDay.gust),note:"Maximum",Icon:Wind},
                ...(engine?[{label:"Snow depth",value:amount(selectedDay.snowDepth,"cm"),note:"End of day",Icon:Snowflake},{label:"Humidity",value:number(selectedDay.humidity,"%"),note:"Daily average",Icon:Droplets}]:[]),
                {label:"Cloud cover",value:number(selectedDay.cloudCover,"%"),note:"Daily average",Icon:Cloud},
              ].map(({label,value,note,Icon},i)=><div key={label} className={`min-w-0 px-2.5 sm:px-4 ${i===0?"pl-0 sm:pl-0":"border-l border-gray-100"} max-sm:[&:nth-child(odd)]:border-l-0 sm:max-lg:[&:nth-child(4)]:border-l-0`}><p title={engine && label === "Precipitation" ? "Total precipitation, including snow as melted water." : undefined} className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500 sm:text-xs"><Icon className="h-4 w-4 shrink-0" aria-hidden="true"/>{label}</p><p className="mt-1.5 break-words text-base font-semibold leading-tight tracking-tight tabular-nums text-gray-950 sm:text-lg">{value}</p><p className="mt-1 text-[11px] text-gray-500">{note}</p></div>)}
            </div>
            <div className="mt-5">
              <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold text-gray-950">{engine?"Hourly forecast":"Forecast samples"}</h4><span className="text-xs text-gray-500">Local time · °{temperatureUnit.toUpperCase()}</span></div>
              {selectedSlots.length ? <>
                <TemperatureCurve key={hourKey} slots={selectedSlots} precipScale={precipScale} hourly={engine} completeDay={dayCoverage(selectedDay,engine)==="available" && (selectedDay.precipCoveredHours ?? 0) >= (selectedDay.dayHours ?? 24) - 0.00001} zone={zone} unit={temperatureUnit} selected={selectedHour} onSelect={time=>chooseHour(time,true)} />
                <div className="mt-4 border-t border-gray-100 pt-3">
                  <div className="mb-2 flex justify-end gap-1.5"><StripArrows label="forecast hours" state={hourArrows} strip={hourStrip}/></div>
                  <div key={selectedDate} ref={hourStrip} className="flex min-w-0 snap-x overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Weather by hour">
                  {selectedSlots.map(slot => {
                    const hour=slot.sample, condition=forecastSky(hour?[hour]:[],engine);
                    const estimated=Boolean(hour?.estimatedFields?.length), transition=hour?.qualityFlags?.includes("model_transition");
                    return <button type="button" key={slot.time} data-forecast-hour={slot.time} aria-pressed={selectedHour===slot.time} onClick={()=>chooseHour(slot.time)} className={`flex min-w-[76px] shrink-0 basis-[max(76px,calc(100%/12))] snap-start flex-col items-center gap-2 rounded-md px-1 py-2.5 text-center focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-green-700 ${selectedHour===slot.time?"bg-green-50/80":"hover:bg-gray-50"}`} title={hour?`${condition.label} · ${hour.model}${estimated?" · Contains estimated fields":""}${transition?" · Model change":""}`:"Forecast unavailable"} aria-label={`${hourLabel(slot.time,zone,slot.localTime)}, ${condition.label}, ${temp(hour?.temperature,true)}, ${engine?`preceding-hour precipitation ${amount(hour?.precipMm)}`:`precipitation chance ${number(hour?.pop,"%")}`}, wind ${wind(hour?.wind)}${estimated?", estimated fields":""}${transition?", model change":""}`}>
                      <span className="whitespace-nowrap text-[11px] font-medium text-gray-500">{hourLabel(slot.time,zone,slot.localTime)}</span>
                      <SkyIcon kind={condition.kind} className="h-7 w-7" night={isNightSample(slot.time,zone,selectedDaylight,slot.localTime)} />
                      <span className="text-base font-semibold leading-none tabular-nums text-gray-950">{temp(hour?.temperature)}</span>
                      <span title={engine?"Precipitation during the preceding hour, including snow as melted water.":"Model precipitation chance"} className={`text-[11px] tabular-nums ${(engine?hour?.precipMm??0:hour?.pop??0)>0?"text-blue-700":"text-gray-500"}`}>{engine?amount(hour?.precipMm):number(hour?.pop,"%")}</span>
                      <span className="whitespace-nowrap text-[11px] tabular-nums text-gray-600">{wind(hour?.wind)}</span>
                      {!hour?<span className="text-[10px] text-gray-500">Unavailable</span>:transition?<span className="text-[10px] text-gray-500">Model change</span>:null}
                    </button>;
                  })}
                  </div>
                </div>
              </> : <p className="mt-3 text-xs text-gray-500">No forecast samples for this day.</p>}
              {!engine && (data.sampleDensity!=="detail" || data.deadlineReached) && <button type="button" disabled={detailsLoading||isLoading} onClick={()=>{void loadDetails(data.sampleDensity==="detail");}} className="mt-3 text-xs font-semibold text-green-800 underline disabled:opacity-50">{detailsLoading?"Loading…":data.sampleDensity==="detail"?"Retry missing samples":"Load detailed samples"}</button>}
              {detailsError&&<p role="alert" className="mt-2 text-xs text-amber-900">{detailsError}</p>}
            </div>
          </>}
        </section>}
        <footer className="text-xs leading-relaxed text-gray-500">
          <p>Source: ECCC {engine ? "via TrailPicker Weather Engine" : "GeoMet"}. <span title="These forecasts are not elevation-corrected and do not assess terrain or avalanche hazards.">Forecasts are model-based and may differ from actual trail conditions.</span>{engine && " Some hourly values are interpolated."} {footerModels.length === 1 ? "Model used" : "Models used"}: {footerModels.join(", ") || "Unavailable"}.</p>
        </footer>
      </div>}
    </section>
  );
}

function hourLabel(time:string,zone:string,localTime?:string) {
  return formatForecastHour(time,zone,localTime);
}

function isNightSample(time:string, zone:string, solar:DaylightResult|null,localTime?:string):boolean {
  if (!solar) return false;
  if (solar.reason === "polar-night") return true;
  if (solar.sunriseMinutes == null || solar.sunsetMinutes == null) return false;
  // Match the existing solar helper's permanent BC civil-time correction.
  const civilZone=zone==="America/Vancouver"&&dateKey(time,zone)>="2026-11-01"?"America/Phoenix":zone;
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:civilZone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(time));
  const minutes=localTime ? Number(localTime.slice(11,13))*60+Number(localTime.slice(14,16)) : Number(parts.find(p=>p.type==="hour")?.value)*60+Number(parts.find(p=>p.type==="minute")?.value);
  return minutes<solar.sunriseMinutes||minutes>=solar.sunsetMinutes;
}

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}
function observeStrip(strip:HTMLDivElement, update:(state:{prev:boolean;next:boolean})=>void) {
  const measure = () => update({prev:strip.scrollLeft>2,next:strip.scrollLeft+strip.clientWidth<strip.scrollWidth-2});
  measure();
  strip.addEventListener("scroll",measure,{passive:true});
  const observer = new ResizeObserver(measure);
  observer.observe(strip);
  return () => {observer.disconnect();strip.removeEventListener("scroll",measure);};
}
function StripArrows({label,state,strip}:{label:string;state:{prev:boolean;next:boolean};strip:{current:HTMLDivElement|null}}) {
  return <>{[-1,1].map(direction=><button key={direction} type="button" disabled={direction<0?!state.prev:!state.next} aria-label={`${direction<0?"Previous":"Next"} ${label}`} onClick={()=>{const el=strip.current;if(el)el.scrollBy({left:direction*el.clientWidth,behavior:scrollBehavior()});}} className="grid h-7 w-7 place-items-center rounded-md border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 focus-visible:outline-green-700 disabled:cursor-default disabled:opacity-35">{direction<0?<ChevronLeft className="h-4 w-4"/>:<ChevronRight className="h-4 w-4"/>}</button>)}</>;
}

function TemperatureCurve({slots,precipScale,hourly,completeDay,zone,unit,selected,onSelect}:{slots:ForecastSlot[];precipScale:number;hourly:boolean;completeDay:boolean;zone:string;unit:"c"|"f";selected:string|null;onSelect:(time:string)=>void}) {
  const host=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(720);
  const [hover,setHover]=useState<string|null>(null);
  useEffect(()=>{
    const el=host.current;if(!el)return;
    const measure=()=>setWidth(Math.max(1,Math.round(el.clientWidth)));
    measure();const observer=new ResizeObserver(measure);observer.observe(el);return()=>observer.disconnect();
  },[]);
  const segments=temperatureSegments(slots,value=>temperatureNumber(value,unit),hourly);
  const values=segments.flatMap(segment=>segment.map(p=>p.value));
  const bars=hourly?precipitationBars(slots):[];
  const {maxPrecip,hasPrecip,showPrecip}=precipitationChartState(bars,completeDay);
  const first=Date.parse(slots[0].time),last=Date.parse(slots[slots.length-1].time);
  const left=width<420?25:32,right=width<420?25:32;
  const plotWidth=Math.max(1,width-left-right);
  const x=(time:string)=>slots.length===1?left+plotWidth/2:left+(Date.parse(time)-first)/Math.max(3600000,last-first)*plotWidth;
  const top=22,bottom=98,precipTop=124,precipBottom=159;
  const freezing=unit==="f"?32:0;
  const min=values.length?Math.min(...values):freezing,max=values.length?Math.max(...values):freezing;
  const pad=Math.max(1,(max-min)*.15),low=min-pad,high=max+pad;
  const y=(value:number)=>bottom-(value-low)/(high-low)*(bottom-top);
  const base=showPrecip?precipBottom:bottom,height=base+24;
  const labels=chartLabelSlots(slots,width<500?5:9);
  const timeLabels=chartLabelSlots(slots,width<500?4:7);
  const active=slots.find(slot=>slot.time===(hover||selected));
  const activeTemp=active?temperatureNumber(active.sample?.temperature,unit):null;
  const barWidth=Math.min(22,Math.max(2,plotWidth/Math.max(1,(last-first)/3600000)*.62));
  return <div ref={host} className="relative mt-3 min-w-0" onPointerLeave={()=>setHover(null)}>
    {!values.length&&!hasPrecip?<p className="py-4 text-xs text-gray-500">No temperature or precipitation samples available.</p>:<>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} className="block overflow-visible" role="group" aria-label={showPrecip?"Hourly temperature and precipitation forecast":"Hourly temperature forecast"}>
        {values.length>0&&<>
          {freezing>=low&&freezing<=high&&<line x1={left} x2={width-right} y1={y(freezing)} y2={y(freezing)} stroke="#cbd5e1" strokeDasharray="3 4"/>}
          {segments.map((segment,i)=><g key={i}>
            {segment.length>1&&<path d={`M${x(segment[0].time)} ${bottom} ${segment.map(p=>`L${x(p.time)} ${y(p.value)}`).join(" ")} L${x(segment[segment.length-1].time)} ${bottom} Z`} fill="#eaf4ed"/>}
            <polyline points={segment.map(p=>`${x(p.time)},${y(p.value)}`).join(" ")} stroke="#177044" strokeWidth="2.3" fill="none" strokeLinejoin="round" strokeLinecap="round"/>
            {segment.filter(p=>segment.length===1||labels.some(slot=>slot.time===p.time)).map(p=><g key={p.time}><circle cx={x(p.time)} cy={y(p.value)} r="2.7" fill="#177044"/><text x={x(p.time)} y={y(p.value)-9} textAnchor="middle" fontSize="12" fontWeight="600" fill="#374151">{Math.round(p.value)}°</text></g>)}
          </g>)}
        </>}
        {showPrecip&&<g aria-label="Preceding-hour precipitation, millimetres. Positive amounts below 0.1 mm are shown as fixed small markers.">
          <line x1={left} x2={width-right} y1={precipBottom} y2={precipBottom} stroke="#e5e7eb"/>
          <text x={left} y={precipTop-7} fontSize="11" fontWeight="500" fill="#64748b">Precipitation · 0–{precipScale} mm</text>
          {maxPrecip>0&&<text x={width-right} y={precipTop-7} fontSize="10" textAnchor="end" fill="#64748b">Peak {amount(maxPrecip)}</text>}
          {bars.map(bar=>bar.value==null?<line key={bar.time} x1={x(bar.time)-barWidth/3} x2={x(bar.time)+barWidth/3} y1={precipBottom-2} y2={precipBottom-2} stroke="#94a3b8" strokeDasharray="2 2"><title>Precipitation unavailable</title></line>:bar.value>0?<rect key={bar.time} x={x(bar.time)-barWidth/2} width={barWidth} y={precipBottom-precipitationBarHeight(bar.value,precipScale,precipBottom-precipTop)} height={precipitationBarHeight(bar.value,precipScale,precipBottom-precipTop)} rx="1" fill="#91b6d0"><title>{hourLabel(bar.time,zone,slots.find(slot=>slot.time===bar.time)?.localTime)} · {amount(bar.value)}</title></rect>:null)}
        </g>}
        {timeLabels.map(slot=><text key={slot.time} x={x(slot.time)} y={height-5} textAnchor="middle" fontSize="10" fill="#64748b">{hourLabel(slot.time,zone,slot.localTime)}</text>)}
        {active&&<g pointerEvents="none"><line x1={x(active.time)} x2={x(active.time)} y1="10" y2={base} stroke="#729284" strokeDasharray="3 3"/>{activeTemp!=null&&<circle cx={x(active.time)} cy={y(activeTemp)} r="4.5" fill="#177044" stroke="white" strokeWidth="2"/>}</g>}
        {slots.map((slot,i)=>{const before=i===0?Math.max(0,x(slot.time)-barWidth/2):(x(slots[i-1].time)+x(slot.time))/2;const after=i===slots.length-1?Math.min(width,x(slot.time)+barWidth/2):(x(slots[i+1].time)+x(slot.time))/2;return <rect key={slot.time} x={before} y="0" width={Math.max(1,after-before)} height={base} fill="transparent" className="cursor-crosshair" onPointerEnter={()=>setHover(slot.time)} onClick={()=>onSelect(slot.time)}><title>{hourLabel(slot.time,zone,slot.localTime)} · {slot.sample?.temperature==null?"Temperature unavailable":`${temperatureNumber(slot.sample.temperature,unit)?.toFixed(1)}°${unit.toUpperCase()}`}{hourly?` · ${amount(slot.sample?.precipMm)}`:""}</title></rect>;})}
      </svg>
      {active&&hover&&<div className="pointer-events-none absolute z-10 w-[126px] rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs shadow-sm" style={{left:Math.max(0,Math.min(width-126,x(active.time)-63)),top:0}}><p className="font-medium text-gray-600">{hourLabel(active.time,zone,active.localTime)}</p><p className="mt-0.5 text-base font-semibold tabular-nums text-gray-950">{activeTemp==null?"—":`${activeTemp.toFixed(1)}°${unit.toUpperCase()}`}</p>{hourly&&<p className={`mt-0.5 ${(active.sample?.precipMm??0)>0?"text-blue-700":"text-gray-500"}`}>{amount(active.sample?.precipMm)}</p>}</div>}
      {hourly&&!hasPrecip&&<p className="mt-1 text-xs text-gray-500">Hourly precipitation unavailable.</p>}
      {showPrecip&&maxPrecip===0&&<p className="mt-1 text-xs text-gray-500">No precipitation in available hourly samples.</p>}
    </>}
  </div>;
}






