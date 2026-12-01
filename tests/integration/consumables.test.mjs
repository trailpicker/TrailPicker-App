// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/food-plan.ts";

import * as dep5 from "../../lib/unified-consumables.ts";

import * as dep7 from "../../lib/food-inventory.ts";



// consumables
{
  const test = dep1.default;
  const assert = dep2.default;
  const {emptyFoodPlan, validateFoodPlan, readFoodPlan} = dep3;

  

  const { archiveFoods, restoreArchivedFood } = dep7;

  const days=['d1','d2'];
  const stops=[{id:'town',kind:'resupply',dayId:'d2'}];
  const food={id:'oat',name:'Oatmeal',startingUnits:1,gramsPerUnit:100,countInPack:true,unitType:'pouch',packageGrams:10};
  const mealEvent={id:'breakfast',dayId:'d1',slot:'breakfast',label:'Breakfast',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'};
  const meal={id:'ingredient',eventId:'breakfast',dayId:'d1',slot:'breakfast',foodId:'oat',units:1};
  const currentWater=()=>({startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:2,startingLiters:1}],events:[{id:'drink',dayId:'d1',kind:'consume',position:10,liters:.5,containerId:'bottle'}]});
  const pickup={id:'p1',dayId:'d2',waypointId:'town',name:'Town pickup',status:'planned',order:1,notes:'',foodInventoryLinked:true,foodPosition:'before-breakfast',waterInventoryLinked:false,fuelInventoryLinked:false,lines:[{id:'l1',category:'food',description:'Oatmeal',unit:'units',foodId:'oat',quantity:2}]};
  const plan=()=>({...emptyFoodPlan(),foods:[{...food}],mealEvents:[{...mealEvent}],meals:[{...meal}],water:currentWater(),resupplyPlan:{version:1,events:[structuredClone(pickup)]}});

  test('v142 current plan round-trips through strict validation',()=>{
   const p=plan();
   const valid=validateFoodPlan(p,days,stops);
   assert.deepEqual(valid,p);
   assert.deepEqual(readFoodPlan({phase7:p}),p);
  });

  test('v142 archived food restores meal assignments without deleted pickup transfer logic',()=>{
   const p=plan();
   const archived=archiveFoods(p,new Set(['oat']),new Date('2026-11-20T00:00:00Z').toISOString());
   assert.equal(archived.foodTrash?.[0].meals.length,1);
   assert.equal(Object.hasOwn(archived.foodTrash[0],'resupplies'),false);
   const result=restoreArchivedFood(archived,'oat',new Set(days),()=> 'newid');
   assert.equal(result.restoredMeals,1);
   assert.equal(result.plan.foods.length,1);
   assert.equal(result.plan.meals.length,1);
   assert.deepEqual(result.plan.resupplyPlan,archived.resupplyPlan);
  });
}

