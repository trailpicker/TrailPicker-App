// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/food-plan.ts";

import * as dep5 from "../../lib/trip-resources-export.ts";
import * as dep6 from "../../lib/trip-planner.ts";


// food plan integration
{
  const test = dep1.default;
  const assert = dep2.default;
  const { emptyFoodPlan } = dep3;

  const { exportPackCsv, printableTripHtml } = dep5;
  const { emptyLogistics } = dep6;

  const plan={...emptyFoodPlan(),foods:[{id:'f',name:'=Sensitive name',gramsPerUnit:180,startingUnits:2,countInPack:true}],
    meals:[{id:'ingredient',eventId:'m',dayId:'d',slot:'dinner',foodId:'f',units:1}],
    mealEvents:[{id:'m',dayId:'d',slot:'dinner',label:'Dinner',notes:'',audience:'group',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'}],
    resupplyPlan:{version:1,events:[{id:'r',dayId:'d',name:'Pickup',status:'planned',order:0,notes:'',waypointId:'rs',foodInventoryLinked:true,foodPosition:'before-breakfast',lines:[{id:'line1',category:'food',description:'Meal supply',foodId:'f',unit:'units',quantity:2}]}]}};

  test('packing CSV and print view show planned food without raw formula execution',()=>{
   const payload={name:'Test',packLines:[],days:[{id:'d',date:new Date('2026-06-01T12:00:00Z'),startLocation:null,endLocation:null,notes:null}],
    points:[],logistics:emptyLogistics,bookings:[],foodPlan:plan};
   const csv=exportPackCsv(payload);
   assert.match(csv,/'=Sensitive name/);
   const html=printableTripHtml(payload);
   assert.match(html,/Food &amp; meals/);
   assert.match(html,/Day 1 · dinner/);
   assert.match(html,/=Sensitive name/);
  });
}

// food plan
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateFoodPlan, projectFoodPlan, emptyFoodPlan} = dep3;

  const make = () => ({
    ...emptyFoodPlan(),
    foods: [
      { id:'rice',name:'Rice packet',gramsPerUnit:100,startingUnits:3,countInPack:true },
      { id:'bars',name:'Snack bar',gramsPerUnit:50,startingUnits:2,countInPack:true },
    ],
    meals:[{id:'i1',eventId:'m1',dayId:'d1',slot:'dinner',foodId:'rice',units:1},
      {id:'i2',eventId:'m2',dayId:'d2',slot:'lunch',foodId:'bars',units:1}],
    mealEvents:[
      {id:'m1',dayId:'d1',slot:'dinner',label:'Rice dinner',notes:'',audience:'group',serves:1,heated:true,requirements:['stove'],scenarioId:'default'},
      {id:'m2',dayId:'d2',slot:'lunch',label:'Snack lunch',notes:'',audience:'group',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'},
    ],
  });
  const days=['d1','d2'];
  const route=[{id:'s1',kind:'resupply',dayId:'d2'}];

  test('retired root fuel and resupply ledgers are rejected rather than silently resurrected',()=>{
    for(const extra of [{settings:{startingFuelGrams:30}},{resupplies:[]},{fuelDays:[]}]) {
      assert.throws(()=>validateFoodPlan({...emptyFoodPlan(),...extra},days,route));
    }
  });
  test('unknown food mass is not silently represented as complete',()=>{
    const p=make();p.foods[0].gramsPerUnit=null;
    const result=projectFoodPlan(p,days,route,0,0);
    assert.equal(result.missingFoodWeights,true);
    assert.equal(result.days[0].foodStartGrams,null);
  });
  test('food already in Builder can be excluded from double-counted carried mass',()=>{
    const p=make();p.foods[0].countInPack=false;
    const result=projectFoodPlan(p,days,route,500,400);
    assert.equal(result.initialCarriedKnownGrams,1000);
  });
  test('invalid root properties are rejected by current strict validation',()=>{
    assert.throws(()=>validateFoodPlan({...emptyFoodPlan(),unrecognized:true},days,route));
  });
}

// food inventory
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');

  
  

  
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');
  const inv=load('lib/food-inventory.ts',{'./food-plan':model});
  const standard={id:'oat',name:'Oatmeal',startingUnits:4,gramsPerUnit:80,countInPack:true,unitType:'serving',notes:'Repack before leaving'};
  const bulk={id:'mix',name:'Trail mix',startingUnits:400,gramsPerUnit:1,countInPack:true,unitType:'g'};
  const meal=(id,foodId,units,dayId='d1')=>({id,foodId,units,dayId,slot:'lunch',eventId:'event-'+dayId});
  const events=['d1','d2'].map(dayId=>({id:'event-'+dayId,dayId,slot:'lunch',label:'Lunch',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'}));
  const stop={id:'stop',dayId:'d2',kind:'resupply'};
  void ({id:'rs',waypointId:'stop',foodId:'mix',units:100,fuelGrams:0});
  const base=()=>({...model.emptyFoodPlan(),foods:[standard,bulk],mealEvents:events,meals:[meal('m1','oat',3),meal('m2','mix',150)]});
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
  test('bulk food is stored in grams and depleted by scheduled meals',()=>{
    const p=base();const f=model.projectFoodPlan(p,['d1','d2'],[stop],1000,0);
    assert.equal(f.startingFoodKnownGrams,720);
    assert.equal(f.days[0].foodConsumedGrams,390); // 3 oatmeal servings + 150 g mix
    assert.equal(f.days[0].foodEndGrams,330);
    assert.equal(f.days[1].foodAddedGrams,0); // pickups are now recorded via resupplyPlan
  });
  test('inventory overview tracks packed, scheduled, resupply and remaining separately',()=>{
    const [a,b]=inv.foodInventoryBalances(base());
    assert.deepEqual([a.packed,a.scheduled,a.restock,a.unassigned,a.shortfall],[4,3,0,1,0]);
    assert.deepEqual([b.packed,b.scheduled,b.restock,b.unassigned,b.shortfall],[400,150,0,250,0]);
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
}

// food inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  
  
  
  
  
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');
  const inv=load('lib/food-inventory.ts',{'./food-plan':model});
  const lib=load('lib/food-library.ts',{'./food-plan':model,'./food-inventory':inv});
  const basic={id:'bar',name:'  Energy bar  ',unitType:'bar',gramsPerUnit:53,startingUnits:6,countInPack:true,packageGrams:2,category:'snack',notes:'Keep dry',customFields:[{label:'Storage',value:'hip pocket'}]};
  const bulk={id:'rice',name:'Rice',unitType:'g',gramsPerUnit:1,startingUnits:500,countInPack:true,packageGrams:12};
  const meal=(id,foodId,units,dayId='d1')=>({id,foodId,units,dayId,slot:'lunch',eventId:'event-'+dayId});
  const events=['d1','d2'].map(dayId=>({id:'event-'+dayId,dayId,slot:'lunch',label:'Lunch',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'}));
  
  const stop={id:'rs',kind:'resupply',dayId:'d2'};
  const plan=()=>({...model.emptyFoodPlan(),foods:[{...basic,name:'Energy bar'},bulk],mealEvents:events,meals:[meal('m1','bar',2),meal('m2','rice',150)]});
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
   const p=plan();p.meals=[meal('m1','bar',2),meal('m2','rice',150)];
   const f=model.projectFoodPlan(p,['d1','d2'],[],1000,0);
   assert.equal(f.startingPackagingGrams,24); // 6 wrappers x2g + one bulk bag x12g
   assert.equal(f.startingFoodKnownGrams,842); // 318+500 content, 24 packaging
   assert.equal(f.days[0].foodConsumedGrams,256); // 2 bars=106, rice=150
   assert.equal(f.days[0].packEndKnownGrams,1586); // base 1000 + food(842-256)=586
   assert.equal(f.days[0].packagingEndGrams,24);
  });
  test('package disposal reduces mass at end of day and leaves food quantity untouched',()=>{
   const p=plan();p.packagingDisposals=[{id:'pd',dayId:'d1',foodId:'bar',grams:12}];
   const f=model.projectFoodPlan(p,['d1','d2'],[],0,0);
   assert.equal(f.days[0].packagingDisposedGrams,4);
   assert.equal(f.days[0].packagingEndGrams,20);
   assert.equal(f.days[0].foodEndGrams,842-256-4);
   assert.equal(f.days[1].packagingStartGrams,20);
   assert.deepEqual(model.readFoodPlan({phase7:p}),p);
   assert.deepEqual(model.validateFoodPlan(p,['d1','d2'],[]),p);
  });
  test('disposal cannot create negative packaging; shortfall is reported',()=>{
   const p=plan();p.packagingDisposals=[{id:'pd',dayId:'d1',foodId:'bar',grams:100}];
   const f=model.projectFoodPlan(p,['d1','d2'],[],0,0);
   assert.equal(f.days[0].packagingDisposalShortfallGrams,96);
   assert.equal(f.days[0].packagingEndGrams,20);
  });
  test('premature disposal is rejected by forecast until wrappers actually become waste',()=>{
   const p=plan();p.meals=[];
   p.packagingDisposals=[{id:'premature',dayId:'d1',foodId:'bar',grams:5}];
   const f=model.projectFoodPlan(p,['d1'],[],0,0);
   assert.equal(f.days[0].packagingDisposedGrams,0);
   assert.equal(f.days[0].packagingDisposalShortfallGrams,5);
   assert.equal(f.days[0].packagingEndGrams,24);
  });
  test('unknown weight remains unknown even with known packaging weight',()=>{
   const p=plan();p.foods[0].gramsPerUnit=null;
   const f=model.projectFoodPlan(p,['d1','d2'],[stop],0,0);
   assert.equal(f.missingFoodWeights,true);
   assert.equal(inv.foodInventoryBalances(p)[0].packagingWeightGrams,12);
   assert.equal(inv.foodInventoryBalances(p)[0].weightUnknown,true);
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
  test('batch operations reject NaN and out-of-range unit mass',()=>{
   const p=plan();
   assert.throws(()=>inv.applyFoodBatch(p.foods,new Set(['bar']),{quantityMode:'set',quantity:NaN}),/Invalid batch/);
   assert.throws(()=>inv.applyFoodBatch(p.foods,new Set(['bar']),{gramsPerUnit:-10}),/Invalid batch/);
  });

  test('bulk paste accepts simple lines and measured food; refuses malformed units',()=>{
   const result=lib.parseBulkFoodLines('Oatmeal\nBar | 6 | bar | 55\nTrail mix | 500 | g');
   assert.equal(result.length,3);
   assert.equal(result[1].startingUnits,6);assert.equal(result[1].gramsPerUnit,55);
   assert.equal(result[2].gramsPerUnit,1);
   assert.throws(()=>lib.parseBulkFoodLines('Rice | 400 | zzz'),/Invalid food/);
  });
  test('food library and bundles validate safely and preserve cross-trip reusable metadata',()=>{
   const p=plan();const snapshot=p.foods.map(({id,...food})=>{void id;return food;});
   const library={version:1,foods:snapshot,bundles:[{id:'b1',name:'Weekender kit',items:snapshot}]};
   assert.deepEqual(lib.readFoodLibraryJSON(JSON.stringify(library)),library);
   const fresh=lib.foodFromTemplate(snapshot[0],'newId');
   assert.equal(fresh.id,'newId');assert.equal(fresh.name,'Energy bar');
   assert.notEqual(fresh.customFields[0],snapshot[0].customFields[0]);
   assert.throws(()=>lib.readFoodLibraryJSON(JSON.stringify({...library,version:999})));
  });
}

// food inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  
  

  
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');
  const inv=load('lib/food-inventory.ts',{'./food-plan':model});
  const lib=load('lib/food-library.ts',{'./food-plan':model,'./food-inventory':inv});
  const foo=(id,name,qty,unit='bar',w=50,pkg=2)=>({id,name,startingUnits:qty,unitType:unit,gramsPerUnit:unit==='g'?1:w,packageGrams:pkg,countInPack:true});
  const meal=(id,foodId,units,dayId='d1')=>({id,foodId,units,dayId,slot:'lunch',eventId:'event-'+dayId});
  const events=['d1','d2'].map(dayId=>({id:'event-'+dayId,dayId,slot:'lunch',label:'Lunch',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'}));
  
  const route=[{id:'w2',dayId:'d2',kind:'resupply'}];
  const base=()=>({...model.emptyFoodPlan(),foods:[foo('rice','Rice',150,'g',1,10),foo('bar','Bar',1.5,'bar',50,3)],mealEvents:events,
    meals:[meal('m1','rice',150),meal('m2','bar',0.5)],
    });
  test('v111 malformed archive records are rejected server-side and ignored in tolerant reads',()=>{
   const plan=inv.archiveFoods(base(),new Set(['bar']),new Date().toISOString());
   for(const patch of [{id:'fake'},{deletedAt:'nope'},{food:{...plan.foodTrash[0].food,packageGrams:-5}}]){
    const bad={...plan,foodTrash:[{...plan.foodTrash[0],...patch}]};
    assert.throws(()=>model.validateFoodPlan(bad,['d1','d2'],route));
    assert.equal(model.readFoodPlan({phase7:bad}).foodTrash.length,0);
   }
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
}

// food inventory
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const ts = require('typescript');
  const root = path.resolve(testDirectory, '..');

  // Compile touched TSX with the same React JSX transform as the project.

  // Run genuine business-logic roundtrips with a scoped TS module loader, without
  // requiring Next.js or DB access. Loader caches modules before evaluating to
  // mirror CommonJS cyclic import behavior.
  const cache = new Map();
  function load(rel) {
    const full = path.resolve(root, rel);
    if (cache.has(full)) return cache.get(full).exports;
    const mod = { exports: {} };
    cache.set(full, mod);
    const source = fs.readFileSync(full, 'utf8');
    const compiled = ts.transpileModule(source, {
      fileName: full,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    new Function('require', 'module', 'exports', compiled)((id) => {
      if (!id.startsWith('.')) return require(id);
      const target = path.resolve(path.dirname(full), id);
      for (const suffix of ['.ts', '.tsx', '.js']) {
        if (fs.existsSync(target + suffix)) return load(path.relative(root, target + suffix));
      }
      throw Error(`Unresolved import from ${rel}: ${id}`);
    }, mod, mod.exports);
    return mod.exports;
  }

  test('v139 retains JSON/CSV inventory roundtrip and conflict semantics', () => {
    const library = load('lib/food-library.ts');
    const food = { id: 'existing-123', name: 'Trail mix', startingUnits: 2, unitType: 'packet',
      gramsPerUnit: 100, packageGrams: 5, category: 'snack', notes: 'Shared', countInPack: true };
    const json = library.exportFoodInventoryJSON([food]);
    const parsed = library.readFoodInventoryJSON(json);
    assert.equal(parsed[0].name, 'Trail mix');
    assert.equal(parsed[0].packageGrams, 5);
    const csv = library.exportFoodInventoryCSVSafe([food]);
    assert.equal(library.parseFoodInventoryCSV(csv)[0].gramsPerUnit, 100);
    const incoming = [{ ...parsed[0], startingUnits: 3 }];
    const preview = library.applyFoodImport([food], incoming, new Set([0]), 'add-quantity', () => 'new-123');
    assert.equal(preview.foods[0].id, 'existing-123');
    assert.equal(preview.foods[0].startingUnits, 5);
    assert.equal(food.startingUnits, 2);
  });
}

// my foods
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const inv=load('lib/food-inventory.ts');const lib=load('lib/food-library.ts');

  const template=(name,w=50,qty=4)=>({name,startingUnits:qty,gramsPerUnit:w,unitType:'packet',packageGrams:2,countInPack:true});
  const library=(foods=[],bundles=[])=>({version:1,foods,bundles});

  test('merge validates and fails atomically on capacity',()=>{
   const current=library(Array.from({length:150},(_,i)=>template(`Food ${i}`)));
   assert.throws(()=>lib.mergeReusableFoods(current,library([template('New')])),/full/);assert.equal(current.foods.length,150);
   assert.throws(()=>lib.mergeReusableFoods(library(),library([template('Invalid',-1)])));
  });
  test('packed food weight includes packaging',()=>{
   const food={id:'a',...template('Oats',50)};
   assert.equal(inv.foodPackedWeight(food),208);
  });
}


