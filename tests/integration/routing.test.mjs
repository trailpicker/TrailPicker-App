// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/gpx-route.ts";
import * as dep4 from "../../lib/route-metrics.ts";

import * as dep6 from "../../lib/waypoint-map.ts";
import * as dep7 from "../../lib/trip-planner.ts";


import * as dep11 from "../../lib/route-shaping.ts";


// gpx route
{
  const test = dep1.default;
  const assert = dep2.default;
  const { exportGpx, importGpx } = dep3;
  const a={id:"a",name:"A&B <trailhead>",lat:49.2,lng:-123.2,kind:"trailhead",elevationM:100};
  const b={id:"b",name:"End",lat:49.201,lng:-123.201,kind:"waypoint",elevationM:180};
  const track={toId:"b",source:"gpx",distanceM:2000,geometry:[[a.lat,a.lng],[49.2005,-123.2005],[b.lat,b.lng]],elevationsM:[100,140,180],ascentM:80,descentM:0};
  const example={...a,trailToNext:track};

  test("GPX export uses valid waypoint and track tags, escapes names and keeps elevation samples",()=>{
    const xml=exportGpx([example,b],"Crest & Lake");
    assert.match(xml,/<gpx version="1\.1"/);
    assert.match(xml,/<name>Crest &amp; Lake<\/name>/);
    assert.match(xml,/<name>A&amp;B &lt;trailhead&gt;<\/name>/);
    assert.match(xml,/<ele>140<\/ele>/);
    assert.equal((xml.match(/<trkpt /g)||[]).length,3);
  });
  test("unmapped lines are exported explicitly as unverified, not made-up trail measurements",()=>{
    const xml=exportGpx([{...a,manualToNext:true},b]);
    assert.match(xml,/<tp:approximate>true<\/tp:approximate>/);
    assert.doesNotMatch(xml,/<ele>180<\/ele><\/trkpt>/);
  });
  test("GPX import validates size and unsafe document declarations before parsing",()=>{
    assert.throws(()=>importGpx('a'.repeat(4_000_001)), /4 MB/);
    assert.throws(()=>importGpx('<!DOCTYPE gpx><gpx/>'), /document declarations/);
  });

}

// itinerary timing
{
  const test = dep1.default;
  const assert = dep2.default;

  const { routeForSave } = dep6;
  const { readWaypoints } = dep7;

  const day={id:'day1',date:new Date('2026-11-21T00:00:00Z'),minTemperature:null,conditions:null,campsite:null,waterCarryL:null,waterSource:null,distanceKm:null,elevationGainM:null};
  const coords=[[49.20,-122.98],[49.21,-122.97],[49.22,-122.96],[49.23,-122.95]];
  const stops=coords.map(([lat,lng],i)=>({id:`w${i}`,name:`Stop ${i}`,lat,lng,kind:'waypoint',dayId:day.id,elevationM:null}));
  function mappedSegment(from,to,distanceM=2000){return {toId:to.id,geometry:[[from.lat,from.lng],[to.lat,to.lng]],distanceM,source:'openrouteservice',elevationsM:[100,100],ascentM:0,descentM:0}}
  function route(){const p=structuredClone(stops);for(let i=0;i<p.length-1;i++)p[i].trailToNext=mappedSegment(p[i],p[i+1]);return p}

  test('optional stop duration round-trips through existing route JSON, with validation',()=>{
   const p=route();p[0].time='08:00';p[1].stayMinutes=30;
   const saved=routeForSave(p),hydrated=readWaypoints(JSON.parse(JSON.stringify(saved)));
   assert.equal(hydrated[1].stayMinutes,30);
   assert.equal(hydrated[0].time,'08:00');
   assert.throws(()=>routeForSave([{...p[0],stayMinutes:241}]),/duration/);
   assert.equal(readWaypoints([{...p[0],stayMinutes:-5}]).length,0);
  });
}

