// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "node:fs";


const testBaseURL = new URL('../suite.mjs', import.meta.url).href;

// daily itinerary alignment
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep3;

  const component = readFileSync(new URL('../components/builder/TripPlanner/DayStopsItinerary.tsx', testBaseURL), 'utf8');
  const dayNote = component.slice(component.indexOf('function DayNote('), component.indexOf('const DAY_SUBHEADING_MAX'));
  const daySection = component.slice(component.indexOf('function DaySection('), component.indexOf('export default function DayStopsItinerary('));

  function position(text) {
    const i = daySection.indexOf(text);
    assert.ok(i >= 0, `Expected: ${text}`);
    return i;
  }

  test('note editing and forecast expansion still function', () => {
    assert.match(dayNote, /await updateTripDayNote\(data\)/);
    assert.match(dayNote, /\{hasNote \? "Edit note" : "Add note"\}/);
    assert.match(daySection, /aria-expanded=\{forecastOpen\}/);
    assert.match(daySection, /aria-controls=\{`day-forecast-\$\{day\.id\}`\}/);
    assert.match(daySection, /setForecastOpen\(\(value\) => !value\)/);
    assert.match(daySection, /<WeatherPanel/);
  });

  test('horizontal rules separating day note, forecast, and next day are absent', () => {
    assert.doesNotMatch(dayNote, /border-t/);
    const controls = daySection.slice(position('<DayNote day={day}'), daySection.indexOf('</article>'));
    assert.doesNotMatch(controls, /border-t/);
    assert.doesNotMatch(component, /index > 0 \? "border-t/);
    assert.doesNotMatch(component, /divide-y divide-gray/);
  });

  test('section gaps remain balanced and unassigned stops remain separated by whitespace', () => {
    assert.match(daySection, /index === 0 \? "pt-1" : "pt-4"/);
    assert.match(daySection, /rounded-lg pb-4/);
    assert.match(component, /<section className="mt-5 rounded-xl border border-amber-200 bg-amber-50\/40 p-4" aria-label="Unassigned route stops"/);
  });
}

