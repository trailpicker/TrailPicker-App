/** On-demand, conservative OSM waterway matching. Not a live water report. */
export type OsmElementRef = { type: 'node' | 'way' | 'relation'; id: number };
export type OsmWaterSource = OsmElementRef & {
  detectedAt: string;
  basis?: "explicit" | "osm_default";
  tags: Record<string, string>;
};
export type OsmWaterMatch = { reliability: 'reliable' | 'seasonal'; source: OsmWaterSource };
export const WATER_SEARCH_RADIUS_M = 50;
export const WATER_MATCH_DISTANCE_M = 20;
const AMBIGUITY_M = 10;
const relevantKeys = ['waterway', 'natural', 'man_made', 'amenity', 'seasonal', 'intermittent', 'stream'] as const;
const object = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
export function osmElementRef(type: unknown, id: unknown): OsmElementRef | undefined {
  const kind = type === 'N' || type === 'node' ? 'node' : type === 'W' || type === 'way' ? 'way' : type === 'R' || type === 'relation' ? 'relation' : undefined;
  const numeric = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id;
  if (!kind || typeof numeric !== 'number' || !Number.isSafeInteger(numeric) || numeric <= 0) return;
  return { type: kind, id: numeric };
}
export function waterTags(value: unknown): Record<string, string> {
  const raw = object(value), tags: Record<string, string> = {};
  if (raw) for (const key of relevantKeys) {
    const tag = raw[key];
    if (typeof tag === 'string' && tag.length <= 80) tags[key] = tag.trim().toLowerCase();
  }
  return tags;
}
export function isMappedWaterSource(tags: Record<string, string>): boolean {
  return ['stream', 'river', 'brook', 'canal', 'ditch', 'drain'].includes(tags.waterway) ||
    tags.natural === 'spring' || tags.natural === 'water' || tags.man_made === 'water_tap' || tags.amenity === 'drinking_water';
}
export function classifyOsmWaterTags(value: unknown): 'reliable' | 'seasonal' | 'unknown' {
  const t = waterTags(value);
  if (!isMappedWaterSource(t)) return 'unknown';
  const seasons = ['yes', 'spring', 'summer', 'autumn', 'fall', 'winter', 'wet_season', 'dry_season'];
  const seasonValues = t.seasonal?.split(';').map(value => value.trim()) ?? [];
  const seasonal = (seasonValues.length > 0 && seasonValues.every(value => seasons.includes(value))) || t.intermittent === 'yes' || ['intermittent', 'ephemeral', 'seasonal'].includes(t.stream);
  const reliable = t.seasonal === 'no' || t.intermittent === 'no' || t.stream === 'perennial';
  if (seasonal === reliable) return 'unknown';
  return seasonal ? 'seasonal' : 'reliable';
}
/** Geo Engine v0.1.1 classification, while legacy records retain v239 semantics. */
export function geoWaterClassification(value: unknown): {reliability: 'reliable'|'seasonal'|'unknown'; basis?: 'explicit'|'osm_default'} {
  const t=waterTags(value);
  if(!isMappedWaterSource(t))return {reliability:'unknown'};
  const seasons=['yes','spring','summer','autumn','fall','winter','wet_season','dry_season'];
  const seasonalTag=t.seasonal!==undefined&&t.seasonal.split(';').every(v=>seasons.includes(v.trim()));
  const seasonal=seasonalTag||t.intermittent==='yes'||['intermittent','ephemeral','seasonal'].includes(t.stream);
  const reliable=t.seasonal==='no'||t.intermittent==='no'||t.stream==='perennial';
  if(seasonal&&reliable)return {reliability:'unknown'};
  const uncertain=(t.seasonal!==undefined&&t.seasonal!=='no'&&!seasonalTag)||(t.intermittent!==undefined&&!['yes','no'].includes(t.intermittent));
  if(seasonal)return {reliability:'seasonal',basis:'explicit'};
  if(uncertain)return {reliability:'unknown'};
  if(reliable)return {reliability:'reliable',basis:'explicit'};
  if(['stream','river','brook'].includes(t.waterway)&&!['seasonal','intermittent','stream'].some(k=>k in t))return {reliability:'reliable',basis:'osm_default'};
  return {reliability:'unknown'};
}
export function osmSourceReliability(source: OsmWaterSource): 'reliable'|'seasonal'|'unknown' {
  if(!source.basis)return classifyOsmWaterTags(source.tags);
  const result=geoWaterClassification(source.tags);
  return result.basis===source.basis?result.reliability:'unknown';
}
export function parseOsmWaterSource(value: unknown): OsmWaterSource | undefined {
  const row = object(value); if (!row) return;
  const ref = osmElementRef(row.type, row.id);
  const date = row.detectedAt;
  const tags = waterTags(row.tags);
  if (!ref || typeof date !== 'string' || date.length > 30 || !Number.isFinite(Date.parse(date)) || (row.basis!==undefined&&row.basis!=='explicit'&&row.basis!=='osm_default')) return;
  const source: OsmWaterSource = { ...ref, detectedAt: new Date(date).toISOString(), tags, ...(row.basis ? {basis:row.basis as 'explicit'|'osm_default'} : {}) };
  return osmSourceReliability(source)==='unknown'?undefined:source;
}
export function osmSourceUrl(ref: OsmElementRef): string { return `https://www.openstreetmap.org/${ref.type}/${ref.id}`; }
export function validWaterCoordinates(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every(n => typeof n === 'number' && Number.isFinite(n)) && Math.abs(value[0]) <= 90 && Math.abs(value[1]) <= 180;
}
/** Local tangent-plane projection, suitable for this small spatial search. */
function distanceToGeometry(point: [number, number], row: Record<string, unknown>): number {
  const project = (lat: number, lon: number): [number, number] => [(((lon - point[1] + 540) % 360) - 180) * 111195 * Math.cos(point[0] * Math.PI / 180), (lat - point[0]) * 111195];
  const xy = (value: unknown): [number, number] | null => {
    const g = object(value); const coords = [g?.lat, g?.lon];
    return validWaterCoordinates(coords) ? project(...coords) : null;
  };
  if (row.type === 'node') { const p = xy(row); return p ? Math.hypot(...p) : Infinity; }
  // Polygon interiors/relations cannot be confidently matched by a nearby edge.
  if (row.type !== 'way' || !Array.isArray(row.geometry) || row.geometry.length < 2 || row.geometry.length > 30000) return Infinity;
  const tags = waterTags(row.tags);
  if (tags.natural === 'water') return Infinity;
  let distance = Infinity, previous: [number, number] | null = null;
  for (const vertex of row.geometry) {
    const p = xy(vertex);
    if (previous && p) {
      const dx = p[0] - previous[0], dy = p[1] - previous[1];
      const t = Math.max(0, Math.min(1, -(previous[0] * dx + previous[1] * dy) / (dx * dx + dy * dy || 1)));
      distance = Math.min(distance, Math.hypot(previous[0] + t * dx, previous[1] + t * dy));
    }
    previous = p;
  }
  return distance;
}
export function matchOsmWaterSource(payload: unknown, point: [number, number], preferred?: OsmElementRef, detectedAt = new Date().toISOString()): OsmWaterMatch | null {
  const root = object(payload);
  if (!validWaterCoordinates(point) || !Array.isArray(root?.elements) || root.elements.length > 250 || root.remark) return null;
  const candidates = new Map<string, { ref: OsmElementRef; tags: Record<string, string>; distance: number }>();
  for (const element of root.elements) {
    const row = object(element); if (!row) continue;
    const ref = osmElementRef(row.type, row.id), tags = waterTags(row.tags);
    if (!ref || !isMappedWaterSource(tags)) continue;
    const distance = distanceToGeometry(point, row);
    if (distance <= WATER_SEARCH_RADIUS_M) candidates.set(`${ref.type}:${ref.id}`, { ref, tags, distance });
  }
  const sorted = [...candidates.values()].sort((a, b) => a.distance - b.distance);
  const exact = preferred ? candidates.get(`${preferred.type}:${preferred.id}`) : undefined;
  // Do not substitute an unrelated stream for an explicitly identified water feature
  // with unsupported geometry or a search centroid too far from the actual source.
  if (preferred && !exact && root.elements.some(element => {
    const row = object(element);
    return row?.type === preferred.type && row.id === preferred.id && isMappedWaterSource(waterTags(row.tags));
  })) return null;
  const best = exact ?? sorted[0];
  if (!best || best.distance > WATER_MATCH_DISTANCE_M) return null;
  // An exact water-feature search result disambiguates only if still close to its geometry.
  if (!exact && sorted.some(c => c !== best && c.distance <= best.distance + AMBIGUITY_M)) return null;
  const reliability = classifyOsmWaterTags(best.tags);
  return reliability === 'unknown' ? null : { reliability, source: { ...best.ref, tags: best.tags, detectedAt } };
}
/** A padded cell covers the full search radius for every point in that cell.
 * Fall back to the radial query at poles/dateline rather than clip coverage. */