// unified consumables
{
  const test = dep1.default;
  const assert = dep2.default;
  const { emptyFoodPlan } = dep3;
  const { normalizeConsumablesTimeline } = dep5;

  

  const days=['day1','day2','day3'];
  const basic=()=>emptyFoodPlan();

  

  

  
  const fuel=()=>({mode:'supplies',version:1,countContentsInPack:true,reserveGrams:0,
   supplies:[{id:'can',name:'Fuel canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],
   days:days.map(dayId=>({dayId,gramsUsed:0})),events:[]});

  const go=(p,points=[])=>normalizeConsumablesTimeline(p,days,points);
  const events=(result,category,kind)=>result.events.filter(x=>x.category===category &&(!kind||x.kind===kind));

  test('v134 fuel handoff is an ownership change, not duplicate fuel content',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.events=[{id:'handoff',dayId:'day1',order:1,kind:'handoff',supplyId:'can',participantId:'a'}];
   const r=go(p);assert.equal(events(r,'fuel').find(e=>e.sourceId==='handoff').delta,0);
  });
}

// consumables itinerary
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');const {loadSource:load}=require('./helpers/load-source.cjs');
  const {anchorRank,decodeAnchor,anchorValue,validAfterAnchor}=load('lib/itinerary-event-anchor.ts');

  const {validateWaterPlan,readWaterPlan,projectWaterPlan}=load('lib/water-system.ts');const {validateFuelPlan,readFuelPlan,projectFuelPlan}=load('lib/fuel-system.ts');
  const days=['d1','d2'],stop=(id,dayId='d1',kind='stop')=>({id,name:id,dayId,kind}),route=[stop('a'),stop('b','d1','water'),stop('c','d1','resupply'),stop('d','d2')];
  const w=(id,anchor={},position=10,dayId='d1')=>({id,dayId,position,kind:'consume',liters:.25,containerId:'bottle',...anchor});
  const wp=events=>({startingLiters:2,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:2,startingLiters:2}],events});
  const f=(id,anchor={},order=10,dayId='d1')=>({id,dayId,order,kind:'consume',supplyId:'s',grams:10,...anchor});
  const fp=events=>({version:1,mode:'supplies',supplies:[{id:'s',name:'Supply',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:100,countContainerInPack:false}],days:days.map(dayId=>({dayId,gramsUsed:null})),events,countContentsInPack:true,reserveGrams:0});

  test('at-stop and after-stop anchors are distinct, round trip and do not invent a geographic waypoint',()=>{for(const [anchor,rank] of [[{waypointId:'a'},0],[{afterWaypointId:'a'},1],[{waypointId:'b'},2],[{afterWaypointId:'b'},3]]){const e=w('e',anchor);assert.equal(anchorRank(e,route),rank);assert.deepEqual(decodeAnchor(anchorValue(e)),{waypointId:anchor.waypointId,afterWaypointId:anchor.afterWaypointId});}assert.equal(anchorRank(w('e'),route),undefined);assert.equal(validAfterAnchor(w('e',{afterWaypointId:'d'}),route),false);});
  test('water after-stop events persist and leave forecast quantities unchanged',()=>{const p=wp([w('u',{afterWaypointId:'a'})]);assert.deepEqual(readWaterPlan(JSON.parse(JSON.stringify(p))),p);assert.deepEqual(validateWaterPlan(p,days,route),p);assert.equal(projectWaterPlan(p,days,route).days[0].cleanEndLiters,1.75);for(const patch of [{waypointId:'a'},{afterWaypointId:'d'},{afterWaypointId:'missing'},{kind:'refill',sourceQuality:'unknown'}])assert.throws(()=>validateWaterPlan(wp([{...p.events[0],...patch}]),days,route));});
  test('fuel after-stop events persist and retain recorded quantities',()=>{const p=fp([f('f',{afterWaypointId:'a'})]);assert.deepEqual(readFuelPlan(JSON.parse(JSON.stringify(p))),p);assert.deepEqual(validateFuelPlan(p,days,route.map(x=>x.id)),p);assert.equal(projectFuelPlan(p,days).days[0].endGrams,90);assert.throws(()=>validateFuelPlan(fp([{...p.events[0],waypointId:'a'}]),days,route.map(x=>x.id)));});
}

