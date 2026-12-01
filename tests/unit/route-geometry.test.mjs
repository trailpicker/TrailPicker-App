// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "node:fs";
import * as dep4 from "../../lib/ors-request.ts";
import * as dep5 from "../../lib/route-shaping.ts";
import * as dep6 from "../../lib/route-metrics.ts";
import * as dep7 from "../../lib/trail-routing.ts";
const testBaseURL = new URL('../suite.mjs', import.meta.url).href;

// daily itinerary alignment
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep3;

  const component = readFileSync(new URL('../components/builder/TripPlanner/DayStopsItinerary.tsx', testBaseURL), 'utf8');

  const daySection = component.slice(component.indexOf('function DaySection('), component.indexOf('export default function DayStopsItinerary('));

  function position(text) {
    const i = daySection.indexOf(text);
    assert.ok(i >= 0, `Expected: ${text}`);
    return i;
  }

  test('stop controls, day note, day forecast appear in requested order', () => {
    assert.ok(position('<StopItem key={stop.id}') < position('isPlacingHere ? "Cancel" : "Add stop"'));
    assert.ok(position('isPlacingHere ? "Cancel" : "Add stop"') < position('<DayNote day={day}'));
    assert.ok(position('<DayNote day={day}') < position('Day forecast'));
  });
}

// ors request
{
  const test = dep1.default;
  const assert = dep2.default;
  const { buildORSRequest } = dep4;

  const coordinates = [[50.022245, -122.872238], [50.023, -122.871]];

  test("directions uses the HeiGIT URL and accepts GeoJSON (regression for HTTP 406/2007)", () => {
    const request = buildORSRequest("route", coordinates, "test-key", 75);
    assert.equal(request.url, "https://api.heigit.org/openrouteservice/v2/directions/foot-hiking/geojson");
    assert.equal(request.options.method, "POST");
    assert.equal(request.options.headers.Accept, "application/geo+json");
    assert.equal(request.options.headers["Content-Type"], "application/json");
    assert.equal(request.options.headers.Authorization, "test-key");
    assert.deepEqual(JSON.parse(request.options.body), {
      coordinates: [[-122.872238, 50.022245], [-122.871, 50.023]],
      instructions: false,
      elevation: true,
    });
  });

  test("snap retains /json and accepts JSON, with a 75m radius", () => {
    const request = buildORSRequest("snap", [coordinates[0]], "test-key", 75);
    assert.equal(request.url, "https://api.heigit.org/openrouteservice/v2/snap/foot-hiking/json");
    assert.equal(request.options.headers.Accept, "application/json");
    assert.deepEqual(JSON.parse(request.options.body), {
      locations: [[-122.872238, 50.022245]],
      radius: 75,
    });
  });

  test("ORS uses the radius provided by the app, not a hidden constant", () => {
    const request = buildORSRequest("snap", [coordinates[0]], "test-key", 25);
    assert.equal(JSON.parse(request.options.body).radius, 25);
  });
}

// route insertion
{
  // Replaces the earlier test: inserting a route waypoint must NOT create a saved stop.
  const test = dep1.default;
  const assert = dep2.default;

  const { shapingInsertPositions, shapingInsertIndex } = dep5;

  test('insertion points follow path geometry and preserve waypoint order', () => {
    const path = [[49, -123], [49.01, -123], [49.02, -123]];
    const via = [[49.01, -123]];
    const inserts = shapingInsertPositions(path, via);
    assert.equal(inserts.length, 2);
    assert.equal(shapingInsertIndex(path, via, inserts[0]), 0);
    assert.equal(shapingInsertIndex(path, via, inserts[1]), 1);
  });
}