// daily itinerary layout
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep3;

  const componentFile = new URL('../components/builder/TripPlanner/DayStopsItinerary.tsx', testBaseURL);
  const component = readFileSync(componentFile, 'utf8');
  const daySection = component.slice(component.indexOf('function DaySection('), component.indexOf('export default function DayStopsItinerary('));

  function position(text) {
    const index = daySection.indexOf(text);
    assert.ok(index >= 0, `Expected DaySection to contain: ${text}`);
    return index;
  }

  test('daily controls render in order: stops, Add stop, Day note, Day forecast', () => {
    assert.ok(position('<StopItem key={stop.id}') < position('isPlacingHere ? "Cancel" : "Add stop"'));
    assert.ok(position('isPlacingHere ? "Cancel" : "Add stop"') < position('<DayNote day={day}'));
    assert.ok(position('<DayNote day={day}') < position('Day forecast\n'));
  });

  test('Add stop remains an editable stop action, separate from day note and forecast', () => {
    assert.match(daySection, /!route\.readOnly\s*&&\s*\(\s*<div className="mt-3">/);
    assert.match(daySection, /route\.startAddingToDay\(day\.id, kind\)/);
    assert.match(daySection, /<WaypointSearch near=\{route\.near\}/);
    assert.match(daySection, /<DayNote day=\{day\} buildId=\{buildId\} readOnly=\{route\.readOnly\}/);
  });

  test('forecast uses an accessible expandable row and the same WeatherPanel', () => {
    assert.match(daySection, /aria-expanded=\{forecastOpen\}/);
    assert.match(daySection, /aria-controls=\{`day-forecast-\$\{day\.id\}`\}/);
    assert.match(daySection, /setForecastOpen\(\(value\) => !value\)/);
    assert.match(daySection, /\{forecastOpen && \(\s*<div id=\{`day-forecast-\$\{day\.id\}`\}/);
    assert.match(daySection, /<WeatherPanel/);
  });

  test('days use whitespace instead of obsolete divider lines, with a distinct Unassigned section', () => {
    assert.doesNotMatch(component, /className="divide-y divide-gray-200/);
    assert.doesNotMatch(component, /index > 0 \? "border-t border-gray-200" : ""/);
    assert.match(component, /\{unassigned\.length > 0 && \(\s*<section className="mt-5 rounded-xl border border-amber-200 bg-amber-50\/40 p-4"/);
  });
}

// route analysis ui
{
  const test = dep1.default;const assert = dep2.default;const { readFileSync } = dep3;
  const source=readFileSync(new URL('../components/builder/TripPlanner/RouteElevationPanel.tsx',testBaseURL),'utf8');
  const daily=readFileSync(new URL('../components/builder/TripPlanner/DayStopsItinerary.tsx',testBaseURL),'utf8');
  test('gradient colors now belong to the map profile; analysis shows notable terrain',()=>{
   const dock=readFileSync(new URL('../components/builder/TripPlanner/RouteProfileDock.tsx',testBaseURL),'utf8');
   assert.match(source,/id="route-notable-terrain"/);
   assert.match(source,/Notable climbs & descents/);
   assert.match(source,/terrainFindings\.map/);
   assert.doesNotMatch(source,/<GradientBar|Gradient distribution/);
   assert.match(dock,/buildTerrainStrokes/);
   assert.match(dock,/Elevation profile display mode/);
  });
  test('time and terrain stay in Route Analysis; day-by-day schedule is not duplicated',()=>{
   assert.match(source,/aria-label="Hiking time and breaks"/);
   assert.doesNotMatch(source,/aria-label="Daily hiking analysis"/);
   assert.match(source,/routeIssues\.length > 0/);
   assert.match(daily,/calculateDayItinerary/);
   assert.match(daily,/Day forecast/);
  });
  test('pace and breaks control the time model; itinerary schedules use those settings',()=>{
   for(const item of ['Advanced pace','Break duration','Classic Naismith','Swiss Alpine Club'])assert.ok(source.includes(item));
   assert.match(source,/routeAnalysisScope\(metrics, activeDayId, breaks\)/);
   assert.match(readFileSync(new URL('../lib/route-analysis-scope.ts',testBaseURL),'utf8'),/estimateBreaks/);
   assert.match(daily,/route\.breakSettings/);
  });
}

// route insertion
{
  // Replaces the earlier test: inserting a route waypoint must NOT create a saved stop.
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep3;

  test('shaping controls are distinct from saved stops', () => {
    const route = readFileSync(new URL('../components/builder/TripPlanner/TripRoute.tsx', testBaseURL), 'utf8');
    const map = readFileSync(new URL('../components/builder/TripPlanner/RouteMapInner.tsx', testBaseURL), 'utf8');
    assert.match(route, /function insertShapingWaypoint\(/);
    assert.doesNotMatch(route, /function insertStop\(/);
    assert.match(map, /\{onMoveVia && via\.map\(/);
  });
}

// route profile visual
{
  const test = dep1.default;
  const assert = dep2.default;
  
  const { readFileSync } = dep3;

  test('Route Analysis remains separate from map profile and itinerary daylight timing', () => {
    const source = readFileSync(new URL('../components/builder/TripPlanner/RouteElevationPanel.tsx',testBaseURL),'utf8');
    const dock = readFileSync(new URL('../components/builder/TripPlanner/RouteProfileDock.tsx',testBaseURL),'utf8');
    assert.match(dock, /preserveProfileExtrema/);
    assert.match(dock, /focusedRange/);
    assert.match(dock, /Map-linked elevation profile/);
    assert.match(source, /aria-label="Hiking time and breaks"/);
    assert.doesNotMatch(source, /Daylight planning reserve/);
    assert.doesNotMatch(source, /function GradientChart\(/);
  });
}

// route shaping
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep3;
  

  const contents = (file) => readFileSync(new URL(`../${file}`, testBaseURL), 'utf8');
  void ([49, -123]);
  void ([49.02, -123]);

  test('shaping waypoint controls only render when editing, unlike saved stop markers', () => {
    const map = contents('components/builder/TripPlanner/RouteMapInner.tsx');
    const route = contents('components/builder/TripPlanner/TripRoute.tsx');
    assert.match(route, /onMoveVia=\{canEdit && !pending \? moveShapingWaypoint : undefined\}/);
    assert.match(route, /onInsert=\{canEdit && !pending && !placing && snappingCount === 0 \? insertShapingWaypoint : undefined\}/);
    assert.match(map, /\{onMoveVia && via\.map\(/);
    assert.match(map, /shapingWaypointIcon/);
    assert.match(map, /<StopMarkerLayer points=\{points\}/);
    assert.match(route, /return \{ \.\.\.point, viaToNext, trailToNext: undefined \}/);
    assert.doesNotMatch(route, /function insertStop\(/);
  });

  test('persists shaping coordinates as segment metadata; routing request uses intermediates', () => {
    const model = contents('lib/trip-planner.ts');
    const serializer = contents('lib/waypoint-map.ts');
    const server = contents('app/api/trails/route/route.ts');
    const client = contents('components/builder/TripPlanner/TripRoute.tsx');
    assert.match(model, /viaToNext\?: LatLng\[\]/);
    assert.match(model, /validShapingWaypoints\(p\.viaToNext\)/);
    assert.match(serializer, /viaToNext: point\.viaToNext\.map\(/);
    assert.match(contents('lib/trail-routing-server.ts'), /validShapingWaypoints\(body.via\)/);
    assert.match(server, /\[body\.from!, \.\.\.\(body\.via \?\? \[\]\), body\.to!\]/);
    assert.match(client, /via: from\.viaToNext \?\? \[\]/);
    assert.match(client, /form\.set\("waypoints", JSON\.stringify\(route\)\)/);
  });
}

// add stop selector
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.resolve(testDirectory, '..');
  const itinerary = fs.readFileSync(path.join(root, 'components/builder/TripPlanner/DayStopsItinerary.tsx'), 'utf8');
  const picker = fs.readFileSync(path.join(root, 'components/ui/Select.tsx'), 'utf8');

  test('add-stop uses the shared picker with existing waypoint types and icons', () => {
    assert.match(itinerary, /<StopSelectPicker\s+label="Type of stop to add"\s+hideLabel\s+value=\{kind\}/);
    assert.match(itinerary, /options=\{WAYPOINT_TYPES\.map\(\(type\) => \(\{/);
    assert.match(itinerary, /<WaypointIcon kind=\{type\.kind\} className="h-4 w-4"/);
    assert.match(itinerary, /color: type\.color/);
    assert.doesNotMatch(itinerary, /id=\{`stop-kind-\$\{day\.id\}`\}/);
  });

  test('chosen kind still drives existing add-stop workflow', () => {
    assert.match(itinerary, /onChange=\{\(nextKind\) => setKind\(nextKind as Waypoint\["kind"\]\)\}/);
    assert.match(itinerary, /route\.startAddingToDay\(day\.id, kind\)/);
    assert.match(itinerary, /route\.stopAdding\(\)/);
    assert.match(itinerary, /\{isPlacingHere \? "Cancel" : "Add stop"\}/);
  });

  test('shared picker supports keyboard focus, selection and overlay', () => {
    assert.match(picker, /aria-haspopup="listbox"/);
    assert.match(picker, /createPortal\(/);
    assert.match(picker, /onChange\(option\.value\)/);
    assert.match(picker, /hideLabel/);
  });
}

// gpx toolbar
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');
  const read = path => readFileSync(resolve(testDirectory, '..', path), 'utf8');
  const toolbar = read('components/builder/BuildDataTools.tsx');
  const route = read('components/builder/TripPlanner/TripRoute.tsx');
  const analysis = read('components/builder/TripPlanner/RouteAnalysisSection.tsx');
  const page = read('app/build/[id]/page.tsx');
  const bar = read('components/builder/ShareBar.tsx');
  const bridge = read('lib/gpx-toolbar-events.ts');

  test('global Import/Export buttons expose separate JSON and GPX menu actions', () => {
    assert.match(toolbar, /aria-haspopup="menu"/);
    assert.match(toolbar, /role="menu"/);
    assert.match(toolbar, /Build data \(JSON\)/);
    assert.match(toolbar, /GPX route/);
    assert.match(toolbar, /onClick=\{\(\) => startGpxAction\(action\)\}/);
    assert.match(toolbar, /open\("import"\)/);
    assert.match(toolbar, /open\("export"\)/);
    assert.match(toolbar, /outside/);
    assert.match(toolbar, /event\.key === "Escape"/);
    assert.match(bar, /<BuildDataTools/);
    assert.match(page, /activeTab=\{activeTab\}/);
    assert.match(page, /gpxDays=\{build\.days\.map/);
    assert.match(page, /overflow-visible rounded-2xl/);
  });

  test('GPX import retains size validation, preview, day assignment, replacement confirmation and Save route', () => {
    assert.match(toolbar, /importGpx\(await file\.text\(\), gpxDayId \|\| null\)/);
    assert.match(toolbar, /GPX_MAX_BYTES/);
    assert.match(toolbar, /Assign imported track to a day/);
    assert.match(toolbar, /gpxPreview\.trackPoints/);
    assert.match(toolbar, /gpxPreview\.hasCompleteElevation/);
    assert.match(toolbar, /window\.confirm/);
    assert.match(toolbar, /will not be stored until you click Save route/);
    assert.match(toolbar, /window\.dispatchEvent\(new CustomEvent\(GPX_TOOLBAR_IMPORT/);
    assert.match(route, /const accepted = replaceFromGpxRef\.current\(detail\.points\)/);
    assert.match(route, /setEditing\(true\)/);
    assert.match(route, /function save\(target\?: RouteModeTarget\)/);
  });

  test('Export GPX downloads the current working route, including draft changes', () => {
    assert.match(toolbar, /window\.dispatchEvent\(new CustomEvent\(GPX_TOOLBAR_EXPORT/);
    assert.match(route, /exportGpx\(points, buildName\)/);
    assert.match(route, /link\.download = "trailpicker-route\.gpx"/);
    assert.match(route, /points\.length < 2/);
    assert.match(bridge, /GPX_TOOLBAR_EXPORT/);
    assert.doesNotMatch(toolbar, /getBuildExport\(buildId\)[\s\S]*\.gpx"/);
  });

  test('GPX options from gear tab transition to Trip Planner via ready/ping handshake', () => {
    assert.match(toolbar, /sessionStorage\.setItem\(pendingGpxKey, action\)/);
    assert.match(toolbar, /router\.push\(`\/build\/\$\{encodeURIComponent\(buildId\)\}\?tab=trip`\)/);
    assert.match(toolbar, /sessionStorage\.removeItem\(pendingGpxKey\)/);
    assert.match(toolbar, /GPX_TOOLBAR_READY/);
    assert.match(toolbar, /GPX_TOOLBAR_PING/);
    assert.match(route, /window\.addEventListener\(GPX_TOOLBAR_PING, ready\)/);
    assert.match(route, /window\.addEventListener\(GPX_TOOLBAR_IMPORT, importRequested\)/);
    assert.match(route, /window\.addEventListener\(GPX_TOOLBAR_EXPORT, exportRequested\)/);
  });

  test('Route Analysis no longer hosts duplicate GPX controls or accordion', () => {
    assert.match(analysis, /<RouteElevationPanel/);
    assert.doesNotMatch(analysis, /GPX files & route tools|Import GPX|Export GPX|Download GPX|toolsOpen/);
    assert.doesNotMatch(analysis, /importGpx|exportGpx|<input[^>]*type="file"/);
    assert.doesNotMatch(route, /onImport=\{replaceFromGpx\}/);
    assert.match(route, /onSave=\{\(\)=>save\(\)\}/);
  });
}

// hiking time compact
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');
  const source = readFileSync(resolve(testDirectory, '../components/builder/TripPlanner/RouteElevationPanel.tsx'), 'utf8');
  const scope = readFileSync(resolve(testDirectory, '../lib/route-analysis-scope.ts'), 'utf8');

  test('hiking summary is primary, partial coverage is explicit, and underlying time arithmetic is unchanged', () => {
    for(const item of ['Hiking time', 'Moving time unavailable',
      'moving', 'breaks', 'Partial estimate', 'Only estimable route sections', 'totalBreakText', 'totalMinutes']) {
       assert.ok(source.toLowerCase().includes(item.toLowerCase()),`missing ${item}`);
    }
    assert.match(source, /const totalMinutes = movingMinutes !== null && breakEstimate !== null \? movingMinutes \+ breakEstimate : null/);
    assert.match(scope, /metrics.dayMetrics.length/);
    assert.match(scope, /const movingMinutes = day/);
    assert.match(scope, /const breakMinutes = day/);
    assert.match(source, /routeTimeComplete/);
  });

  test('pace, breaks, Tobler model are shared with itinerary, not a second timing dashboard',()=>{
   for(const item of ['Hiking pace','level-trail speed','Break duration','Advanced pace',
      'customMinutesPerHour','Classic Naismith','Swiss Alpine Club']) assert.ok(source.includes(item),`missing ${item}`);
   assert.match(scope, /estimateBreaks\(dayMoving\[index\], breaks\)/);
   assert.doesNotMatch(source, /Plan your hiking days|Daylight planning reserve|Compare with a completed hike/);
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
  void (imported.exports);
  

  test('stop UI shows compact messages and only colors significant ETA differences amber',()=>{
    const ui=fs.readFileSync(path.join(root,'components/builder/TripPlanner/DayStopsItinerary.tsx'),'utf8');
    const compiled=ts.transpileModule(ui,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true});
    assert.equal(compiled.diagnostics.filter(item=>item.category===ts.DiagnosticCategory.Error).length,0);
    assert.match(ui,/warning\.inlineMessage \?\? warning\.message/);
    assert.match(ui,/timing\.delayMinutes\) > ITINERARY_SCHEDULE_WARNING_MINUTES/);
    assert.doesNotMatch(ui,/delayMinutes > 5/);
  });
}

// ors optimization
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  
  const root = path.resolve(testDirectory, '..');

  void (require('../lib/route-request-planner.ts'));

  

  test('route endpoints enforce access before using shared cache and propagate Retry-After',()=>{
    for (const f of ['app/api/trails/route/route.ts','app/api/trails/snap/route.ts']) {
      const code=fs.readFileSync(path.join(root,f),'utf8');
      assert.ok(code.indexOf('trailRoutingRequest(request,') < code.indexOf('orsResultCache.getOrLoad('));
      assert.match(code,/Retry-After/);
      assert.match(code,/error\.status === 422/);
    }
    const server=fs.readFileSync(path.join(root,'lib/trail-routing-server.ts'),'utf8');
    assert.match(server,/orsTraffic\.schedule\(async/);
    assert.match(server,/orsTraffic\.cooldown\(seconds\)/);
    const client=fs.readFileSync(path.join(root,'components/builder/TripPlanner/TripRoute.tsx'),'utf8');
    assert.match(client,/const missing = missingTrailLegs\(points\)/);
    assert.match(client,/if \(response\.status === 429\)/);
    assert.match(client,/break; \/\/ Do NOT send the other pending segments/);
  });
}

// overnight handoff
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');
  const path=require('node:path');

  

  

  

  test('booking editor uses the selected stop or trip-wide context and overnight stops retain inherited departures',()=>{
   const manager=fs.readFileSync(path.join(testDirectory,'../components/builder/TripPlanner/PermitReservationManager.tsx'),'utf8');
   const information=fs.readFileSync(path.join(testDirectory,'../components/builder/TripPlanner/TripInformation.tsx'),'utf8');
   const itinerary=fs.readFileSync(path.join(testDirectory,'../components/builder/TripPlanner/DayStopsItinerary.tsx'),'utf8');
   assert.match(manager,/waypointId:stop\?\.id\?\?""/);
   assert.match(manager,/stop\?\.name\?\?"Trip-wide"/);
   assert.doesNotMatch(information,/Previous notes \(preserved\)/);
   assert.match(itinerary,/inherited=\{handoff\}/);
   assert.doesNotMatch(itinerary,/function InheritedOvernightStart/);
   assert.match(itinerary,/nextDayDepartureTime/);
  });
}

// overnight itinerary ui
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const dir = path.resolve(testDirectory, '..');
  const source = path => fs.readFileSync(require('node:path').join(dir, path), 'utf8');
  const itinerary = source('components/builder/TripPlanner/DayStopsItinerary.tsx');
  const route = source('components/builder/TripPlanner/TripRoute.tsx');
  const manager = source('components/builder/TripPlanner/PermitReservationManager.tsx');

  test('v093 shared start renders through the same StopItem component, with no warning card or duplicate map link', () => {
    assert.match(itinerary, /<StopItem key=\{`inherited-/);
    assert.match(itinerary, /inherited=\{handoff\}/);
    assert.doesNotMatch(itinerary, /function InheritedOvernightStart/);
    assert.doesNotMatch(itinerary, /Show on map|One campsite, linked to both days|Edit shared campsite\s*<\/button>/);
    assert.match(itinerary, /Start · Shared with Day/);
    assert.match(itinerary, /<WaypointIcon kind=\{point.kind\}/);
  });

  test('clicking inherited stop focuses its original waypoint on the next day', () => {
    assert.match(itinerary, /onClick=\{\(\) => inherited \? route\.selectOvernightStart\(point, inherited\.toDayId\) : route\.selectStop\(point\)\}/);
    assert.match(route, /selectOvernightStart:\(point,nextDayId\)=>select\(point,nextDayId\)/);
    assert.match(route, /function select\(point: Waypoint, dayOverride\?: string\)/);
    assert.match(route, /setFocus\(\(previous\) => \(\{/);
  });

  test('next morning departure fields live in edit mode and stay separate from original arrival time', () => {
    assert.match(itinerary, /formattedTime\(inherited \? point\.nextDayDepartureTime : point\.time\)/);
    assert.match(itinerary, /\{editing && \(inherited \? \(/);
    assert.match(itinerary, /onChange=\{value => route\.updateStop\(point\.id, \{ nextDayDepartureTime: value \}\)\}/);
    assert.match(itinerary, /nextDayDepartureNote/);
    assert.doesNotMatch(itinerary, /Next morning departure \(optional\)[\s\S]*Edit shared campsite\s*<\/button>/);
  });

  test('campsite booking derives its context from the selected stop rather than a separate link picker',()=>{
    assert.match(manager,/stop\?\.kind==="camp"\?"campsite":"other"/);
    assert.match(manager,/stop\?\.kind==="camp"\?stop\.name:""/);
    assert.match(manager,/r\.entry\.waypointId===stop\.id/);
    assert.match(manager,/ctx\.open\(stop,r\)/);
    assert.doesNotMatch(manager,/Itinerary campground|Clear link|Manual \/ not mapped/);
  });
}

// route analysis and unassigned day
{
  const require = suiteRequire;
  
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const fs = require("node:fs");
  const path = require("node:path");

  const root = path.resolve(testDirectory, "..");
  const read = (name) => fs.readFileSync(path.join(root, "components/builder/TripPlanner", name), "utf8");
  const panel = read("RouteElevationPanel.tsx");
  const itinerary = read("DayStopsItinerary.tsx");
  const picker = fs.readFileSync(path.join(root, "components/ui/Select.tsx"), "utf8");

  test("hiking time fallback uses a declared, derived break value", () => {
    assert.match(panel, /const totalBreakText = movingMinutes !== null && breakEstimate !== null \? duration\(breakEstimate\) : "Unavailable"/);
    assert.match(panel, /totalBreakText !== "Unavailable" \? ` · \$\{totalBreakText\} breaks` : ""/);
    assert.match(panel, /const totalMinutes = movingMinutes !== null && breakEstimate !== null \? movingMinutes \+ breakEstimate : null/);
    assert.match(panel, /timeBarTotal > 0 && <div/);
    assert.match(panel, />Hiking settings<\/span>/);
  });

  test("unassigned stops use the shared custom dropdown, never native select", () => {
    const unassigned = itinerary.split('aria-label="Unassigned route stops"')[1]?.split("</ol>")[0];
    assert.ok(unassigned, "unassigned stop list exists");
    assert.doesNotMatch(unassigned, /<select\b|<option\b/);
    assert.match(unassigned, /<StopSelectPicker/);
    assert.match(unassigned, /placeholder="Assign day"/);
    assert.match(unassigned, /variant="action"/);
    assert.match(unassigned, /disabled=\{route\.pending\}/);
    assert.match(unassigned, /onChange=\{\(dayId\) => \{ if \(dayId\) route\.assignStop\(stop\.id, dayId\); \}\}/);
    assert.match(unassigned, /timeZone: "UTC"/);
    assert.match(unassigned, /!route\.readOnly && orderedDays\.length > 0/);
  });

  test("action variant remains enabled except when actually disabled", () => {
    assert.match(picker, /variant\?: "default" \| "action"/);
    assert.match(picker, /placeholder\?: string/);
    assert.match(picker, /selected\?\.label \?\? placeholder/);
    assert.match(picker, /variant === "action"/);
    assert.match(picker, /border-green-200 bg-green-50/);
    assert.match(picker, /hover:border-green-400 hover:bg-green-100/);
    assert.match(picker, /disabled=\{disabled\}/);
    assert.match(picker, /createPortal\(/);
    assert.match(picker, /role="listbox"/);
    assert.match(picker, /role="option"/);
    for (const key of ["ArrowDown", "ArrowUp", "Home", "End", "Escape", "Tab"])
      assert.ok(picker.includes(`"${key}"`), `keyboard navigation must support ${key}`);
  });
}

// route analysis layout
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');
  const root = resolve(testDirectory, '..');
  const section = readFileSync(resolve(root, 'components/builder/TripPlanner/RouteAnalysisSection.tsx'), 'utf8');
  const terrain = readFileSync(resolve(root, 'components/builder/TripPlanner/RouteElevationPanel.tsx'), 'utf8');

  test('the route analysis header has only the custom day selector, without an Analysis scope label or wrapper card', () => {
    assert.match(section, /<StopSelectPicker label="Filter route analysis by day" hideLabel variant="analysis"/);
    assert.match(section, /value=\{scopeDayId \?\? ""\}/);
    assert.doesNotMatch(section, />Analysis scope<\/span>/);
    assert.doesNotMatch(section, /rounded-xl border border-green-200 bg-green-50\/70 px-3 py-2 shadow-sm/);
    assert.ok(section.indexOf('StopSelectPicker label="Filter route analysis by day"') < section.indexOf('<RouteElevationPanel'));
  });

  test('terrain methodology has no dividing border above its toggle', () => {
    const className = terrain.match(/<details id="route-terrain-method" className="([^"]+)"/);
    assert.ok(className, 'terrain methodology details present');
    assert.doesNotMatch(className[1], /\bborder-(?:t|top)\b/);
    assert.match(className[1], /\bmt-4\b/);
    assert.match(terrain, /How terrain sections are identified/);
  });
}

// route analysis open layout
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const {readFileSync}=require('node:fs');
  const {resolve}=require('node:path');
  const source=readFileSync(resolve(testDirectory,'../components/builder/TripPlanner/RouteElevationPanel.tsx'),'utf8');
  const itinerary=readFileSync(resolve(testDirectory,'../components/builder/TripPlanner/DayStopsItinerary.tsx'),'utf8');

  test('estimates stay visible while pace and break settings can collapse',()=>{
   assert.match(source,/useState\(true\)/);
   assert.match(source,/Show settings/);
   assert.match(source, /route-hiking-time-heading/);
   assert.ok(source.indexOf('route-hiking-time-heading')<source.indexOf('{settingsOpen && <section'));
   for(const label of ['Hiking pace','Break duration','Advanced settings'])assert.ok(source.includes(label));
   assert.match(source,/onBreaksChange\(prev/);
  });
  test('itinerary owns stop scheduling and daylight; gradient stays visible and map-linked',()=>{
   assert.match(itinerary,/calculateDayItinerary\(/);
   assert.match(itinerary,/Departure time \(optional\)/);
   assert.match(itinerary,/Sunrise/);assert.match(itinerary,/daylight=\{forecastSolar\}/);
   assert.match(source,/id="route-notable-terrain"/);
   assert.match(source,/terrainFindings\.map/);
   assert.doesNotMatch(source,/<GradientBar/);
   assert.match(source,/onInspect=\{onInspectTerrain\}/);
  });
}

// route analysis time breakdown
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');

  const source = readFileSync(resolve(testDirectory, '../components/builder/TripPlanner/RouteElevationPanel.tsx'), 'utf8');

  test('time bar uses existing moving and break estimates, not a new timing model', () => {
    assert.match(source, /const totalMinutes = movingMinutes !== null && breakEstimate !== null \? movingMinutes \+ breakEstimate : null/);
    assert.match(source, /const timeBarTotal = totalMinutes !== null && totalMinutes > 0 \? totalMinutes : 0/);
    assert.match(source, /const movingShare = timeBarTotal > 0 \? Math\.max\(0, movingMinutes \?\? 0\) \/ timeBarTotal \* 100 : 0/);
    assert.match(source, /const breakShare = timeBarTotal > 0 \? Math\.max\(0, breakEstimate \?\? 0\) \/ timeBarTotal \* 100 : 0/);
    assert.match(source, /timeBarTotal > 0 && <div/);
    assert.ok(source.includes('aria-label={`${duration(movingMinutes!)} moving, ${duration(breakEstimate!)} breaks`}'));
    assert.match(source, /style=\{\{ width: `\$\{movingShare\}%` \}\}/);
    assert.match(source, /style=\{\{ width: `\$\{breakShare\}%` \}\}/);
    assert.match(source, /breakShare > 0 &&/);
  });

  test('hiking results stay in the left card and settings remain optional', () => {
    const hiking = source.indexOf('>Hiking time</h3>');
    const estimate = source.indexOf('text-4xl font-bold tracking-tight');
    const bar = source.indexOf('aria-label="Hiking time breakdown"');
    const settings = source.indexOf('id="route-analysis-settings"');
    assert.ok(hiking >= 0 && hiking < estimate && estimate < bar && bar < settings);
    assert.match(source, /Show settings/);
    assert.match(source, /aria-label="Close hiking settings"/);
  });

  test('settings remain functional while gradient visualization moves into the map profile', () => {
    for (const item of ['Hiking pace', 'Break duration', 'Advanced settings', 'How time is calculated & compared', 'Notable climbs & descents']) {
      assert.ok(source.includes(item), `${item} should remain visible in the source`);
    }
    assert.match(source, /onPaceChange\(option.pace\)/);
    assert.match(source, /onBreaksChange\(prev =>/);
    assert.match(source, /terrainFindings\.map/);
    assert.doesNotMatch(source, /<GradientBar/);
  });
}

// route analysis unified filter
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');
  
  const root = resolve(testDirectory, '..');
  const read = path => readFileSync(resolve(root,path), 'utf8');
  void (require('../lib/route-analysis-scope.ts'));
  void ({ style:'normal', customMinutesPerHour:10, lunchMinutes:0, lunchThresholdMinutes:240 });

  

  test('Route Analysis uses one prominent custom day picker above hiking & terrain, no mountain icons or outer terrain card',()=>{
   const section=read('components/builder/TripPlanner/RouteAnalysisSection.tsx');
   const panel=read('components/builder/TripPlanner/RouteElevationPanel.tsx');
   const picker=read('components/ui/Select.tsx');
   assert.doesNotMatch(section,/<Mountain\b/);
   assert.doesNotMatch(panel,/<Mountain\b/);
   assert.match(section,/variant="analysis"/);
   assert.doesNotMatch(section,/>Analysis scope<\/span>/);
   assert.match(section,/label="Filter route analysis by day"/);
   assert.match(section,/value=\{scopeDayId \?\? ""\}/);
   assert.ok(section.indexOf('Analysis scope') < section.indexOf('<RouteElevationPanel'));
   assert.doesNotMatch(panel,/Notable terrain day|<select aria-label="Notable terrain day"/);
   assert.match(panel,/id="route-notable-terrain" className="scroll-mt-24 pt-1"/);
   assert.doesNotMatch(panel,/id="route-notable-terrain" className="[^"]*rounded-xl/);
   assert.match(panel,/routeAnalysisScope\(metrics, activeDayId, breaks\)/);
   assert.match(panel,/km\(scope.distanceM\)/);
   assert.match(panel,/scope.knownAscentM/);
   assert.match(panel,/scope.knownDescentM/);
   assert.match(panel,/scope.dayId/);
   assert.match(picker,/variant\?: "default" \| "action" \| "analysis"/);
   assert.match(picker,/role="listbox"/);
  });
}

// route analysis weather
{
  const require = suiteRequire;
  const test=require('node:test');const assert=require('node:assert/strict');const {readFileSync}=require('node:fs');const {resolve}=require('node:path');
  const source=readFileSync(resolve(testDirectory,'../components/builder/TripPlanner/RouteElevationPanel.tsx'),'utf8');
  const route=readFileSync(resolve(testDirectory,'../components/builder/TripPlanner/TripRoute.tsx'),'utf8');
  const itinerary=readFileSync(resolve(testDirectory,'../components/builder/TripPlanner/DayStopsItinerary.tsx'),'utf8');

  test('pace and breaks remain primary, collapsible controls',()=>{
   for(const label of ['Hiking pace','Break duration','Advanced settings','Classic Naismith','Swiss Alpine Club'])assert.ok(source.includes(label));
   assert.match(source,/settingsOpen/);
   assert.match(route,/breakSettings/);
   assert.match(itinerary,/route\.breakSettings/);
  });
  test('terrain overview and leading sustained climb visible by default',()=>{
   assert.match(source,/id="route-notable-terrain"/);
   assert.match(source,/terrainFindings\.map/);
   assert.match(source,/id="route-terrain-method"/);
   assert.doesNotMatch(source,/<GradientBar/);
  });
  test('timing only depends on route estimates, while solar is part of day forecast',()=>{
   assert.match(readFileSync(resolve(testDirectory,'../lib/route-analysis-scope.ts'),'utf8'),/metrics\.unassignedDaySegments === 0/);
   assert.match(source,/totalMinutes = movingMinutes !== null && breakEstimate !== null \? movingMinutes \+ breakEstimate : null/);
   assert.match(itinerary,/sunriseMinutes=\{dayTiming\.solar\?\.sunriseMinutes/);
   assert.match(itinerary,/daylight=\{forecastSolar\}/);
  });
}

// route analysis workspace
{
  const require = suiteRequire;
  const test=require('node:test');const assert=require('node:assert/strict');const {readFileSync}=require('node:fs');const {resolve}=require('node:path');
  const source=readFileSync(resolve(testDirectory,'../components/builder/TripPlanner/RouteElevationPanel.tsx'),'utf8');
  const section=readFileSync(resolve(testDirectory,'../components/builder/TripPlanner/RouteAnalysisSection.tsx'),'utf8');
  const scope=readFileSync(resolve(testDirectory,'../lib/route-analysis-scope.ts'),'utf8');
  const itinerary=readFileSync(resolve(testDirectory,'../components/builder/TripPlanner/DayStopsItinerary.tsx'),'utf8');
  test('Route Analysis is an open layout with hiking time and terrain, not a duplicate itinerary',()=>{
   assert.match(source,/space-y-5/);assert.match(source,/Hiking time/);assert.match(source,/Notable climbs & descents/);
   assert.doesNotMatch(source,/Plan your hiking days|Daily hiking analysis/);
   assert.match(source,/Distance/);assert.match(source,/Ascent/);assert.match(source,/Descent/);
   assert.match(section,/<RouteElevationPanel/);
  });
  test('incomplete-data warning remains conditional and no reliability dashboard returns',()=>{
   assert.match(source,/routeIssues\.length > 0 &&/);
   assert.match(scope,/unroutedSegments > 0/);
   assert.match(scope,/routedSegments > climbedSegments/);
   assert.match(scope,/unassigned > 0/);
   assert.doesNotMatch(source,/How reliable is this analysis/);
  });
  test('daily schedule estimates, solar times and warnings belong to the itinerary',()=>{
   assert.match(itinerary,/calculateDayItinerary/);
   assert.match(itinerary,/itineraryTimingIssues/);
   assert.match(itinerary,/forecastSolar/);
   assert.match(itinerary,/warnings\.map/);
   assert.doesNotMatch(source,/Departure preview|Expected finish|Daylight planning reserve/);
  });
  test('break controls are shared instead of isolated inside Route Analysis',()=>{
   assert.match(source,/onBreaksChange/);
   assert.match(source,/aria-label="Hiking time and settings"/);
   assert.match(scope,/estimateBreaks\(dayMoving\[index\], breaks\)/);
  });
  test('terrain findings and map-link controls are preserved',()=>{
   assert.match(source,/id="route-terrain-method"/);
   assert.match(source,/terrainFindings\.map/);
   assert.match(source,/onInspect=\{onInspectTerrain\}/);
   assert.doesNotMatch(source,/<ProfileChart/);
  });
}

// route compare days
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');
  const src = readFileSync(resolve(testDirectory, '../components/builder/TripPlanner/RouteElevationPanel.tsx'), 'utf8');
  test('compare hiking days uses the same per-day time and break model as the main card', () => {
    assert.match(src, /days\.map\(\(day, index\) =>/);
    assert.match(src, /routeAnalysisScope\(metrics, day\.id, breaks\)/);
    assert.match(src, /dayScope\.movingMinutes \+ dayScope\.breakMinutes/);
    assert.match(src, /\[days, metrics, breaks\]/);
  });
  test('unrouted days are not mistakenly assigned the entire route estimate', () => {
    assert.match(src, /!dayMetrics \|\| dayMetrics\.segments === 0/);
    assert.match(src, /No mapped route/);
    assert.match(src, /Unavailable/);
  });
  test('comparison is compact and does not duplicate reliability warnings', () => {
    assert.match(src, /dayComparison\.length > 1/);
    assert.match(src, /Compare hiking days/);
    assert.match(src, /maxDayMinutes/);
    assert.match(src, /Partial days have incomplete trail or elevation data/);
    assert.doesNotMatch(src.slice(src.indexOf('id="route-compare-days"')), /Some route estimates are incomplete/);
  });
}

// route day visibility overnight
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const root = path.resolve(testDirectory,'..');

  

  

  const point=(id,name,dayId,lat=49.2,lng=-123.2)=>({ id,name,dayId,lat,lng,kind:'camp',elevationM:null });
  function route(a,b,distanceM=1000){ return {toId:b.id,geometry:Array.from({length:5},(_,i)=>[a.lat+(b.lat-a.lat)*i/4,a.lng+(b.lng-a.lng)*i/4]),distanceM,elevationsM:[100,105,110,115,120],ascentM:20,descentM:0,source:'openrouteservice'}; }
  const d1=point('d1','Kees and Claire Hut','day-1');
  const d2=point('d2','Kees and Claire Hut','day-2');
  const earlier=point('earlier','Previous stop','day-1',49.198,-123.202);
  const later=point('later','Next stop','day-2',49.202,-123.198);
  earlier.trailToNext=route(earlier,d1);
  d2.trailToNext=route(d2,later);

  test('itinerary expansion state reaches the map, and stop drag ghost cannot keep cards gray',()=>{
    const route=fs.readFileSync(path.join(root,'components/builder/TripPlanner/TripRoute.tsx'),'utf8');
    const map=fs.readFileSync(path.join(root,'components/builder/TripPlanner/RouteMapInner.tsx'),'utf8');
    const itinerary=fs.readFileSync(path.join(root,'components/builder/TripPlanner/DayStopsItinerary.tsx'),'utf8');
    assert.match(route,/expandedDayIds=\{expandedDayIds\}/);
    assert.match(map,/expandedDayIds,\s*startDayId/);
    assert.match(itinerary,/open=\{route\.expandedDayIds\.includes\(day\.id\)\}/);
    assert.match(itinerary,/setOpen=\{\(next\) => route\.setDayExpanded\(day\.id, next\)\}/);
    assert.ok(!itinerary.includes('opacity-45'));
    assert.match(itinerary,/window\.addEventListener\("drop", endDrag\)/);
    assert.match(itinerary,/drag\.end\(\)/);
  });
}

// route desktop compact
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  
  const root = path.resolve(testDirectory, '..');
  const read = name => fs.readFileSync(path.join(root,name),'utf8');
  const panel = read('components/builder/TripPlanner/RouteElevationPanel.tsx');
  const route = read('components/builder/TripPlanner/TripRoute.tsx');
  const analysis = read('components/builder/TripPlanner/RouteAnalysisSection.tsx');
  const itineraryDefault = read('lib/itinerary-timing.ts');
  const breakModel = read('lib/route-analysis-insights.ts');

  test('hiking time and settings are separate desktop columns, stacked on mobile', () => {
    assert.match(panel, /aria-label="Route fundamentals"/);
    assert.match(panel, /aria-label="Hiking time breakdown"/);
    assert.match(panel, /settingsOpen \? "lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,0\.95fr\)\]" : "lg:grid-cols-1"/);
    assert.match(panel, /aria-labelledby="route-hiking-time-heading"/);
    assert.match(panel, /aria-label="Hiking settings"/);
    assert.match(panel, /grid grid-cols-3 gap-1\.5/);
    assert.match(panel, /grid grid-cols-4 gap-1\.5/);
    assert.doesNotMatch(panel, /grid gap-x-8 gap-y-5 md:grid-cols-2/);
  });

  test('compact controls share consistent sizing and meaningful labels', () => {
    assert.equal((panel.match(/min-h-\[44px\]/g) || []).length,2);
    assert.match(panel, /aria-pressed=\{option\.pace === paceKmh\}/);
    assert.match(panel, /aria-pressed=\{breaks\.style === value\}/);
    assert.match(panel, /rest minutes per moving hour/i);
    assert.match(panel, /breakRate\} min\/hr/);
    assert.doesNotMatch(panel, /preset\?\.description/);
  });

  test('settings header is one accessible, clickable toggle with a summary', () => {
    assert.match(panel, /aria-expanded=\{false\}/);
    assert.match(panel, /Show settings/);
    assert.match(panel, /\{breakLabel\.toLowerCase\(\)\} breaks/);
    assert.match(panel, /\{settingsOpen && <section id="route-analysis-settings"/);
  });

  test('planned lunch is not double-counted in Route Analysis or default itinerary timing', () => {
    assert.doesNotMatch(panel, /Lunch stop duration|days ≥4h moving|breaks\.lunchMinutes/);
    assert.doesNotMatch(panel, /Adjustments update hiking estimates and predicted arrivals/);
    assert.match(itineraryDefault, /ITINERARY_DEFAULT_BREAKS: BreakSettings = \{\s*style: "minimal", customMinutesPerHour: 10, lunchMinutes: 0/);
    assert.match(breakModel, /DEFAULT_BREAK_SETTINGS: BreakSettings = \{\s*style: "normal", customMinutesPerHour: 10, lunchMinutes: 0/);
    assert.match(panel, /const totalMinutes = movingMinutes !== null && breakEstimate !== null \? movingMinutes \+ breakEstimate : null/);
    assert.match(route, /readRouteTimingPreferences\(tripLogistics\)\.breaks/);
  });

  test('no unrelated regressions to bar colors or route conflict warning', () => {
    assert.match(panel,/bg-amber-500 transition-\[width\]/);
    assert.match(panel,/bg-green-800 transition-\[width\]/);
    assert.match(analysis,/Reload saved route/);
  });
}

// route dynamic advanced
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const src = fs.readFileSync(path.resolve(testDirectory,'../components/builder/TripPlanner/RouteElevationPanel.tsx'),'utf8');
  const left = src.indexOf('<section aria-labelledby="route-hiking-time-heading"');
  const right = src.indexOf('{settingsOpen && <section id="route-analysis-settings"');
  const advanced = src.indexOf('<details className="group border-t border-gray-100 px-4 pb-4 pt-4 text-xs text-gray-700 sm:px-5"');
  const rightEnd = src.indexOf('</section>}',advanced);
  const gridEnd = src.indexOf('</div>',rightEnd);

  test('advanced settings sit within the right card and only appear while settings are visible',()=>{
    assert.ok(left>0 && right>left && advanced>right && rightEnd>advanced && gridEnd>rightEnd);
    assert.match(src.slice(advanced,rightEnd),/Advanced settings/);
    assert.match(src.slice(advanced,rightEnd),/How time is calculated & compared/);
    assert.match(src.slice(advanced,rightEnd),/Advanced level-trail speed/);
    assert.match(src.slice(rightEnd,rightEnd+18),/<\/section>\}/);
    assert.doesNotMatch(src.slice(gridEnd,src.indexOf('id="route-notable-terrain"')),/Advanced settings/);
  });

  test('left card remains available when settings are hidden and the 1-column layout is retained',()=>{
    assert.match(src,/settingsOpen \? "lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,0\.95fr\)\]" : "lg:grid-cols-1"/);
    assert.match(src.slice(left,right),/Hiking time breakdown/);
    assert.match(src.slice(left,right),/Show settings/);
    assert.match(src.slice(right,advanced),/Close hiking settings/);
  });

  test('removes redundant helper copy but keeps original calculation and palette',()=>{
    assert.doesNotMatch(src,/Adjustments update hiking estimates and predicted arrivals/);
    assert.match(src,/const totalMinutes = movingMinutes !== null && breakEstimate !== null \? movingMinutes \+ breakEstimate : null/);
    assert.match(src,/bg-green-800 transition-\[width\]/);
    assert.match(src,/bg-amber-500 transition-\[width\]/);
  });
}

// route dynamic settings
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const root = path.resolve(testDirectory, '..');
  const source = fs.readFileSync(path.join(root, 'components/builder/TripPlanner/RouteElevationPanel.tsx'), 'utf8');
  const resultStart = source.indexOf('<section aria-labelledby="route-hiking-time-heading"');
  const settingsStart = source.indexOf('{settingsOpen && <section id="route-analysis-settings"');
  const advancedStart = source.indexOf('<details className="group border-t border-gray-100 px-4 pb-4 pt-4 text-xs text-gray-700 sm:px-5"');
  const terrainStart = source.indexOf('<section id="route-notable-terrain"');

  test('settings start visible and only the open state receives a second desktop column', () => {
    assert.match(source,/const \[settingsOpen, setSettingsOpen\] = useState\(true\)/);
    assert.match(source,/\$\{settingsOpen \? "lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,0\.95fr\)\]" : "lg:grid-cols-1"\}/);
    assert.doesNotMatch(source,/max-w-\[760px\]/);
  });

  test('closing settings removes right column, and advanced controls are nested within it', () => {
    assert.ok(resultStart > 0 && settingsStart > resultStart && advancedStart > settingsStart && terrainStart > advancedStart);
    assert.match(source.slice(resultStart, settingsStart),/aria-label="Hiking time breakdown"/);
    assert.match(source.slice(resultStart, settingsStart),/aria-label="Route fundamentals"/);
    assert.match(source.slice(settingsStart, terrainStart),/<\/section>\}/);
    assert.match(source.slice(settingsStart, advancedStart),/aria-label="Close hiking settings"/);
    assert.doesNotMatch(source.slice(resultStart, settingsStart),/\{settingsOpen &&/);
  });

  test('the results retain accessible show and hide controls', () => {
    assert.match(source,/!settingsOpen && <button/);
    assert.match(source,/aria-expanded=\{false\}/);
    assert.match(source,/onClick=\{\(\) => setSettingsOpen\(true\)\}/);
    assert.match(source,/Show settings/);
    assert.match(source,/onClick=\{\(\) => setSettingsOpen\(false\)\}/);
  });

  test('hiking calculations, terrain and advanced features are preserved', () => {
    assert.match(source,/onPaceChange\(option\.pace\)/);
    assert.match(source,/onBreaksChange\(prev =>/);
    assert.match(source,/Advanced settings/);
    assert.match(source,/id="route-notable-terrain"/);
    assert.match(source,/bg-green-800 transition-\[width\]/);
    assert.match(source,/bg-amber-500 transition-\[width\]/);
  });
}

// route edit visibility
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  
  const root = path.resolve(testDirectory, '..');
  const read = (filename) => fs.readFileSync(path.join(root,filename), 'utf8');
  void (require('../lib/route-leg-style.ts'));

  test('RouteMap receives the explicit editing state and applies the shared polyline style', () => {
    const route=read('components/builder/TripPlanner/TripRoute.tsx');
    const map=read('components/builder/TripPlanner/RouteMapInner.tsx');
    assert.match(route, /<RouteMap[\s\S]*?editing=\{canEdit\}/);
    assert.match(map, /editing\?: boolean/);
    assert.match(map, /routeLegStyle\(\{\s*mapped: !!trail,\s*editing,\s*activeDayId/);
    assert.match(map, /usableTrailSegment\(point, next\)/);
    assert.match(map, /<FitRoute points=\{points\} fallback=\{fallback\} profileOpen=\{profileOpen\} \/>/);
  });
}

// route explorer workspace
{
  const require = suiteRequire;
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");

  

  

  test("map profile and itinerary share explicit day and cursor state", () => {
    const root=join(testDirectory,"../components/builder/TripPlanner");
    const trip=readFileSync(join(root,"TripRoute.tsx"),"utf8");
    const map=readFileSync(join(root,"RouteMapInner.tsx"),"utf8");
    const day=readFileSync(join(root,"DayStopsItinerary.tsx"),"utf8");
    const dock=readFileSync(join(root,"RouteProfileDock.tsx"),"utf8");
    const analysis=readFileSync(join(root,"RouteElevationPanel.tsx"),"utf8");
    assert.match(trip,/RouteProfileDock route=\{explorer\}/);
    assert.match(trip,/hoverLocation=\{hoverProfile/);
    assert.match(map,/CircleMarker center=\{hoverLocation\}/);
    assert.match(map,/FocusSelectedDay/);
    assert.match(day,/route\.activeDayId === day.id/);
    assert.match(day,/route\.expandedDayIds.includes\(day.id\)/);
    assert.match(dock,/onPointerMove=\{move\}/);
    assert.match(dock,/onKeyDown=\{keyDown\}/);
    assert.match(analysis,/<section id="route-notable-terrain"/);
    assert.doesNotMatch(analysis,/<ProfileChart/);
  });
}

// route fit visible area
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const root = path.resolve(testDirectory, '..');
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

  void ({ left: 0, top: 50, right: 900, bottom: 750 });

  test('Fit Route gets the dock bounds at click time, and compensates for single markers', () => {
    const mapSource = read('components/builder/TripPlanner/RouteMapInner.tsx');
    const dockSource = read('components/builder/TripPlanner/ResizableElevationDock.tsx');
    const fitStart = mapSource.indexOf('function FitRoute(');
    const fitEnd = mapSource.indexOf('function StopMarker(', fitStart);
    const handler = mapSource.slice(fitStart, fitEnd);
    assert.match(dockSource, /data-route-elevation-dock/);
    assert.match(handler, /querySelector<HTMLElement>\("\[data-route-elevation-dock\]"\)/);
    assert.match(handler, /getBoundingClientRect\(\)/);
    assert.match(handler, /coveredMapBottomPx\(/);
    assert.match(handler, /\.\.\.routeFitPadding\(coveredBottom\)/);
    assert.match(handler, /map\.panBy\(\[0, coveredBottom \/ 2\], \{ animate: false \}\)/);
    assert.match(handler, /if \(coveredBottom > 0\)/);
    assert.match(handler, /map\.setView\(center, zoom\);/);
    assert.match(mapSource, /<FitRoute points=\{points\} fallback=\{fallback\} profileOpen=\{profileOpen\} \/>/);
    assert.match(dockSource, /calc\(100% - 170px\)/);
  });
}

// route gpx toolbar
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const root = path.resolve(testDirectory, '..');
  const read = file => fs.readFileSync(path.join(root,file),'utf8');
  const analysis=read('components/builder/TripPlanner/RouteAnalysisSection.tsx');
  const route=read('components/builder/TripPlanner/TripRoute.tsx');
  const toolbar=read('components/builder/BuildDataTools.tsx');

  test('Route Analysis contains no duplicate GPX import/export controls',()=>{
    assert.match(analysis, /<RouteElevationPanel/);
    assert.match(analysis, /Reload saved route/);
    assert.doesNotMatch(analysis, /GPX files & route tools|Import GPX|Export GPX|Download GPX|toolsOpen|readFile\(/);
    assert.doesNotMatch(analysis, /importGpx|exportGpx|GPX_MAX_BYTES|<input[^>]*type="file"/);
    assert.doesNotMatch(route, /onImport=\{replaceFromGpx\}/);
    assert.match(route, /onSave=\{\(\)=>save\(\)\}/);
  });

  test('main Import/Export toolbar continues to own GPX UI',()=>{
    assert.match(toolbar, /GPX route/);
    assert.match(toolbar, /importGpx\(await file\.text\(\), gpxDayId \|\| null\)/);
    assert.match(toolbar, /window\.dispatchEvent\(new CustomEvent\(GPX_TOOLBAR_IMPORT/);
    assert.match(toolbar, /window\.dispatchEvent\(new CustomEvent\(GPX_TOOLBAR_EXPORT/);
  });

  test('Route Workspace handles toolbar GPX requests including live draft export',()=>{
    assert.match(route, /window\.addEventListener\(GPX_TOOLBAR_IMPORT, importRequested\)/);
    assert.match(route, /window\.addEventListener\(GPX_TOOLBAR_EXPORT, exportRequested\)/);
    assert.match(route, /window\.addEventListener\(GPX_TOOLBAR_PING, ready\)/);
    assert.match(route, /window\.dispatchEvent\(new CustomEvent\(GPX_TOOLBAR_READY/);
    assert.match(route, /const accepted = replaceFromGpxRef\.current\(detail\.points\)/);
    assert.match(route, /if \(!routeMutationAllowed\(\) \|\| routing \|\| snappingCount > 0 \|\| outdated\) return false/);
    assert.match(route, /function routeMutationAllowed\(\)[\s\S]*?!readOnly[\s\S]*?!savingRoute\.current[\s\S]*?!pending/);
    assert.match(route, /exportGpx\(points, buildName\)/);
    assert.match(route, /detail\.respond\(true\)/);
    assert.match(route, /link\.download = "trailpicker-route\.gpx"/);
  });
}

// route gradient profile redesign
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  
  const from = file => fs.readFileSync(path.join(testDirectory, '../components/builder/TripPlanner',file),'utf8');
  const dock = from('RouteProfileDock.tsx');
  const panel = from('RouteElevationPanel.tsx');
  const trip = from('TripRoute.tsx');

  test('Profile has a two-mode accessible control and preserves day filtering and map-linked hover',()=>{
    assert.match(dock,/aria-label="Elevation profile display mode"/);
    assert.match(dock,/aria-pressed=\{profileMode === mode\}/);
    assert.match(dock,/onProfileModeChange\(mode\)/);
    assert.match(trip,/profileMode=\{profileMode\} onProfileModeChange=\{setProfileMode\}/);
    assert.match(trip,/setProfileMode\("gradient"\)/);
    assert.match(dock,/profileMode === "gradient" && terrainStrokes.map/);
    assert.match(dock,/onPointerMove=\{move\}/);
    assert.match(dock,/onDayChange\(activeDayId === day.id/);
    assert.match(dock,/opacity=\{!activeDayId \|\| activeDayId === stroke.dayId \? 1 : 0\.16\}/);
    assert.match(trip,/focusedRange=\{focusedTerrainRange\}/);
  });

  test('Analysis retains exactly one linked findings surface and hiking-time controls are unaffected',()=>{
    assert.match(panel,/id="route-notable-terrain"/);
    assert.match(panel,/terrainFindings.map/);
    assert.match(panel,/onInspect=\{onInspectTerrain\}/);
    assert.match(panel,/id="route-hiking-time-heading"/);
    assert.match(panel,/id="route-analysis-settings"/);
    assert.doesNotMatch(panel,/Gradient distribution|<GradientBar|route-gradient-analysis/);
  });
}

// route heading hierarchy
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');

  const parent = readFileSync(resolve(testDirectory, '../components/builder/TripPlanner/RouteAnalysisSection.tsx'), 'utf8');
  test('route analysis remains the visually larger section title', () => {
    assert.match(parent, /id="route-analysis-heading" className="text-xl font-bold/);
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
  const source = (name) => fs.readFileSync(path.join(root, name), 'utf8');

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
  void (compileRouteTiming());

  test('server action validates, authenticates, merges logistics and tracks a revision', () => {
    const action = source('lib/trip-planner-actions.ts');
    assert.match(action, /export async function saveRouteTimingPreferences\(f: FormData\)/);
    assert.match(action, /await requireBuildAccess\(buildId\)/);
    assert.match(action, /validateRouteTimingPreferences\(/);
    assert.match(action, /mutateBuildWithRevision\(buildId, access\.userId, "route-timing"/);
    assert.match(action, /\.\.\.root, \[ROUTE_TIMING_KEY\]: settings/);
    assert.match(action, /revalidatePath\(`\/build\/\$\{buildId\}`\)/);
    assert.match(source('lib/tracked-build-actions.ts'), /export const saveRouteTimingPreferences = \(form: FormData\) => trackBuildSave/);
  });

  test('client restores saved settings and debounces changes, with no autosave on read-only builds', () => {
    const client = source('components/builder/TripPlanner/TripRoute.tsx');
    assert.match(client, /useState\(\(\) => readRouteTimingPreferences\(tripLogistics\)\.paceKmh\)/);
    assert.match(client, /useState<BreakSettings>\(\(\) => readRouteTimingPreferences\(tripLogistics\)\.breaks\)/);
    assert.match(client, /if \(readOnly\) return;/);
    assert.match(client, /window\.setTimeout\(\(\) => \{ void saveLatest\(\); \}, 450\)/);
    assert.match(client, /while \(!replacementBlocked\.current && JSON\.stringify\(latestTimingRef\.current\) !== persistedTimingKey\.current\)/);
    assert.match(client, /markBuildDirty\(buildId, "route-timing"/);
    assert.match(client, /clearBuildDirty\(buildId, "route-timing"\)/);
    assert.match(client, /await saveRouteTimingPreferences\(form\)/);
    assert.match(client, /void flushTimingRef\.current\(\)/);
    assert.match(client, /detail:\{buildId,points,paceKmh,breakSettings\}/);
  });
}

// route hiking heading
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.resolve(testDirectory, '../components/builder/TripPlanner/RouteElevationPanel.tsx'), 'utf8');

  test('Hiking time header is 18px, semibold, and keeps the accessible heading', () => {
    assert.match(source, /<h3 id="route-hiking-time-heading" className="text-lg font-semibold text-gray-950">Hiking time<\/h3>/);
    assert.doesNotMatch(source, /<h3 id="route-hiking-time-heading" className="text-sm/);
  });

  test('Estimate number retains existing size and calculation', () => {
    assert.match(source, /className="text-4xl font-bold tracking-tight tabular-nums text-gray-950"/);
    assert.match(source, /const totalMinutes = movingMinutes !== null && breakEstimate !== null \? movingMinutes \+ breakEstimate : null/);
  });

  test('Two-column and collapsible settings layout remains intact', () => {
    assert.match(source, /settingsOpen \? "lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,0\.95fr\)\]" : "lg:grid-cols-1"/);
    assert.match(source, /\{!settingsOpen && <button/);
    assert.match(source, /Show settings/);
    assert.match(source, /Close hiking settings/);
    assert.match(source, /settingsOpen && advancedOpen \? "lg:items-start" : "lg:items-stretch"/);
    assert.match(source, /grid grid-cols-3 gap-x-3/);
  });
}

// route hiking polish
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const source = fs.readFileSync(path.resolve(testDirectory, '../components/builder/TripPlanner/RouteElevationPanel.tsx'), 'utf8');
  const left = source.slice(source.indexOf('<section aria-labelledby="route-hiking-time-heading"'), source.indexOf('{settingsOpen && <section id="route-analysis-settings"'));
  const right = source.slice(source.indexOf('{settingsOpen && <section id="route-analysis-settings"'), source.indexOf('<section id="route-gradient-analysis"'));

  test('only the right-card close button hides open settings, and the left offers show only when closed', () => {
    assert.match(source, /const \[settingsOpen, setSettingsOpen\] = useState\(true\)/);
    assert.match(left, /\{!settingsOpen && <button type="button" onClick=\{\(\) => setSettingsOpen\(true\)\} aria-expanded=\{false\}/);
    assert.match(left, /Show settings/);
    assert.doesNotMatch(left, /Hide settings|setSettingsOpen\(open => !open\)/);
    assert.match(right, /aria-label="Close hiking settings"/);
    assert.match(right, /onClick=\{\(\) => setSettingsOpen\(false\)\}/);
  });

  test('break duration wording is consistent in visual label and accessible group', () => {
    assert.match(right, />Break duration<\/span>/);
    assert.match(right, /aria-label="Break duration"/);
    assert.doesNotMatch(right, /Break frequency/);
    assert.match(right, /\{breakRate\} min\/hr/);
  });

  test('hiking results have compact hierarchy with metric alignment and unchanged calculations', () => {
    assert.match(left, /<div className="mt-3">\s*<p className="text-4xl/);
    assert.doesNotMatch(left, /Estimated hiking time/);
    assert.match(left, /<div className="mt-4 space-y-2" aria-label="Hiking time breakdown">/);
    assert.match(left, /<div className="mt-5 flex flex-1 flex-col justify-end">/);
    assert.match(left, /<div className="grid grid-cols-3[^"\n]*" aria-label="Route fundamentals">/);
    assert.match(source, /const totalMinutes = movingMinutes !== null && breakEstimate !== null \? movingMinutes \+ breakEstimate : null/);
  });

  test('advanced settings and card height behavior remain unchanged', () => {
    assert.match(source, /const \[advancedOpen, setAdvancedOpen\] = useState\(false\)/);
    assert.match(source, /settingsOpen && advancedOpen \? "lg:items-start" : "lg:items-stretch"/);
    assert.match(right, /Advanced settings/);
    assert.match(right, /onToggle=\{event => setAdvancedOpen\(event\.currentTarget\.open\)\}/);
    assert.match(right, /Advanced level-trail speed/);
  });
}

// route marker clustering
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  
  const root = path.resolve(testDirectory, '..');
  void (require('../lib/route-marker-clustering.ts'));
  

  test('map layer clusters only saved stop visuals, never route geometry or itinerary',()=>{
    const map=fs.readFileSync(path.join(root,'components/builder/TripPlanner/RouteMapInner.tsx'),'utf8');
    const itinerary=fs.readFileSync(path.join(root,'components/builder/TripPlanner/DayStopsItinerary.tsx'),'utf8');
    assert.match(map,/<StopMarkerLayer points=\{points\}/);
    assert.match(map,/clusterProjectedStops\(/);
    assert.match(map,/map\.project\(/);
    assert.match(map,/spiderfyOffsets\(/);
    assert.match(map,/zIndexOffset=\{selected \? 1500/);
    assert.match(map,/isSharedOvernightStop\(point, next\)/);
    assert.match(map,/<Polyline key=\{trail \? "mapped" : "direct"\}/);
    assert.match(itinerary,/DayStopsItinerary/);
  });
}

// route marker sizing
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  
  const root = path.resolve(testDirectory, '..');
  const map = fs.readFileSync(path.join(root, 'components/builder/TripPlanner/RouteMapInner.tsx'), 'utf8');

  test('normal, resource, selected and cluster pins have readable Leaflet dimensions', () => {
    assert.match(map, /const size = selected \? 38 : \["camp", "water", "resupply"\]\.includes\(point\.kind\) \? 34 : 32;/);
    assert.match(map, /waypointMarkerHtml\(point\.kind, order, selected, size\)/);
    assert.match(map, /function markerClusterIcon\(count: number\)\s*\{\s*const size = 36;/);
    assert.match(map, /waypointMarkerHtml\("waypoint", 1, false, 32\).*iconSize: \[32, 32\]/);
  });

  test('clustering, spiderfying and route geometry remain in their original layers', () => {
    assert.match(map, /clusterProjectedStops\(/);
    assert.match(map, /spiderfyOffsets\(/);
    assert.match(map, /<StopMarkerLayer points=\{points\}/);
    assert.match(map, /<Polyline key=\{trail \? "mapped" : "direct"\}/);
  });
}

// route polish
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const root = path.resolve(testDirectory, '..');
  const read = (name) => fs.readFileSync(path.join(root, 'components/builder/TripPlanner', name), 'utf8');
  const itinerary = read('DayStopsItinerary.tsx');
  const panel = read('RouteElevationPanel.tsx');
  const analysis = read('RouteAnalysisSection.tsx');
  const route = read('TripRoute.tsx');

  test('unassigned stop picker has concise label and narrower width', () => {
    const unassigned = itinerary.split('aria-label="Unassigned route stops"')[1]?.split('</ol>')[0];
    assert.ok(unassigned);
    assert.match(unassigned, /placeholder="Assign day"/);
    assert.match(unassigned, /className="w-32 shrink-0"/);
    assert.doesNotMatch(unassigned, /placeholder="Assign day…"/);
    assert.match(unassigned, /<StopSelectPicker/);
    assert.match(unassigned, /onChange=\{\(dayId\) => \{ if \(dayId\) route\.assignStop\(stop\.id, dayId\); \}\}/);
  });

  test('moving-time bar remains forest green; break segment and dot use amber-orange', () => {
    assert.match(panel, /timeBarTotal > 0 && <div/);
    assert.match(panel, /style=\{\{ width: `\$\{movingShare\}%` \}\}/);
    assert.match(panel, /style=\{\{ width: `\$\{breakShare\}%` \}\}/);
    assert.ok((panel.match(/bg-amber-500/g) || []).length >= 2);
    assert.doesNotMatch(panel, /bg-emerald-300/);
    assert.match(panel, /bg-green-800 transition-\[width\]/);
  });

  test('outdated route gets prominent banner with clear explanation and reload action', () => {
    assert.match(analysis, /\{outdated && !readOnly && \(/);
    assert.match(analysis, /role="alert" className="rounded-xl border border-amber-300 bg-amber-50/);
    assert.match(analysis, /Your saved route changed while you were editing/);
    assert.match(analysis, /Saving is paused/);
    assert.match(analysis, /onClick=\{onReloadSavedRoute\} disabled=\{reloadDisabled\}/);
    assert.match(analysis, /Reload saved route/);
    assert.match(analysis, /discards your unsaved route edits/);
    assert.match(analysis, /outdated \? "Resolve conflict to save"/);
    assert.ok(analysis.indexOf('role="alert"') < analysis.indexOf('<header className='));
  });

  test('reload action is tied to the existing confirmation-protected cancel flow', () => {
    assert.match(route, /outdated=\{outdated\} reloadDisabled=\{pending\} onReloadSavedRoute=\{cancel\}/);
    assert.match(route, /function cancel\(\) \{[\s\S]*?window\.confirm\("Discard your unsaved route changes\?"\)/);
    assert.match(route, /function cancel\(\) \{[\s\S]*?resetRouteEditor\(committedRef\.current\);/);
    assert.match(route, /function resetRouteEditor\([\s\S]*?setOutdated\(false\);/);
    assert.match(route, /if \(modeRef\.current === "itinerary" && wasDirty\) \{\s*setOutdated\(true\);/);
    assert.match(route, /if \(replacementBlocked\.current \|\| !canEdit[\s\S]*?pending \|\| outdated \|\| routing/);
  });

  test('old duplicate route-conflict text is removed while general errors stay visible', () => {
    assert.doesNotMatch(route, /The saved route changed while you were editing\. Cancel/);
    assert.match(route, /\{error && !outdated && \(/);
    assert.match(route, /canEdit && dirty && !outdated/);
    assert.match(route, /outdated \? "Resolve conflict"/);
    assert.match(route, /setError\(""\); \/\/ Conflict is explained/);
  });
}

// route refresh autosave
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');

  const path = require('node:path');

  const ROOT = path.resolve(testDirectory, '..');

  test('TripEditForm marks destination selection as intentional before changing hidden fields',()=>{
    const source=fs.readFileSync(path.join(ROOT,'components/builder/TripPlanner/TripEditForm.tsx'),'utf8');
    const pos=source.indexOf('autosave.markUserEdit();');
    assert.ok(pos>0);
    assert.ok(pos<source.indexOf('setDestination(next);'));
  });
}

// route time spacing
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const ts = require('typescript');
  const source = fs.readFileSync(path.resolve(testDirectory, '../components/builder/TripPlanner/RouteElevationPanel.tsx'), 'utf8');
  const left = source.slice(source.indexOf('<section aria-labelledby="route-hiking-time-heading"'), source.indexOf('{settingsOpen && <section id="route-analysis-settings"'));

  test('bar stays close to the estimate and metric row is aligned to the card bottom', () => {
    assert.match(left, /className="mt-4 space-y-2" aria-label="Hiking time breakdown"/);
    assert.match(left, /className="flex min-w-0 flex-col rounded-xl border border-gray-200 bg-white p-4 sm:p-5"/);
    assert.match(left, /className="mt-5 flex flex-1 flex-col justify-end"/);
    assert.match(left, /className="grid grid-cols-3 gap-x-3 gap-y-2 border-t border-gray-100 pt-4" aria-label="Route fundamentals"/);
  });

  test('advanced expansion and settings collapse still control height independently', () => {
    assert.match(source, /settingsOpen && advancedOpen \? "lg:items-start" : "lg:items-stretch"/);
    assert.match(source, /settingsOpen \? "lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,0\.95fr\)\]" : "lg:grid-cols-1"/);
    assert.match(source, /Show settings/);
    assert.match(source, /aria-label="Close hiking settings"/);
  });

  test('calculations and terrain analysis remain unchanged and TSX parses', () => {
    assert.match(source, /const totalMinutes = movingMinutes !== null && breakEstimate !== null \? movingMinutes \+ breakEstimate : null/);
    assert.match(source, /id="route-notable-terrain"/);
    const result = ts.transpileModule(source, {fileName:'RouteElevationPanel.tsx',compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
    assert.deepEqual((result.diagnostics||[]).map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')),[]);
  });
}

// route two column
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const root = path.resolve(testDirectory, '..');
  const read = name => fs.readFileSync(path.join(root, name), 'utf8');
  const panel = read('components/builder/TripPlanner/RouteElevationPanel.tsx');
  const timeStart = panel.indexOf('<section aria-labelledby="route-hiking-time-heading"');
  const settingsStart = panel.indexOf('<section id="route-analysis-settings" aria-label="Hiking settings"');
  const advancedStart = panel.indexOf('<details className="group border-t border-gray-100 px-4 pb-4 pt-4 text-xs text-gray-700 sm:px-5"');
  const terrainStart = panel.indexOf('<section id="route-notable-terrain"');

  test('desktop two-column cards retain mobile stacking and advanced settings nested inside right card', () => {
    assert.match(panel, /settingsOpen \? "lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,0\.95fr\)\]" : "lg:grid-cols-1"/);
    assert.ok(timeStart > -1 && settingsStart > timeStart && advancedStart > settingsStart && terrainStart > advancedStart);
    assert.match(panel.slice(timeStart, settingsStart), /rounded-xl border border-gray-200 bg-white p-4 sm:p-5/);
    assert.match(panel.slice(settingsStart, advancedStart), /min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white/);
    assert.doesNotMatch(panel, /max-w-\[760px\]/);
  });

  test('hiking results are independent of the settings toggle', () => {
    const result=panel.slice(timeStart, settingsStart);
    assert.doesNotMatch(result, /Estimated hiking time/);
    assert.match(result, /<h3 id="route-hiking-time-heading"/);
    assert.match(result, /aria-label="Hiking time breakdown"/);
    assert.match(result, /aria-label="Route fundamentals"/);
    assert.match(result, /\{timeBarTotal > 0/);
    assert.match(result, /Show settings/);
  });

  test('settings column unmounts on close and keeps controls on open', () => {
    const settings=panel.slice(settingsStart, advancedStart);
    assert.match(panel, /aria-expanded=\{false\}/);
    assert.match(settings, /aria-label="Close hiking settings"/);
    assert.match(settings, /\{breakLabel\.toLowerCase\(\)\} breaks/);
    assert.match(panel, /\{settingsOpen && <section id="route-analysis-settings"/);
    assert.match(settings, /aria-label="Hiking pace"/);
    assert.match(settings, /aria-label="Break duration"/);
    assert.match(settings, /Rest minutes per moving hour/);
  });

  test('advanced settings are inside the collapsible right-hand settings panel', () => {
    const advanced=panel.slice(advancedStart,terrainStart);
    assert.match(advanced,/Advanced settings/);
    assert.match(advanced,/Advanced level-trail speed/);
    assert.match(advanced,/How time is calculated & compared/);
    assert.match(advanced,/<\/details>\s*<\/section>\}/);
  });

  test('timing math, colors, lunch behavior and terrain analysis are unaffected', () => {
    assert.match(panel,/const totalMinutes = movingMinutes !== null && breakEstimate !== null \? movingMinutes \+ breakEstimate : null/);
    assert.match(panel,/bg-green-800 transition-\[width\]/);
    assert.match(panel,/bg-amber-500 transition-\[width\]/);
    assert.doesNotMatch(panel,/Lunch stop duration|breaks\.lunchMinutes/);
    assert.match(panel,/id="route-notable-terrain"/);
    assert.match(panel,/notableTerrainFindings\(/);
  });
}

// route workspace
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const base = path.join(testDirectory, '../components/builder/TripPlanner');
  const read = file => fs.readFileSync(path.join(base, file), 'utf8');

  test('the elevation profile starts closed and is toggled next to Edit route', () => {
    const source = read('TripRoute.tsx');
    assert.match(source, /const \[elevationOpen, setElevationOpen\] = useState\(false\)/);
    assert.match(source, /aria-label="Route workspace controls"/);
    assert.match(source, /aria-expanded=\{elevationOpen\}/);
    assert.match(source, /Elevation profile/);
    assert.match(source, /Edit route/);
    const controls = source.slice(source.indexOf('aria-label="Route workspace controls"'), source.indexOf('{placing && canEdit', source.indexOf('aria-label="Route workspace controls"')));
    assert.ok(controls.indexOf('Edit route') < controls.indexOf('Elevation profile'));
    assert.match(source, /\{elevationOpen && <ResizableElevationDock(?: [^>]*)?>/);
    assert.match(source, /setHoverProfile\(null\)/);
  });

  test('elevation height has a keyboard and pointer accessible resizer with saved size', () => {
    const resize = read('ResizableElevationDock.tsx');
    for (const token of ['role="separator"', 'aria-orientation="horizontal"', 'onPointerDown', 'onPointerMove', 'onPointerUp', 'onPointerCancel', 'onLostPointerCapture', 'onDoubleClick', 'onKeyDown', 'ArrowDown', 'ArrowUp', 'localStorage.setItem', 'localStorage.getItem']) {
      assert.ok(resize.includes(token), `missing ${token}`);
    }
    assert.match(resize, /Math\.min\(MAX_HEIGHT, Math\.max\(MIN_HEIGHT, height\)\)/);
    assert.match(resize, /style=\{\{ height: `min\(/);
    assert.match(read('RouteProfileDock.tsx'), /cursor-crosshair/);
    assert.match(read('TripRoute.tsx'), /<ResizableElevationDock onHeightChange=/);
  });

  test('map remains sizeable and cross-panel routing features stay wired', () => {
    const map = read('RouteMapInner.tsx');
    const trip = read('TripRoute.tsx');
    assert.match(map, /xl:h-full/);
    assert.match(map, /RefreshMapOnResize/);
    assert.match(trip, /hoverLocation=\{hoverProfile/);
    assert.match(trip, /<ResizableRouteLayout enabled=/);
    assert.match(trip, /<RouteAnalysisSection points=/);
    assert.match(trip, /saveTripRoute/);
  });
}

// route workspace
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const base = path.join(testDirectory, '../components/builder/TripPlanner');
  const read = f => fs.readFileSync(path.join(base,f),'utf8');

  test('desktop route map and itinerary use the same full-height workspace', () => {
    const trip=read('TripRoute.tsx');
    const itinerary=read('DayStopsItinerary.tsx');
    const map=read('RouteMapInner.tsx');
    assert.match(trip,/overflow-hidden rounded-xl border border-gray-200 bg-white xl:h-\[min\(82vh,870px\)\]/);
    assert.match(itinerary,/id="itinerary" className="[^"]*xl:h-\[min\(82vh,870px\)\]/);
    assert.match(itinerary,/xl:h-full xl:overflow-y-auto/);
    assert.match(map,/trailpicker-route-map relative z-0 h-\[500px\] w-full sm:h-\[600px\] xl:h-full/);
    assert.doesNotMatch(map,/63vh,625px/);
    assert.match(trip,/absolute left-3 right-28 top-3/); // Controls overlay, not a row above the map
  });

  test('optional elevation is a map overlay, with no reserved whitespace', () => {
    const trip=read('TripRoute.tsx');
    const resizer=read('ResizableElevationDock.tsx');
    const css=fs.readFileSync(path.join(testDirectory,'../app/globals.css'),'utf8');
    assert.match(trip,/const \[elevationOpen, setElevationOpen\] = useState\(false\)/);
    assert.match(trip,/<ResizableElevationDock onHeightChange=\{setElevationHeight\}>/);
    assert.match(resizer,/absolute inset-x-0 bottom-0/);
    assert.match(resizer,/calc\(100% - 170px\)/); // Keep access to map even with maximum profile height
    assert.match(resizer,/drag\.current\.initial \+ drag\.current\.y - event\.clientY/);
    assert.match(resizer,/event\.key === "ArrowUp" \? 18 : -18/);
    assert.match(css,/\.trailpicker-route-map \.leaflet-bottom/);
    assert.match(css,/bottom: calc\(var\(--route-profile-inset, 0px\) \+ 8px\) !important/); // Keep OSM attribution visible
  });

  test('profile is measured at rendered size; 0km is never clipped or stretched', () => {
    const profile=read('RouteProfileDock.tsx');
    assert.match(profile,/new ResizeObserver/);
    assert.match(profile,/viewBox=\{`0 0 \$\{width\} \$\{height\}`\}/);
    assert.match(profile,/preserveAspectRatio="none"/);
    assert.doesNotMatch(profile,/preserveAspectRatio="xMidYMid meet"/);
    assert.match(profile,/<span>0 km<\/span>/);
    assert.match(profile,/<span>\{fmtDistance\(route\.distanceM\)\}<\/span>/);
    assert.doesNotMatch(profile,/<text[^>]*>0 km<\/text>/);
    assert.doesNotMatch(profile,/Detailed analysis|ArrowUpRight/);
  });

  test('map and itinerary sharing, editing and daylight analysis remain wired', () => {
    const trip=read('TripRoute.tsx');
    const dock=read('RouteProfileDock.tsx');
    assert.match(trip,/<ResizableRouteLayout enabled=/);
    assert.match(trip,/hoverLocation=\{hoverProfile/);
    assert.match(trip,/<RouteAnalysisSection points=/);
    assert.match(dock,/onDayChange\(activeDayId === day.id \? null : day.id\)/);
    assert.match(dock,/locationAtDistance\(route/);
  });
}

// route workspace
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const base = path.join(testDirectory, '../components/builder/TripPlanner');
  const read = name => fs.readFileSync(path.join(base, name), 'utf8');

  test('Fit route is icon-only but preserves keyboard and screen reader access', () => {
    const map = read('RouteMapInner.tsx');
    const fit = map.slice(map.indexOf('function FitRoute('), map.indexOf('function StopMarker('));
    assert.match(fit, /aria-label="Fit route" title="Fit route"/);
    assert.match(fit, /<LocateFixed className="h-4 w-4" aria-hidden="true"\s*\/>/);
    assert.doesNotMatch(fit, /\/>Fit route/);
    assert.match(fit, /onClick=\{fit\}/);
  });

  test('Leaflet zoom controls are outside the elevation toggle and remain above the drawer', () => {
    const map = read('RouteMapInner.tsx');
    const css = fs.readFileSync(path.join(testDirectory, '../app/globals.css'), 'utf8');
    const route = read('TripRoute.tsx');
    assert.match(map, /<MapContainer[^>]*zoomControl=\{false\}/);
    assert.match(map, /<ZoomControl position="bottomleft"\s*\/>/);
    assert.match(map, /trailpicker-ctrl-wheel-hint[^\"]*left-14/);
    assert.match(route, /--route-profile-inset/);
    assert.match(css, /\.trailpicker-route-map \.leaflet-bottom\s*\{\s*bottom: calc\(var\(--route-profile-inset, 0px\) \+ 8px\) !important/);
    assert.match(css, /\.trailpicker-route-map \.trailpicker-ctrl-wheel-hint/);
  });

  test('elevation plot displays a metre-labelled vertical axis without stretching', () => {
    const profile = read('RouteProfileDock.tsx');
    assert.match(profile, /const LEFT = 55/);
    assert.match(profile, /const elevationTicks = useMemo/);
    assert.match(profile, /<text x=\{LEFT - 9\} y=\{y\(tick\) \+ 3\.5\} textAnchor="end"/);
    assert.match(profile, /\{tick\.toLocaleString\(\)\} m<\/text>/);
    assert.match(profile, /paddingLeft: LEFT, paddingRight: RIGHT/);
    assert.match(profile, /preserveAspectRatio="none"/);
    assert.match(profile, /new ResizeObserver/);
  });

  test('map, route selection and elevation dock remain connected', () => {
    const route = read('TripRoute.tsx');
    const map = read('RouteMapInner.tsx');
    assert.match(route, /<ResizableElevationDock onHeightChange=\{setElevationHeight\}>/);
    assert.match(route, /hoverLocation=\{hoverProfile/);
    assert.match(map, /<CircleMarker center=\{hoverLocation\}/);
    assert.match(route, /<RouteAnalysisSection points=/);
  });
}

// route workspace
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(testDirectory, '../components/builder/TripPlanner');
  const route = fs.readFileSync(path.join(root, 'TripRoute.tsx'), 'utf8');
  const toolbar = route.slice(route.indexOf('aria-label="Route workspace controls"'), route.indexOf('      <RouteMap\n', route.indexOf('aria-label="Route workspace controls"')));

  test('edit route is followed by elevation control in the top-left map toolbar', () => {
    assert.match(route, /pointer-events-none absolute left-3 right-28 top-3 z-\[1100\]/);
    const edit = toolbar.lastIndexOf('Edit route');
    const elevation = toolbar.lastIndexOf('Elevation profile');
    assert.ok(edit >= 0 && elevation > edit);
    assert.match(toolbar, /aria-expanded=\{elevationOpen\}/);
    assert.match(toolbar, /aria-controls="route-elevation-profile"/);
  });

  test('route editing uses a single compact action row', () => {
    assert.match(toolbar, /Save route/);
    assert.match(toolbar, /onClick=\{\(\)=>save\(\)\}/);
    assert.match(toolbar, /onClick=\{cancel\}/);
    assert.match(toolbar, /aria-label="Undo route edit"/);
    assert.match(toolbar, /onClick=\{undoEdit\}/);
    assert.match(toolbar, /aria-label="More route editing tools"/);
    assert.doesNotMatch(toolbar, /aria-label="Route editing tools"/);
    assert.doesNotMatch(toolbar, /Add a blue diamond waypoint/);
  });

  test('More closes on outside clicks, Escape, route save and cancel', () => {
    assert.match(route, /toolsMenuRef\.current\?\.contains\(event\.target as Node\)/);
    assert.match(route, /event\.key === "Escape"/);
    assert.match(route, /document\.removeEventListener\("pointerdown", outside\)/);
    assert.match(route, /document\.removeEventListener\("keydown", escape\)/);
    assert.match(route, /function resetRouteEditor\(route: Waypoint\[\]\)[\s\S]*?setToolsMenuOpen\(false\);[\s\S]*?setEditing\(false\)/);
    assert.match(route, /function cancel\(\)[\s\S]*?resetRouteEditor\(committedRef\.current\)/);
    assert.match(route, /setCommitted\(result\.points\);\s*resetRouteEditor\(result\.points\)/);
  });

  test('placing an actual stop still shows brief contextual instruction with cancel', () => {
    assert.match(toolbar, /\{placing && canEdit && \(/);
    assert.match(toolbar, /Click the map to add a/);
    assert.match(toolbar, /aria-label="Cancel map placement"/);
  });

  test('map, elevation, itinerary and analysis data paths stay intact', () => {
    assert.match(route, /<ResizableRouteLayout enabled=\{Boolean\(renderItinerary\)\}>/);
    assert.match(route, /hoverLocation=\{hoverProfile \?/);
    assert.match(route, /\{elevationOpen && <ResizableElevationDock/);
    assert.match(route, /<ItineraryContent render=\{renderItinerary\} controls=\{routeControls\}/);
    assert.match(route, /<RouteAnalysisSection points=\{points\}/);
  });
}

// route workspace
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.resolve(testDirectory, '..');
  const read = name => fs.readFileSync(path.join(root, name), 'utf8');

  test('map workspace isolates Leaflet and drawer stacking below the sticky site navbar', () => {
    const map = read('components/builder/TripPlanner/TripRoute.tsx');
    const header = read('components/NavbarNavigation.tsx');
    assert.match(header, /sticky top-0 z-50/);
    assert.match(map, /className="relative isolate z-0 min-w-0 overflow-hidden rounded-xl border/);
    const mapBoundary = map.indexOf('className="relative isolate z-0');
    assert.ok(mapBoundary >= 0);
    assert.ok(map.indexOf('z-[1100]', mapBoundary) > mapBoundary, 'toolbar inside isolation boundary');
    assert.ok(map.indexOf('<ResizableElevationDock', mapBoundary) > mapBoundary, 'drawer inside isolation boundary');
  });

  test('compact elevation panel has no mountain icon', () => {
    const panel = read('components/builder/TripPlanner/RouteProfileDock.tsx');
    assert.doesNotMatch(panel, /\bMountain\b|<Mountain/);
    assert.match(panel, /Map-linked elevation profile|aria-label="Map-linked elevation profile"/i);
    assert.match(panel, /Elevat(?:ion|ion profile)/);
  });

  test('route editing, map profile and slope section remain functional surfaces', () => {
    const map = read('components/builder/TripPlanner/TripRoute.tsx');
    assert.match(map, /<RouteMap[\s\S]*onSelect=/);
    assert.match(map, /<ResizableElevationDock[\s\S]*<RouteProfileDock/);
    assert.match(map, /onInspectTerrain=\{inspectTerrainSection\}/);
  });
}

// route workspace
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.resolve(testDirectory, '..');
  const read = name => fs.readFileSync(path.join(root, name), 'utf8');

  test('elevation profile never paints a guessed 680px graph before measuring', () => {
    const source = read('components/builder/TripPlanner/RouteProfileDock.tsx');
    assert.doesNotMatch(source, /width: 680, height: 140/);
    assert.match(source, /useLayoutEffect/);
    assert.match(source, /getBoundingClientRect\(\)/);
    assert.match(source, /ResizeObserver/);
    assert.match(source, /dimensions && <svg/);
    assert.match(source, /max-w-\[900px\]/);
  });

  test('graph x-labels share the plot width instead of spanning the whole drawer', () => {
    const source = read('components/builder/TripPlanner/RouteProfileDock.tsx');
    assert.match(source, /mx-auto flex w-full max-w-\[900px\][^\n]+justify-between/);
    assert.match(source, /<span>0 km<\/span><span>\{fmtDistance\(route.distanceM\)\}<\/span>/);
  });

  test('zoom buttons, attribution and Ctrl+scroll hint are raised above open elevation', () => {
    const css = read('app/globals.css');
    assert.match(css, /\.leaflet-container\.trailpicker-route-map \.leaflet-bottom/);
    assert.match(css, /bottom: calc\(var\(--route-profile-inset, 0px\) \+ 8px\) !important;/);
    assert.match(css, /\.leaflet-container\.trailpicker-route-map \.trailpicker-ctrl-wheel-hint/);
    assert.match(css, /bottom: calc\(var\(--route-profile-inset, 0px\) \+ 1\.25rem\) !important;/);
    const map = read('components/builder/TripPlanner/RouteMapInner.tsx');
    assert.match(map, /<ZoomControl position="bottomleft"/);
    assert.match(map, /<CtrlWheelZoom \/>/);
  });

  test('drawer and map use identical vertical inset caps and leave visible map controls', () => {
    const dock = read('components/builder/TripPlanner/ResizableElevationDock.tsx');
    const trip = read('components/builder/TripPlanner/TripRoute.tsx');
    assert.match(dock, /calc\(100% - 170px\)/);
    assert.match(trip, /calc\(100% - 170px\)/);
    assert.match(trip, /relative isolate z-0/);
    assert.match(trip, /<RouteProfileDock/);
  });
}

// route workspace
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.resolve(testDirectory, '..');
  const read = name => fs.readFileSync(path.join(root,name), 'utf8');

  test('profile plots independently scaled axes without letterboxing during panel resizing', () => {
    const source = read('components/builder/TripPlanner/RouteProfileDock.tsx');
    assert.match(source, /viewBox=\{`0 0 \$\{width\} \$\{height\}`\} preserveAspectRatio="none"/);
    assert.doesNotMatch(source, /preserveAspectRatio="xMidYMid meet"/);
    assert.match(source, /dimensions && <svg/);
    assert.match(source, /ResizeObserver/);
    assert.match(source, /vectorEffect="non-scaling-stroke"/);
  });

  test('saved elevation height is read before mounting, not after a flash of default height', () => {
    const source = read('components/builder/TripPlanner/ResizableElevationDock.tsx');
    assert.match(source, /function initialHeight\(\)/);
    assert.match(source, /useState\(initialHeight\)/);
    assert.match(source, /useRef\(height\)/);
    assert.doesNotMatch(source, /requestAnimationFrame\(/);
    assert.match(source, /localStorage\.getItem\(STORAGE_KEY\)/);
    assert.match(source, /localStorage\.setItem\(STORAGE_KEY/);
  });

  test('map controls and distance labels retain previous v0.4.9 behavior', () => {
    const profile = read('components/builder/TripPlanner/RouteProfileDock.tsx');
    const css = read('app/globals.css');
    const route = read('components/builder/TripPlanner/TripRoute.tsx');
    assert.match(profile, /mx-auto flex w-full max-w-\[900px\]/);
    assert.match(profile, /style=\{\{ paddingLeft: LEFT, paddingRight: RIGHT \}\}/);
    assert.match(css, /route-profile-inset/);
    assert.match(route, /<ResizableElevationDock/);
    assert.match(route, /<RouteProfileDock/);
  });
}

// stop editor polish
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const src = fs.readFileSync(path.join(testDirectory, '..', 'components/builder/TripPlanner/DayStopsItinerary.tsx'), 'utf8');
  test('sunrise advisory remains linked to actual solar time and timing issue', () => {
    assert.match(src, /warning\.title === "Departure before sunrise"/);
    assert.match(src, /"Early departure"/);
    assert.match(src, /departure · Sunrise at \$\{clockLabel\(sunriseMinutes\)\}/);
    assert.match(src, /sunriseMinutes=\{dayTiming\.solar\?\.sunriseMinutes \?\? null\}/);
    assert.match(src, /warning\.severity === "warning"/);
  });
  test('expanded editor follows the bottom rounded border without overflow clipping', () => {
    assert.match(src, /rounded-b-\[11px\] border-t border-gray-100 bg-gray-50\/70 p-3/);
    assert.match(src, /rounded-xl border bg-white shadow-sm/);
  });
  test('Earlier and Later preserve move actions and have readable enabled/disabled styles', () => {
    assert.match(src, /disabled=\{route\.pending \|\| positionInDay === 0\} onClick=\{\(\) => route\.moveStop\(point\.id, -1\)\}/);
    assert.match(src, /disabled=\{route\.pending \|\| positionInDay === sameDay\.length - 1\} onClick=\{\(\) => route\.moveStop\(point\.id, 1\)\}/);
    for(const label of ['Earlier','Later']) {
      const line=src.split('\n').find(x=>x.includes('>'+label+'</button>'));
      assert.ok(line);
      assert.match(line, /font-medium text-gray-800/);
      assert.match(line, /disabled:bg-gray-50 disabled:text-gray-300/);
    }
  });
}

// stop selector
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const root = path.resolve(testDirectory, '..');
  const editor = fs.readFileSync(path.join(root, 'components/builder/TripPlanner/DayStopsItinerary.tsx'), 'utf8');
  const picker = fs.readFileSync(path.join(root, 'components/ui/Select.tsx'), 'utf8');

  test('stop editor uses one reusable popover selector for Type and Day', () => {
    assert.match(editor, /import StopSelectPicker from "\.\/StopSelectPicker"/);
    assert.match(editor, /<StopSelectPicker\s+label="Type"\s+value=\{point\.kind\}/);
    assert.match(editor, /<StopSelectPicker\s+label="Day"\s+value=\{point\.dayId \?\? ""\}/);
    const editForm = editor.split('{editing && (')[1]?.split('<StopTimePicker')[0];
    assert.ok(editForm, 'stop editor should be present');
    assert.doesNotMatch(editForm, /<select\b/);
    assert.match(editor, /\.\.\.days\.map\(\(day, i\) => \(\{ value: day\.id, label: `Day \$\{i \+ 1\}` \}\)\)/);
    assert.match(editor, /value: "", label: "Unassigned"/);
  });

  test('changing stop type and day still invokes the original update actions', () => {
    assert.match(editor, /route\.updateStop\(point\.id, \{ kind, \.\.\.\(!\["camp", "water", "resupply"\]\.includes\(kind\) \? \{ resource: undefined \} : \{\}\) \}\)/);
    assert.match(editor, /onChange=\{next => route\.assignStop\(point\.id, next \|\| null\)\}/);
    assert.match(editor, /<StopTimePicker/);
  });

  test('scheduling explanation paragraph is removed without altering time fields', () => {
    assert.doesNotMatch(editor, /Times are local to the trail/);
    assert.doesNotMatch(editor, /scheduled times stay fixed/i);
    assert.match(editor, /label=\{firstInDay \? "Departure time \(optional\)" : "Scheduled arrival \(optional\)"\}/);
    assert.match(editor, /Stop duration \(min\)/);
  });

  test('popover selector is portal based, accessible, and keyboard navigable', () => {
    assert.match(picker, /createPortal\(/);
    assert.match(picker, /aria-haspopup="listbox"/);
    assert.match(picker, /role="listbox"/);
    assert.match(picker, /role="option"/);
    assert.match(picker, /aria-selected=\{option\.value === value\}/);
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape', 'Tab']) {
      assert.ok(picker.includes(`"${key}"`), `${key} should be supported`);
    }
    assert.match(picker, /document\.addEventListener\("pointerdown", outside\)/);
    assert.match(picker, /disabled=\{disabled\}/);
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
  const parent = path.join(root, 'components/builder/TripPlanner/DayStopsItinerary.tsx');
  const source = fs.readFileSync(file, 'utf8');
  const parentSource = fs.readFileSync(parent, 'utf8');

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
  void (sandbox.module.exports);

  test('only custom time picker is used by the itinerary editor', () => {
    assert.match(parentSource, /import StopTimePicker from "\.\/StopTimePicker"/);
    assert.match(parentSource, /<StopTimePicker[\s\S]*?value=\{point\.time\}[\s\S]*?onChange=\{\(time\) => route\.updateStop\(point\.id, \{ time \}\)\}/);
    assert.doesNotMatch(parentSource, /type="time"/);
    assert.match(source, /createPortal\(/);
    assert.match(source, /aria-haspopup="dialog"/);
    assert.match(source, /Clear time/);
    assert.match(source, /onChange\(null\)/);
    assert.match(source, /onClick=\{commit\}/);
    assert.match(source, /event\.key === "Escape"/);
  });
}

// terrain compact
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const panel = fs.readFileSync(path.resolve(testDirectory, '../components/builder/TripPlanner/RouteElevationPanel.tsx'), 'utf8');

  test('notable climbs stay in Route Analysis and the gradient bars move to the map', () => {
    const dock = fs.readFileSync(path.resolve(testDirectory, '../components/builder/TripPlanner/RouteProfileDock.tsx'), 'utf8');
    assert.match(panel, /<section id="route-notable-terrain"/);
    assert.match(panel, /<details id="route-terrain-method"/);
    for(const phrase of ['Notable climbs & descents', 'terrainFindings.map', 'Locate on map', 'onInspect={onInspectTerrain}', 'routeAnalysisScope(metrics, activeDayId, breaks)']) {
      assert.ok(panel.includes(phrase), `missing ${phrase}`);
    }
    assert.doesNotMatch(panel, /<GradientBar|Gradient distribution/);
    assert.match(dock, /aria-label="Gradient legend"/);
    assert.match(dock, /buildTerrainStrokes/);
    assert.doesNotMatch(panel, /<ProfileChart|Detailed elevation & gradient analysis/);
  });

  test('terrain and hiking time are open sections, without a duplicate daily planner',()=>{
   for(const item of ['aria-label="Hiking time and breaks"','routeAnalysisScope(metrics, activeDayId, breaks)','classicNaismithMinutes'])assert.ok(panel.includes(item),`missing ${item}`);
   assert.doesNotMatch(panel,/Daily hiking analysis|Plan your hiking days|How reliable is this analysis/);
  });
}

// terrain gradient
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  
  const source = (name) => fs.readFileSync(path.join(testDirectory, '../components/builder/TripPlanner/', name), 'utf8');

  test('route analysis uses one gradient report, no duplicated elevation chart', () => {
    const panel=source('RouteElevationPanel.tsx');
    const route=source('TripRoute.tsx');
    const section=source('RouteAnalysisSection.tsx');
    const dock=source('RouteProfileDock.tsx');
    assert.match(panel, /id="route-notable-terrain"/);
    assert.match(panel, /Notable climbs & descents/);
    assert.doesNotMatch(panel, /Gradient distribution|Uphill distance|Downhill distance/);
    assert.match(dock, /aria-label="Gradient legend"/);
    assert.match(dock, /terrainStrokes.map/);
    assert.match(panel, /Locate on map/);
    assert.doesNotMatch(panel, /<ProfileChart|Detailed elevation & gradient analysis|route-elevation-detail/);
    assert.match(section, /onInspectTerrain=\{onInspectTerrain\}/);
    assert.match(route, /function inspectTerrainSection\(section: SustainedSlope\)/);
    assert.match(route, /locationAtDistance\(explorer, midpoint\)/);
    assert.match(route, /setElevationOpen\(true\)/);
    assert.match(dock, /focusedRange &&/);
  });

  test('time and breaks remain while daily schedules move to itinerary', () => {
    const panel=source('RouteElevationPanel.tsx');
    assert.match(panel, /aria-label="Hiking time and breaks"/);
    assert.doesNotMatch(panel, /Plan your hiking days/);
    assert.doesNotMatch(panel, /How reliable is this analysis/);
    assert.match(panel, /classicNaismithMinutes/);
    assert.match(panel, /routeAnalysisScope\(metrics, activeDayId, breaks\)/);
    assert.match(panel, /onBreaksChange/);
  });
}





