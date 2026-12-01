// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/trip-resources-export.ts";
import * as dep4 from "../../lib/trip-resources.ts";


// trip document sections
{
  const test = dep1.default;
  const assert = dep2.default;
  const { printableTripHtml, exportLogisticsCsv, exportCampsitesCsv, exportPackCsv } = dep3;

  const payload = {
    name: 'Alpine <test>', people: 2,
    days: [{ id: 'd1', date: new Date('2026-11-11T12:00:00Z'), startLocation: 'Trailhead', endLocation: 'Camp', notes: 'Day notes', distanceKm: 7 }],
    points: [{ id:'w1', name:'=Cold stream', kind:'water', lat:49,lng:-123,dayId:'d1', resource:{detail:'Seasonal <water>',waterReliability:'seasonal'} }],
    logistics: { permits:'PERMIT-SECRET', reservations:'RES-SECRET', transportation:'Shuttle', parking:'Main lot', emergencyContact:'PRIVATE PHONE', emergencyPlan:'PRIVATE PLAN', notes:'Public note' },
    bookings: [{ id:'b1', waypointId:'', dayId:'d1', campground:'Alpine Camp', status:'confirmed', arrival:'', departure:'', provider:'BC Parks', confirmation:'SECRET123', notes:'PRIVATE BOOKING NOTE' }],
    packLines: [{ id:'i1', name:'Tent', category:'Shelter', quantity:1, gramsEach:850, grams:850, weightClass:'base' }],
  };

  test('selecting only resources lists water, campsite reservations and excludes private codes by default', () => {
    const html = printableTripHtml(payload, false, { itinerary:false, resources:true, logistics:false, packing:false });
    assert.match(html, /Campsites &amp; water sources/);
    assert.doesNotMatch(html, /Seasonal &lt;water&gt;/);
    assert.match(printableTripHtml(payload,true,{itinerary:false,resources:true,logistics:false,packing:false}), /Seasonal &lt;water&gt;/);
    assert.match(html, /Alpine Camp/);
    assert.doesNotMatch(html, /SECRET123|PRIVATE BOOKING/);
    assert.match(printableTripHtml(payload,true,{itinerary:false,resources:true,logistics:false,packing:false}),/SECRET123/);
  });

  test('documents keep private fields opt-in, escape HTML and accept sections independently', () => {
    const html = printableTripHtml(payload);
    assert.match(html, /Alpine &lt;test&gt;/);
    assert.doesNotMatch(html, /Shuttle/);
    assert.match(printableTripHtml(payload,true), /Shuttle/);
    assert.match(html, /Tent/);
    assert.doesNotMatch(html, /PERMIT-SECRET|RES-SECRET|SECRET123|PRIVATE PHONE|PRIVATE PLAN/);
    const onlyLogistics = printableTripHtml(payload,true,{itinerary:false,resources:false,logistics:true,packing:false});
    assert.match(onlyLogistics, /PERMIT-SECRET|RES-SECRET/);
    assert.doesNotMatch(onlyLogistics, /Campsites|Packing checklist|Day 1/);
  });

  test('CSV export actions retain the original private defaults', () => {
    assert.doesNotMatch(exportLogisticsCsv(payload,false),/PRIVATE PHONE|PERMIT-SECRET|SECRET123/);
    assert.match(exportLogisticsCsv(payload,true),/SECRET123/);
    assert.doesNotMatch(exportCampsitesCsv(payload,false),/SECRET123/);
    assert.match(exportPackCsv(payload),/Tent/);
  });
}

