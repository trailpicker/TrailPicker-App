// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";


import * as dep5 from "node:fs";


import * as dep8 from "node:fs/promises";

const testBaseURL = new URL('../suite.mjs', import.meta.url).href;

// water system
{
  const test = dep1.default;
  const assert = dep2.default;
  

  void ([{id:'stream',kind:'water',dayId:'d2'}]);
  
  

  test('integration links advanced water to private plan, carried mass, trip day edits and import/clone',async()=>{
    const fs=await import('node:fs');
    const read=path=>fs.readFileSync(new URL(`../${path}`,testBaseURL),'utf8');
    const food=read('lib/food-plan.ts');const importer=read('app/build/actions.ts');
    const trip=read('lib/trip-reference-transform.ts');const planner=read('components/builder/FoodConsumablesPlanner.tsx');
    for(const token of ['readWaterPlan','validateWaterPlan','sources.water','waterPeakLiters'])assert.ok(food.includes(token),token);
    assert.ok(importer.includes('transformTripReferences'));
    assert.ok(read('lib/trip-date-change.ts').includes('transformTripReferences'));assert.ok(trip.includes('transformTripReferences'));
    assert.ok(planner.includes('WaterSystemSection'));
    assert.ok(read('lib/water-assessment-view.ts').includes('report.sources.waterPlan'), 'route assessment must use combined water transactions');
    assert.ok(planner.includes('report.sources'), 'private inventory uses shared linked resupply projections');
    assert.ok(read('lib/consumables-sources.ts').includes('materializeResupplyLedgers'));
  });
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep5;

  
  

  

  

  

  test('v117 filter editing and clean loadout preserved; scenario controls retired',()=>{
   const file=rel=>readFileSync(new URL('../'+rel,testBaseURL),'utf8');
   const ui=file('components/builder/WaterSystemSection.tsx');
   const route=file('lib/water-compatibility.ts');
   assert.match(ui,/Water filter lifetime/);
   assert.match(ui,/filterId/);
   assert.doesNotMatch(route,/What-if water scenarios/);
   assert.doesNotMatch(file("lib/water-assessment-view.ts"),/adviseCleanContainerFill/);
   assert.match(file("lib/water-advisory.ts"),/adviseCleanContainerFill/);
   assert.doesNotMatch(route,/simulateMissedRefill/);
  });
}

// water layout
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFile } = dep8;

  
  

  const read=async file=>readFile(new URL(`../components/builder/${file}`,testBaseURL),'utf8');

  test('water inventory is separate from resource settings and itinerary events',async()=>{
    const ui=await read('WaterSystemSection.tsx');const itinerary=await read('TripPlanner/ConsumablesItinerary.tsx');const event=await read('TripPlanner/ConsumableEventDialog.tsx');
    for(const name of ['Container name','Supply name','Filter name','Remaining rated capacity']) assert.ok(ui.includes(name),name);
    for(const name of ['Water overview','Daily water balance','Consumption attribution','Align linked event order','Detailed water events']) assert.ok(!ui.includes(name),name);
    assert.ok(itinerary.includes('Trip resource settings'));assert.ok(itinerary.includes('<ConsumableEventDialog'));
    assert.ok(event.includes('initialRefill'));assert.ok(ui.includes('alignWaterEventsToItinerary'));
  });

  test('daily summary and remaining balances live in itinerary without a duplicate Analysis table',async()=>{
   const planner=await read('FoodConsumablesPlanner.tsx');
   const result=await read('TripPlanner/DailyResourceSummary.tsx');
   const itinerary=await read('TripPlanner/ConsumablesItinerary.tsx');
   const analysis=await read('TripPlanner/RouteAnalysisSection.tsx');
   assert.ok(!planner.includes('<WaterParticipantSummary'));
   assert.ok(!analysis.includes('<WaterPlanningSection')); 
   assert.ok(!itinerary.includes('Daily water balance'));assert.ok(!planner.includes('Daily water balance'));assert.ok(itinerary.includes('Remaining supplies'));
   assert.ok(result.includes('report.sources.automation'));assert.ok(itinerary.includes('<DailyResourceSummary'));
   assert.ok(!planner.includes('title="Water analysis"'));
  });

  test('Mapped refills move to itinerary and other event edits still align to saved route',async()=>{
    const ui=await read('WaterSystemSection.tsx');
    const itinerary=await read('TripPlanner/DayStopsItinerary.tsx');
    assert.ok(!itinerary.includes('Plan refill'));
    assert.ok(!itinerary.includes('WaterRefillEditor'));
    assert.ok((await read('TripPlanner/ConsumablesItinerary.tsx')).includes('initialRefill:true')); 
    assert.ok(!(await read('FoodConsumablesPlanner.tsx')).includes('Plan consumption in itinerary'));
    assert.ok(!ui.includes('Mapped water stops on this day'));
    assert.ok(!ui.includes('onChange(alignWaterEventsToItinerary(plan,dayIds,points))'));
    assert.ok(ui.includes('const commit=(next:WaterPlan)=>onChange(alignWaterEventsToItinerary(next,dayIds,points))'));
    assert.ok(!ui.includes('Align linked event order ('));
  });
}