// route analysis
{
  const test = dep1.default;
  const assert = dep2.default;
  const {computeRouteMetrics, completeDaySummaries} = dep4;

  const xy = [[49.2,-123.2],[49.201,-123.201],[49.202,-123.202],[49.203,-123.203]];
  const day = (i, id) => ({id, name:`Stop ${i}`, kind:"waypoint", lat:xy[i][0], lng:xy[i][1], elevationM:null, dayId:id});
  const routed = (a, b, distanceM=2000) => ({toId:b.id, geometry:[[a.lat,a.lng],[b.lat,b.lng]], elevationsM:[300,400], ascentM:100, descentM:0, distanceM, source:"gpx"});

  test("an inter-day link blocks partial day totals from overwriting saved values",()=>{
    const a=day(0,"day1"), b=day(1,"day1"), c=day(2,"day2"), d=day(3,"day2");
    a.trailToNext=routed(a,b); b.manualToNext=true; c.trailToNext=routed(c,d);
    const data=computeRouteMetrics([a,b,c,d],[{id:"day1"},{id:"day2"}]);
    assert.equal(data.unassignedDaySegments,1);
    assert.equal(data.dayMetrics[0].unresolvedLinks,1);
    assert.equal(data.dayMetrics[1].unresolvedLinks,1);
    assert.equal(data.dayMetrics[0].estimatedMinutes,null);
    assert.deepEqual(completeDaySummaries(data),[]);
  });
  test("gaps and incomplete altitude never persist manufactured climb or time",()=>{
    const a=day(0,"day1"), b=day(1,"day1"); a.manualToNext=true;
    assert.deepEqual(completeDaySummaries(computeRouteMetrics([a,b],[{id:"day1"}])),[]);
    delete a.manualToNext;
    a.trailToNext={...routed(a,b),elevationsM:undefined,ascentM:undefined,descentM:undefined};
    assert.deepEqual(completeDaySummaries(computeRouteMetrics([a,b],[{id:"day1"}])),[]);
  });
}

// route metrics
{
  const test = dep1.default;
  const assert = dep2.default;
  const { computeRouteMetrics } = dep4;

  const a = [49.2, -123.2], b = [49.21, -123.19]; void ([49.22, -123.18]);
  const waypoint = (id, coords, dayId = "day1") => ({id, name:id, lat:coords[0], lng:coords[1], elevationM:null, kind:"waypoint", dayId});

  test("missing provider totals are estimated from complete saved elevation samples", () => {
    const points = [waypoint("a",a),waypoint("b",b)];
    points[0].trailToNext = {toId:"b",geometry:[a,b],elevationsM:[0,250],distanceM:2500,source:"openrouteservice"};
    const data = computeRouteMetrics(points,[{id:"day1"}]);
    assert.equal(data.profileSections.length,1);
    assert.equal(data.elevationSegments,1);
    assert.equal(data.climbedSegments,1);
    assert.equal(data.sampleDerivedSegments,1);
    assert.equal(data.ascentM,250);
    assert.equal(data.descentM,0);
    assert.ok(data.dayMetrics[0].estimatedMinutes > 0);
    assert.equal(data.dayMetrics[0].sampleDerivedSegments,1);
  });
}

// route shaping
{
  const test = dep1.default;
  const assert = dep2.default;

  const {validShapingWaypoints, MAX_ROUTE_SHAPING_WAYPOINTS} = dep11;

  void ([49, -123]);

  const middle = [49.01, -123];

  test('validates bounded shaping coordinates separately from saved stops', () => {
    assert.equal(validShapingWaypoints([middle]), true);
    assert.equal(validShapingWaypoints([]), true);
    assert.equal(validShapingWaypoints(Array(MAX_ROUTE_SHAPING_WAYPOINTS + 1).fill(middle)), false);
    assert.equal(validShapingWaypoints([[92, -123]]), false);
    assert.equal(validShapingWaypoints([[49, NaN]]), false);
    assert.equal(validShapingWaypoints([[49, -123, 17]]), false);
    assert.equal(validShapingWaypoints('fake'), false);
  });
}

// ors optimization
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  

  const {orsCoordinateKey} = require('../lib/ors-request-control.ts');
  const { missingTrailLegs } = require('../lib/route-request-planner.ts');

  const point = (id, lat, lng) => ({ id, name:id, lat, lng, elevationM:null, kind:'waypoint' });
  const line = (from, to) => ({ toId:to.id, source:'openrouteservice', geometry:[[from.lat,from.lng],[to.lat,to.lng]],distanceM:200 });

  test('routing cache keys keep directions, kinds and shaping waypoints separate', () => {
    const a=[49.1,-122.1], b=[49.2,-122.2], via=[49.15,-122.15];
    assert.notEqual(orsCoordinateKey('route',[a,b]),orsCoordinateKey('route',[b,a]));
    assert.notEqual(orsCoordinateKey('route',[a,b]),orsCoordinateKey('route',[a,via,b]));
    assert.notEqual(orsCoordinateKey('route',[a,b]),orsCoordinateKey('snap',[a,b]));
    assert.equal(orsCoordinateKey('route',[a,b]),orsCoordinateKey('route',[a,b]));
  });

  test('valid saved routes do not re-request ORS merely because elevation metadata is missing',()=>{
    const a=point('a',49.1,-122.1),b=point('b',49.101,-122.101),c=point('c',49.102,-122.102);
    a.trailToNext=line(a,b);
    assert.deepEqual(missingTrailLegs([a,b,c]).map(({from})=>from.id),['b']);
    b.trailToNext=line(b,c);
    assert.equal(missingTrailLegs([a,b,c]).length,0);
    b.lat=49.103;
    assert.deepEqual(missingTrailLegs([a,b,c]).map(({from})=>from.id),['a','b']);
    a.manualToNext=true;
    assert.deepEqual(missingTrailLegs([a,b,c]).map(({from})=>from.id),['b']);
  });
}