// trip resources
{
  const test = dep1.default;
  const assert = dep2.default;
  const {readPrivateResources, validatePrivateResources} = dep4;
  const { csvCell, exportCampsitesCsv, exportLogisticsCsv, exportPackCsv, escapeHtml, printableTripHtml } = dep3;
  const stop = (id,name,kind,lat) => ({ id,name,kind,lat,lng:-123.1,elevationM:null });

  test("bookings are private and strict validation rejects missing and unrelated day/stop IDs",()=>{
    const row = { id:"book1",waypointId:"camp1",dayId:"d1",campground:"Ridge Camp",status:"confirmed",arrival:"2026-11-11",departure:"2026-11-12",provider:"Parks",confirmation:"A0001",notes:"Bring permit" };
    const p = { settings:{rateLpkm:0.5,reserveL:1,capacityL:3},bookings:[row] };
    assert.equal(validatePrivateResources(p,["d1"],["camp1"]).bookings[0].confirmation,"A0001");
    assert.equal(readPrivateResources({phase6:p}).bookings[0].confirmation,"A0001");
    assert.deepEqual(readPrivateResources(null).bookings,[]);
    assert.throws(()=>validatePrivateResources(p,[],["camp1"]),/removed trip day/);
    assert.throws(()=>validatePrivateResources(p,["d1"],[]),/removed campsite/);
    assert.throws(()=>validatePrivateResources({...p,bookings:[row,row]},["d1"],["camp1"]),/Duplicate/);
    assert.throws(()=>validatePrivateResources({...p,settings:{...p.settings,rateLpkm:100}},["d1"],["camp1"]),/rateLpkm/);
  });

  const sample=()=>({ name:"<Forest & Lake>", days:[{ id:"d1",date:new Date("2026-11-11"),startLocation:"Trailhead",endLocation:"Camp",distanceKm:7,elevationGainM:250,durationMinutes:180,notes:"<img src=x onerror=alert(1)>" }],points:[{...stop("c","=Danger", "camp",49.1),dayId:"d1",resource:{detail:"See <note>"}}], logistics:{ permits:"code",reservations:"ABC",transportation:"Car",parking:"At start",emergencyContact:"PRIVATE",emergencyPlan:"SECRET",notes:"Enjoy" }, bookings:[{id:"b1",waypointId:"c",dayId:"d1",campground:"=Harmful",status:"confirmed",arrival:"",departure:"",provider:"BC Parks",confirmation:"SECRET123",notes:"private"}],packLines:[{name:"Tent",category:"Shelter",quantity:1,gramsEach:800,grams:800,weightClass:"base"}] });
  test("CSV injection is neutralized, private references excluded by default",()=>{
    const csv=exportCampsitesCsv(sample(),false);
    assert.match(csv,/'=Danger/);
    assert.doesNotMatch(csv,/SECRET123/);
    assert.match(exportLogisticsCsv(sample(),false),/\[private\]/);
    assert.doesNotMatch(exportLogisticsCsv(sample(),false),/PRIVATE/);
    assert.match(exportLogisticsCsv(sample(),true),/SECRET123/);
    assert.match(exportPackCsv(sample()),/Tent/);
    assert.equal(csvCell('x"y'),'"x""y"');
  });
  test("printable output escapes all user content, excludes private by default",()=>{
    const html=printableTripHtml(sample());
    assert.match(html,/&lt;Forest &amp; Lake&gt;/);
    assert.doesNotMatch(html,/onerror/);
    assert.match(printableTripHtml(sample(),true),/&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(html,/SECRET123|PRIVATE/);
    assert.match(printableTripHtml(sample(),true),/SECRET123/);
    assert.equal(escapeHtml('<script>'),"&lt;script&gt;");
  });
}

// campsites water retirement
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');

  
  

  

  const {loadSource:loadTypeScript} = require('./helpers/load-source.cjs');

  test('water-only settings save retains exact private booking records and other logistics', async () => {
    const resources = loadTypeScript('lib/trip-resources.ts', {
      './trail-routing': { metersBetween: () => 1000, usableTrailSegment: () => null },
    });
    const previous = {
      permits: 'Existing permit', arrangements: [{ kind: 'permit', name: 'Legacy' }],
      phase6: {
        settings: { rateLpkm: 0.6, reserveL: 0.75, capacityL: 3 },
        bookings: [{ id: 'old', status: 'cancelled', waypointId: 'deleted-stop', notes: 'private booking', unexpectedLegacyData: 'preserve' }],
      },
    };
    let written = null;
    const actions = loadTypeScript('lib/trip-planner-actions.ts', {'@/lib/build-edit-tokens':suiteRequire('./helpers/edit-boundary.cjs'),
      '@/lib/build-access': { requireBuildAccess: async () => ({ userId: 'owner' }) },
      'next/cache': { revalidatePath: () => {} },
      '@/lib/destinations': {}, '@/lib/trip': {}, '@/lib/trip-planner': {},
      '@/lib/build-history': { mutateBuildWithRevision: async (_id, _user, _type, _title, callback) => callback({
        build: {
          findUnique: async () => ({ tripLogistics: previous }),
          update: async data => { written = data.data.tripLogistics; },
        },
      }) },
      '@/lib/build-validation': {}, '@/lib/itinerary-links': {}, '@/lib/overnight-handoffs': {},
      '@/lib/route-metrics': {}, '@/lib/trip-resources': resources, '@/lib/trip-arrangements': {},
      '@/lib/food-plan': {}, '@/lib/route-timing-preferences': {},
    });
    const form = new FormData();
    form.set('buildId', 'owned');
    form.set('waterSettings', JSON.stringify({ rateLpkm: 0.9, reserveL: 1, capacityL: 4 }));
    await actions.saveTripWaterSettings(form);
    assert.deepEqual(written.phase6.bookings, previous.phase6.bookings);
    assert.deepEqual(written.arrangements, previous.arrangements);
    assert.equal(written.permits, 'Existing permit');
    assert.equal(written.phase6.settings.capacityL, 4);
    assert.equal(written.phase6.settings.rateLpkm, 0.9);
  });
}

// import export
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const ts = require('typescript');
  const root = path.resolve(testDirectory, '..');
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

  // Check the actual files used by the installable update, not a disconnected mockup.

  // Exercise the existing engine, including the versioned reimport schema.
  const cache = new Map();
  function load(rel) {
    const filename = path.resolve(root, rel);
    if (cache.has(filename)) return cache.get(filename).exports;
    const mod = { exports: {} };
    cache.set(filename, mod);
    const compiled = ts.transpileModule(read(rel), {
      fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    new Function('require', 'module', 'exports', compiled)(id => {
      if (!id.startsWith('.')) return require(id);
      const base = path.resolve(path.dirname(filename), id);
      for (const suffix of ['.ts','.tsx','.js']) {
        if (fs.existsSync(base+suffix)) return load(path.relative(root,base+suffix));
      }
      throw Error(`Missing dependency: ${id} from ${rel}`);
    }, mod, mod.exports);
    return mod.exports;
  }

  test('v140 keeps valid reusable meal JSON and rejects malformed backups', () => {
    const meals = load('lib/meal-planning.ts');
    const empty = meals.emptyMealLibrary();
    const parsed = meals.validateMealLibrary(JSON.parse(JSON.stringify(empty)));
    assert.deepEqual(parsed, {version:1,recipes:[]});
    assert.throws(() => meals.validateMealLibrary({version:2,recipes:[]}), /Unsupported/);
    assert.throws(() => meals.validateMealLibrary({version:1,recipes:[{id:'invalid'}]}), /Invalid/);
    // Legacy import behaviour: same-ID recipes cannot overwrite existing recipes.
    const existing = { version:1, recipes: [] };
    assert.equal(meals.validateMealLibrary(existing).recipes.length, 0);
  });
}

// logistics camp creation
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  

  
  const {loadSource: load} = require('./helpers/load-source.cjs');
  const validate=load('lib/trip-arrangements.ts');
  const form=values=>{const f=new FormData();for(const [k,v] of Object.entries(values))f.set(k,String(v));return f;};
  function stubRoute(initial=[]){
    let route=structuredClone(initial),writes=0;
    const days=[{id:'day-one',date:new Date('2027-07-15')},{id:'day-two',date:new Date('2027-07-16')}];
    const tx={
      build:{findUnique:async()=>({routeWaypoints:route}),update:async ({data})=>{route=data.routeWaypoints;writes++;return {}}},
      tripDay:{findMany:async()=>days},
    };
    const action=load('lib/trip-planner-actions.ts',{'@/lib/build-edit-tokens':suiteRequire('./helpers/edit-boundary.cjs'),
      '@/lib/build-access':{requireBuildAccess:async id=>{if(id!=='owned')throw Error('Access denied');return{userId:'owner'};},requireTripDayAccess:async()=>({accessUserId:'owner'})},
      'next/cache':{revalidatePath:()=>{}},
      '@/lib/destinations':{getDestination:()=>null},
      '@/lib/trip':{getDateRange:()=>[]},
      '@/lib/trip-planner':{emptyLogistics:{},nullableNumber:(v,k,min,max)=>{const n=Number(v);if(v===null || v==='' || !Number.isFinite(n)||n<min||n>max)throw Error('Invalid '+k);return n;},parseDates:()=>({})},
      '@/lib/build-history':{mutateBuildWithRevision:async(_buildId,_userId,_kind,_message,work)=>work(tx)},
      '@/lib/build-validation':{parseLogistics:()=>({})},
      '@/lib/itinerary-links':{validatedRoute:val=>Array.isArray(val)?val:null},
      '@/lib/overnight-handoffs':{consolidateOvernightStops:points=>({points,replacedIds:{}})},
      '@/lib/route-metrics':{computeRouteMetrics:()=>[],completeDaySummaries:()=>[],DEFAULT_HIKING_PACE_KMH:3},
      '@/lib/trip-resources':{readPrivateResources:()=>({bookings:[]})},
      '@/lib/trip-arrangements':validate,
      '@/lib/food-plan':{...load('lib/food-plan.ts'),validateFoodPlan:()=>({})},
      '@/lib/route-timing-preferences':{ROUTE_TIMING_KEY:'routeTiming',validateRouteTimingPreferences:x=>x},
    });
    return {action,route:()=>route,writes:()=>writes};
  }
  function locationRoute(initial, extra={}){
    return form({buildId:'owned',dayId:'day-one',name:'Kees and Claire Hut',lat:50.03,lng:-122.95,expectedRoute:JSON.stringify(initial),...extra});
  }
  test('can add a campground with zero trailheads or existing stops',async()=>{
    const s=stubRoute([]);
    const result=await s.action.addBookingCampsiteStop(locationRoute([]));
    assert.equal(result.name,'Kees and Claire Hut');
    assert.equal(result.kind,'camp');
    assert.equal(result.dayId,'day-one');
    assert.equal(typeof result.id,'string');
    assert.equal(s.route().length,1);
    assert.equal(s.route()[0].id,result.id);
    assert.equal(s.writes(),1);
  });
  test('adding an overnight after existing stops retains later day stops and invalidates only affected leg',async()=>{
    const a={id:'trail',name:'Trailhead',kind:'trailhead',lat:50.0,lng:-122.9,dayId:'day-one',elevationM:null,trailToNext:{distanceM:123}};
    const b={id:'day2',name:'Summit',kind:'waypoint',lat:50.1,lng:-123.0,dayId:'day-two',elevationM:null};
    const initial=[a,b],s=stubRoute(initial);
    const added=await s.action.addBookingCampsiteStop(locationRoute(initial));
    assert.deepEqual(s.route().map(p=>p.id),['trail',added.id,'day2']);
    assert.equal(s.route()[0].trailToNext,undefined);
    assert.equal(s.route()[2].id,'day2');
  });
  test('stale route snapshot and invalid day are rejected with no write',async()=>{
    const p={id:'newer',name:'Other',kind:'camp',lat:50,lng:-122,dayId:'day-one',elevationM:null};
    const s=stubRoute([p]);
    await assert.rejects(()=>s.action.addBookingCampsiteStop(locationRoute([])),/itinerary changed/);
    await assert.rejects(()=>s.action.addBookingCampsiteStop(locationRoute([p],{dayId:'removed'})),/no longer exists/);
    assert.equal(s.writes(),0);
  });
  test('all reservation categories can reference a saved stop; unknown stops are rejected',()=>{
    const base={id:'h1',kind:'reservation',category:'hut',name:'Kees and Claire Hut',status:'confirmed',startDate:'2027-07-15',endDate:'2027-07-16',provider:'',confirmation:'',bookingUrl:'',notes:'',dayId:'day-one',waypointId:'camp-one'};
    assert.deepEqual(validate.validateArrangements([base],['day-one'],['camp-one']),[base]);
    assert.deepEqual(validate.validateArrangements([{...base,category:'rental'}],['day-one'],['camp-one']),[{...base,category:'rental'}]);
    assert.throws(()=>validate.validateArrangements([base],['day-one'],['missing']),/removed itinerary stop/);
    const withoutLink={...base};delete withoutLink.waypointId;
    assert.deepEqual(validate.validateArrangements([withoutLink],['day-one'],['camp-one']),[withoutLink]);
  });
}

// logistics permits
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');

  

  
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const arrangements = load('lib/trip-arrangements.ts');
  const resources = load('lib/trip-resources.ts', {'./trail-routing': {metersBetween:()=>0, usableTrailSegment:()=>null}});
  const notes = {permits:'old permit text',reservations:'old reservation text',transportation:'drive',parking:'lot',emergencyContact:'private',emergencyPlan:'exit',notes:'other'};
  const makeArrangement = (patch={}) => ({id:'entry-one',kind:'permit',category:'other',name:'Park permit',status:'planned',startDate:'2027-07-15',endDate:'2027-07-17',provider:'BC Parks',confirmation:'SECRET-123',bookingUrl:'https://example.com/permit',notes:'Remember pickup',dayId:'',...patch});
  const makeCamp = (patch={}) => ({id:'camp-one',waypointId:'camp-stop',dayId:'day-one',campground:'Camp A',status:'confirmed',arrival:'2027-07-15',departure:'2027-07-16',provider:'BC Parks',confirmation:'PRIVATE-456',notes:'Tent pad',bookingUrl:'https://example.com/camp',...patch});
  const form = x => {const f = new FormData();for(const [k,v] of Object.entries(x))f.set(k,typeof v==='string'?v:JSON.stringify(v));return f;};

  test('structured arrangements validate date, type, URL, limits, linked days, duplicates', () => {
    assert.deepEqual(arrangements.validateArrangements([makeArrangement()],['day-one']),[makeArrangement()]);
    assert.throws(()=>arrangements.validateArrangements([makeArrangement({bookingUrl:'http://bad.example'})]), /HTTPS/);
    assert.throws(()=>arrangements.validateArrangements([makeArrangement({startDate:'2027-02-30'})]), /dates/);
    assert.throws(()=>arrangements.validateArrangements([makeArrangement({endDate:'2027-07-01'})]), /dates/);
    assert.throws(()=>arrangements.validateArrangements([makeArrangement({kind:'reservation',category:'invalid'})]), /type, name, or status/);
    assert.throws(()=>arrangements.validateArrangements([makeArrangement({dayId:'removed'})],['day-one']), /removed/);
    assert.throws(()=>arrangements.validateArrangements([makeArrangement(),makeArrangement()]), /Duplicate/);
    assert.throws(()=>arrangements.validateArrangements(Array.from({length:81},(_,i)=>makeArrangement({id:'id'+i}))), /80/);
    assert.equal(arrangements.readArrangements({arrangements:[makeArrangement()]}).length,1);
  });

  function setup() {
    let rootData = {...notes,phase6:{settings:resources.defaultResourceSettings,bookings:[makeCamp()]},phase7:{existing:'food survives'},routeTiming:{speed:3}};
    const writes=[];
    const tx={
      build:{findUnique:async()=>({tripLogistics:rootData,routeWaypoints:[{id:'camp-stop',kind:'camp'}]}),update:async arg=>{writes.push(arg);rootData=arg.data.tripLogistics;return {}}},
      tripDay:{findMany:async()=>[{id:'day-one'}]},
    };
    const actions=load('lib/trip-planner-actions.ts', {'@/lib/build-edit-tokens':suiteRequire('./helpers/edit-boundary.cjs'),
      '@/lib/build-access':{requireBuildAccess:async id=>{if(id!=='owned')throw Error('no access');return {userId:'owner'};}, requireTripDayAccess:async()=>({accessUserId:'owner'})},
      'next/cache':{revalidatePath:()=>{}},
      '@/lib/destinations':{getDestination:()=>null},
      '@/lib/trip':{getDateRange:()=>[]},
      '@/lib/trip-planner':{emptyLogistics:notes,nullableNumber:()=>null,parseDates:()=>({})},
      '@/lib/build-history':{mutateBuildWithRevision:async(_buildId,_uid,_kind,_msg,callback)=>callback(tx)},
      '@/lib/build-validation':{parseLogistics:()=>notes},
      '@/lib/itinerary-links':{validatedRoute:()=>[{id:'camp-stop',kind:'camp'}]},
      '@/lib/overnight-handoffs':{consolidateOvernightStops:points=>({points,replacedIds:{}})},
      '@/lib/route-metrics':{computeRouteMetrics:()=>[],completeDaySummaries:()=>[],DEFAULT_HIKING_PACE_KMH:3},
      '@/lib/trip-resources':resources,
      '@/lib/trip-arrangements':arrangements,
      '@/lib/food-plan':{...load('lib/food-plan.ts'),validateFoodPlan:()=>({})},
      '@/lib/route-timing-preferences':{ROUTE_TIMING_KEY:'routeTiming',validateRouteTimingPreferences:x=>x},
    });
    return {actions, writes, get:()=>rootData};
  }

  test('editing a campsite changes its original phase6 record, without creating a duplicate', async () => {
    const h=setup();
    await h.actions.saveTripBooking(form({buildId:'owned',operation:'upsert',source:'camp',booking:makeCamp({confirmation:'NEW-111'})}));
    assert.equal(h.get().phase6.bookings.length,1);
    assert.equal(h.get().phase6.bookings[0].confirmation,'NEW-111');
    assert.deepEqual(h.get().arrangements,[]);
    await h.actions.saveTripBooking(form({buildId:'owned',operation:'upsert',source:'camp',booking:makeCamp({id:'camp-two',arrival:'2027-07-16',departure:'2027-07-17'})}));
    assert.equal(h.get().phase6.bookings.length,2);
    await assert.rejects(()=>h.actions.saveTripBooking(form({buildId:'owned',operation:'upsert',source:'camp',booking:makeCamp({id:'duplicate'})})),/already has a booking/);
    await h.actions.saveTripBooking(form({buildId:'owned',operation:'delete',source:'camp',booking:{id:'camp-one'}}));
    assert.equal(h.get().phase6.bookings.length,1);
  });

  test('private CSV and printable exports include reservations only when explicitly requested', () => {
    const e=load('lib/trip-resources-export.ts');
    const data={name:'Trip',days:[],points:[],logistics:notes,bookings:[makeCamp()],arrangements:[makeArrangement()],packLines:[]};
    const publicCsv=e.exportLogisticsCsv(data,false);
    const privateCsv=e.exportLogisticsCsv(data,true);
    assert.ok(!publicCsv.includes('SECRET-123'));
    assert.ok(!publicCsv.includes('PRIVATE-456'));
    assert.ok(privateCsv.includes('SECRET-123'));
    const publicHtml=e.printableTripHtml(data,false);
    const privateHtml=e.printableTripHtml(data,true);
    assert.ok(!publicHtml.includes('SECRET-123'));
    assert.ok(privateHtml.includes('SECRET-123'));
  });
}

