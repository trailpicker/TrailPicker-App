// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "node:fs";
import * as dep4 from "node:path";
import * as dep5 from "node:url";
import * as dep6 from "../../lib/discover-packs.ts";
import * as dep7 from "../../lib/discover-finder.ts";

import * as dep9 from "../../lib/destination-detail.ts";
import * as dep10 from "../../lib/discover.ts";
import * as dep11 from "../../lib/discover-photos.ts";
import * as dep12 from "../../lib/discover-trip.ts";
import * as dep14 from "../../lib/discover-navigation.ts";
import * as dep15 from "../../lib/discover-trips.ts";

import * as dep17 from "../../lib/discover-related.ts";
import * as dep18 from "../../lib/discover-search-map.ts";
const testBaseURL = new URL('../suite.mjs', import.meta.url).href;

// bc destination data integrity
{
  const test = dep1.default;
  const assert = dep2.default;
  const fs = dep3.default;
  const path = dep4.default;
  const { fileURLToPath } = dep5;
  const root = path.resolve(path.dirname(fileURLToPath(testBaseURL)), '..');
  const read = file => JSON.parse(fs.readFileSync(path.join(root, 'data', file), 'utf8'));
  const catalog = read('destinations.json');
  const metrics = read('destination-verified-metrics.json');
  const coordinates = read('destination-coordinate-sources.json');
  const byId = new Map(catalog.map(d => [d.id, d]));
  const count = k => catalog.filter(d => d[k] !== null).length;

  test('BC catalog retains unique IDs, safe types and supported schema', () => {
    assert.equal(catalog.length, 184);
    assert.equal(byId.size, catalog.length);
    const allowedDistanceType = new Set(['one-way', 'round-trip', 'loop']);
    for (const d of catalog) {
      assert.ok(typeof d.id === 'string' && d.id.length, 'missing id');
      for (const field of ['name', 'park', 'region', 'summary', 'kind', 'sourceUrl']) {
        assert.ok(typeof d[field] === 'string' && d[field].length, `${d.id}.${field}`);
      }
      assert.match(d.sourceUrl, /^https:\/\//, `${d.id}: sourceUrl`);
      assert.equal(d.latitude === null, d.longitude === null, `${d.id}: coordinate pair`);
      if (d.distanceKm !== null) {
        assert.ok(Number.isFinite(d.distanceKm) && d.distanceKm > 0 && d.distanceKm <= 250, `${d.id}: distance`);
        assert.ok(allowedDistanceType.has(d.distanceType), `${d.id}: distanceType`);
      } else {
        assert.equal(d.distanceType, null, `${d.id}: unsupported distanceType without distance`);
      }
      if (d.elevationGainM !== null)
        assert.ok(Number.isFinite(d.elevationGainM) && d.elevationGainM >= 0 && d.elevationGainM <= 6000, `${d.id}: elevation`);
      if (d.tentSites !== null)
        assert.ok(Number.isInteger(d.tentSites) && d.tentSites > 0, `${d.id}: tentSites`);
      assert.ok(Array.isArray(d.activities), `${d.id}: activities`);
    }
  });

  test('base geolocations and coordinate sources remain consistent', () => {
    assert.equal(count('latitude'), 125);
    assert.equal(count('longitude'), coordinates.totalCount);
    assert.equal(Object.keys(coordinates.sources).length, coordinates.addedCount);
    for (const [id, meta] of Object.entries(coordinates.sources)) {
      assert.ok(byId.has(id));
      assert.equal(byId.get(id).latitude, meta.latitude);
      assert.equal(byId.get(id).longitude, meta.longitude);
    }
  });

  test('metric coverage and signed off evidence are consistent', () => {
    assert.equal(count('distanceKm'), 146);
    assert.equal(count('distanceType'), 146);
    assert.equal(count('elevationGainM'), 53);
    assert.equal(Object.keys(metrics.sources).length, 116);
    for (const [id, source] of Object.entries(metrics.sources)) {
      const d = byId.get(id);
      assert.ok(d, `${id}: missing destination`);
      assert.match(source.source, /^https:\/\//, `${id}: provenance URL`);
      for (const [field, diff] of Object.entries(source.changes ?? {})) {
        assert.ok(Array.isArray(diff) && diff.length === 2, `${id}.${field}: diff`);
        assert.deepEqual(d[field], diff[1], `${id}.${field}: current value must match audit`);
      }
    }
  });

  test('one-way route bases and closures are not conflated', () => {
    for (const [id, km, type] of [
      ['howe-sound-crest-trail', 29, 'one-way'],
      ['dog-mountain-seymour', 3, 'one-way'],
      ['marble-canyon-kootenay', 0.9, 'one-way'],
      ['lands lide-lake'.replace(' ', ''), 11, 'one-way'],
      ['iceline-trail-yoho', 20.3, 'loop'],
      ['lake-ohara-destination', 11, 'one-way'],
      ['berg-lake-trail', 21.5, 'one-way'],
      ['chin-beach-jdf', 8, 'one-way'],
    ]) {
      const d = byId.get(id);
      assert.equal(d?.distanceKm, km, id);
      assert.equal(d?.distanceType, type, id);
      assert.ok(metrics.sources[id]?.trailhead, `${id}: origin not documented`);
    }
    assert.match(byId.get('rampart-ponds').caution, /closed until further notice/i);
    assert.match(byId.get('chin-beach-jdf').caution, /closed/i);
    assert.match(byId.get('juan-de-fuca-marine-trail').caution, /closed/i);
    assert.match(byId.get('lake-ohara-destination').caution, /access road/i);
    assert.equal(byId.get('hikers-beach').toilet, null);
  });

  test('do not mix historical and rebuilt Berg Lake Trail route data', () => {
    const ids = ['kinney-lake-robson','whitehorn-robson','emperor-falls-robson','marmot-robson','berg-lake-robson','rearguard-robson','robson-pass-robson'];
    for (const id of ids) {
      const record = metrics.sources[id];
      assert.match(record.source, /offtracktravel\.ca/, id);
      assert.match(record.legacySource, /\.pdf$/, id);
      assert.match(record.metricQuality, /estimate/i, id);
      assert.equal(byId.get(id).distanceType, 'one-way', id);
    }
  });
}

// discover catalog expansion
{
  const test = dep1.default;
  const assert = dep2.default;
  const fs = dep3.default;
  const path = dep4.default;
  const { fileURLToPath } = dep5;

  const root = path.resolve(path.dirname(fileURLToPath(testBaseURL)), "..");
  const read = file => JSON.parse(fs.readFileSync(path.join(root,"data",file), "utf8"));
  const places = read("destinations.json");
  const origins = read("destination-coordinate-sources.json");
  const facts = read("destination-verified-metrics.json");
  const byId = new Map(places.map(x => [x.id,x]));
  const populated = field => places.filter(x => x[field] !== null && x[field] !== undefined).length;

  test("catalog retains 184 unique destination IDs", () => {
    assert.equal(places.length,184);
    assert.equal(byId.size,184);
  });
  test("mapped destinations have complete, distinct coordinates", () => {
    assert.equal(populated("latitude"),origins.totalCount);
    assert.equal(populated("longitude"),origins.totalCount);
    assert.equal(new Set(places.filter(x=>x.latitude!==null).map(x=>`${x.latitude.toFixed(6)}:${x.longitude.toFixed(6)}`)).size,origins.totalCount);
    for (const d of places) {
      assert.equal(d.latitude===null,d.longitude===null,d.id);
      if(d.latitude!==null) {
        assert.ok(d.latitude>=48 && d.latitude<=60,d.id);
        assert.ok(d.longitude>=-139 && d.longitude<=-114,d.id);
      }
    }
  });
  test("each new coordinate is sourced and mapped to the intended destination", () => {
    assert.equal(origins.originalCount,14);
    assert.equal(origins.addedCount,111);
    assert.equal(origins.totalCount,125);
    assert.equal(Object.keys(origins.sources).length,origins.addedCount);
    for(const [id,source] of Object.entries(origins.sources)) {
      const place = byId.get(id);
      assert.ok(place, id);
      assert.equal(source.latitude,place.latitude,id);
      assert.equal(source.longitude,place.longitude,id);
      assert.ok(source.referenceUrl || source.coordinateSource,id);
      assert.ok(source.coordinateType,id);
      assert.ok(["campground","feature-centre"].includes(source.coordinateType),id);
      if (source.coordinateType === "campground") assert.equal(place.kind,"campground",id);
    }
  });
  test("lakes and their campgrounds have distinct mapped locations", () => {
    for (const [feature,site] of [["greendrop-lake-destination","greendrop-lake-chilliwack"],["bedwell-lake-destination","bedwell-lake-strathcona"],["quiniscoe-lake-destination","quiniscoe-lake"]]) {
      const x=byId.get(feature),y=byId.get(site);
      assert.ok(x?.latitude!==null && y?.latitude!==null);
      assert.notDeepEqual([x.latitude,x.longitude],[y.latitude,y.longitude]);
    }
  });
  test("campground feature locations require no safety or trust warning", () => {
    assert.ok(!places.some(x=>"unsafe" in x || "unverified" in x || "warningBadge" in x));
  });
  test("route and campsite facts have provenance", () => {
    assert.ok(populated("distanceKm")>=103);
    assert.ok(populated("elevationGainM")>=33);
    assert.ok(populated("tentSites")>=50);
    assert.ok(Object.keys(facts.sources).length>=10);
    for(const [id,details] of Object.entries(facts.sources)) {
      assert.ok(byId.has(id),id);
      assert.ok(details.source,id);
    }
  });

  test("new Rockwall and Robson campsite points are distinct and source-backed", () => {
    const ids = ["emperor-falls-robson","marmot-robson","floe-lake-rockwall","numa-creek-rockwall","tumbling-creek-rockwall","helmet-falls-rockwall","helmet-ochre-junction-rockwall"];
    for (const id of ids) {
      assert.equal(byId.get(id)?.kind, "campground", id);
      assert.ok(Number.isFinite(byId.get(id)?.latitude), id);
      assert.equal(origins.sources[id]?.coordinateType, "campground", id);
      assert.match(origins.sources[id]?.referenceUrl || "", /^https:\/\/mapcarta\.com\//, id);
    }
    assert.equal(new Set(ids.map(id => `${byId.get(id).latitude},${byId.get(id).longitude}`)).size, ids.length);
  });
}

// discover fixes
{
  const assert = dep2.default;
  const { readFileSync } = dep3;
  const path = dep4.default;
  const { fileURLToPath } = dep5;
  const test = dep1.default;

  const root=path.resolve(path.dirname(fileURLToPath(testBaseURL)),'..');
  const read=rel=>readFileSync(path.join(root,rel),'utf8');

  test('facility audit updates do not convert unverified storage into confident NO',()=>{
    const data=JSON.parse(read('data/destinations.json'));
    const byId=Object.fromEntries(data.map(d=>[d.id,d]));
    assert.equal(byId['alder-flats'].foodStorage,'unknown');
    assert.equal(byId['magnesia-meadows-cypress'].foodStorage,'unknown');
    assert.equal(byId['circlet-lake-strathcona'].foodStorage,'yes');
    assert.equal(byId['kwai-lake-strathcona'].foodStorage,'unknown');
    assert.equal(byId['dark-creek-campground-pinecone-burke']?.foodStorage ?? 'not found','no');
    assert.match(byId['alder-flats'].caution,/verify current food-storage/);
  });
}

// discover packs
{
  const test = dep1.default;
  const assert = dep2.default;

  

  const { parsePackFilters, packBrowseHref, packHref, summarizePack, formattedKg, formattedCad } = dep6;

  
  function gear(weight, price, category='Packs') {return {weight_g:weight,price_cad:price,category:{name:category}};}
  function item(extra={}) {return {quantity:1,isWorn:false,isConsumable:false,weightSnapshot:null,priceSnapshot:null,customCategory:null,gear:gear(1000,100),...extra};}

  test('Pack filters reject unsupported, harmful and unbounded input',()=>{
   const value=parsePackFilters({view:'packs',q:[' full ', 'discarded'],packCategory:'Not A Category',packPeople:'9999',minBaseKg:'-1',maxBaseKg:'Infinity',maxCostCad:'NaN',sort:'inject SQL;',page:'-20'});
   assert.equal(value.q,'full');assert.equal(value.category,'');assert.equal(value.people,null);
   assert.equal(value.minBaseKg,null);assert.equal(value.maxBaseKg,null);assert.equal(value.maxCostCad,null);
   assert.equal(value.sort,'recent');assert.equal(value.page,1);
  });
  test('Valid pack filter URLs survive refresh and preserve zero-cost limit',()=>{
   const filters=parsePackFilters({view:'packs',q:'tent',packCategory:'Shelter',packPeople:'2',minBaseKg:'1.5',maxBaseKg:'5',maxCostCad:'0',sort:'lightest',page:'3'});
   assert.equal(filters.minBaseKg,1.5);assert.equal(filters.maxCostCad,0);
   const link=packBrowseHref(filters,{page:2});
   const decoded=parsePackFilters(Object.fromEntries(new URL('https://x.test'+link).searchParams));
   assert.deepEqual(decoded,{...filters,page:2});
   assert.equal(packHref('odd /id'),'/discover/packs/odd%20%2Fid');
  });
  test('Summary separates base/worn/consumable weights and quantities',()=>{
   const data=summarizePack([
    item({quantity:2}),item({quantity:1,isWorn:true,gear:gear(250,20,'Clothing')}),
    item({quantity:3,isConsumable:true,gear:gear(100,5,'Cooking')})
   ]);
   assert.equal(data.itemCount,6);assert.equal(data.baseWeightG,2000);assert.equal(data.wornWeightG,250);
   assert.equal(data.consumableWeightG,300);assert.equal(data.totalWeightG,2550);assert.equal(data.costCad,235);
   assert.equal(data.categoryCount,3);
   assert.equal(formattedKg(2500),'2.50 kg');assert.match(formattedCad(25),/25/);
  });
  test('Unknown weights and costs stay unknown even with known partial totals',()=>{
   const data=summarizePack([item(),item({quantity:2,gear:gear(null,null),weightSnapshot:null,priceSnapshot:null})]);
   assert.equal(data.baseWeightG,null);assert.equal(data.knownBaseG,1000);assert.equal(data.unknownBaseCount,2);
   assert.equal(data.costCad,null);assert.equal(data.knownCostCad,100);assert.equal(data.unknownCostCount,2);
  });
  test('Snapshotted custom items and gear-category selection remain usable',()=>{
   const custom=summarizePack([item({gear:null,weightSnapshot:340,priceSnapshot:19,customCategory:'Shelter',quantity:2})]);
   assert.equal(custom.baseWeightG,680);assert.equal(custom.costCad,38);
   assert.deepEqual(custom.categories,[['Shelter',2]]);
  });
}

// discover part1
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep3;
  const { parseFinderPreferences, finderEligible, recommendDestinations, DEFAULT_PREFERENCES } = dep7;

  
  const read=rel=>readFileSync(new URL('../'+rel,testBaseURL),'utf8');
  const destinations=JSON.parse(read('data/destinations.json'));

  test('finder parses extras and keeps legacy links working',()=>{
   assert.deepEqual(parseFinderPreferences({}),DEFAULT_PREFERENCES);
   const p=parseFinderPreferences({activity:'hiking',distance:'10',gain:'600',dogs:'yes',toilets:'yes',storage:'yes'});
   assert.equal(p.activity,'hiking');assert.equal(p.distance,'10');assert.equal(p.gain,'600');
   assert.equal(p.dogs,'yes');assert.equal(p.toilets,'yes');assert.equal(p.storage,'yes');
   assert.equal(parseFinderPreferences({activity:'hacked',distance:'800',dogs:'invalid'}).activity,'any');
  });
  test('confirmed access, facilities and activity are actually enforced',()=>{
   const prefs={...DEFAULT_PREFERENCES,dogs:'yes',toilets:'yes',activity:'hiking'};
   for(const d of destinations.filter(x=>finderEligible(x,prefs))){
    assert.ok(['leashed','under-control'].includes(d.dogs));assert.equal(d.toilet,'yes');assert.ok(d.activities.includes('hiking'));
   }
   assert.ok(recommendDestinations(destinations,prefs).every(x=>finderEligible(x.destination,prefs)));
  });
  test('recorded distances/gains outside preferences are excluded, missing stays unknown',()=>{
   const known=destinations.find(x=>x.distanceKm!==null&&x.distanceKm>10);
   const missing=destinations.find(x=>x.distanceKm===null);
   assert.equal(finderEligible(known,{...DEFAULT_PREFERENCES,distance:'10'}),false);
   assert.equal(finderEligible(missing,{...DEFAULT_PREFERENCES,distance:'10'}),true);
   const result=recommendDestinations([missing],{...DEFAULT_PREFERENCES,distance:'10'})[0];
   assert.ok(result.cautions.some(x=>x.includes('unverified')));
   const steep=destinations.find(x=>x.elevationGainM!==null&&x.elevationGainM>300);
   assert.equal(finderEligible(steep,{...DEFAULT_PREFERENCES,gain:'300'}),false);
  });
}

// discover phase1
{
  const assert = dep2.default;
  const test = dep1.default;
  const { parseDiscoverSearch, discoverUrl, filterDiscoverDestinations, isUnfilteredDestinationSearch, SPOTLIGHT_IDS, summarizePublicBuild } = dep10;
  const { getDiscoverPhoto, discoverPhotoUrl, discoverPhotoSource } = dep11;

  const rows = [
    {id:'lake',name:'Alpine Lake',kind:'lake',park:'Park 1',region:'Sea to Sky',difficulty:'moderate',distanceKm:8,elevationGainM:400,featured:true,summary:'Alpine lake',activities:['hiking','backpacking']},
    {id:'camp',name:'Backcountry Camp',kind:'campground',park:'Park 1',region:'Sea to Sky',difficulty:'hard',distanceKm:6,elevationGainM:null,featured:true,summary:'Camping site',activities:['backpacking','camping']},
    {id:'falls',name:'Waterfall',kind:'waterfall',park:'Park 2',region:'Lower Mainland',difficulty:'easy',distanceKm:2,elevationGainM:50,featured:false,summary:'Forest waterfall',activities:['hiking']},
    {id:'old',name:'Old Camp',park:'Park 2',region:'Lower Mainland',difficulty:'easy',distanceKm:null,elevationGainM:null,featured:false,summary:'Older entry'},
  ];
  const defaults = {q:'',region:'',difficulty:'all',activity:'all',category:'all',sort:'popular'};
  test('the new URL params are sanitized and remain sharable',()=>{
    const parsed = parseDiscoverSearch({view:'destinations',category:'lake',activity:'hiking',region:'Sea to Sky',page:'3'});
    assert.equal(parsed.category,'lake');assert.equal(parsed.activity,'hiking');assert.equal(parsed.page,3);
    assert.equal(parseDiscoverSearch({category:'sneaky',activity:'bogus'}).category,'all');
    assert.equal(parseDiscoverSearch({activity:'paddling'}).activity,'paddling');
    const url = discoverUrl(parsed,{q:'Garibaldi Lake',page:2});
    const params = new URL(url,'https://trailpicker.app').searchParams;
    assert.equal(params.get('q'),'Garibaldi Lake');assert.equal(params.get('activity'),'hiking');
    assert.equal(params.get('category'),'lake');assert.equal(params.get('page'),'2');
  });
  test('filter by activity and place type without guessing for old rows',()=>{
    assert.deepEqual(filterDiscoverDestinations(rows,{...defaults,activity:'camping'}).map(x=>x.id),['camp','old']);
    assert.deepEqual(filterDiscoverDestinations(rows,{...defaults,activity:'hiking',category:'lake'}).map(x=>x.id),['lake']);
    assert.deepEqual(filterDiscoverDestinations(rows,{...defaults,activity:'hiking',category:'waterfall'}).map(x=>x.id),['falls']);
    assert.deepEqual(filterDiscoverDestinations(rows,{...defaults,category:'campground'}).map(x=>x.id),['camp','old']);
    assert.deepEqual(filterDiscoverDestinations(rows,{...defaults,region:'Lower Mainland',difficulty:'easy'}).map(x=>x.id),['old','falls']);
  });
  test('spotlight eligibility is limited to default view, and ids do not repeat',()=>{
    assert.equal(isUnfilteredDestinationSearch(defaults),true);
    assert.equal(isUnfilteredDestinationSearch({...defaults,category:'lake'}),false);
    assert.equal(new Set(SPOTLIGHT_IDS).size,SPOTLIGHT_IDS.length);
  });
  test('photo metadata cites the actual file and uses park-level label where needed',()=>{
    const photo = getDiscoverPhoto({id:'garibaldi-lake-destination',kind:'lake',park:'Garibaldi Park'});
    assert.ok(photo);assert.equal(photo.representative,undefined);
    assert.ok(discoverPhotoUrl(photo).startsWith('https://commons.wikimedia.org/wiki/Special:FilePath/'));
    assert.ok(discoverPhotoSource(photo).includes('Garibaldi'));
    assert.ok(getDiscoverPhoto({id:'random',kind:'campground',park:'Mount Robson Park'})?.representative);
    assert.equal(getDiscoverPhoto({id:'munro-lake-pinecone-burke',kind:'lake',park:'Pinecone Burke Park'}),null);
  });
  test('community pack calculations still exclude worn and consumable',()=>{
   const total=summarizePublicBuild([{quantity:2,isWorn:false,isConsumable:false,weightSnapshot:250,gear:null},{quantity:1,isWorn:true,isConsumable:false,weightSnapshot:200,gear:null}],[]);
   assert.equal(total.baseWeightG,500);assert.equal(total.itemCount,3);
  });
}

// discover phase2
{
  const assert = dep2.default;
  const test = dep1.default;

  

  const { destinationHref, validCoordinates, straightLineKm, parkKey, relatedCampgrounds, relatedPlaces, officialUrl, openStreetMapEmbedUrl, openStreetMapLink, openStreetMapSearch, dogsLabel, facilityLabel, permitLabel, distanceLabel } = dep9;

  const make = (id, name, park, kind, latitude=null, longitude=null, extra={}) => ({
    id, name, park, region:'Sea to Sky', kind, latitude, longitude,
    difficulty:'moderate',distanceKm:null,elevationGainM:null,featured:false,
    summary:'Sample record', toilet:null,foodStorage:null, dogs:'check-current-rules',
    reservations:'check-current-rules',tentSites:null,sourceUrl:'https://bcparks.ca/',bookingUrl:null,
    ...extra,
  });
  const target = make('lake', 'Sample lake', 'Garibaldi Provincial Park', 'lake', null, null);
  const sameCamp = make('camp','Camp', 'Garibaldi Park', 'campground', 49.94,-123.04);
  const sameOther = make('other', 'Different view','Garibaldi Provincial Park','viewpoint');
  const elsewhere = make('else','Faraway camp','Manning Park','campground',49.2,-120.8);
  const unsafe = make('fake','No coordinates','Other Park','campground',0,0);

  test('detail paths preserve identifier and do not interpolate unsafe HTML', () => {
    assert.equal(destinationHref('garibaldi-lake'), '/discover/destinations/garibaldi-lake');
    assert.equal(destinationHref('name with slash/a'), '/discover/destinations/name%20with%20slash%2Fa');
  });
  test('only valid explicit lat/lon can power a pin', () => {
    assert.equal(validCoordinates(target), null);
    assert.equal(validCoordinates({latitude:null,longitude:-123}), null);
    assert.equal(validCoordinates({latitude:91,longitude:-123}), null);
    assert.equal(validCoordinates({latitude:49,longitude:Infinity}), null);
    assert.deepEqual(validCoordinates({latitude:49.94,longitude:-123.04}),{latitude:49.94,longitude:-123.04});
  });
  test('map links use proper OSM embed and search rather than fabricated coordinates',()=>{
    const coords=validCoordinates(sameCamp);
    const embed=new URL(openStreetMapEmbedUrl(coords));
    assert.equal(embed.hostname,'www.openstreetmap.org');
    assert.equal(embed.pathname,'/export/embed.html');
    assert.equal(embed.searchParams.get('marker'),'49.94,-123.04');
    assert.equal(embed.searchParams.get('layer'),'mapnik');
    assert.equal(embed.searchParams.get('bbox').split(',').length,4);
    assert.ok(openStreetMapLink(coords).includes('mlat=49.94'));
    const lookup=new URL(openStreetMapSearch(target));
    assert.equal(lookup.pathname,'/search');
    assert.match(lookup.searchParams.get('query'),/Garibaldi Provincial Park/);
  });
  test('related campgrounds respect park aliases and skip unsupported distances',()=>{
    assert.equal(parkKey('Mount Robson Provincial Park'),parkKey('Mount Robson Park'));
    const items=relatedCampgrounds(target,[target,sameCamp,sameOther,elsewhere,unsafe]);
    assert.deepEqual(items.map(x=>x.destination.id),['camp']);
    assert.equal(items[0].straightLineKm,null);
    assert.equal(items[0].relation,'same-park');
    assert.deepEqual(relatedPlaces(target,[target,sameCamp,sameOther,elsewhere]).map(x=>x.id),['other']);
  });
  test('distance only calculated between two stored coordinates and is straight-line',()=>{
    const p1={latitude:49.94,longitude:-123.04};
    assert.equal(straightLineKm(p1,p1),0);
    assert.ok(straightLineKm(p1,{latitude:49.95,longitude:-123.04}) > 1);
    const a=make('a','A','First Park','lake',49.94,-123.04);
    const b=make('b','B','Other Park','campground',49.95,-123.04);
    const linked=relatedCampgrounds(a,[a,b]);
    assert.equal(linked.length,1);
    assert.equal(linked[0].relation,'nearby-coordinate');
    assert.ok(linked[0].straightLineKm > 1);
  });
  test('facility, permit and trip distance labels never infer missing details',()=>{
    assert.equal(facilityLabel('unknown'),'Not confirmed');
    assert.equal(facilityLabel(null),'Not listed');
    assert.equal(facilityLabel('seasonal'),'Seasonal');
    assert.equal(dogsLabel('check-current-rules'),'Check current rules');
    assert.equal(permitLabel('required'),'Reservation required');
    assert.equal(distanceLabel(null),'Not provided');
    assert.equal(distanceLabel(9,null),'9 km listed');
    assert.equal(distanceLabel(9,'round-trip'),'9 km round trip');
  });
  test('only valid HTTP(S) official URLs are displayed',()=>{
    assert.equal(officialUrl('javascript:alert(1)'),null);
    assert.equal(officialUrl('//website'),null);
    assert.equal(officialUrl('not a url'),null);
    assert.equal(officialUrl('https://bcparks.ca/golden-ears-park/'),'https://bcparks.ca/golden-ears-park/');
  });
}

// discover phase3
{
  const assert = dep2.default;
  const test = dep1.default;

  

  const { tripDateError, discoverTripPreview, starterDayActivity, createDiscoverDaySeed, createDiscoverLogistics } = dep12;

  

  const destination = {
    id:'garibaldi-lake',name:'Garibaldi Lake',kind:'campground',
    park:'Garibaldi Park',region:'Sea to Sky',
    sourceUrl:'https://bcparks.ca/garibaldi-park/black-tusk-garibaldi-lake-area/',
    caution:'Bookings and park access rules may change.',
  };

  test('date inputs are optional as a pair and reject malformed, backwards, and >366-day ranges',()=>{
    assert.equal(tripDateError('',''),null);
    assert.match(tripDateError('2027-05-01',''),/both/);
    assert.match(tripDateError('','2027-05-01'),/both/);
    assert.match(tripDateError('2027-02-30','2027-03-02'),/valid/);
    assert.match(tripDateError('2027-03-02','2027-03-01'),/before/);
    assert.equal(tripDateError('2028-02-28','2028-03-01'),null);
    assert.equal(tripDateError('2027-01-01','2028-01-01'),null); // 366 inclusive days
    assert.match(tripDateError('2027-01-01','2028-01-02'),/366/);
  });

  test('preview handles single day, multi-day, leap day and displays bounded date list',()=>{
    let result=discoverTripPreview('Garibaldi Lake','2028-02-29','2028-02-29');
    assert.equal(result.count,1);assert.equal(result.days[0].date,'2028-02-29');
    assert.match(result.days[0].activities,/Explore Garibaldi Lake/);
    result=discoverTripPreview('Garibaldi Lake','2028-02-28','2028-03-02');
    assert.equal(result.count,4);assert.deepEqual(result.days.map(day=>day.day),[1,2,4]);
    assert.deepEqual(result.days.map(day=>day.date),['2028-02-28','2028-02-29','2028-03-02']);
    assert.match(result.days.at(-1).activities,/Return/);
    assert.equal(discoverTripPreview('Garibaldi Lake','','').count,0);
  });

  test('seeded days are high-level editable activities without fake route or campsite data',()=>{
    const first=createDiscoverDaySeed(destination,0,3);
    const middle=createDiscoverDaySeed(destination,1,3);
    const last=createDiscoverDaySeed(destination,2,3);
    assert.match(first.activities,/Travel/);assert.match(first.notes,/not.*verified|No route/i);
    assert.match(middle.activities,/choose and verify/);assert.equal(middle.notes,undefined);
    assert.match(last.activities,/Return/);
    for (const day of [first,middle,last]) {
      for (const key of ['distanceKm','campsite','startLocation','endLocation','durationMinutes','waterSource']) {
        assert.equal(Object.hasOwn(day,key),false,`${key} must not be fabricated`);
      }
    }
    assert.match(starterDayActivity('Lake',0,1),/Explore Lake/);
  });

  test('Trip Logistics includes official source, caution and placeholders, never reservations as booked',()=>{
    const result=createDiscoverLogistics(destination);
    assert.match(result.notes,/bcparks.ca/);
    assert.match(result.notes,/Bookings and park access rules may change/);
    assert.match(result.notes,/no.*verified|does not provide a verified/i);
    assert.match(result.reservations,/No booking/);
    assert.equal(result.emergencyContact,'');
    assert.equal(result.transportation,'');
    assert.ok(result.notes.length < 5000);
    assert.equal(createDiscoverLogistics({...destination,kind:'lake'}).reservations,'');
    assert.doesNotMatch(createDiscoverLogistics({...destination,sourceUrl:'javascript:alert(1)'}).notes,/javascript:/);
  });
}

// discover redesign
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep3;
  const { parseFinderPreferences, recommendDestinations, finderEligible, sceneryMatches, DEFAULT_PREFERENCES } = dep7;
  const { legacyDiscoverDestination } = dep14;

  

  

  const read=(rel)=>readFileSync(new URL('../'+rel,testBaseURL),'utf8');
  const DESTINATIONS=JSON.parse(read('data/destinations.json'));

  test('finder safely normalizes unsupported URL preferences and array inputs',()=>{
    assert.deepEqual(parseFinderPreferences({}),DEFAULT_PREFERENCES);
    assert.deepEqual(parseFinderPreferences({style:'overnight',area:'sea-to-sky',difficulty:['hard','easy'],scenery:'lakes',priority:'facilities'}),
      {style:'overnight',area:'sea-to-sky',difficulty:'hard',scenery:'lakes',priority:'facilities'});
    assert.deepEqual(parseFinderPreferences({style:'inject',area:'not-a-region',difficulty:'impossible',scenery:'unknown',priority:'random'}),DEFAULT_PREFERENCES);
  });

  test('overnight suggestions require both camping and backpacking on an explicit campground',()=>{
    const prefs={...DEFAULT_PREFERENCES,style:'overnight'};
    for(const row of DESTINATIONS.filter(d=>finderEligible(d,prefs))) {
      assert.equal(row.kind,'campground');assert.ok(row.activities.includes('camping'));assert.ok(row.activities.includes('backpacking'));
    }
    const results=recommendDestinations(DESTINATIONS,prefs);
    assert.ok(results.length>=1);
    for(const result of results) assert.equal(result.destination.kind,'campground');
    assert.equal(finderEligible(DESTINATIONS.find(d=>d.id==='garibaldi-lake-destination'),prefs),false);
  });

  test('day-hike suggestions exclude campgrounds with no listed hiking activity',()=>{
    const prefs={...DEFAULT_PREFERENCES,style:'day'};
    assert.ok(recommendDestinations(DESTINATIONS,prefs).every(x=>x.destination.activities.includes('hiking')));
  });

  test('region and difficulty are enforced, never softened to create recommendations',()=>{
    const prefs={...DEFAULT_PREFERENCES,area:'island',difficulty:'hard'};
    assert.ok(recommendDestinations(DESTINATIONS,prefs).every(x=>x.destination.region==='Vancouver Island'&&x.destination.difficulty==='hard'));
    const rows=DESTINATIONS.filter(d=>d.region==='Haida Gwaii');
    assert.deepEqual(recommendDestinations(rows,{...DEFAULT_PREFERENCES,area:'sea-to-sky'}),[]);
  });

  test('scenery preference is supported by catalog text, not guessed from region',()=>{
    for(const scenery of ['lakes','summits','forest','coast','meadows']) {
      const prefs={...DEFAULT_PREFERENCES,scenery};
      for(const entry of recommendDestinations(DESTINATIONS,prefs)) {
        assert.equal(entry.sceneryMatch,true);assert.ok(sceneryMatches(entry.destination,scenery));
        assert.ok(entry.reasons.some(reason=>reason.includes('catalog description')));
      }
    }
    assert.deepEqual(recommendDestinations(DESTINATIONS.filter(d=>d.kind==='summit'),{...DEFAULT_PREFERENCES,scenery:'coast'}).filter(x=>!sceneryMatches(x.destination,'coast')),[]);
  });

  test('recommendations are deterministic, capped and diverse by park where possible',()=>{
    const prefs={...DEFAULT_PREFERENCES,area:'sea-to-sky',scenery:'lakes'};
    const actual=recommendDestinations(DESTINATIONS,prefs);
    assert.ok(actual.length>0&&actual.length<=4);
    assert.deepEqual(actual.map(m=>m.destination.id),recommendDestinations([...DESTINATIONS].reverse(),prefs).map(m=>m.destination.id));
    assert.equal(new Set(actual.map(m=>m.destination.id)).size,actual.length);
    const one=recommendDestinations(DESTINATIONS,prefs,1);assert.equal(one.length,1);
    const empty=recommendDestinations([],prefs);assert.deepEqual(empty,[]);
  });

  test('finder reasons and cautions never misreport missing data as zero',()=>{
    const d=DESTINATIONS.find(x=>x.distanceKm===null&&x.elevationGainM===null);
    assert.ok(d);
    const result=recommendDestinations([d],DEFAULT_PREFERENCES)[0];
    assert.ok(result.cautions.some(t=>t.includes('distance missing')));
    assert.ok(result.cautions.some(t=>t.includes('Elevation gain missing')));
    assert.ok(!result.reasons.includes('Route distance listed'));
    const withFacilities=recommendDestinations([d],{...DEFAULT_PREFERENCES,priority:'facilities'})[0];
    if(d.foodStorage!=='yes'||d.toilet!=='yes')assert.ok(withFacilities.cautions.some(t=>t.includes('Facilities not fully confirmed')));
  });

  test('legacy Discover links redirect to canonical pages, carrying safe filter fields',()=>{
    const old=legacyDiscoverDestination({view:'destinations',q:'Alice & Lake',difficulty:'easy',page:'2',evil:'secret'});
    assert.ok(old.startsWith('/discover/search?'));
    const u=new URL(old,'http://localhost');assert.equal(u.searchParams.get('q'),'Alice & Lake');assert.equal(u.searchParams.has('evil'),false);
    assert.equal(legacyDiscoverDestination({view:'trips'}),'/discover/community');
    assert.equal(legacyDiscoverDestination({view:'packs'}),'/discover/community?type=packs');
    assert.equal(legacyDiscoverDestination({view:'saved',savedType:'trips'}),'/discover/saved?savedType=trips');
    assert.equal(legacyDiscoverDestination({q:'Munro Lake'}),'/discover/search?q=Munro+Lake');
    assert.equal(legacyDiscoverDestination({}),null);
  });
}

// discover related
{
  const test = dep1.default;
  const assert = dep2.default;

  

  const {relatedDestinationMatches, relatedPublicSummary, EMPTY_RELATED_CONTENT} = dep17;

  

  test('Exact ID matches only: similar location names cannot create fake relationships', () => {
    assert.equal(relatedDestinationMatches('joffre-lakes','joffre-lakes'), true);
    assert.equal(relatedDestinationMatches('joffre-lakes','joffre-lakes-trail'), false);
    assert.equal(relatedDestinationMatches('alice-lake','Alice Lake'), false);
    assert.equal(relatedDestinationMatches(null,'alice-lake'), false);
    assert.equal(relatedDestinationMatches('alice-lake',undefined), false);
    assert.equal(relatedDestinationMatches('',''), false);
  });

  test('Related counts describe recorded content without inventing weight, budget or route statistics', () => {
    assert.equal(relatedPublicSummary({id:'a',name:'A',dayCount:1,gearCount:0},'trip'),'1 day');
    assert.equal(relatedPublicSummary({id:'a',name:'A',dayCount:2,gearCount:9},'trip'),'2 days · 9 gear entries');
    assert.equal(relatedPublicSummary({id:'a',name:'A',dayCount:2,gearCount:1},'pack'),'1 gear entry · 2 itinerary days');
    assert.deepEqual(EMPTY_RELATED_CONTENT,{trips:[],packs:[]});
  });
}

// discover search map
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep3;
  const { parseDiscoverSearch, discoverUrl, filterDiscoverDestinations } = dep10;
  const { hasMappedCoordinates, splitMappedDestinations } = dep18;

  const read = path => readFileSync(new URL("../" + path, testBaseURL), "utf8");
  const catalog = JSON.parse(read("data/destinations.json"));
  const first = catalog.find(d => hasMappedCoordinates(d));

  // The exact count is intentional: don't silently infer coordinates for missing rows.
  test("map includes only real stored coordinates, preserving all results", () => {
    const split = splitMappedDestinations(catalog);
    assert.equal(split.mapped.length, 125);
    assert.equal(split.unmapped.length, catalog.length - 125);
    assert.equal(split.mapped.length + split.unmapped.length, catalog.length);
    assert.ok(split.mapped.every(hasMappedCoordinates));
    assert.ok(split.unmapped.every(d => !("latitude" in d) && !("longitude" in d)));
    assert.deepEqual(split.mapped.map(d => d.id), catalog.filter(hasMappedCoordinates).map(d => d.id));
  });

  test("invalid, null, out-of-range and infinite coordinates cannot become map markers", () => {
    for (const coords of [
      {latitude:null,longitude:1},{latitude:2,longitude:null},{latitude:NaN,longitude:2},
      {latitude:3,longitude:Infinity},{latitude:91,longitude:40},{latitude:2,longitude:-181},
      {latitude:"49.0",longitude:-123},
    ]) assert.equal(hasMappedCoordinates(coords),false);
    assert.equal(hasMappedCoordinates(first),true);
  });

  test("map and grid reflect the identical server-side filtered catalog", () => {
    const filters = parseDiscoverSearch({q:"Garibaldi",region:"Sea to Sky",activity:"camping",display:"map"});
    const result = filterDiscoverDestinations(catalog,filters);
    const {mapped,unmapped} = splitMappedDestinations(result);
    assert.equal(result.length, mapped.length + unmapped.length);
    assert.ok(mapped.every(d => result.includes(d)));
    assert.ok(unmapped.every(d => result.some(x => x.id === d.id)));
  });

  test("display=map is whitelisted, shareable and preserves filters", () => {
    const parsed = parseDiscoverSearch({view:"destinations",display:"map",q:"Lake & River",activity:"hiking",region:"Sea to Sky",page:"3"});
    assert.equal(parsed.display,"map");
    const href = discoverUrl(parsed,{region:"Lower Mainland",page:1});
    const u = new URL(href,"https://trailpicker.local");
    assert.equal(u.pathname,"/discover/search");
    assert.equal(u.searchParams.get("display"),"map");
    assert.equal(u.searchParams.get("region"),"Lower Mainland");
    assert.equal(u.searchParams.get("activity"),"hiking");
    assert.equal(u.searchParams.get("q"),"Lake & River");
    assert.equal(u.searchParams.has("view"),false);
    assert.equal(u.searchParams.has("page"),false);
    const grid = new URL(discoverUrl(parsed,{display:"grid"}),"https://trailpicker.local");
    assert.equal(grid.searchParams.has("display"),false);
    assert.equal(grid.searchParams.get("activity"),"hiking");
  });

  test("map display only belongs to destination search; invalid display is grid", () => {
    assert.equal(parseDiscoverSearch({view:"destinations",display:"attack"}).display,"grid");
    assert.equal(parseDiscoverSearch({view:"packs",display:"map"}).display,"grid");
    assert.equal(parseDiscoverSearch({view:"trips",display:"map"}).display,"grid");
    assert.equal(new URL(discoverUrl(parseDiscoverSearch({view:"destinations",display:"map"}),{view:"saved"}),"http://localhost").searchParams.has("display"),false);
  });
}

