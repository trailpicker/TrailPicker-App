import "server-only";
import { createHash } from "node:crypto";
import type { BuildDb } from "./build-history";
import { readLogistics } from "./trip-planner";

export type EditScope = "food" | "route" | "details" | "logistics" | "timing" | "water" | "bookings" | "resources";
export type BuildEditTokens = Record<EditScope, string>;
export type EditConflict = { editConflict: true };
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
/** JSONB does not preserve property insertion order. Canonicalize before hashing. */
function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([,v]) => v !== undefined).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => [k,canonical(v)]));
  return value ?? null;
}
export type EditSnapshot = {
  id: string; draftEpoch: string; routeWaypoints?: unknown; tripLogistics?: unknown;
  destinationId?: string | null; location?: string | null; locationLat?: number | null; locationLng?: number | null;
  startDate?: Date | string | null; endDate?: Date | string | null; people?: number;
  minTemperature?: number | null; conditions?: string | null;
  days: readonly { id: string; date: Date | string }[];
};
/** A token identifies the exact saved content a draft was based on. Unrelated
 * scopes can save independently. Replacement epochs prevent ABA after a restore,
 * even when the historical data happens to be byte-for-byte identical. */
export function buildEditTokens(build: EditSnapshot): BuildEditTokens {
  const root = record(build.tripLogistics), phase6 = record(root.phase6);
  const days = build.days.map(d => ({id:d.id,date:new Date(d.date).toISOString()})).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const token = (scope: EditScope, value: unknown) => createHash("sha256").update(JSON.stringify(canonical([build.id,build.draftEpoch,scope,value]))).digest("hex");
  return {
    food: token("food", [root.phase7, days]),
    route: token("route", [build.routeWaypoints,days]),
    details: token("details", [build.destinationId,build.location,build.locationLat,build.locationLng,build.startDate,build.endDate,build.people,build.minTemperature,build.conditions,days]),
    logistics: token("logistics", readLogistics(root)),
    timing: token("timing", root.routeTiming),
    water: token("water", phase6.settings),
    bookings: token("bookings", [phase6.bookings,root.arrangements,days,build.routeWaypoints]),
    resources: token("resources", [root.phase6,days]),
  };
}
export const EDIT_CONFLICT = "This section changed since you opened it. Your edits were not saved. Copy any unsaved changes you need, then reload the build.";
export class BuildEditConflict extends Error {}
export async function withEditConflictResult<T>(work: () => Promise<T>): Promise<T | EditConflict> {
  try { return await work(); } catch (error) { if (error instanceof BuildEditConflict) return { editConflict: true }; throw error; }
}
export function requireEditToken(expected: unknown, actual: string) {
  if (typeof expected !== "string" || expected !== actual) throw new BuildEditConflict(EDIT_CONFLICT);
}
export async function currentBuildEditTokens(tx: BuildDb, id: string, userId: string | null): Promise<BuildEditTokens> {
  const build = await tx.build.findUnique({where:{id,userId},select:{id:true,draftEpoch:true,routeWaypoints:true,tripLogistics:true,destinationId:true,location:true,locationLat:true,locationLng:true,startDate:true,endDate:true,people:true,minTemperature:true,conditions:true,days:{select:{id:true,date:true}}}});
  if (!build) throw new Error("Build access changed. Refresh and try again.");
  return buildEditTokens(build);
}
/** Must be called INSIDE the existing advisory-locked mutation transaction. */
export async function guardBuildEdit(tx: BuildDb, id: string, userId: string | null, scope: EditScope, form: FormData) {
  const tokens = await currentBuildEditTokens(tx,id,userId);
  requireEditToken(form.get("expectedEditToken"),tokens[scope]);
  if (scope === "route") requireEditToken(form.get("expectedFoodToken"),tokens.food);
  return tokens;
}

