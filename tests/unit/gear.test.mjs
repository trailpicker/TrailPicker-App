// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";

import * as dep4 from "../../lib/gear-spec-display.ts";
import * as dep5 from "../../lib/gear-comparison.ts";
import * as dep6 from "../../lib/pack-analysis.ts";


// gear category specs
{
  const test = dep1.default;
  const assert = dep2.default;

  const { gearBrowseColumns, gearBrowseColumnsForItems, gearColumnValue, gearDetailRows } = dep4;
  const { getComparisonRows } = dep5;

  const fixture = (category, subcategory, overrides = {}) => ({
    category: { slug: category, id: category, name: category },
    subcategory: subcategory ? { slug: subcategory, name: subcategory } : null,
    weight_g: 800, price_cad: 200, capacity_l: null, frame_type: null, waterproof: null,
    temperature_rating: null, season: null, material: null, specifications: [],
    brand: { name: 'Example' }, prices: [], reviews: [], id: 'item', name: 'Example',
    ...overrides,
  });
  const headers = (cat, sub) => gearBrowseColumns(cat, sub).map(col => col.label);
  const rows = product => Object.fromEntries(gearDetailRows(product));

  test('catalog columns depend on category and selected subcategory', () => {
    assert.deepEqual(headers('packs'), ['Volume', 'Frame', 'Load rating']);
    assert.deepEqual(headers('shelter', 'tent'), ['Sleeps', 'Season', 'Waterproof']);
    assert.deepEqual(headers('shelter', 'tarp'), ['Dimensions', 'Material', 'Waterproof']);
    assert.deepEqual(headers('sleep', 'sleeping-pad'), ['R-value', 'Packed size', 'Material']);
    assert.deepEqual(headers('sleep', 'sleeping-bag'), ['Temperature', 'Fill', 'Season']);
    assert.deepEqual(headers('cooking', 'cookware'), ['Volume', 'Material', 'Dimensions']);
    assert.deepEqual(headers('water', 'filter'), ['Filter type', 'Flow rate', 'Packed size']);
    assert.deepEqual(headers('water', 'bottle'), ['Volume', 'Material', 'Packed size']);
    for (const cat of ['packs','shelter','sleep','cooking','water','clothing','electronics','misc']) {
      assert.equal(gearBrowseColumns(cat).length, 3);
    }
  });

  test('catalog replaces entirely blank columns with relevant recorded fields', () => {
    const pack = fixture('packs', 'frameless', { capacity_l:40, frame_type:'frameless', material:'Nylon' });
    assert.deepEqual(gearBrowseColumnsForItems('packs', 'frameless', [pack]).map(c=>c.label), ['Volume','Frame','Material']);
    const without = fixture('packs', 'frameless', { capacity_l:40 });
    assert.deepEqual(gearBrowseColumnsForItems('packs', 'frameless', [without]).map(c=>c.label), ['Volume','Frame','Load rating']);
  });

  test('legacy tent litres never become sleeping occupancy', () => {
    const tent = fixture('shelter', 'tent', {capacity_l:2, season:'3-season', specifications:[]});
    assert.equal(gearColumnValue(tent, 'volume'), null);
    assert.equal(gearColumnValue(tent, 'sleepingCapacity'), null);
    assert(!JSON.stringify(rows(tent)).includes('2 L'));
    tent.specifications = [{key:'Sleeping capacity',value:'2',unit:'people'}];
    assert.equal(gearColumnValue(tent, 'sleepingCapacity'), '2 people');
    assert.equal(rows(tent)['Sleeps'], '2 people');
    const comparison = getComparisonRows([tent, {...tent,id:'2',specifications:[{key:'Sleeping capacity',value:'1',unit:'person'}]}]);
    assert.equal(comparison.some(row=>row.key==='capacity'),false);
    assert.deepEqual(comparison.find(row=>row.key==='field:sleepingCapacity')?.values,['2 people','1 person']);
    assert.equal(comparison.some(row=>row.key==='spec:sleeping capacity'),false);
  });

  test('pack volume and water storage use litres only for volume-bearing products', () => {
    const pack = fixture('packs','frameless',{capacity_l:40,frame_type:'frameless'});
    assert.equal(gearColumnValue(pack,'volume'),'40 L');
    assert.equal(gearColumnValue(fixture('water','bottle',{capacity_l:1}),'volume'),'1 L');
    assert.equal(gearColumnValue(fixture('water','filter',{capacity_l:1}),'volume'),null);
    assert.equal(gearColumnValue(fixture('cooking','stove',{capacity_l:1}),'volume'),null);
    assert.equal(gearColumnValue(fixture('cooking','cookware',{capacity_l:1.4}),'volume'),'1.4 L');
    assert.deepEqual(getComparisonRows([]),[]);
    const compare=getComparisonRows([pack,{...pack,id:'other',capacity_l:55}]);
    assert.equal(compare.find(row=>row.key==='capacity')?.label,'Pack volume');
    assert.deepEqual(compare.find(row=>row.key==='capacity')?.bestIndices,[1]);
  });

  test('pads show R-value; bags show temperature; missing values stay unknown', () => {
    const pad=fixture('sleep','sleeping-pad',{capacity_l:12,specifications:[{key:'R-value',value:'4.2',unit:null}]});
    assert.equal(gearColumnValue(pad,'rValue'),'4.2');
    assert.equal(gearColumnValue(pad,'volume'),null);
    assert(!rows(pad).Volume);
    const bag=fixture('sleep','sleeping-bag',{temperature_rating:-7});
    assert.equal(gearColumnValue(bag,'temperature'),'-7 °C');
    assert.equal(gearColumnValue(pad,'temperature'),null);
    assert.equal(gearColumnValue(fixture('electronics','headlamp'),'battery'),null);
  });
}