// discover trips
{
  const test = dep1.default;
  const assert = dep2.default;

  const {parseTripFeature, summarizeTripDays, tripBrowseHref, tripHref, tripDayTitle} = dep15;

  

  test('trip query params reject unexpected values and encode urls',()=>{
    assert.equal(parseTripFeature('route'),'route');
    assert.equal(parseTripFeature(['gear','campsite']),'gear');
    assert.equal(parseTripFeature('hijack'),'all');
    const href=tripBrowseHref({q:'Forest & Ocean',location:'Vancouver Island',region:'Sea to Sky',sort:'popular'},'campsite',{page:2});
    const p=new URL(href,'http://localhost').searchParams;
    assert.equal(new URL(href,'http://localhost').pathname,'/discover/community');assert.equal(p.get('feature'),'campsite');assert.equal(p.get('q'),'Forest & Ocean');assert.equal(p.get('page'),'2');
    assert.equal(tripHref('abc/123'),'/discover/trips/abc%2F123');
  });

  test('distance and ascent metrics are transparent about partial data',()=>{
    const days=[{date:'2026-08-01',startLocation:'Trailhead',endLocation:'Camp',distanceKm:10,elevationGainM:400,campsite:'Camp',activities:'Hike'},
      {date:'2026-08-02',startLocation:'Camp',endLocation:'Trailhead',distanceKm:null,elevationGainM:0,campsite:null,activities:null}];
    const s=summarizeTripDays(days);
    assert.deepEqual(s,{dayCount:2,distanceKm:10,elevationGainM:400,measuredDistanceDays:1,measuredGainDays:2,campsites:1});
    assert.equal(summarizeTripDays([]).distanceKm,null);
    assert.equal(tripDayTitle(days[0],0),'Trailhead → Camp');
  });
}

