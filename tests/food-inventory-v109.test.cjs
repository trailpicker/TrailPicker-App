const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const root = path.join(__dirname,'..');
const read = rel => fs.readFileSync(path.join(root,rel),'utf8');
function load(rel,deps={}) {
  const output=ts.transpileModule(read(rel),{fileName:rel, compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},reportDiagnostics:true});
  assert.equal(output.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length??0,0,rel);
  const m={exports:{}};
  new Function('require','module','exports',output.outputText)(name=>{
    if (Object.prototype.hasOwnProperty.call(deps,name)) return deps[name];
    throw new Error('Unexpected import: '+name);
  },m,m.exports);
  return m.exports;
}
const est=load('lib/food-planning-estimate.ts');
const model=load('lib/food-plan.ts',{'./food-planning-estimate':est});
const inv=load('lib/food-inventory.ts',{'./food-plan':model});
const standard={id:'oat',name:'Oatmeal',startingUnits:4,gramsPerUnit:80,countInPack:true,unitType:'serving',notes:'Repack before leaving'};
const bulk={id:'mix',name:'Trail mix',startingUnits:400,gramsPerUnit:1,countInPack:true,unitType:'g'};
const meal=(id,foodId,units,dayId='d1')=>({id,foodId,units,dayId,slot:'lunch',eventId:'event-'+dayId});
const events=['d1','d2'].map(dayId=>({id:'event-'+dayId,dayId,slot:'lunch',label:'Lunch',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'}));
const stop={id:'stop',dayId:'d2',kind:'resupply'};
const resupply={id:'rs',waypointId:'stop',foodId:'mix',units:100,fuelGrams:0};
const base=()=>({...model.emptyFoodPlan(),foods:[standard,bulk],mealEvents:events,meals:[meal('m1','oat',3),meal('m2','mix',150)],resupplies:[resupply]});
test('v109 stores unit type and optional notes alongside legacy food rows',()=>{
  const p=base();
  assert.deepEqual(model.validateFoodPlan(p,['d1','d2'],[stop]),p);
  assert.deepEqual(model.readFoodPlan({phase7:p}),p);
  const legacy={...model.emptyFoodPlan(),foods:[{id:'legacy',name:'Bar',startingUnits:3,gramsPerUnit:null,countInPack:true}]};
  assert.deepEqual(model.validateFoodPlan(legacy,[],[]),legacy);
  assert.deepEqual(model.readFoodPlan({phase7:legacy}),legacy);
});
test('rejects invalid or malicious food units, bulk weight mismatch and overlong notes',()=>{
  for(const patch of [{unitType:'ounces'},{unitType:'g',gramsPerUnit:3},{notes:'x'.repeat(301)},{extra:'ignored'}]) {
    const p=base();p.foods[0]={...p.foods[0],...patch};
    assert.throws(()=>model.validateFoodPlan(p,['d1','d2'],[stop]),/Invalid food item/);
  }
});
test('bulk food is stored in grams and depleted by manual gram portions',()=>{
  const p=base();const f=model.projectFoodPlan(p,['d1','d2'],[stop],1000,0);
  assert.equal(f.startingFoodKnownGrams,720);
  assert.equal(f.days[0].foodConsumedGrams,390); // 3 oatmeal servings + 150 g mix
  assert.equal(f.days[0].foodEndGrams,330);
  assert.equal(f.days[1].foodAddedGrams,100);
});
test('later resupply does not hide an earlier food shortage in the day forecast',()=>{
  const p=base();p.foods=[bulk];p.meals=[meal('early','mix',500,'d1')];
  const overview=inv.foodInventoryBalances(p)[0];
  assert.equal(overview.shortfall,0); // available across full trip: 400+100
  const forecast=model.projectFoodPlan(p,['d1','d2'],[stop],0,0);
  assert.equal(forecast.days[0].shortfalls[0].missingUnits,100);
});
test('inventory overview tracks packed, scheduled, resupply and remaining separately',()=>{
  const [a,b]=inv.foodInventoryBalances(base());
  assert.deepEqual([a.packed,a.scheduled,a.restock,a.unassigned,a.shortfall],[4,3,0,1,0]);
  assert.deepEqual([b.packed,b.scheduled,b.restock,b.unassigned,b.shortfall],[400,150,100,350,0]);
  assert.equal(a.knownWeightGrams,320);assert.equal(b.knownWeightGrams,400);
  assert.equal(inv.foodQuantityLabel(standard,3),'3 servings');
  assert.equal(inv.foodQuantityLabel(bulk,125),'125 g');
});
test('inventory shortfalls never turn remaining supply negative',()=>{
  const p=base();p.meals.push(meal('m3','oat',5));
  const b=inv.foodInventoryBalances(p)[0];
  assert.equal(b.shortfall,4);assert.equal(b.unassigned,0);
});
test('unknown unit mass remains unknown instead of silently set to zero',()=>{
  const p=base();p.foods[0].gramsPerUnit=null;
  const balance=inv.foodInventoryBalances(p)[0];
  assert.equal(balance.weightUnknown,true);
  assert.equal(model.projectFoodPlan(p,['d1','d2'],[stop],0,0).missingFoodWeights,true);
});
test('v110 modular inventory follows Route and Weather heading hierarchy',()=>{
  const planner=read('components/builder/FoodConsumablesPlanner.tsx');
  const ui=read('components/builder/FoodInventorySection.tsx');
  assert.ok(planner.indexOf('<FoodInventorySection')<planner.indexOf('<MealPlanningSection'));
  assert.match(ui,/id="food-inventory-heading" className="text-base font-bold text-gray-950"/);
  assert.match(ui,/onSubmit=\{event=>\{event.preventDefault\(\);addFood\(\);\}\}/);
  assert.match(ui,/foodInventoryBalances\(plan\)/);
  assert.match(ui,/FOOD_UNIT_TYPES.map\(unit/);
  assert.match(ui,/Packed food lives here/);
  assert.match(ui,/confirmation===food.id/);
  assert.doesNotMatch(ui,/Include in weight forecast \(uncheck if counted in Builder\)/);
  for(const text of ['<MealPlanningSection','Water','Fuel & other consumables','Food & fuel resupply','Consumption forecast','<WaterPlanningSection','saveTripFoodPlan(form)']) assert.ok(planner.includes(text));
});
test('v109 UI and models parse as valid TypeScript',()=>{
  for(const file of ['components/builder/FoodConsumablesPlanner.tsx','components/builder/FoodInventorySection.tsx','lib/food-inventory.ts','lib/food-library.ts','lib/food-plan.ts']) {
    const syntax=ts.createSourceFile(file,read(file),ts.ScriptTarget.ES2020,true,file.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
    assert.equal(syntax.parseDiagnostics.length,0,file);
  }
});
