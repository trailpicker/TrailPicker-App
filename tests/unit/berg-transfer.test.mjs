import test from "node:test";
import assert from "node:assert/strict";
import { prepareBerg } from "../../lib/berg-transfer.ts";
import { camps } from "../../lib/berg-lake-guide.ts";
import { presets } from "../../lib/berg-lake-itinerary.ts";
import { validatedRoute } from "../../lib/itinerary-links.ts";
import { computeRouteMetrics } from "../../lib/route-metrics.ts";

test("all 2,793 campground combinations round-trip with assigned legs and no phantom walking days", () => {
  let count = 0;
  for (const size of [2, 3, 4]) {
    const ids = Array.from({ length: size + 1 }, (_, i) => "date-" + i);
    for (let n = 0; n < 7 ** size; n++) {
      const nights = Array.from(
        { length: size },
        (_, i) => camps[Math.floor(n / 7 ** i) % 7].id,
      );
      const { days, route } = prepareBerg(nights, ids);
      assert.equal(route[0].kind, "trailhead");
      assert.equal(route.at(-1).kind, "trailhead");
      assert.deepEqual(
        route[0].trailToNext.geometry[0],
        route.at(-2).trailToNext.geometry.at(-1),
      );
      assert.ok(route.every((p) => ids.includes(p.dayId)));
      assert.equal(route.filter((p) => p.kind === "camp").length, size);
      for (let i = 0; i < days.length; i++) {
        const rest = i > 0 && i < size && nights[i] === nights[i - 1];
        assert.equal(days[i].id, ids[i]);
        if (rest) assert.equal(days[i].distanceKm, undefined);
        else assert.ok(days[i].distanceKm > 0 && days[i].durationMinutes > 0);
      }
      count++;
    }
  }
  assert.equal(count, 2793);
});
test("saved main route survives existing planner validation and reverses climbing totals", () => {
  const { days, route } = prepareBerg(presets[4].nights, ["a", "b", "c", "d"]);
  const after = validatedRoute(JSON.parse(JSON.stringify(route)));
  const m = computeRouteMetrics(after, days);
  assert.equal(m.unroutedSegments, 0);
  assert.equal(m.unassignedDaySegments, 0);
  assert.equal(days[0].elevationGainM, days[3].elevationLossM);
  assert.equal(days[1].distanceKm, days[2].distanceKm);
  assert.ok(
    after.slice(0, -1).every((p) => p.trailToNext.source === "discover-osm"),
  );
});