// route metrics
{
  const test = dep1.default;
  const assert = dep2.default;
  const { computeRouteMetrics } = dep6;
  const { parseRouteResponse, validTrailSegment, usableTrailSegment } = dep7;

  const a = [49.2, -123.2], b = [49.21, -123.19], c = [49.22, -123.18];
  const waypoint = (id, coords, dayId = "day1") => ({id, name:id, lat:coords[0], lng:coords[1], elevationM:null, kind:"waypoint", dayId});
  function leg(toId, start, end, distanceM, elevationsM, ascentM = 100, descentM = 25) {
    return {toId,geometry:[start,end],distanceM,elevationsM,ascentM,descentM,source:"openrouteservice"};
  }

  test("full trail metrics combine real ORS distances and ascent, with adjustable pace", () => {
    const points = [waypoint("a",a),waypoint("b",b),waypoint("c",c)];
    points[0].trailToNext = leg("b",a,b,2000,[100,190],120,30);
    points[1].trailToNext = leg("c",b,c,3000,[190,290],180,50);
    const data = computeRouteMetrics(points,[{id:"day1"}], 4);
    assert.equal(data.distanceM,5000);
    assert.equal(data.routedDistanceM,5000);
    assert.equal(data.straightLineDistanceM,0);
    assert.equal(data.ascentM,300);
    assert.equal(data.descentM,80);
    assert.equal(data.estimatedMinutes,105); // 5km /4km/h + 300m/600m/h
    assert.equal(data.dayMetrics[0].estimatedMinutes,105);
    assert.equal(data.profileSections.length,2);
    assert.equal(data.profileSections[0].at(-1).distanceM,2000);
    assert.equal(data.profileSections[1].at(-1).distanceM,5000);
    assert.equal(computeRouteMetrics(points,[],2).estimatedMinutes,180);
  });

  test("manual lines are explicitly lower bounds and cannot create fake ascent or full route estimates", () => {
    const points = [waypoint("a",a),waypoint("b",b),waypoint("c",c, "day2")];
    points[0].trailToNext = leg("b",a,b,2200,[80,110],55,15);
    points[1].manualToNext = true;
    const data = computeRouteMetrics(points,[{id:"day1"},{id:"day2"}]);
    assert.equal(data.routedDistanceM,2200);
    assert.equal(data.unroutedSegments,1);
    assert.ok(data.straightLineDistanceM > 0);
    assert.equal(data.ascentM,null);
    assert.equal(data.estimatedMinutes,null);
    assert.equal(data.knownAscentM,55);
    assert.equal(data.profileSections.length,1);
    assert.equal(data.dayMetrics[0].segments,1);
    assert.equal(data.dayMetrics[1].segments,0);
    assert.equal(data.unassignedDaySegments,1);
  });

  test("legacy trail segments remain usable, but do not claim an elevation profile", () => {
    const points = [waypoint("a",a),waypoint("b",b)];
    points[0].trailToNext = {toId:"b",geometry:[a,b],distanceM:2500,source:"openrouteservice"};
    const data = computeRouteMetrics(points);
    assert.equal(data.routedDistanceM,2500);
    assert.equal(data.elevationSegments,0);
    assert.equal(data.ascentM,null);
    assert.equal(data.routedEstimateMinutes,38); // 2.5km at new default 4 km/h (no ascent data)
  });

  test("bad route elevations are rejected, and a moved stop invalidates cached altitude", () => {
    const old = leg("b",a,b,2300,[150,200]);
    assert.equal(validTrailSegment(old),true);
    assert.equal(validTrailSegment({...old,elevationsM:[150]}),false);
    assert.equal(validTrailSegment({...old,elevationsM:[150,Number.NaN]}),false);
    assert.equal(validTrailSegment({...old,elevationsM:[150,12000]}),false);
    assert.equal(validTrailSegment({...old,ascentM:-1}),false);
    assert.equal(validTrailSegment({...old,descentM:undefined}),false);
    assert.equal(usableTrailSegment({...waypoint("a",a),trailToNext:old},{...waypoint("b",b),lat:50}),null);
  });

  test("3D ORS coordinates and summary are parsed, while 2D ORS routes still work", () => {
    const response = {features:[{geometry:{type:"LineString",coordinates:[
      [a[1],a[0],0],[b[1],b[0],150]
    ]},properties:{summary:{distance:3300,ascent:170,descent:20}}}]};
    const parsed = parseRouteResponse(response,a,b);
    assert.deepEqual(parsed,{geometry:[a,b],distanceM:3300,elevationsM:[0,150],ascentM:170,descentM:20});
    assert.equal(validTrailSegment({toId:"b",...parsed,source:"openrouteservice"}),true);
    const invalidElevation = structuredClone(response);
    invalidElevation.features[0].geometry.coordinates[1][2] = null;
    assert.deepEqual(parseRouteResponse(invalidElevation,a,b),{geometry:[a,b],distanceM:3300});
    const missingSummary = structuredClone(response);
    delete missingSummary.features[0].properties.summary.ascent;
    const partial = parseRouteResponse(missingSummary,a,b);
    assert.deepEqual(partial.elevationsM,[0,150]);
    assert.equal(partial.ascentM,undefined);
  });

  test("simplification keeps matching sampled elevations and both route endpoints", () => {
    const coords = Array.from({length:900},(_,i)=>[a[1] + i / 200000,a[0] + i / 200000,
      100 + Math.sin(i / 30)*200]);
    const response = {features:[{geometry:{type:"LineString",coordinates:coords},properties:{summary:{distance:18000,ascent:1900,descent:1800}}}]};
    const start = [coords[0][1],coords[0][0]], end = [coords.at(-1)[1],coords.at(-1)[0]];
    const result = parseRouteResponse(response,start,end);
    assert.ok(result && result.geometry.length <= 400);
    assert.equal(result.geometry.length,result.elevationsM.length);
    assert.equal(result.elevationsM[0],Number(coords[0][2].toFixed(1)));
    assert.equal(result.elevationsM.at(-1),Number(coords.at(-1)[2].toFixed(1)));
    assert.equal(result.ascentM,1900);
    assert.equal(validTrailSegment({toId:"b",...result,source:"openrouteservice"}),true);
  });

  test("invalid hiking speeds are rejected",()=>{
    assert.throws(()=>computeRouteMetrics([],[],0),RangeError);
    assert.throws(()=>computeRouteMetrics([],[],Number.NaN),RangeError);
    assert.throws(()=>computeRouteMetrics([],[],9),RangeError);
  });

  test("vertical elevation peaks survive simplification of a nearly straight mapped route", () => {
    const coordinates = Array.from({length:900},(_,i)=>[
      -123 + i / 100000,
      49 + i / 100000,
      100 + 700 * Math.max(0, 1 - Math.abs(i-449)/449),
    ]);
    const response = {features:[{geometry:{type:"LineString",coordinates},properties:{summary:{distance:2500,ascent:700,descent:700}}}]};
    const start = [coordinates[0][1],coordinates[0][0]], end = [coordinates.at(-1)[1],coordinates.at(-1)[0]];
    const parsed = parseRouteResponse(response,start,end);
    assert.ok(parsed.elevationsM.length <= 400);
    assert.ok(Math.max(...parsed.elevationsM) > 795, "The summit must not be erased by XY-only decimation");
  });
}

// route shaping
{
  const test = dep1.default;
  const assert = dep2.default;

  const {shapingInsertIndex, shapingInsertPositions} = dep5;

  const from = [49, -123];
  const to = [49.02, -123];
  const middle = [49.01, -123];

  test('places a new insertion control in EACH stretch and correctly orders insertions', () => {
    const path = [from, middle, to];
    const controls = shapingInsertPositions(path, [middle]);
    assert.equal(controls.length, 2);
    assert.ok(controls[0][0] > 49.004 && controls[0][0] < 49.006);
    assert.ok(controls[1][0] > 49.014 && controls[1][0] < 49.016);
    assert.equal(shapingInsertIndex(path, [middle], [49.004, -123]), 0);
    assert.equal(shapingInsertIndex(path, [middle], [49.016, -123]), 1);
  });

  test('follows rendered trail geometry, not a straight-line midpoint', () => {
    const routed = [[0, 0], [0.02, 0], [0.02, 0.01]];
    const [insert] = shapingInsertPositions(routed, []);
    assert.ok(insert[0] > 0.014 && insert[0] < 0.016);
    assert.equal(insert[1], 0);
    assert.deepEqual(shapingInsertPositions([], []), []);
    assert.deepEqual(shapingInsertPositions([[0, 0], [0, 0]], []), []);
  });
}