// itinerary ledger
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  
  
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const {createConsumablesReport}=load('lib/consumables-report.ts');
  const {matchesLedgerRow, filteredLedgerTransactions}=load('lib/itinerary-ledger-view.ts');
  const days=['d1','d2'];
  const points=[{id:'a',dayId:'d1',kind:'stop',name:'Meal stop'},{id:'b',dayId:'d1',kind:'water',name:'Creek'},{id:'c',dayId:'d1',kind:'resupply',name:'Town'},{id:'d',dayId:'d2',kind:'stop',name:'Trail end'}].map((p,i)=>({...p,lat:49+i*.01,lng:-123,elevationM:null}));
  const pack={baseGrams:1000,consumableGrams:0,lines:[]};
  function fixture(){return {foods:[{id:'rice',name:'Rice pouch',unitType:'pouch',startingUnits:1,gramsPerUnit:100,countInPack:true},{id:'oats',name:'Oats',unitType:'g',startingUnits:100,gramsPerUnit:1,countInPack:true}],mealEvents:[{id:'meal',dayId:'d1',slot:'lunch',label:'Lunch',stopId:'a',notes:'',audience:'person',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'},{id:'empty-meal',dayId:'d2',slot:'lunch',label:'Unallocated meal',stopId:'d',notes:'',audience:'person',serves:1,heated:false,requirements:[],scenarioId:'default'}],meals:[{id:'ingredient',eventId:'meal',dayId:'d1',slot:'lunch',foodId:'rice',units:2},{id:'ingredient2',eventId:'meal',dayId:'d1',slot:'lunch',foodId:'oats',units:20}],water:{startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',startingLiters:1,capacityL:3,kind:'clean'}],events:[{id:'same',dayId:'d1',position:1,kind:'consume',containerId:'bottle',liters:2,afterWaypointId:'a'},{id:'refill',dayId:'d1',position:2,kind:'refill',containerId:'bottle',liters:0.5,waypointId:'b',sourceQuality:'verified-potable'}]},fuelPlan:{mode:'supplies',version:1,countContentsInPack:true,reserveGrams:0,supplies:[{id:'can',name:'Canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:null}],events:[{id:'same',dayId:'d1',order:1,kind:'consume',supplyId:'can',grams:10,waypointId:'a'}]},resupplyPlan:{version:1,events:[{id:'pickup',dayId:'d1',waypointId:'c',name:'Town pickup',status:'planned',order:10,notes:'',foodInventoryLinked:true,foodPosition:'after-lunch',waterInventoryLinked:true,fuelInventoryLinked:true,lines:[{id:'food-line',category:'food',description:'Rice',foodId:'rice',quantity:2,unit:'units'},{id:'water-line',category:'water',description:'Water',unit:'L',quantity:1,waterContainerId:'bottle',waterSourceQuality:'verified-potable',waterPosition:12},{id:'fuel-line',category:'fuel',description:'Canister',quantity:120,unit:'g',fuelOrder:11,fuelType:'isobutane-mix',fuelContainerType:'canister',fuelCapacityGrams:230,fuelTareGrams:90,fuelCountContainerInPack:true}]}]},otherConsumables:{version:1,supplies:[{id:'sunscreen',name:'Sunscreen',category:'Sun protection',unit:'mL',gramsPerUnit:1.2,startingQuantity:70,capacity:100,tareGrams:25,countContentsInPack:true,countTareInPack:true}],events:[{id:'legacy-use',supplyId:'sunscreen',dayId:'d1',order:0,kind:'use',quantity:10,waypointId:'a'}]}};}
  function project(plan=fixture(),route=points,inherited=new Map()){const report=createConsumablesReport(plan,days,points,pack);return {report,rows:report.itineraryEvents(route,inherited)};}
  function assertCoverage(report,rows){const joined=rows.flatMap(r=>r.transactions);assert.equal(joined.length,report.timeline.eventCount);assert.equal(new Set(joined.map(t=>t.id)).size,joined.length);assert.deepEqual(joined.map(t=>t.id).sort(),report.timeline.events.map(t=>t.id).sort());for(const tx of joined)assert.strictEqual(tx,report.timeline.events.find(t=>t.id===tx.id));}
  test('every normalized transaction appears exactly once; raw plan remains immutable',()=>{const p=fixture(),before=structuredClone(p);const {report,rows}=project(p);assertCoverage(report,rows);assert.deepEqual(p,before);assert.strictEqual(report.timeline,report.timeline);assert.equal(rows.filter(r=>!r.derived).length,6);});

  test('resource and search filters discover nested ingredient and pickup transactions',()=>{const {rows}=project();const meal=rows.find(r=>r.id==='meal'),pickup=rows.find(r=>r.id==='pickup');assert.ok(matchesLedgerRow(meal,'food','rice insufficient'));assert.ok(!matchesLedgerRow(meal,'water','rice'));assert.ok(matchesLedgerRow(pickup,'water','bottle'));assert.deepEqual(filteredLedgerTransactions(pickup,'water').map(t=>t.category),['water']);assert.ok(matchesLedgerRow(pickup,'resupply','canister'));assert.equal(filteredLedgerTransactions(pickup,'resupply').length,4);assert.ok(rows.every(r=>r.category!=='other'));assert.ok(!matchesLedgerRow(pickup,'food','sunscreen'));});

  

  

}

// shared consumables report
{
  const require = suiteRequire;
  const test=require('node:test');
  const assert=require('node:assert/strict');
  const {loadSource}=require('./helpers/load-source.cjs');
  const days=['day1','day2'];
  const points=[{id:'creek',name:'Creek',kind:'water',dayId:'day1'},{id:'town',name:'Town',kind:'resupply',dayId:'day1'}];
  const pack={baseGrams:3000,consumableGrams:100,lines:[]};
  const observed={
   'lib/consumables-report.ts':['createConsumablesReport'],
   'lib/consumables-sources.ts':['createConsumablesSources'],
   'lib/resupply-ledger.ts':['materializeResupplyLedgers'],
   'lib/water-system.ts':['projectWaterPlan'],
   'lib/fuel-system.ts':['projectFuelPlan'],
   'lib/food-plan.ts':['projectFoodPlan'],
   'lib/unified-consumables.ts':['normalizeConsumablesTimeline'],
   'lib/unified-consumables-mass.ts':['projectUnifiedCarriedMass'],
   'lib/unified-forecast-explain.ts':['explainUnifiedForecast'],
   'lib/unified-visual-analysis.ts':['createUnifiedVisualAnalysis'],
  };
  function engine(){
   const counts={},modules={};
   const api=loadSource('lib/consumables-report.ts',{},(path,exports)=>{
    const key=path.replaceAll('\\','/');modules[key]=exports;
    for(const name of observed[key]??[]){const fn=exports[name];assert.equal(typeof fn,'function');exports[name]=(...args)=>{counts[name]=(counts[name]??0)+1;return fn(...args);};}
   });
   return {...api,...modules['lib/consumables-report.ts'],empty:modules['lib/food-plan.ts'].emptyFoodPlan,counts};
  }
  function fixture(e){
   const p=e.empty();
   p.foods=[{id:'rice',name:'Rice',unitType:'pouch',gramsPerUnit:100,startingUnits:1,countInPack:true}];
   p.mealEvents=['z','a'].map(id=>({id,dayId:'day1',slot:'lunch',label:id,notes:'',audience:'person',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default',stopId:'creek'}));
   p.meals=['z','a'].map(id=>({id:`ingredient-${id}`,eventId:id,dayId:'day1',slot:'lunch',foodId:'rice',units:1}));
   p.water={startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',capacityL:3,startingLiters:1,kind:'clean'}],events:[{id:'drink',dayId:'day1',position:2,kind:'consume',liters:0.25,containerId:'bottle',afterWaypointId:'creek'}]};
   p.fuelPlan={mode:'supplies',version:1,countContentsInPack:true,reserveGrams:0,supplies:[{id:'can',name:'Canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],days:days.map(dayId=>({dayId,gramsUsed:0})),events:[{id:'burn',dayId:'day1',order:2,kind:'consume',supplyId:'can',grams:10,afterWaypointId:'creek'}]};
   p.resupplyPlan={version:1,events:[{id:'pickup',dayId:'day1',waypointId:'town',name:'Town delivery',status:'planned',order:10,notes:'',foodInventoryLinked:true,foodPosition:'after-lunch',waterInventoryLinked:true,fuelInventoryLinked:true,lines:[{id:'food-line',category:'food',description:'Rice',foodId:'rice',quantity:2,unit:'units'},{id:'water-line',category:'water',description:'Water',unit:'L',quantity:1,waterContainerId:'bottle',waterSourceQuality:'verified-potable',waterPosition:12},{id:'fuel-line',category:'fuel',description:'Canister',quantity:120,unit:'g',fuelOrder:11,fuelType:'isobutane-mix',fuelContainerType:'canister',fuelCapacityGrams:230,fuelTareGrams:90,fuelCountContainerInPack:true}]}]};
   return p;
  }
  function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const v of Object.values(value))freeze(v);Object.freeze(value);}return value;}
  const project=(e,p)=>e.createConsumablesReport(p,days,points,pack);

  test('one baseline materialization and one projection per source across all views, including linked pickups',()=>{
   const e=engine(),p=freeze(fixture(e)),r=project(e,p);
   assert.equal(e.counts.projectFoodPlan,undefined);
   const {food,timeline,mass,explained,visual,sources}=r;
   assert.strictEqual(r.food,food);assert.strictEqual(r.timeline,timeline);assert.strictEqual(r.mass,mass);assert.strictEqual(r.explained,explained);assert.strictEqual(r.visual,visual);assert.strictEqual(r.sources,sources);
   r.itineraryEvents(points,new Map());r.dayBalances('day1');r.previewBuilderMass(2,20,null,0);
   for(const names of Object.values(observed))for(const name of names)assert.equal(e.counts[name],1,name);
   assert.equal(sources.water.days[0].endLiters,1.75);
   assert.equal(sources.fuel.days[0].endGrams,210);
   assert.equal(timeline.events.find(x=>x.category==='resupply').delta,0);
   assert.equal(timeline.events.filter(x=>x.category==='water'&&x.kind==='add').length,1);
   assert.equal(timeline.events.filter(x=>x.category==='fuel'&&x.kind==='add').length,1);
   assert.equal(visual.days[0].knownEndGrams,mass.days[0].end.knownGrams);
   assert.equal(r.dayBalances('day1').end.water.recorded,1.75);
   assert.equal(r.dayBalances('day1').end.fuel.recorded,210);
   assert.equal(p.water.events.length,1);assert.equal(p.fuelPlan.events.length,1);
  });
  test('ingredient outcomes and daily forecast share actual meal order and deduplicate source IDs',()=>{
   const e=engine(),p=fixture(e);p.meals.push({...p.meals[0]});const r=project(e,p);
   const meals=r.timeline.events.filter(x=>x.origin==='meal-ingredient');
   assert.equal(meals.length,2);
   assert.equal(meals.find(x=>x.sourceId==='ingredient-z').fulfilled,1);
   assert.equal(meals.find(x=>x.sourceId==='ingredient-a').fulfilled,0);
   assert.equal(r.food.days[0].foodConsumedGrams,100);
   assert.equal(r.food.days[0].foodEndGrams,200);
   assert.equal(r.food.days[0].shortfalls.reduce((n,x)=>n+x.missingUnits,0),1);
   assert.ok(r.timeline.issues.some(x=>x.code==='duplicate-source'));
  });
  test('unknown pickup receipts propagate uncertainty to later daily balances and never credit inventory',()=>{
   const e=engine(),p=fixture(e);p.resupplyPlan.events[0].status='collected';p.fuelPlan.events=[];p.fuelPlan.days[0].gramsUsed=null;
   const r=project(e,p);const a=r.dayBalances('day1'),b=r.dayBalances('day2');
   assert.equal(a.start.water.complete,true);assert.equal(a.end.water.complete,false);assert.equal(b.start.water.complete,false);assert.equal(a.end.water.recorded,0.75);
   assert.equal(a.end.food.complete,false);assert.equal(b.start.food.complete,false);assert.equal(a.end.fuel.complete,false);
   assert.ok(r.timeline.events.some(x=>x.category==='water'&&x.kind==='unknown'&&x.delta===null));
   assert.equal(r.mass.days[1].end.completeGrams,null);
  });
  test('after-stop anchors and actual outcomes are retained through all report adapters',()=>{
   const e=engine(),p=fixture(e);p.water.events[0].liters=2;const r=project(e,p);
   const t=r.timeline.events.find(x=>x.sourceId==='drink'),v=r.visual.events.find(x=>x.sourceId==='drink'),x=r.explained.days[0].contributions.find(x=>x.sourceId==='drink'),i=r.itineraryEvents(points,new Map()).find(x=>x.id==='drink');
   assert.equal(t.afterWaypointId,'creek');assert.equal(v.afterWaypointId,'creek');assert.equal(x.afterWaypointId,'creek');assert.equal(i.after,true);assert.equal(i.stopId,'creek');assert.strictEqual(i.outcome,t);assert.equal(t.requested,2);assert.equal(t.fulfilled,1);assert.equal(v.fulfilled,1);
   assert.equal(r.timeline.days[0].crossSystemOrderKnown,false);
  });
  
  test('new snapshots cannot inherit stale results from another plan, pack or day order',()=>{
   const e=engine(),p=fixture(e),a=project(e,p),b=project(e,{...p,water:{...p.water,events:[]}}),c=e.createConsumablesReport(p,days,points,{...pack,baseGrams:6000});
   assert.equal(a.sources.water.days[0].endLiters,1.75);assert.equal(b.sources.water.days[0].endLiters,2);assert.equal(c.mass.initial.knownGrams-a.mass.initial.knownGrams,3000);
   assert.notStrictEqual(a.sources,b.sources);assert.notStrictEqual(a.sources,c.sources);
   const reverse=e.createConsumablesReport(p,[...days].reverse(),points,pack);assert.equal(reverse.food.days[0].dayId,'day2');
  });
  test('mass-only public preview is lazy and does not touch private source calculations',()=>{
   const e=engine(),r=project(e,e.empty());const a=r.previewBuilderMass(2,20,null,0);assert.ok(a);assert.equal(e.counts.materializeResupplyLedgers,undefined);assert.equal(e.counts.projectFoodPlan,undefined);assert.equal(e.counts.normalizeConsumablesTimeline,undefined);
  });
  test('missing carried tare is not an exact pack weight; covered tare remains counted only in Builder',()=>{
   const e=engine(),p=fixture(e);p.fuelPlan.supplies[0].tareGrams=null;const r=project(e,p);
   assert.equal(r.mass.initial.completeGrams,null);assert.match(r.mass.initial.missingReasons.join(' '),/tare/);assert.equal(r.mass.days[0].end.completeGrams,null);
   p.fuelPlan.supplies[0].linkedGearItemId='gear-can';const covered=e.createConsumablesReport(p,days,points,{...pack,lines:[{id:'gear-can',name:'Canister',category:'Cooking',quantity:1,weightClass:'base',grams:90,gramsEach:90,priceEachCad:null,priceCad:null}]});
   assert.ok(!covered.mass.initial.missingReasons.some(x=>/tare/.test(x)));
  });
}


