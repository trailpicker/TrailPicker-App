// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:assert/strict";
import * as dep2 from "node:test";
import * as dep3 from "../../lib/consumables-model.ts";
import * as dep4 from "../../lib/food-plan.ts";
import * as dep5 from "../../lib/water-system.ts";
import * as dep6 from "../../lib/unified-consumables.ts";
import * as dep7 from "../../lib/unified-consumables-mass.ts";

import * as dep9 from "../../lib/resupply-ledger.ts";
import * as dep10 from "../../lib/fuel-system.ts";


// consumables model
{
  const assert = dep1.default;
  const { test } = dep2;
  const { projectConsumableLoad } = dep3;

  test('daily use reduces mass and does not invent negative loads',()=>{
    const days=projectConsumableLoad(600,4,250);
    assert.deepEqual(days.map(d=>d.remainingGrams),[350,100,0,0]);
    assert.deepEqual(days.map(d=>d.unmetGrams),[0,0,150,250]);
  });
  test('resupply is added at start of selected day',()=>{
    const days=projectConsumableLoad(600,3,250,3,500);
    assert.equal(days[2].startingGrams,100);
    assert.equal(days[2].addedGrams,500);
    assert.equal(days[2].remainingGrams,350);
  });
  test('invalid range and resupply dates are rejected',()=>{
    assert.throws(()=>projectConsumableLoad(100,0,50));
    assert.throws(()=>projectConsumableLoad(-100,2,50));
    assert.throws(()=>projectConsumableLoad(100,2,-1));
    assert.throws(()=>projectConsumableLoad(100,2,50,1,100));
  });
}

// consumables
{
  const test = dep2.default;
  const assert = dep1.default;
  const { emptyFoodPlan, validateFoodPlan, readFoodPlan, projectFoodPlan } = dep4;
  const { validateWaterPlan, readWaterPlan, projectWaterPlan } = dep5;
  const { normalizeConsumablesTimeline } = dep6;
  const { projectUnifiedCarriedMass } = dep7;

  const { materializeResupplyLedgers } = dep9;

  const days=['d1','d2'];
  const stops=[{id:'town',kind:'resupply',dayId:'d2'}];
  const food={id:'oat',name:'Oatmeal',startingUnits:1,gramsPerUnit:100,countInPack:true,unitType:'pouch',packageGrams:10};
  const mealEvent={id:'breakfast',dayId:'d1',slot:'breakfast',label:'Breakfast',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'};
  const meal={id:'ingredient',eventId:'breakfast',dayId:'d1',slot:'breakfast',foodId:'oat',units:1};
  const currentWater=()=>({startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:2,startingLiters:1}],events:[{id:'drink',dayId:'d1',kind:'consume',position:10,liters:.5,containerId:'bottle'}]});
  const pickup={id:'p1',dayId:'d2',waypointId:'town',name:'Town pickup',status:'planned',order:1,notes:'',foodInventoryLinked:true,foodPosition:'before-breakfast',waterInventoryLinked:false,fuelInventoryLinked:false,lines:[{id:'l1',category:'food',description:'Oatmeal',unit:'units',foodId:'oat',quantity:2}]};
  const plan=()=>({...emptyFoodPlan(),foods:[{...food}],mealEvents:[{...mealEvent}],meals:[{...meal}],water:currentWater(),resupplyPlan:{version:1,events:[structuredClone(pickup)]}});

  test('v142 retired root fields are rejected rather than migrated',()=>{
   for(const field of ['resupplies','settings','fuelDays']){
    const p={...plan(),[field]:field==='settings'?{}:[]};
    assert.throws(()=>validateFoodPlan(p,days,stops),/Invalid|field|plan/i,field);
    assert.equal(Object.hasOwn(readFoodPlan({phase7:p}),field),false);
   }
  });

  test('v142 water accepts one event-based model and rejects alternate ledgers',()=>{
   const valid=validateWaterPlan(currentWater(),days,stops);
   assert.deepEqual(readWaterPlan(valid),valid);
   const projected=projectWaterPlan(valid,days,stops);
   assert.equal(projected.days[0].endLiters,.5);
   for(const extra of [{days:[]},{mode:'events'}]){
    const invalid={...valid,...extra};
    assert.throws(()=>validateWaterPlan(invalid,days,stops),/Invalid water plan/);
    assert.equal(readWaterPlan(invalid),undefined);
   }
  });

  test('v142 current resupply adds food exactly once on its assigned day',()=>{
   const p=plan();
   const forecast=projectFoodPlan(p,days,stops,500,25);
   assert.equal(forecast.days[0].foodConsumedGrams,100);
   assert.equal(forecast.days[0].foodAddedGrams,0);
   assert.equal(forecast.days[1].foodAddedGrams,220);
   const timeline=normalizeConsumablesTimeline(p,days,stops);
   const arrivals=timeline.events.filter(e=>e.category==='food'&&e.kind==='add');
   assert.equal(arrivals.length,1);
   assert.equal(arrivals[0].origin,'unified-line');
   const links=materializeResupplyLedgers(p.resupplyPlan,p.water,p.fuelPlan,days,stops);
   assert.equal(links.issues.length,0);
  });

  test('v142 Builder consumable gear remains a fixed included quantity; usage is tracked in dedicated ledgers',()=>{
   const p=plan();
   const pack={baseGrams:100,consumableGrams:40,lines:[]};
   const report=projectUnifiedCarriedMass(p,days,stops,pack);
   assert.equal(report.initial.components['builder-consumables'],40);
   assert.equal(report.days[0].end.components['builder-consumables'],40);
   assert.equal(report.days[1].end.components['builder-consumables'],40);
   assert.equal(report.days.flatMap(d=>d.changes).some(c=>c.source.includes('legacy')),false);
  });
}