// water compatibility
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');
  const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
  const {loadSource:load}=require('./helpers/load-source.cjs');
  void (load('lib/consumables-report.ts'));

  
   void ({rateLpkm:.6,capacityL:3,reserveL:0});
  
  
  
  

  

  test('central integration and deletion wiring preserve privacy and actual views',()=>{const read=f=>fs.readFileSync(path.join(testDirectory,'..',f),'utf8');assert.match(read('lib/pack-intelligence.ts'),/if \(privateFoodPlan\)/);assert.match(read('components/builder/CompatibilityBar.tsx'),/savedRouteWaypoints:trip.routeWaypoints/);assert.match(read('components/builder/TripFoodDraft.tsx'),/plan:effectivePlan,report/);assert.match(read('components/builder/CompatibilityDetails.tsx'),/readOnly\?undefined:foodPlan/);assert.match(read('components/builder/AnalysisFindingCard.tsx'),/tab=trip#/);assert.doesNotMatch(read('components/builder/TripPlanner/DayStopsItinerary.tsx'),/Include in potential-source estimates/);for(const f of ['components/builder/CompatibilityBar.tsx','components/builder/CompatibilityDetails.tsx','components/builder/AnalysisFindingCard.tsx','components/builder/TripFoodDraft.tsx','components/builder/TripPlanner/RouteAnalysisSection.tsx','components/builder/TripPlanner/TripRoute.tsx','components/builder/TripPlanner/DayStopsItinerary.tsx','components/builder/TripPlanner/RouteMapInner.tsx','components/builder/TripPlanner/ConsumablesItinerary.tsx','lib/water-compatibility.ts','lib/water-assessment-view.ts','lib/water-system.ts','lib/pack-intelligence.ts'])assert.deepEqual(ts.transpileModule(read(f),{fileName:f,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},reportDiagnostics:true}).diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[],f);});
}

// water forecast note
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const {readFileSync} = require('node:fs');
  const path = require('node:path');
  const read = name => readFileSync(path.join(testDirectory,'..',name),'utf8');
  const {loadSource} = require('./helpers/load-source.cjs');

  test('Water plan no longer renders the redundant forecast notes block', () => {
    const ui = read('components/builder/WaterSystemSection.tsx');
    for (const label of ['Water forecast notes','Water outlook preview','Full water analysis is in Forecast']) assert.ok(!ui.includes(label));
    for (const label of ['Container name','Supply name','Filter name']) assert.ok(ui.includes(label),label);
  });

  test('Water balance calculations and Compatibility warnings survive removal of the table', () => {
    const forecast = read('components/builder/TripPlanner/ConsumablesItinerary.tsx');
    const planner = read('components/builder/FoodConsumablesPlanner.tsx');
    assert.ok(!planner.includes('<WaterParticipantSummary'));
    assert.ok(!forecast.includes('Daily water balance'));assert.ok(!planner.includes('Daily water balance'));assert.ok(forecast.includes('Remaining supplies'));
    assert.ok(!forecast.includes('waterDay.warnings.map'));
    assert.ok(!forecast.includes('waterProjection.warnings.map'));
    const {projectWaterPlan} = loadSource('lib/water-system.ts');
    const result = projectWaterPlan({startingLiters:0,countInPack:true,reserveLiters:0,containers:[{id:'b',name:'Bottle',kind:'clean',capacityL:1,startingLiters:0}],events:[{id:'e',dayId:'d',position:1,kind:'consume',liters:1,containerId:'b'}]},['d']);
    assert.equal(result.totalShortfallLiters,1);
    assert.ok(result.days[0].warnings.some(w=>w.includes('could not be fully completed')));
    assert.match(read('lib/water-compatibility.ts'),/if\(d.shortfallLiters>0\)add\('ledger-shortfall'/);
    assert.match(read('lib/pack-intelligence.ts'),/findings.push\(\.\.\.waterCompatibilityFindings\(/);
  });
}



// water
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const {readFileSync} = require('node:fs');
  const {join} = require('node:path');
  
  const root = join(testDirectory,'..');

  

  

  

  

  test('v146 UI keeps treatment, refill events, and meal water while simplifying the default layout',()=>{
    const ui=readFileSync(join(root,'components/builder/WaterSystemSection.tsx'),'utf8');
    const parent=readFileSync(join(root,'components/builder/FoodConsumablesPlanner.tsx'),'utf8');
    const rate=readFileSync(join(root,'components/builder/WaterRateSettings.tsx'),'utf8');
    for(const text of ['Container name','Supply name','Filter name','Remaining rated capacity'])
      assert.ok(ui.includes(text),`Missing: ${text}`);
    const daily=readFileSync(join(root,'components/builder/TripPlanner/DailyResourceSummary.tsx'),'utf8');const itinerary=readFileSync(join(root,'components/builder/TripPlanner/ConsumablesItinerary.tsx'),'utf8');assert.ok(!daily.includes('Schedule missing meal water'));assert.ok(!daily.includes('role="progressbar"'));assert.ok(daily.includes('report.sources.automation'));assert.ok(itinerary.includes('Remaining supplies'));assert.ok(daily.includes('dailyWaterWarning(report,dayId)'));assert.ok(readFileSync(join(root,'lib/daily-resource-summary.ts'),'utf8').includes('Water balance uncertain'));assert.ok(!parent.includes('view="settings"'));assert.ok(itinerary.includes('Minimum clean-water reserve'));assert.ok(!daily.includes('Minimum clean-water reserve'));
    assert.ok(rate.includes('L/km/person'));
    assert.ok(rate.includes('Save settings'));
  });
}






