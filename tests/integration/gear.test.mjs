// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";

import * as dep4 from "../../lib/gear-spec-display.ts";
import * as dep5 from "../../lib/gear-comparison.ts";
import * as dep6 from "../../lib/pack-intelligence.ts";


// gear category specs
{
  const test = dep1.default;
  const assert = dep2.default;

  const {gearDetailRows} = dep4;
  const { getComparisonRows } = dep5;

  const fixture = (category, subcategory, overrides = {}) => ({
    category: { slug: category, id: category, name: category },
    subcategory: subcategory ? { slug: subcategory, name: subcategory } : null,
    weight_g: 800, price_cad: 200, capacity_l: null, frame_type: null, waterproof: null,
    temperature_rating: null, season: null, material: null, specifications: [],
    brand: { name: 'Example' }, prices: [], reviews: [], id: 'item', name: 'Example',
    ...overrides,
  });

  const rows = product => Object.fromEntries(gearDetailRows(product));

  test('spec aliases deduplicate product detail and comparison rows', () => {
    const p=fixture('electronics','power-bank',{specifications:[{key:'Battery_Capacity',value:'10000',unit:'mAh'}]});
    assert.equal(rows(p).Battery,'10000 mAh');
    assert.equal(gearDetailRows(p).filter(([key])=>key.toLowerCase().includes('battery')).length,1);
    const compared=getComparisonRows([p,{...p,id:'other',specifications:[{key:'battery-capacity',value:'20000',unit:'mAh'}]}]);
    assert.equal(compared.some(row=>row.key==='spec:battery capacity'),false);
    assert.deepEqual(compared.find(row=>row.key==='field:battery')?.values,['10000 mAh','20000 mAh']);
  });
}

// gear comparison
{
  const test = dep1.default;
  const assert = dep2.default;
  const {parseCompareIds} = dep5;

  test("comparison IDs are deduplicated, constrained and capped", () => {
    assert.deepEqual(parseCompareIds(" a ,b,a,c,d,e "), ["a", "b", "c", "d"]);
    assert.deepEqual(parseCompareIds(undefined), []);
    assert.deepEqual(parseCompareIds("x".repeat(1001)), []);
    assert.deepEqual(parseCompareIds(["a", "b"]), ["a", "b"]);
  });
}

// pack intelligence
{
  const { test } = dep1;
  const assert = dep2.default;
  const {evaluatePackIntelligence} = dep6;
  const build=(o={})=>({people:1,minTemperature:null,conditions:null,startDate:null,endDate:null,...o});
  const item=(id,cat,weight=400,extras={})=>({id,quantity:1,isConsumable:false,isWorn:false,customCategory:cat,gearNameSnapshot:id,weightSnapshot:weight,priceSnapshot:null,gear:null,...extras});
  const dates=[{date:new Date('2026-11-02'),minTemperature:null,conditions:null,waterCarryL:null,waterSource:null,distanceKm:null,elevationGainM:null,campsite:null}];
  const byId=(result,id)=>result.findings.find(f=>f.id===id);

  test('solo duplicates trigger review prompts without recommending dangerous removals',()=>{
   const duplicateGear={id:'one',name:'Pack',category:{name:'Packs'},weight_g:1500,price_cad:100,capacity_l:50,frame_type:null,waterproof:null,temperature_rating:null,season:null};
   const r=evaluatePackIntelligence(build(),[item('a','Packs',1500,{quantity:2,gear:duplicateGear})],dates);
   assert.equal(byId(r,'duplicate-one').level,'opportunity');
   assert.match(byId(r,'duplicate-one').action,/Confirm/);
  });
}