// discover
{
  const assert = dep2.default;
  const test = dep1.default;
  const { discoverUrl, parseDiscoverSearch, summarizePublicBuild, filterDiscoverDestinations } = dep10;

  test("search params are validated and capped", () => {
    const filters = parseDiscoverSearch({ view: "unknown", sort: "unknown", q: "  mountain   ", location: " BC ", page: "-20" });
    assert.deepEqual(filters, { view: "destinations", display: "grid", sort: "popular", q: "mountain", location: "BC", region: "", difficulty: "all", activity: "all", category: "all", page: 1 });
    assert.equal(parseDiscoverSearch({ page: "3", view: "saved", sort: "popular" }).page, 3);
    assert.equal(parseDiscoverSearch({ view: "trips", sort: "distance" }).sort, "recent");
    assert.equal(parseDiscoverSearch({ view: "destinations", sort: "distance", difficulty: "hard" }).difficulty, "hard");
    assert.equal(parseDiscoverSearch({ page: "3.2" }).page, 1);
    assert.equal(parseDiscoverSearch({ page: "9999999" }).page, 1);
    assert.equal(parseDiscoverSearch({ page: "NaN" }).page, 1);
    assert.equal(parseDiscoverSearch({ q: "x".repeat(300) }).q.length, 100);
  });

  test("discover urls preserve filters and URL encode values", () => {
    const path = discoverUrl({ view: "destinations", sort: "popular", q: "Lake & River", location: "BC, Canada" }, { view: "saved", page: 2 });
    const url = new URL(path, "https://example.com");
    assert.equal(url.pathname, "/discover/saved");
    assert.equal(url.searchParams.get("view"), null);
    assert.equal(url.searchParams.get("q"), "Lake & River");
    assert.equal(url.searchParams.get("page"), "2");
  });

  test("summaries exclude worn and consumables and multiply quantities", () => {
    const summary = summarizePublicBuild([
      { quantity: 2, isWorn: false, isConsumable: false, weightSnapshot: null, gear: { weight_g: 1200 } },
      { quantity: 1, isWorn: true, isConsumable: false, weightSnapshot: 400, gear: null },
      { quantity: 3, isWorn: false, isConsumable: true, weightSnapshot: 100, gear: null },
    ], [
      { distanceKm: 3.4, elevationGainM: 120 },
      { distanceKm: null, elevationGainM: 90 },
    ]);
    assert.equal(summary.itemCount, 6);
    assert.equal(summary.baseWeightG, 2400);
    assert.equal(summary.distanceKm, 3.4);
    assert.equal(summary.partialDistance, true);
    assert.equal(summary.elevationGainM, 210);
    assert.equal(summary.dayCount, 2);
  });

  test("unknown base weights are not misreported as complete", () => {
    const summary = summarizePublicBuild([
      { quantity: 1, isWorn: false, isConsumable: false, weightSnapshot: null, gear: null },
    ], []);
    assert.equal(summary.baseWeightG, null);
    assert.equal(summary.unknownBaseWeights, 1);
    assert.equal(summary.distanceKm, null);
    assert.equal(summary.elevationGainM, null);
  });

  test("curated destination filtering respects region, difficulty, search and sorting", () => {
    const destinations = [
      { id: "a", name: "Alpine Lake", park: "Park A", region: "Rockies", difficulty: "hard", distanceKm: 15, elevationGainM: 1400, featured: true, summary: "Large lake" },
      { id: "b", name: "Coastal Loop", park: "Park B", region: "Sea to Sky", difficulty: "easy", distanceKm: 5, elevationGainM: 80, featured: false, summary: "Coastal forests" },
      { id: "c", name: "Lake Circuit", park: "Park A", region: "Rockies", difficulty: "easy", distanceKm: 3, elevationGainM: 100, featured: false, summary: "Lake walk" },
    ];
    assert.deepEqual(filterDiscoverDestinations(destinations, { q: "lake", region: "Rockies", difficulty: "all", sort: "distance" }).map(d => d.id), ["c", "a"]);
    assert.deepEqual(filterDiscoverDestinations(destinations, { q: "", region: "", difficulty: "easy", sort: "name" }).map(d => d.id), ["b", "c"]);
    assert.equal(filterDiscoverDestinations(destinations, { q: "missing", region: "", difficulty: "all", sort: "popular" }).length, 0);
  });
}
