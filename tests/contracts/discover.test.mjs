// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import * as dep1 from "node:assert/strict";
import * as dep2 from "node:fs";
import * as dep3 from "node:path";
import * as dep4 from "node:url";
import * as dep5 from "node:test";



import * as dep9 from "../../lib/destination-detail.ts";
import * as dep10 from "../../lib/discover-trip.ts";





const testBaseURL = new URL('../suite.mjs', import.meta.url).href;

// discover fixes
{
  const assert = dep1.default;
  const { readFileSync } = dep2;
  const path = dep3.default;
  const { fileURLToPath } = dep4;
  const test = dep5.default;

  const root=path.resolve(path.dirname(fileURLToPath(testBaseURL)),'..');
  const read=rel=>readFileSync(path.join(root,rel),'utf8');

  test('destination cards lead to the trip setup form rather than silently creating builds',()=>{
    const landing=read('components/discover/DiscoverLanding.tsx');
    const details=read('components/discover/DestinationDetail.tsx');
    const form=read('components/discover/DestinationTripForm.tsx');
    assert.doesNotMatch(landing,/startDestinationPlan/);
    assert.match(landing,/destinationHref\(destination\.id\)\}#plan-trip-heading/);
    assert.match(details,/<DestinationTripForm destination=\{destination\}/);
    assert.match(form,/id="plan-trip-heading"/);
    assert.match(form,/name="startDate"/);
    assert.match(form,/name="endDate"/);
    assert.match(form,/name="people"/);
  });

  test('server handoff forwards chosen name, dates, people and seed option',async()=>{
    const source=read('app/discover/actions.ts');
    const start=source.indexOf('export async function startDestinationPlan(');
    const finish=source.indexOf('\n}',start)+2;
    assert.ok(start>0 && finish>start);
    const code=source.slice(start,finish)
      .replace('export async function startDestinationPlan(formData: FormData): Promise<void>', 'async function startDestinationPlan(formData)')
      .replace(' as const','');
    const received=[];
    const action=new Function('services',`const {getDestination,createBuild}=services;\n${code}\nreturn startDestinationPlan;`)(
      {getDestination:id=>id==='lake' ? {id,name:'Lake',region:'Coast',park:'Park'} : null,
        createBuild:async form=>received.push(form)});
    const data=new FormData();
    for(const [k,v] of Object.entries({destinationId:'lake',name:'My trip',startDate:'2028-06-01',endDate:'2028-06-05',people:'3',seedItinerary:'1',isPublic:'true',discoverPlan:'0'}))data.set(k,v);
    await action(data);
    assert.equal(received.length,1);
    assert.deepEqual(Object.fromEntries(received[0]),{
      name:'My trip',destinationId:'lake',startDate:'2028-06-01',endDate:'2028-06-05',people:'3',discoverPlan:'1',seedItinerary:'1',
    });
    await assert.rejects(action(new FormData()),/destination/i);
    const bad=new FormData();bad.set('destinationId','nope');
    await assert.rejects(action(bad),/Destination not found/);
  });

  test('build destination type supports the full catalog and nullable coordinates',()=>{
    const types=read('lib/destinations.ts');
    const data=JSON.parse(read('data/destinations.json'));
    assert.equal(data.length,184);
    assert.equal(new Set(data.map(item=>item.id)).size,data.length);
    assert.match(types,/latitude: number \| null/);
    assert.match(types,/longitude: number \| null/);
    assert.match(types,/kind: DestinationKind/);
    assert.match(types,/activities: DestinationActivity\[\]/);
    assert.match(types,/distanceType: DistanceType \| null/);
    const kinds=new Set(['campground','lake','trail','summit','waterfall','viewpoint','coastal','backcountry-area','meadow','hut']);
    const activities=new Set(['hiking','backpacking','camping','paddling']);
    for(const item of data){
      assert.ok(kinds.has(item.kind),`unexpected kind ${item.id}`);
      assert.ok(Array.isArray(item.activities) && item.activities.every(a=>activities.has(a)),`bad activities ${item.id}`);
      assert.ok(item.distanceType===null||['one-way','round-trip','loop'].includes(item.distanceType));
      assert.ok((item.latitude===null&&item.longitude===null)||(typeof item.latitude==='number'&&typeof item.longitude==='number'));
    }
  });

  test('planner recognises tab=trip and shows TripPlanner',()=>{
    const page=read('app/build/[id]/page.tsx');
    const build=read('app/build/actions.ts');
    assert.match(page,/const activeTab = tab === "trip" \? "trip" : "gear"/);
    assert.match(page,/activeTab === "trip"\s*\?/);
    assert.match(page,/<TripPlanner/);
    assert.match(build,/discoverPlan \? "\?tab=trip" : ""/);
  });
}

