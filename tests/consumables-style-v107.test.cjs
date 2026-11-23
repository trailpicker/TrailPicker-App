const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
const root = join(__dirname, '..');
const file = join(root, 'components/builder/FoodConsumablesPlanner.tsx');
const src = readFileSync(file, 'utf8');

test('v107 consumables follows Trip Logistics section styling', () => {
  const logistics = readFileSync(join(root,'components/builder/TripPlanner/TripLogistics.tsx'), 'utf8');
  for (const rule of ['border-y border-gray-200', 'bg-gray-100 text-gray-600', 'sm:pl-[3.75rem]', 'text-sm font-semibold text-gray-950', 'focus-visible:ring-green-700']) {
    assert.ok(src.includes(rule),`Consumables missing shared visual pattern ${rule}`);
    assert.ok(logistics.includes(rule),`Logistics reference does not have visual pattern ${rule}`);
  }
  assert.doesNotMatch(src, /const panel =|<Tabs|role="tab"/);
});

test('v107 still shows every saved manual planning capability on one page', () => {
  for (const text of ['Meal plan', 'Food inventory', 'Water', 'Fuel & other consumables', 'Food & fuel resupply', 'Consumption forecast', '<WaterPlanningSection', 'copyPreviousDay(index)', 'updateWaterDay(day.id', 'updateFuelDay(day.id', 'addResupply()', 'projectFoodPlan(plan', 'await saveTripFoodPlan(form)']) {
    assert.ok(src.includes(text),`Missing existing manual planning capability: ${text}`);
  }
  assert.match(src, /aria-expanded=\{open\}/);
  assert.match(src, /aria-expanded=\{expanded\[key\]\}/);
  assert.match(src, /mealIcons\[slot\]/);
});

test('v107 component parses as TSX and transcompiles without syntax errors', () => {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.equal(sf.parseDiagnostics.length, 0, sf.parseDiagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText,' ')).join(', '));
  const result = ts.transpileModule(src, {fileName:file, compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2017,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
  assert.equal(result.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length ?? 0,0);
});
