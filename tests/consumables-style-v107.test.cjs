const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
const root = join(__dirname, '..');
const file = join(root, 'components/builder/FoodConsumablesPlanner.tsx');
const src = readFileSync(file, 'utf8');

test('current consumables separates Food, Water, Fuel, and Other into accessible resource tabs', () => {
  assert.match(src, /role="tablist" aria-label="Supply type"/);
  assert.match(src, /role="tab" aria-controls=/);
  assert.match(src, /aria-selected=\{resource===tab.id\}/);
  assert.match(src, /onKeyDown=\{event=>onResourceKeyDown\(event,index\)\}/);
  for (const id of ['food','water','fuel','other'])
    assert.ok(src.includes(`consumables-resource-panel-${id}`), `Missing ${id} resource panel`);
});

test('current consumables keeps inventory, meals, supply editors, resupply and forecast wired', () => {
  for (const needle of ['<FoodInventorySection','<MealPlanningSection','<WaterSystemSection','<FuelPlanningSection',
    '<OtherConsumablesSection','<ResupplyPlanningSection','id="consumables-resupply-editor"',
    'id="consumable-forecast-heading"', 'saveTripFoodPlan(form)'])
    assert.ok(src.includes(needle), `Missing current editor or persistence: ${needle}`);
  assert.match(src, /hidden=\{resource!=="food"\}/);
  assert.match(src, /hidden=\{resupplyOpen\}/);
});

test('v107 component parses as TSX and transcompiles without syntax errors', () => {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.equal(sf.parseDiagnostics.length, 0, sf.parseDiagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText,' ')).join(', '));
  const result = ts.transpileModule(src, {fileName:file, compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2017,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
  assert.equal(result.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length ?? 0,0);
});

