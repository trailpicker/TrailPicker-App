import { requireBuildAccess } from '@/lib/build-access';
import { anonymousCaller, enforceRequestBudget, RequestBudgetError } from '@/lib/request-budget';
import { readBoundedText, RequestTooLarge } from '@/lib/request-limits';
import { osmElementRef, validWaterCoordinates } from '@/lib/osm-water-source';
import { lookupGeoWaterSource, GeoLookupUnavailable, type GeoLookupTiming } from '@/lib/geo-water-server';

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...(status === 429 ? { 'Retry-After': '60' } : {}) } });
function failure(code: string, error: string, stage: string, status = 503, details: { upstreamStatus?: number; causeCode?: string; databaseCode?: string; timings?: object } = {}) {
  const diagnostic = { code, stage, ...details };
  // Only controlled diagnostic fields; no request bodies, coordinates, tokens or raw exceptions.
  console.warn('[water-source]', diagnostic);
  return reply({ error, ...diagnostic }, status);
}
export async function POST(request: Request) {
  const started = performance.now();
  const elapsed = (start: number) => Math.round((performance.now() - start) * 10) / 10;
  const timings: GeoLookupTiming & { accessMs?: number; budgetMs?: number; totalMs?: number } = {};
  let stage = performance.now();
  const finish = () => { timings.totalMs = elapsed(started); return timings; };
  let body: { buildId?: unknown; point?: unknown; preferred?: { type?: unknown; id?: unknown } };
  try { body = JSON.parse(await readBoundedText(request, 2048)); }
  catch (error) { return reply({ error: 'Invalid water lookup request.' }, error instanceof RequestTooLarge ? 413 : 400); }
  if (!body || typeof body.buildId !== 'string' || !body.buildId || body.buildId.length > 200 || !validWaterCoordinates(body.point)) return reply({ error: 'Invalid water lookup request.' }, 400);
  const preferred = body.preferred === undefined ? undefined : osmElementRef(body.preferred?.type, body.preferred?.id);
  if (body.preferred !== undefined && !preferred) return reply({ error: 'Invalid OSM element.' }, 400);
  stage = performance.now();
  const access = await requireBuildAccess(body.buildId).catch(() => null);
  timings.accessMs = elapsed(stage);
  if (!access) return reply({ error: 'You cannot edit this build.' }, 403);
  stage = performance.now();
  try {
    await enforceRequestBudget('water-source', access.userId ? `user:${access.userId}` : anonymousCaller(request.headers));
  } catch (error) {
    timings.budgetMs = elapsed(stage);
    if (error instanceof RequestBudgetError && error.status === 429) return failure('BUDGET_RATE_LIMIT', 'Water lookup request limit reached. Retry shortly.', 'budget', 429, { timings: finish() });
    if (error instanceof RequestBudgetError && error.reason === 'missing-secret') return failure('BUDGET_MISSING_SECRET', 'Request budget configuration is missing AUTH_SECRET.', 'budget', 503, { timings: finish() });
    if (error instanceof RequestBudgetError && error.reason === 'database') return failure('BUDGET_DATABASE_ERROR', 'Request budget database operation failed.', 'budget', 503, { databaseCode: error.databaseCode, timings: finish() });
    return failure('BUDGET_UNAVAILABLE', 'Request budget check failed before contacting Geo Engine.', 'budget', 503, { timings: finish() });
  }
  timings.budgetMs = elapsed(stage);
  try { const result = await lookupGeoWaterSource(body.point, preferred, timings); return reply({ ...result, timings: finish() }); }
  catch (error) {
    if (error instanceof GeoLookupUnavailable) return failure(error.code, error.message, 'geo-engine', 503, { upstreamStatus: error.upstreamStatus, timings: finish() });
    return failure('LOOKUP_UNEXPECTED_ERROR', 'Unexpected error in the water metadata lookup.', 'lookup', 503, { timings: finish() });
  }
}
