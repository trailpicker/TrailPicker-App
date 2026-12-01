// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "node:fs";


const testBaseURL = new URL('../suite.mjs', import.meta.url).href;

// gear category specs
{
  const test = dep1.default;
  const assert = dep2.default;
  const { readFileSync } = dep3;
  

  
  

  test('catalog uses a shared column definition, and seed backfills only the two legacy tent rows', () => {
    const catalog=readFileSync(new URL('../components/builder/GearPicker.tsx',testBaseURL),'utf8');
    const seed=readFileSync(new URL('../prisma/seed.ts',testBaseURL),'utf8');
    assert.match(catalog,/gearBrowseColumnsForItems\(categoryData\.slug, selected\?\.slug/);
    assert.match(catalog,/displayColumns\.map\(/);
    assert.doesNotMatch(catalog, /<div className="text-center">Capacity<\/div>/);
    assert.match(seed,/capacity_l:null, sleepingCapacity:1/);
    assert.match(seed,/capacity_l:null, sleepingCapacity:2/);
    assert.match(seed,/existing\.capacity_l === gear\.sleepingCapacity/);
    assert.match(seed,/existing\.categoryId === categoryIds\.get\("shelter"\)/);
    assert.match(seed,/specifications: \{ create:/);
  });
}
