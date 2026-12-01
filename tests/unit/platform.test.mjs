// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/user-preferences.ts";


// user preferences
{
  const { test } = dep1;
  const assert = dep2.default;
  const {weightText, distanceText, temperatureText, windText} = dep3;

  test("weight conversions change display without modifying raw grams", () => {
    assert.equal(weightText(1500), "1.50 kg");
    assert.equal(weightText(200), "200 g");
    assert.equal(weightText(453.59237, "imperial"), "1.00 lb");
    assert.equal(weightText(28.349523125, "imperial"), "1.0 oz");
  });

  test("distance and temperature conversions", () => {
    assert.equal(distanceText(10), "10.0 km");
    assert.equal(distanceText(1.609344, "imperial"), "1.0 mi");
    assert.equal(temperatureText(0, "f"), "32°F");
    assert.equal(temperatureText(0, "c"), "0°C");
    assert.equal(windText(100, "imperial"), "62 mph");
  });

  test("unknown measurements are not silently treated as zero", () => {
    assert.equal(weightText(null), "—");
    assert.equal(distanceText(undefined), "—");
    assert.equal(temperatureText(NaN), "—");
    assert.equal(windText(Infinity), "—");
  });
}

// build validation
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const planner = load('lib/trip-planner.ts', {'./route-shaping': load('lib/route-shaping.ts')});
  const v = load('lib/build-validation.ts', {'./trip-planner': planner});
  const form = values => { const data = new FormData(); for (const [k,x] of Object.entries(values)) data.set(k,String(x)); return data; };
  test('strict build creation input', () => {
    assert.equal(v.parseBuildDetails(form({name:'Test',people:'2',minTemperature:'-5'})).people, 2);
    for (const people of ['-1','Infinity','NaN','101','1.5']) {
      assert.throws(() => v.parseBuildDetails(form({name:'Test',people})), /people/);
    }
    for (const name of ['', 'x'.repeat(101)]) assert.throws(() => v.parseBuildDetails(form({name})), /name/);
    assert.throws(() => v.parseBuildDetails(form({name:'Test', locationLat:49})), /both coordinates/);
    assert.throws(() => v.parseBuildDetails(form({name:'Test',conditions:'tornado'})), /condition/);
  });
  test('custom item numeric validation and quantity boundaries', () => {
    for (const bad of ['NaN', 'Infinity', '-1', '1000001', '1.5']) assert.throws(() => v.formNumber(form({weight_g:bad}),'weight_g',0,1000000,true));
    assert.equal(v.formNumber(form({price_cad:'0'}),'price_cad',0,1000000),0);
    assert.equal(v.combinedQuantity(998,1),999);
    assert.throws(() => v.combinedQuantity(999,1), /999/);
    assert.throws(() => v.combinedQuantity(900,900), /999/);
  });
  test('logistics validator rejects arbitrary JSON, unknown keys, and oversize text', () => {
    assert.equal(v.parseLogistics(null),null);
    assert.equal(v.parseLogistics({parking:'Lot A'}).parking,'Lot A');
    for (const bad of [[], 'bad', {emergencyContact:42}, {other:'secret'}, {parking:'x'.repeat(5001)}]) {
      assert.throws(() => v.parseLogistics(bad), /logistics/);
    }
  });
}

// typescript cleanup
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const ts = require('typescript');

  const root = path.resolve(testDirectory, '..');
  const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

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
}