// trail routing
{
  const test = dep1.default;
  const assert = dep2.default;
  const { validLatLng, metersBetween, parseSnapResponse, parseRouteResponse, usableTrailSegment, validTrailSegment, simplifyTrail } = dep7;

  const a = [49.2801, -123.1207];
  const b = [49.2821, -123.1187];

  test("validates trail coordinates and distance", () => {
    assert.equal(validLatLng(a), true);
    assert.equal(validLatLng([91, 0]), false);
    assert.equal(validLatLng([49, Number.NaN]), false);
    assert.ok(metersBetween(a, b) > 0);
    assert.equal(metersBetween(a, a), 0);
  });

  test("snapping never accepts results outside the configured 75m radius", () => {
    const response = { locations: [{ location: [a[1], a[0]], snapped_distance: 12 }] };
    assert.deepEqual(parseSnapResponse(response), { point: a, distanceM: 12 });
    assert.equal(parseSnapResponse({ locations: [null] }), null);
    assert.equal(parseSnapResponse({ locations: [{ location: [a[1], a[0]], snapped_distance: 150 }] }), null);
  });

  test("valid routing preserves geometry and rejects mismatched endpoints", () => {
    const middle = [49.2813, -123.121];
    const response = { features: [{ geometry: { type: "LineString", coordinates: [a, middle, b].map(([lat, lng]) => [lng, lat]) }, properties: { summary: { distance: 575 } } }] };
    const result = parseRouteResponse(response, a, b);
    assert.deepEqual(result?.geometry, [a, middle, b]);
    assert.equal(result?.distanceM, 575);
    const segment = { toId: "b", geometry: result.geometry, distanceM: 575, source: "openrouteservice" };
    assert.equal(validTrailSegment(segment), true);
    assert.deepEqual(usableTrailSegment({ id: "a", lat: a[0], lng: a[1], trailToNext: segment }, { id: "b", lat: b[0], lng: b[1] }), segment);
    assert.equal(usableTrailSegment({ id: "a", lat: a[0], lng: a[1], trailToNext: segment }, { id: "c", lat: b[0], lng: b[1] }), null);
    assert.equal(usableTrailSegment({ id: "a", lat: 50, lng: a[1], trailToNext: segment }, { id: "b", lat: b[0], lng: b[1] }), null);
    assert.equal(parseRouteResponse(response, [40, 10], b), null);
  });

  test("keeps both route endpoints when simplifying a long track", () => {
    const many = Array.from({ length: 900 }, (_, index) => [49 + index / 10000, -123 + Math.sin(index / 15) / 500]);
    const simplified = simplifyTrail(many, 150);
    assert.ok(simplified.length <= 150);
    assert.deepEqual(simplified[0], many[0]);
    assert.deepEqual(simplified[simplified.length - 1], many[many.length - 1]);
  });
}

// itinerary schedule anchors
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const ts = require('typescript');

  // Exercise the actual schedule engine, isolating only its imported route,
  // daylight and break services. This permits the small patch to be tested
  // without a full Next.js installation.
  const source = fs.readFileSync(path.join(testDirectory, '../lib/itinerary-timing.ts'), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    reportDiagnostics: true,
  });
  assert.deepEqual(compiled.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error), []);
  const parseClock = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value || '') ? Number(value.slice(0, 2))*60+Number(value.slice(3)) : null;
  const clockLabel = total => {
    const m = ((total%1440)+1440)%1440;
    return `${Math.floor(m/60)%12||12}:${String(m%60).padStart(2,'0')} ${m>=720?'PM':'AM'}${total>=1440?' (+1d)':''}`;
  };
  const mocks = {
    'tz-lookup': () => 'America/Vancouver',
    './overnight-handoffs': {consolidateOvernightStops:points=>({points,replacedIds:{}}),inheritedOvernightForDay:()=>null},
    './route-metrics': {
      computeRouteMetrics: ([prev, next]) => ({
        routedSegments: prev.trailToNext?.toId === next.id ? 1 : 0,
        estimatedMinutes: 60, routedEstimateMinutes: 60,
      }),
    },
    './route-analysis-insights': {
      parseClock, clockLabel,
      approximateDaylight: () => null,
      estimateBreaks: moving => moving === null ? null : ({shortMinutes:0,lunchMinutes:0,totalMinutes:0}),
    },
  };
  const exportsHolder = {exports:{}};
  new Function('module','exports','require',compiled.outputText)(
    exportsHolder, exportsHolder.exports,
    name => { if (!(name in mocks)) throw new Error(`Unexpected import: ${name}`); return mocks[name]; },
  );
  const {calculateDayItinerary,itineraryTimingIssues,ITINERARY_DEFAULT_BREAKS} = exportsHolder.exports;
  const day={id:'d1', date:new Date('2026-11-21T00:00:00Z')};
  function route(times=['08:00',null,null,null]) {
    const points=times.map((time,i)=>({id:`s${i}`,dayId:'d1',name:`Stop ${i}`,lat:49+i*.01,lng:-123,kind:'waypoint',time}));
    for(let i=0;i<points.length-1;i++) points[i].trailToNext={toId:points[i+1].id};
    return points;
  }
  const run=points=>calculateDayItinerary(points,day,4,{...ITINERARY_DEFAULT_BREAKS,lunchMinutes:0});

  test('no intermediate schedule: predictions propagate from first departure',()=>{
    assert.deepEqual(run(route()).stops.map(s=>s.arrivalMinutes),[480,540,600,660]);
  });
  test('later scheduled arrival delays downstream ETAs by the waiting period',()=>{
    const pts=route(['08:00','10:30',null,null]);
    const got=run(pts);
    assert.deepEqual(got.stops.map(s=>s.arrivalMinutes),[480,540,690,750]);
    assert.equal(got.stops[1].scheduledMinutes,630);
    assert.equal(pts[1].time,'10:30');
  });
  test('earlier schedule never makes a predicted route leg faster',()=>{
    const pts=route(['08:00','08:15',null,null]);
    const got=run(pts);
    assert.deepEqual(got.stops.map(s=>s.arrivalMinutes),[480,540,600,660]);
    assert.equal(got.stops[1].delayMinutes,45);
    assert.ok(itineraryTimingIssues(got,'Day 1').some(i=>i.category==='schedule'));
  });
  test('stop duration applies after the later of schedule and ETA, not to the arrival itself',()=>{
    const pts=route(['08:00','10:30',null,null]);
    pts[1].stayMinutes=20;
    const got=run(pts);
    assert.deepEqual(got.stops.map(s=>s.arrivalMinutes),[480,540,710,770]);
  });
  test('an unmapped leg breaks the ETA chain; a later scheduled stop can re-anchor it',()=>{
    const pts=route(['08:00',null,'13:00',null]);
    delete pts[1].trailToNext;
    const got=run(pts);
    assert.deepEqual(got.stops.map(s=>s.arrivalMinutes),[480,540,null,840]);
    assert.equal(got.stops[2].scheduledMinutes,780);
  });
  test('overnight scheduled arrival uses the following day when the route reaches it near midnight',()=>{
    const pts=route(['22:00','00:20',null,null]);
    const got=run(pts);
    assert.deepEqual(got.stops.map(s=>s.arrivalMinutes),[1320,1380,1520,1580]);
    assert.equal(got.stops[1].scheduledMinutes,1460);
    assert.equal(got.stops[1].delayMinutes,0);
    assert.equal(pts[1].time,'00:20');
  });
  test('a late-evening commitment before a post-midnight ETA stays on the previous day',()=>{
    const pts=route(['23:30','23:50',null,null]);
    const got=run(pts);
    assert.equal(got.stops[1].arrivalMinutes,1470);
    assert.equal(got.stops[1].scheduledMinutes,1430);
    assert.equal(got.stops[1].delayMinutes,40);
    assert.equal(got.stops[2].arrivalMinutes,1530);
  });
  test('a too-early same-day schedule is not accidentally advanced to the next morning',()=>{
    const pts=route(['20:00','09:00',null,null]);
    const got=run(pts);
    assert.equal(got.stops[1].scheduledMinutes,540);
    assert.equal(got.stops[1].delayMinutes,720);
    assert.equal(got.stops[2].arrivalMinutes,1320);
  });
  test('first stop departure stays a departure and ignores stop duration',()=>{
    const pts=route();pts[0].stayMinutes=50;
    assert.equal(run(pts).stops[1].arrivalMinutes,540);
  });
}

