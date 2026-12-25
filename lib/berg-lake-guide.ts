/** Original descriptions distilled from source facts, not copied guide text. */
export const guideSources = {
  park: "https://bcparks.ca/mount-robson-park/berg-lake-trail/",
  reservations:
    "https://bcparks.ca/reservations/backcountry-camping/berg-lake-trail/",
  restoration: "https://news.gov.bc.ca/releases/2025ENV0005-000247",
  historicalMap:
    "https://nrs.objectstore.gov.bc.ca/kuwyyf/berg_lake_trail_map_fce7c2b377.pdf",
  fees: "https://bcparks.ca/reservations/camping-fees/",
  booking: "https://camping.bcparks.ca/",
} as const;
export const checked = "2026-12-16";
export const season = {
  year: 2027,
  operatingStart: "2027-05-15",
  operatingEnd: "2027-09-30",
  reservationStart: "2027-05-28",
  reservationEnd: "2027-09-29",
  bookingOpened: "2026-12-15",
  bookingTime: "7 am Pacific",
};
export const sections = [
  {
    id: "guide-1",
    title: "Trailhead to Kinney Lake",
    description:
      "The trail follows the Robson River through forest to Kinney Lake. BC Parks places the picnic area at the south end of the lake, about 4 km from the parking lot. The Kinney Lake Campground lies farther along the trail.",
    highlights: ["Robson River", "Kinney Lake"],
    source: "park",
  },
  {
    id: "guide-2",
    title: "Around Kinney Lake",
    description:
      "The trail continues along Kinney Lake before reaching the campground. The lakeside picnic area is available to day hikers and overnight visitors; the campground is farther along the route.",
    highlights: ["Kinney Lake", "Kinney Lake Campground"],
    source: "park",
  },
  {
    id: "guide-3",
    title: "Kinney Lake to Whitehorn",
    description:
      "Beyond Kinney Lake, the route crosses the river flats on the reconstructed trail and bridges, then climbs towards Whitehorn Campground. BC Parks identifies this section as Phase 2 of the post-2021 restoration.",
    highlights: ["Kinney Lake flats", "Whitehorn"],
    source: "restoration",
  },
  {
    id: "guide-4",
    title: "Whitehorn to Emperor Falls",
    description:
      "From Whitehorn, the trail climbs through the Valley of a Thousand Falls towards Emperor Falls. BC Parks identifies the Whitehorn-to-Berg Lake corridor as the third phase of the trail restoration, which included trail rebuilding and realignment.",
    highlights: [
      "Valley of a Thousand Falls",
      "White Falls",
      "Falls of the Pool",
      "Emperor Falls",
    ],
    source: "restoration",
  },
  {
    id: "guide-5",
    title: "Emperor Falls to Marmot",
    description:
      "The trail continues from Emperor Falls towards Marmot Campground and the Berg Lake basin. The mapped route shows this section beyond the main waterfall climb; use the route profile for the elevation change recorded in TrailPicker’s map data.",
    highlights: ["Upper Robson River valley", "Marmot"],
    source: "restoration",
  },
  {
    id: "guide-6",
    title: "Marmot to Berg Lake",
    description:
      "Marmot Campground lies before Berg Lake Campground on the main corridor. Berg Lake sits below Mount Robson and beside the Berg Glacier basin. The BC Parks campground list gives Marmot 7 tent pads and Berg Lake 26.",
    highlights: ["Berg Lake", "Mount Robson", "Glaciers"],
    source: "historicalMap",
  },
  {
    id: "guide-7",
    title: "Berg Lake to Rearguard",
    description:
      "Rearguard Campground lies beyond Berg Lake Campground on the upper trail. BC Parks lists 6 tent pads at Rearguard and 26 at Berg Lake. Include the extra walk to the lake when planning a day based at Rearguard.",
    highlights: ["Rearguard Campground"],
    source: "historicalMap",
  },
  {
    id: "guide-8",
    title: "Rearguard to Robson Pass",
    description:
      "Robson Pass Campground is the final campground on the BC side of the corridor. The provincial boundary is beyond the campground; travel into Jasper National Park is subject to Parks Canada rules and advisories.",
    highlights: ["Robson Pass"],
    source: "park",
  },
] as const;
export const camps = [
  {
    id: "kinney-lake-robson",
    name: "Kinney Lake",
    sites: 18,
    role: "Lower valley",
    note: "Closest of the listed campgrounds to the trailhead; useful for comparing lower-valley overnight plans.",
  },
  {
    id: "whitehorn-robson",
    name: "Whitehorn",
    sites: 22,
    role: "Intermediate",
    note: "An intermediate campground before the main waterfall ascent. BC Parks identifies an operator station here.",
  },
  {
    id: "emperor-falls-robson",
    name: "Emperor Falls",
    sites: 9,
    role: "Upper valley",
    note: "Small campground beyond the steep waterfall section; compare its location with Whitehorn and Marmot.",
  },
  {
    id: "marmot-robson",
    name: "Marmot",
    sites: 7,
    role: "Lake area",
    note: "Smaller overnight option before the main Berg Lake campground.",
  },
  {
    id: "berg-lake-robson",
    name: "Berg Lake",
    sites: 26,
    role: "Lake area",
    note: "Largest designated campground in the corridor, near the lake and upper-valley points of interest.",
  },
  {
    id: "rearguard-robson",
    name: "Rearguard",
    sites: 6,
    role: "Upper valley",
    note: "Smallest campground by published tent-pad count; farther along the corridor than Berg Lake.",
  },
  {
    id: "robson-pass-robson",
    name: "Robson Pass",
    sites: 15,
    role: "Upper endpoint",
    note: "Farthest campground in this guide, near the provincial boundary. BC Parks identifies a ranger station in the pass area.",
  },
] as const;
export type CampId = (typeof camps)[number]["id"];
export const sideGuides = [
  {
    id: "emperor-falls-viewpoint",
    title: "Emperor Falls",
    description:
      "The Emperor Falls viewpoint is identified on the historic park map. TrailPicker shows the mapped spur separately from the main corridor.",
    status: "Mapped viewpoint spur",
    source: "historicalMap",
  },
  {
    id: "hargreaves-lake",
    title: "Hargreaves Lake",
    description:
      "The historic park map identifies a side route above Berg Lake towards Hargreaves Lake. TrailPicker displays the available mapped line as a reference route.",
    status: "Historic route shown on park map",
    source: "historicalMap",
  },
  {
    id: "toboggan-falls",
    title: "Toboggan Falls",
    description:
      "Toboggan Falls is identified as a side route on the historic park map. TrailPicker displays the available mapped line; it does not represent a verified full excursion track.",
    status: "Historic route shown on park map",
    source: "historicalMap",
  },
  {
    id: "mumm-basin",
    title: "Mumm Basin",
    description:
      "The historic park map identifies the Mumm Basin route. TrailPicker currently displays two disconnected mapped sections, so it does not provide a continuous route for trip planning.",
    status: "Incomplete map coverage",
    source: "historicalMap",
  },
  {
    id: "snowbird-pass",
    title: "Snowbird Pass",
    description:
      "Snowbird Pass is a demanding mountain route. BC Parks closes it annually from May 1 to July 1 to protect caribou calving, and dogs are prohibited.",
    status: "Seasonal closure · advanced terrain",
    source: "park",
  },
] as const;
export const preparation = [
  {
    title: "Water",
    detail:
      "BC Parks maintains a park-wide water-treatment advisory for the trail. Water-source pins show mapped locations; treat all water before drinking.",
  },
  {
    title: "Food and wildlife",
    detail:
      "All seven designated camps have food lockers. Follow current park wildlife and food-storage guidance.",
  },
  {
    title: "Campfires",
    detail: "Open campfires are prohibited year-round throughout the corridor.",
  },
  {
    title: "Communication",
    detail:
      "The park reports no cellular service along the trail. Review official emergency-planning guidance and share trip details with a trusted person.",
  },
  {
    title: "Conditions",
    detail:
      "Read the current BC Parks advisories before departure. Carry an appropriate map and navigation tools; there is no cellular service on the trail.",
  },
] as const;

/** BC Geographical Names Office representative area locations, separate from OSM. */
export const geographicLandmarks = [
  {
    id: "mist-glacier",
    coordinate: [-(119 + 10 / 60 + 4 / 3600), 53 + 7 / 60 + 41 / 3600] as [
      number,
      number,
    ],
    sourceUrl: "https://apps.gov.bc.ca/pub/bcgnws/names/38232.html",
  },
  {
    id: "reef-icefield",
    coordinate: [-(119 + 1 / 60 + 4 / 3600), 53 + 7 / 60 + 59 / 3600] as [
      number,
      number,
    ],
    sourceUrl: "https://apps.gov.bc.ca/pub/bcgnws/names/18924.html",
  },
] as const;

