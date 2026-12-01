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
  const {printableTripHtml} = dep3;

  const payload = {
    name: 'Alpine <test>', people: 2,
    days: [{ id: 'd1', date: new Date('2026-11-11T12:00:00Z'), startLocation: 'Trailhead', endLocation: 'Camp', notes: 'Day notes', distanceKm: 7 }],
    points: [{ id:'w1', name:'=Cold stream', kind:'water', lat:49,lng:-123,dayId:'d1', resource:{detail:'Seasonal <water>',waterReliability:'seasonal'} }],
    logistics: { permits:'PERMIT-SECRET', reservations:'RES-SECRET', transportation:'Shuttle', parking:'Main lot', emergencyContact:'PRIVATE PHONE', emergencyPlan:'PRIVATE PLAN', notes:'Public note' },
    bookings: [{ id:'b1', waypointId:'', dayId:'d1', campground:'Alpine Camp', status:'confirmed', arrival:'', departure:'', provider:'BC Parks', confirmation:'SECRET123', notes:'PRIVATE BOOKING NOTE' }],
    packLines: [{ id:'i1', name:'Tent', category:'Shelter', quantity:1, gramsEach:850, grams:850, weightClass:'base' }],
  };

  test('selecting only itinerary hides resources, logistics, and packing', () => {
    const html = printableTripHtml(payload, false, { itinerary:true, resources:false, logistics:false, packing:false });
    assert.match(html, /Day 1/);
    assert.doesNotMatch(html, /Day notes/);
    assert.doesNotMatch(html, /Seasonal &lt;water&gt;|Alpine Camp|Shuttle|Tent/);
  });
}

// trip resources
{
  const test = dep1.default;
  const assert = dep2.default;
  const {parseResourceAnnotation, readPrivateResources, validatePrivateResources} = dep4;

  
  

  test("resource metadata rejects embedded booking fields, invalid links, bad reliability and lengths",()=>{
    assert.deepEqual(parseResourceAnnotation({ detail:"  bear locker  ",waterReliability:"unknown" }),{ detail:"bear locker",waterReliability:"unknown" });
    assert.throws(()=>parseResourceAnnotation({ confirmation:"SECRET" }),/Unsupported/);
    assert.throws(()=>parseResourceAnnotation({ sourceUrl:"javascript:alert(1)" }),/HTTPS/);
    assert.throws(()=>parseResourceAnnotation({ waterReliability:"certain" }),/reliability/);
    assert.throws(()=>parseResourceAnnotation({ detail:"x".repeat(751) }),/Invalid/);
  });

  test("distance water settings do not reinterpret old hourly values",()=>{
    assert.equal(readPrivateResources({phase6:{settings:{rateLph:.6}}}).settings.rateLpkm,null);
    const settings={rateLpkm:.15,automaticDrinking:true,reserveL:1,capacityL:2};
    assert.deepEqual(validatePrivateResources({settings,bookings:[]},[],[]).settings,settings);
    assert.throws(()=>validatePrivateResources({settings:{...settings,rateLpkm:-1},bookings:[]},[],[]),/rateLpkm/);
  });

}

