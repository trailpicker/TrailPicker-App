"use client";
import {
  mainDistanceM,
  mainLines,
  mainSections,
  mainDistanceTo,
  segmentMetrics,
  profileFor,
  elevationData,
  mapData,
} from "@/lib/berg-lake-network";
import { sections, guideSources } from "@/lib/berg-lake-guide";
import { Evidence } from "./BergGuideNotes";
import { MapPin } from "lucide-react";
export function km(m: number | null) {
  return m == null ? "—" : (m / 1000).toFixed(1) + " km";
}
const format = (n: number | null) =>
  n == null ? "—" : Math.round(n / 10) * 10 + " m";
export function BergElevation({ selection }: { selection: string | null }) {
  const active = sections.find((s) => s.id === selection);
  const profile = profileFor(active?.id ?? null);
  if (!profile.length) return null;
  const end = profile.at(-1)![0];
  const min = Math.floor(Math.min(...profile.map((p) => p[1])) / 100) * 100;
  const max =
    Math.ceil(Math.max(...profile.map((p) => p[1])) / 100) * 100 || min + 100;
  const y = (h: number) => 132 - ((h - min) / Math.max(1, max - min)) * 110;
  const x = (d: number) => 54 + (d / Math.max(1, end)) * 520;
  const track = profile
    .map(([d, h]) => x(d).toFixed(1) + "," + y(h).toFixed(1))
    .join(" ");
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold">Elevation profile</h3>
        <span className="text-xs text-slate-500">
          {active?.title ?? "Main corridor"} · {km(end)}
        </span>
      </div>
      <svg
        viewBox="0 0 600 165"
        className="mt-3 w-full"
        role="img"
        aria-label={
          "Estimated elevation profile " + (active?.title ?? "main corridor")
        }
      >
        {[min, (min + max) / 2, max].map((v) => (
          <g key={v}>
            <line x1="54" x2="574" y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
            <text
              x="48"
              y={y(v) + 4}
              fontSize="11"
              textAnchor="end"
              fill="#64748b"
            >
              {Math.round(v)} m
            </text>
          </g>
        ))}
        <polygon points={"54,132 " + track + " 574,132"} fill="#dcfce7" />
        <polyline
          points={track}
          fill="none"
          stroke="#166534"
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
        />
        <text x="54" y="154" fontSize="11" fill="#64748b">
          0 km
        </text>
        <text x="574" y="154" textAnchor="end" fontSize="11" fill="#64748b">
          {km(end)}
        </text>
      </svg>
      <p className="text-xs leading-5 text-slate-500">
        Approximate 30 m surface-model samples; not surveyed trail elevations.{" "}
        <a
          href={elevationData.sourceUrl}
          className="underline"
          target="_blank"
          rel="noreferrer"
        >
          Copernicus DEM
        </a>
        .
      </p>
      <details className="mt-2 text-[11px] leading-4 text-slate-500">
        <summary className="cursor-pointer">Elevation data attribution</summary>
        <p className="mt-1">{elevationData.attribution}</p>
      </details>
    </div>
  );
}
export default function BergLakeNetworkStatus({
  selection,
  onLocate,
}: {
  selection: string | null;
  onLocate: (id: string) => void;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">Main trail</h2>
        <span className="font-semibold text-green-900">
          {km(mainDistanceM)} one way
        </span>
      </div>
      <p className="mt-2 text-sm text-slate-600">
        Mapped distance to the Robson Pass campground approach. Segment
        endpoints are nearby trail vertices, not exact tent pads.
      </p>
      <ol className="mt-4 divide-y divide-slate-200">
        {sections.map((s, i) => {
          const line = mainLines[i],
            metrics = segmentMetrics(line)!;
          const end = mainDistanceTo(mainSections[i].toId);
          return (
            <li
              key={s.id}
              className={`py-4 ${selection === s.id ? "bg-green-50/70 -mx-3 px-3 rounded-lg" : ""}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">{s.title}</h3>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    {km(metrics.distanceM)} · +{format(metrics.gainM)} / −
                    {format(metrics.lossM)} estimated · {km(end)} from start
                  </p>
                </div>
                <button
                  onClick={() => onLocate(s.id)}
                  aria-pressed={selection === s.id}
                  className="shrink-0 rounded-md border border-slate-200 px-2.5 py-2 text-xs font-semibold text-green-900 hover:bg-green-50"
                >
                  <MapPin size={14} className="inline mr-1" />
                  Map
                </button>
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                {s.description}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                {s.highlights.join(" · ")} ·{" "}
                <a
                  className="underline"
                  href={guideSources[s.source]}
                  target="_blank"
                  rel="noreferrer"
                >
                  Source
                </a>
              </p>
            </li>
          );
        })}
      </ol>
      <Evidence />
      <p className="text-xs text-slate-500">
        Mapping snapshot: {mapData.retrieved}. Distance and elevation are
        estimates, not current trail-survey measurements.
      </p>
    </section>
  );
}
