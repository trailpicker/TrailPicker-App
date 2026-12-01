// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// typescript cleanup
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  

  const root = path.resolve(testDirectory, '..');
  const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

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
}