// gear comparison
{
  const test = dep1.default;
  const assert = dep2.default;
  const {comparisonPrice, getComparisonRows} = dep5;

  const fixture = (id, overrides = {}) => ({
    id, name: id, price_cad: 200, weight_g: 900, capacity_l: 55,
    frame_type: "internal", waterproof: false, temperature_rating: null,
    material: "Nylon", season: null,
    brand: { name: "Brand" }, category: { id: "packs", name: "Packs", slug: "packs" },
    subcategory: { name: "Backpacks", slug: "backpacks" },
    specifications: [], prices: [], reviews: [], ...overrides,
  });

  test("lowest in-stock CAD price is used without treating foreign currencies as CAD", () => {
    const one = fixture("one", { prices: [{ price: 120, currency: "USD", inStock: true }, { price: 180, currency: "CAD", inStock: true }, { price: 50, currency: "CAD", inStock: false }] });
    assert.equal(comparisonPrice(one), 180);
    assert.equal(comparisonPrice(fixture("two", { price_cad: 30, prices: [{ price: 20, currency: "USD", inStock: true }] })), 30);
  });

  test("numeric comparisons highlight lightest, least expensive and highest capacity", () => {
    const rows = getComparisonRows([
      fixture("heavy", { weight_g: 1500, price_cad: 300, capacity_l: 40 }),
      fixture("light", { weight_g: 800, price_cad: 150, capacity_l: 65 }),
    ]);
    assert.deepEqual(rows.find(r => r.key === "weight")?.bestIndices, [1]);
    assert.deepEqual(rows.find(r => r.key === "price")?.bestIndices, [1]);
    assert.deepEqual(rows.find(r => r.key === "capacity")?.bestIndices, [1]);
    assert.equal(rows.find(r => r.key === "price")?.different, true);
  });

  test("unknown specs remain null and do not win best-value comparisons", () => {
    const rows = getComparisonRows([fixture("known", { weight_g: 500 }), fixture("unknown", { weight_g: null })]);
    const weight = rows.find(r => r.key === "weight");
    assert.deepEqual(weight?.values, ["500 g", null]);
    assert.deepEqual(weight?.bestIndices, []);
    assert.equal(weight?.different, false);
  });

  test("category-specific specs align by normalized key rather than row order", () => {
    const rows = getComparisonRows([
      fixture("one", { specifications: [{ key: "Packed_Size", value: "40 x 12", unit: "cm" }, { key: "Torso length", value: "Medium", unit: null }] }),
      fixture("two", { specifications: [{ key: "torso-length", value: "Large", unit: null }] }),
    ]);
    assert.deepEqual(rows.find(r => r.key === "spec:torso length")?.values, ["Medium", "Large"]);
    assert.deepEqual(rows.find(r => r.key === "spec:packed size")?.values, ["40 x 12 cm", null]);
    assert.equal(rows.find(r => r.key === "spec:torso length")?.different, true);
  });

  test("a tied value is not falsely highlighted as better", () => {
    const row = getComparisonRows([fixture("a"), fixture("b")]).find(r => r.key === "weight");
    assert.deepEqual(row?.bestIndices, []);
    assert.equal(row?.different, false);
  });
}

