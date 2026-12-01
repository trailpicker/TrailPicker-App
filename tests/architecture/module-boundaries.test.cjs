const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const retired = [
  'components/builder/TripPlanner/TripLogistics.tsx',
  'components/dev/FontPreviewSwitcher.tsx',
  'lib/fuel-estimation.ts',
  'lib/osm-water-server.ts',
  'components/builder/FuelSettingsSection.tsx',
  'components/builder/ResupplyPlanningSection.tsx',
  'components/builder/TripPlanner/ItineraryLedgerDetails.tsx',
  'components/builder/TripPlanner/ItineraryMealAssignment.tsx',
  'components/builder/TripPlanner/WaterRefillEditor.tsx',
  'lib/other-consumables.ts',
  'lib/fuel-scenarios.ts',
  'lib/resupply-forecast.ts',
  'lib/water-refill-editor.ts',
  'lib/water-demand.ts',
  'lib/water-hiking-duration.ts',
  'lib/water-meals.ts',
  'lib/food-planning-estimate.ts',
  'lib/water-route-plan.ts',
  'components/builder/WaterForecastSection.tsx',
  'components/builder/useIgnoredCompatibility.ts',
  'components/builder/FuelForecastSection.tsx',
  'lib/discover-preview.ts',
  'components/builder/OtherConsumablesSection.tsx',
  'components/builder/FuelScenariosSection.tsx',
  'components/builder/UnifiedForecastScenarios.tsx',
  'components/builder/UnifiedVisualAnalysis.tsx',
  'components/builder/UnifiedConsumptionTimeline.tsx',
  'components/builder/WaterPlanningSection.tsx',
  'components/builder/TripPlanner/TripResourcesSection.tsx',
  'app/api/trip-resources/route.ts',
];
const active = ['components/builder/useIgnoredFindings.ts', 'lib/consumables-report.ts', 'lib/water-compatibility.ts'];
function files(dir) {
  return fs.readdirSync(dir, {withFileTypes:true}).flatMap(entry => {
    const name = path.join(dir, entry.name);
    return entry.isDirectory() ? (entry.name === 'generated' ? [] : files(name)) : /\.(?:tsx?|mjs|cjs|js)$/.test(name) ? [name] : [];
  });
}
test('retired UI and endpoint files are absent while supported engines remain', () => {
  for (const name of retired) assert.equal(fs.existsSync(path.join(root, name)), false, name);
  for (const name of active) assert.equal(fs.existsSync(path.join(root, name)), true, name);
});
test('application does not import retired modules', () => {
  const names = new Set(retired.filter(p => p.startsWith('components/') || p.startsWith('lib/')).map(p => path.basename(p).replace(/\.tsx?$/, '')));
  const found = [];
  for (const dir of ['app', 'components', 'lib', 'tools', 'prisma']) for (const name of files(path.join(root, dir))) {
    const sf = ts.createSourceFile(name, fs.readFileSync(name, 'utf8'), ts.ScriptTarget.Latest, true);
    function scan(node) {
      const spec = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments[0] : undefined;
      if (spec && ts.isStringLiteralLike(spec) && names.has(path.basename(spec.text).replace(/\.tsx?$/, ''))) found.push(`${path.relative(root, name)} -> ${spec.text}`);
      ts.forEachChild(node, scan);
    }
    scan(sf);
  }
  assert.deepEqual(found, []);
});
test('source annotations remain separate from potential-source selection and the old Overpass adapter is retired', () => {
  assert.doesNotMatch(read('components/builder/TripPlanner/DayStopsItinerary.tsx'), /Include in potential-source estimates/);
  assert.doesNotMatch(read('lib/trip-resources.ts'), /parseOsmResources|DiscoveredResource/);
});