export function osmWaterRegion(point: [number, number]): { key: string; bbox: string } | null {
  if (!validWaterCoordinates(point)) throw Error('Invalid water waypoint coordinates.');
  if (Math.abs(point[0]) >= 85) return null;
  const cell = 0.0005;
  const y = Math.floor(point[0] / cell), x = Math.floor(point[1] / cell);
  const south = y * cell, north = (y + 1) * cell;
  const padLat = 60 / 111000;
  const padLon = padLat / Math.cos((Math.max(Math.abs(south), Math.abs(north)) + padLat) * Math.PI / 180);
  const west = x * cell - padLon, east = (x + 1) * cell + padLon;
  if (west < -180 || east > 180) return null;
  const bbox = [south - padLat, west, north + padLat, east].map((n,i) => ((i < 2 ? Math.floor(n * 1e7) : Math.ceil(n * 1e7)) / 1e7).toFixed(7)).join(',');
  return { key: `${y}:${x}`, bbox };
}
const queryHeader = '[out:json][timeout:5][maxsize:67108864]';
const waterStatements = (filter: string) => `way${filter}["waterway"~"^(stream|river|brook|canal|ditch|drain)$"];node${filter}["natural"="spring"];node${filter}["man_made"="water_tap"];node${filter}["amenity"="drinking_water"];`;
export function osmWaterQuery(point: [number, number], preferred?: OsmElementRef, radial = false): string {
  if (!validWaterCoordinates(point)) throw Error('Invalid water waypoint coordinates.');
  const ref = preferred && osmElementRef(preferred.type, preferred.id);
  // Exact element lookup: full way geometry preserves long segment matching.
  // Relations are not matchable by this engine; their tags still prevent substitution.
  if (ref) return `${queryHeader};${ref.type === 'relation' ? 'rel' : ref.type}(${ref.id});out ${ref.type === 'relation' ? 'tags' : 'geom'} qt 251;`;
  const region = !radial && osmWaterRegion(point);
  if (region) return `${queryHeader}[bbox:${region.bbox}];(${waterStatements('')});out geom(${region.bbox}) qt 251;`;
  const around = `(around:${WATER_SEARCH_RADIUS_M},${point[0]},${point[1]})`;
  return `${queryHeader};(${waterStatements(around)});out geom qt 251;`;
}
/** Cropped output can omit every vertex of a long crossing segment. Do not
 * ignore such a returned candidate when deciding whether a match is ambiguous. */
export function hasUnresolvedCroppedWay(elements: unknown[]): boolean {
  return elements.some(element => {
    const row = object(element);
    if (!row || row.type !== 'way' || !isMappedWaterSource(waterTags(row.tags))) return false;
    const vertices = row.geometry;
    if (!Array.isArray(vertices) || vertices.length > 30000) return true;
    let previous = false, seen = false, gap = false, adjacent = false;
    for (const vertex of vertices) {
      const v = object(vertex);
      const valid = validWaterCoordinates([v?.lat, v?.lon]);
      if (valid) {
        if (gap) return true; // an omitted interior run may cross the search area
        if (previous) adjacent = true;
        seen = true;
      } else if (seen) gap = true;
      previous = valid;
    }
    return !adjacent;
  });
}