// campsites water retirement
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');

  
  

  

  const {loadSource:loadTypeScript} = require('./helpers/load-source.cjs');

  test('water-only settings update rejects invalid input without writes', async () => {
    const resources = loadTypeScript('lib/trip-resources.ts', {
      './trail-routing': { metersBetween: () => 1000, usableTrailSegment: () => null },
    });
    let writes = 0;
    const actions = loadTypeScript('lib/trip-planner-actions.ts', {'@/lib/build-edit-tokens':suiteRequire('./helpers/edit-boundary.cjs'),
      '@/lib/build-access': { requireBuildAccess: async () => ({ userId: 'owner' }) },
      'next/cache': { revalidatePath: () => {} },
      '@/lib/destinations': {}, '@/lib/trip': {}, '@/lib/trip-planner': {},
      '@/lib/build-history': { mutateBuildWithRevision: async (_id, _user, _type, _title, callback) => callback({
        build: { findUnique: async () => ({ tripLogistics: {} }), update: async () => { writes++; } },
      }) },
      '@/lib/build-validation': {}, '@/lib/itinerary-links': {}, '@/lib/overnight-handoffs': {},
      '@/lib/route-metrics': {}, '@/lib/trip-resources': resources, '@/lib/trip-arrangements': {},
      '@/lib/food-plan': {}, '@/lib/route-timing-preferences': {},
    });
    const form = new FormData();
    form.set('buildId', 'owned');
    form.set('waterSettings', JSON.stringify({ rateLpkm: -1, reserveL: 99, capacityL: 4 }));
    await assert.rejects(actions.saveTripWaterSettings(form), /Water rateLpkm/);
    assert.equal(writes, 0);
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

  test('existing campsite booking URL is optional, HTTPS-only and survives normalization', () => {
    const sample={settings:resources.defaultResourceSettings,bookings:[makeCamp()]};
    assert.deepEqual(resources.validatePrivateResources(sample,['day-one'],['camp-stop']).bookings[0],makeCamp());
    assert.deepEqual(resources.readPrivateResources({phase6:sample}).bookings[0],makeCamp());
    assert.throws(()=>resources.validatePrivateResources({...sample,bookings:[makeCamp({bookingUrl:'javascript:bad'})]},['day-one'],['camp-stop']),/HTTPS/);
    assert.equal(resources.validatePrivateResources({...sample,bookings:[{...makeCamp(),bookingUrl:undefined}]},['day-one'],['camp-stop']).bookings[0].id,'camp-one');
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
      '@/lib/food-plan':{validateFoodPlan:()=>({})},
      '@/lib/route-timing-preferences':{ROUTE_TIMING_KEY:'routeTiming',validateRouteTimingPreferences:x=>x},
    });
    return {actions, writes, get:()=>rootData};
  }

  test('saving permits deletes legacy notes but preserves campsite reservations, water settings and food', async () => {
    const h=setup();
    const result=await h.actions.saveTripBooking(form({buildId:'owned',operation:'upsert',source:'arrangement',booking:makeArrangement()}));
    assert.equal(result.arrangements[0].name,'Park permit');
    assert.equal(h.get().permits,'');
    assert.equal(h.get().reservations,'');
    assert.equal(h.get().emergencyContact,notes.emergencyContact);
    assert.deepEqual(h.get().phase7,{existing:'food survives'});
    assert.equal(h.get().phase6.bookings[0].bookingUrl,'https://example.com/camp');
    assert.deepEqual(h.get().phase6.settings,resources.defaultResourceSettings);
    assert.equal(h.get().arrangements.length,1);
    assert.equal(h.writes[0].where.userId,'owner');
    await h.actions.saveTripBooking(form({buildId:'owned',operation:'upsert',source:'arrangement',booking:makeArrangement({status:'confirmed'})}));
    assert.equal(h.get().arrangements.length,1);
    assert.equal(h.get().arrangements[0].status,'confirmed');
    await h.actions.saveTripBooking(form({buildId:'owned',operation:'delete',source:'arrangement',booking:{id:'entry-one'}}));
    assert.deepEqual(h.get().arrangements,[]);
  });

  test('bad booking data is rejected before the database write', async () => {
    const h=setup();
    await assert.rejects(()=>h.actions.saveTripBooking(form({buildId:'owned',operation:'upsert',source:'arrangement',booking:makeArrangement({bookingUrl:'http://bad.example'})})),/HTTPS/);
    await assert.rejects(()=>h.actions.saveTripBooking(form({buildId:'owned',operation:'upsert',source:'camp',booking:makeCamp({waypointId:'removed'})})),/removed campsite/);
    assert.equal(h.writes.length,0);
  });
}

// logistics status cleanup
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  
  const { stripTypeScriptTypes } = require('node:module');
  const root = path.resolve(testDirectory, '..');

  const arrangementSource = fs.readFileSync(path.join(root,'lib/trip-arrangements.ts'),'utf8');
  function loadArrangements(){
    const js=stripTypeScriptTypes(arrangementSource).replace(/export /g,'');
    return new Function(js+'\nreturn {ARRANGEMENT_STATUSES,validateArrangements,readArrangements}')();
  }
  const example=(patch={})=>({id:'x',kind:'reservation',category:'rental',name:'Canister',status:'planned',startDate:'2027-06-12',endDate:'2027-06-14',provider:'Local outfitter',confirmation:'',bookingUrl:'',notes:'',dayId:'',...patch});

  test('not required validates for permits, huts, rentals and other; legacy cancelled accepted for old records',()=>{
    const {ARRANGEMENT_STATUSES,validateArrangements,readArrangements}=loadArrangements();
    assert.ok(ARRANGEMENT_STATUSES.includes('not_required'));
    const choices=[example({kind:'permit',category:'other',status:'not_required'}),example({id:'b',kind:'reservation',category:'hut',status:'not_required'}),example({id:'c',kind:'reservation',category:'rental',status:'not_required'}),example({id:'d',kind:'other',category:'other',status:'not_required'})];
    assert.deepEqual(validateArrangements(choices),choices);
    assert.deepEqual(readArrangements({arrangements:choices}),choices);
    assert.equal(validateArrangements([example({status:'cancelled'})])[0].status,'cancelled');
    assert.throws(()=>validateArrangements([example({status:'unknown'})]),/status/);
  });
}



