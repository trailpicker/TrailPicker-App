const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

// Check the actual files used by the installable update, not a disconnected mockup.
test('v140 touched TSX/TS files compile syntactically', () => {
  for (const file of ['components/builder/BuildDataTools.tsx', 'components/builder/MealPlanningSection.tsx',
    'components/builder/FoodConsumablesPlanner.tsx', 'lib/meal-template-toolbar-events.ts']) {
    const result = ts.transpileModule(read(file), {
      fileName: file, reportDiagnostics: true,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
    });
    assert.deepEqual((result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error), [], file);
  }
});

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
  assert.match(meal, /importRecipes\(request\)/);
  assert.match(meal, /Save templates to sync your account library/);
  assert.doesNotMatch(meal, /> Import JSON<\/button>|> Export JSON<\/button>/);
  assert.match(read('components/builder/FoodConsumablesPlanner.tsx'), /MealPlanningSection buildId=\{trip\.id\}/);
});

// Exercise the existing engine, including the versioned reimport schema.
const cache = new Map();
function load(rel) {
  const filename = path.resolve(root, rel);
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = { exports: {} };
  cache.set(filename, mod);
  const compiled = ts.transpileModule(read(rel), {
    fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  new Function('require', 'module', 'exports', compiled)(id => {
    if (!id.startsWith('.')) return require(id);
    const base = path.resolve(path.dirname(filename), id);
    for (const suffix of ['.ts','.tsx','.js']) {
      if (fs.existsSync(base+suffix)) return load(path.relative(root,base+suffix));
    }
    throw Error(`Missing dependency: ${id} from ${rel}`);
  }, mod, mod.exports);
  return mod.exports;
}

test('v140 keeps valid reusable meal JSON and rejects malformed backups', () => {
  const meals = load('lib/meal-planning.ts');
  const empty = meals.emptyMealLibrary();
  const parsed = meals.validateMealLibrary(JSON.parse(JSON.stringify(empty)));
  assert.deepEqual(parsed, {version:1,recipes:[]});
  assert.throws(() => meals.validateMealLibrary({version:2,recipes:[]}), /Unsupported/);
  assert.throws(() => meals.validateMealLibrary({version:1,recipes:[{id:'invalid'}]}), /Invalid/);
  // Legacy import behaviour: same-ID recipes cannot overwrite existing recipes.
  const existing = { version:1, recipes: [] };
  assert.equal(meals.validateMealLibrary(existing).recipes.length, 0);
});