// itinerary warning polish
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const ts = require('typescript');

  const root = path.resolve(testDirectory, '..');
  const source = fs.readFileSync(path.join(root, 'lib/itinerary-timing.ts'), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.equal(output.diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0);
  const imported = {exports:{}};
  function clockLabel(total) {
    const minute = ((total % 1440) + 1440) % 1440;
    const hr = Math.floor(minute / 60);
    return `${hr % 12 || 12}:${String(minute % 60).padStart(2,'0')} ${hr < 12 ? 'AM' : 'PM'}${total >= 1440 ? ' (+1d)' : ''}`;
  }
  const mockRequire = name => name === './route-analysis-insights'
    ? { clockLabel }
    : {};
  new Function('module','exports','require',output.outputText)(imported, imported.exports, mockRequire);
  const {itineraryTimingIssues, ITINERARY_SCHEDULE_TOLERANCE_MINUTES, ITINERARY_SCHEDULE_WARNING_MINUTES} = imported.exports;
  const item = (minutes) => ({
    dayId:'day1',
    stops:[
      {id:'start',name:'Trailhead',scheduledMinutes:480,arrivalMinutes:480,delayMinutes:0},
      {id:'view',name:'Viewpoint Beach',scheduledMinutes:600,arrivalMinutes:600+minutes,delayMinutes:minutes},
    ],
    solar:null,
  });
  const scheduleIssue = minutes => itineraryTimingIssues(item(minutes),'Day 1').find(issue => issue.category==='schedule');

  test('15-minute tolerance: 3, 6 and 15 minutes are not warnings',()=>{
    assert.equal(ITINERARY_SCHEDULE_TOLERANCE_MINUTES,15);
    for(const minutes of [0,3,6,15]) assert.equal(scheduleIssue(minutes),undefined,`${minutes}-minute difference`);
  });
  test('16–30 minutes is a subdued scheduling advisory',()=>{
    for(const minutes of [16,20,30]) {
      const issue=scheduleIssue(minutes);
      assert.ok(issue);
      assert.equal(issue.severity,'info');
      assert.equal(issue.title,'Tight arrival schedule');
    }
  });
  test('31+ minutes creates a warning with distinct compact and compatibility text',()=>{
    assert.equal(ITINERARY_SCHEDULE_WARNING_MINUTES,30);
    for(const minutes of [31,83]) {
      const issue=scheduleIssue(minutes);
      assert.ok(issue);
      assert.equal(issue.severity,'warning');
      assert.equal(issue.title,'Scheduled arrival may be too early');
      assert.equal(issue.id,'itinerary-late-day1-view');
      assert.match(issue.inlineMessage,/^Scheduled 10:00 AM · Est\. \d{1,2}:\d{2} AM \(\d+ min later\)$/);
      assert.match(issue.message,/Day 1: Viewpoint Beach · Scheduled/);
      assert.ok(!issue.inlineMessage.includes('Viewpoint Beach'));
    }
  });
  test('sunset warning remains a warning, with a compact inline form',()=>{
    const day={...item(83),solar:{sunriseMinutes:450,sunsetMinutes:17*60+33,zone:'America/Vancouver'}};
    day.stops[1].arrivalMinutes=22*60+28;
    const issues=itineraryTimingIssues(day,'Day 1');
    const issue=issues.find(x=>x.id==='itinerary-sunset-day1');
    assert.ok(issue);
    assert.equal(issue.severity,'warning');
    assert.equal(issue.title,'Arrival after sunset');
    assert.equal(issue.inlineMessage,'Est. 10:28 PM · Sunset 5:33 PM');
    assert.match(issue.message,/Day 1: Viewpoint Beach/);
  });
  test('overnight estimate retains +1d formatting; no clock-time arithmetic changed',()=>{
    const day={...item(0),solar:{sunriseMinutes:450,sunsetMinutes:17*60+33,zone:'America/Vancouver'}};
    day.stops[1].arrivalMinutes=1442;
    const sunset=itineraryTimingIssues(day,'Day 1').find(x=>x.category==='daylight'&&x.severity==='warning');
    assert.equal(sunset.inlineMessage,'Est. 12:02 AM (+1d) · Sunset 5:33 PM');
  });
}