// unified consumables
{
  const test = dep2.default;
  const assert = dep1.default;
  const { emptyFoodPlan } = dep4;
  const { normalizeConsumablesTimeline } = dep6;
  const { projectWaterPlan } = dep5;
  const { projectFuelPlan } = dep10;
  const { unifiedFuelIds, unifiedWaterId } = dep9;

  const days=['day1','day2','day3'];
  const basic=()=>emptyFoodPlan();
  const food=(patch={})=>({id:'rice',name:'Rice pouch',unitType:'pouch',gramsPerUnit:100,startingUnits:1,countInPack:true,...patch});
  const mealEvent=(id,slot)=>({id,dayId:'day1',slot,label:'Test meal',notes:'',audience:'person',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'});
  const foodMeal=(id,slot,units)=>({id:`ingredient-${id}`,eventId:id,dayId:'day1',slot,foodId:'rice',units});
  const pickup=(patch={})=>({id:'pickup1',dayId:'day1',name:'Town delivery',status:'planned',order:10,notes:'',foodInventoryLinked:true,foodPosition:'after-lunch',lines:[{id:'food-line',category:'food',description:'Rice pouch',foodId:'rice',quantity:4,unit:'units'}],...patch});
  const foodPlan=()=>{const p=basic();p.foods=[food()];p.mealEvents=[mealEvent('lunch','lunch'),mealEvent('dinner','dinner')];p.meals=[foodMeal('lunch','lunch',1),foodMeal('dinner','dinner',1)];p.resupplyPlan={version:1,events:[pickup()]};return p;};
  const water=()=>({startingLiters:1,countInPack:true,reserveLiters:0,
   containers:[{id:'bottle',name:'Water bottle',capacityL:3,startingLiters:1,kind:'clean'}],events:[]});
  const fuel=()=>({mode:'supplies',version:1,countContentsInPack:true,reserveGrams:0,
   supplies:[{id:'can',name:'Fuel canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],
   days:days.map(dayId=>({dayId,gramsUsed:0})),events:[]});
  const other=()=>({version:1,supplies:[{id:'sunscreen',name:'Sunscreen',category:'Sun protection',unit:'mL',startingQuantity:70,capacity:100,gramsPerUnit:1.2,tareGrams:25,countContentsInPack:true,countTareInPack:true}],events:[]});
  const go=(p,points=[])=>normalizeConsumablesTimeline(p,days,points);
  const events=(result,category,kind)=>result.events.filter(x=>x.category===category &&(!kind||x.kind===kind));

  test('v134 empty trip produces three quiet days without phantom inventory',()=>{
   const r=go(basic());assert.equal(r.version,1);assert.equal(r.days.length,3);assert.equal(r.eventCount,0);assert.equal(r.unknownCount,0);assert.equal(r.days[0].crossSystemOrderKnown,true);
  });
  test('v134 lunch consumes starting stock before the afternoon pickup; dinner follows it',()=>{
   const r=go(foodPlan());const foodEvents=events(r,'food');
   assert.deepEqual(foodEvents.map(e=>[e.origin,e.fulfilled,e.balanceAfter]),[
    ['meal-ingredient',1,0],['unified-line',4,4],['meal-ingredient',1,3]]);
   assert.equal(foodEvents[2].balanceAfter,3);assert.equal(r.sourceCounts.food,3);
  });
  test('v134 stock arriving after lunch cannot cover lunch shortages',()=>{
   const p=foodPlan();p.foods[0].startingUnits=0;
   const r=go(p);const lunch=events(r,'food','consume')[0];
   assert.equal(lunch.requested,1);assert.equal(lunch.fulfilled,0);assert.equal(lunch.balanceAfter,0);
   assert.match(lunch.warnings.join(','),/Insufficient stock/);
   assert.equal(events(r,'food','consume')[1].balanceAfter,3);
  });
  test('v134 collected pickup without an explicit receipt is unknown, not credited',()=>{
   const p=foodPlan();p.resupplyPlan.events[0].status='collected';
   const r=go(p);const arrival=events(r,'food').find(e=>e.origin==='unified-line');
   assert.equal(arrival.fulfilled,null);assert.equal(arrival.delta,null);assert.equal(arrival.balanceAfter,null);
   assert.equal(r.days[0].missingData,true);assert.equal(events(r,'food','consume')[1].fulfilled,null);
  });
  test('v134 partial pickup uses actual receipt, not planned quantity',()=>{
   const p=foodPlan();p.resupplyPlan.events[0].status='partially-collected';p.resupplyPlan.events[0].lines[0].receivedQuantity=2;
   const r=go(p);assert.equal(events(r,'food').find(e=>e.origin==='unified-line').fulfilled,2);
   assert.equal(events(r,'food','consume')[1].balanceAfter,1);
  });
  test('v134 missed pickup never adds inventory',()=>{
   const p=foodPlan();p.resupplyPlan.events[0].status='missed';
   const r=go(p);assert.equal(events(r,'food').find(e=>e.origin==='unified-line').delta,0);
   assert.equal(events(r,'food','consume')[1].fulfilled,0);
  });
  test('v134 untouched scheduling-only pickups do not credit food inventory',()=>{
   const p=foodPlan();p.resupplyPlan.events[0].foodInventoryLinked=false;
   const r=go(p);assert.equal(events(r,'food').find(e=>e.origin==='unified-line').fulfilled,0);
  });
  test('v134 normalizer preserves source IDs through day changes',()=>{
   const p=foodPlan();const original=go(p).events.find(x=>x.origin==='unified-line');
   p.resupplyPlan.events[0].dayId='day2';
   const moved=go(p).events.find(x=>x.origin==='unified-line');
   assert.equal(original.id,moved.id);assert.equal(moved.dayId,'day2');
  });
  test('v134 repeated source event ID is ignored without double debit',()=>{
   const p=foodPlan();p.meals.push({...p.meals[0]});
   const r=go(p);assert.equal(events(r,'food','consume').length,2);
   assert.ok(r.issues.some(x=>x.code==='duplicate-source'));
   assert.equal(events(r,'food','consume')[1].balanceAfter,3);
  });
  test('v134 event-mode water uses fulfilled amounts and source balances',()=>{
   const p=basic();p.water=water();p.water.events=[
   {id:'drink',dayId:'day1',position:10,kind:'consume',liters:2,containerId:'bottle'},
   {id:'refill',dayId:'day1',position:20,kind:'refill',liters:2,containerId:'bottle',sourceQuality:'verified-potable'}];
   const r=go(p);const w=events(r,'water');
   assert.equal(w.length,2);assert.equal(w[0].fulfilled,1);assert.equal(w[0].delta,-1);
   assert.equal(w[0].balanceAfter,0);assert.equal(w[1].delta,2);
   assert.equal(w[1].balanceAfter,2);assert.equal(w[1].sourceId,'refill');
  });
  test('v134 water treatment is not a second water addition',()=>{
   const p=basic();p.water={...water(),containers:[{id:'dirty',name:'Raw bottle',kind:'untreated',startingLiters:1,capacityL:2},{id:'clean',name:'Clean bottle',kind:'clean',startingLiters:0,capacityL:2}],events:[
   {id:'filter',dayId:'day1',position:1,kind:'treat',liters:1,containerId:'dirty',targetContainerId:'clean',treatmentMethod:'filter'}]};
   const r=go(p);assert.equal(events(r,'water')[0].delta,0);assert.equal(events(r,'water')[0].balanceAfter,1);
  });
  test('v134 one unified water pickup is a single credited event with provenance',()=>{
   const p=foodPlan();p.water=water();p.resupplyPlan.events[0].foodInventoryLinked=false;p.resupplyPlan.events[0].waterInventoryLinked=true;
   p.resupplyPlan.events[0].lines=[{id:'water-line',category:'water',description:'Bottled water',unit:'L',quantity:1,
    waterContainerId:'bottle',waterSourceQuality:'verified-potable',waterPosition:12}];
   const r=go(p);const w=events(r,'water','add');
   assert.equal(w.length,1);assert.equal(w[0].id,'water:unified-line:water-line');
   assert.equal(w[0].sourceId,unifiedWaterId('water-line'));assert.equal(w[0].pickupId,'pickup1');
   assert.equal(w[0].delta,1);assert.equal(w[0].balanceAfter,2);
   assert.equal(events(r,'resupply','pickup').length,1);assert.equal(events(r,'resupply')[0].delta,0);
  });
  test('v134 missing water receipt remains unknown instead of adding a fabricated refill',()=>{
   const p=foodPlan();p.water=water();p.resupplyPlan.events[0].status='collected';p.resupplyPlan.events[0].waterInventoryLinked=true;
   p.resupplyPlan.events[0].lines=[{id:'water-line',category:'water',description:'Water',unit:'L',quantity:2,waterContainerId:'bottle',waterSourceQuality:'verified-potable',waterPosition:12}];
   const r=go(p);assert.equal(events(r,'water','add').length,0);assert.equal(events(r,'water','unknown').length,1);
   assert.equal(r.unknownCount>0,true);
  });
  test('v134 fuel consumption uses specialized fulfilled shortfall rather than raw request',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.events=[{id:'burn',dayId:'day1',order:2,kind:'consume',supplyId:'can',grams:140}];
   const r=go(p);const e=events(r,'fuel').find(e=>e.sourceId==='burn');
   assert.equal(e.requested,140);assert.equal(e.fulfilled,100);assert.equal(e.delta,-100);assert.equal(e.balanceAfter,0);
   assert.match(e.warnings.join(' '),/cannot fulfill/);
  });

  test('v134 one unified fuel pickup produces one fuel addition, no extra marker credit',()=>{
   const p=basic();p.fuelPlan=fuel();p.resupplyPlan={version:1,events:[pickup({foodInventoryLinked:false,fuelInventoryLinked:true,lines:[{id:'fuel-line',category:'fuel',description:'Canister',quantity:120,unit:'g',fuelOrder:11,fuelType:'isobutane-mix',fuelContainerType:'canister',fuelCapacityGrams:230,fuelTareGrams:90,fuelCountContainerInPack:true}]})]};
   const r=go(p);const credit=events(r,'fuel','add');
   assert.equal(credit.length,1);assert.equal(credit[0].id,'fuel:unified-line:fuel-line');
   assert.equal(credit[0].sourceId,unifiedFuelIds('fuel-line').eventId);
   assert.equal(credit[0].fulfilled,120);assert.equal(credit[0].delta,120);
   assert.equal(events(r,'resupply')[0].delta,0);
  });
  test('v134 unknown fuel daily usage is emitted as unknown, not zero',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.days[0].gramsUsed=null;
   const r=go(p);const e=events(r,'fuel').find(e=>e.dayId==='day1');
   assert.equal(e.requested,null);assert.equal(e.delta,null);assert.equal(r.days[0].missingData,true);
  });
  test('v134 fuel supply arrival at beginning of later day is not counted on Day 1',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.supplies[0].availableDayId='day3';
   const r=go(p);const arrival=events(r,'fuel','add')[0];assert.equal(arrival.dayId,'day3');assert.equal(arrival.delta,100);
  });
  
  
  
  test('v134 mixed category day reports uncertain cross-system ordering, not an invented clock',()=>{
   const p=foodPlan();p.water=water();p.water.events=[{id:'drink',dayId:'day1',position:2,kind:'consume',liters:0.5,containerId:'bottle'}];
   const r=go(p);assert.equal(r.days[0].crossSystemOrderKnown,false);
   assert.ok(r.days[0].warnings.some(w=>w.includes('Cross-system order')));
  });
  test('v134 one-category ledger preserves its internal order and is not flagged cross-system',()=>{
   const p=basic();p.water=water();p.water.events=[{id:'a',dayId:'day1',position:20,kind:'refill',liters:1,containerId:'bottle'},{id:'b',dayId:'day1',position:5,kind:'consume',liters:0.5,containerId:'bottle'}];
   const r=go(p);assert.deepEqual(events(r,'water').map(e=>e.sourceId),['b','a']);
   assert.equal(r.days[0].crossSystemOrderKnown,true);
  });
  test('v134 does not mutate any source ledger when re-running or changing views',()=>{
   const p=foodPlan();p.water=water();p.fuelPlan=fuel();p.otherConsumables=other();
   const before=structuredClone(p);const a=go(p);const b=go(p);
   assert.deepEqual(p,before);assert.deepEqual(a,b);assert.equal(a.eventCount,b.eventCount);
  });
  test('v134 different inventory units never get combined into one pretend quantity',()=>{
   const p=foodPlan();p.water=water();p.fuelPlan=fuel();p.otherConsumables=other();
   const r=go(p);assert.ok(!('totalQuantity' in r));assert.ok(r.sourceCounts.food>0);
   assert.ok(r.sourceCounts.fuel>0);assert.equal(events(r,'food')[0].unit,'units');
  });
  test('v134 source-linked identifiers stay stable when physical receipt quantities change',()=>{
   const p=foodPlan();const first=go(p).events.find(e=>e.origin==='unified-line');
   p.resupplyPlan.events[0].lines[0].quantity=8;
   const changed=go(p).events.find(e=>e.origin==='unified-line');assert.equal(first.id,changed.id);assert.equal(changed.delta,8);
  });

  test('v134 food normalized balances agree with the existing Food forecast for a complete pouch plan',async()=>{
   const {projectFoodPlan}=await import("../../lib/food-plan.ts");
   const p=foodPlan();const normalized=go(p);
   const projected=projectFoodPlan(p,days,[],0,0);
   assert.equal(events(normalized,'food').filter(e=>e.itemId==='rice').at(-1).balanceAfter*p.foods[0].gramsPerUnit,
    projected.days[0].foodEndGrams);
  });
  test('v134 water category balance is traceable to the existing Water projection',()=>{
   const p=basic();p.water=water();p.water.events=[{id:'drink',dayId:'day1',position:1,kind:'consume',liters:0.4,containerId:'bottle'}];
   const r=go(p),w=events(r,'water')[0];
   assert.equal(w.balanceScope,'category');
   assert.equal(w.balanceAfter,projectWaterPlan(p.water,days).days[0].endLiters);
  });
  test('v134 fuel total balance is traceable to existing Fuel projection',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.events=[{id:'burn',dayId:'day1',order:1,kind:'consume',supplyId:'can',grams:30}];
   const r=go(p);const burn=events(r,'fuel').find(e=>e.sourceId==='burn');
   assert.equal(burn.balanceScope,'category');assert.equal(burn.balanceAfter,projectFuelPlan(p.fuelPlan,days).days[0].endGrams);
  });
  test('v134 source-reference metadata tells individual versus category balances apart',()=>{
   const p=foodPlan();p.water=water();p.water.events=[{id:'drink',dayId:'day1',position:1,kind:'consume',liters:0.1,containerId:'bottle'}];
   const r=go(p);assert.equal(events(r,'food')[0].balanceScope,'item');assert.equal(events(r,'water')[0].balanceScope,'category');
  });
}