// discover packs
{
  const test = dep5.default;
  const assert = dep1.default;
  const fs = dep2.default;
  const path = dep3.default;
  const { fileURLToPath } = dep4;

  const root=path.resolve(path.dirname(fileURLToPath(testBaseURL)),'..');
  const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');
  

  test('Builds view queries public builds with gear, uses database pagination and parameterized SQL',()=>{
   const page=read('components/discover/DiscoverResultsServer.tsx');const query=read('lib/discover-packs-query.ts');
   assert.match(page,/if \(filters\.view === "packs"\)/);assert.match(page,/queryPublicPackIds\(packFilters\)/);
   assert.match(page,/isPublic:true,items:\{some:\{\}\}/);
   assert.match(query,/WHERE b\."isPublic" = TRUE/);
   assert.match(query,/Prisma\.sql/);assert.match(query,/Prisma\.join\(terms, " AND "\)/);
   assert.match(query,/LIMIT \$\{PACK_PAGE_SIZE\} OFFSET/);
   assert.match(query,/"missingBase" = 0/);assert.match(query,/"missingCost" = 0/);
   assert.doesNotMatch(query,/\$queryRawUnsafe/);
  });
  test('Public build detail denies nonpublic and omits owner notes and bookings',()=>{
   const page=read('app/discover/packs/[id]/page.tsx');const ui=read('components/discover/PublicPackDetail.tsx');
   assert.match(page,/where:\{id,isPublic:true,items:\{some:\{\}\}\}/);
   assert.doesNotMatch(page,/(tripLogistics|routeWaypoints|reservation:true|notes:true|email:true)/);
   assert.match(page,/evaluateCompatibility\(/);
   assert.match(ui,/Gear compatibility notes/);assert.match(ui,/PackActions/);
  });
  test('Saved action revalidates pack details and reuse copies private',()=>{
   const code=read('app/discover/actions.ts');
   assert.match(code,/revalidatePath\(`\/discover\/packs\/\$\{encodeURIComponent\(id\)\}`\)/);
   assert.match(code,/isPublic: false/);
   assert.match(code,/copyPublicBuild/);
   assert.match(code,/Never duplicate private logistics/);
  });
}

// discover part1
{
  const test = dep5.default;
  const assert = dep1.default;
  const { readFileSync } = dep2;

  
  const { relatedCampgrounds } = dep9;
  const read=rel=>readFileSync(new URL('../'+rel,testBaseURL),'utf8');

  test('10 non-redundant finder questions use the existing Lucide icon family',()=>{
   const finder=read('components/discover/AdventureFinder.tsx');
   for(const key of ['area','activity','difficulty','distance','gain','scenery','dogs','toilets','storage','priority'])assert.match(finder,new RegExp(`name="${key}"`));
   assert.match(finder,/<SceneryIcon scene=\{scene\}/);
   const icons=read('components/discover/SceneryIcon.tsx');
   for(const key of ['any','lakes','summits','forest','coast','meadows'])assert.match(icons,new RegExp(`${key}:`));
   assert.match(icons,/lucide-react/);assert.doesNotMatch(icons,/<svg/);
  });

  test('published trip route is selected and displayed, not only copied',()=>{
   const page=read('app/discover/trips/[id]/page.tsx');
   const view=read('components/discover/PublicTripDetail.tsx');
   assert.match(page,/routeWaypoints:true/);assert.match(page,/waypoints=\{trip.routeWaypoints\}/);
   assert.match(view,/publicRouteWaypoints\(waypoints/);assert.match(view,/DiscoverLocationMap coords=\{coords\} points=\{route\}/);
   assert.match(view,/Mapped stops/);
   assert.doesNotMatch(page,/tripLogistics:true|reservation:true|notes:true/);
  });
  test('destination and builder maps use canonical OSM tile URL, send origin and offer fallback',()=>{
   const detail=read('components/discover/DestinationDetail.tsx');
   const pub=read('components/discover/PublicTripDetail.tsx');
   const map=read('components/discover/DiscoverLocationMapInner.tsx');
   const route=read('components/builder/TripPlanner/RouteMapInner.tsx');
   const location=read('components/build/LocationMap.tsx');
   assert.doesNotMatch(detail,/<iframe/);assert.doesNotMatch(pub,/<iframe/);
   for(const text of [map,route,location]){
    assert.match(text,/https:\/\/tile.openstreetmap.org\/\{z\}\/\{x\}\/\{y\}.png/);
    assert.match(text,/referrerPolicy="origin"/);
   }
   assert.match(map,/tileerror/);assert.match(route,/tileerror/);
  });
  test('green plan CTA is a real link to the destination trip form',()=>{
   for(const path of ['components/discover/DiscoverHome.tsx','components/discover/DiscoverLanding.tsx','components/discover/AdventureFinder.tsx','components/discover/DestinationDetail.tsx']){
    const content=read(path); assert.match(content,/Plan this destination/);assert.match(content,/plan-trip-heading/);
   }
  });
  test('nearby campground copy is natural and suggestions stay in same region across parks',()=>{
   const detail=read('components/discover/DestinationDetail.tsx');
   assert.match(detail,/Camping near this destination/);assert.doesNotMatch(detail,/Same park first, then sites with coordinates within 35 km/);
   const a={id:'a',park:'Sample Park',region:'Sea to Sky',kind:'lake',latitude:49,longitude:-123};
   const b={...a,id:'b',park:'Other Park',kind:'campground',latitude:49.001};
   const c={...b,id:'c',region:'Canadian Rockies'};
   assert.deepEqual(relatedCampgrounds(a,[a,b,c]).map(x=>x.destination.id),['b']);
  });
}

// discover part2
{
  const test = dep5.default;
  const assert = dep1.default;
  const { readFileSync } = dep2;
  const read=path=>readFileSync(new URL('../'+path,testBaseURL),'utf8');

  test('finder uses the same Lucide activity icons and filter pill treatment as destination search',()=>{
    const finder=read('components/discover/AdventureFinder.tsx');
    const search=read('components/discover/DiscoverLanding.tsx');
    for(const icon of ['Compass','Footprints','Backpack','Tent','Waves']){
      assert.match(finder,new RegExp(`\\b${icon}\\b`));
      assert.match(search,new RegExp(`\\b${icon}\\b`));
    }
    for(const label of ['Everything','Hiking','Backpacking','Camping','Paddling']){
      assert.match(finder,new RegExp(`label:"${label}"`));
      assert.match(search,new RegExp(`label: "${label}"`));
    }
    assert.match(finder,/peer-checked:bg-green-900/);
    assert.match(finder,/name="activity"/);
    assert.doesNotMatch(finder,/name="style"|name="style" value/);
    assert.doesNotMatch(finder,/Preferred activity|What kind of outing/);
  });

  test('scenery has Lucide icons instead of handdrawn SVGs or emoji',()=>{
    const icons=read('components/discover/SceneryIcon.tsx');
    for(const icon of ['Compass','Waves','Mountain','Trees','Sailboat','Flower2'])assert.match(icons,new RegExp(`\\b${icon}\\b`));
    assert.doesNotMatch(icons,/<svg|<path|<circle|[\u{1F300}-\u{1FAFF}]/u);
  });

  test('finder does not display decorative question numbers and retains filter sections',()=>{
    const finder=read('components/discover/AdventureFinder.tsx');
    assert.doesNotMatch(finder,/<GroupHeading number=|\{number\}/);
    assert.doesNotMatch(finder, /(?:label="|<legend[^>]*>)(\d+)\.\s/);
    assert.match(finder, /name="activity"/);
    assert.match(finder, /name="difficulty"/);
  });

  test('Discover OSM map zooms only with Ctrl+wheel and ordinary scrolling remains free',()=>{
    const map=read('components/discover/DiscoverLocationMapInner.tsx');
    const zoom=read('components/discover/CtrlWheelZoom.tsx');
    assert.match(zoom,/if\(!event\.ctrlKey\)/);
    assert.match(zoom,/event\.preventDefault\(\)/);
    assert.match(zoom,/map\.setZoomAround\(/);
    assert.match(zoom,/passive:false/);
    assert.match(map,/scrollWheelZoom=\{false\}/);
    assert.match(map,/<CtrlWheelZoom>/);
    assert.match(map,/Ctrl \+ scroll to zoom/);
  });

  test('text-only public trip hero is content-sized; photos retain room',()=>{
    const pub=read('components/discover/PublicTripDetail.tsx');
    assert.match(pub,/photo \? "min-h-\[210px\] sm:min-h-\[260px\]" : ""/);
    assert.doesNotMatch(pub,/sm:min-h-\[330px\]|min-h-52/);
    assert.match(pub,/Public community itinerary/i);
  });
}

// discover phase2
{
  const assert = dep1.default;
  const test = dep5.default;
  const fs = dep2.default;
  const { fileURLToPath } = dep4;
  const path = dep3.default;
  

  

  

  

  test('detail route, metadata, plan action and related links are wired',()=>{
    const dir=path.dirname(fileURLToPath(testBaseURL));
    const file=fs.readFileSync(path.join(dir,'../app/discover/destinations/[id]/page.tsx'),'utf8');
    const component=fs.readFileSync(path.join(dir,'../components/discover/DestinationDetail.tsx'),'utf8');
    const landing=fs.readFileSync(path.join(dir,'../components/discover/DiscoverLanding.tsx'),'utf8');
    assert.match(file,/getDestination\(id\)/);
    assert.match(file,/notFound\(\)/);
    assert.match(file,/generateMetadata/);
    assert.match(component,/DestinationTripForm/);
    const tripForm=fs.readFileSync(path.join(dir,'../components/discover/DestinationTripForm.tsx'),'utf8');
    assert.match(tripForm,/form action=\{startDestinationPlan\}/);
    assert.match(tripForm,/name="destinationId" value=\{destination\.id\}/);
    assert.match(component,/relatedCampgrounds|campgrounds\.map/);
    assert.match(landing,/href=\{destinationHref\(destination\.id\)\}/);
  });
}

// discover phase3
{
  const assert = dep1.default;
  const test = dep5.default;
  const fs = dep2.default;
  const path = dep3.default;
  const { fileURLToPath } = dep4;
  const {createDiscoverDaySeed, createDiscoverLogistics} = dep10;

  const dir = path.dirname(fileURLToPath(testBaseURL));
  const root = path.resolve(dir, '..');
  const file = rel => fs.readFileSync(path.join(root,rel),'utf8');
  const destination = {
    id:'garibaldi-lake',name:'Garibaldi Lake',kind:'campground',
    park:'Garibaldi Park',region:'Sea to Sky',
    sourceUrl:'https://bcparks.ca/garibaldi-park/black-tusk-garibaldi-lake-area/',
    caution:'Bookings and park access rules may change.',
  };

  test('sidebar offers date and traveller choice, day preview, and private planner handoff',()=>{
    const c=file('components/discover/DestinationTripForm.tsx');
    const d=file('components/discover/DestinationDetail.tsx');
    assert.match(c,/name="startDate"/);assert.match(c,/name="endDate"/);
    assert.match(c,/name="people"/);assert.match(c,/name="seedItinerary"/);
    assert.match(c,/name="discoverPlan" value="1"/);
    assert.match(c,/discoverTripPreview/);
    assert.match(c,/form action=\{startDestinationPlan\}/);
    assert.match(d,/<DestinationTripForm destination=\{destination\}/);
    assert.match(d,/<DiscoverLocationMap/);
    assert.doesNotMatch(d,/<iframe/);
    assert.match(d,/relatedCampgrounds|campgrounds\.map/);
  });

  test('server forwards whitelisted fields and existing build action seeds inside transaction',()=>{
    const discover=file('app/discover/actions.ts');
    const build=file('app/build/actions.ts');
    assert.match(discover,/const raw = formData.get\("destinationId"\)/);
    assert.match(discover,/for \(const key of \["startDate", "endDate", "people"\]/);
    assert.match(discover,/values.set\("discoverPlan", "1"\)/);
    assert.match(discover,/await createBuild\(values\)/);
    assert.match(build,/parseBuildDetails\(formData\)/);
    assert.match(build,/createDiscoverLogistics\(selected\)/);
    assert.match(build,/createDiscoverDaySeed\(selected, index, dates.length\)/);
    assert.match(build,/isPublic: discoverPlan \? false : newBuildPublic/);
    assert.match(build,/discoverPlan \? "\?tab=trip"/);
    assert.match(build,/await setCurrentBuild\(build.id, !ownerId\)/);
    assert.match(build,/await recordBuildRevision\(created.id, ownerId, "create"/);
  });

  test('createBuild transaction keeps ordinary builds unchanged and seeds only Discover plans', async () => {
    // Exercise the actual patched createBuild function with repository-shaped mocks,
    // not a rewritten version of the production implementation.
    const source=file('app/build/actions.ts');
    const begin=source.indexOf('export async function createBuild(formData: FormData) {');
    const end=source.indexOf('export async function addGear(',begin);
    assert.ok(begin > 0 && end > begin);
    const executable=source.slice(begin,end).replace('export async function createBuild(formData: FormData) {','async function createBuild(formData) {');
    const makeAction=new Function('services',`const {enforceRequestBudget,currentBuildUserId,prisma,parseBuildDetails,getDestination,getDateRange,createDiscoverLogistics,createDiscoverDaySeed,recordBuildRevision,setCurrentBuild,redirect}=services;\n${executable}\nreturn createBuild;`);
    const run = async (discover, seed) => {
      const writes={build:null,days:[],revisions:[],current:null,url:null};
      const services={
        currentBuildUserId: async()=> 'user-1', enforceRequestBudget:async()=>{},
        prisma:{
          userSettings:{findUnique:async()=>({defaultBuildPublic:true})},
          $transaction: async fn=>fn({
            build:{create:async ({data})=>{writes.build=data;return {id:'new-trip',startDate:data.startDate,endDate:data.endDate};}},
            tripDay:{createMany:async({data})=>{writes.days=data;}},
          }),
        },
        parseBuildDetails: form=>({
          name:String(form.get('name')), destinationId:'garibaldi-lake',
          location:null, latitude:null, longitude:null,
          people:2,conditions:null,minTemperature:null,
          dates:{startDate:new Date('2028-07-01'),endDate:new Date('2028-07-02')},
        }),
        getDestination:()=>destination,
        getDateRange:(start,end)=>[new Date(start),new Date(end)],
        createDiscoverLogistics,createDiscoverDaySeed,
        recordBuildRevision:async (...args)=>{writes.revisions.push(args);},
        setCurrentBuild:async(...args)=>{writes.current=args;},
        redirect:url=>{writes.url=url;},
      };
      const form=new FormData();form.set('name','Lake trip');
      if(discover)form.set('discoverPlan','1');
      if(seed)form.set('seedItinerary','1');
      await makeAction(services)(form);
      return writes;
    };
    const discover=await run(true,true);
    assert.equal(discover.build.isPublic,false);
    assert.equal(discover.build.location,'Garibaldi Lake, Garibaldi Park');
    assert.match(discover.build.tripLogistics.notes,/bcparks.ca/);
    assert.equal(discover.days.length,2);
    assert.match(discover.days[0].activities,/Travel to/);
    assert.match(discover.days[1].activities,/Return from/);
    assert.ok(discover.days.every(day=>!Object.hasOwn(day,'campsite') && !Object.hasOwn(day,'distanceKm')));
    assert.equal(discover.revisions.length,1);
    assert.deepEqual(discover.current,['new-trip',false]);
    assert.equal(discover.url,'/build/new-trip?tab=trip');
    const noSeed=await run(true,false);
    assert.equal(noSeed.days[0].activities,undefined);
    assert.equal(noSeed.days[0].notes,undefined);
    const regular=await run(false,true);
    assert.equal(regular.build.isPublic,true);
    assert.equal(regular.build.tripLogistics,undefined);
    assert.equal(regular.days[0].activities,undefined);
    assert.equal(regular.url,'/build/new-trip');
  });
}

// discover redesign
{
  const test = dep5.default;
  const assert = dep1.default;
  const { readFileSync } = dep2;
  
  
  

  

  const read=(rel)=>readFileSync(new URL('../'+rel,testBaseURL),'utf8');
  void (JSON.parse(read('data/destinations.json')));

  test('home offers functional search and guided finder without a second tab bar',()=>{
    const home=read('components/discover/DiscoverHome.tsx');
    const head=read('components/discover/DiscoverHeader.tsx');
    const index=read('app/discover/page.tsx');
    assert.match(home,/action="\/discover\/search"/);
    assert.match(home,/href="\/discover\/find"/);
    assert.match(home,/href="\/discover\/community"/);
    assert.match(home,/href="\/discover\/saved"/);
    assert.doesNotMatch(head,/Discover views|\?view=/);
    assert.match(index,/legacyDiscoverDestination\(await searchParams\)/);
  });

  test('finder form is refreshable, has real results and routes to Planner setup',()=>{
    const ui=read('components/discover/AdventureFinder.tsx');
    const route=read('app/discover/find/page.tsx');
    assert.match(ui,/method="get" action="\/discover\/find#matches"/);
    for(const key of ['activity','area','difficulty','scenery','priority'])assert.match(ui,new RegExp(`name="${key}"`));
    assert.match(ui,/destinationHref\(d.id\)\}#plan-trip-heading/);
    assert.match(route,/recommendDestinations\(DESTINATIONS,preferences\)/);
    assert.doesNotMatch(route,/prisma\.|openai|fetch\(/i);
  });

  test('Search lists all matches instead of double-counting featured items on page one',()=>{
    const code=read('components/discover/DiscoverResultsServer.tsx');
    assert.match(code,/const listings = matching/);
    assert.match(code,/featuredDestinations=\{\[\]\}/);
    assert.match(code,/visibleIds = listings\.slice/);
    assert.match(code,/parseDiscoverSearch\(\{\.\.\.params, view: section\}\)/);
  });

  test('Community and Saved reuse published visibility checks and account-scoped bookmarks',()=>{
    const source=read('components/discover/DiscoverResultsServer.tsx');
    assert.match(source,/isPublic: true, days: \{some: \{\}\}/);
    assert.match(source,/isPublic:true,items:\{some:\{\}\}/);
    assert.match(source,/savedDestination\.findMany\(\{where:\{userId\}/);
    assert.match(source,/savedBuild\.findMany\(\{where:\{userId\}/);
    assert.doesNotMatch(source,/reservation:true|tripLogistics:true/);
  });

  test('global navbar does not duplicate Community above Discover, old direct URL redirects',()=>{
    assert.doesNotMatch(read('components/NavbarNavigation.tsx'),/name: "Community", href: "\/community"/);
    assert.match(read('app/community/page.tsx'),/permanentRedirect\("\/discover\/community"\)/);
  });
}

// discover related
{
  const test = dep5.default;
  const assert = dep1.default;
  const fs = dep2.default;
  const path = dep3.default;
  const { fileURLToPath } = dep4;
  

  const root = path.resolve(path.dirname(fileURLToPath(testBaseURL)), '..');
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');

  test('Related DB queries require known catalog IDs, published builds and exact destination foreign identifiers', () => {
    const query=read('lib/discover-related-query.ts');
    assert.match(query,/getDestination\(destinationId\)/);
    assert.match(query,/isPublic: true/);
    assert.match(query,/destinationId: destinationId!/);
    assert.match(query,/days: \{ some: \{\} \}/);
    assert.match(query,/items: \{ some: \{\} \}/);
    assert.match(query,/id: \{ not: options\.excludeBuildId \}/);
    assert.match(query,/take: limit/);
    assert.match(query,/Math\.min\(6/);
    assert.doesNotMatch(query,/\bcontains\b|\bstartsWith\b|\bendsWith\b|\bmode:|\$queryRaw/);
  });

  test('Related query selects public titles and counts only, never private itinerary or user data', () => {
    const query=read('lib/discover-related-query.ts');
    assert.match(query,/select: \{ days: true, items: true \}/);
    assert.doesNotMatch(query,/reservation: true|notes: true|tripLogistics: true|routeWaypoints: true|locationLat: true|locationLng: true|user: \{/);
  });

  test('All three server pages enforce public visibility of their own content', () => {
    const destination=read('app/discover/destinations/[id]/page.tsx');
    const trip=read('app/discover/trips/[id]/page.tsx');
    const pack=read('app/discover/packs/[id]/page.tsx');
    assert.match(destination,/findRelatedPublicContent\(destination\.id/);
    assert.match(trip,/where:\{id,isPublic:true,days:\{some:\{\}\}\}/);
    assert.match(pack,/where:\{id,isPublic:true,items:\{some:\{\}\}\}/);
    assert.match(trip,/excludeBuildId:trip\.id/);
    assert.match(pack,/excludeBuildId:pack\.id/);
  });

  test('Trip and pack linked views require recorded gear/days, and expose destination only by catalog ID', () => {
    const tripPage=read('app/discover/trips/[id]/page.tsx');
    const packPage=read('app/discover/packs/[id]/page.tsx');
    const tripUI=read('components/discover/PublicTripDetail.tsx');
    const packUI=read('components/discover/PublicPackDetail.tsx');
    assert.match(tripPage,/gearCount=\{trip\._count\.items\}/);
    assert.match(tripUI,/gearCount>0\?<Link href=\{relatedPackHref\(id\)\}/);
    assert.match(tripUI,/destinationHref\(destination\.id\)/);
    assert.match(packPage,/hasTrip=\{pack\.days\.length>0\}/);
    assert.match(packPage,/getDestination\(pack\.destinationId\)/);
    assert.match(packUI,/hasTrip&&<Link href=\{relatedTripHref\(pack\.id\)\}/);
    assert.match(packUI,/destinationHref\(destination\.id\)/);
  });

  test('Consistent Discover navigation is available on all three details',()=>{
    const ui=read('components/discover/DiscoverSectionNav.tsx');
    assert.match(ui,/href:"\/discover\/search"/);
    assert.match(ui,/href:"\/discover\/community"/);
    assert.doesNotMatch(ui,/Discover views|Saved\"/);
    for (const [file,section] of [
      ['DestinationDetail.tsx','destinations'],['PublicTripDetail.tsx','trips'],['PublicPackDetail.tsx','packs'],
    ]) assert.match(read('components/discover/'+file),new RegExp(`<DiscoverSectionNav active="${section}"`));
  });
}

// discover saved
{
  const test = dep5.default;
  const assert = dep1.default;
  const { readFileSync } = dep2;

  test('schema uses account ownership and a uniqueness constraint',()=>{
    const schema=readFileSync(new URL('../prisma/schema.prisma',testBaseURL),'utf8');
    assert.match(schema,/model SavedDestination\s*\{/);
    assert.match(schema, /@@id\(\[userId, destinationId\]\)/);
    assert.match(schema,/user User @relation\(fields: \[userId\], references: \[id\], onDelete: Cascade\)/);
  });
  test('saving destinations uses signed-in identity and validates catalog on add',()=>{
    const actions=readFileSync(new URL('../app/discover/actions.ts',testBaseURL),'utf8');
    const handler=actions.split('export async function changeSavedDestination')[1].split('export async function copyPublicBuild')[0];
    assert.match(handler,/await currentBuildUserId\(\)/);
    assert.match(handler,/getDestination\(rawId\)/);
    assert.match(handler,/savedDestination\.upsert/);
    assert.match(handler,/savedDestination\.deleteMany/);
  });
  test('saved items are fetched by account, and private builds are sanitized',()=>{
    const source=readFileSync(new URL('../components/discover/DiscoverResultsServer.tsx',testBaseURL),'utf8');
    const handler=source.split('if (filters.view === "saved")')[1].split('if (filters.view === "destinations")')[0];
    assert.match(handler,/savedDestination\.findMany\(\{where:\{userId\}/);
    assert.match(handler,/savedBuild\.findMany\(\{where:\{userId\}/);
    assert.match(handler,/const available = row\.build\.isPublic/);
    assert.match(handler,/name:available\?row\.build\.name:"Unavailable public plan"/);
  });
}

// discover search map
{
  const test = dep5.default;
  const assert = dep1.default;
  const { readFileSync } = dep2;
  
  

  const read = path => readFileSync(new URL("../" + path, testBaseURL), "utf8");

  

  // The exact count is intentional: don't silently infer coordinates for missing rows.

  test("map view uses safe client-only Leaflet and shows unmapped results", () => {
    const page = read("components/discover/DiscoverLanding.tsx");
    const server = read("components/discover/DiscoverResultsServer.tsx");
    const view = read("components/discover/DiscoverDestinationMapView.tsx");
    const map = read("components/discover/DiscoverSearchMapInner.tsx");
    const wrapper = read("components/discover/DiscoverSearchMap.tsx");
    const routes = read("lib/discover.ts");
    assert.match(page,/href=\{discoverUrl\(filters, \{display: "map", page: 1\}\)\}/);
    assert.match(page,/name="display" value="map"/);
    assert.match(page,/!isMapView && totalPages > 1/);
    assert.match(server,/splitMappedDestinations\(matching\)/);
    assert.match(view,/unmapped\.map/);
    assert.match(view,/onSelect=\{setSelectedId\}/);
    assert.match(map,/tile.openstreetmap.org/);
    assert.match(map,/referrerPolicy="origin"/);
    assert.match(map,/CtrlWheelZoom/);
    assert.match(map,/tileerror/);
    assert.match(wrapper,/ssr: false/);
    assert.doesNotMatch(routes,/\/discover\?view=destinations/);
  });
}

// discover trips
{
  const test = dep5.default;
  const assert = dep1.default;
  const fs = dep2.default;

  const root=new URL('../',testBaseURL);
  const file=rel=>fs.readFileSync(new URL(rel,root),'utf8');

  test('Trip discovery is public-only and indexed by real stored itinerary data',()=>{
    const landing=file('components/discover/DiscoverResultsServer.tsx');
    assert.match(landing,/if \(filters\.view === "trips"\)/);
    assert.match(landing,/isPublic: true, days: \{some: \{\}\}/);
    assert.match(landing,/feature === "campsite"/);
    assert.match(landing,/feature === "route"/);
    assert.match(landing,/feature === "gear"/);
    assert.match(landing,/const count = await prisma\.build\.count/);
    assert.match(landing,/return <TripExplore/);
    const page=file('app/discover/trips/[id]/page.tsx');
    assert.match(page,/where:\{id,isPublic:true,days:\{some:\{\}\}\}/);
    assert.match(page,/routeWaypoints:true/);
    assert.match(page,/id:true,date:true/);
    assert.doesNotMatch(page,/tripLogistics:true|reservation:true|notes:true/);
    assert.doesNotMatch(page,/locationLat:true|locationLng:true/);
    const detail=file('components/discover/PublicTripDetail.tsx');
    assert.match(detail,/const coords=destination\?validCoordinates\(destination\):null/);
    assert.match(detail,/TripActions/);
    const actions=file('app/discover/actions.ts');
    assert.match(actions,/source\.days\.length \? "\?tab=trip" : ""/);
  });
}
