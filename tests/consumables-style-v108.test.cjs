const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
const root = join(__dirname, '..');
const read = rel => readFileSync(join(root,rel),'utf8');
const ui = read('components/builder/FoodConsumablesPlanner.tsx');

test('current consumables uses a compact summary above independently selectable editors', () => {
  assert.match(ui, /Starting carried weight/);
  assert.match(ui, /Food packed/);
  assert.match(ui, /Water at start/);
  assert.match(ui, /Fuel at start/);
  assert.match(ui, /role="tablist" aria-label="Supply type"/);
  assert.match(ui, /<h3 id="consumables-plan-heading"/);
});

test('food and meal editors remain mounted for toolbar events when another supply is selected', () => {
  assert.match(ui, /Intentionally always mounted/);
  assert.match(ui, /hidden=\{resource!=="food"\}/);
  assert.match(ui, /<FoodInventorySection/);
  assert.match(ui, /<MealPlanningSection/);
});

test('resupply and consumption forecast remain connected to live plan data', () => {
  assert.match(ui, /aria-expanded=\{resupplyOpen\}/);
  assert.match(ui, /aria-controls="consumables-resupply-editor"/);
  assert.match(ui, /<ResupplyPlanningSection plan=\{plan.resupplyPlan\}/);
  assert.match(ui, /forecast.initialCarriedKnownGrams/);
  assert.match(ui, /consumable-forecast-heading/);
  assert.match(ui, /onClick=\{save\}/);
});

test('v108 UI parses and transpiles without TSX syntax errors', () => {
  const file='components/builder/FoodConsumablesPlanner.tsx';
  const tree = ts.createSourceFile(file,ui,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  assert.equal(tree.parseDiagnostics.length,0,tree.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')).join('\n'));
  const result=ts.transpileModule(ui,{fileName:file, compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
  assert.equal(result.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length??0,0);
});

