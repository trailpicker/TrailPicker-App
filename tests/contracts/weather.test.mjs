// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
void (createSuiteRequire(new URL('../suite.cjs', import.meta.url)));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "node:fs";
import * as dep4 from "node:url";
import * as dep5 from "node:path";
const testBaseURL = new URL('../suite.mjs', import.meta.url).href;

// day forecast bottom location
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep3;
  const { fileURLToPath } = dep4;
  const { resolve, dirname } = dep5;

  const src = readFileSync(resolve(dirname(fileURLToPath(testBaseURL)), '../components/builder/TripPlanner/WeatherPanel.tsx'), 'utf8');
  const daily = src.split('  if (date) {')[1]?.split('\n  return (\n    <section id="weather"')[0] ?? '';

  test('location selector is visible, full width and AFTER the weather summary but BEFORE alerts', () => {
    const summary = daily.indexOf('<SkyIcon kind={condition.kind}');
    const location = daily.indexOf('label="Day forecast location"');
    const alerts = daily.indexOf('{actualAlerts.length > 0 &&');
    assert.ok(summary >= 0 && location > summary && alerts > location);
    assert.match(daily, /<StopSelectPicker/);
    assert.match(daily, /hideLabel/);
    assert.match(daily, /value=\{point.id\}/);
    assert.match(daily, /setSelected\(nextId\)/);
    assert.doesNotMatch(daily, /SlidersHorizontal|locationOpen/);
  });

  test('unknown or unavailable daily forecast displays question mark icon', () => {
    assert.match(daily, /!forecastAvailable \|\| !hasNumbers \? \(/);
    assert.match(daily, /<CircleHelp aria-hidden="true" className="h-9 w-9 shrink-0 text-gray-400" \/>/);
    assert.match(daily, /Forecast unavailable/);
    assert.match(src, /default: return <CircleHelp/);
  });

  test('temperature stays left with precipitation and wind on right', () => {
    assert.match(daily, /<SkyIcon kind=\{condition.kind\}/);
    assert.match(daily, /ml-auto flex flex-wrap items-center justify-end/);
    assert.match(daily, /Precip\. \{number\(day.pop, "%"\)\}/);
    assert.match(daily, /dailyPrecip\(day\)/);
    assert.match(daily, /Wind \{wind\(day.wind\)\}/);
  });

  test('compact expandable ECCC alert and no unique waypoint warning', () => {
    assert.match(daily, /\{actualAlerts.length > 0 && \(\s*<details/);
    assert.match(daily, /<summary className=/);
    assert.doesNotMatch(daily, /No unique waypoint matches/);
  });

  test('main forecast uses a daily carousel and selected-day details', () => {
    assert.match(src, /Forecast by day/);
    assert.doesNotMatch(src, /Weather considerations|forecastHints|tripDayForecast/);
    assert.match(src, /aria-pressed=\{active\}/);
    assert.match(src, /Selected day forecast/);
    assert.match(src, /<TemperatureCurve/);
    assert.doesNotMatch(src, /Next sampled forecast|Model time steps/);
    assert.match(src, /!engine && \(data.sampleDensity!=="detail"/);
  });
}

// day forecast integrated
{
  const require = suiteRequire;
  
  const test = require("node:test");
  const assert = require("node:assert/strict");
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.resolve(testDirectory, "..");
  const itinerary = fs.readFileSync(path.join(root, "components/builder/TripPlanner/DayStopsItinerary.tsx"), "utf8");
  const weather = fs.readFileSync(path.join(root, "components/builder/TripPlanner/WeatherPanel.tsx"), "utf8");

  test("Day Forecast passes solar data into its existing weather panel", () => {
    assert.match(itinerary, /<WeatherPanel[\s\S]*?daylight=\{forecastSolar\}/);
    assert.doesNotMatch(itinerary, /Approximate solar times at the selected forecast location/);
    assert.doesNotMatch(itinerary, /Terrain and weather can reduce usable daylight/);
    assert.doesNotMatch(itinerary, /<Sunset\b/);
  });

  test("Sunrise and sunset render within the weather card, after its location selector", () => {
    const start = weather.indexOf('aria-label={`Day forecast for');
    const end = weather.indexOf('id="weather"', start);
    const dayBranch = weather.slice(start, end);
    const selector = dayBranch.indexOf('label="Day forecast location"');
    const sunrise = dayBranch.indexOf('<Sunrise');
    const sunset = dayBranch.indexOf('<Sunset');
    const closingCard = dayBranch.indexOf('</section>');
    assert.ok(start >= 0 && selector >= 0 && sunrise > selector && sunset > sunrise && closingCard > sunset);
    assert.match(dayBranch, /<p className="mt-1\.5 text-\[11px\] text-gray-500">Times from \{daylight\.zone\}<\/p>/);
    assert.match(dayBranch, /\{daylight && \(/);
  });

  test("Solar times still render when weather data is out of forecast range", () => {
    const dayBranch = weather.slice(weather.indexOf('aria-label={`Day forecast for'),weather.indexOf('id="weather"'));
    assert.ok(dayBranch.indexOf('{daylight && (') > dayBranch.indexOf('!forecastAvailable || !hasNumbers'));
    assert.match(dayBranch, /daylight\.sunriseMinutes/);
    assert.match(dayBranch, /daylight\.sunsetMinutes/);
  });

  test("Trip-wide WeatherPanel remains unchanged unless an itinerary passes daylight", () => {
    assert.match(weather, /daylight\?: DaylightResult \| null;/);
    assert.equal((itinerary.match(/<WeatherPanel/g)||[]).length,1);
    assert.equal((weather.match(/Times from \{daylight\.zone\}/g)||[]).length,1);
  });
}

// day forecast location picker
{
  const require = suiteRequire;
  
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const base = path.resolve(testDirectory, '..');
  const read = rel => fs.readFileSync(path.join(base, rel), 'utf8');
  const panel = read('components/builder/TripPlanner/WeatherPanel.tsx');
  const picker = read('components/ui/Select.tsx');
  const locations = read('lib/weather/locations.ts');
  const day = panel.slice(panel.indexOf('aria-label={`Day forecast for'), panel.indexOf('id="weather"'));
  const tripWide = panel.slice(panel.indexOf('id="weather"'));

  test('Day Forecast reuses the existing StopSelectPicker, not a native select', () => {
    assert.match(day, /<StopSelectPicker[\s\S]*?label="Day forecast location"[\s\S]*?hideLabel/);
    assert.doesNotMatch(day, /<select\b/);
    assert.match(day, /value=\{point\.id\}/);
  });
  test('Stop icons derive from the actual waypoint kind and reuse WaypointIcon', () => {
    assert.match(locations, /kind\?: Waypoint\["kind"\]/);
    assert.match(locations, /kind: p\.kind/);
    assert.match(day, /item\.kind \? \(/);
    assert.match(day, /<WaypointIcon kind=\{item\.kind\}/);
    assert.match(day, /waypointType\(item\.kind\)\.color/);
    assert.match(day, /<MapPin className="h-4 w-4 text-gray-500"/);
  });
  test('Selecting a forecast stop keeps the existing forecast behavior', () => {
    assert.match(day, /setSelected\(nextId\)/);
    assert.match(day, /onLocationChange\?\.\(nextPoint\)/);
    assert.match(day, /setDetailsError\(""\)/);
  });
  test('Shared selector optionally hides its visual label without losing accessibility', () => {
    assert.match(picker, /hideLabel\?: boolean/);
    assert.match(picker, /hideLabel \? "sr-only"/);
    assert.match(picker, /aria-label=\{ariaLabel \?\? label\}/);
    assert.match(picker, /aria-haspopup="listbox"/);
  });
  test('Trip-wide Weather location selector uses the shared form adapter and daylight stays in panel', () => {
    assert.match(tripWide, /<FormSelect\b/);
    assert.match(day, /Times from \{daylight\.zone\}/);
    assert.match(day, /<Sunrise/);
    assert.match(day, /<Sunset/);
  });
}



// v213 visual and interaction contracts; no changes to the itinerary branch.
{
  const test=dep1.default,assert=dep2.default;
  const src=dep3.readFileSync(dep4.fileURLToPath(new URL('../../components/builder/TripPlanner/WeatherPanel.tsx',import.meta.url)),'utf8');
  const main=src.slice(src.indexOf('id="weather"'));
  test('unified forecast strip has seven-day sizing, arrow state and unobtrusive selection',()=>{
    assert.match(main,/basis-\[max\(103px,calc\(100%\/7\)\)\]/);
    assert.match(main,/after:bg-green-700/);
    assert.match(main,/scrollbar-width:none/);
    assert.match(main,/<StripArrows label="forecast days"/);
    assert.match(main,/forecastSky\(data.hourly/);
  });
  test('temperature and precipitation chart shares timestamps and preserves missing coverage',()=>{
    assert.match(main,/temperatureSegments\(slots/);
    assert.match(main,/hourly\?precipitationBars\(slots\):\[\]/);
    assert.match(main,/Precipitation unavailable/);
    assert.match(main,/data-forecast-hour/);
    assert.match(main,/onSelect=\{time=>chooseHour\(time,true\)\}/);
    assert.match(src,/approximateDaylight\(selectedDate,/);
  });
}

// v214: concise forecast attribution, using only the selected day's models.
{
  const test=dep1.default,assert=dep2.default;
  const src=dep3.readFileSync(dep4.fileURLToPath(new URL('../../components/builder/TripPlanner/WeatherPanel.tsx',import.meta.url)),'utf8');
  const footer=src.slice(src.indexOf('<footer className="text-xs leading-relaxed text-gray-500">'),src.indexOf('</footer>'));
  test('weather footer has concise source and forecast limitations, no diagnostics disclosure',()=>{
    assert.match(footer,/Source: ECCC/);
    assert.match(footer,/via TrailPicker Weather Engine/);
    assert.match(footer,/Forecasts are model-based and may differ from actual trail conditions\./);
    assert.match(footer,/engine && " Some hourly values are interpolated\."/);
    assert.doesNotMatch(footer,/<details|Forecast information|modelsAvailable|engineCoverage|engineTransitions|engineWarnings/);
    assert.match(src,/Total precipitation, including snow as melted water\./);
  });
  test('footer attributes only selected-day models and distinguishes missing forecasts',()=>{
    assert.match(src,/const footerModels = selectedDay\?\.samples \? \[\.\.\.new Set\(selectedDay\.model\.split\("\/"\)/);
    assert.match(footer,/footerModels.length === 1 \? "Model used" : "Models used"/);
    assert.match(footer,/footerModels.join\(", "\) \|\| "Unavailable"/);
    assert.match(footer,/terrain or avalanche hazards/);
  });
}

// v215: remove generic considerations, retain official alert and coverage states.
{
  const test=dep1.default,assert=dep2.default;
  const src=dep3.readFileSync(dep4.fileURLToPath(new URL('../../components/builder/TripPlanner/WeatherPanel.tsx',import.meta.url)),'utf8');
  const main=src.slice(src.indexOf('id="weather"'));
  test('official alerts remain conditional and unknown alert status remains visible',()=>{
    assert.match(main,/\{warningCount > 0 &&/);
    assert.match(main,/data\.alerts\.items\.map/);
    assert.match(main,/data\.alerts\.status !== "ok"/);
    assert.match(main,/Your trip dates are outside the available forecast/);
    assert.match(main,/No forecast samples for this day/);
    assert.doesNotMatch(main,/Weather considerations|hints\.map/);
  });
}

// v216: final weather polish; keep data gaps and chart interactions.
{
  const test=dep1.default,assert=dep2.default;
  const src=dep3.readFileSync(dep4.fileURLToPath(new URL('../../components/builder/TripPlanner/WeatherPanel.tsx',import.meta.url)),'utf8');
  const main=src.slice(src.indexOf('id="weather"'));
  test('hour strip has no redundant heading or metric footnote, keeps accessible navigation',()=>{
    assert.doesNotMatch(main,/Conditions by hour|Temperature · \{engine\?|Est\. = estimated values/);
    assert.match(main,/<StripArrows label="forecast hours"/);
    assert.match(main,/aria-label="Weather by hour"/);
    assert.match(main,/Precipitation during the preceding hour/);
    assert.match(main,/preceding-hour precipitation/);
    assert.match(main,/hour\?\.precipMm\?\?0:hour\?\.pop\?\?0\)>0\?"text-blue-700":"text-gray-500"/);
  });
  test('dry-day collapse is based on actual coverage, and chart shares strip time format',()=>{
    assert.match(main,/completeDay=\{dayCoverage\(selectedDay,engine\)==="available"/);
    assert.match(main,/selectedDay.precipCoveredHours/);
    assert.match(main,/precipitationChartState\(bars,completeDay\)/);
    assert.match(main,/base=showPrecip\?precipBottom:bottom/);
    assert.match(main,/showPrecip&&maxPrecip===0/);
    assert.match(main,/Hourly precipitation unavailable/);
    assert.match(main,/formatForecastHour\(time,zone\)/);
    assert.match(main,/hourLabel\(slot.time,zone\)/);
    assert.doesNotMatch(main,/compactHour/);
  });
}


// v252: shared precipitation scale, concise hourly labels and location display.
{
  const test=dep1.default,assert=dep2.default;
  const src=dep3.readFileSync(dep4.fileURLToPath(new URL('../../components/builder/TripPlanner/WeatherPanel.tsx',import.meta.url)),'utf8');
  const main=src.slice(src.indexOf('id="weather"'));
  test('precipitation height is based on all forecast hours, not the current day peak',()=>{
    assert.match(src,/precipitationScaleMax\(data\?\.hourly \?\? \[\]\)/);
    assert.match(main,/precipScale=\{precipScale\}/);
    assert.match(main,/precipitationBarHeight\(bar.value,precipScale,precipBottom-precipTop\)/);
    assert.doesNotMatch(main,/bar.value\/maxPrecip|Math.max\(1.5,bar.value/);
  });
  test('hour strip removes repeated estimate badges but retains accessible estimate context',()=>{
    assert.doesNotMatch(main,/"Est\."/);
    assert.match(main,/Contains estimated fields/);
    assert.match(main,/Some hourly values are interpolated/);
    assert.match(main,/Model change/);
  });
  test('location picker shortens display labels but selects original waypoint ids',()=>{
    assert.match(main,/value=\{item.id\}>\{locationLabels.get\(item.id\) \?\? item.name\}/);
    assert.match(main,/title=\{point\?\.name\}/);
    assert.match(main,/onLocationChange\?\.\(nextPoint\)/);
  });
}

// v252.hotfix1: shared Overview labels and visible trace precipitation.
{
  const test=dep1.default,assert=dep2.default;
  const read=path=>dep3.readFileSync(new URL('../../'+path,import.meta.url),'utf8');
  test('both forecast selectors use the same Overview formatter and preserve point identity',()=>{
    const panel=read('components/builder/TripPlanner/WeatherPanel.tsx');
    assert.match(read('lib/weather/day-view.ts'),/wildernessLocationLabel\(point.name.trim\(\) \|\| 'Trip location', point.destinationId\)/);
    assert.match(read('lib/weather/locations.ts'),/destinationId: build.destinationId/);
    assert.match(read('components/builder/TripPlanner/TripSummaryCard.tsx'),/wildernessLocationLabel\(build.location, build.destinationId\)/);
    assert.match(panel,/label: locationLabels.get\(item.id\) \?\? item.name/);
    assert.match(panel,/value=\{item.id\}>\{locationLabels.get\(item.id\) \?\? item.name\}/);
  });
  test('trace markers retain the original precipitation amount and distinguish unavailable data',()=>{
    const panel=read('components/builder/TripPlanner/WeatherPanel.tsx');
    assert.match(panel,/Positive amounts below 0.1 mm are shown as fixed small markers/);
    assert.match(panel,/bar.value==null\?<line/);
    assert.match(panel,/bar.value>0\?<rect/);
    assert.match(panel,/value > 0 && value < 0.1 \? "<0.1"/);
  });
}
