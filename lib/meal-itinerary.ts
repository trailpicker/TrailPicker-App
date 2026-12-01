import { DEFAULT_MEAL_SCENARIO, type FoodPlan, type MealEvent, type MealSlot, MEAL_SLOTS } from "./food-plan";
import type { PlannerDay, Waypoint } from "./trip-planner";
import { consolidateOvernightStops, inheritedOvernightForDay } from "./overnight-handoffs";

/** Next-day inherited campsites keep the SAME ID, but are a separate day's visit. */
export function mealLocationChoices(points: readonly Waypoint[], days: readonly Pick<PlannerDay, "id" | "date">[], dayId: string) {
  const { points: unique } = consolidateOvernightStops(points, days);
  const handoff = inheritedOvernightForDay(unique, days, dayId);
  const own = unique.filter(point => point.dayId === dayId);
  return [...(handoff ? [handoff.point] : []), ...own.filter(point => point.id !== handoff?.point.id)];
}

export function itineraryMeals(plan: FoodPlan, dayId: string): MealEvent[] {
  return (plan.mealEvents ?? []).filter(event => event.dayId === dayId);
}

export function linkedMeals(plan: FoodPlan, dayId: string, stopId: string): MealEvent[] {
  return itineraryMeals(plan, dayId).filter(event => event.stopId === stopId);
}

/** An itinerary assignment never creates a meal's ingredient allocations. */
export function assignMealLocation(plan: FoodPlan, input: {
  dayId: string; stopId: string | null; mealEventId?: string; slot?: MealSlot; label?: string; people: number;
}, createId: () => string): { plan: FoodPlan; meal: MealEvent } {
  const events = plan.mealEvents ?? [];
  if (input.mealEventId) {
    const found = events.find(event => event.id === input.mealEventId);
    if (!found || found.dayId !== input.dayId) throw new Error("Meal is not scheduled on this day.");
    const { stopId: _oldStop, ...rest } = found;
    void _oldStop;
    const updated: MealEvent = input.stopId ? { ...rest, stopId: input.stopId } : rest;
    return { plan: { ...plan, mealEvents: events.map(event => event.id === found.id ? updated : event) }, meal: updated };
  }
  if (!input.stopId || !input.slot || !MEAL_SLOTS.includes(input.slot)) throw new Error("Choose a meal type and location.");
  if (events.length >= 1500) throw new Error("Meal event limit reached.");
  const title = (input.label ?? "").trim().slice(0, 80) || (input.slot === "snacks" ? "Snacks" : input.slot[0].toUpperCase() + input.slot.slice(1));
  const meal: MealEvent = { id: createId(), dayId: input.dayId, slot: input.slot, label: title, notes: "",
    audience: "group", serves: Math.max(1, Math.min(100, Math.round(input.people))), portionMode: "per-person",
    heated: false, requirements: [], scenarioId: DEFAULT_MEAL_SCENARIO, stopId: input.stopId };
  return { plan: { ...plan, mealEvents: [...events, meal] }, meal };
}


/** Prevent a route edit from orphaning a previously valid meal.
 * Existing unplaced/invalid legacy references remain repairable; inherited camp
 * visits count as valid meal locations on the next day. */
export function mealRouteConflict(plan: FoodPlan, before: readonly Waypoint[], after: readonly Waypoint[], days: readonly Pick<PlannerDay, 'id'|'date'>[]): string | null {
  for (const meal of plan.mealEvents ?? []) {
    if (!meal.stopId) continue;
    const valid = (points: readonly Waypoint[]) => mealLocationChoices(points, days, meal.dayId).some(p => p.id === meal.stopId);
    if (valid(before) && !valid(after)) return 'A linked meal would lose its stop. Cancel or discard the route draft, then move or unassign the meal before changing that stop.';
  }
  return null;
}
