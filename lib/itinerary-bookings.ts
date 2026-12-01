import type { Waypoint } from "./trip-planner";
import type { TripArrangement } from "./trip-arrangements";
import type { CampBooking } from "./trip-resources";

/** Stop identity owns placement; externally booked dates are never rewritten. */
export function reconcileItineraryBookings(arrangements: TripArrangement[], bookings: CampBooking[], points: readonly Waypoint[], redirects: Record<string,string> = {}) {
  const byId = new Map(points.map(p=>[p.id,p]));
  function target(id: string) { return byId.get(id) ?? byId.get(redirects[id]); }
  const nextArrangements = arrangements.map(entry=>{
    if (!entry.waypointId) return entry;
    const stop=target(entry.waypointId);
    if (!stop) throw Error("Remove the permit or reservation from its itinerary stop before deleting the stop.");
    return {...entry,waypointId:stop.id,dayId:stop.dayId??""};
  });
  const nextBookings = bookings.map(entry=>{
    if (!entry.waypointId) return entry;
    const stop=target(entry.waypointId);
    if (!stop || stop.kind!=="camp") throw Error("Remove the campsite reservation before deleting or changing the campsite type.");
    return {...entry,waypointId:stop.id,dayId:stop.dayId??""};
  });
  return {arrangements:nextArrangements,bookings:nextBookings};
}
export function bookingDateMismatch(entry: Pick<TripArrangement,"kind"|"category"|"startDate"|"endDate">, stopDay: string, tripStart: string, tripEnd: string, stopLinked = false) {
  if (!entry.startDate&&!entry.endDate) return false;
  if (stopDay) return Boolean((entry.startDate&&stopDay<entry.startDate)||(entry.endDate&&stopDay>entry.endDate)||(entry.kind==="reservation"&&["campsite","hut"].includes(entry.category)&&entry.startDate&&entry.startDate!==stopDay));
  // A linked stop without an itinerary date cannot be checked against a visit.
  if (stopLinked) return true;
  if (!tripStart || !tripEnd) return true;
  // Trip-wide permits are expected to cover the trip; other bookings may be
  // for a single activity during it. Missing boundaries are not invented.
  if (entry.kind === "permit") return Boolean(!entry.startDate || !entry.endDate || entry.startDate > tripStart || entry.endDate < tripEnd);
  return Boolean((entry.endDate&&entry.endDate<tripStart)||(entry.startDate&&entry.startDate>tripEnd));
}


/** Enforce the same campsite/date uniqueness across both booking stores.
 * Exclude the record being edited, and ignore cancelled/not-required rows. */
export function assertUniqueCampsiteBooking(entry: TripArrangement | CampBooking, source: "arrangement" | "camp", arrangements: readonly TripArrangement[], bookings: readonly CampBooking[]) {
  const normalize = (row: TripArrangement | CampBooking) => "kind" in row
    ? {id:row.id,stop:row.waypointId,start:row.startDate,end:row.endDate,active:row.kind==="reservation"&&row.category==="campsite"&&row.status!=="cancelled"&&row.status!=="not_required"}
    : {id:row.id,stop:row.waypointId,start:row.arrival,end:row.departure,active:row.status!=="not_required"&&row.status!=="cancelled"};
  const target=normalize(entry);
  if(!target.active||!target.stop)return;
  const duplicates=[...arrangements.filter(row=>source!=="arrangement"||row.id!==target.id),...bookings.filter(row=>source!=="camp"||row.id!==target.id)].map(normalize);
  if(duplicates.some(row=>row.active&&row.stop===target.stop&&row.start===target.start&&row.end===target.end))throw Error("That campsite already has a booking for these dates. Edit the existing entry.");
}
