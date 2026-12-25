"use client";
import { prepareBerg } from "@/lib/berg-transfer";
import { useState, useMemo } from "react";
import { useFormStatus } from "react-dom";
import { startDestinationPlan } from "@/app/discover/actions";
import { camps, type CampId, season } from "@/lib/berg-lake-guide";
import {
  presets,
  makeBergDraft,
  validateCampSequence,
} from "@/lib/berg-lake-itinerary";
import { mainDistanceTo } from "@/lib/berg-lake-network";
import { km } from "./BergLakeNetworkStatus";
function Submit({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={disabled || pending}
      type="submit"
      className="w-full rounded-lg bg-green-900 px-4 py-3 text-sm font-bold text-white hover:bg-green-800 disabled:opacity-50"
    >
      {pending ? "Creating draft…" : "Create editable trip draft"}
    </button>
  );
}
const field =
  "w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
function endDate(start: string, days: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return "";
  const d = new Date(start + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== start)
    return "";
  d.setUTCDate(d.getUTCDate() + days - 1);
  return d.toISOString().slice(0, 10);
}
export default function BergLakeItinerary({
  onLocate,
  comparison,
}: {
  onLocate: (id: string) => void;
  comparison: string[];
}) {
  const [duration, setDuration] = useState(4);
  const [nights, setNights] = useState<CampId[]>([...presets[4].nights]);
  const [start, setStart] = useState("");
  const [people, setPeople] = useState("2");
  const days = makeBergDraft(nights),
    end = endDate(start, duration);
  const preview = useMemo(
    () =>
      prepareBerg(
        nights,
        Array.from({ length: nights.length + 1 }, (_, i) => String(i)),
      ),
    [nights],
  );
  const [mapped, setMapped] = useState(true);
  const valid = Boolean(
    start &&
    end &&
    validateCampSequence(nights.join(","), duration) &&
    Number.isInteger(Number(people)) &&
    Number(people) >= 1 &&
    Number(people) <= 12,
  );
  function choose(n: number) {
    setDuration(n);
    setNights([...presets[n].nights]);
  }
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <div>
        <h2 className="text-xl font-bold">Build a draft itinerary</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Compare the trade-offs before choosing nights. Three days leave a long
          final descent. Four split the return at Whitehorn. Five add a full day
          at Berg Lake. Check conditions and availability before committing.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[3, 4, 5].map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={duration === n}
            onClick={() => choose(n)}
            className={`rounded-lg border p-3 text-left ${duration === n ? "border-green-800 bg-green-50" : "border-slate-200"}`}
          >
            <span className="block text-sm font-bold">{n} days</span>
            <span className="mt-1 block text-xs text-slate-600">
              {presets[n].name}
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="text-sm font-semibold text-green-900 underline"
        onClick={() => {
          setDuration(3);
          setNights(["kinney-lake-robson", "whitehorn-robson"]);
        }}
      >
        Use the shorter lower-valley alternative
      </button>
      {comparison.length > 0 && (
        <p className="text-sm text-green-900">
          Compared camps ·{" "}
          {camps
            .filter((c) => comparison.includes(c.id))
            .map((c) => c.name)
            .join(", ")}
        </p>
      )}
      <div className="space-y-3">
        {nights.map((id, i) => (
          <label key={i} className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              Night {i + 1}
            </span>
            <select
              className={field}
              value={id}
              onChange={(e) =>
                setNights((all) =>
                  all.map((old, j) =>
                    j === i ? (e.target.value as CampId) : old,
                  ),
                )
              }
            >
              {camps.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name}
                  {comparison.includes(c.id) ? " · compared" : ""}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="p-2">Day</th>
              <th className="p-2">Campground sequence</th>
              <th className="p-2 text-right">Main corridor*</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const a = mainDistanceTo(d.start),
                b = mainDistanceTo(d.end);
              const m = preview.days[d.day - 1];
              return (
                <tr key={d.day} className="border-b border-slate-100">
                  <td className="p-2 font-medium">{d.day}</td>
                  <td className="p-2">
                    <p>{d.startLocation}</p>
                    <button
                      onClick={() => onLocate(d.end)}
                      type="button"
                      className="font-semibold text-green-900 hover:underline"
                    >
                      {d.start === d.end ? "Stay at " : "→ "}
                      {d.endLocation}
                    </button>
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {a == null || b == null ? "—" : km(Math.abs(a - b))}
                    {m.durationMinutes != null ? (
                      <span className="block whitespace-nowrap text-xs text-slate-600">
                        ↑ {m.elevationGainM} m · ↓ {m.elevationLossM} m<br />
                        {Math.floor(m.durationMinutes / 60)} h{" "}
                        {m.durationMinutes % 60} min
                      </span>
                    ) : (
                      <span className="block text-xs">Stay at camp</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs leading-5 text-slate-500">
        *Mapped main-corridor distance only; excludes campground access, side
        trips and detours. Moving time uses the planner’s default pace and
        terrain model, excluding breaks. Rest days leave activities open. No
        schedule is validated for ability, weather or trail access.
      </p>
      <form
        action={startDestinationPlan}
        className="space-y-3 border-t border-slate-200 pt-4"
      >
        <input type="hidden" name="destinationId" value="berg-lake-trail" />
        <input type="hidden" name="seedItinerary" value="1" />
        <input type="hidden" name="bergCampSequence" value={nights.join(",")} />
        <input type="hidden" name="endDate" value={end} />
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-600">
            Trip name
          </span>
          <input
            name="name"
            defaultValue="Berg Lake Trail trip"
            required
            maxLength={100}
            className={field}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              Start date
            </span>
            <input
              type="date"
              name="startDate"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              required
              className={field}
            />
          </label>
          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              End date
            </span>
            <div className={field}>{end || "—"}</div>
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-600">
            Participants
          </span>
          <input
            name="people"
            type="number"
            min={1}
            max={12}
            required
            value={people}
            onChange={(e) => setPeople(e.target.value)}
            className={field}
          />
        </label>
        {start &&
          end &&
          (start < season.reservationStart ||
            endDate(start, duration - 1) > season.reservationEnd) && (
            <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
              Dates extend outside the published 2027 reservation period. Check
              the current season and access rules.
            </p>
          )}
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="bergMapped"
            value="1"
            checked={mapped}
            onChange={(e) => setMapped(e.target.checked)}
            className="mt-1"
          />
          Include the mapped main trail, day-linked stops, elevation and
          estimated walking times
        </label>
        <Submit disabled={!valid} />
        <p className="text-xs text-slate-500">
          Creates a private plan with editable day and campground names. Camp
          pins represent nearby trail positions. No side trips or bookings are
          added.
        </p>
      </form>
    </section>
  );
}
