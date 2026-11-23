const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
const root = join(__dirname, '..');
const text = (path) => readFileSync(join(root,path),'utf8');
const file = 'components/builder/FoodConsumablesPlanner.tsx';
const src = text(file);

test('v141 Plan editor is valid TSX', () => {
  const result = ts.transpileModule(src, {
    fileName:file, reportDiagnostics:true,
    compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX},
  });
  assert.deepEqual((result.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error),[]);
});

test('Plan has exactly one resource selector and resupply is a cross-resource action', () => {
  assert.match(src,/id="consumables-plan-heading"/);
  for(const name of ['Food & meals','Water','Fuel','Other']) assert.match(src,new RegExp(`label: "${name}"`));
  assert.equal((src.match(/role="tablist"/g)||[]).length,1);
  assert.match(src,/aria-label="Supply type"/);
  assert.match(src,/aria-controls="consumables-resupply-editor"/);
  assert.match(src,/onResourceKeyDown/);
  assert.doesNotMatch(src,/id: "resupply", label:/);
  assert.doesNotMatch(src,/accordionHeader\(/);
});

test('Food and meals remain mounted when Water, Fuel, Other, or Resupply is selected',()=>{
  assert.match(src,/hidden=\{resource!=="food"\}/);
  assert.match(src,/FoodInventorySection buildId=\{trip\.id\}/);
  assert.match(src,/MealPlanningSection buildId=\{trip\.id\}/);
  assert.match(src,/hidden=\{resupplyOpen\}/);
  assert.match(src,/hidden=\{!resupplyOpen\}/);
  assert.match(src,/window\.addEventListener\(FOOD_INVENTORY_IMPORT,revealFood\)/);
  assert.match(src,/window\.addEventListener\(MEAL_TEMPLATE_IMPORT,revealFood\)/);
});

test('Shared editors preserve resource and resupply state management',()=>{
  for(const component of ['WaterSystemSection','WaterPlanningSection','FuelPlanningSection','OtherConsumablesSection','ResupplyPlanningSection']) {
    assert.match(src,new RegExp(`<${component}\\b`));
  }
  for(const expression of ['updateWater','updatePlan({...plan,fuelPlan})','updatePlan({...plan,otherConsumables})','updatePlan({...plan,resupplyPlan})']) {
    assert.ok(src.includes(expression),expression);
  }
  assert.doesNotMatch(src,/StopSelectPicker label="Pickup waypoint"/);
  assert.doesNotMatch(src,/function addResupply\(/); // no duplicate pickup editor
});

test('Forecast remains based on the original ledger and includes timeline',()=>{
  assert.match(src,/projectFoodPlan\(plan, dayIds, route, pack\.baseGrams, pack\.consumableGrams\)/);
  assert.match(src,/materializeResupplyLedgers\(plan\.resupplyPlan,plan\.water,plan\.fuelPlan,dayIds,route\)/);
  const forecastIndex=src.indexOf('id="consumable-forecast-heading"');
  const timelineIndex=src.indexOf('<UnifiedConsumptionTimeline ');
  assert.ok(timelineIndex>forecastIndex);
  for(const component of ['UnifiedVisualAnalysis','UnifiedForecastScenarios','UnifiedCarriedWeight']) assert.match(src,new RegExp(`<${component}\\b`));
});
