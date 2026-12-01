import {
  readWaypoints,
  type PlannerBuild,
  type PlannerDay,
  type Waypoint,
} from "../trip-planner";
export type WeatherPoint = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  elevationM: number | null;
  /** Catalog identity for the same display formatting as Trip Overview. */
  destinationId?: string | null;
  /** Optional original waypoint type for consistent location-picker icons. */
  kind?: Waypoint["kind"];
};
export function weatherPoints(build: PlannerBuild): WeatherPoint[] {
  const points: WeatherPoint[] = readWaypoints(build.routeWaypoints).map(
    (p) => ({
      id: p.id,
      name: p.name,
      lat: p.lat,
      lng: p.lng,
      elevationM: p.elevationM,
      kind: p.kind,
    }),
  );
  if (build.locationLat !== null && build.locationLng !== null)
    points.unshift({
      id: "trip-location",
      name: build.location || "Trip location",
      destinationId: build.destinationId,
      lat: build.locationLat,
      lng: build.locationLng,
      elevationM: null,
    });
  return points;
}
export function dayWeatherPoint(
  day: Pick<PlannerDay, "campsite" | "endLocation" | "startLocation">,
  points: WeatherPoint[],
): string | undefined {
  for (const name of [day.campsite, day.endLocation, day.startLocation]) {
    if (!name?.trim()) continue;
    const matches = points.filter(
      (p) => p.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );
    if (matches.length === 1) return matches[0].id;
  }
  return undefined;
}