// overnight handoff
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  
  
  const handoffs=require('../lib/overnight-handoffs.ts');
  const {computeRouteMetrics}=require('../lib/route-metrics.ts');
  const days=[{id:'d1',date:new Date('2027-07-15')},{id:'d2',date:new Date('2027-07-16')},{id:'d3',date:new Date('2027-07-17')}];
  const camp=(id,day,name='Kees and Claire Hut',lat=49.25,lng=-123.15)=>({id,dayId:day,name,kind:'camp',lat,lng,elevationM:null});
  const waypoint=(id,day,lat=49.26,lng=-123.14)=>({...camp(id,day,id,lat,lng),kind:'waypoint'});
  const route=(from,to)=>({toId:to.id,geometry:[[from.lat,from.lng],[to.lat,to.lng]],distanceM:1500,elevationsM:[100,120],ascentM:20,descentM:0,source:'openrouteservice'});

  test('duplicate overnight stops become one waypoint and preserve the following morning departure and outgoing mapped leg',()=>{
   const a=waypoint('a','d1',49.248,-123.152), first=camp('camp-a','d1');
   const duplicate={...camp('camp-b','d2'),time:'08:30',note:'Early morning start'};
   const b=waypoint('b','d2');a.trailToNext=route(a,first);duplicate.trailToNext=route(duplicate,b);
   const {points,replacedIds}=handoffs.consolidateOvernightStops([a,first,duplicate,b],days);
   assert.equal(points.length,3);
   assert.equal(points[1].id,'camp-a');
   assert.equal(replacedIds['camp-b'],'camp-a');
   assert.equal(points[1].nextDayDepartureTime,'08:30');
   assert.equal(points[1].nextDayDepartureNote,'Early morning start');
   assert.equal(points[1].trailToNext.toId,'b');
   const inherited=handoffs.inheritedOvernightForDay(points,days,'d2');
   assert.equal(inherited.point,points[1]);
   assert.equal(inherited.fromDayNumber,1);
   assert.equal(inherited.toDayNumber,2);
   const day2=computeRouteMetrics(points,days).dayMetrics[1];
   assert.equal(day2.segments,1);
   assert.equal(day2.distanceM,1500);
   assert.equal(day2.unresolvedLinks,0);
  });

  test('new trips inherit the end of the preceding day automatically with no additional saved point',()=>{
   const first=camp('hut','d1');const next=waypoint('next','d2');first.trailToNext=route(first,next);
   const points=[first,next];
   assert.equal(handoffs.inheritedOvernightForDay(points,days,'d2').point.id,'hut');
   assert.equal(points.length,2);
   const choices=handoffs.campsiteChoices(points,days).choices;
   assert.equal(choices.length,1);
   assert.equal(choices[0].dayLabel,'Night 1 · Day 1 → Day 2');
  });
}