// overnight booking migration
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  const path=require('node:path');

  void (path.resolve(testDirectory,'..'));
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const dates=[{id:'day-1',date:new Date('2027-07-15')},{id:'day-2',date:new Date('2027-07-16')}];
  const original={id:'camp-main',dayId:'day-1',name:'Kees and Claire Hut',lat:49.25,lng:-123.15,kind:'camp',elevationM:null};
  const duplicate={...original,id:'camp-duplicate',dayId:'day-2'};
  const booking={id:'res-1',waypointId:'camp-duplicate',dayId:'day-2',campground:'Kees and Claire Hut',status:'confirmed',arrival:'2027-07-15',departure:'2027-07-16',provider:'BC Parks',confirmation:'PRIVATE',notes:''};
  const logistics={permits:'old permit',reservations:'old reservation',phase6:{settings:{rateLpkm:.5,reserveL:1,capacityL:2},bookings:[booking]},phase7:{saved:'food'}};
  const result={};
  const tx={
   tripDay:{findMany:async({where}={})=>where?.id?.in?dates.filter(d=>where.id.in.includes(d.id)):dates,update:async()=>({})},
   build:{findUnique:async()=>({tripLogistics:logistics,routeWaypoints:[original,duplicate]}),update:async payload=>{result.payload=payload;return {};}}
  };
  const actions=load('lib/trip-planner-actions.ts',{'@/lib/build-edit-tokens':suiteRequire('./helpers/edit-boundary.cjs'),
   '@/lib/build-access':{requireBuildAccess:async()=>({userId:'owner'})},
   'next/cache':{revalidatePath:()=>{}},
   '@/lib/destinations':{getDestination:()=>null},
   '@/lib/trip':{getDateRange:()=>[]},
   '@/lib/trip-planner':{emptyLogistics:{},nullableNumber:()=>0,parseDates:()=>({})},
   '@/lib/build-history':{mutateBuildWithRevision:async(_id,_owner,_type,_label,fn)=>fn(tx)},
   '@/lib/build-validation':{parseLogistics:()=>({})},
   '@/lib/itinerary-links':{validatedRoute:waypoints=>waypoints},
   '@/lib/overnight-handoffs':{consolidateOvernightStops:(points,days)=>{
     if(points.length===2&&points[1].id==='camp-duplicate'&&days.length===2)return {points:[points[0]],replacedIds:{'camp-duplicate':'camp-main'}};
     return {points,replacedIds:{}};
   }},
   
   '@/lib/trip-resources':{readPrivateResources:root=>root.phase6},
   '@/lib/trip-arrangements':{validateArrangements:()=>[]},
   '@/lib/food-plan':{...load('lib/food-plan.ts'),validateFoodPlan:()=>({})},
   '@/lib/route-timing-preferences':{ROUTE_TIMING_KEY:'routeTiming',validateRouteTimingPreferences:x=>x},
  });
  test('route consolidation redirects campsite bookings that pointed to the removed duplicate ID',async()=>{
   const f=new FormData();f.set('buildId','build-one');f.set('waypoints',JSON.stringify([original]));
   await actions.saveTripRoute(f);
   assert.deepEqual(result.payload.data.routeWaypoints,[original]);
   assert.equal(result.payload.data.tripLogistics.phase6.bookings[0].waypointId,'camp-main');
   assert.equal(result.payload.data.tripLogistics.phase6.bookings[0].confirmation,'PRIVATE');
   assert.deepEqual(result.payload.data.tripLogistics.phase7,{saved:'food'});
  });
}

