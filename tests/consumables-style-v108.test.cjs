const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
const root = join(__dirname, '..');
const read = rel => readFileSync(join(root,rel),'utf8');
const ui = read('components/builder/FoodConsumablesPlanner.tsx');
const route = read('components/builder/TripPlanner/TripRoute.tsx');
const weather = read('components/builder/TripPlanner/WeatherPanel.tsx');

test('v108 matches Route and Weather page hierarchy, NOT Logistics divided list', () => {
  for (const shared of ['text-xl font-bold text-gray-950', 'border-b border-gray-200 pb-6', 'rounded-xl border border-gray-200 bg-white']) {
    assert.ok(ui.includes(shared),`Consumables missing ${shared}`);
    assert.ok((route+weather).includes(shared),`Route/Weather reference missing ${shared}`);
  }
  assert.ok(weather.includes('bg-gray-50/60'));
  assert.ok(ui.includes('bg-gray-50/60'));
  assert.doesNotMatch(ui, /border-y border-gray-200|sm:pl-\[3\.75rem\]|Match Logistics|one divided list/);
  assert.match(ui, /const sectionCard = "min-w-0 rounded-xl border border-gray-200 bg-white p-5 sm:p-6"/);
});

test('v108 uses Weather-style featured statistics and horizontally scrollable day cards', () => {
  assert.match(ui, /Starting carried weight/);
  assert.match(ui, /lg:grid-cols-\[minmax\(0,1\.4fr\)_minmax\(260px,1fr\)\]/);
  assert.match(ui, /grid-cols-3 border-t border-gray-200 bg-gray-50\/60/);
  assert.match(ui, /flex gap-3 overflow-x-auto pb-2/);
  assert.match(ui, /min-w-\[155px\] flex-1 rounded-xl border px-4 py-4/);
  assert.match(ui, /aria-expanded=\{open\}/);
  assert.match(ui, /aria-controls=\{`consumables-day-\$\{day.id\}`\}/);
  assert.match(ui, /className="mt-1 grid gap-3 sm:grid-cols-2 xl:grid-cols-3"/);
});

test('v108 preserves every existing manual planning capability and persistence', () => {
  for(const snippet of [
    'Meal plan','Food inventory','Water','Fuel & other consumables','Food & fuel resupply','Consumption forecast',
    '<WaterPlanningSection', 'copyPreviousDay(index)', 'updateWaterDay(day.id', 'updateFuelDay(day.id',
    'addResupply()', 'projectFoodPlan(plan', 'await saveTripFoodPlan(form)', 'addFood()', 'updateMeal(meal.id',
    'updateFood(food.id', 'countInPack', 'countFuelInPack', 'onClick={save}', 'aria-expanded={expanded[key]}',
  ]) assert.ok(ui.includes(snippet),`Missing functionality ${snippet}`);
  assert.doesNotMatch(ui, /<Tabs|role="tab"|Quick supply estimate|Estimated food weight over time/);
});

test('v108 UI parses and transpiles without TSX syntax errors', () => {
  const file='components/builder/FoodConsumablesPlanner.tsx';
  const tree = ts.createSourceFile(file,ui,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  assert.equal(tree.parseDiagnostics.length,0,tree.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')).join('\n'));
  const result=ts.transpileModule(ui,{fileName:file, compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
  assert.equal(result.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length??0,0);
});
