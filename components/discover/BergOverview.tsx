import { useState, type ReactNode } from "react";
import { guideSources } from "@/lib/berg-lake-guide";
import { Info } from "lucide-react";

const panel = "rounded-xl border border-slate-200 bg-white p-5 sm:p-6";
const prose = "mt-3 leading-7 text-slate-700";
const facts = [
  ["Location", "Mount Robson Park, BC · Canadian Rockies"],
  ["Route type", "Out and back"],
  ["Trail length", "23 km one way"],
  ["Elevation gain", "800 m"],
  ["Typical duration", "3–5 days"],
  ["Difficulty", "Moderate to strenuous"],
  ["Camping", "7 designated campgrounds · 103 pads"],
  ["2027 reservations", "May 28 – September 29"],
  ["Camping fees", "$10 per person per night, but additional fees may apply"],
  ["Dogs", "Not allowed during overnight visits"],
];
const history = [
  ["2021", "Flood damage", "Rapid snowmelt and heavy rainfall damaged the trail and its crossings, forcing a closure."],
  ["2022", "Rebuilding", "Restoration began in stages, with changes intended to reduce vulnerability to future flooding."],
  ["2023", "Lower valley", "Access returned as far as Kinney Lake."],
  ["2024", "Whitehorn", "The reopened corridor extended to Whitehorn along reconstructed trail."],
  ["2025", "Upper valley", "The main corridor reopened in June, restoring access to the lake-area camps and Robson Pass."],
];
function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className={panel}><h2 className="text-xl font-bold">{title}</h2>{children}</section>;
}
function Reference({ href, children }: { href: string; children: ReactNode }) {
  return <a className="font-semibold text-green-900 underline underline-offset-2" href={href} target="_blank" rel="noreferrer">{children}</a>;
}
const highlightPhotos = [
  {
    "src": "https://upload.wikimedia.org/wikipedia/commons/7/7b/Mount_Robson_Provincial_Park_-_Kinney_Lake.jpg",
    "source": "https://commons.wikimedia.org/wiki/File:Mount_Robson_Provincial_Park_-_Kinney_Lake.jpg",
    "credit": "Don McIntosh \u00b7 2017",
    "license": "https://creativecommons.org/licenses/by-sa/4.0/",
    "label": "CC BY-SA 4.0"
  },
  {
    "src": "https://upload.wikimedia.org/wikipedia/commons/2/24/Emperor_Falls_%285172234295%29.jpg",
    "source": "https://commons.wikimedia.org/wiki/File:Emperor_Falls_%285172234295%29.jpg",
    "credit": "Jeffrey Pang \u00b7 2010",
    "license": "https://creativecommons.org/licenses/by/2.0/",
    "label": "CC BY 2.0"
  },
  {
    "src": "https://upload.wikimedia.org/wikipedia/commons/2/26/Mount_Robson%2C_Berg_Glacier%2C_and_Berg_Lake.jpg",
    "source": "https://commons.wikimedia.org/wiki/File:Mount_Robson%2C_Berg_Glacier%2C_and_Berg_Lake.jpg",
    "credit": "Jeffrey Pang \u00b7 2010",
    "license": "https://creativecommons.org/licenses/by/2.0/",
    "label": "CC BY 2.0"
  },
  {
    "src": "https://upload.wikimedia.org/wikipedia/commons/b/b3/Mount_Robson_and_the_Robson_Glacier.jpg",
    "source": "https://commons.wikimedia.org/wiki/File:Mount_Robson_and_the_Robson_Glacier.jpg",
    "credit": "Brilang \u00b7 2006",
    "license": "https://creativecommons.org/licenses/by-sa/2.0/",
    "label": "CC BY-SA 2.0"
  }
];
function HighlightPhoto({ photo, title }: { photo: typeof highlightPhotos[number]; title: string }) {
  const [failed, setFailed] = useState(false);
  return <figure>{!failed ? <img src={photo.src} alt={title} loading="lazy" onError={() => setFailed(true)} className="aspect-[16/10] w-full object-cover" /> : <div className="aspect-[16/10] flex items-center justify-center bg-slate-100 text-sm text-slate-600">Photo unavailable</div>}<figcaption className="px-3 pt-2 text-xs text-slate-500"><a href={photo.source} target="_blank" rel="noreferrer">{photo.credit}</a> · <a href={photo.license} target="_blank" rel="noreferrer">{photo.label}</a> · display cropped</figcaption></figure>;
}
export default function BergOverview({ onExplore, elevation }: { elevation: ReactNode; onExplore: (tab: "When to go" | "Routes" | "Camping" | "Things to do" | "Itineraries" | "Logistics" | "Preparation") => void }) {
  return <>
    <Section title="About Berg Lake">
      <p className={prose}>The Berg Lake Trail starts near Highway 16 and follows the Robson River through the forest to Kinney Lake. From there, the trail climbs through the Valley of a Thousand Falls, passing White Falls, Falls of the Pool and Emperor Falls before reaching Berg Lake beneath Mount Robson.</p>
      <p className={prose}>The trail continues past the lake to Rearguard and Robson Pass campgrounds. There are several side trails along the way, so you'll have plenty to explore if you're staying for a few nights.</p>
      <p className="mt-4 text-sm text-slate-600">Sources: <Reference href={guideSources.park}>BC Parks trail information</Reference> · <Reference href={guideSources.restoration}>BC Government restoration announcement</Reference></p>
    </Section>
    <Section title="Quick facts">
      <dl className="mt-3 divide-y divide-slate-200 text-sm">{facts.map(([label, value]) => <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-3 py-3"><dt className="text-slate-600">{label}</dt><dd className="font-semibold">
        {label === "Elevation gain" ? (
          <span className="inline-flex items-center gap-2">
            {value}
            <span className="relative inline-flex items-center group">
              <button
                type="button"
                aria-label="About elevation gain"
                title="BC Parks lists 800 m of elevation gain over the 23 km trail. TrailPicker's elevation profile uses mapped terrain data, so the figures may differ."
                className="text-slate-400 hover:text-slate-700"
              >
                <Info size={15} />
              </button>
              <span className="invisible opacity-0 group-hover:visible group-hover:opacity-100 absolute z-20 bottom-full right-0 mb-2 w-64 rounded-lg bg-slate-900 p-3 text-xs font-normal leading-5 text-white shadow-lg transition-opacity">
                BC Parks lists 800 m of elevation gain over the 23 km trail.
                TrailPicker's elevation profile uses mapped terrain data, so
                the figures may differ.
              </span>
            </span>
          </span>
        ) : value}
      </dd></div>)}</dl>
    </Section>
    {elevation}
    <Section title="Why visit">
      <div className="mt-4 grid gap-5 sm:grid-cols-2">{[
        ["Kinney Lake", "Kinney Lake sits about 4 km from the trailhead. BC Parks provides picnic tables at its south end."],
        ["Valley of a Thousand Falls", "The trail climbs through the Valley of a Thousand Falls between Whitehorn and the upper valley."],
        ["Berg Lake and Mount Robson", "Berg Lake lies below Mount Robson, with Berg Glacier above the lake basin."],
        ["Beyond Berg Lake", "The upper corridor continues to Rearguard and Robson Pass. Hargreaves Lake and other side routes appear on the historic park map."],
      ].map(([title, desc], index) => <div key={title} className="overflow-hidden rounded-lg border border-slate-200"><HighlightPhoto photo={highlightPhotos[index]} title={title} /><div className="p-3"><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm leading-6 text-slate-600">{desc}</p></div></div>)}</div>
      <button type="button" className="mt-4 text-sm font-semibold text-green-900 hover:underline" onClick={() => onExplore("Things to do")}>Explore landmarks and excursions →</button>
    </Section>
    <Section title="What to expect and who it suits">
      <h3 className="mt-4 font-semibold">Trail difficulty and terrain</h3>
      <p className={prose}>The broad path to Kinney Lake is the gentlest part of the journey. Beyond Whitehorn, sustained switchbacks, roots and rocks make the waterfall valley the hardest section. The trail levels out above Emperor Falls, but uneven boulders near Marmot can slow progress. The steep descent on the return also takes care.</p>
      <h3 className="mt-5 font-semibold">Who it suits</h3>
      <p className={prose}>The route has seven designated campgrounds with tent pads, pit toilets and bear-proof food lockers. Hikers carry their overnight equipment and cover the full distance on foot. The trail gains 800 m over 23 km, with the main climb in the waterfall valley.</p>
      <h3 className="mt-5 font-semibold">Mountain weather</h3>
      <p className={prose}>The trail climbs from the highway corridor into the upper basin. Pack for rain and cold overnight temperatures. Use a forecast for the trip dates and read BC Parks advisories before setting out.</p>
      <p className="mt-3 text-sm"><Reference href={guideSources.park}>BC Parks safety information</Reference></p>
      <button type="button" className="mt-4 text-sm font-semibold text-green-900 hover:underline" onClick={() => onExplore("Routes")}>Inspect the eight main-trail sections →</button>
    </Section>
    <Section title="How long to spend">
      <p className={prose}>Duration depends on campground availability, the group's experience, conditions and whether the visit includes time in the upper basin. </p>
      <div className="mt-3 divide-y divide-slate-200">{[
        ["3", "Short visit", "A compact visit with little time to explore the lake area and potentially long walking days. Best assessed by experienced groups."],
        ["4", "Balanced visit", "Choose between shorter travel days and more time at the lake, depending on campground availability and group ability."],
        ["5+", "Extended visit", "More time to enjoy the lake, rest and allow for changing weather. Additional excursions depend on conditions and group experience."],
      ].map(([days, title, desc]) => <div key={days} className="flex items-center gap-4 py-4"><div className="w-16 shrink-0 rounded-lg bg-slate-100 py-2 text-center"><div className="text-2xl font-bold text-green-900">{days}</div><div className="text-xs text-slate-600">days</div></div><div><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm leading-6 text-slate-600">{desc}</p></div></div>)}</div>
      <button type="button" className="mt-3 text-sm font-semibold text-green-900 hover:underline" onClick={() => onExplore("Itineraries")}>Compare trip plans →</button>
    </Section>
    <Section title="When to go">
      <div className="mt-4 grid grid-cols-3 gap-2 text-sm">{[["May–Jun", "Early season"], ["Jul–Aug", "Peak summer"], ["Sep", "Late season"]].map(([months, label]) => <div key={months} className={`rounded-lg border p-3 ${months === "Jul–Aug" ? "border-green-200 bg-green-50" : "border-slate-200"}`}><div className="font-semibold">{months}</div><div className="mt-1 text-xs text-slate-600">{label}</div></div>)}</div>
      <p className={prose}>BC Parks lists the 2027 operating season as May 15–September 30. Reservations are required for overnight stays from May 28 through September 29. Snowbird Pass closes annually from May 1 to July 1 for caribou calving.</p>
      <p className="mt-3 text-sm"><Reference href={guideSources.park}>BC Parks dates and advisories</Reference></p>
      <button type="button" className="mt-4 text-sm font-semibold text-green-900 hover:underline" onClick={() => onExplore("When to go")}>See seasonal details →</button>
    </Section>
    <Section title="Trail history and reconstruction">
      <p className={prose}>The 2021 flood changed the geography of the hiking corridor. Restoration moved several trail sections and rebuilt river crossings. Historical maps, published distances and current mapped tracks therefore show different alignments in places.</p>
      <ol className="mt-5 border-l-2 border-green-200 pl-5 space-y-5">{history.map(([year, title, desc]) => <li key={year}><h3 className="font-semibold"><span className="text-green-900">{year}</span> · {title}</h3><p className="mt-1 text-sm leading-6 text-slate-600">{desc}</p></li>)}</ol>
      <p className={prose}>The trail reopened in phases after the 2021 flood. BC Parks and the provincial government document the work and reopening dates. Check the park advisories for current restrictions.</p>
      <p className="mt-3 text-sm"><Reference href={guideSources.restoration}>BC Government restoration announcement</Reference> · <Reference href={guideSources.park}>BC Parks advisories</Reference></p>
    </Section>
  </>;
}

