import { osmSourceReliability, parseOsmWaterSource, type OsmWaterMatch } from './osm-water-source';
import { normalizeWaterReliability, type ResourceAnnotation } from './trip-resources';
import type { Waypoint } from './trip-planner';

/** Legacy non-unknown values are treated as deliberate manual choices. */
export function canAutoDetectWater(point: Waypoint): boolean {
  const r = point.resource;
  return point.kind === 'water' && r?.reliabilityOrigin !== 'manual' && (r?.reliabilityOrigin === 'osm' || normalizeWaterReliability(r?.waterReliability) === 'unknown');
}
export function clearMovedOsmSource(resource?: ResourceAnnotation): ResourceAnnotation | undefined {
  if (!resource?.osmSource && resource?.reliabilityOrigin !== 'osm') return resource;
  const next = { ...resource };
  delete next.osmSource;
  if (next.reliabilityOrigin === 'osm') { delete next.reliabilityOrigin; next.waterReliability = 'unknown'; next.refillConfirmed = false; }
  return next;
}
export function applyOsmWaterMatch(point: Waypoint, match: unknown, expected: [number, number]): Waypoint {
  if (point.kind !== 'water' || point.lat !== expected[0] || point.lng !== expected[1] || !canAutoDetectWater(point)) return point;
  const row = match as Partial<OsmWaterMatch> | null;
  const source = parseOsmWaterSource(row?.source);
  if (!row || !source || osmSourceReliability(source) !== row.reliability || (row.reliability !== 'seasonal' && row.reliability !== 'reliable')) return point;
  return { ...point, resource: { ...point.resource, waterReliability: row.reliability, reliabilityOrigin: 'osm', osmSource: source, refillConfirmed: false } };
}
