import { emptyLogistics, nullableNumber, parseDates, type Logistics } from "./trip-planner";
import { validatePrivateResources, type PrivateTripResources } from "./trip-resources";
import { validateFoodPlan, type FoodPlan } from "./food-plan";
import { validateArrangements, type TripArrangement } from "./trip-arrangements";

import { ROUTE_TIMING_KEY, validateRouteTimingPreferences, type RouteTimingPreferences } from "./route-timing-preferences";

export const MAX_GEAR_QUANTITY = 999;

export function formText(form: FormData, key: string, max: number, required = false): string | null {
  const value = form.get(key);
  if (value !== null && typeof value !== "string") throw new Error(`Invalid ${key}.`);
  const text = (value ?? "").trim();
  if (text.length > max || (required && !text)) throw new Error(`${key} must be ${required ? `1–${max}` : `at most ${max}`} characters.`);
  return text || null;
}

export function formNumber(form: FormData, key: string, min: number, max: number, integer = false) {
  return nullableNumber(form.get(key), key, min, max, integer);
}

export function validCondition(value: string | null): string | null {
  if (value && !["dry", "rain", "snow"].includes(value)) throw new Error("Choose a valid weather condition.");
  return value;
}

export function parseBuildDetails(form: FormData) {
  const name = formText(form, "name", 100, true)!;
  const dates = parseDates(formText(form, "startDate", 10) ?? "", formText(form, "endDate", 10) ?? "");
  const latitude = formNumber(form, "locationLat", -90, 90);
  const longitude = formNumber(form, "locationLng", -180, 180);
  if ((latitude == null) !== (longitude == null)) throw new Error("Provide both coordinates or neither.");
  return {
    name, dates, latitude, longitude,
    people: formNumber(form, "people", 1, 100, true) ?? 1,
    minTemperature: formNumber(form, "minTemperature", -100, 60, true),
    conditions: validCondition(formText(form, "conditions", 20)),
    destinationId: formText(form, "destinationId", 200),
    location: formText(form, "location", 500),
  };
}

export function parseLogistics(value: unknown, validDayIds: string[] = [], validCampIds: string[] = [], validResupplyIds: string[] = [], validWaterPoints?: readonly {id: string; kind: string; dayId?: string | null}[]): (Logistics & { phase6?: PrivateTripResources; phase7?: FoodPlan; arrangements?: TripArrangement[]; routeTiming?: RouteTimingPreferences }) | null {
  if (value == null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid trip logistics.");
  const object = value as Record<string, unknown>;
  const result = { ...emptyLogistics };
  for (const key of Object.keys(object)) {
    if (key !== "phase6" && key !== "phase7" && key !== "arrangements" && key !== ROUTE_TIMING_KEY && !Object.prototype.hasOwnProperty.call(result, key)) throw new Error(`Unknown trip logistics field: ${key}.`);
  }
  for (const key of Object.keys(result) as (keyof Logistics)[]) {
    const text = object[key];
    if (text !== undefined && (typeof text !== "string" || text.length > 5000)) {
      throw new Error(`Invalid trip logistics field: ${key}.`);
    }
    result[key] = (text ?? "") as string;
  }
  // Water settings used to be saved without creating a bookings array.
  const phase6 = object.phase6 && typeof object.phase6 === "object" && !Array.isArray(object.phase6) && !("bookings" in object.phase6)
    ? { ...object.phase6, bookings: [] } : object.phase6;
  const points = validWaterPoints ?? [];
  const actualPoints = new Set(points.map(p=>p.id));
  return { ...result,
    ...(object[ROUTE_TIMING_KEY] === undefined ? {} : { routeTiming: validateRouteTimingPreferences(object[ROUTE_TIMING_KEY]) }),
    ...(object.phase6 === undefined ? {} : { phase6: validatePrivateResources(phase6, validDayIds, validCampIds) }),
    ...(object.phase7 === undefined ? {} : { phase7: validateFoodPlan(object.phase7, validDayIds, [...validResupplyIds.filter(id=>!actualPoints.has(id)).map(id=>({id,kind:"resupply" as const})),...points]) }),
    ...(object.arrangements === undefined ? {} : { arrangements: validateArrangements(object.arrangements, validDayIds, validWaterPoints !== undefined ? [...actualPoints] : [...new Set([...validCampIds.filter(id => typeof id === "string"), ...validResupplyIds])]) }),
  };
}

export function combinedQuantity(current: number, incoming: number): number {
  if (!Number.isInteger(current) || current < 0 || !Number.isInteger(incoming) || incoming < 1 || current + incoming > MAX_GEAR_QUANTITY) {
    throw new Error(`A gear item cannot exceed ${MAX_GEAR_QUANTITY} units. Reduce its quantity before importing.`);
  }
  return current + incoming;
}


