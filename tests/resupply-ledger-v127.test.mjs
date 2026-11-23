import test from 'node:test';
import assert from 'node:assert/strict';
import { materializeResupplyLedgers,assertResupplyLedgerLinks,unifiedFuelIds,unifiedWaterId,resupplyReceipt } from '../lib/resupply-ledger.ts';
import { validateResupplyPlan,readResupplyPlan } from '../lib/resupply-plan.ts';
import {projectWaterPlan,validateWaterPlan} from '../lib/water-system.ts';
import {projectFuelPlan,validateFuelPlan} from '../lib/fuel-system.ts';
import {emptyFoodPlan,validateFoodPlan,readFoodPlan,projectFoodPlan} from '../lib/food-plan.ts';
const days=['d1','d2','d3'];
const stops=[{id:'town',kind:'resupply',dayId:'d2',name:'Town stop'}, {id:'lake',kind:'water',dayId:'d2',name:'Lake',resource:{refillConfirmed:true}}];
const water=()=>({startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'clean',name:'Clean',kind:'clean',capacityL:3,startingLiters:1},{id:'raw',name:'Untreated',kind:'untreated',capacityL:2,startingLiters:0}],events:[]});
const fuel=()=>({mode:'supplies',version:1,supplies:[{id:'old',name:'Old canister',fuelType:'isobutane-mix',containerType:'canister',capacityGrams:100,startingGrams:15,tareGrams:40,countContainerInPack:true}],days:[{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:null},{dayId:'d3',gramsUsed:0}],countContentsInPack:true,reserveGrams:0,events:[]});
const wl=(p={})=>({id:'wl',category:'water',description:'Water delivery',unit:'L',quantity:2,waterContainerId:'clean',waterSourceQuality:'verified-potable',waterPosition:20,...p});
const fl=(p={})=>({id:'fl',category:'fuel',description:'New canister',unit:'g',quantity:100,fuelType:'isobutane-mix',fuelContainerType:'canister',fuelOrder:20,fuelCapacityGrams:230,fuelTareGrams:70,fuelCountContainerInPack:true,...p});
const evt=(p={})=>({id:'pickup',dayId:'d2',name:'Town pickup',order:0,status:'planned',notes:'',waypointId:'town',waterInventoryLinked:true,fuelInventoryLinked:true,lines:[wl(),fl()],...p});
const state=(e=evt(),w=water(),f=fuel())=>({plan:{version:1,events:[e]},water:w,fuel:f});
const derive=(state)=>materializeResupplyLedgers(state.plan,state.water,state.fuel,days,stops);
const prep=()=>{const {plan,water:w,fuel:f}=state();const food=emptyFoodPlan();food.resupplyPlan=plan;food.water=w;food.fuelPlan=f;return food;};
const forecast=(f)=>projectFoodPlan(f,days,stops,1000,0);