// ors optimization
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  

  const {retryAfterSeconds, createOrsResultCache, createOrsTrafficController, OrsCooldownError, OrsQueueFullError} = require('../lib/ors-request-control.ts');
  const { missingTrailLegs } = require('../lib/route-request-planner.ts');

  const point = (id, lat, lng) => ({ id, name:id, lat, lng, elevationM:null, kind:'waypoint' });
  const line = (from, to) => ({ toId:to.id, source:'openrouteservice', geometry:[[from.lat,from.lng],[to.lat,to.lng]],distanceM:200 });

  test('positive, negative and concurrent ORS requests share bounded cache results', async () => {
    let now=0, calls=0;
    const cache=createOrsResultCache({maxEntries:2,successTtlMs:100,missingTtlMs:10,now:()=>now});
    let release;
    const work=()=>{calls++;return new Promise(resolve=>{release=resolve;});};
    const p1=cache.getOrLoad('A',work),p2=cache.getOrLoad('A',work);
    assert.equal(calls,1);
    release({ok:true});
    assert.deepEqual(await Promise.all([p1,p2]),[{ok:true},{ok:true}]);
    assert.deepEqual(await cache.getOrLoad('A',()=>{throw new Error('should not load')}),{ok:true});
    await cache.getOrLoad('B',async()=>null);
    assert.equal(await cache.getOrLoad('B',async()=>{throw new Error('negative hit')}),null);
    now=11;
    await cache.getOrLoad('B',async()=>{calls++;return {ok:false}});
    assert.equal(calls,2);
    await cache.getOrLoad('C',async()=>1);
    assert.equal(cache.size(),2);
    now=150;
    await cache.getOrLoad('B',async()=>2);
    assert.equal(await cache.getOrLoad('B',async()=>{throw new Error('after refresh')}),2);
  });

  test('failed provider calls are not cached',async()=>{
    const cache=createOrsResultCache();
    let calls=0;
    await assert.rejects(cache.getOrLoad('a',async()=>{calls++;throw new Error('429')}));
    await cache.getOrLoad('a',async()=>{calls++;return 2});
    assert.equal(calls,2);
  });

  test('serial ORS controller spaces calls and stops its queue after rate limiting',async()=>{
    let now=0;
    const traffic=createOrsTrafficController({intervalMs:1600, now:()=>now, sleep:async(ms)=>{now+=ms;}});
    const starts=[];
    const one=traffic.schedule(async()=>{starts.push(now);return 'one'});
    const two=traffic.schedule(async()=>{starts.push(now);traffic.cooldown(90);return 'two'});
    const three=traffic.schedule(async()=>{starts.push(now);return 'three'});
    assert.equal(await one,'one');
    assert.equal(await two,'two');
    assert.deepEqual(starts,[0,1600]);
    await assert.rejects(three,e=>e instanceof OrsCooldownError && e.retryAfterSeconds===90);
    assert.equal(traffic.remainingCooldownSeconds(),90);
    now+=90000;
    assert.equal(await traffic.schedule(async()=>{starts.push(now);return 'resumed'}),'resumed');
    assert.equal(starts.length,3);
  });

  test('queue capacity rejects excess work without executing it',async()=>{
    let release;
    const gate=new Promise(resolve=>release=resolve);
    const traffic=createOrsTrafficController({queueLimit:1,intervalMs:0});
    const first=traffic.schedule(()=>gate);
    await assert.rejects(traffic.schedule(async()=>2), OrsQueueFullError);
    release(1);
    assert.equal(await first,1);
  });

  test('moving one stop in a long route only invalidates its two adjacent legs', () => {
    const points=Array.from({length:12},(_,index)=>point(`p${index}`,49+index*0.001,-122-index*0.001));
    for(let i=0;i<points.length-1;i++) points[i].trailToNext=line(points[i],points[i+1]);
    assert.equal(missingTrailLegs(points).length,0);
    points[5]={...points[5],lat:points[5].lat+0.002,trailToNext:undefined};
    assert.deepEqual(missingTrailLegs(points).map(({from})=>from.id),['p4','p5']);
  });

  test('Retry-After accepts seconds and dates but rejects dangerous values',()=>{
    assert.equal(retryAfterSeconds('42',0),42);
    assert.equal(retryAfterSeconds('Thu, 01 Jan 1970 00:00:30 GMT',0),30);
    assert.equal(retryAfterSeconds('99999',0),3600);
    assert.equal(retryAfterSeconds('invalid',0),90);
  });
}

// overnight handoff
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  
  
  const handoffs=require('../lib/overnight-handoffs.ts');

  const days=[{id:'d1',date:new Date('2027-07-15')},{id:'d2',date:new Date('2027-07-16')},{id:'d3',date:new Date('2027-07-17')}];
  const camp=(id,day,name='Kees and Claire Hut',lat=49.25,lng=-123.15)=>({id,dayId:day,name,kind:'camp',lat,lng,elevationM:null});
  const waypoint=(id,day,lat=49.26,lng=-123.14)=>({...camp(id,day,id,lat,lng),kind:'waypoint'});

  test('different explicitly placed next-day trailheads override inherited overnight',()=>{
   const first=camp('hut','d1');const trail={...waypoint('shuttle-trailhead','d2'),kind:'trailhead'};
   assert.equal(handoffs.inheritedOvernightForDay([first,trail],days,'d2'),null);
  });

  test('do not merge different campsites, nonconsecutive days, shaped loops, or multiple nights at same site',()=>{
   const first=camp('hut1','d1');
   const other=camp('hut2','d2','Another campground',49.3,-123.1);
   assert.equal(handoffs.consolidateOvernightStops([first,other],days).points.length,2);
   const skip=camp('hut3','d3');
   assert.equal(handoffs.consolidateOvernightStops([first,skip],days).points.length,2);
   const via={...first,viaToNext:[[49.251,-123.151]]};
   assert.equal(handoffs.consolidateOvernightStops([via,camp('dup','d2')],days).points.length,2);
   const twoNights=[first,camp('dup','d2'),camp('third','d3')];
   const result=handoffs.consolidateOvernightStops(twoNights,days);
   assert.equal(result.points.length,2); // Night 1 handoff only; the second night is a real overnight.
  });
}

