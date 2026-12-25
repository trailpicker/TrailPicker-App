import {
  mainSections,
  mainLines,
  profileFor,
  nodeName,
  distanceM,
  segmentMetrics,
} from "./berg-lake-network";
import { makeBergDraft, bergDaySeed } from "./berg-lake-itinerary";
import type { CampId } from "./berg-lake-guide";
import { completeDaySummaries, computeRouteMetrics } from "./route-metrics";
import { routeForSave } from "./waypoint-map";
import type { Waypoint } from "./trip-planner";
import type { LatLng } from "./trail-routing";

const ids = ["trailhead", ...mainSections.map((s) => s.toId)];
// Interpolate by distance. Raster samples and OSM vertices have different spacing.
function section(i: number, reverse: boolean) {
  const line = mainLines[i],
    profile = profileFor(line.id),
    metrics = segmentMetrics(line);
  if (
    !metrics ||
    !profile.length ||
    metrics.gainM === null ||
    metrics.lossM === null
  )
    throw Error("Incomplete Berg Lake section");
  let d = 0,
    j = 0;
  const heights = line.geometry.map((p, k) => {
    if (k) d += distanceM(line.geometry[k - 1], p);
    while (j + 2 < profile.length && profile[j + 1][0] < d) j++;
    const [a, h] = profile[j],
      [b, z] = profile[j + 1];
    return Math.round((h + (z - h) * Math.min(1, (d - a) / (b - a))) * 10) / 10;
  });
  const geometry = line.geometry.map(([lng, lat]): LatLng => [lat, lng]);
  if (reverse) {
    geometry.reverse();
    heights.reverse();
  }
  return {
    geometry,
    elevationsM: heights,
    distanceM: metrics.distanceM,
    ascentM: reverse ? metrics.lossM : metrics.gainM,
    descentM: reverse ? metrics.gainM : metrics.lossM,
    source: "discover-osm" as const,
  };
}
export function prepareBerg(nights: CampId[], dayIds: string[]) {
  const draft = makeBergDraft(nights);
  if (dayIds.length !== draft.length || new Set(dayIds).size !== dayIds.length)
    throw Error("Invalid day mapping");
  const points: Waypoint[] = [];
  function add(k: number, dayId: string, kind: Waypoint["kind"]) {
    const first = k === 0;
    const line = mainLines[first ? 0 : k - 1],
      index = first ? 0 : -1;
    const [lng, lat] = line.geometry.at(index)!;
    const name = k === 1 ? "Kinney Lake shore" : nodeName(ids[k]);
    points.push({
      id: "berg-" + points.length,
      dayId,
      kind,
      name,
      lat,
      lng,
      elevationM: profileFor(line.id).at(index)![1],
      note:
        kind === "camp"
          ? "Mapped approach. Confirm exact tent pad and reservation."
          : null,
    });
  }
  add(0, dayIds[0], "trailhead");
  draft.forEach((day, i) => {
    const start = ids.indexOf(day.start),
      end = ids.indexOf(day.end);
    if (start < 0 || end < 0) throw Error("Unknown campground");
    if (start === end) {
      add(end, dayIds[i], "camp");
      return;
    }
    const sign = Math.sign(end - start);
    for (let k = start; k !== end; k += sign) {
      const prev = points.at(-1)!;
      add(
        k + sign,
        dayIds[i],
        k + sign === 0 ? "trailhead" : k + sign === end ? "camp" : "waypoint",
      );
      prev.trailToNext = {
        ...section(Math.min(k, k + sign), sign < 0),
        toId: points.at(-1)!.id,
      };
    }
  });
  const route = routeForSave(points);
  const metrics = computeRouteMetrics(
    route,
    dayIds.map((id) => ({ id })),
  );
  if (metrics.unroutedSegments || metrics.unassignedDaySegments)
    throw Error("Route has a disconnected leg");
  const summaries = completeDaySummaries(metrics);
  const days = draft.map((day, i) => {
    const summary = summaries.find((s) => s.dayId === dayIds[i]);
    if (day.start !== day.end && !summary)
      throw Error("Incomplete daily route");
    return {
      ...bergDaySeed(nights, i),
      id: dayIds[i],
      notes:
        "Main trail estimates from OpenStreetMap and Copernicus. Confirm access and campsite reservations. Side trips excluded.",
      ...(summary
        ? {
            distanceKm: summary.distanceKm,
            elevationGainM: summary.elevationGainM,
            elevationLossM: summary.elevationLossM,
            durationMinutes: summary.durationMinutes,
          }
        : {}),
    };
  });
  return { route, days };
}