// consumables itinerary
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');const {loadSource:load}=require('./helpers/load-source.cjs');

  const {placeWaterEvent,placeFuelEvent,moveWithinScope,matchesEventScope,itineraryResourceEvents,fuelRouteConflict,pickupRouteConflict,reservedOrders}=load('lib/itinerary-consumables.ts');
  const {reconcileWaterRoute,auditWaterItinerary}=load('lib/water-itinerary.ts');
  const days=['d1','d2'],stop=(id,dayId='d1',kind='stop')=>({id,name:id,dayId,kind}),route=[stop('a'),stop('b','d1','water'),stop('c','d1','resupply'),stop('d','d2')];
  const w=(id,anchor={},position=10,dayId='d1')=>({id,dayId,position,kind:'consume',liters:.25,containerId:'bottle',...anchor});
  const wp=events=>({startingLiters:2,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:2,startingLiters:2}],events});
  const f=(id,anchor={},order=10,dayId='d1')=>({id,dayId,order,kind:'consume',supplyId:'s',grams:10,...anchor});
  const fp=events=>({version:1,mode:'supplies',supplies:[{id:'s',name:'Supply',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:100,countContainerInPack:false}],days:days.map(dayId=>({dayId,gramsUsed:null})),events,countContentsInPack:true,reserveGrams:0});
  const sorted=(es,key)=>[...es].sort((a,b)=>a[key]-b[key]).map(e=>e.id);

  test('insertion keeps stop then gap then next stop; daily events stay explicit',()=>{let es=[w('a',{waypointId:'a'},1),w('b',{waypointId:'b'},2)];es=placeWaterEvent(es,w('gap',{afterWaypointId:'a'}),route);assert.deepEqual(sorted(es,'position'),['a','gap','b']);es=placeWaterEvent(es,w('free'),route);assert.deepEqual(sorted(es,'position'),['a','gap','b','free']);assert.equal(es.find(e=>e.id==='free').waypointId,undefined);});
  test('insertion preserves reserved pickup positions and rejects insufficient space',()=>{const reserved=[{dayId:'d1',waypointId:'c',order:8}];const es=placeFuelEvent([f('b',{waypointId:'b'},4)],f('g',{afterWaypointId:'a'}),route,reserved);assert.deepEqual(sorted(es,'order'),['g','b']);assert.ok(es.every(e=>e.order<8));assert.throws(()=>placeWaterEvent([],w('g',{afterWaypointId:'a'}),route,[{dayId:'d1',waypointId:'c',order:0}]),/enough event-order space/);});
  test('reordering swaps only same-anchor neighbors and cannot cross a fixed pickup',()=>{const es=[w('a',{waypointId:'a'},1),w('b',{waypointId:'a'},3),w('g',{afterWaypointId:'a'},4)];const move=(id,r=[])=>moveWithinScope(es,id,1,e=>e.position,(e,position)=>({...e,position}),r);assert.deepEqual(sorted(move('a'),'position'),['b','a','g']);assert.deepEqual(move('a',[{dayId:'d1',order:2}]),es);assert.deepEqual(move('b'),es);});
  test('cross-day route moves migrate water gap events; deletion requires approval',()=>{const p=wp([w('g',{afterWaypointId:'a'})]);const changed=[...route.slice(1),stop('a','d2')];const next=reconcileWaterRoute(p,days,changed);assert.equal(next.events[0].dayId,'d2');assert.equal(next.events[0].afterWaypointId,'a');assert.throws(()=>reconcileWaterRoute(p,days,route.slice(1)),/Resolve them/);const detached=reconcileWaterRoute(p,days,route.slice(1),['g']);assert.equal(detached.events[0].afterWaypointId,undefined);assert.equal(detached.events[0].liters,.25);assert.equal(auditWaterItinerary(next,days,changed).reorderedCount,0);});
  test('fuel route guard refuses deleted, cross-day or reordered anchors and allows metadata changes',()=>{const p=fp([f('a',{afterWaypointId:'a'}),f('b',{waypointId:'b'},20)]);assert.equal(fuelRouteConflict(p,route,route.map(x=>({...x,name:'changed'}))),null);assert.ok(fuelRouteConflict(p,route,route.slice(1)));assert.ok(fuelRouteConflict(p,route,[stop('a','d2'),...route.slice(1)]));assert.ok(fuelRouteConflict(p,route,[route[1],route[0],...route.slice(2)]));});
  test('linked pickup guard permits valid route moves and protects removed stops',()=>{const p={events:[{dayId:'d1',waypointId:'c',waterInventoryLinked:true,lines:[{category:'water',waterPosition:20}]}]};assert.deepEqual(reservedOrders(p,'water','d1'),[{dayId:'d1',waypointId:'c',order:20}]);assert.equal(pickupRouteConflict(p,[w('a',{afterWaypointId:'a'})],undefined,route,route),null);assert.equal(pickupRouteConflict(p,[w('a',{afterWaypointId:'a'})],undefined,route,[route[2],route[0],route[1],route[3]]),null);assert.ok(pickupRouteConflict(p,[],undefined,route,route.filter(x=>x.id!=='c')));});
  test('mode groups exactly one raw event per resource, preserves unplaced events and inherited meal',()=>{const p={water:wp([w('u',{afterWaypointId:'a'}),w('free')]),fuelPlan:fp([f('f',{waypointId:'b'})]),mealEvents:[{id:'m',dayId:'d2',stopId:'c',label:'Meal',slot:'breakfast',requirements:[]}],resupplyPlan:{events:[{id:'r',dayId:'d1',waypointId:'c',name:'Pickup',status:'planned',order:1,lines:[]}]}};const es=itineraryResourceEvents(p,route,new Map([['d2','c']]));assert.equal(es.length,5);assert.equal(es.find(e=>e.id==='m').stopId,'c');assert.equal(es.find(e=>e.id==='free').stopId,null);assert.equal(es.find(e=>e.id==='u').after,true);assert.ok(matchesEventScope(p.water.events[0],{dayId:'d1',stopId:'a',after:true},route));assert.ok(!matchesEventScope(p.water.events[0],{dayId:'d1',stopId:'a'},route));});
}

