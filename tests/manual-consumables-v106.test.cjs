const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
function load(rel, deps = {}) {
  const source = read(rel);
  const result = ts.transpileModule(source, {fileName:rel,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2017},reportDiagnostics:true});
  const errors = (result.diagnostics||[]).filter(d => d.category===ts.DiagnosticCategory.Error);
  assert.equal(errors.length,0,`Syntax errors in ${rel}: ${errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')).join(', ')}`);
  const loadedModule={exports:{}};
  new Function('require','module','exports',result.outputText)(name => {
    if (Object.prototype.hasOwnProperty.call(deps,name)) return deps[name];
    throw new Error(`Unexpected require ${name} in ${rel}`);
  },loadedModule,loadedModule.exports);
  return loadedModule.exports;
}
const estimates=load('lib/food-planning-estimate.ts');
const model=load('lib/food-plan.ts',{'./food-planning-estimate':estimates});
const make = () => ({...model.emptyFoodPlan(),
  foods:[{id:'rice',name:'Rice',gramsPerUnit:100,startingUnits:4,countInPack:true}],
  meals:[{id:'meal',dayId:'d1',slot:'dinner',foodId:'rice',units:2,heated:true}],
  water:{startingLiters:2,countInPack:true,days:[{dayId:'d1',usedLiters:1,refilledLiters:0},{dayId:'d2',usedLiters:2,refilledLiters:1.5}]},
  fuelDays:[{dayId:'d1',gramsUsed:10},{dayId:'d2',gramsUsed:15}],
  settings:{...model.emptyFoodPlan().settings,startingFuelGrams:50},
});
test('manual food/water/fuel values validate and round-trip in private phase7',()=>{
 const plan=make();
 assert.deepEqual(model.validateFoodPlan(plan,['d1','d2'],[]),plan);
 assert.deepEqual(model.readFoodPlan({phase7:plan}),plan);
});
test('forecast accounts for manually consumed water, refills, food, and fuel',()=>{
 const p=make();
 const f=model.projectFoodPlan(p,['d1','d2'],[],1000,0);
 assert.equal(f.initialCarriedKnownGrams,3450); // 1000 base + 400 food + 2000 water + 50 fuel
 assert.equal(f.days[0].packStartKnownGrams,3450);
 assert.equal(f.days[0].packEndKnownGrams,2240); // 1000 + 200 food + 1000 water + 40 fuel
 assert.equal(f.days[1].packStartKnownGrams,3740); // + 1.5 L refill
 assert.equal(f.days[1].packEndKnownGrams,1725); // 1000 + 200 food + 0.5 L + 25 fuel
 assert.equal(f.days[1].waterEndLiters,0.5);
 assert.equal(f.fuelNeededGrams,25);
 assert.equal(f.days[0].fuelConsumedGrams,10); // avoids old 12 g heating estimate
});
test('manual fuel zero disables legacy hot-meal fuel use; old plans preserve old behavior',()=>{
 const p=make();p.fuelDays=[];
 assert.equal(model.projectFoodPlan(p,['d1','d2'],[],0,0).days[0].fuelConsumedGrams,0);
 delete p.fuelDays;
 assert.equal(model.projectFoodPlan(p,['d1','d2'],[],0,0).days[0].fuelConsumedGrams,12);
});
test('water and fuel can be excluded from pack mass if already in Builder',()=>{
 const p=make();p.water.countInPack=false;p.settings.countFuelInPack=false;
 const f=model.projectFoodPlan(p,['d1','d2'],[],1000,0);
 assert.equal(f.initialCarriedKnownGrams,1400);
 assert.equal(f.days[0].packStartKnownGrams,1400);
});
test('manual shortfalls are reported without negative balances',()=>{
 const p=make();p.water.startingLiters=0;p.water.days[0].usedLiters=2;p.water.days[1].refilledLiters=0;
 p.settings.startingFuelGrams=2;
 const f=model.projectFoodPlan(p,['d1','d2'],[],0,0);
 assert.equal(f.days[0].waterShortfallLiters,2);
 assert.equal(f.days[0].waterEndLiters,0);
 assert.equal(f.days[0].fuelShortfallGrams,8);
 assert.equal(f.days[1].fuelShortfallGrams,15);
});
test('rejects forged water fields, duplicates, invalid day IDs, and fuel ranges',()=>{
 const p=make();p.water.extra='hidden';
 assert.throws(()=>model.validateFoodPlan(p,['d1','d2'],[]),/Invalid manual water/);
 delete p.water.extra;p.water.days.push({...p.water.days[0]});
 assert.throws(()=>model.validateFoodPlan(p,['d1','d2'],[]),/Duplicate water day/);
 p.water.days.pop();p.fuelDays[0].dayId='orphan';
 assert.throws(()=>model.validateFoodPlan(p,['d1','d2'],[]),/Invalid manual fuel day/);
 p.fuelDays[0].dayId='d1';p.fuelDays[0].gramsUsed=90000;
 assert.throws(()=>model.validateFoodPlan(p,['d1','d2'],[]),/Invalid manual fuel day/);
});
test('old saved plans without manual fields still round-trip unchanged',()=>{
 const p=model.emptyFoodPlan();
 assert.deepEqual(model.validateFoodPlan(p,[],[]),p);
 assert.deepEqual(model.readFoodPlan({phase7:p}),p);
});
test('one-page layout has expandable days, manual inventory, water, fuel, resupply, and forecast',()=>{
 const ui=read('components/builder/FoodConsumablesPlanner.tsx');
 for(const item of ['Meal plan','Food inventory','Water','Fuel & other consumables','Food & fuel resupply','Consumption forecast','<WaterPlanningSection']) {
  assert.ok(ui.includes(item),`Missing UI section ${item}`);
 }
 assert.match(ui,/aria-expanded=\{open\}/);
 assert.doesNotMatch(ui,/Quick supply estimate|Estimated food weight over time|Detailed inventory & resupply/);
 assert.doesNotMatch(ui,/<Tabs|role="tab"/);
});
test('trip-day changes and imports also handle manual water/fuel day references',()=>{
 const actions=read('lib/trip-planner-actions.ts');
 const imports=read('app/build/actions.ts');
 assert.match(actions,/phase7\.fuelDays\.filter\(keepDay\)/);
 assert.match(actions,/oldWater\.days\.filter\(keepDay\)/);
 assert.match(imports,/phase7\.fuelDays\.map\(entry/);
 assert.match(imports,/phase7\.water\.days\.map\(entry/);
});
test('changed TS/TSX modules have valid TypeScript syntax',()=>{
 for(const rel of ['components/builder/FoodConsumablesPlanner.tsx','lib/food-plan.ts','app/build/actions.ts','lib/trip-planner-actions.ts']) {
  const file=ts.createSourceFile(rel,read(rel),ts.ScriptTarget.ES2017,true,rel.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  assert.equal(file.parseDiagnostics.length,0,`${rel}: ${file.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')).join(', ')}`);
 }
});

