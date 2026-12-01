const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
// DESIGN.md declares the foundation opt-in; don't require a global Tailwind
// palette override or a migration of pages that still use ordinary utilities.
const css=read('app/globals.css');
const tokens={brand:'#14532d','brand-hover':'#166534','brand-accent':'#166534',selected:'#f0fdf4','selected-border':'#16a34a',canvas:'#f9fafb',surface:'#ffffff','surface-subtle':'#f3f4f6',text:'#111827','text-secondary':'#4b5563','text-muted':'#6b7280',border:'#e5e7eb','control-border':'#9ca3af',focus:'#166534',food:'#4b5563',water:'#0369a1',fuel:'#c2410c',warning:'#92400e',danger:'#b91c1c',info:'#1d4ed8'};
function rule(selector){const escaped=selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');const match=css.match(new RegExp(`${escaped}\\s*\\{([^}]+)\\}`));assert.ok(match,selector);return match[1];}
test('opt-in foundation defines the documented brand, neutral, resource and alert tokens',()=>{
 for(const [name,value] of Object.entries(tokens))assert.match(css,new RegExp(`--tp-${name}:\\s*${value}\\s*;`),name);
 for(const name of ['warning','danger','info'])for(const suffix of ['surface','border'])assert.match(css,new RegExp(`--tp-${name}-${suffix}:\\s*#[0-9a-f]{6}\\s*;`,'i'));
});
test('reference primary actions, selected choices and keyboard focus use foundation tokens',()=>{
 assert.match(rule('.tp-button-primary'),/background:\s*var\(--tp-brand\)/);
 assert.match(rule('.tp-button-primary:hover:not(:disabled)'),/background:\s*var\(--tp-brand-hover\)/);
 const selected=rule('.tp-choice:has(input:checked)');assert.match(selected,/background:\s*var\(--tp-selected\)/);assert.match(selected,/border-color:\s*var\(--tp-selected-border\)/);
 assert.match(rule('.tp-choice:focus-within'),/outline:\s*2px solid var\(--tp-focus\)/);
});
test('reference cards and semantic alerts use their own surface and border tokens',()=>{
 const card=rule('.tp-card');assert.match(card,/background:\s*var\(--tp-surface\)/);assert.match(card,/border:\s*1px solid var\(--tp-border\)/);
 for(const [selector,name] of [['.tp-alert','warning'],['.tp-alert-danger','danger'],['.tp-alert-info','info']]){
  const body=rule(selector);assert.match(body,new RegExp(`background:\\s*var\\(--tp-${name}-surface\\)`));assert.match(body,new RegExp(`var\\(--tp-${name}-border\\)`));assert.match(body,new RegExp(`color:\\s*var\\(--tp-${name}\\)`));
 }
});
test('existing Discover navigation remains a link and Builder resource colors remain distinct',()=>{
 assert.match(read('components/discover/DiscoverHome.tsx'),/<Link href="\/discover\/find"/);
 assert.match(read('components/builder/ItemCategoryToggle.tsx'),/bg-emerald-400/);
 assert.match(read('components/builder/WeightSummary.tsx'),/bg-emerald-400/);
});
