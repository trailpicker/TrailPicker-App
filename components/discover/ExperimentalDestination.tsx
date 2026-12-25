"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import type { Destination } from "@/lib/destinations";
import {
  mainDistanceTo,
  mapData,
  allPins,
  network,
  nodeName,
  routeKm,
  elevationData,
} from "@/lib/berg-lake-network";
import {
  camps,
  checked,
  guideSources,
  preparation,
  season,
  sideGuides,
  sections,
} from "@/lib/berg-lake-guide";
import {
  campProfiles,
  Outings,
  TravelNotes,
  Evidence,
} from "./BergGuideNotes";
import DestinationSaveButton from "./DestinationSaveButton";
import ShareDestinationButton from "./ShareDestinationButton";
import DiscoverSectionNav from "./DiscoverSectionNav";
import BergLakeNetworkStatus, {
  BergElevation,
  km,
} from "./BergLakeNetworkStatus";
import BergLakeMap from "./BergLakeMap";
import BergLakeItinerary from "./BergLakeItinerary";
import BergOverview from "./BergOverview";
import BergSeason from "./BergSeason";
import { CalendarDays, MapPin, ExternalLink, Info } from "lucide-react";

type Props = {
  destination: Destination;
  saved: boolean;
  signedIn: boolean;
  camps: Destination[];
  classic: ReactNode;
};
const tabs = [
  "Overview",
  "When to go",
  "Routes",
  "Camping",
  "Things to do",
  "Itineraries",
  "Logistics",
  "Preparation",
] as const;
type Tab = (typeof tabs)[number];
const panel = "rounded-xl border border-slate-200 bg-white p-5 sm:p-6";
const button =
  "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-green-900 hover:bg-green-50";
