import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFoodPlan} from '../lib/food-plan.ts';
import {normalizeConsumablesTimeline} from '../lib/unified-consumables.ts';
import {projectWaterPlan} from '../lib/water-system.ts';
import {projectFuelPlan} from '../lib/fuel-system.ts';
import {unifiedFuelIds,unifiedWaterId,materializeResupplyLedgers} from '../lib/resupply-ledger.ts';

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
test('v134 fuel handoff is an ownership change, not duplicate fuel content',()=>{
 const p=basic();p.fuelPlan=fuel();p.fuelPlan.events=[{id:'handoff',dayId:'day1',order:1,kind:'handoff',supplyId:'can',participantId:'a'}];
 const r=go(p);assert.equal(events(r,'fuel').find(e=>e.sourceId==='handoff').delta,0);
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
test('v134 Other Consumables events preserve source mass change and quantity',()=>{
 const p=basic();p.otherConsumables=other();p.otherConsumables.events=[{id:'sun-use',supplyId:'sunscreen',dayId:'day1',order:1,kind:'use',quantity:10}];
 const r=go(p);const e=events(r,'other','consume')[0];assert.equal(e.fulfilled,10);assert.equal(e.delta,-10);
 assert.equal(e.balanceAfter,60);assert.equal(e.knownMassDeltaGrams,-12);
});
test('v134 Other Consumables retained waste does not fabricate a mass reduction',()=>{
 const p=basic();p.otherConsumables=other();p.otherConsumables.supplies[0].usedMassFate='retained-waste';
 p.otherConsumables.events=[{id:'wipe',supplyId:'sunscreen',dayId:'day1',order:1,kind:'use',quantity:5}];
 const r=go(p);assert.equal(events(r,'other')[0].knownMassDeltaGrams,0);
});
test('v134 missing Other Consumables pickup is reported but not credited',()=>{
 const p=basic();p.otherConsumables=other();p.otherConsumables.events=[{id:'other-refill',supplyId:'sunscreen',dayId:'day1',order:1,kind:'replenish',quantity:5,resupplyEventId:'removed'}];
 const r=go(p);assert.equal(events(r,'other').length,0);assert.ok(r.issues.some(i=>i.code==='other-missing-pickup'));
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
 const {projectFoodPlan}=await import('../lib/food-plan.ts');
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

