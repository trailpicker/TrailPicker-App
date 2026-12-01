// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/food-plan.ts";
import * as dep4 from "../../lib/build-validation.ts";
import * as dep5 from "../../lib/trip-resources-export.ts";
import * as dep6 from "../../lib/trip-planner.ts";



// food plan integration
{
  const test = dep1.default;
  const assert = dep2.default;
  const { emptyFoodPlan } = dep3;
  const { parseLogistics } = dep4;
  const {exportPackCsv} = dep5;
  const { emptyLogistics } = dep6;

  const plan={...emptyFoodPlan(),foods:[{id:'f',name:'=Sensitive name',gramsPerUnit:180,startingUnits:2,countInPack:true}],
    meals:[{id:'ingredient',eventId:'m',dayId:'d',slot:'dinner',foodId:'f',units:1}],
    mealEvents:[{id:'m',dayId:'d',slot:'dinner',label:'Dinner',notes:'',audience:'group',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'}],
    resupplyPlan:{version:1,events:[{id:'r',dayId:'d',name:'Pickup',status:'planned',order:0,notes:'',waypointId:'rs',foodInventoryLinked:true,foodPosition:'before-breakfast',lines:[{id:'line1',category:'food',description:'Meal supply',foodId:'f',unit:'units',quantity:2}]}]}};

  test('current consumables plan survives logistics import validation with route/day references',()=>{
   const parsed=parseLogistics({...emptyLogistics,phase7:plan},['d'],[{id:'rs',kind:'resupply',dayId:'d'}],['rs']);
   assert.deepEqual(parsed?.phase7,plan);
   assert.equal(parsed?.phase6,undefined);
   assert.throws(()=>parseLogistics({...emptyLogistics,phase7:plan},['d'],[],[]),/Resupply|Invalid/);
  });

  test('private plans are optional to logistics exports',()=>{
   const csv=exportPackCsv({packLines:[]});
   assert.match(csv,/Item/);
  });
}

// food plan
{
  const test = dep1.default;
  const assert = dep2.default;
  const {readFoodPlan, validateFoodPlan, emptyFoodPlan} = dep3;

  const days=['d1','d2'];
  const route=[{id:'s1',kind:'resupply',dayId:'d2'}];

  test('empty current plan is valid and round-trips in private logistics',()=>{
    const plan=emptyFoodPlan();
    assert.deepEqual(validateFoodPlan(plan,days,route),plan);
    assert.deepEqual(readFoodPlan({phase7:plan}),plan);
    assert.deepEqual(readFoodPlan(null),plan);
  });
}

// legacy saved food preferences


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

  
  const plan=()=>({...model.emptyFoodPlan(),foods:[{...basic,name:'Energy bar'},bulk],mealEvents:events,meals:[meal('m1','bar',2),meal('m2','rice',150)]});

  test('food name duplicate recognition ignores casing, extra whitespace, unicode variants',()=>{
   assert.equal(inv.normalizeFoodName('  Oatmeal   BAR  '),'oatmeal bar');
   assert.equal(inv.normalizeFoodName('ＯＡＴ'), 'oat');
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

  test('CSV export escapes quotes and newlines instead of corrupting columns',()=>{
   const lines=lib.exportFoodInventoryCSV([{...basic,name:'Food "A", mixed\noats'}]);
   assert.match(lines,/"Food ""A"", mixed\noats"/);
   assert.match(lines,/"Packaging grams"/);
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
  

  

  

  test('v111 import conflict policy preserves food IDs and meal links, never overwrites silently',()=>{
   const existing=[foo('orig','Oatmeal',2,'packet',50,1)];
   const incoming=[{...existing[0],id:undefined,startingUnits:4,gramsPerUnit:60},foo('incoming','Trail mix',250,'g',1,10)].map(({id,...f})=>{void id;return f;});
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
}

// meal planning
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  
  

  
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');
  const inventory=load('lib/food-inventory.ts',{'./food-plan':model});
  const meals=load('lib/meal-planning.ts',{'./food-plan':model,'./food-inventory':inventory});
  let id=0;const uid=()=>`id${++id}`;
  const rice={id:'rice',name:'Rice',unitType:'g',gramsPerUnit:1,startingUnits:500,countInPack:true,packageGrams:10};
  const oatmeal={id:'oats',name:'Oatmeal',unitType:'packet',gramsPerUnit:75,startingUnits:4,countInPack:true};
  const coffee={id:'coffee',name:'Coffee',unitType:'packet',gramsPerUnit:10,startingUnits:4,countInPack:true};
  const base=()=>({...model.emptyFoodPlan(),foods:[{...rice},{...oatmeal},{...coffee}]});
  const days=['d1','d2','d3'];

  function withMeal(plan,dayId,slot,items){
   let p=meals.addMealEvent(plan,dayId,slot,uid);
   const event=p.mealEvents.at(-1);
   for(const [foodId,units] of items)p=meals.addMealIngredient(p,event.id,foodId,units,uid);
   return {plan:p,event};
  }

  test('repeat every day refreshes its copies without adding duplicate meals',()=>{
   const p=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
   const repeat=meals.repeatMealEveryDay(p,p.mealEvents[0].id,days,uid);
   assert.equal(repeat.mealEvents.length,3);assert.equal(repeat.meals.length,3);
   const rerun=meals.repeatMealEveryDay(repeat,p.mealEvents[0].id,days,uid);
   assert.equal(rerun.mealEvents.length,3);assert.equal(rerun.meals.length,3);
   const update={...rerun,meals:rerun.meals.map(m=>m.eventId===p.mealEvents[0].id?{...m,units:2}:m)};
   const ref=meals.repeatMealEveryDay(update,p.mealEvents[0].id,days,uid);
   assert.deepEqual(ref.meals.map(m=>m.units),[2,2,2]);
  });

  test('inventory safe-delete and restore retains grouped ingredient link',()=>{
   const p=withMeal(base(),'d1','dinner',[['oats',1],['rice',100]]).plan;
   const archive=inventory.archiveFoods(p,new Set(['rice']),'2026-11-18T12:00:00Z');
   assert.equal(archive.meals.length,1);
   const saved=model.validateFoodPlan(archive,days,[]);
   const loaded=model.readFoodPlan({phase7:JSON.parse(JSON.stringify(saved))});
   assert.equal(loaded.foodTrash[0].meals[0].eventId,p.mealEvents[0].id);
   const restore=inventory.restoreArchivedFood(loaded,'rice',new Set(days),new Set(),uid);
   assert.equal(restore.restoredMeals,1);
   assert.equal(restore.plan.meals.length,2);
   assert.equal(model.validateFoodPlan(restore.plan,days,[]).meals.length,2);
  });
  test('food trash restoration skips ingredients whose parent meal has moved',()=>{
   const p=withMeal(base(),'d1','dinner',[['oats',1],['rice',100]]).plan;
   const removed=inventory.archiveFoods(p,new Set(['rice']),'2026-11-18T12:00:00Z');
   const moved=meals.moveMealEvent(removed,p.mealEvents[0].id,'d2');
   const restored=inventory.restoreArchivedFood(moved,'rice',new Set(days),new Set(),uid);
   assert.equal(restored.restoredMeals,0);
   assert.equal(restored.skippedMeals,1);
   assert.equal(model.validateFoodPlan(restored.plan,days,[]).meals.length,1);
  });
  test('strict save rejects old ungrouped meals rather than converting them',()=>{
   const p=base();p.meals=[{id:'old',dayId:'d1',slot:'lunch',foodId:'rice',units:100}];
   assert.throws(()=>model.validateFoodPlan(p,days,[]),/Invalid meal/);
   const loaded=model.readFoodPlan({phase7:p});
   assert.equal(loaded.meals.length,0);
  });
  test('strict save rejects orphaned ingredient and mismatched day or slot',()=>{
   const p=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
   const invalid={...p,meals:p.meals.map(m=>({...m,eventId:'missing'}))};
   assert.throws(()=>model.validateFoodPlan(invalid,days,[]));
   assert.throws(()=>model.validateFoodPlan({...p,meals:p.meals.map(m=>({...m,dayId:'d2'}))},days,[]));
  });

  test('template validation rejects corrupt oversized quantities and duplicate IDs',()=>{
   const p=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
   const recipe=meals.recipeFromEvent(p,p.mealEvents[0].id,uid);
   assert.equal(meals.validateMealLibrary({version:1,recipes:[recipe]}).recipes.length,1);
   assert.throws(()=>meals.validateMealLibrary({version:1,recipes:[recipe,{...recipe}]}),/Duplicate/);
   assert.throws(()=>meals.validateMealLibrary({version:1,recipes:[{...recipe,ingredients:[{...recipe.ingredients[0],units:Infinity}]}]}));
  });
}

// meal planning
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');const inventory=load('lib/food-inventory.ts',{'./food-plan':model});const meals=load('lib/meal-planning.ts',{'./food-plan':model,'./food-inventory':inventory});
  let counter=0;const uid=()=>`v113-${++counter}`;
  const days=['a','b','c','d','e','f','g'].map((id,i)=>({id,date:new Date(Date.UTC(2026,10,15+i))}));const dayIds=days.map(d=>d.id);
  function base(){return {...model.emptyFoodPlan(),foods:[{id:'rice',name:'Rice',unitType:'g',startingUnits:500,gramsPerUnit:1,countInPack:true,packageGrams:5},{id:'oats',name:'Oats',unitType:'packet',startingUnits:30,gramsPerUnit:80,countInPack:true},{id:'mystery',name:'Mystery',unitType:'item',startingUnits:20,gramsPerUnit:null,countInPack:true}]};}
  function event(plan,food='rice',quantity=75){let p=meals.addMealEvent(plan,'a','dinner',uid,3);p=meals.addMealIngredient(p,p.mealEvents.at(-1).id,food,quantity,uid);return p;}

  test('participant duplicate names and dangling IDs rejected',()=>{let p=meals.addMealParticipant(base(),'Anna',uid);assert.throws(()=>meals.addMealParticipant(p,'anna',uid),/unique/);p=event(p);p=meals.updateMealEvent(p,p.mealEvents[0].id,{participantIds:['does-not-exist']});assert.throws(()=>model.validateFoodPlan(p,dayIds,[]),/meal event/);});
  test('strict save prevents group multiplied quantity overflow',()=>{const p=event(base(),'rice',9000);assert.throws(()=>model.validateFoodPlan(p,dayIds,[]),/Group ingredient quantity/);});

  test('repeat rule applies selected weekdays within range without duplicates',()=>{let p=event(base(),'oats',1);const opts={firstDayId:'a',lastDayId:'g',weekdays:[1,2,3,4,5],skipDayIds:[]};p=meals.configureMealRepeat(p,p.mealEvents[0].id,days,opts,uid);assert.equal(p.mealRepeats.length,1);assert.equal(p.mealEvents.length,6);const again=meals.syncMealRepeatRules(p,days,uid);assert.equal(again.mealEvents.length,6);assert.equal(again.meals.length,6);assert.equal(new Set(again.meals.map(m=>m.id)).size,6);});

  test('read/save round-trip preserves roster, per-person portions and repeat rules',()=>{let p=event(base());p=meals.addMealParticipant(p,'Anna',uid);p=meals.configureMealRepeat(p,p.mealEvents[0].id,days,{firstDayId:'a',lastDayId:'g',weekdays:[0,1,2,3,4,5,6],skipDayIds:['c'],followTripEnd:true},uid);const saved=model.validateFoodPlan(p,dayIds,[]);const restored=model.readFoodPlan({phase7:JSON.parse(JSON.stringify(saved))});assert.equal(restored.mealParticipants.length,1);assert.equal(restored.mealRepeats.length,1);assert.equal(restored.mealRepeats[0].followTripEnd,true);assert.equal(model.scheduledMeals(restored).length,6);});
}

// my foods
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const lib=load('lib/food-library.ts');

  const template=(name,w=50,qty=4)=>({name,startingUnits:qty,gramsPerUnit:w,unitType:'packet',packageGrams:2,countInPack:true});
  const library=(foods=[],bundles=[])=>({version:1,foods,bundles});
  test('saved food and kit snapshots merge without erasing other entries or mutating trips',()=>{
   const a=template('Oats'),b=template('Rice');const kit={id:'kit1',name:'Weekend',items:[a,b]};
   const current=library([a],[kit]);const next=lib.mergeReusableFoods(current,library([template('Oats',65),b]),true);
   assert.equal(next.foods[0].gramsPerUnit,65);assert.equal(next.foods.length,2);assert.deepEqual(next.bundles,current.bundles);assert.equal(current.foods[0].gramsPerUnit,50);
   const merged=lib.mergeReusableFoods(next,library([a],[]));assert.equal(merged.foods[0].gramsPerUnit,65);
   const trip=lib.mergeFoodTemplates([],next.foods,()=>crypto.randomUUID());assert.equal(trip.added,2);assert.equal(trip.foods[0].packageGrams,2);assert.ok(trip.foods.every(f=>f.id));
   assert.throws(()=>lib.mergeReusableFoods(next,library([], [{...kit,id:'kit2'}]),true),/already exists/);
  });
}

// my meals
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');
  const path=require('node:path');
  const ts=require('typescript');
  const root=path.resolve(testDirectory,'..');
  const source=rel=>fs.readFileSync(path.join(root,rel),'utf8');
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');
  const inventory=load('lib/food-inventory.ts',{'./food-plan':model});
  const meals=load('lib/meal-planning.ts',{'./food-plan':model,'./food-inventory':inventory});
  const recipe=(id,name)=>({id,name,slot:'lunch',label:name,notes:'',audience:'group',serves:1,portionMode:'total',heated:false,requirements:[],ingredients:[{foodName:'Rice',unitType:'g',units:75,gramsPerUnit:1}]});

  // Test account mutations without a live Postgres connection.
  function accountModule(){
   let row=null;
   const prisma={mealTemplateRecord:{
    findUnique:async()=>row?{data:row.data,revision:row.revision}:null,
    create:async({data})=>{if(row){const e=new Error('Unique');e.code='P2002';throw e;}row={data:data.data,revision:1};return {revision:1};},
    updateMany:async({where,data})=>{if(!row||row.revision!==where.revision)return {count:0};row={data:data.data,revision:row.revision+data.revision.increment};return {count:1};},
   }};
   const mod={exports:{}};
   const compiled=ts.transpileModule(source('lib/meal-template-actions.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
   new Function('require','exports','module',compiled)(name=>{
    if(name==='@/lib/build-access')return {currentBuildUserId:async()=> 'person1'};
    if(name==='@/lib/prisma')return {prisma};
    if(name==='next/cache')return {revalidatePath:()=>{}};
    if(name==='@/lib/meal-planning')return meals;
    throw Error(`Unexpected dependency ${name}`);
   },mod.exports,mod);
   return mod.exports;
  }

  test('My Meals saves, edits, merges imports, and deletes without dropping other meals',async()=>{
   const api=accountModule();
   let state=await api.saveMyMeal(recipe('a','Oats'));
   assert.deepEqual(state.library.recipes.map(r=>r.id),['a']);
   state=await api.saveMyMeal(recipe('b','Rice'));
   assert.deepEqual(state.library.recipes.map(r=>r.id),['a','b']);
   state=await api.saveMyMeal(recipe('a','Oats edited'));
   assert.deepEqual(state.library.recipes.map(r=>r.name),['Oats edited','Rice']);
   const added=await api.importMyMeals(JSON.stringify({version:1,recipes:[recipe('b','Old value'),recipe('c','Trail soup')]}));
   assert.equal(added.added,1);
   assert.deepEqual(added.remote.library.recipes.map(r=>r.name),['Oats edited','Rice','Trail soup']);
   state=await api.deleteMyMeal('a');
   assert.deepEqual(state.library.recipes.map(r=>r.id),['b','c']);
  });
}


