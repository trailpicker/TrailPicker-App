const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const read=name=>fs.readFileSync(path.join(__dirname,'../../components/builder',name+'.tsx'),'utf8');
const planner=read('FoodConsumablesPlanner'),inventory=read('UnifiedInventory'),weight=read('UnifiedCarriedWeight');
test('remove redundant page title and description; retain save controls in inventory toolbar',()=>{
 assert.doesNotMatch(planner,/<h2[^>]*>Food & consumables<\/h2>/);
 assert.doesNotMatch(planner,/Prepare supplies and meals; see how they change across the trip\./);
 assert.match(planner,/<UnifiedInventory toolbarStatus=/); assert.match(inventory,/\{toolbarStatus\}/);
 assert.match(planner,/Save changes/); assert.match(planner,/Private when sharing/);
 assert.doesNotMatch(planner,/consumables-plan-heading|Choose what to carry|Plan consumption in itinerary|>Inventory<\/h[1-6]>/);
 assert.match(planner,/<UnifiedInventory\b/);
});
test('inventory category navigation remains without redundant sidebar title',()=>{
 const sidebar=inventory.slice(inventory.indexOf('<aside aria-label="Inventory categories"'),inventory.indexOf('</aside>'));
 assert.match(sidebar,/Inventory category navigation/);assert.doesNotMatch(sidebar,/>Inventory<\/h[1-6]>/);
});
test('one carried weight heading; summary row removed; chart and uncertainty retained',()=>{
 assert.match(planner,/<h3[^>]*>Carried weight<\/h3>/);
 assert.doesNotMatch(planner,/Days with shortages|Planning gaps|>Trip days<|>Analysis<\/h3>/);
 assert.doesNotMatch(weight,/>Carried weight<\/h[1-6]>/);
 assert.match(weight,/Partial estimate/);assert.match(weight,/Missing weights and quantities/);
 assert.match(weight,/Trip weight summary/);assert.match(weight,/Daily breakdown/);assert.match(weight,/Inspect events in itinerary/);
});
test('updated components transpile without syntax errors',()=>{
 for(const name of ['FoodConsumablesPlanner','UnifiedInventory','UnifiedCarriedWeight']){
  const result=ts.transpileModule(read(name),{fileName:name+'.tsx',compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  assert.deepEqual(result.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[],name);
 }
});


