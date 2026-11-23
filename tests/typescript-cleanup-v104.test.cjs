const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const changed = [
  'lib/user-preferences.ts',
  'components/builder/CompatibilityBar.tsx',
  'components/builder/TripPlanner/DayStopsItinerary.tsx',
  'components/builder/TripPlanner/RouteProfileDock.tsx',
  'lib/discover-finder.ts',
  'lib/discover-packs-query.ts',
];

function loadPureTs(relative) {
  const js = ts.transpileModule(read(relative), {
    fileName: relative,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  const loadedModule = { exports };
  new Function('require', 'module', 'exports', js)(
    name => { throw new Error('Unexpected runtime dependency: ' + name); }, loadedModule, exports,
  );
  return loadedModule.exports;
}

test('all v104 TypeScript/TSX replacements transpile without syntax errors', () => {
  for (const fileName of changed) {
    const result = ts.transpileModule(read(fileName), {
      fileName,
      reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ES2017, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    });
    assert.equal(result.diagnostics?.length ?? 0, 0, fileName);
  }
});

test('preferences and Discover Finder pass strict ES2017 TypeScript checking', () => {
  const program = ts.createProgram(
    ['lib/user-preferences.ts', 'lib/discover-finder.ts'].map(file => path.join(root, file)),
    {
      target: ts.ScriptTarget.ES2017,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      resolveJsonModule: true,
      esModuleInterop: true,
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      baseUrl: root,
      paths: { '@/*': ['./*'] },
    },
  );
  const errors = ts.getPreEmitDiagnostics(program);
  assert.equal(errors.length, 0, errors.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n'));
});

test('persisted preferences are normalized instead of trusting raw database strings', () => {
  const { preferencesFromRow } = loadPureTs('lib/user-preferences.ts');
  assert.deepEqual(preferencesFromRow({ weightUnit: 'imperial', distanceUnit: 'imperial', temperatureUnit: 'f', defaultBuildPublic: true }),
    { weightUnit: 'imperial', distanceUnit: 'imperial', temperatureUnit: 'f', defaultBuildPublic: true });
  assert.deepEqual(preferencesFromRow({ weightUnit: 'wrong', distanceUnit: 'miles', temperatureUnit: 'kelvin', defaultBuildPublic: null }),
    { weightUnit: 'metric', distanceUnit: 'metric', temperatureUnit: 'c', defaultBuildPublic: false });
});

test('Discover extras still accept the documented values and reject unknown strings', () => {
  const { parseFinderPreferences } = loadPureTs('lib/discover-finder.ts');
  const valid = parseFinderPreferences({ activity: 'backpacking', distance: '15', gain: '600', dogs: 'yes', toilets: 'yes', storage: 'yes' });
  assert.equal(valid.activity, 'backpacking');
  assert.equal(valid.distance, '15');
  assert.equal(valid.gain, '600');
  assert.equal(valid.storage, 'yes');
  const invalid = parseFinderPreferences({ activity: 'climbing', distance: '900', gain: '9999', dogs: 'maybe', toilets: 'maybe', storage: 'maybe' });
  for (const key of ['activity', 'distance', 'gain', 'dogs', 'toilets', 'storage']) assert.equal(invalid[key], 'any');
});

test('optional route timing detail is narrowed before reading its fields', () => {
  const code = read('components/builder/CompatibilityBar.tsx');
  assert.match(code, /if \(details && details\.buildId === buildId/);
  assert.match(code, /Array\.isArray\(details\.points\)/);
});

test('overnight selection has a null branch, not a falsey string union', () => {
  const code = read('components/builder/TripPlanner/DayStopsItinerary.tsx');
  assert.match(code, /const inheritedSelection = route\.activeDayId \? inheritedOvernightForDay\(/);
  assert.match(code, /: null;/);
});

test('elevation and slope paths share the minimal distance/elevation sample contract', () => {
  const code = read('components/builder/TripPlanner/RouteProfileDock.tsx');
  assert.match(code, /function profilePath\(samples: readonly ElevationSample\[\]/);
  assert.match(code, /profilePath\(stroke\.points, x, y\)/);
  assert.doesNotMatch(code, /compact as ExplorerSample\[\]/);
});

test('community pack count has no ES2020 bigint literal', () => {
  const code = read('lib/discover-packs-query.ts');
  assert.match(code, /Number\(countRows\[0\]\?\.count \?\? 0\)/);
  assert.doesNotMatch(code, /\b0n\b/);
});

