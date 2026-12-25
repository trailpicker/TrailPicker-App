import { camps, type CampId } from "./berg-lake-guide";

export const presets: Record<number, { name: string; nights: CampId[] }> = {
  3: {
    name: "Lake · long return",
    nights: ["whitehorn-robson", "berg-lake-robson"],
  },
  4: {
    name: "Split return",
    nights: ["whitehorn-robson", "berg-lake-robson", "whitehorn-robson"],
  },
  5: {
    name: "Full lake day",
    nights: [
      "whitehorn-robson",
      "berg-lake-robson",
      "berg-lake-robson",
      "whitehorn-robson",
    ],
  },
};
export function validateCampSequence(
  input: unknown,
  count: number,
): CampId[] | null {
  if (
    typeof input !== "string" ||
    input.length > 240 ||
    !Number.isInteger(count) ||
    count < 3 ||
    count > 5
  )
    return null;
  const ids = input.split(",");
  if (
    ids.length !== count - 1 ||
    ids.some((id) => !camps.some((c) => c.id === id))
  )
    return null;
  return ids as CampId[];
}
export function makeBergDraft(nights: CampId[]) {
  const name = (id: string) =>
    id === "trailhead"
      ? "Berg Lake trailhead"
      : (camps.find((c) => c.id === id)?.name ?? id) + " Campground";
  return [...nights, "trailhead"].map((end, i) => {
    const start = i === 0 ? "trailhead" : nights[i - 1];
    return {
      day: i + 1,
      start,
      end,
      startLocation: name(start),
      endLocation: name(end),
      campsite: end === "trailhead" ? null : name(end),
      activities:
        start === end
          ? "Review optional local activities and conditions"
          : end === "trailhead"
            ? "Review return and transport"
            : "Review main corridor to planned campground",
    };
  });
}
export function bergDaySeed(nights: CampId[], index: number) {
  const day = makeBergDraft(nights)[index];
  if (!day) return {};
  return {
    startLocation: day.startLocation,
    endLocation: day.endLocation,
    ...(day.campsite ? { campsite: day.campsite } : {}),
    activities: day.activities,
    notes:
      "Experimental Discover planning draft. Camp choice is not a booking. Confirm access, distance, conditions and feasibility independently; no trail geometry or hiking time imported.",
  };
}