// route day visibility overnight
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  

  const { isSharedOvernightStop } = require('../lib/shared-overnight-stop.ts');

  const { computeRouteMetrics } = require('../lib/route-metrics.ts');

  
  const point=(id,name,dayId,lat=49.2,lng=-123.2)=>({ id,name,dayId,lat,lng,kind:'camp',elevationM:null });
  function route(a,b,distanceM=1000){ return {toId:b.id,geometry:Array.from({length:5},(_,i)=>[a.lat+(b.lat-a.lat)*i/4,a.lng+(b.lng-a.lng)*i/4]),distanceM,elevationsM:[100,105,110,115,120],ascentM:20,descentM:0,source:'openrouteservice'}; }
  const d1=point('d1','Kees and Claire Hut','day-1');
  const d2=point('d2','Kees and Claire Hut','day-2');
  const earlier=point('earlier','Previous stop','day-1',49.198,-123.202);
  const later=point('later','Next stop','day-2',49.202,-123.198);
  earlier.trailToNext=route(earlier,d1);
  d2.trailToNext=route(d2,later);

  test('intentional loop tracks or route shaping are not silently removed',()=>{
    assert.equal(isSharedOvernightStop({...d1,viaToNext:[[49.21,-123.21]]},d2),false);
    const loop={...d1,trailToNext:{toId:d2.id,geometry:[[d1.lat,d1.lng],[49.204,-123.2],[d2.lat,d2.lng]],distanceM:2200,source:'gpx'}};
    assert.equal(isSharedOvernightStop(loop,d2),false);
    assert.equal(computeRouteMetrics([loop,d2],[{id:'day-1'},{id:'day-2'}]).segments,1);
  });
}

// route hiking autosave
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const Module = require('node:module');
  const ts = require('typescript');
  const root = path.resolve(testDirectory, '..');

  function compileRouteTiming() {
    const filename = path.join(root, 'lib/route-timing-preferences.ts');
    const result = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename, reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    });
    assert.deepEqual((result.diagnostics || []).map(d => ts.flattenDiagnosticMessageText(d.messageText, ' ')), []);
    const mod = new Module(filename);
    mod.filename = filename;
    mod.paths = Module._nodeModulePaths(path.dirname(filename));
    mod.require = (name) => {
      if (name === './route-metrics') return { DEFAULT_HIKING_PACE_KMH: 4 };
      if (name === './itinerary-timing') return { ITINERARY_DEFAULT_BREAKS: {
        style: 'minimal', customMinutesPerHour: 10, lunchMinutes: 0, lunchThresholdMinutes: 240,
      } };
      return require(name);
    };
    mod._compile(result.outputText, filename);
    return mod.exports;
  }
  const timing = compileRouteTiming();
  const sample = { paceKmh: 4.5, breaks: { style: 'custom', customMinutesPerHour: 20, lunchMinutes: 45, lunchThresholdMinutes: 300 } };

  test('legacy builds load defaults and saved preferences round-trip', () => {
    assert.equal(timing.readRouteTimingPreferences(null).paceKmh, 4);
    assert.equal(timing.readRouteTimingPreferences({}).breaks.style, 'minimal');
    assert.deepEqual(timing.readRouteTimingPreferences({ phase6: { water: 1 }, routeTiming: sample }), sample);
  });
}