function Source({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-sm font-semibold text-green-900 hover:underline"
    >
      {children}
      <ExternalLink size={13} />
    </a>
  );
}
export default function ExperimentalDestination({
  destination: d,
  saved,
  signedIn,
  classic,
}: Props) {
  const [experimental, setExperimental] = useState(false);
  const [tab, setTab] = useState<Tab>("Overview");
  const [selection, setSelection] = useState<string | null>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const [mapOpen, setMapOpen] = useState(true);
  const [details, setDetails] = useState(false);
  const selectTab = (t: Tab) => {
    setTab(t);
    setSelection(null);
    setMapOpen(true);
  };
  const locate = (id: string) => {
    setSelection(id);
    setMapOpen(true);
    if (window.matchMedia("(max-width: 1023px)").matches)
      requestAnimationFrame(() =>
        document
          .getElementById("berg-map")
          ?.scrollIntoView({ block: "center" }),
      );
  };
  const switcher = (
    <div className="mx-auto flex max-w-screen-xl items-center justify-end gap-1 px-4 py-3 sm:px-6">
      <span className="mr-auto text-xs text-slate-500">Destination layout</span>
      {[false, true].map((v) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={experimental === v}
          onClick={() => setExperimental(v)}
          className={`rounded-lg border px-3 py-2 text-sm font-semibold ${experimental === v ? "border-green-900 bg-green-900 text-white" : "border-slate-200 bg-white text-slate-700"}`}
        >
          {v ? "Experimental" : "Classic"}
        </button>
      ))}
    </div>
  );
  if (!experimental)
    return (
      <>
        {switcher}
        {classic}
      </>
    );
  const geographic = [
    "Overview",
    "Routes",
    "Camping",
    "Things to do",
    "Itineraries",
  ].includes(tab);
  const mode =
    tab === "Camping" || tab === "Itineraries"
      ? "camps"
      : tab === "Things to do"
        ? "side"
        : tab === "Routes"
          ? "main"
          : "all";
  const mapLabel =
    sections.find((s) => s.id === selection)?.title ??
    network.routes.find((r) => "route:" + r.id === selection)?.name ??
    (selection ? nodeName(selection) : null);
  return (
    <main className="min-h-screen bg-[#f6f8f7] pb-16 text-slate-900">
      {switcher}
      <div className="mx-auto max-w-screen-xl space-y-5 px-4 sm:px-6 lg:px-8">
        <DiscoverSectionNav active="destinations" />
        <figure className="relative overflow-hidden rounded-xl bg-green-950">
          <img
            src="/berg-guide.jpg"
            width={2048}
            height={1152}
            alt="Berg Lake beneath Mount Robson and its glaciers"
            className="max-h-[420px] w-full object-cover"
          />
          <figcaption className="absolute bottom-2 right-2 rounded bg-black/70 px-2 py-1 text-xs text-white">
            <a href="https://commons.wikimedia.org/wiki/File:Berg_Lake_And_Mt_Robson_(118064361).jpeg">
              Matt Scobel · 2015
            </a>{" "}
            ·{" "}
            <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>{" "}
            · cropped
          </figcaption>
        </figure>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold tracking-tight">{d.name}</h1>
            <p className="mt-2 text-sm text-slate-600">
              {d.park} · {d.region}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <DestinationSaveButton
              destinationId={d.id}
              saved={saved}
              signedIn={signedIn}
            />
            <ShareDestinationButton />
            <button
              className="rounded-lg bg-green-900 px-4 py-2 text-sm font-semibold text-white"
              onClick={() => selectTab("Itineraries")}
            >
              Plan a trip
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ["Distance to Berg Lake", "19.9 km", "One way · mapped"],
            ["Typical duration", "3–5 days", "Multi-day backpacking"],
            ["Campgrounds", "7", "103 tent pads"],
            ["Peak summer", "Jul – Aug", "Check current conditions"],
          ].map(([k, v, detail]) => (
            <div
              key={k}
              className="rounded-lg border border-slate-200 bg-white p-4"
            >
              <p className="text-xs text-slate-500">{k}</p>
              <p className="mt-1 text-lg font-bold">{v}</p>
              <p className="mt-1 text-xs text-slate-500">{detail}</p>
            </div>
          ))}
        </div>
        <nav
          aria-label="Destination guide sections"
          className="z-20 flex flex-wrap gap-1 lg:sticky lg:top-0 border-b border-slate-200 bg-[#f6f8f7] py-2"
        >
          {tabs.map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => selectTab(t)}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${tab === t ? "bg-green-900 text-white" : "text-slate-600 hover:bg-white"}`}
            >
              {t}
            </button>
          ))}
        </nav>
        <div
          className={`grid items-start gap-5 ${geographic ? "lg:grid-cols-[minmax(0,1fr)_minmax(340px,44%)]" : "lg:grid-cols-[minmax(0,1fr)_300px]"}`}
        >
          <div className="min-w-0 space-y-5">
            {tab === "Overview" && (
              <>
                <BergOverview onExplore={selectTab} elevation={<BergElevation selection={null} />} />
              </>
            )}
            {tab === "Routes" && (
              <BergLakeNetworkStatus selection={selection} onLocate={locate} />
            )}
            {tab === "When to go" && <BergSeason />}
            {tab === "Camping" && (
              <section className={panel}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xl font-bold">Where to stay</h2>
                  <span className="text-xs text-slate-500">
                    BC Parks tent-pad capacities
                  </span>
                </div>
                <div className="mt-4 divide-y divide-slate-200">
                  {camps.map((c, i) => (
                    <article
                      key={c.id}
                      className={`py-4 ${selection === c.id ? "rounded-lg bg-green-50 px-3 -mx-3" : ""}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold">
                            <Link
                              href={"/discover/destinations/" + c.id}
                              className="hover:underline"
                            >
                              {c.name}
                            </Link>
                          </h3>
                          <p className="mt-1 text-xs text-slate-500">
                            {km(mainDistanceTo(c.id))} from trail start ·{" "}
                            {c.sites} tent pads · {c.role}
                          </p>
                        </div>
                        <button className={button} onClick={() => locate(c.id)}>
                          <MapPin size={14} />
                          Map
                        </button>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-slate-700">
                        {campProfiles[i][2]}
                      </p>
                      <p className="mt-2 text-xs font-semibold text-green-900">
                        {campProfiles[i][0]} · {campProfiles[i][1]}
                      </p>
                      <label className="mt-2 inline-flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={compare.includes(c.id)}
                          onChange={(e) =>
                            setCompare((ids) =>
                              e.target.checked
                                ? [...ids, c.id]
                                : ids.filter((id) => id !== c.id),
                            )
                          }
                        />
                        Compare
                      </label>
                    </article>
                  ))}
                </div>
                {compare.length > 0 && (
                  <div className="mt-5 overflow-x-auto">
                    <h3 className="mb-2 font-semibold">Selected campgrounds</h3>
                    <button
                      className="mb-3 text-sm font-semibold text-green-900 underline"
                      onClick={() => selectTab("Itineraries")}
                    >
                      Review these camps in the itinerary editor →
                    </button>
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="p-2">Camp</th>
                          <th className="p-2">Mapped km</th>
                          <th className="p-2">Pads</th>
                          <th className="p-2">Setting</th>
                          <th className="p-2">Shelter</th>
                        </tr>
                      </thead>
                      <tbody>
                        {camps
                          .filter((c) => compare.includes(c.id))
                          .map((c) => (
                            <tr
                              key={c.id}
                              className="border-b border-slate-100"
                            >
                              <td className="p-2">{c.name}</td>
                              <td className="p-2">
                                {km(mainDistanceTo(c.id))}
                              </td>
                              <td className="p-2">{c.sites}</td>
                              <td className="p-2">
                                {campProfiles[camps.indexOf(c)][0]}
                              </td>
                              <td className="p-2">
                                {campProfiles[camps.indexOf(c)][1]}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="mt-4 text-sm text-slate-600">
                  BC Parks lists pit toilets and food lockers at every
                  designated campground. Distances are mapped approach
                  map estimates; they do not represent exact access distances or live booking availability.
                </p>
                <div className="mt-3">
                  <Source href={guideSources.reservations}>
                    Official campground capacities and rules
                  </Source>
                </div>
                <Evidence />
              </section>
            )}
            {tab === "Things to do" && (
              <>
                <Outings />
                <section className={panel}>
                  <h2 className="text-xl font-bold">Mapped trail segments</h2>
                  <p className="mt-2 text-sm text-slate-600">
                    Mapped portions are reference information. They do not form a complete
                    excursion distances or verified access.
                  </p>
                  <div className="mt-3 divide-y divide-slate-200">
                    {sideGuides.map((s) => (
                      <article
                        key={s.id}
                        className={`py-4 ${selection === "route:" + s.id ? "rounded-lg bg-green-50 -mx-3 px-3" : ""}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-bold">{s.title}</h3>
                            <p className="mt-1 text-xs text-slate-500">
                              {s.status} · {routeKm(s.id).toFixed(1)} km of
                              mapped lines
                            </p>
                          </div>
                          <button
                            className={button}
                            onClick={() => locate("route:" + s.id)}
                          >
                            <MapPin size={14} />
                            Map
                          </button>
                        </div>
                        <p className="mt-2 text-sm leading-6 text-slate-700">
                          {s.description}
                        </p>
                        <a
                          href={guideSources[s.source]}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-block text-xs font-semibold text-green-900 underline"
                        >
                          Source
                        </a>
                      </article>
                    ))}
                  </div>
                </section>
                <section className={panel}>
                  <h2 className="text-xl font-bold">Landmarks</h2>
                  <ul className="mt-3 divide-y divide-slate-100">
                    {network.pointsOfInterest.map((id) => (
                      <li
                        key={id}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <span>{nodeName(id)}</span>
                        {allPins.some((p) => p.id === id) ? (
                          <button
                            className="text-xs font-semibold text-green-900 underline"
                            onClick={() => locate(id)}
                          >
                            Locate
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500">
                            No distinct mapped point
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            )}
            <div hidden={tab !== "Itineraries"}>
              <BergLakeItinerary onLocate={locate} comparison={compare} />
            </div>
            {tab === "Logistics" && (
              <>
                <section className={panel}>
                  <h2 className="text-xl font-bold">
                    Reservations and permits
                  </h2>
                  <p className="mt-3 text-sm leading-6 text-slate-700">
                    2027 reservations opened December 15, 2026 at{" "}
                    {season.bookingTime}. Overnight camping during the published
                    booking period requires a reservation. Check in at the
                    Welcome Centre before starting a booked stay.
                  </p>
                  <dl className="mt-4 divide-y divide-slate-200 text-sm">
                    <div className="flex justify-between gap-4 py-3">
                      <dt>Camping, age 16+</dt>
                      <dd className="font-semibold">$10 CAD / night</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-3">
                      <dt>Age 6–15</dt>
                      <dd className="font-semibold">$5 CAD / night</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-3">
                      <dt>Non-BC resident adult surcharge</dt>
                      <dd className="font-semibold">$20 CAD / stay</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-3">
                      <dt>Reservation transaction fee</dt>
                      <dd className="font-semibold">
                        $6 / pad / night (max $18, plus tax)
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Source href={guideSources.booking}>
                      Official reservation service
                    </Source>
                    <Source href={guideSources.fees}>Current fees</Source>
                    <Source href={guideSources.reservations}>
                      Reservation policy
                    </Source>
                  </div>
                </section>
                <section className={panel}>
                  <h2 className="text-xl font-bold">Getting there</h2>
                  <p className="mt-3 text-sm leading-6">
                    The trailhead is near the Welcome Centre in Mount Robson
                    Park, at the end of Kinney Lake Road. Valemount, McBride and
                    Jasper are nearby communities. Check road access, parking
                    and local transport directly before travel.
                  </p>
                  <p className="mt-3 text-sm leading-6">
                    Dogs are limited to leashed day visits on the main trail;
                    they are excluded from overnight trips and Snowbird Pass.
                  </p>
                  <div className="mt-4">
                    <Source href={guideSources.park}>
                      Official access and park rules
                    </Source>
                  </div>
                </section>
                <TravelNotes />
              </>
            )}
            {tab === "Preparation" && (
              <section className={panel}>
                <h2 className="text-xl font-bold">
                  Prepare for the destination
                </h2>
                <div className="mt-3 divide-y divide-slate-200">
                  {preparation.map((p) => (
                    <div className="py-4" key={p.title}>
                      <h3 className="font-semibold">{p.title}</h3>
                      <p className="mt-2 text-sm leading-6 text-slate-600">
                        {p.detail}
                      </p>
                    </div>
                  ))}
                </div>
                <Source href={guideSources.park}>
                  Official park preparation and advisories
                </Source>
                <h3 className="mt-6 font-bold">Review your build</h3>
                <p className="mt-2 text-sm leading-6">
                  Check the sleep system against the overnight forecast at camp
                  elevation. Include rain protection, warm dry layers, a water
                  treatment method, a paper map and first aid supplies. Camp
                  shelters are shared spaces. Plan for a self-contained
                  overnight setup even where a shelter is reported.
                </p>
                <p className="mt-3 text-sm leading-6">
                  In Trip Planner, compare the climbing day with the return day
                  before assigning meals and water. The mapped tracks contain no
                  verified refill stops. Leave an offline itinerary with a
                  trusted contact and confirm an emergency communication plan.
                </p>
              </section>
            )}
          </div>
          <aside className="min-w-0 space-y-4 lg:sticky lg:top-16 lg:self-start lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto">
            {geographic && (
              <section
                id="berg-map"
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-3">
                  <div>
                    <h2 className="font-bold">
                      {tab === "Camping"
                        ? "Campground map"
                        : tab === "Things to do"
                          ? "Side-route map"
                          : "Destination map"}
                    </h2>
                    {mapLabel && (
                      <p className="text-xs text-slate-500">{mapLabel}</p>
                    )}
                  </div>
                  <button
                    className={button}
                    aria-expanded={mapOpen}
                    onClick={() => setMapOpen((x) => !x)}
                  >
                    {mapOpen ? "Hide" : "Show"}
                  </button>
                </div>
                {mapOpen && (
                  <BergLakeMap
                    mode={mode}
                    selection={selection}
                    onSelect={setSelection}
                  />
                )}
              </section>
            )}
            {tab === "Routes" && <BergElevation selection={selection} />}
            {tab !== "Routes" && (
              <section className={panel}>
                <h2 className="flex items-center gap-2 font-bold">
                  <CalendarDays size={17} />
                  2027 dates and planning
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Reservations: May 28 – Sep 29. TrailPicker does not check campground availability.
                </p>
                <div className="mt-3">
                  <Source href={guideSources.park}>
                    Read BC Parks notices
                  </Source>
                </div>
                {tab !== "Itineraries" && (
                  <button
                    className="mt-4 w-full rounded-lg bg-green-900 py-2.5 text-sm font-semibold text-white"
                    onClick={() => selectTab("Itineraries")}
                  >
                    Plan your trip
                  </button>
                )}
              </section>
            )}
            <section className="rounded-lg border border-slate-200 bg-white p-4">
              <button
                onClick={() => setDetails((x) => !x)}
                aria-expanded={details}
                className="flex w-full items-center justify-between text-sm font-semibold"
              >
                <span className="flex items-center gap-2">
                  <Info size={15} />
                  Sources and map notes
                </span>
                {details ? "−" : "+"}
              </button>
              {details && (
                <div className="mt-3 space-y-3 text-xs leading-5 text-slate-600">
                  <p>
                    Official park and reservation facts checked {checked}; map
                    data is from OSM on {mapData.retrieved}. Neither is live. BC
                    Parks says its updated trail map is pending.
                  </p>
                  <p>
                    <a
                      href={mapData.licenseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline"
                    >
                      © OpenStreetMap contributors · ODbL
                    </a>{" "}
                    — independently mapped areas and routes. Use official park information for navigation.{" "}
                    <a
                      className="underline"
                      href={mapData.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Source extract
                    </a>
                    .
                  </p>
                  <p>{elevationData.attribution}</p>
                  <p>
                    Elevation comes from an older surface model; it does not represent a current trail survey. Side routes may be incomplete, access restricted or
                    unsafe. Use official maps and current park information for navigation.
                  </p>
                </div>
              )}
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}