// itinerary ledger
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  
  
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const {createConsumablesReport}=load('lib/consumables-report.ts');
  const {mergeItineraryLedger}=load('lib/itinerary-ledger-view.ts');
  const days=['d1','d2'];
  const points=[{id:'a',dayId:'d1',kind:'stop',name:'Meal stop'},{id:'b',dayId:'d1',kind:'water',name:'Creek'},{id:'c',dayId:'d1',kind:'resupply',name:'Town'},{id:'d',dayId:'d2',kind:'stop',name:'Trail end'}].map((p,i)=>({...p,lat:49+i*.01,lng:-123,elevationM:null}));
  const pack={baseGrams:1000,consumableGrams:0,lines:[]};
  function fixture(){return {foods:[{id:'rice',name:'Rice pouch',unitType:'pouch',startingUnits:1,gramsPerUnit:100,countInPack:true},{id:'oats',name:'Oats',unitType:'g',startingUnits:100,gramsPerUnit:1,countInPack:true}],mealEvents:[{id:'meal',dayId:'d1',slot:'lunch',label:'Lunch',stopId:'a',notes:'',audience:'person',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'},{id:'empty-meal',dayId:'d2',slot:'lunch',label:'Unallocated meal',stopId:'d',notes:'',audience:'person',serves:1,heated:false,requirements:[],scenarioId:'default'}],meals:[{id:'ingredient',eventId:'meal',dayId:'d1',slot:'lunch',foodId:'rice',units:2},{id:'ingredient2',eventId:'meal',dayId:'d1',slot:'lunch',foodId:'oats',units:20}],water:{startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',startingLiters:1,capacityL:3,kind:'clean'}],events:[{id:'same',dayId:'d1',position:1,kind:'consume',containerId:'bottle',liters:2,afterWaypointId:'a'},{id:'refill',dayId:'d1',position:2,kind:'refill',containerId:'bottle',liters:0.5,waypointId:'b',sourceQuality:'verified-potable'}]},fuelPlan:{mode:'supplies',version:1,countContentsInPack:true,reserveGrams:0,supplies:[{id:'can',name:'Canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:null}],events:[{id:'same',dayId:'d1',order:1,kind:'consume',supplyId:'can',grams:10,waypointId:'a'}]},resupplyPlan:{version:1,events:[{id:'pickup',dayId:'d1',waypointId:'c',name:'Town pickup',status:'planned',order:10,notes:'',foodInventoryLinked:true,foodPosition:'after-lunch',waterInventoryLinked:true,fuelInventoryLinked:true,lines:[{id:'food-line',category:'food',description:'Rice',foodId:'rice',quantity:2,unit:'units'},{id:'water-line',category:'water',description:'Water',unit:'L',quantity:1,waterContainerId:'bottle',waterSourceQuality:'verified-potable',waterPosition:12},{id:'fuel-line',category:'fuel',description:'Canister',quantity:120,unit:'g',fuelOrder:11,fuelType:'isobutane-mix',fuelContainerType:'canister',fuelCapacityGrams:230,fuelTareGrams:90,fuelCountContainerInPack:true}]}]},otherConsumables:{version:1,supplies:[{id:'sunscreen',name:'Sunscreen',category:'Sun protection',unit:'mL',gramsPerUnit:1.2,startingQuantity:70,capacity:100,tareGrams:25,countContentsInPack:true,countTareInPack:true}],events:[{id:'legacy-use',supplyId:'sunscreen',dayId:'d1',order:0,kind:'use',quantity:10,waypointId:'a'}]}};}
  function project(plan=fixture(),route=points,inherited=new Map()){const report=createConsumablesReport(plan,days,points,pack);return {report,rows:report.itineraryEvents(route,inherited)};}
  function assertCoverage(report,rows){const joined=rows.flatMap(r=>r.transactions);assert.equal(joined.length,report.timeline.eventCount);assert.equal(new Set(joined.map(t=>t.id)).size,joined.length);assert.deepEqual(joined.map(t=>t.id).sort(),report.timeline.events.map(t=>t.id).sort());for(const tx of joined)assert.strictEqual(tx,report.timeline.events.find(t=>t.id===tx.id));}

  test('meal ingredients stay under the correct native meal with their own units and shortages',()=>{const {rows}=project();const meal=rows.find(r=>r.id==='meal');assert.equal(meal.stopId,'a');assert.equal(meal.amount,'2 items');assert.equal(meal.transactions.length,2);assert.deepEqual(meal.transactions.map(t=>[t.sourceId,t.requested,t.fulfilled,t.unit,t.balanceAfter]),[['ingredient',2,1,'units',0],['ingredient2',20,20,'g',80]]);assert.equal(rows.find(r=>r.id==='empty-meal').transactions.length,0);assert.ok(!rows.some(r=>r.id==='ingredient'));});
  test('same native ID in different systems remains distinct and after-stop link survives',()=>{const {rows}=project();const w=rows.find(r=>r.category==='water'&&r.id==='same'),f=rows.find(r=>r.category==='fuel'&&r.id==='same');assert.equal(w.after,true);assert.equal(w.stopId,'a');assert.equal(w.outcome.requested,2);assert.equal(w.outcome.fulfilled,1);assert.equal(f.outcome.fulfilled,10);assert.equal(f.after,false);assert.equal(w.derived,undefined);});
  test('one pickup owns marker and all virtual receipts, with no fake water or fuel editor rows',()=>{const {report,rows}=project();const pickup=rows.find(r=>r.id==='pickup');assert.equal(pickup.stopId,'c');assert.deepEqual(new Set(pickup.transactions.map(t=>t.category)),new Set(['food','water','fuel','resupply']));assert.equal(pickup.transactions.find(t=>t.kind==='pickup').delta,0);assert.equal(pickup.transactions.filter(t=>t.kind==='add').length,3);assert.equal(rows.filter(r=>r.transactions.some(t=>t.pickupId==='pickup')).length,1);assertCoverage(report,rows);});
  test('unknown collected receipts and manual daily use are retained without fabricated changes',()=>{const p=fixture();p.resupplyPlan.events[0].status='collected';const {report,rows}=project(p);const receipts=rows.find(r=>r.id==='pickup').transactions.filter(t=>t.category!=='resupply');assert.ok(receipts.some(t=>t.delta===null));assert.ok(receipts.every(t=>t.delta===null||t.delta===0));const daily=rows.find(r=>r.transactions.some(t=>t.origin==='fuel-day'));assert.ok(daily.derived);assert.equal(daily.dayId,'d2');assert.equal(daily.stopId,null);assert.equal(daily.amount,'Unknown change');assert.ok(report.timeline.days.some(d=>d.missingData));assertCoverage(report,rows);});
  

  test('stale anchor remains unplaced with review warning; inherited meal appears on its own day',()=>{const p=fixture();p.mealEvents[1].stopId='c';p.meals.push({id:'later',eventId:'empty-meal',dayId:'d2',slot:'lunch',foodId:'oats',units:1});const {report,rows}=project(p,points.filter(p=>p.id!=='a'),new Map([['d2','c']]));const later=rows.find(r=>r.id==='empty-meal');assert.equal(later.stopId,'c');assert.equal(later.transactions[0].dayId,'d2');const w=rows.find(r=>r.id==='same'&&r.category==='water');assert.equal(w.stopId,null);assert.ok(w.warning);assertCoverage(report,rows);});
  test('unmatched projected entries remain read-only and are never attached by a coincidental ID',()=>{const p=fixture(),r=createConsumablesReport(p,days,points,pack);const t=r.timeline.events.find(t=>t.category==='water'&&t.sourceId==='same');const artificial={...t,id:'other:unknown:same',origin:'other-event',category:'other',sourceId:'same',dayId:'d2',waypointId:undefined,afterWaypointId:undefined};const timeline={...r.timeline,events:[...r.timeline.events,artificial],eventCount:r.timeline.eventCount+1};const rows=mergeItineraryLedger(p,timeline,points,new Map());assertCoverage({timeline},rows);assert.ok(rows.find(row=>row.id===artificial.id).derived);});


  
  
}