test('Phase 1 and 2 unlinked lines remain inert, even when statuses are confirmed',()=>{
 const s=state(evt({waterInventoryLinked:undefined,fuelInventoryLinked:undefined}));
 const out=derive(s);assert.deepEqual(out.issues,[]);assert.deepEqual(out.receipts,[]);
 assert.deepEqual(out.water,s.water);assert.deepEqual(out.fuel,s.fuel);
});
test('linked Water pickup credits exactly one derived refill with stable ID and capacity checks',()=>{
 const s=state(evt({fuelInventoryLinked:undefined,lines:[wl()]}));const before=structuredClone(s);
 const out=derive(s);assert.equal(out.issues.length,0);
 const addition=out.water.events[0];assert.equal(addition.id,unifiedWaterId('wl'));
 assert.equal(addition.waypointId,'town');assert.equal(addition.containerId,'clean');
 assert.equal(projectWaterPlan(out.water,days,stops).days[1].endLiters,3);
 assert.equal(out.receipts[0].fulfilled,2);assert.deepEqual(s,before);
 assertResupplyLedgerLinks(s.plan,s.water,s.fuel,days,stops);
});
test('Water pickup before drinking vs after drinking has different shortages',()=>{
 const s=state(evt({fuelInventoryLinked:undefined,lines:[wl({quantity:1,waterPosition:5})]}));
 s.water.events=[{id:'drink',kind:'consume',dayId:'d2',position:10,liters:1.6,containerId:'clean'}];
 let r=projectWaterPlan(derive(s).water,days,stops);assert.equal(r.days[1].shortfallLiters,0);
 s.plan.events[0].lines[0].waterPosition=15;
 r=projectWaterPlan(derive(s).water,days,stops);assert.equal(r.days[1].shortfallLiters,.6);
});
test('Water overflow is reported and not treated as carried water',()=>{
 const s=state(evt({fuelInventoryLinked:undefined,lines:[wl({quantity:3})]}));
 const result=derive(s);assert.equal(result.receipts[0].requested,3);
 assert.equal(result.receipts[0].fulfilled,2);
 assert.ok(result.receipts[0].warnings.some(w=>w.includes('could not fit')));
 assert.equal(projectWaterPlan(result.water,days,stops).totalOverflowLiters,1);
});
test('Untreated water cannot be credited as clean without an explicit potable declaration',()=>{
 const s=state(evt({fuelInventoryLinked:undefined,lines:[wl({waterSourceQuality:'unknown'})]}));
 assert.ok(derive(s).issues.some(i=>i.code==='water-quality-mismatch'));
 assert.throws(()=>assertResupplyLedgerLinks(s.plan,s.water,s.fuel,days,stops),/Clean containers require/);
 s.plan.events[0].lines[0]={...wl({waterContainerId:'raw',waterSourceQuality:'untreated'})};
 assert.equal(projectWaterPlan(derive(s).water,days,stops).days[1].untreatedEndLiters,2);
});
test('Water source at resupply waypoint is valid without turning it into a water-source record',()=>{
 const s=state(evt({fuelInventoryLinked:undefined,lines:[wl()]}));
 const out=derive(s);assert.equal(validateWaterPlan(out.water,days,stops).events[0].waypointId,'town');
});
test('Unknown planned/collected water receipts do not create fictitious litres',()=>{
 for(const status of ['planned','collected','partially-collected']){
  const s=state(evt({status,fuelInventoryLinked:undefined,lines:[wl(status==='planned'?{quantity:null}:{receivedQuantity:null})]}));
  const out=derive(s);assert.equal(out.water.events.length,0);assert.equal(out.waterQuantityUncertain,true);
  assert.ok(out.issues.some(i=>i.code==='water-quantity-unknown'));
  assertResupplyLedgerLinks(s.plan,s.water,s.fuel,days,stops);
 }
});
test('Missing, cancelled, and draft receipts add zero water or fuel',()=>{
 for(const status of ['draft','missed','cancelled']){
  const s=state(evt({status}));const out=derive(s);
  assert.equal(out.water.events.length,0);assert.equal(out.fuel.supplies.length,1);
  assert.equal(out.fuel.events.length,0);
  assertResupplyLedgerLinks(s.plan,s.water,s.fuel,days,stops);
 }
});
test('Fuel new intact supply arrives after morning consumption, not before it',()=>{
 const s=state(evt({waterInventoryLinked:undefined,lines:[fl()]}));
 s.fuel.events=[{id:'morning',dayId:'d2',order:10,kind:'consume',supplyId:'auto',grams:25},
  {id:'night',dayId:'d2',order:30,kind:'consume',supplyId:'auto',grams:50}];
 const r=projectFuelPlan(derive(s).fuel,days);
 assert.equal(r.eventResults.find(x=>x.eventId==='morning').shortfallGrams,10);
 assert.equal(r.eventResults.find(x=>x.eventId==='night').fulfilledGrams,50);
 assert.equal(r.days[1].addedKnownGrams,100);assert.equal(r.days[1].endGrams,50);
});
test('Fuel line ID yields one new supply and one arrival, never an edit of existing canister',()=>{
 const s=state(evt({waterInventoryLinked:undefined,lines:[fl()]}));
 const out=derive(s);const ids=unifiedFuelIds('fl');
 assert.equal(out.fuel.supplies.at(-1).id,ids.supplyId);
 assert.equal(out.fuel.supplies.at(-1).startingGrams,100);
 assert.equal(out.fuel.supplies.at(-1).arrivalEventId,ids.eventId);
 assert.equal(out.fuel.events.at(-1).supplyId,ids.supplyId);
 assert.equal(out.fuel.supplies[0].startingGrams,15);
 assert.deepEqual(validateFuelPlan(out.fuel,days,stops.map(s=>s.id)),out.fuel);
});
test('Collected and partially collected fuel uses only explicitly received quantity',()=>{
 for(const status of ['collected','partially-collected']){
  const s=state(evt({status,waterInventoryLinked:undefined,lines:[fl({receivedQuantity:40})]}));
  const out=derive(s);assert.equal(out.fuel.supplies[1].startingGrams,40);
  assert.equal(projectFuelPlan(out.fuel,days).days[1].addedKnownGrams,40);
 }
});
test('Unknown fuel receipts create unknown new supply rather than assuming expected stock',()=>{
 const s=state(evt({status:'collected',waterInventoryLinked:undefined,lines:[fl()]}));
 const out=derive(s);assert.equal(out.fuel.supplies[1].startingGrams,null);
 assert.equal(projectFuelPlan(out.fuel,days).days[1].endGrams,null);
 assertResupplyLedgerLinks(s.plan,s.water,s.fuel,days,stops);
});
test('Collected zero fuel does not create an empty canister or tare mass',()=>{
 const s=state(evt({status:'collected',waterInventoryLinked:undefined,lines:[fl({receivedQuantity:0})]}));
 const out=derive(s);assert.equal(out.fuel.supplies.length,1);assert.equal(out.receipts[0].credited,0);
});
test('Fuel supply adds new contents and tare only if counted outside Builder',()=>{
 const s=state(evt({waterInventoryLinked:undefined,lines:[fl()]}));
 let p=projectFuelPlan(derive(s).fuel,days);
 assert.equal(p.days[1].peakCarriedFuelMassGrams,225); // 15+40+100+70
 s.plan.events[0].lines[0].fuelLinkedGearItemId='gear-id';
 p=projectFuelPlan(derive(s).fuel,days);
 assert.equal(p.days[1].peakCarriedFuelMassGrams,155);
});
test('Fuel capacity and manual daily totals block unsafe timeline claims',()=>{
 const s=state(evt({waterInventoryLinked:undefined,lines:[fl({fuelCapacityGrams:20})]}));
 assert.ok(derive(s).issues.some(i=>i.code==='fuel-capacity'));
 assert.throws(()=>assertResupplyLedgerLinks(s.plan,s.water,s.fuel,days,stops),/capacity/);
 s.plan.events[0].lines[0].fuelCapacityGrams=230;
 s.fuel.days[1].gramsUsed=25;
 assert.ok(derive(s).issues.some(i=>i.code==='fuel-daily-order'));
 assert.throws(()=>assertResupplyLedgerLinks(s.plan,s.water,s.fuel,days,stops),/Convert this day/);
});
test('Water and fuel order collisions do not insert duplicate timeline positions',()=>{
 const s=state();
 s.water.events=[{id:'other',dayId:'d2',kind:'consume',position:20,liters:.2,containerId:'clean'}];
 s.fuel.events=[{id:'other',dayId:'d2',kind:'consume',order:20,supplyId:'auto',grams:2}];
 assert.deepEqual(derive(s).issues.map(i=>i.code).sort(),['fuel-order-collision','water-order-collision']);
});
test('Prevent duplicate water pickup at same waypoint and container in a separate event',()=>{
 const s=state(evt({fuelInventoryLinked:undefined,lines:[wl()]}));
 s.water.events=[{id:'old',dayId:'d2',kind:'refill',position:3,liters:1,containerId:'clean',sourceQuality:'verified-potable',waypointId:'town'}];
 assert.ok(derive(s).issues.some(i=>i.code==='water-refill-duplicate'));
});
test('Resupply line edits and deletion recalculate without leaving orphaned virtual transactions',()=>{
 const s=state();const original=structuredClone(s);
 const before=derive(s);assert.equal(before.water.events.length,1);assert.equal(before.fuel.supplies.length,2);
 const revised=structuredClone(s);revised.plan.events[0].lines[0].quantity=1;
 assert.equal(projectWaterPlan(derive(revised).water,days,stops).days[1].endLiters,2);
 revised.plan.events[0].lines=[];
 assert.equal(derive(revised).water.events.length,0);assert.equal(derive(revised).fuel.supplies.length,1);
 assert.deepEqual(s,original);
});
test('Strict schema round-trip supports Phase 3 water/fuel linkage and receipts',()=>{
 const s=state(evt({status:'collected',lines:[wl({receivedQuantity:1}),fl({receivedQuantity:70})]}));
 assert.deepEqual(validateResupplyPlan(s.plan,days,stops),s.plan);
 assert.deepEqual(readResupplyPlan(s.plan),s.plan);
 const food=prep();food.resupplyPlan=s.plan;
 assert.deepEqual(validateFoodPlan(food,days,stops).resupplyPlan,s.plan);
 assert.deepEqual(readFoodPlan({phase7:food}).resupplyPlan,s.plan);
});
test('Strict save validation refuses linked pickup lacking a container or fuel mode',()=>{
 const food=prep();delete food.water;
 assert.throws(()=>validateFoodPlan(food,days,stops),/Create a water inventory/);
 food.water=water();delete food.fuelPlan;
 assert.throws(()=>validateFoodPlan(food,days,stops),/Enable Fuel Supplies/);
});
test('Untrusted extra fields and impossible quantities are rejected',()=>{
 const s=state();s.plan.events[0].lines[0].waterPosition=10000;
 assert.throws(()=>validateResupplyPlan(s.plan,days,stops),/Invalid resupply contents/);
 s.plan.events[0].lines[0].waterPosition=20;s.plan.events[0].lines[1].fuelTareGrams=20000;
 assert.throws(()=>validateResupplyPlan(s.plan,days,stops),/Invalid resupply contents/);
});
test('Trip-wide food forecast integrates unified Water and Fuel receipts and carried mass without mutating originals',()=>{
 const food=prep();const previous=structuredClone(food);
 // Fuel plan: day2 has unknown daily use; set it to known 0 for exact comparison.
 food.fuelPlan.days[1].gramsUsed=0;
 const r=forecast(food);
 assert.equal(r.days[1].waterRefilledLiters,2);
 assert.equal(r.days[1].waterEndLiters,3);
 assert.equal(r.days[1].fuelAddedGrams,100);
 assert.equal(r.days[1].fuelEndGrams,115);
 assert.ok(r.days[1].packPeakKnownGrams>=r.days[1].packStartKnownGrams+100);
 assert.equal(food.water.events.length,0);
 assert.equal(food.fuelPlan.supplies.length,1);
 // The forecast never persisted a materialized event into saved input.
 assert.equal(previous.water.events.length,food.water.events.length);
});
test('Fuel and water combined pickup does not add food unless Food Inventory linking is enabled',()=>{
 const food=prep();food.foods=[{id:'food',name:'Pouch',startingUnits:0,countInPack:true,gramsPerUnit:100}];
 food.resupplyPlan.events[0].lines.push({id:'foodline',category:'food',description:'Pouch',unit:'units',quantity:4,foodId:'food'});
 assert.equal(forecast(food).days[1].foodAddedGrams,0);
 food.resupplyPlan.events[0].foodInventoryLinked=true;food.resupplyPlan.events[0].foodPosition='after-lunch';
 assert.equal(forecast(food).days[1].unifiedFoodAddedGrams,400);
});
test('No published water safety assertion is inferred from unlabeled source',()=>{
 const s=state(evt({fuelInventoryLinked:undefined,lines:[wl({waterSourceQuality:'unknown',waterContainerId:'raw'})]}));
 const out=derive(s);assert.equal(out.water.events[0].sourceQuality,'unknown');
 const balance=projectWaterPlan(out.water,days,stops);
 assert.ok(balance.eventBalances[0].warnings.some(w=>w.includes('verify source')));
});
test('Known stove compatibility mismatch blocks a unified fuel arrival, but unknown declarations are not asserted',()=>{
 const s=state(evt({waterInventoryLinked:undefined,lines:[fl({fuelType:'propane'})]}));
 s.fuel.stoves=[{id:'stove',name:'Recorded stove',compatibleFuelTypes:['alcohol'],compatibleContainerTypes:['bottle']}];
 assert.ok(derive(s).issues.some(i=>i.code==='fuel-stove-compatibility'));
 assert.throws(()=>assertResupplyLedgerLinks(s.plan,s.water,s.fuel,days,stops),/No recorded stove declares/);
 s.fuel.stoves[0].compatibleFuelTypes=[];
 assert.equal(derive(s).issues.length,0); // unverified, not automatically assumed incompatible
});
test('Known container connector mismatch blocks arrival only when recorded',()=>{
 const s=state(evt({waterInventoryLinked:undefined,lines:[fl()]}));
 s.fuel.stoves=[{id:'stove',name:'Recorded stove',compatibleFuelTypes:['isobutane-mix'],compatibleContainerTypes:['bottle']}];
 assert.ok(derive(s).issues.some(i=>i.code==='fuel-stove-compatibility'));
 s.plan.events[0].lines[0].fuelContainerType='bottle';
 assert.deepEqual(derive(s).issues,[]);
});
test('Draft, missed and zero-receipt lines do not block save on unfilled linking settings',()=>{
 for(const status of ['draft','missed','cancelled','collected']){
   const s=state(evt({status,lines:[wl({waterContainerId:undefined,waterPosition:undefined,receivedQuantity:0}),fl({fuelType:undefined,fuelOrder:undefined,receivedQuantity:0})]}));
   assert.deepEqual(derive(s).issues,[]);
   assertResupplyLedgerLinks(s.plan,s.water,s.fuel,days,stops);
 }
});
test('Received water volume over single-event limit is rejected even when expected was smaller',()=>{
 const s=state(evt({status:'collected',fuelInventoryLinked:undefined,lines:[wl({quantity:2,receivedQuantity:101})]}));
 assert.ok(derive(s).issues.some(i=>i.code==='water-event-limit'));
});
import {exportWaterPlanCsv,exportFuelPlanCsv,printableTripHtml} from '../lib/trip-resources-export.ts';
const exportable=()=>({name:'Unified test',days:days.map((id,i)=>({id,date:new Date(`2026-07-0${i+1}T12:00:00Z`)})),
  points:stops,logistics:{},bookings:[],packLines:[],foodPlan:prep()});
test('CSV water and fuel forecasts include virtual unified pickup credits',()=>{
 const d=exportable();d.foodPlan.fuelPlan.days[1].gramsUsed=0;
 const waterCsv=exportWaterPlanCsv(d),fuelCsv=exportFuelPlanCsv(d);
 assert.match(waterCsv,/"3"/);
 assert.match(fuelCsv,/"100"/);
 assert.doesNotMatch(waterCsv,/Water delivery|Town pickup/);
 assert.doesNotMatch(fuelCsv,/New canister|Town pickup/);
 const privateWater=exportWaterPlanCsv(d,true),privateFuel=exportFuelPlanCsv(d,true);
 assert.match(privateWater,/Water delivery|Unified resupply/);
 assert.match(privateFuel,/New canister/);
});
test('printable trip only shows virtual resupply water/fuel names with private opt-in',()=>{
 const d=exportable(),publicHtml=printableTripHtml(d,false,{packing:true,resources:true});
 assert.doesNotMatch(publicHtml,/New canister|Town pickup|Water delivery/);
 const privateHtml=printableTripHtml(d,true,{packing:true,resources:true});
 assert.match(privateHtml,/New canister/);
 assert.match(privateHtml,/Unified resupply: Town pickup/);
});

