"use client";
import { useEffect, useMemo, useState } from "react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import { LocateFixed } from "lucide-react";
import {
  mapData,
  allPins,
  nodeName,
  type Position,
} from "@/lib/berg-lake-network";
import type { MapProps } from "./BergLakeMap";
import CtrlWheelZoom from "./CtrlWheelZoom";
import "leaflet/dist/leaflet.css";
const latlng = (p: Position): [number, number] => [p[1], p[0]];
function Controller({
  positions,
  selected,
}: {
  positions: Position[];
  selected: Position[];
}) {
  const map = useMap();
  useEffect(() => {
    if (positions.length)
      map.fitBounds(positions.map(latlng), {
        padding: [30, 30],
        maxZoom: 13,
        animate: false,
      });
  }, [map, positions]);
  useEffect(() => {
    if (selected.length === 1) map.panTo(latlng(selected[0]));
    else if (selected.length > 1)
      map.fitBounds(selected.map(latlng), { padding: [35, 35], maxZoom: 15 });
  }, [map, selected]);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const r = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    r.observe(map.getContainer());
    return () => r.disconnect();
  }, [map]);
  return (
    <button
      type="button"
      aria-label="Fit map"
      onClick={() =>
        positions.length &&
        map.fitBounds(positions.map(latlng), { padding: [30, 30], maxZoom: 13 })
      }
      className="absolute right-3 top-3 z-[800] rounded-md border border-slate-200 bg-white p-2 shadow-sm"
    >
      <LocateFixed size={19} />
    </button>
  );
}
export default function BergLakeMapInner({
  selection,
  mode,
  onSelect,
}: MapProps) {
  const [tileError, setTileError] = useState(false);
  const lines = useMemo(
    () =>
      mapData.segments.filter(
        (s) =>
          mode === "all" ||
          (mode === "side" ? s.routeId !== "main" : s.routeId === "main"),
      ),
    [mode],
  );
  const pins = useMemo(
    () =>
      allPins.filter((p) =>
        mode === "camps"
          ? p.featureType === "campground" || p.id === "trailhead"
          : mode === "side"
            ? true
            : mode === "main"
              ? ![
                  "snowbird-pass",
                  "hargreaves-lake",
                  "reef-icefield",
                  "mist-glacier",
                  "mount-robson",
                  "berg-glacier",
                ].includes(p.id)
              : true,
      ),
    [mode],
  );
  const positions = useMemo(
    () => [
      ...lines.flatMap((s) => s.geometry),
      ...pins.map((p) => p.coordinate),
    ],
    [lines, pins],
  );
  const selected = useMemo(() => {
    const point = pins.find((p) => p.id === selection);
    if (point) return [point.coordinate];
    return lines
      .filter((s) => s.id === selection || "route:" + s.routeId === selection)
      .flatMap((s) => s.geometry);
  }, [pins, lines, selection]);
  return (
    <div className="relative isolate">
      <MapContainer
        center={[53.11, -119.19]}
        zoom={11}
        scrollWheelZoom={false}
        className={`relative z-0 w-full ${mode === "main" ? "h-[340px] sm:h-[400px]" : "h-[400px] sm:h-[480px]"}`}
        aria-label="Berg Lake mapped trail overview"
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          referrerPolicy="origin"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          eventHandlers={{ tileerror: () => setTileError(true) }}
        />
        <Controller positions={positions} selected={selected} />
        <CtrlWheelZoom>
          <span className="pointer-events-none absolute bottom-4 left-3 z-[800] rounded bg-white/95 px-2 py-1 text-[11px] font-semibold text-slate-600 shadow">
            Ctrl + scroll to zoom
          </span>
        </CtrlWheelZoom>
        {lines.map((s) => {
          const active =
            selection === s.id || selection === "route:" + s.routeId;
          return (
            <Polyline
              key={s.id}
              positions={s.geometry.map(latlng)}
              pathOptions={{
                color: active
                  ? "#1d4ed8"
                  : s.routeId === "main"
                    ? "#166534"
                    : "#a16207",
                weight: active ? 7 : 4,
                opacity: active ? 1 : 0.85,
                dashArray: s.routeId === "main" ? undefined : "6 6",
              }}
              eventHandlers={{
                click: () =>
                  onSelect(s.routeId === "main" ? s.id : "route:" + s.routeId),
              }}
            >
              <Tooltip sticky>
                {s.routeId === "main"
                  ? "Main trail (mapped)"
                  : nodeName(s.routeId)}
              </Tooltip>
            </Polyline>
          );
        })}
        {pins.map((p) => (
          <CircleMarker
            key={p.id}
            center={latlng(p.coordinate)}
            radius={
              selection === p.id ? 9 : p.featureType === "campground" ? 7 : 5
            }
            pathOptions={{
              color: "#fff",
              weight: 2,
              fillColor:
                selection === p.id
                  ? "#1d4ed8"
                  : p.featureType === "campground"
                    ? "#166534"
                    : "#475569",
              fillOpacity: 1,
            }}
            eventHandlers={{ click: () => onSelect(p.id) }}
          >
            <Tooltip>
              {nodeName(p.id)}
              {p.featureType === "area-label" ? " (area label)" : ""}
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
      {tileError && (
        <div
          role="status"
          className="border-t border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
        >
          Basemap unavailable. Mapped trail lines remain visible.
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-200 px-3 py-2 text-xs text-slate-600">
        <span>
          <i className="mr-1.5 inline-block w-5 border-b-[3px] border-green-700 align-middle" />
          Main corridor
        </span>
        <span>
          <i className="mr-1.5 inline-block w-5 border-b-[3px] border-dashed border-amber-700 align-middle" />
          Side route
        </span>
        <span>
          <i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-green-800 align-middle" />
          Campground
        </span>
        <span>
          <i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-slate-600 align-middle" />
          Landmark
        </span>
      </div>
      <p className="px-3 pb-3 text-xs text-slate-500">
        <a
          className="underline"
          href={mapData.licenseUrl}
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors · ODbL
        </a>{" "}
        ·{" "}
        <a
          href="https://apps.gov.bc.ca/pub/bcgnws/web/"
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          BC geographical names
        </a>{" "}
        · Not live access or navigation.
      </p>
    </div>
  );
}
