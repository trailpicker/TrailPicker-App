// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// combined plan
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');

  const root = join(testDirectory, '..');
  const text = (path) => readFileSync(join(root,path),'utf8');
  const file = 'components/builder/FoodConsumablesPlanner.tsx';
  const src = text(file);

  test('Forecast remains based on shared ledger; event inspection belongs to itinerary',()=>{
    assert.match(src,/const forecast=report\.food/);
    assert.match(src,/report\.sources/);
    assert.doesNotMatch(src,/<UnifiedConsumptionTimeline /);
    assert.match(text('components/builder/UnifiedCarriedWeight.tsx'),/Inspect events in itinerary/);
    assert.match(text('components/builder/TripPlanner/ConsumablesItinerary.tsx'),/report\.itineraryEvents/);
    for(const component of ['UnifiedCarriedWeight']) assert.match(src,new RegExp(`<${component}\\b`));
  });
}

// consumables itinerary
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');

  

  void (['d1','d2']); const stop=(id,dayId='d1',kind='stop')=>({id,name:id,dayId,kind}); void ([stop('a'),stop('b','d1','water'),stop('c','d1','resupply'),stop('d','d2')]);

  
  

  

  test('workspace has a single mode controller and uses shared editors and ledger instead of a separate route',()=>{const read=f=>fs.readFileSync(path.join(testDirectory,'..',f),'utf8');const c=read('components/builder/TripPlanner/ConsumablesItinerary.tsx'),r=read('components/builder/TripPlanner/TripRoute.tsx'),d=read('components/builder/TripPlanner/DayStopsItinerary.tsx');assert.match(c,/useTripFoodDraft\(\)/);assert.doesNotMatch(c,/<WaterSystemSection|<FuelEventsSection|<WaterRefillEditor/);assert.match(c,/<ConsumableEventDialog/);assert.match(c,/<EventAddMenu/);assert.match(r,/setResourceFilter/);assert.match(d,/<ConsumablesItinerary/);for(const file of ['components/builder/TripPlanner/ConsumablesItinerary.tsx','components/builder/TripPlanner/TripRoute.tsx','components/builder/TripPlanner/DayStopsItinerary.tsx','components/builder/WaterSystemSection.tsx','components/builder/TripPlanner/ConsumableEventDialog.tsx'])assert.deepEqual(ts.transpileModule(read(file),{fileName:file,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},reportDiagnostics:true}).diagnostics.filter(x=>x.category===ts.DiagnosticCategory.Error),[],file);});
}

// itinerary ledger
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');
  const path=require('node:path');
  const ts=require('typescript');

  

  

  

  

  

  

  

  test('Analysis has navigation only; public preview and shared projection modules remain',()=>{const read=file=>fs.readFileSync(path.join(testDirectory,'..',file),'utf8');const planner=read('components/builder/FoodConsumablesPlanner.tsx');assert.doesNotMatch(planner,/UnifiedConsumptionTimeline/);assert.match(planner,/openChronology\("all"\)/);assert.match(read('components/builder/TripPlanner/TripPlanner.tsx'),/<ConsumablesTimeline /);assert.ok(fs.existsSync(path.join(testDirectory,'../lib/unified-consumables.ts')));for(const file of ['components/builder/FoodConsumablesPlanner.tsx','components/builder/TripPlanner/ConsumablesItinerary.tsx','components/builder/TripPlanner/ItineraryWarnings.tsx','lib/consumables-report.ts','lib/itinerary-ledger-view.ts','lib/itinerary-consumables.ts'])assert.deepEqual(ts.transpileModule(read(file),{fileName:file,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},reportDiagnostics:true}).diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[],file);});
}

// scenario ui retirement
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
  const root=path.resolve(testDirectory,'..');
  const read=f=>fs.readFileSync(path.join(root,f),'utf8');
  test('scenario UI is retired, remaining analysis and itinerary link are intact',()=>{
   const s=read('components/builder/FoodConsumablesPlanner.tsx');
   assert.equal(fs.existsSync(path.join(root,'components/builder/UnifiedForecastScenarios.tsx')),false);
   assert.doesNotMatch(s,/UnifiedForecastScenarios|GitCompare|title="Scenarios"/);
   for(const text of ['report.sources','<UnifiedCarriedWeight'])assert.ok(s.includes(text),text);
   assert.match(read('components/builder/UnifiedCarriedWeight.tsx'),/Inspect events in itinerary/);
   assert.deepEqual(ts.transpileModule(s,{fileName:'FoodConsumablesPlanner.tsx',compilerOptions:{jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true}).diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[]);
  });
}

// weight consolidation
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs'),path=require('node:path');
  const {loadSource:load}=require('./helpers/load-source.cjs');
  void (load('lib/consumables-report.ts'));
  const root=path.resolve(testDirectory,'..');

  

  
  
  
  

  

  

  test('only one private weight presentation remains and public preview is not replaced',()=>{
   const planner=fs.readFileSync(path.join(root,'components/builder/FoodConsumablesPlanner.tsx'),'utf8');assert.equal((planner.match(/<UnifiedCarriedWeight\b/g)||[]).length,1);assert.doesNotMatch(planner,/UnifiedVisualAnalysis|Carried weight over time|analysisDayId/);
   assert.equal(fs.existsSync(path.join(root,'components/builder/UnifiedVisualAnalysis.tsx')),false);assert.match(fs.readFileSync(path.join(root,'components/builder/TripPlanner/TripPlanner.tsx'),'utf8'),/<ConsumablesTimeline /);
  });
}


