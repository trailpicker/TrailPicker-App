import 'server-only';
import { readBoundedText, RequestTooLarge } from './request-limits';
import { parseOsmWaterSource, osmSourceReliability, type OsmElementRef, type OsmWaterMatch } from './osm-water-source';

export class GeoLookupUnavailable extends Error {
  constructor(public code: string, message: string, public upstreamStatus?: number) { super(message); }
}
export type GeoLookupTiming = { geoMs?: number; headersMs?: number; bodyMs?: number; indexMs?: number; matchingMs?: number; engineMs?: number; bytes?: number };
const object = (v: unknown): Record<string, unknown> | undefined => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : undefined;
const ms = (start: number) => Math.round((performance.now() - start) * 10) / 10;
export async function lookupGeoWaterSource(point: [number,number], preferred?: OsmElementRef, timings: GeoLookupTiming = {}): Promise<{match: OsmWaterMatch | null; reason: string}> {
  const base = process.env.GEO_ENGINE_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://127.0.0.1:6070');
  if (!base) throw new GeoLookupUnavailable('GEO_NOT_CONFIGURED','Geo Engine URL is not configured.');
  let url: URL;
  try { url = new URL(base); if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error(); url.pathname = url.pathname.replace(/\/+$/, '') + '/api/water-source'; }
  catch { throw new GeoLookupUnavailable('GEO_INVALID_CONFIG','Geo Engine URL is invalid.'); }
  const start = performance.now(), controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  let stage = 'headers';
  try {
    const token = process.env.GEO_ENGINE_API_TOKEN;
    const response = await fetch(url, {method:'POST',headers:{'Content-Type':'application/json', ...(token ? {Authorization:`Bearer ${token}`} : {})},body:JSON.stringify({point,...(preferred ? {preferred} : {})}),signal:controller.signal,cache:'no-store',redirect:'error'});
    timings.headersMs = ms(start); stage = 'body';
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new GeoLookupUnavailable('GEO_AUTH_FAILED','Geo Engine authorization failed.',response.status);
      const text = await readBoundedText(response, 16384); let detail: Record<string,unknown>|undefined;
      try { detail=object(JSON.parse(text)); } catch { /* Do not disclose upstream text. */ }
      if (detail?.code === 'DATASET_NOT_READY') throw new GeoLookupUnavailable('GEO_DATASET_NOT_READY','Geo Engine dataset is not ready.',response.status);
      if (detail?.code === 'INDEX_UNAVAILABLE') throw new GeoLookupUnavailable('GEO_INDEX_UNAVAILABLE','Geo Engine spatial index is unavailable.',response.status);
      throw new GeoLookupUnavailable('GEO_HTTP_ERROR',`Geo Engine returned HTTP ${response.status}.`,response.status);
    }
    const bodyStart=performance.now(), text=await readBoundedText(response,65536); timings.bodyMs=ms(bodyStart); timings.bytes=new TextEncoder().encode(text).length;
    stage='validate';
    const result=object(JSON.parse(text)), dataset=object(result?.dataset), engineTiming=object(result?.timings);
    if (!result || !dataset || dataset.demo !== false || dataset.classificationVersion !== 2 || typeof dataset.region !== 'string') throw new GeoLookupUnavailable('GEO_INCOMPATIBLE_DATASET','Geo Engine requires a real v0.1.1 classification dataset.');
    for(const [key,target] of [['indexMs','indexMs'],['matchingMs','matchingMs'],['totalMs','engineMs']] as const){const v=engineTiming?.[key];if(typeof v==='number'&&Number.isFinite(v)&&v>=0)timings[target]=v;}
    const reasons=['no_nearby_source','too_many_candidates','preferred_source_not_matchable','too_far','ambiguous','missing_or_conflicting_tags'];
    if(result.match===null && typeof result.reason==='string' && reasons.includes(result.reason))return {match:null,reason:result.reason};
    const match=object(result.match), raw=object(match?.source);
    if (!match || !raw || result.reason!=='matched' || !['explicit','osm_default'].includes(String(match.basis))) throw new GeoLookupUnavailable('GEO_INVALID_RESPONSE','Geo Engine returned an invalid water match.');
    const source=parseOsmWaterSource({...raw,basis:match.basis});
    const reliability=source&&osmSourceReliability(source);
    if (!source || (reliability!=='reliable'&&reliability!=='seasonal') || reliability!==match.reliability || match.forecastReliability!==(source.basis==='osm_default'?'unknown':reliability)) throw new GeoLookupUnavailable('GEO_INVALID_RESPONSE','Geo Engine returned inconsistent reliability metadata.');
    return {match:{reliability,source},reason:'matched'};
  } catch(error) {
    if(error instanceof GeoLookupUnavailable)throw error;
    if(controller.signal.aborted)throw new GeoLookupUnavailable('GEO_TIMEOUT','Geo Engine request timed out (5-second deadline).');
    if(error instanceof RequestTooLarge)throw new GeoLookupUnavailable('GEO_RESPONSE_TOO_LARGE','Geo Engine response exceeded size limit.');
    if(stage==='validate')throw new GeoLookupUnavailable('GEO_INVALID_RESPONSE','Geo Engine returned invalid JSON or metadata.');
    throw new GeoLookupUnavailable('GEO_CONNECTION_FAILED','Could not reach Geo Engine. Check that the service is running.');
  } finally { clearTimeout(timer);timings.geoMs=ms(start); }
}