// route day visibility overnight
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  

  const { isSharedOvernightStop } = require('../lib/shared-overnight-stop.ts');
  const { missingTrailLegs } = require('../lib/route-request-planner.ts');
  const { computeRouteMetrics } = require('../lib/route-metrics.ts');
  const { buildRouteExplorer } = require('../lib/route-explorer.ts');
  const { routeLegStyle } = require('../lib/route-leg-style.ts');
  const point=(id,name,dayId,lat=49.2,lng=-123.2)=>({ id,name,dayId,lat,lng,kind:'camp',elevationM:null });
  function route(a,b,distanceM=1000){ return {toId:b.id,geometry:Array.from({length:5},(_,i)=>[a.lat+(b.lat-a.lat)*i/4,a.lng+(b.lng-a.lng)*i/4]),distanceM,elevationsM:[100,105,110,115,120],ascentM:20,descentM:0,source:'openrouteservice'}; }
  const d1=point('d1','Kees and Claire Hut','day-1');
  const d2=point('d2','Kees and Claire Hut','day-2');
  const earlier=point('earlier','Previous stop','day-1',49.198,-123.202);
  const later=point('later','Next stop','day-2',49.202,-123.198);
  earlier.trailToNext=route(earlier,d1);
  d2.trailToNext=route(d2,later);

  test('same overnight campsite across consecutive days generates no fictitious route leg or warning',()=>{
    const points=[earlier,d1,d2,later];
    assert.ok(isSharedOvernightStop(d1,d2));
    assert.deepEqual(missingTrailLegs(points),[]);
    const metrics=computeRouteMetrics(points,[{id:'day-1'},{id:'day-2'}]);
    assert.equal(metrics.segments,2);
    assert.equal(metrics.unroutedSegments,0);
    assert.equal(metrics.unassignedDaySegments,0);
    assert.equal(metrics.dayMetrics[0].segments,1);
    assert.equal(metrics.dayMetrics[1].segments,1);
    assert.equal(metrics.distanceM,2000);
    assert.ok(metrics.estimatedMinutes !== null);
    const explorer=buildRouteExplorer(points);
    assert.equal(explorer.distanceM,metrics.distanceM);
    assert.equal(explorer.stopDistances[d1.id],explorer.stopDistances[d2.id]);
    assert.equal(explorer.sections.length,2);
  });

  test('small coordinate differences are allowed for same named overnight sites, not distant sites',()=>{
    const nearby=point('d2','  kees & claire hut  ','day-2',49.20007,-123.20007);
    assert.ok(isSharedOvernightStop(d1,nearby));
    assert.equal(isSharedOvernightStop(d1,point('different','Unrelated name','day-2',49.20007,-123.20007)),false);
    assert.equal(isSharedOvernightStop(d1,point('far','Kees and Claire Hut','day-2',49.21,-123.2)),false);
    assert.equal(isSharedOvernightStop(d1,point('same day','Kees and Claire Hut','day-1')),false);
    assert.equal(isSharedOvernightStop(d1,point('no day','Kees and Claire Hut',null)),false);
    assert.ok(isSharedOvernightStop(d1,point('identical pin','Other label','day-2')));
  });

  test('genuinely different leg after a shared overnight belongs to the next day, with ORS still required',()=>{
    const far=point('far','Other campsite','day-2',49.21,-123.19);
    assert.equal(isSharedOvernightStop(d1,far),false);
    assert.equal(computeRouteMetrics([d1,far],[{id:'day-1'},{id:'day-2'}]).unassignedDaySegments,0);
    assert.equal(computeRouteMetrics([d1,far],[{id:'day-1'},{id:'day-2'}]).dayMetrics[1].segments,1);
    assert.equal(computeRouteMetrics([d1,far],[{id:'day-1'},{id:'day-2'}]).unroutedSegments,1);
    assert.equal(missingTrailLegs([d1,far]).length,1);
  });

  test('route dimming follows expanded panels, not the last clicked stop',()=>{
    const base={mapped:true,editing:true,startDayId:'day-2',endDayId:'day-2',activeDayId:'day-1'};
    assert.ok(routeLegStyle({...base,expandedDayIds:['day-2']}).opacity>.9);
    assert.ok(routeLegStyle({...base,expandedDayIds:['day-1']}).opacity<.3);
    assert.ok(routeLegStyle({...base,expandedDayIds:[]}).opacity>.9);
    assert.equal(routeLegStyle({...base,expandedDayIds:[]}).weight,6); // editing mode uses full weight
    assert.equal(routeLegStyle({...base,editing:false,expandedDayIds:[]}).weight,5);
    assert.ok(routeLegStyle({...base,editing:false,expandedDayIds:['day-1','day-2']}).opacity>.8);
    assert.ok(routeLegStyle({...base,mapped:false,expandedDayIds:['day-1']}).opacity<.3);
    assert.equal(routeLegStyle({...base,mapped:false,expandedDayIds:[]}).dashArray,'6 8');
  });

  test('mixed-day segment shows when both owning panels are expanded',()=>{
    const b={mapped:true,editing:false,startDayId:'day-1',endDayId:'day-2'};
    assert.ok(routeLegStyle({...b,expandedDayIds:['day-1','day-2']}).opacity>.8);
    assert.ok(routeLegStyle({...b,expandedDayIds:['day-1']}).opacity<.3);
  });
}