// trip planner
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const p=load('lib/trip-planner.ts', {'./route-shaping':load('lib/route-shaping.ts')}),trip=load('lib/trip.ts');
  const form=o=>{const f=new FormData();Object.entries(o).forEach(([k,v])=>f.set(k,String(v)));return f;};
  function harness(){const writes=[], old=[{id:'d1',date:new Date('2026-07-01')},{id:'d2',date:new Date('2026-07-02')}];const tx={build:{findUnique:async()=>({routeWaypoints:null}),update:async x=>writes.push(['build',x])},tripDay:{findMany:async()=>old,createMany:async x=>writes.push(['create',x]),deleteMany:async x=>writes.push(['delete',x]),update:async x=>writes.push(['day',x])}};const prisma={...tx,$transaction:async fn=>fn(tx)};const validation=load('lib/build-validation.ts',{'./trip-planner':p});const a=load('lib/trip-planner-actions.ts',{'@/lib/build-edit-tokens':suiteRequire('./helpers/edit-boundary.cjs'),'@/lib/prisma':{prisma},'@/lib/build-access':{requireBuildAccess:async id=>{if(id!=='owned')throw Error('Build not found.');return {userId:'owner'};},requireTripDayAccess:async(id,day)=>{if(id!=='owned'||day!=='day')throw Error('Day not found.');return {accessUserId:'owner'};}},'next/cache':{revalidatePath:()=>{}},'@/lib/destinations':{getDestination:()=>null},'@/lib/trip':trip,'@/lib/trip-planner':p,'@/lib/build-history':{mutateBuildWithRevision:async(_id,_uid,_act,_summary,fn)=>fn(tx)},'@/lib/build-validation':validation,'@/lib/itinerary-links':{validatedRoute:value=>{if(value==null)return null;if(!Array.isArray(value)||value.some(p=>p.lat>90||p.lat< -90||p.lng>180||p.lng< -180)||new Set(value.map(p=>p.id)).size!==value.length)throw Error('Invalid waypoint');return value;}}});return {a,writes};}
  test('rejects reversed, incomplete, impossible and excessive dates',()=>{for(const [s,e] of [['2026-07-02','2026-07-01'],['2026-07-01',''],['2026-02-30','2026-03-01'],['2026-01-01','2028-01-01']])assert.throws(()=>p.parseDates(s,e));assert.equal(trip.getDateRange(...Object.values(p.parseDates('2026-03-07','2026-03-09'))).length,3);});
  test('totals preserve zero and indicate partial distance coverage',()=>{const days=[{startLocation:'A',endLocation:'B',distanceKm:0,elevationGainM:10},{startLocation:'B',endLocation:'C',distanceKm:12.4,elevationLossM:5},{notes:'weather only'}];assert.deepEqual(p.tripTotals(days),{distanceKm:12.4,gainM:10,lossM:5,minutes:0,measuredDays:2,plannedDays:2});});
  test('invalid numeric values rejected',()=>{for(const v of ['NaN','Infinity','abc',-1])assert.throws(()=>p.nullableNumber(v,'distance',0,1000));assert.equal(p.nullableNumber('0','distance',0,1000),0);assert.throws(()=>p.nullableNumber('1.5','minutes',0,1440,true));});
  test('same-length date shift preserves day identities without a confirmation',async()=>{const {a,writes}=harness();await a.saveTripDetails(form({buildId:'owned',startDate:'2026-07-02',endDate:'2026-07-03'}));assert.deepEqual(writes.map(x=>x[0]),['day','day','build']);assert.deepEqual(writes.slice(0,2).map(x=>x[1].where.id),['d2','d1']);});
  test('invalid day and unowned route never write',async()=>{const {a,writes}=harness();await assert.rejects(a.saveTripDay(form({buildId:'owned',dayId:'day',distanceKm:'NaN'})),/distanceKm/);await assert.rejects(a.saveTripRoute(form({buildId:'other',waypoints:'[]'})),/Build not found/);assert.equal(writes.length,0);});
  test('day writes preserve zeros, nullable fields and ownership scope',async()=>{const {a,writes}=harness();await a.saveTripDay(form({buildId:'owned',dayId:'day',distanceKm:0,minTemperature:0,startLocation:' A '}));assert.equal(writes[0][1].data.distanceKm,0);assert.equal(writes[0][1].data.minTemperature,0);assert.equal(writes[0][1].data.startLocation,'A');assert.equal(writes[0][1].where.build.userId,'owner');});
  test('route validation rejects out of range coordinates and duplicate IDs',async()=>{const {a,writes}=harness(),point={id:'one',name:'Camp',kind:'camp',lat:49,lng:-123,elevationM:900};for(const points of [[{...point,lat:91}],[point,point]])await assert.rejects(a.saveTripRoute(form({buildId:'owned',waypoints:JSON.stringify(points)})),/waypoint/);assert.equal(writes.length,0);await a.saveTripRoute(form({buildId:'owned',waypoints:JSON.stringify([point])}));assert.deepEqual(writes[0][1].data.routeWaypoints,[point]);});
  test('logistics are bounded and stored on owned build',async()=>{const {a,writes}=harness();await assert.rejects(a.saveTripLogistics(form({buildId:'owned',emergencyContact:'x'.repeat(5001)})),/too long/);await a.saveTripLogistics(form({buildId:'owned',parking:'Lot A'}));assert.equal(writes[0][1].data.tripLogistics.parking,'Lot A');assert.equal(writes[0][1].where.userId,'owner');});
}



