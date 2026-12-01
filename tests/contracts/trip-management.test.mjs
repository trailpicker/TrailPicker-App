// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// campsites water retirement
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  
  const root = path.resolve(testDirectory, '..');
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

  test('water reliability without observation date edits on original waypoint; campsite annotations editor removed', () => {
    const itinerary = read('components/builder/TripPlanner/DayStopsItinerary.tsx');
    for (const token of ['WaterSourceEditor', 'resource?.waterReliability', 'Source reliability', 'resource:{...resource,...changes}']) {
      assert.ok(itinerary.includes(token), token);
    }
    assert.match(itinerary, /route\.updateStop\(point\.id/);
    assert.doesNotMatch(itinerary, /Campsite details|ResourceDetailsEditor|Campsite facilities/);
    assert.doesNotMatch(itinerary, /Water source details/);
    assert.doesNotMatch(itinerary, /Source observations|Water observations/);
    assert.doesNotMatch(itinerary, /Last checked|Recently checked/);
    assert.match(itinerary, /value: "reliable", label: "Reliable"/);
    assert.doesNotMatch(itinerary, /Resupply details|WaterRefillEditor|Assign meal/);
  });

  
}

// export import toolbar
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const { readFileSync } = require('node:fs');
  const { resolve } = require('node:path');
  const read = file => readFileSync(resolve(testDirectory, '..', file), 'utf8');
  const toolbar = read('components/builder/BuildDataTools.tsx');
  const route = read('components/builder/TripPlanner/TripRoute.tsx');
  const bridge = read('lib/trip-export-events.ts');
  const server = read('lib/trip-export-actions.ts');

  test('toolbar is the only home for the four export formats', () => {
    for (const name of ['TrailPicker backup', 'Trip document', 'GPX route', 'Spreadsheet (CSV)']) {
      assert.ok(toolbar.includes(name), `${name} option missing`);
    }
    assert.match(toolbar, /role="menu"/);
    assert.match(toolbar, /tool === "trip-document"/);
    assert.match(toolbar, /tool === "csv-export"/);
    assert.match(toolbar, /tool === "gpx-export"/);
    assert.doesNotMatch(route, /Print & export|Open printable itinerary|Logistics CSV|Campsites CSV|Packing checklist CSV|aria-label="Print and export"/);
  });

  test('JSON backup and both import paths remain available', () => {
    assert.match(toolbar, /getBuildExport\(buildId\)/);
    assert.match(toolbar, /inspectImport\(text\)/);
    assert.match(toolbar, /importBuildItems\(formData\)/);
    assert.match(toolbar, /startGpxAction\(action\)/);
    assert.match(toolbar, /importGpx\(await file\.text\(\), gpxDayId \|\| null\)/);
    assert.match(toolbar, /GPX_TOOLBAR_IMPORT/);
    assert.match(toolbar, /GPX_TOOLBAR_EXPORT/);
    assert.match(toolbar, /No(thing)? to export yet/);
  });

  test('export bridge uses live Trip Planner data, otherwise an authenticated saved projection', () => {
    assert.match(bridge, /TRIP_EXPORT_REQUEST/);
    assert.match(route, /window\.addEventListener\(TRIP_EXPORT_REQUEST/);
    assert.match(route, /liveExportRef\.current = liveExport/);
    assert.match(toolbar, /liveTripExport\(\) \?\? getTripExportData\(buildId\)/);
    assert.match(server, /requireBuildAccess\(buildId\)/);
    assert.match(server, /readPrivateResources\(build\.tripLogistics\)/);
    assert.match(server, /analyzePack\(build\.items\)/);
  });

  test('document sections and private details are explicitly selectable', () => {
    for (const name of ['itinerary','resources','logistics','packing']) assert.match(toolbar, new RegExp(`"${name}"`));
    assert.match(toolbar, /checked=\{includePrivate\}/);
    assert.match(toolbar, /printableTripHtml\(data, includePrivate, documentSections/);
    assert.match(toolbar, /window\.open\("", "_blank"\)/);
  });
}

// import export
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const root = path.resolve(testDirectory, '..');
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

  // Check the actual files used by the installable update, not a disconnected mockup.

  test('v140 Food Inventory export matches GPX card pattern and offers JSON only', () => {
    const src = read('components/builder/BuildDataTools.tsx');
    const card = src.slice(src.indexOf('{tool === "food-export"'), src.indexOf('{tool === "meal-export"'));
    assert.match(card, /rounded-xl border border-gray-200 p-5/);
    assert.match(card, /Download JSON/);
    assert.match(card, /runFoodExport\(\)/);
    assert.doesNotMatch(card, /runFoodExport\("csv"\)|Download CSV|sm:grid-cols-2/);
  });

  test('v140 CSV hub includes full food inventory using the existing CSV serializer', () => {
    const src = read('components/builder/BuildDataTools.tsx');
    assert.match(src, /type CsvKind = .*"food"/);
    assert.match(src, /\["food", "Food inventory", "Individual foods, quantities, weights and packaging"\]/);
    assert.match(src, /csvKind === "food" \? exportFoodInventoryCSVSafe\(await currentFoods\(\)\)/);
    assert.match(src, /csvKind !== "packing" && csvKind !== "food"/);
    assert.match(src, /FOOD_INVENTORY_EXPORT_REQUEST/);
    assert.doesNotMatch(read('components/builder/FoodInventorySection.tsx'), /Export JSON<\/button>|Export CSV<\/button>/);
  });

  test('v140 meal templates appear in both toolbar menus, not in Meal Planning', () => {
    const toolbar = read('components/builder/BuildDataTools.tsx');
    const meal = read('components/builder/MealPlanningSection.tsx');
    assert.match(toolbar, /action === "import" \? startMealImport\(\) : open\("meal-export"\)/);
    assert.match(toolbar, /validateMealLibrary\(JSON\.parse\(contents\)\)/);
    assert.match(toolbar, /getRemoteMealLibrary\(\)/);
    assert.match(toolbar, /MEAL_TEMPLATE_EXPORT_REQUEST/);
    assert.match(toolbar, /MEAL_TEMPLATE_PENDING_PREFIX/);
    assert.match(meal, /window\.addEventListener\(MEAL_TEMPLATE_IMPORT/);
    assert.match(meal, /window\.addEventListener\(MEAL_TEMPLATE_EXPORT_REQUEST/);
    assert.match(meal, /importRecipesRef\.current\(request\)/);
    assert.match(meal, /Save to My Meals/);
    assert.doesNotMatch(meal, /Reusable meal templates/);
    assert.match(read('app/profile/layout.tsx'), /\/profile\/meals/);
    assert.match(read('components/profile/MyMealsLibrary.tsx'), /Create meal/);
    assert.match(read('components/builder/TripPlanner/ConsumableEventDialog.tsx'), /My Meals|MyMealsTripPicker/);
    assert.doesNotMatch(meal, /> Import JSON<\/button>|> Export JSON<\/button>/);
    assert.match(read('components/builder/TripPlanner/ConsumablesItinerary.tsx'), /ConsumableEventDialog/);
    assert.doesNotMatch(read('components/builder/FoodConsumablesPlanner.tsx'), /<MealPlanningSection/);
  });

  // Exercise the existing engine, including the versioned reimport schema.

  
}

// Current trip information and shared reservation editor.
{
  const require=suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');
  const path=require('node:path');
  const read=f=>fs.readFileSync(path.resolve(testDirectory,'..',f),'utf8');
  const datePicker=read('components/build/DateRangePicker.tsx');
  test('controlled date picker preserves the original trip-details form path',()=>{
    assert.match(datePicker,/const controlled = startValue !== undefined \|\| endValue !== undefined/);
    assert.match(datePicker,/const start = controlled \? parseDate\(startValue\) : localStart/);
    assert.match(datePicker,/onChange\?\.\(nextStart \? dateValue\(nextStart\) : ""/);
    assert.match(datePicker,/disabled=\{isPast && !allowPast\}/);
    assert.match(datePicker,/name=\{startName\}/);
  });

  test('Trip information is embedded in regular itinerary, not a separate logistics page',()=>{
    const itinerary=read('components/builder/TripPlanner/DayStopsItinerary.tsx');
    const info=read('components/builder/TripPlanner/TripInformation.tsx');
    const planner=read('components/builder/TripPlanner/TripPlanner.tsx');
    assert.match(itinerary,/<TripInformation/);
    assert.match(itinerary,/<BookingList stop=\{point\}/);
    assert.match(info,/PlannerDialog/);
    assert.doesNotMatch(planner,/<TripLogistics/);
  });
  test('reservation editor reuses shared dialog, explicit save, and validated stored waypoint identity',()=>{
    const editor=read('components/builder/TripPlanner/PermitReservationManager.tsx');
    assert.match(editor,/PlannerDialog/);
    assert.match(editor,/saveTripBooking/);
    assert.match(editor,/waypointId/);
    assert.match(editor,/expectedEditToken/);
    assert.doesNotMatch(editor,/addBookingCampsiteStop/);
  });
}
