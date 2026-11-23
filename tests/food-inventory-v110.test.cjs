const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
function load(rel,deps={}) {
 const output=ts.transpileModule(read(rel),{fileName:rel,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},reportDiagnostics:true});
 assert.equal(output.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length??0,0,rel);
 const mod={exports:{}};new Function('require','module','exports',output.outputText)(name=>{
   if(Object.hasOwn(deps,name))return deps[name];throw Error(`Unexpected import ${name}`);
 },mod,mod.exports);return mod.exports;
}
const est=load('lib/food-planning-estimate.ts');
const model=load('lib/food-plan.ts',{'./food-planning-estimate':est});
const inv=load('lib/food-inventory.ts',{'./food-plan':model});
const lib=load('lib/food-library.ts',{'./food-plan':model,'./food-inventory':inv});
const basic={id:'bar',name:'  Energy bar  ',unitType:'bar',gramsPerUnit:53,startingUnits:6,countInPack:true,packageGrams:2,category:'snack',notes:'Keep dry',customFields:[{label:'Storage',value:'hip pocket'}]};
const bulk={id:'rice',name:'Rice',unitType:'g',gramsPerUnit:1,startingUnits:500,countInPack:true,packageGrams:12};
const meal=(id,foodId,units,dayId='d1')=>({id,foodId,units,dayId,slot:'lunch',eventId:'event-'+dayId});
const events=['d1','d2'].map(dayId=>({id:'event-'+dayId,dayId,slot:'lunch',label:'Lunch',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'}));
const resupply=(foodId,units,waypointId='rs')=>({id:'r-'+foodId,foodId,units,fuelGrams:0,waypointId});
const stop={id:'rs',kind:'resupply',dayId:'d2'};
const plan=()=>({...model.emptyFoodPlan(),foods:[{...basic,name:'Energy bar'},bulk],mealEvents:events,meals:[meal('m1','bar',2),meal('m2','rice',150)],resupplies:[resupply('rice',200)]});
test('v110 rich food metadata survives strict server validation and read',()=>{
 const p=plan();p.foods.push({id:'custom',name:'Tortilla',unitType:'custom',customUnit:'tortilla',startingUnits:1.5,gramsPerUnit:60,countInPack:true});
 assert.deepEqual(model.validateFoodPlan(p,['d1','d2'],[stop]),p);
 assert.deepEqual(model.readFoodPlan({phase7:p}),p);
 assert.equal(model.FOOD_CATEGORIES.length,7);
});
test('unknown fields, malformed categories, custom units, packaging, metadata are rejected',()=>{
 const failures=[
  {category:'invalid'}, {unitType:'custom',customUnit:undefined},{unitType:'bar',customUnit:'hidden'},
  {packageGrams:-1},{packageGrams:10001},{customFields:[{label:'',value:'x'}]},
  {customFields:[{label:'Location',value:'a'},{label:'location',value:'b'}]},
  {customFields:Array.from({length:9},(_,i)=>({label:`Field ${i}`,value:''}))},
  {fake:true},
 ];
 for(const patch of failures){const p=plan();p.foods[0]={...p.foods[0],...patch};assert.throws(()=>model.validateFoodPlan(p,['d1','d2'],[stop]),/Invalid food item/);}
});
test('bulk grams and partial countable units have exact content weight',()=>{
 const p=plan();p.foods[0].startingUnits=1.5;
 const balances=inv.foodInventoryBalances(p);
 assert.equal(balances[0].knownWeightGrams,83.5); // half a bar still has its own wrapper
 assert.equal(balances[1].knownWeightGrams,512);
 assert.equal(inv.foodQuantityLabel(p.foods[0],1.5),'1.5 bars');
 assert.equal(inv.foodQuantityLabel({unitType:'custom',customUnit:'tortilla'},2),'2 tortillas');
});
test('packaging initially adds mass without changing edible quantity when meals are eaten',()=>{
 const p=plan();p.resupplies=[];p.meals=[meal('m1','bar',2),meal('m2','rice',150)];
 const f=model.projectFoodPlan(p,['d1','d2'],[],1000,0);
 assert.equal(f.startingPackagingGrams,24); // 6 wrappers x2g + one bulk bag x12g
 assert.equal(f.startingFoodKnownGrams,842); // 318+500 content, 24 packaging
 assert.equal(f.days[0].foodConsumedGrams,256); // 2 bars=106, rice=150
 assert.equal(f.days[0].packEndKnownGrams,1586); // base 1000 + food(842-256)=586
 assert.equal(f.days[0].packagingEndGrams,24);
});
test('package disposal reduces mass at end of day and leaves food quantity untouched',()=>{
 const p=plan();p.resupplies=[];p.packagingDisposals=[{id:'pd',dayId:'d1',foodId:'bar',grams:12}];
 const f=model.projectFoodPlan(p,['d1','d2'],[],0,0);
 assert.equal(f.days[0].packagingDisposedGrams,4);
 assert.equal(f.days[0].packagingEndGrams,20);
 assert.equal(f.days[0].foodEndGrams,842-256-4);
 assert.equal(f.days[1].packagingStartGrams,20);
 assert.deepEqual(model.readFoodPlan({phase7:p}),p);
 assert.deepEqual(model.validateFoodPlan(p,['d1','d2'],[]),p);
});
test('disposal cannot create negative packaging; shortfall is reported',()=>{
 const p=plan();p.resupplies=[];p.packagingDisposals=[{id:'pd',dayId:'d1',foodId:'bar',grams:100}];
 const f=model.projectFoodPlan(p,['d1','d2'],[],0,0);
 assert.equal(f.days[0].packagingDisposalShortfallGrams,96);
 assert.equal(f.days[0].packagingEndGrams,20);
});
test('premature disposal is rejected by forecast until wrappers actually become waste',()=>{
 const p=plan();p.meals=[];p.resupplies=[];
 p.packagingDisposals=[{id:'premature',dayId:'d1',foodId:'bar',grams:5}];
 const f=model.projectFoodPlan(p,['d1'],[],0,0);
 assert.equal(f.days[0].packagingDisposedGrams,0);
 assert.equal(f.days[0].packagingDisposalShortfallGrams,5);
 assert.equal(f.days[0].packagingEndGrams,24);
});
test('bulk resupply creates new packaging only when supplies arrive',()=>{
 const p=plan();p.meals=[];const f=model.projectFoodPlan(p,['d1','d2'],[stop],0,0);
 assert.equal(f.days[0].packagingStartGrams,24);
 assert.equal(f.days[1].foodAddedGrams,212);
 assert.equal(f.days[1].packagingStartGrams,36);
});
test('unknown weight remains unknown even with known packaging weight',()=>{
 const p=plan();p.foods[0].gramsPerUnit=null;
 const f=model.projectFoodPlan(p,['d1','d2'],[stop],0,0);
 assert.equal(f.missingFoodWeights,true);
 assert.equal(inv.foodInventoryBalances(p)[0].packagingWeightGrams,12);
 assert.equal(inv.foodInventoryBalances(p)[0].weightUnknown,true);
});
test('food name duplicate recognition ignores casing, extra whitespace, unicode variants',()=>{
 assert.equal(inv.normalizeFoodName('  Oatmeal   BAR  '),'oatmeal bar');
 assert.equal(inv.normalizeFoodName('ＯＡＴ'), 'oat');
});
test('batch edit preserves IDs and linked meal references, and does not corrupt bulk mass',()=>{
 const p=plan();const s=new Set(['bar','rice']);
 const next=inv.applyFoodBatch(p.foods,s,{category:'ingredient',quantityMode:'add',quantity:0.5,gramsPerUnit:20});
 assert.equal(next[0].startingUnits,6.5);
 assert.equal(next[1].startingUnits,500.5);
 assert.equal(next[0].gramsPerUnit,20);
 assert.equal(next[1].gramsPerUnit,1);
 assert.deepEqual(p.foods.map(f=>f.startingUnits),[6,500]);
 assert.equal(p.meals[0].foodId,next[0].id);
});
test('bulk conversion refuses stale references and preserves known edible mass otherwise',()=>{
 const p=plan();
 assert.throws(()=>inv.convertFoodMeasurement(p,'bar','g'),/Remove or reassign/);
 p.meals=p.meals.filter(m=>m.foodId!=='bar');
 const converted=inv.convertFoodMeasurement(p,'bar','g');
 assert.equal(converted.foods[0].unitType,'g');
 assert.equal(converted.foods[0].startingUnits,318);
 assert.equal(converted.foods[0].gramsPerUnit,1);
 assert.equal(p.foods[0].unitType,'bar');
});
test('deleting food removes only related assignments and preserves fuel from mixed resupplies',()=>{
 const p=plan();p.resupplies=[{id:'mixed',foodId:'bar',units:3,fuelGrams:120,waypointId:'rs'},resupply('rice',200)];
 p.packagingDisposals=[{id:'pd1',foodId:'bar',dayId:'d1',grams:2},{id:'pd2',foodId:'rice',dayId:'d2',grams:4}];
 const next=inv.removeFoodsAndReferences(p,new Set(['bar']));
 assert.deepEqual(next.foods.map(f=>f.id),['rice']);
 assert.deepEqual(next.meals.map(m=>m.id),['m2']);
 assert.deepEqual(next.resupplies[0],{id:'mixed',foodId:'',units:0,fuelGrams:120,waypointId:'rs'});
 assert.equal(next.resupplies[1].foodId,'rice');
 assert.deepEqual(next.packagingDisposals.map(d=>d.id),['pd2']);
 assert.equal(p.foods.length,2);
});
test('batch operations reject NaN and out-of-range unit mass',()=>{
 const p=plan();
 assert.throws(()=>inv.applyFoodBatch(p.foods,new Set(['bar']),{quantityMode:'set',quantity:NaN}),/Invalid batch/);
 assert.throws(()=>inv.applyFoodBatch(p.foods,new Set(['bar']),{gramsPerUnit:-10}),/Invalid batch/);
});
test('inventory-only JSON exports and imports without schedule or linked ID leaks',()=>{
 const p=plan();const dump=lib.exportFoodInventoryJSON(p.foods);
 assert.ok(!dump.includes('m1'));
 assert.ok(!dump.includes('r-rice'));
 const items=lib.readFoodInventoryJSON(dump);
 assert.equal(items.length,2);
 assert.ok(items.every(x=>!Object.hasOwn(x,'id')));
 assert.equal(items[0].packageGrams,2);
 assert.equal(items[0].customFields[0].label,'Storage');
});
test('merge import skips same name/unit instead of duplicating or mutating existing assignments',()=>{
 let id=0;
 const p=plan();const incoming=lib.readFoodInventoryJSON(lib.exportFoodInventoryJSON(p.foods));
 const result=lib.mergeFoodTemplates(p.foods,[...incoming,{...incoming[0],name:'Peanut butter'}],()=>`new${++id}`);
 assert.equal(result.added,1);assert.equal(result.skipped,2);
 assert.equal(result.foods.length,3);assert.equal(result.foods[0],p.foods[0]);
 assert.equal(result.foods[2].id,'new1');
});
test('import rejects crafted payloads, too many entries and unsupported versions',()=>{
 for(const json of [JSON.stringify({type:'not-food',version:1,foods:[]}),JSON.stringify({type:'trailpicker-food-inventory',version:2,foods:[]}),JSON.stringify({type:'trailpicker-food-inventory',version:1,foods:[{name:'X',startingUnits:-1,gramsPerUnit:1,countInPack:true}]}),'{oops', 'x'.repeat(250001)]) assert.throws(()=>lib.readFoodInventoryJSON(json));
});
test('bulk paste accepts simple lines and measured food; refuses malformed units',()=>{
 const result=lib.parseBulkFoodLines('Oatmeal\nBar | 6 | bar | 55\nTrail mix | 500 | g');
 assert.equal(result.length,3);
 assert.equal(result[1].startingUnits,6);assert.equal(result[1].gramsPerUnit,55);
 assert.equal(result[2].gramsPerUnit,1);
 assert.throws(()=>lib.parseBulkFoodLines('Rice | 400 | zzz'),/Invalid food/);
});
test('food library and bundles validate safely and preserve cross-trip reusable metadata',()=>{
 const p=plan();const snapshot=p.foods.map(({id,...food})=>food);
 const library={version:1,foods:snapshot,bundles:[{id:'b1',name:'Weekender kit',items:snapshot}]};
 assert.deepEqual(lib.readFoodLibraryJSON(JSON.stringify(library)),library);
 const fresh=lib.foodFromTemplate(snapshot[0],'newId');
 assert.equal(fresh.id,'newId');assert.equal(fresh.name,'Energy bar');
 assert.notEqual(fresh.customFields[0],snapshot[0].customFields[0]);
 assert.throws(()=>lib.readFoodLibraryJSON(JSON.stringify({...library,version:999})));
});
test('CSV export escapes quotes and newlines instead of corrupting columns',()=>{
 const lines=lib.exportFoodInventoryCSV([{...basic,name:'Food "A", mixed\noats'}]);
 assert.match(lines,/"Food ""A"", mixed\noats"/);
 assert.match(lines,/"Packaging grams"/);
});
test('trip date edits remove stale packaging day and import remaps packaging day',()=>{
 const source=read('lib/trip-planner-actions.ts');const importing=read('app/build/actions.ts');
 assert.match(source,/phase7\.packagingDisposals\.filter\(keepDay\)/);
 assert.match(importing,/phase7\.packagingDisposals\.map\(entry/);
});
test('UI keeps main heading outside cards and has advanced controls on demand',()=>{
 const ui=read('components/builder/FoodInventorySection.tsx');
 const planner=read('components/builder/FoodConsumablesPlanner.tsx');
 assert.ok(ui.indexOf('id="food-inventory-heading"')<ui.indexOf('rounded-xl border border-gray-200 bg-white p-5'));
 for(const t of ['Batch add','Food library','Export JSON','Export CSV','Batch edit','Custom details','Packaging disposal','Save bundle','Food name to add','Archive food','Undo deletion','Search inventory','Select visible'])assert.ok(ui.includes(t),t);
 assert.ok(planner.indexOf('<FoodInventorySection')<planner.indexOf('<MealPlanningSection'));
});
test('all changed TS/TSX files parse without errors',()=>{
 for(const file of ['lib/food-plan.ts','lib/food-inventory.ts','lib/food-library.ts','components/builder/FoodInventorySection.tsx','components/builder/FoodConsumablesPlanner.tsx','lib/trip-planner-actions.ts','app/build/actions.ts']) {
  const f=ts.createSourceFile(file,read(file),ts.ScriptTarget.ES2020,true,file.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  assert.equal(f.parseDiagnostics.length,0,file);
 }
});
