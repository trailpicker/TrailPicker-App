import { guideSources } from "@/lib/berg-lake-guide";
export function Evidence() {
  return (
    <p className="mt-4 text-xs leading-5 text-slate-500">
      Campground capacities and standard facilities: {" "}
      <a className="underline" href={guideSources.reservations}>BC Parks backcountry campground information</a>.
    </p>
  );
}
export const campProfiles = [
  ["18 tent pads", "South-end picnic tables", "Kinney Lake is the first campground on the route. BC Parks places the day-use picnic tables at the south end of the lake, about 4 km from the trailhead."],
  ["22 tent pads", "Pit toilet and food locker", "Whitehorn is the second campground on the route, before the main climb through the Valley of a Thousand Falls."],
  ["9 tent pads", "Pit toilet and food locker", "Emperor Falls Campground sits beyond the main waterfall section of the trail."],
  ["7 tent pads", "Pit toilet and food locker", "Marmot Campground lies between Emperor Falls and Berg Lake on the upper corridor."],
  ["26 tent pads", "Pit toilet and food locker", "Berg Lake is the largest campground on the route. It sits beside the lake below Mount Robson."],
  ["6 tent pads", "Pit toilet and food locker", "Rearguard is beyond Berg Lake on the upper trail. Include the walk back to the lake when planning an outing from this campground."],
  ["15 tent pads", "Pit toilet and food locker", "Robson Pass is the last campground on the BC side of the corridor, near the provincial boundary."],
];
export function SeasonNotes() {
  return (
    <div className="mt-6 space-y-4 text-sm leading-6 text-slate-700">
      <h3 className="text-lg font-bold">Operating dates and closures</h3>
      <p><b>May 15–27.</b> The operating season begins May 15. Before May 28, camping is first-come, first-served.</p>
      <p><b>May 28–September 29.</b> Reservations are required for overnight stays during this period.</p>
      <p><b>September 30.</b> This is the final day of the published 2027 operating season. BC Parks provides no regular services outside the operating season.</p>
      <p><b>Snowbird Pass.</b> The route closes annually from May 1 to July 1 to protect caribou calving.</p>
      <a className="underline" href={guideSources.park}>BC Parks · operating dates and advisories</a>
    </div>
  );
}
export function Outings() {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-xl font-bold">Day trips from the upper valley</h2>
      <p className="mt-2 text-sm text-slate-600">The historic BC Parks map identifies several side routes. TrailPicker's map coverage varies by route; a line on the map does not establish that the full excursion is open or complete.</p>
      {[
        ["Hargreaves Lake", "The historic park map shows a route climbing above Berg Lake towards Hargreaves Lake. TrailPicker displays the available mapped line as a reference."],
        ["Toboggan Falls", "Toboggan Falls is identified on the historic park map as a side route from the Berg Lake corridor. TrailPicker does not currently provide a complete excursion track."],
        ["Robson Pass and Adolphus Lake", "Robson Pass Campground is near the provincial boundary. The route into Jasper National Park continues under Parks Canada jurisdiction."],
        ["Snowbird Pass", "BC Parks identifies Snowbird Pass as a demanding mountain route and closes it annually from May 1 to July 1 to protect caribou calving. Dogs are not permitted."],
        ["Mumm Basin", "The historic park map identifies the Mumm Basin route. TrailPicker currently displays two disconnected mapped sections and does not provide a continuous route for trip planning."]
      ].map(([name,desc]) => (
        <article key={name} className="mt-4 border-t border-slate-200 pt-4">
          <h3 className="font-bold">{name}</h3>
          <p className="mt-2 text-sm leading-6">{desc}</p>
        </article>
      ))}
      <Evidence />
    </section>
  );
}
export function TravelNotes() {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 text-sm leading-6">
      <h2 className="text-xl font-bold">Before the first night</h2>
      <h3 className="mt-4 font-bold">Allow time for check-in</h3>
      <p>
        The Welcome Centre and trailhead are separate stops. Check the Welcome Centre hours on the BC Parks page, complete the required orientation and collect your permit before continuing to the trailhead. Keep your booking details available offline.
      </p>
      <h3 className="mt-4 font-bold">Plan the approach</h3>
      <p>
        BC Parks estimates about 3½ hours from Prince George or five from
        Edmonton by road. Add time for stops, registration and parking. Confirm
        the final connection and return pickup separately if travelling without
        a car. No shuttle is assumed here.
      </p>
      <h3 className="mt-4 font-bold">Compare arrival options</h3>
      <p>
        Robson River and Robson Meadows are frontcountry campgrounds near the
        park entrance. They have a separate booking process. Staying nearby the
        night before can separate the highway journey from your first trail day.
      </p>
      <h3 className="mt-4 font-bold">Count tent pads</h3>
      <p>
        BC Parks lists up to two tents and six people per pad, with a maximum of
        two pads per booking. Check your tent footprint against the 3 × 3 m pad
        limit. The party must include someone aged 16 or older.
      </p>
      <div className="mt-3 flex flex-wrap gap-4 text-green-900 underline">
        <a href={guideSources.reservations}>Booking and check-in</a>
        <a href="https://bcparks.ca/mount-robson-park/">Frontcountry camping</a>
      </div>
    </section>
  );
}