// pack analysis
{
  const assert = dep2.default;
  const { test } = dep1;
  const { analyzePack, simulateExclusions } = dep6;

  const gear = (name, category, weight_g, price_cad = 100) => ({ name, category: { name: category }, weight_g, price_cad });
  const item = (id, overrides = {}) => ({
    id, quantity: 1, isWorn: false, isConsumable: false, customCategory: null,
    gearNameSnapshot: null, weightSnapshot: null, priceSnapshot: null, gear: null,
    ...overrides,
  });

  test('empty build has no divide-by-zero or phantom weights', () => {
    const result = analyzePack([]);
    assert.equal(result.totalGrams, 0);
    assert.equal(result.totalUnits, 0);
    assert.equal(result.categories.length, 0);
    assert.deepEqual(result.heaviest, []);
  });

  test('quantity, catalog precedence, worn priority and known totals match Builder', () => {
    const result = analyzePack([
      item('pack', { gear: gear('Pack', 'Packs', 900, 350) }),
      item('food', { quantity: 3, isConsumable: true, weightSnapshot: 400, priceSnapshot: 4, customCategory: 'Food' }),
      item('shoes', { isWorn: true, isConsumable: true, gear: gear('Shoes', 'Clothing', 620, 110) }),
      item('sleep', { quantity: 2, gear: gear('Quilt', 'Sleep', 300, 75), weightSnapshot: 900, priceSnapshot: 100 }),
    ]);
    assert.equal(result.baseGrams, 1500);
    assert.equal(result.consumableGrams, 1200);
    assert.equal(result.wornGrams, 620);
    assert.equal(result.carriedGrams, 2700);
    assert.equal(result.totalGrams, 3320);
    assert.equal(result.knownCostCad, 350 + 12 + 110 + 150);
    assert.equal(result.totalUnits, 7);
    assert.equal(result.unknownWeightUnits, 0);
    assert.equal(result.categories[0].name, 'Food');
    assert.equal(result.heaviest[0].name, 'Custom item');
  });

  test('unknown weight or price never counted as known zero', () => {
    const result = analyzePack([
      item('unknown', { quantity: 2, customCategory: 'Misc' }),
      item('zero', { weightSnapshot: 0, priceSnapshot: 0 }),
      item('invalid', { weightSnapshot: -5, priceSnapshot: Number.NaN }),
    ]);
    assert.equal(result.knownWeightUnits, 1);
    assert.equal(result.unknownWeightUnits, 3);
    assert.equal(result.unknownPriceUnits, 3);
    assert.equal(result.totalGrams, 0);
    assert.equal(result.knownCostCad, 0);
    assert.equal(result.categories.find(c => c.name === 'Misc').unknownWeightCount, 2);
  });

  test('categories account for quantities and weight classes', () => {
    const result = analyzePack([
      item('a', { quantity: 2, gear: gear('A', 'Clothing', 100) }),
      item('b', { isWorn: true, gear: gear('B', 'Clothing', 500) }),
      item('c', { isConsumable: true, gear: gear('C', 'Water', 200) }),
    ]);
    const clothing = result.categories.find(c => c.name === 'Clothing');
    assert.equal(clothing.baseGrams, 200);
    assert.equal(clothing.wornGrams, 500);
    assert.equal(clothing.count, 3);
    assert.equal(result.categories[0].name, 'Clothing');
  });

  test('simulation does not mutate the input or subtract missing weights', () => {
    const result = analyzePack([
      item('a', { gear: gear('A', 'Packs', 1000, 300) }),
      item('b', { quantity: 2, isConsumable: true, weightSnapshot: 250, priceSnapshot: 10 }),
      item('c', { isWorn: true, weightSnapshot: 400 }),
      item('d', {}),
    ]);
    const excluded = new Set(['a', 'b', 'c', 'd']);
    const scenario = simulateExclusions(result, excluded);
    assert.equal(scenario.knownSavedCarried, 1500);
    assert.equal(scenario.knownSavedTotal, 1900);
    assert.equal(scenario.knownSavedCost, 320);
    assert.equal(scenario.missingWeightCount, 1);
    assert.equal(scenario.remainingCarried, 0);
    assert.equal(result.carriedGrams, 1500);
    assert.equal(result.lines.length, 4);
  });

  test('long item lists and mixed custom gear remain deterministic', () => {
    const items = Array.from({ length: 20 }, (_, i) => item(`id-${i}`, { customCategory: i % 2 ? 'Custom' : null, weightSnapshot: i * 100, gearNameSnapshot: `Gear ${i}` }));
    const result = analyzePack(items);
    assert.equal(result.heaviest.length, 5);
    assert.equal(result.heaviest[0].name, 'Gear 19');
    assert.equal(result.totalGrams, 19000);
  });

  test('removing worn gear changes total weight but not carried weight', () => {
    const result = analyzePack([
      item('base', { gear: gear('Pack', 'Packs', 800) }),
      item('worn', { isWorn: true, gear: gear('Boots', 'Clothing', 1200) }),
    ]);
    const simulation = simulateExclusions(result, new Set(['worn']));
    assert.equal(simulation.knownSavedCarried, 0);
    assert.equal(simulation.knownSavedTotal, 1200);
    assert.equal(simulation.remainingCarried, 800);
    assert.equal(simulation.remainingTotal, 800);
  });

  test('catalog zero is known zero, snapshot fallback works when catalog null', () => {
    const result = analyzePack([
      item('zero', { gear: gear('Zero', 'Misc', 0, 0), weightSnapshot: 900, priceSnapshot: 500 }),
      item('fallback', { gear: gear('Fallback', 'Misc', null, null), weightSnapshot: 300, priceSnapshot: 45 }),
    ]);
    assert.equal(result.totalGrams, 300);
    assert.equal(result.knownCostCad, 45);
    assert.equal(result.unknownWeightUnits, 0);
  });
}
