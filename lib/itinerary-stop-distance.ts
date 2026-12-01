import type { Waypoint } from './trip-planner';
import { consolidateOvernightStops, inheritedOvernightForDay, type OvernightDay } from './overnight-handoffs';
import { usableTrailSegment } from './trail-routing';

/** Day-local cumulative routed distance. Once coverage breaks, later totals
 * are unknown rather than partial distances presented as complete ones. */
export function itineraryStopDistances(points: readonly Waypoint[], days: readonly OvernightDay[], dayId: string): Map<string, number> {
  const canonical = consolidateOvernightStops(points, days).points;
  const start = inheritedOvernightForDay(canonical, days, dayId)?.point;
  const own = canonical.filter(point => point.dayId === dayId);
  const visits = start ? [start, ...own] : own;
  const result = new Map<string, number>();
  const positions = new Map(canonical.map((point, i) => [point.id, i]));
  if (!visits.length) return result;
  result.set(visits[0].id, 0);
  let distanceM = 0;
  for (let i = 1; i < visits.length; i++) {
    const from = visits[i - 1], to = visits[i];
    if (positions.get(to.id) !== (positions.get(from.id) ?? -2) + 1 || from.manualToNext) break;
    const segment = usableTrailSegment(from, to);
    if (!segment) break;
    distanceM += segment.distanceM;
    result.set(to.id, distanceM);
  }
  return result;
}