// route edit visibility
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  

  
  const { routeLegStyle } = require('../lib/route-leg-style.ts');

  test('mapped route is solid green and fully visible in edit mode even with a different day selected', () => {
    const style = routeLegStyle({ mapped:true, editing:true, activeDayId:'day-1', startDayId:'day-2', endDayId:'day-2' });
    assert.equal(style.color, '#166534');
    assert.equal(style.dashArray, undefined);
    assert.equal(style.weight, 6);
    assert.ok(style.opacity >= 0.95);
  });

  test('mapped route remains solid green while editing with no selected day', () => {
    const style = routeLegStyle({ mapped:true, editing:true });
    assert.equal(style.color, '#166534');
    assert.equal(style.dashArray, undefined);
    assert.ok(style.opacity >= 0.95);
  });

  test('unrouted connections stay visibly dashed amber, not misrepresented as mapped trails', () => {
    for (const activeDayId of ['day-1', null]) {
      const style = routeLegStyle({ mapped:false, editing:true, activeDayId, startDayId:'day-2', endDayId:'day-2' });
      assert.equal(style.color, '#d97706');
      assert.equal(style.dashArray, '6 8');
      assert.equal(style.weight, 4);
      assert.ok(style.opacity >= 0.95);
    }
  });

  test('view mode preserves original day highlighting and route color/styling', () => {
    const start = { activeDayId:'day-1', startDayId:'day-2', endDayId:'day-2', editing:false };
    assert.deepEqual(routeLegStyle({ ...start, mapped:true }), { color:'#166534', dashArray:undefined, weight:5, opacity:0.19 });
    assert.deepEqual(routeLegStyle({ ...start, mapped:false }), { color:'#d97706', weight:3, dashArray:'6 8', opacity:0.18 });
    assert.deepEqual(routeLegStyle({ mapped:true, editing:false, activeDayId:'day-1', startDayId:'day-1', endDayId:'day-1' }), { color:'#166534',dashArray:undefined, weight:6, opacity:0.9 });
    assert.deepEqual(routeLegStyle({ mapped:false, editing:false, activeDayId:null }), { color:'#d97706',weight:3,dashArray:'6 8',opacity:0.8 });
  });
}

// route explorer workspace
{
  const require = suiteRequire;
  const test = require("node:test");
  const assert = require("node:assert/strict");

  
  const { buildRouteExplorer, locationAtDistance, gradeAtDistance } = require("../lib/route-explorer.ts");
  const { computeRouteMetrics } = require("../lib/route-metrics.ts");

  const fixture = (id, dayId, lat, lng, kind = "waypoint") => ({ id, name:id, dayId, lat, lng, kind, elevationM:null });
  function segment(start, end, distanceM, elevationsM) {
    return { toId:end.id, source:"gpx", distanceM,
      geometry:Array.from({length:elevationsM.length}, (_, i) => {
        const t=i/(elevationsM.length-1);
        return [start.lat+(end.lat-start.lat)*t, start.lng+(end.lng-start.lng)*t];
      }), elevationsM };
  }

  test("map cursor follows precisely the elevation profile measured location", () => {
    const a=fixture("a","one",49.2,-123.2);
    const b=fixture("b","one",49.203,-123.203,"camp");
    a.trailToNext=segment(a,b,900,[600,625,675,700]);
    const route=buildRouteExplorer([a,b]);
    const metrics=computeRouteMetrics([a,b],[{id:"one"}]);
    assert.equal(route.distanceM,metrics.distanceM);
    assert.equal(route.sections.length,1);
    assert.equal(route.sections[0].dayId,metrics.profileDayIds[0]);
    const cursor=locationAtDistance(route,450);
    assert.ok(cursor);
    assert.ok(cursor.lat > a.lat && cursor.lat < b.lat);
    assert.ok(cursor.lng < a.lng && cursor.lng > b.lng);
    assert.ok(Math.abs(cursor.elevationM-650)<0.01);
    assert.ok(gradeAtDistance(route,450)>0);
    assert.equal(route.stopDistances[b.id],900);
  });

  test("a day crossover and a manual link never become a continuous elevation profile", () => {
    const a=fixture("a","one",49.2,-123.2);
    const b=fixture("b","one",49.203,-123.203);
    const c=fixture("c","two",49.204,-123.204);
    const d=fixture("d","two",49.207,-123.207);
    a.trailToNext=segment(a,b,900,[600,625,675,700]);
    b.manualToNext=true;
    c.trailToNext=segment(c,d,900,[700,725,750,800]);
    const route=buildRouteExplorer([a,b,c,d]);
    assert.equal(route.sections.length,2);
    assert.deepEqual(route.sections.map(s=>s.dayId),["one","two"]);
    const gap=(route.stopDistances[b.id]+route.stopDistances[c.id])/2;
    assert.equal(locationAtDistance(route,gap),null);
    assert.equal(gradeAtDistance(route,gap),null);
    assert.ok(locationAtDistance(route,route.stopDistances[c.id]+450));
  });

  test("sparse >400m windows cannot create fake chart lines or map locations", () => {
    const a=fixture("a","one",49.2,-123.2);
    const b=fixture("b","one",49.205,-123.205);
    a.trailToNext=segment(a,b,1200,[600,850]);
    const route=buildRouteExplorer([a,b]);
    assert.equal(route.sections.length,0);
    assert.equal(locationAtDistance(route,600),null);
  });
}

// route fit visible area
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  

  
  const fit = require('../lib/route-visible-fit.ts');

  const map = { left: 0, top: 50, right: 900, bottom: 750 };
  const drawer = height => ({ left: 0, right: 900, bottom: 750, top: 750 - height });

  test('closed drawer leaves Fit Route padding unchanged', () => {
    assert.equal(fit.coveredMapBottomPx(map, null), 0);
    assert.deepEqual(fit.routeFitPadding(0), { padding: [44, 44] });
  });

  test('open profile is excluded from the fitted route viewport', () => {
    assert.equal(fit.coveredMapBottomPx(map, drawer(247)), 247);
    assert.deepEqual(fit.routeFitPadding(247), {
      paddingTopLeft: [44, 44],
      paddingBottomRight: [44, 291],
    });
  });

  test('uses the actual on-screen dock height rather than assumed 30% height', () => {
    for (const actualHeight of [185, 247, 410, 530]) {
      const measured = fit.coveredMapBottomPx(map, drawer(actualHeight));
      assert.equal(measured, actualHeight);
      assert.equal(fit.routeFitPadding(measured).paddingBottomRight[1], 44 + actualHeight);
    }
  });

  test('only overlapping bottom dock space is reserved', () => {
    assert.equal(fit.coveredMapBottomPx(map, { left: 901, right: 1200, top: 500, bottom: 750 }), 0);
    assert.equal(fit.coveredMapBottomPx(map, { left: 0, right: 900, top: 200, bottom: 400 }), 0);
    assert.equal(fit.coveredMapBottomPx(map, { left: 0, right: 900, top: 520, bottom: 900 }), 230);
    assert.equal(fit.coveredMapBottomPx(map, { left: 0, right: 900, top: 20, bottom: 900 }), 700);
  });
}

