const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'../..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
test('developer route guards on server before rendering and cannot be statically cached', () => {
  const page=read('app/dev/page.tsx');
  assert.doesNotMatch(page,/^[\s]*["']use client/);
  assert.match(page,/dynamic\s*=\s*"force-dynamic"/);
  assert.match(page,/await requireDevAccess\(\);\s*return <DesignPlayground/);
  assert.match(page,/robots:\s*\{ index: false, follow: false \}/);
  assert.match(read('lib/dev-access.ts'),/import "server-only"/);
});
test('username reservation occurs before profile write', () => {
  const source=read('app/profile/actions.ts');
  assert.match(source,/if \(username === "admin" && !isConfiguredAdminId\(user.id\)\) throw new Error/);
  assert.ok(source.indexOf('username === "admin"') < source.indexOf('await prisma.user.update'));
});
test('playground remains a client-only demonstration with no mutations or data endpoints', () => {
  const source=read('components/dev/DesignPlayground.tsx');
  assert.match(source,/^"use client"/);
  assert.doesNotMatch(source,/fetch\(|@\/lib\/|@\/app\/|formAction|<form\b/);
});
test('reference tokens, semantic controls and Geist remain present', () => {
  const css=read('app/globals.css');
  for(const token of ['brand','selected','canvas','text','water','fuel','focus','space-4','radius-card','font','control-height']) assert.match(css,new RegExp(`--tp-${token}:`));
  for(const cls of ['card','button','input','choice','switch','disclosure','alert','dialog']) assert.match(css,new RegExp(`\\.tp-${cls}\\b`));
  assert.match(css,/--tp-font: var\(--font-geist-sans/);
  assert.match(css,/\.tp-button:focus-visible/);
  assert.match(read('DESIGN.md'),/TRAILPICKER_ADMIN_USER_ID/);
});
