const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
function load(rel,deps={}) {
 const compiled=ts.transpileModule(read(rel),{fileName:rel,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},reportDiagnostics:true});
 assert.equal(compiled.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length??0,0);
 const mod={exports:{}};new Function('require','module','exports',compiled.outputText)(name=>{if(Object.hasOwn(deps,name))return deps[name];throw Error(`Unplanned dependency ${name}`);},mod,mod.exports);
 return mod.exports;
}
const estimate=load('lib/food-planning-estimate.ts');
const model=load('lib/food-plan.ts',{'./food-planning-estimate':estimate});
const inv=load('lib/food-inventory.ts',{'./food-plan':model});
const lib=load('lib/food-library.ts',{'./food-plan':model,'./food-inventory':inv});
const foo=(id,name,qty,unit='bar',w=50,pkg=2)=>({id,name,startingUnits:qty,unitType:unit,gramsPerUnit:unit==='g'?1:w,packageGrams:pkg,countInPack:true});
const meal=(id,foodId,units,dayId='d1')=>({id,foodId,units,dayId,slot:'lunch',eventId:'event-'+dayId});
const events=['d1','d2'].map(dayId=>({id:'event-'+dayId,dayId,slot:'lunch',label:'Lunch',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'}));
const resupply=(id,foodId,units,waypointId='w2',fuelGrams=0)=>({id,foodId,units,waypointId,fuelGrams});
const route=[{id:'w2',dayId:'d2',kind:'resupply'}];
const base=()=>({...model.emptyFoodPlan(),foods:[foo('rice','Rice',150,'g',1,10),foo('bar','Bar',1.5,'bar',50,3)],mealEvents:events,
  meals:[meal('m1','rice',150),meal('m2','bar',0.5)],
  resupplies:[resupply('r1','rice',250),resupply('r2','bar',1.5,'w2',50)]});

test('v111 archived food retains linked meal and food resupply while leaving fuel in active plan',()=>{
 const plan=base();
 const out=inv.archiveFoods(plan,new Set(['bar']),new Date('2026-11-18T10:00:00Z').toISOString());
 assert.equal(out.foods.length,1);
 assert.equal(out.meals.length,1);
 assert.equal(out.foodTrash.length,1);
 assert.equal(out.foodTrash[0].food.id,'bar');
 assert.equal(out.foodTrash[0].meals.length,1);
 assert.equal(out.foodTrash[0].resupplies[0].fuelGrams,0);
 assert.equal(out.resupplies.find(r=>r.id==='r2').fuelGrams,50);
 assert.equal(out.resupplies.find(r=>r.id==='r2').foodId,'');
 assert.deepEqual(model.readFoodPlan({phase7:out}),out);
 assert.deepEqual(model.validateFoodPlan(out,['d1','d2'],route),out);
});
test('v111 restore after a save brings back food and valid links with safe IDs, not duplicated fuel',()=>{
 const archived=inv.archiveFoods(base(),new Set(['bar']),new Date().toISOString());
 const loaded=model.readFoodPlan({phase7:JSON.parse(JSON.stringify(archived))});
 const r=inv.restoreArchivedFood(loaded,'bar',new Set(['d1','d2']),new Set(['w2']),()=> 'recreated');
 assert.equal(r.plan.foodTrash.length,0);
 assert.equal(r.restoredMeals,1);
 assert.equal(r.restoredResupplies,1);
 assert.equal(r.plan.resupplies.filter(x=>x.fuelGrams>0).length,1);
 assert.equal(r.plan.resupplies.find(x=>x.foodId==='bar').fuelGrams,0);
 assert.deepEqual(model.validateFoodPlan(r.plan,['d1','d2'],route),r.plan);
});
test('v111 restore skips removed days and resupply waypoints rather than reintroducing invalid references',()=>{
 const archived=inv.archiveFoods(base(),new Set(['bar']),new Date().toISOString());
 const r=inv.restoreArchivedFood(archived,'bar',new Set(['d2']),new Set(),()=> 'fresh');
 assert.equal(r.skippedMeals,1);
 assert.equal(r.skippedResupplies,1);
 assert.equal(r.plan.meals.some(x=>x.foodId==='bar'),false);
});
test('v111 malformed archive records are rejected server-side and ignored in tolerant reads',()=>{
 const plan=inv.archiveFoods(base(),new Set(['bar']),new Date().toISOString());
 for(const patch of [{id:'fake'},{deletedAt:'nope'},{food:{...plan.foodTrash[0].food,packageGrams:-5}}]){
  const bad={...plan,foodTrash:[{...plan.foodTrash[0],...patch}]};
  assert.throws(()=>model.validateFoodPlan(bad,['d1','d2'],route));
  assert.equal(model.readFoodPlan({phase7:bad}).foodTrash.length,0);
 }
});
test('v111 resupplied bulk packages have separate disposal eligibility',()=>{
 const p=base();p.foods=[foo('rice','Rice',100,'g',1,10)];
 p.meals=[meal('first','rice',100),meal('second','rice',50,'d2')];
 p.resupplies=[resupply('rs','rice',100)];
 p.packagingDisposals=[{id:'discard1',dayId:'d1',foodId:'rice',grams:10},{id:'discard2',dayId:'d2',foodId:'rice',grams:10}];
 const projection=model.projectFoodPlan(p,['d1','d2'],route,0,0);
 assert.equal(projection.days[0].packagingDisposedGrams,10);
 assert.equal(projection.days[1].packagingStartGrams,10); // new unopened Day 2 bag
 assert.equal(projection.days[1].packagingDisposedGrams,0); // half the new bag remains
 assert.equal(projection.days[1].packagingDisposalShortfallGrams,10);
 assert.equal(projection.days[1].packagingEndGrams,10);
});
test('v111 fractional countable food carries a whole final wrapper, with partial wrapper eligibility',()=>{
 const p=base();p.foods=[foo('bar','Bar',1.5,'bar',50,3)];p.resupplies=[];
 p.meals=[meal('half','bar',0.5),meal('finish','bar',1,'d2')];
 p.packagingDisposals=[{id:'early',dayId:'d1',foodId:'bar',grams:3},{id:'later',dayId:'d2',foodId:'bar',grams:6}];
 const projection=model.projectFoodPlan(p,['d1','d2'],[],0,0);
 assert.equal(inv.foodPackagingWeight(p.foods[0],1.5),6);
 assert.equal(projection.days[0].packagingDisposedGrams,0);
 assert.equal(projection.days[1].packagingDisposedGrams,6);
});
test('v111 CSV roundtrips quoted commas, newlines, units, unknown mass, and custom singular/plural',()=>{
 const input=[foo('one','Oatmeal, instant',4,'packet',null,3),foo('two','Rice\nshort',500,'g',1,12),{
  ...foo('three','-formula',2,'custom',60,5),customUnit:'tortilla',customUnitPlural:'tortillas',notes:'use before rain,\nif possible',category:'ingredient'}];
 const text=lib.exportFoodInventoryCSVSafe(input);
 assert.match(text,/"'-formula"/);
 const result=lib.parseFoodInventoryCSV(text);
 assert.equal(result.length,3);
 assert.equal(result[0].name,'Oatmeal, instant');
 assert.equal(result[0].gramsPerUnit,null);
 assert.equal(result[1].name,'Rice\nshort');
 assert.equal(result[1].unitType,'g');
 assert.equal(result[2].name,'-formula');
 assert.equal(result[2].customUnit,'tortilla');
 assert.equal(result[2].customUnitPlural,'tortillas');
 assert.equal(result[2].notes,'use before rain,\nif possible');
});
test('v111 CSV rejects invalid fields and malicious/oversized files before modifying inventory',()=>{
 for(const text of ['Name,Starting quantity\nA,-2','Name,Unit\nRice,wrong','Name,Name\nA,B','Name\n"unclosed', 'Name,Starting quantity\nA,Infinity']){
  assert.throws(()=>lib.parseFoodInventoryCSV(text));
 }
});
test('v111 import conflict policy preserves food IDs and meal links, never overwrites silently',()=>{
 const existing=[foo('orig','Oatmeal',2,'packet',50,1)];
 const incoming=[{...existing[0],id:undefined,startingUnits:4,gramsPerUnit:60},foo('incoming','Trail mix',250,'g',1,10)].map(({id,...f})=>f);
 const selected=new Set([0,1]);
 const skip=lib.applyFoodImport(existing,incoming,selected,'skip',()=> 'new');
 assert.equal(skip.added,1);assert.equal(skip.updated,0);assert.equal(skip.foods[0].startingUnits,2);
 const sum=lib.applyFoodImport(existing,incoming,selected,'add-quantity',()=> 'new');
 assert.equal(sum.foods[0].id,'orig');assert.equal(sum.foods[0].startingUnits,6);
 assert.equal(sum.foods[0].gramsPerUnit,50);
 assert.equal(sum.warnings.length,1);
 const replace=lib.applyFoodImport(existing,incoming,selected,'replace',()=> 'new');
 assert.equal(replace.foods[0].id,'orig');assert.equal(replace.foods[0].startingUnits,4);
 const both=lib.applyFoodImport(existing,incoming,new Set([0]),'keep-both',()=> 'new');
 assert.equal(both.foods.length,2);assert.match(both.foods[1].name,/imported/);
 assert.equal(existing.length,1);
});
test('v111 import operation is atomic when capacity or quantity validation fails',()=>{
 const existing=[foo('orig','Oatmeal',9999,'packet',50,1)];
 const incoming=[{...foo('s','Oatmeal',3,'packet',50,1),id:undefined}];
 assert.throws(()=>lib.applyFoodImport(existing,incoming,new Set([0]),'add-quantity',()=> 'new'),/10,000/);
 assert.equal(existing[0].startingUnits,9999);
});
test('v111 no meal/resupply UI redesign, account access checks, and schema migration shipped',()=>{
 const ui=read('components/builder/FoodInventorySection.tsx');
 const parent=read('components/builder/FoodConsumablesPlanner.tsx');
 const action=read('lib/food-library-actions.ts');
 const schema=read('prisma/schema.prisma');
 assert.ok(ui.includes('Review imported foods'));
 assert.ok(ui.includes('Recently removed food'));
 assert.ok(ui.includes('Save library'));
 assert.ok(ui.includes('Merge latest cloud'));
 assert.ok(ui.includes('Potential double-counting with Builder'));
 assert.ok(parent.includes('builderConsumables={pack.lines.filter'));
 assert.ok(action.includes('currentBuildUserId()'));
 assert.ok(action.includes('where:{userId,revision:expectedRevision}'));
 assert.ok(schema.includes('model FoodLibraryRecord'));
 assert.ok(fs.existsSync(path.join(root,'prisma/migrations/202611180001_food_library_record/migration.sql')));
});

test('v111 account library actions enforce per-user isolation, schema validation and optimistic revision checks',async()=>{
 let user='user-a';
 const store=new Map();
 const prisma={foodLibraryRecord:{
  findUnique:async({where})=>store.get(where.userId)??null,
  create:async({data})=>{
   if(store.has(data.userId)){const e=Error('unique');e.code='P2002';throw e;}
   store.set(data.userId,{...data});return {revision:data.revision};
  },
  updateMany:async({where,data})=>{
   const row=store.get(where.userId);
   if(!row||row.revision!==where.revision)return {count:0};
   store.set(where.userId,{...row,data:data.data,revision:row.revision+1});return {count:1};
  }
 }};
 const actions=load('lib/food-library-actions.ts',{
  '@/lib/build-access':{currentBuildUserId:async()=>user},
  '@/lib/prisma':{prisma},
  '@/lib/food-library':lib,
 });
 const input=JSON.stringify({version:1,foods:[{name:'Oatmeal',startingUnits:4,gramsPerUnit:75,countInPack:true}],bundles:[]});
 let r=await actions.getRemoteFoodLibrary();assert.equal(r.revision,0);assert.deepEqual(r.library.foods,[]);
 r=await actions.putRemoteFoodLibrary(input,0);assert.equal(r.revision,1);
 assert.equal((await actions.getRemoteFoodLibrary()).library.foods[0].name,'Oatmeal');
 await assert.rejects(()=>actions.putRemoteFoodLibrary(input,0),/changed|created/);
 await assert.rejects(()=>actions.putRemoteFoodLibrary('{"version":4}',1),/Unsupported/);
 r=await actions.putRemoteFoodLibrary(input,1);assert.equal(r.revision,2);
 await assert.rejects(()=>actions.putRemoteFoodLibrary(input,1),/changed/);
 user='user-b';assert.equal((await actions.getRemoteFoodLibrary()).revision,0);
 user=null;assert.equal(await actions.getRemoteFoodLibrary(),null);
 await assert.rejects(()=>actions.putRemoteFoodLibrary(input,0),/Sign in/);
 user='user-a';assert.equal((await actions.getRemoteFoodLibrary()).revision,2);
});
test('v111 archive capacity refuses to erase older data silently',()=>{
 const p=base();p.foodTrash=Array.from({length:30},(_,i)=>({
  id:`old-${i}`,deletedAt:'2026-11-18T10:00:00Z',
  food:foo(`old-${i}`,`Old ${i}`,1),meals:[],resupplies:[],packagingDisposals:[],
 }));
 assert.throws(()=>inv.archiveFoods(p,new Set(['bar']),'2026-11-18T10:00:00Z'),/full/);
 assert.equal(p.foods.length,2);assert.equal(p.foodTrash.length,30);
});