// route marker clustering
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  

  const { displayStops, clusterProjectedStops, spiderfyOffsets } = require('../lib/route-marker-clustering.ts');
  const point = (id, day, kind='camp', name='Shared Camp', lat=49.2, lng=-123.2) => ({id,dayId:day,kind,name,lat,lng,elevationM:null});

  test('shared overnight campsite is one visual marker but both day records remain selectable', () => {
    const points = [point('day1','d1'),point('day2','d2')];
    const groups = displayStops(points);
    assert.equal(groups.length, 1);
    assert.deepEqual(groups[0].members.map(member=>member.point.id), ['day1','day2']);
    assert.deepEqual(groups[0].members.map(member=>member.order), [1,2]);
    assert.equal(points.length,2);
  });

  test('do not collapse unlike resources, distant campsites, or genuine hiking loops',()=>{
    const camp=point('a','d1');
    const water=point('b','d2','water');
    assert.equal(displayStops([camp,water]).length,2);
    assert.equal(displayStops([camp,point('far','d2','camp','Shared Camp',49.3,-123.2)]).length,2);
    const hikingLoop={...camp,viaToNext:[[49.22,-123.22]]};
    assert.equal(displayStops([hikingLoop,point('d2','d2')]).length,2);
  });

  test('two different day markers too close at a given zoom cluster together',()=>{
    const result = clusterProjectedStops([{key:'a',x:100,y:100},{key:'b',x:119,y:117},{key:'c',x:400,y:400}],39);
    assert.equal(result.length,2);
    assert.deepEqual(result[0].keys,['a','b']);
    assert.equal(result[0].x,109.5);
    assert.equal(result[0].y,108.5);
    assert.deepEqual(result[1].keys,['c']);
  });

  test('pixel radius changes clustering naturally as the map zoom level changes',()=>{
    const large=[{key:'a',x:0,y:0},{key:'b',x:30,y:0}];
    const small=[{key:'a',x:0,y:0},{key:'b',x:60,y:0}];
    assert.equal(clusterProjectedStops(large).length,1);
    assert.equal(clusterProjectedStops(small).length,2);
  });

  test('neighboring points cluster across arbitrary grid boundaries but not into one long chain',()=>{
    const grouped=clusterProjectedStops([{key:'left',x:0,y:0},{key:'center',x:35,y:0},{key:'right',x:70,y:0}],39);
    assert.equal(grouped.length,2);
    assert.deepEqual(grouped[0].keys,['left','center']);
    assert.deepEqual(grouped[1].keys,['right']);
    const acrossBoundary=clusterProjectedStops([{key:'a',x:38,y:38},{key:'b',x:41,y:41}],39);
    assert.equal(acrossBoundary.length,1);
  });

  test('spiderfied offsets are distinct and keep temporary pins away from the cluster center',()=>{
    const offsets = spiderfyOffsets(32);
    assert.equal(new Set(offsets.map(pos=>pos.join(','))).size,offsets.length);
    assert.ok(offsets.every(([x,y])=>Math.hypot(x,y)>=40));
  });
}

// route marker sizing
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const ts = require('typescript');
  const root = path.resolve(testDirectory, '..');
  void (fs.readFileSync(path.join(root, 'components/builder/TripPlanner/RouteMapInner.tsx'), 'utf8'));
  const source = fs.readFileSync(path.join(root, 'lib/waypoint-map.ts'), 'utf8');

  function renderedMarker(kind, selected, size) {
    const fragment = source.slice(source.indexOf('export function waypointMarkerHtml('));
    const js = ts.transpileModule(fragment, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
    const render = vm.runInNewContext(`${js.replace(/export\s*\{[^}]+\};?/g, '')}\nwaypointMarkerHtml`, {
      waypointType: () => ({ color: '#166534', path: 'M5 21V3' }),
      exports: {},
    });
    return render(kind, 2, selected, size);
  }

  test('actual icon graphics and order badge scale with marker dimensions', () => {
    const waypoint = renderedMarker('waypoint', false, 32);
    const resource = renderedMarker('camp', false, 34);
    const selected = renderedMarker('camp', true, 38);
    assert.match(waypoint, /width:32px;height:32px/);
    assert.match(waypoint, /width="20" height="20"/);
    assert.match(resource, /width:34px;height:34px/);
    assert.match(resource, /width="22" height="22"/);
    assert.match(selected, /width:38px;height:38px/);
    assert.match(selected, /width="24" height="24"/);
    assert.match(selected, /min-width:17px;height:17px/);
    assert.match(selected, /font:700 10px var\(--font-geist-sans, system-ui\), sans-serif/);
  });
}

// stop time picker
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const ts = require('typescript');

  const root = path.resolve(testDirectory, '..');
  const file = path.join(root, 'components/builder/TripPlanner/StopTimePicker.tsx');

  const source = fs.readFileSync(file, 'utf8');

  // Exercise the component's real conversion helpers without requiring a DOM.
  const start = source.indexOf('function parseTime(');
  const end = source.indexOf('export default function StopTimePicker(');
  assert.ok(start > 0 && end > start, 'Could not locate time conversion helpers');
  const helpers = source.slice(start, end) + '\nmodule.exports = {parseTime, timeLabel, timeValue};';
  const {outputText, diagnostics} = ts.transpileModule(helpers, {
    fileName: 'time-functions.ts',
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    reportDiagnostics: true,
  });
  assert.equal(diagnostics.length, 0, 'Time conversion helpers should parse');
  const sandbox = {module: {exports: {}}};
  vm.runInNewContext(outputText, sandbox);
  const {parseTime, timeLabel, timeValue} = sandbox.module.exports;

  test('custom picker converts all valid 24-hour values losslessly', () => {
    for (let hours=0; hours<24; hours++) for(let minutes=0; minutes<60; minutes++) {
      const raw = `${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}`;
      assert.equal(timeValue(parseTime(raw)), raw);
    }
    assert.equal(timeLabel(parseTime('00:00')), '12:00 AM');
    assert.equal(timeLabel(parseTime('12:00')), '12:00 PM');
    assert.equal(timeLabel(parseTime('22:26')), '10:26 PM');
    assert.equal(timeLabel(parseTime('23:59')), '11:59 PM');
  });

  test('empty and malformed stop times stay unset', () => {
    for (const val of [null, undefined, '', '24:00', '01:60', '9:30', '25:61', 'text']) {
      assert.equal(parseTime(val), null);
    }
  });
}


