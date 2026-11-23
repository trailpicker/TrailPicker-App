const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

// Compile touched TSX with the same React JSX transform as the project.
test('v139 changed files parse as valid TypeScript / TSX', () => {
  for (const rel of [
    'components/builder/BuildDataTools.tsx',
    'components/builder/FoodInventorySection.tsx',
    'components/builder/FoodConsumablesPlanner.tsx',
    'lib/food-inventory-toolbar-events.ts',
  ]) {
    const result = ts.transpileModule(read(rel), {
      fileName: rel,
      reportDiagnostics: true,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    assert.equal((result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error).length, 0, rel);
  }
});

test('v139 moves food import/export out of Inventory to existing Builder menus', () => {
  const toolbar = read('components/builder/BuildDataTools.tsx');
  const inventory = read('components/builder/FoodInventorySection.tsx');
  assert.match(toolbar, /Food inventory/);
  assert.match(toolbar, /startFoodImport\(\)/);
  assert.match(toolbar, /runFoodExport\(\)/);
  assert.match(toolbar, /csvKind === "food" \? exportFoodInventoryCSVSafe/);
  assert.match(toolbar, /getTripExportData\(buildId\)/);
  assert.match(toolbar, /FOOD_INVENTORY_EXPORT_REQUEST/);
  assert.match(toolbar, /FOOD_INVENTORY_PENDING_PREFIX/);
  assert.doesNotMatch(inventory, /Export JSON<\/button>|Export CSV<\/button>|> Import<\/button>/);
  assert.match(inventory, /Review imported foods/);
  assert.match(inventory, /applyFoodImport/);
  assert.match(inventory, /FOOD_INVENTORY_IMPORT/);
  assert.match(inventory, /request\.respond\(plan\.foods\)/);
  assert.match(read('components/builder/FoodConsumablesPlanner.tsx'), /FoodInventorySection buildId=\{trip\.id\}/);
});

test('v139 Food Details matches Route custom selects and keeps essential actions', () => {
  const ui = read('components/builder/FoodInventorySection.tsx');
  assert.match(ui, /TripPlanner\/StopSelectPicker/);
  assert.match(ui, /<StopSelectPicker label="Measurement"/);
  assert.match(ui, /<StopSelectPicker label="Category \(optional\)"/);
  assert.match(ui, /<StopSelectPicker label="Disposal day"/);
  assert.match(ui, /<StopSelectPicker label="When a food already exists"/);
  assert.doesNotMatch(ui, /<select\b/);
  assert.match(ui, /Advanced details/);
  assert.match(ui, /Packaging weight/);
  assert.match(ui, /Save to library/);
  assert.match(ui, /Duplicate food/);
  assert.match(ui, /Archive food/);
  assert.match(ui, /Existing custom details/);
  assert.doesNotMatch(ui, />Custom details<|>Add field<|Default disposal day/);
  assert.match(ui, /reviewImportedInventory/);
});

// Run genuine business-logic roundtrips with a scoped TS module loader, without
// requiring Next.js or DB access. Loader caches modules before evaluating to
// mirror CommonJS cyclic import behavior.
const cache = new Map();
function load(rel) {
  const full = path.resolve(root, rel);
  if (cache.has(full)) return cache.get(full).exports;
  const mod = { exports: {} };
  cache.set(full, mod);
  const source = fs.readFileSync(full, 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: full,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  new Function('require', 'module', 'exports', compiled)((id) => {
    if (!id.startsWith('.')) return require(id);
    const target = path.resolve(path.dirname(full), id);
    for (const suffix of ['.ts', '.tsx', '.js']) {
      if (fs.existsSync(target + suffix)) return load(path.relative(root, target + suffix));
    }
    throw Error(`Unresolved import from ${rel}: ${id}`);
  }, mod, mod.exports);
  return mod.exports;
}

test('v139 retains JSON/CSV inventory roundtrip and conflict semantics', () => {
  const library = load('lib/food-library.ts');
  const food = { id: 'existing-123', name: 'Trail mix', startingUnits: 2, unitType: 'packet',
    gramsPerUnit: 100, packageGrams: 5, category: 'snack', notes: 'Shared', countInPack: true };
  const json = library.exportFoodInventoryJSON([food]);
  const parsed = library.readFoodInventoryJSON(json);
  assert.equal(parsed[0].name, 'Trail mix');
  assert.equal(parsed[0].packageGrams, 5);
  const csv = library.exportFoodInventoryCSVSafe([food]);
  assert.equal(library.parseFoodInventoryCSV(csv)[0].gramsPerUnit, 100);
  const incoming = [{ ...parsed[0], startingUnits: 3 }];
  const preview = library.applyFoodImport([food], incoming, new Set([0]), 'add-quantity', () => 'new-123');
  assert.equal(preview.foods[0].id, 'existing-123');
  assert.equal(preview.foods[0].startingUnits, 5);
  assert.equal(food.startingUnits, 2);
});
