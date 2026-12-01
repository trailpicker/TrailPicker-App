const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { discoverTests } = require('../helpers/discovery.cjs');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'trailpicker-test-discovery-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return {root, add: name=>{const full=path.join(root,name);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,'');}};
}
test('recursive discovery includes all supported formats and excludes helpers and fixtures', t=>{
  const {root,add}=fixture(t);
  for(const name of ['unit/routing/a.test.mjs','components/b.test.tsx','components/c.dom.test.mjs','integration/c.test.ts','architecture/d.test.cjs','fixtures/sample.json','helpers/setup.mjs','contracts/e.test.mjs']) add(name);
  assert.deepEqual(discoverTests(root), ['architecture/d.test.cjs','components/b.test.tsx','components/c.dom.test.mjs','contracts/e.test.mjs','integration/c.test.ts','unit/routing/a.test.mjs']);
  assert.deepEqual(discoverTests(root,'behavior'), ['components/b.test.tsx','components/c.dom.test.mjs','integration/c.test.ts','unit/routing/a.test.mjs']);
  assert.deepEqual(discoverTests(root,'dom'), ['components/c.dom.test.mjs']);
  assert.deepEqual(discoverTests(root,'unit'), ['unit/routing/a.test.mjs']);
});
test('discovery fails rather than silently ignoring misplaced tests or misspelled categories', t=>{
  const {root,add}=fixture(t);add('tests/forgotten.test.mjs');
  assert.throws(()=>discoverTests(root),/maintained suite category/);
  assert.throws(()=>discoverTests(root,'unt'),/Unknown test selection/);
});
test('the actual project has no version-specific filenames and all lanes are discoverable',()=>{
  const files=discoverTests(path.resolve(__dirname,'..'));
  assert.ok(files.length);
  for (const f of files) assert.doesNotMatch(f, /-v\d+\.test\./);
  for (const lane of ['unit','integration','components','contracts','architecture']) assert.ok(files.some(f=>f.startsWith(`${lane}/`)),lane);
});