// route refresh autosave
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const Module = require('node:module');
  const path = require('node:path');
  const ts = require('typescript');
  const ROOT = path.resolve(testDirectory, '..');

  function harness(saveBehavior = async () => {}) {
    const saved = [];
    const hooks = [];
    const timers = new Map();
    const formHandlers = new Map();
    const windowHandlers = new Map();
    const form = {
      fields: new Map([['buildId','trip-1'], ['notes','initial']]),
      checkValidity: () => true,
      addEventListener: (name, fn) => formHandlers.set(name, fn),
      removeEventListener: (name) => formHandlers.delete(name),
      emit: (name) => formHandlers.get(name)?.(),
    };
    class FakeFormData {
      constructor(source) { this.fields = new Map(source?.fields ?? []); }
      entries() { return this.fields.entries(); }
      forEach(fn) { this.fields.forEach((value,key) => fn(value,key)); }
      append(key,value) { this.fields.set(key,value); }
      set(key,value) { this.fields.set(key,value); }
      get(key) { return this.fields.get(key) ?? null; }
    }
    class FakeObserver {
      constructor(cb) { this.cb = cb; observer = { fire: () => this.fire() }; }
      observe() {}
      disconnect() {}
      fire() { this.cb([{type:'attributes'}]); }
    }
    let observer;
    const original = {
      FormData: global.FormData, MutationObserver: global.MutationObserver,
      window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout,
    };
    global.FormData = FakeFormData;
    global.MutationObserver = FakeObserver;
    global.window = {
      addEventListener: (name, fn) => windowHandlers.set(name,fn),
      removeEventListener: (name) => windowHandlers.delete(name),
    };
    global.setTimeout = fn => { const id = Symbol(); timers.set(id,fn); return id; };
    global.clearTimeout = id => { timers.delete(id); };
    const react = {
      useRef: (() => {let n=0; return (initial) => ({current:n++===0?form:initial});})(),
      useEffect: fn => hooks.push(fn),
    };
    const saveStatus = { clearBuildDirty:()=>{},failBuildSave:()=>{},markBuildDirty:()=>{} };
    const originalLoad = Module._load;
    Module._load = function(request, parent, main) {
      if (request === 'react') return react;
      if (request === '@/lib/build-save-status') return saveStatus;
      return originalLoad.call(this,request,parent,main);
    };
    let hook;
    try {
      const source = fs.readFileSync(path.join(ROOT,'lib/use-build-autosave.ts'),'utf8');
      const output = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
      assert.equal(output.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length??0,0);
      const loadedModule = new Module(path.join(ROOT,'lib/use-build-autosave.ts'));
      loadedModule.filename = path.join(ROOT,'lib/use-build-autosave.ts');
      loadedModule.paths = Module._nodeModulePaths(ROOT);
      loadedModule._compile(output.outputText,loadedModule.filename);
      hook = loadedModule.exports.useBuildAutosave({buildId:'trip-1',resource:'logistics',save:async data=>{ saved.push(new Map(data.entries())); await saveBehavior(); }});
    } finally { Module._load = originalLoad; }
    const cleanups = hooks.map(fn => fn()).filter(Boolean);
    return {
      hook,form,saved,timers,
      observe:()=>observer.fire(),
      flush:async()=>{const pending=[...timers.values()];timers.clear();for(const fn of pending) fn();for(let i=0;i<8;i++)await Promise.resolve();},
      cleanup:()=>{for(const fn of cleanups.reverse())fn();for(const [key,val] of Object.entries(original)) global[key]=val;},
    };
  }

  test('hydration/server input-attribute updates do not launch a save or flush on unmount',async()=>{
    const h=harness();
    try {
      h.form.fields.set('notes','server-rendered');h.observe();
      assert.equal(h.timers.size,0);
      assert.equal(h.saved.length,0);
    } finally {h.cleanup();}
    assert.equal(h.saved.length,0);
  });

  test('real user typing still autosaves, without subsequent server refresh echo saves',async()=>{
    const h=harness();
    try {
      h.form.fields.set('notes','typed');h.form.emit('input');
      assert.equal(h.timers.size,1);
      await h.flush();
      assert.equal(h.saved.length,1);
      assert.equal(h.saved[0].get('notes'),'typed');
      h.form.fields.set('notes','new server props');h.observe();
      assert.equal(h.timers.size,0);
      assert.equal(h.saved.length,1);
    } finally {h.cleanup();}
  });

  test('server-prop changes during an in-flight save do not trigger another save',async()=>{
    let release;
    const h=harness(() => new Promise(resolve=>{ release=resolve; }));
    try {
      h.form.fields.set('notes','typed'); h.form.emit('input');
      await h.flush();
      assert.equal(h.saved.length,1);
      // Simulates a server revalidation writing canonical values into the form.
      h.form.fields.set('notes','server-canonical'); h.observe();
      assert.equal(h.timers.size,1);
      release();
      for(let i=0;i<12;i++) await Promise.resolve();
      assert.equal(h.timers.size,0);
      assert.equal(h.saved.length,1);
    } finally {h.cleanup();}
  });

  test('explicit destination-picker confirmation can still autosave hidden field updates',async()=>{
    const h=harness();
    try {
      h.hook.markUserEdit();
      h.form.fields.set('destinationId','new-destination');h.observe();
      assert.equal(h.timers.size,1);
      await h.flush();
      assert.equal(h.saved.length,1);
      assert.equal(h.saved[0].get('destinationId'),'new-destination');
    } finally {h.cleanup();}
  });

  test('manual Save action works without a prior input event',async()=>{
    const h=harness();
    try {
      const data=new FormData();data.set('buildId','trip-1');data.set('notes','manual');
      await h.hook.saveNow(data);
      assert.equal(h.saved.length,1);
      assert.equal(h.saved[0].get('notes'),'manual');
    } finally {h.cleanup();}
  });
}

// terrain compact
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  const { notableTerrainFindings } = require('../lib/terrain-gradient-summary.ts');

  const slope = (direction, dayId, startM, endM, gradePct = 12) => ({
    direction, dayId, startM, endM, gradePct, gainM: Math.abs(endM - startM) * Math.abs(gradePct) / 100,
  });

  test('equal start/end but different day or direction are not incorrectly deduplicated', () => {
    const first=slope('climb','one',0,600);
    const otherDay=slope('climb','two',0,600);
    assert.equal(notableTerrainFindings(first,otherDay,null).length,2);
  });
}
