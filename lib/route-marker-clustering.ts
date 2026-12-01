/**
 * View-only map marker layout for the Trip Planner.
 * Never mutate/dedupe saved waypoints: the route and itinerary still need each stop.
 */
import type { Waypoint } from "./trip-planner";
import { isSharedOvernightStop } from "./shared-overnight-stop";

export type DisplayStop = { key: string; members: { point: Waypoint; order: number }[]; lat: number; lng: number };
export type ProjectedStop = { key: string; x: number; y: number };
export type MarkerCluster = { key: string; keys: string[]; x: number; y: number };

/** Only collapse a true consecutive overnight handoff, not a loop or two different resources. */
export function displayStops(points: readonly Waypoint[]): DisplayStop[] {
  const results: DisplayStop[] = [];
  points.forEach((point, index) => {
    const previous = index ? points[index - 1] : undefined;
    const last = results[results.length - 1];
    if (last && previous && previous.kind === point.kind && isSharedOvernightStop(previous, point)) {
      last.members.push({ point, order: index + 1 });
    } else {
      results.push({ key: point.id, members: [{ point, order: index + 1 }], lat: point.lat, lng: point.lng });
    }
  });
  return results;
}

/**
 * Zoom-dependent, pixel-distance clustering, without arbitrary grid boundaries.
 * We bound each cluster around its centroid rather than chaining neighbors:
 * a long hiking route must not disappear into one enormous pin.
 */
export function clusterProjectedStops(stops: readonly ProjectedStop[], radiusPx = 39): MarkerCluster[] {
  const radiusSq = radiusPx * radiusPx;
  const groups: { keys: string[]; members: ProjectedStop[]; x: number; y: number }[] = [];
  for (const stop of stops) {
    let closest: typeof groups[number] | undefined;
    let closestDistance = Infinity;
    for (const group of groups) {
      const dx = stop.x - group.x, dy = stop.y - group.y;
      const distanceSq = dx * dx + dy * dy;
      // A bounded diameter prevents a chain of nearby trail stops from
      // becoming a single cluster stretched across the entire visible route.
      if (distanceSq > radiusSq || distanceSq >= closestDistance) continue;
      if (group.members.some(member => {
        const mx = member.x - stop.x, my = member.y - stop.y;
        return mx * mx + my * my > (2 * radiusPx) ** 2;
      })) continue;
      closest = group;
      closestDistance = distanceSq;
    }
    if (closest) {
      closest.keys.push(stop.key);
      closest.members.push(stop);
      const n = closest.members.length;
      closest.x += (stop.x - closest.x) / n;
      closest.y += (stop.y - closest.y) / n;
    } else {
      groups.push({ keys: [stop.key], members: [stop], x: stop.x, y: stop.y });
    }
  }
  return groups.map(group => ({
    key: group.keys.slice().sort().join("|"),
    keys: group.keys,
    x: group.x, y: group.y,
  }));
}

/** Leave room for the complete pin, including the numbered badge and selection ring. */
export const STOP_MARKER_CLEARANCE = 58;
export const INSERT_MARKER_MIN_ZOOM = 15;
export type PixelPoint = { x: number; y: number };

/** Stable, count-aware temporary offsets. Small clusters spread evenly around
 * their center; larger ones use concentric rings. Existing visible markers
 * are obstacles, not candidates for relocation. */
export function spiderfyOffsets(count: number, obstacles: readonly PixelPoint[] = []): [number, number][] {
  if (!Number.isSafeInteger(count) || count < 1) return [];
  const offsets: [number, number][] = [];
  let ring = 1;
  while (offsets.length < count) {
    const slots = Math.min(count - offsets.length, ring * 6 + 2);
    const radius = Math.max(ring * STOP_MARKER_CLEARANCE, slots > 1 ? (STOP_MARKER_CLEARANCE + 2) / (2 * Math.sin(Math.PI / slots)) : 0);
    const start = slots === 2 ? 0 : -Math.PI / 2;
    for (let i = 0; i < slots; i++) {
      const angle = start + i * 2 * Math.PI / slots;
      // Search outward along this ray when a neighboring marker occupies it.
      let distance = radius;
      let x: number, y: number;
      do {
        x = Math.round(Math.cos(angle) * distance);
        y = Math.round(Math.sin(angle) * distance);
        distance += STOP_MARKER_CLEARANCE;
      } while (obstacles.some(o => Math.hypot(o.x - x, o.y - y) < STOP_MARKER_CLEARANCE) ||
        offsets.some(([ox, oy]) => Math.hypot(ox - x, oy - y) < STOP_MARKER_CLEARANCE));
      offsets.push([x, y]);
    }
    ring++;
  }
  return offsets;
}

/** Filter editor-only insertion handles by screen-space clearance. Preserve the
 * candidate indices (the insertion index is part of the route editing contract). */
export function visibleInsertionIndices(candidates: readonly PixelPoint[], obstacles: readonly PixelPoint[], zoom: number): number[] {
  if (zoom < INSERT_MARKER_MIN_ZOOM) return [];
  const occupied = [...obstacles];
  const indices: number[] = [];
  candidates.forEach((candidate, index) => {
    if (occupied.some(point => Math.hypot(point.x - candidate.x, point.y - candidate.y) < STOP_MARKER_CLEARANCE)) return;
    indices.push(index);
    occupied.push(candidate);
  });
  return indices;
}
