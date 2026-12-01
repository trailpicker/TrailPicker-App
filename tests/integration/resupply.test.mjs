// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/food-plan.ts";

import * as dep5 from "../../lib/resupply-plan.ts";

import * as dep7 from "../../lib/resupply-ledger.ts";
import * as dep8 from "../../lib/water-system.ts";
import * as dep9 from "../../lib/fuel-system.ts";
import * as dep10 from "../../lib/trip-resources-export.ts";
import * as dep11 from "../../lib/resupply-logistics.ts";
import * as dep12 from "../../lib/build-validation.ts";
import * as dep13 from "../../lib/trip-planner.ts";
import * as dep14 from "../../lib/resupply-audit.ts";


// resupply food
{
  const test = dep1.default;
  const assert = dep2.default;
  const { emptyFoodPlan, validateFoodPlan, readFoodPlan, projectFoodPlan } = dep3;

  const {moveResupplyEvent} = dep5;
  const days=['d1','d2','d3'];
  const stops=[{id:'town',dayId:'d3',kind:'resupply'},{id:'camp',dayId:'d3',kind:'camp'}];
  const food={id:'pouch',name:'Pouch',startingUnits:1,gramsPerUnit:100,packageGrams:10,countInPack:true,unitType:'pouch'};
  const meal=(slot,id)=>({id:'i-'+id,eventId:id,foodId:'pouch',dayId:'d3',slot,units:1});
  const event=(slot,id)=>({id,dayId:'d3',slot,label:id,notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'});
  const line=(qty=4,extra={})=>({id:'line',category:'food',description:'Pouch',quantity:qty,unit:'units',foodId:'pouch',...extra});
  const pickup=(extra={})=>({id:'pickup',dayId:'d3',order:0,name:'Afternoon pickup',status:'planned',notes:'',waypointId:'town',foodPosition:'after-lunch',foodInventoryLinked:true,lines:[line()],...extra});
  const setup=(supply=pickup())=>{
   const p=emptyFoodPlan();p.foods=[structuredClone(food)];p.mealEvents=[event('lunch','lunch'),event('dinner','dinner')];p.meals=[meal('lunch','lunch'),meal('dinner','dinner')];
   p.resupplyPlan={version:1,events:[supply]};return p;
  };
  const forecast=(p)=>projectFoodPlan(p,days,stops,1000,0);

  test('two same-day pickups honor explicit ordering and no duplicate credit',()=>{
   const p=setup();p.foods[0].startingUnits=0;
   p.resupplyPlan.events=[pickup({id:'b',order:1,lines:[line(2,{id:'b1'})]}),pickup({id:'a',order:0,lines:[line(3,{id:'a1'})]})];
   const r=forecast(p);assert.deepEqual(r.foodPickupTrace.map(x=>[x.eventId,x.before,x.after]),[['a',0,3],['b',3,5]]);
   const before=structuredClone(p);const moved=moveResupplyEvent(p.resupplyPlan,'b',-1);
   assert.deepEqual(p,before);assert.deepEqual(forecast({...p,resupplyPlan:moved}).foodPickupTrace.map(x=>x.eventId),['b','a']);
  });

  test('stale food IDs and duplicate food lines are blocked',()=>{
   const p=setup();p.resupplyPlan.events[0].lines[0].foodId='removed';
   assert.throws(()=>validateFoodPlan(p,days,stops),/Invalid resupply contents/);
   p.resupplyPlan.events[0].lines[0].foodId='pouch';p.resupplyPlan.events[0].lines.push({...line(),id:'duplicate'});
   assert.throws(()=>validateFoodPlan(p,days,stops),/repeats Pouch/);
  });

  test('new fields round-trip through strict save and nonthrowing private read',()=>{
   const p=setup({...pickup(),status:'collected',lines:[line(4,{receivedQuantity:3})]});
   assert.deepEqual(validateFoodPlan(p,days,stops).resupplyPlan,p.resupplyPlan);
   assert.deepEqual(readFoodPlan({phase7:p}).resupplyPlan,p.resupplyPlan);
  });
}

// resupply forecast
{
  const test = dep1.default;
  const assert = dep2.default;

  const {validateResupplyPlan, readResupplyPlan} = dep5;

  const days=['d1','d2','d3','d4'];
  const route=[{id:'town',kind:'resupply',dayId:'d2',name:'Town'}];
  const foodLine={id:'foodline',category:'food',description:'Meal pouch',unit:'units',quantity:4,foodId:'pouch'};

  

  
  const pickup=(overrides={})=>({id:'pickup',name:'Town pickup',dayId:'d2',order:0,status:'planned',notes:'',waypointId:'town',
    foodInventoryLinked:true,foodPosition:'after-lunch',lines:[{...foodLine}],...overrides});
  
  test('retired scenario records are rejected; current resupply events remain readable',()=>{
    const current={version:1,events:[pickup()]};
    assert.deepEqual(readResupplyPlan(current),current);
    const retired={...current,scenarios:[{id:'s1',name:'Missed',kind:'missed',eventId:'pickup'}]};
    assert.equal(readResupplyPlan(retired),undefined);
    assert.throws(()=>validateResupplyPlan(retired,days,route,['pouch']),/Invalid resupply plan/);
   });
}

// resupply ledger
{
  const test = dep1.default;
  const assert = dep2.default;
  const { materializeResupplyLedgers, assertResupplyLedgerLinks, unifiedFuelIds, unifiedWaterId } = dep7;
  const { validateResupplyPlan, readResupplyPlan } = dep5;
  const { projectWaterPlan, validateWaterPlan } = dep8;
  const { projectFuelPlan, validateFuelPlan } = dep9;
  const { emptyFoodPlan, validateFoodPlan, readFoodPlan, projectFoodPlan } = dep3;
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
   assert.ok(balance.eventBalances[0].warnings.some(w=>w.includes('Water safety is unverified')));
   assert.equal(balance.days[1].cleanEndLiters,1);
   assert.ok(balance.days[1].untreatedEndLiters>0);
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
  const { exportWaterPlanCsv, exportFuelPlanCsv, printableTripHtml } = dep10;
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
}

// resupply logistics
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateResupplyPlan} = dep5;
  const {participantResupplyBreakdown} = dep11;

  
  const days=['d1','d2'];const stops=[{id:'town',dayId:'d2',name:'Town stop',kind:'resupply'}];
  const participants=[{id:'a',name:'Anna'},{id:'b',name:'Bo'}];
  const f={id:'food',category:'food',description:'Pouch',unit:'units',quantity:4,foodId:'pouch',receivedQuantity:3,allocations:[{participantId:'a',quantity:2},{participantId:'b',quantity:1}]};
  const w={id:'water',category:'water',description:'Water',unit:'L',quantity:2,receivedQuantity:1,allocations:[{participantId:'a',quantity:1}]};
  const fuelLine={id:'fuel',category:'fuel',description:'New canister',unit:'g',quantity:100,receivedQuantity:80,assignedParticipantId:'b',fuelType:'isobutane-mix',fuelContainerType:'canister',fuelOrder:20};
  const event=(patch={})=>({id:'ev',name:'Town pickup',dayId:'d2',order:0,status:'collected',notes:'',foodPosition:'after-lunch',foodInventoryLinked:true,
    checklist:[{id:'c1',label:'Prepare box',done:true},{id:'c2',label:'Confirm pickup',done:false}],
    logistics:{pickupInstructions:'Behind the lodge',reference:'Box 3',contact:'Office',deadline:'before 16:00',packageWeightGrams:400},
    lines:[structuredClone(f),structuredClone(w),structuredClone(fuelLine)],...patch});
  const plan=(e=event())=>({version:1,events:[e]});
  const valid=(p)=>validateResupplyPlan(p,days,stops,['pouch'],participants.map(p=>p.id));
  

   

   
   

   

   test('checklist duplicate IDs and incorrect state are rejected',()=>{
    const e=event();e.checklist.push({...e.checklist[0]});
    assert.throws(()=>valid(plan(e)),/Invalid resupply event/);
    e.checklist.pop();e.checklist[0].done='yes';
    assert.throws(()=>valid(plan(e)),/Invalid resupply event/);
   });

   

   
   test('participants receive advisory per-item breakdown, including intact fuel ownership',()=>{
    const b=participantResupplyBreakdown(event(),participants);
    assert.equal(b[0].assignments.length,2);
    assert.equal(b[1].assignments.find(x=>x.kind==='intact-fuel-supply').quantity,80);
   });
   test('duplicate, invalid, or excess allocations are rejected at save time',()=>{
    const e=event();e.lines[0].allocations.push({participantId:'a',quantity:1});
    assert.throws(()=>valid(plan(e)),/Invalid resupply contents/);
    e.lines[0].allocations.pop();e.lines[0].allocations[0].quantity=10;
    assert.throws(()=>valid(plan(e)),/Invalid resupply contents/);
    e.lines[0].allocations[0].quantity=2;e.lines[0].allocations[0].participantId='removed';
    assert.throws(()=>valid(plan(e)),/Invalid resupply contents/);
   });
}

// resupply plan
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateResupplyPlan, readResupplyPlan, resupplyPlanIssues} = dep5;
  const {emptyFoodPlan, readFoodPlan, validateFoodPlan} = dep3;
  const { parseLogistics } = dep12;
  const { emptyLogistics } = dep13;

  const days=['day1','day2','day3'];
  const points=[{id:'first',dayId:'day3',kind:'waypoint',name:'Trail pass',time:'10:30'},
    {id:'second',dayId:'day3',kind:'resupply',name:'Town stop',time:'16:00'},
    {id:'lake',dayId:'day1',kind:'water',name:'Lake'}];
  const food={id:'pouch',name:'Meal pouch',gramsPerUnit:120,startingUnits:1,countInPack:true};
  const lines=[{id:'l1',category:'food',description:'Meal pouch',quantity:4,unit:'units',foodId:'pouch'},
    {id:'l2',category:'water',description:'Cache water',quantity:2,unit:'L'},
    {id:'l3',category:'fuel',description:'Canister',quantity:230,unit:'g'}];
  const event=(id='pickup',patch={})=>({id,dayId:'day3',order:0,name:'Resupply at town',status:'planned',notes:'',lines:structuredClone(lines),...patch});
  const plan=(events=[event()])=>({version:1,events});
  const validate=(p)=>validateResupplyPlan(p,days,points,['pouch']);
  const issues=(p)=>resupplyPlanIssues(p,days,points,['pouch']).map(x=>x.code);

  test('food, water, fuel planned lines survive strict round trip',()=>{
    const p=plan();assert.deepEqual(validate(p),p);assert.deepEqual(readResupplyPlan(p),p);
  });

  test('draft, confirmed and collected all remain planning-only until later integration',()=>{
    for(const status of ['draft','planned','arranged','confirmed','partially-collected','collected','missed','cancelled']){
      assert.equal(validate(plan([event('a',{status})])).events[0].status,status);
    }
  });

  test('duplicate pickup ids, content ids and same-day order are rejected',()=>{
    assert.throws(()=>validate(plan([event('a',{lines:[]}),event('a',{order:1,lines:[]})])),/Invalid resupply event/);
    assert.throws(()=>validate(plan([event('a',{lines:[lines[0],lines[0]]})])),/Invalid resupply contents/);
    assert.throws(()=>validate(plan([event('a',{lines:[]}),event('b',{lines:[]})])),/Duplicate resupply order/);
  });
  test('removed day or waypoint fail strict save, remain readable for repair',()=>{
    const invalid=plan([event('a',{dayId:'removed',waypointId:'deleted'})]);
    assert.throws(()=>validate(invalid),/Invalid resupply event/);
    assert.deepEqual(readResupplyPlan(invalid),invalid);
    const found=resupplyPlanIssues(invalid,days,points,['pouch']).map(i=>i.code);
    assert.ok(found.includes('missing-day'));assert.ok(found.includes('missing-waypoint'));
  });

  test('v125 schedule survives private FoodPlan serialization and import validation',()=>{
    const foodPlan=emptyFoodPlan();foodPlan.foods=[food];foodPlan.resupplyPlan=plan();
    const valid=validateFoodPlan(foodPlan,days,points);assert.deepEqual(valid.resupplyPlan,foodPlan.resupplyPlan);
    assert.deepEqual(readFoodPlan({phase7:foodPlan}).resupplyPlan,foodPlan.resupplyPlan);
    const root=parseLogistics({...emptyLogistics,phase7:foodPlan},days,[],['second'],points);
    assert.deepEqual(root.phase7.resupplyPlan,foodPlan.resupplyPlan);
  });

  test('invalid linked Food Inventory references fail save and receive audit warnings',()=>{
    const p=plan([event('a',{lines:[{...lines[0],foodId:'removed'}]})]);
    assert.throws(()=>validate(p),/Invalid resupply contents/);
    assert.ok(issues(p).includes('missing-food'));
  });
}

// resupply stabilization
{
  const test = dep1.default;
  const assert = dep2.default;
  const { emptyFoodPlan, readFoodPlan } = dep3;
  const {auditResupplyPlan} = dep14;
  const { exportResupplyPlanCsv, printableTripHtml } = dep10;
  const { validateResupplyPlan } = dep5;

  const days=['d1','d2','d3'];
  const route=[{id:'stop',dayId:'d2',name:'Town <script>alert(1)</script>',kind:'resupply'}];
  const foodLine={id:'foodline',category:'food',description:'Secret trail meal',foodId:'meal',quantity:4,unit:'units'};

  const fuelLine={id:'fuelline',category:'fuel',description:'Fuel',quantity:230,unit:'g'};
  const pickup=(overrides={})=>({id:'pickup',dayId:'d2',name:'=PRIVATE PICKUP',status:'planned',order:0,
   waypointId:'stop',time:'15:00',notes:'PRIVATE NOTE <img src=x onerror=1>',
   foodInventoryLinked:true,foodPosition:'after-lunch',logistics:{contact:'PRIVATE PHONE',reference:'PRIVATE REFERENCE',pickupInstructions:'=IMPORTXML("http://example.org")'},
   checklist:[{id:'c1',label:'PRIVATE TASK',done:false}],lines:[{...foodLine}],...overrides});
  const data=(overrides={})=>{
   const foodPlan=emptyFoodPlan();foodPlan.foods=[{id:'meal',name:'Meal',unitType:'pouch',startingUnits:1,gramsPerUnit:100,countInPack:true}];
   foodPlan.resupplyPlan={version:1,events:[pickup()]};
   return {name:'Resupply export',days:days.map((id,i)=>({id,date:new Date(Date.UTC(2026,6,1+i))})),points:route,logistics:{},bookings:[],packLines:[],foodPlan,...overrides};
  };
  const inspect=(value=data(),people=[],gear=[])=>auditResupplyPlan(value.foodPlan,days,route,people,gear);
  const csv=(value=data(),privateDetails=false)=>exportResupplyPlanCsv(value,privateDetails);

  test('v130 no resupply produces header-only CSV and no private document section',()=>{
   const value=data();value.foodPlan.resupplyPlan=undefined;
   assert.equal(csv(value).split('\r\n').filter(Boolean).length,1);
   assert.doesNotMatch(printableTripHtml(value,true),/Private resupply plan/);
  });

  test('v130 private CSV contains explicitly requested receipt and logistical details',()=>{
   const output=csv(data(),true);
   for(const value of ['PRIVATE PICKUP','Secret trail meal','PRIVATE PHONE','PRIVATE TASK','PRIVATE REFERENCE'])assert.ok(output.includes(value));
   assert.match(output,/Pickup/);assert.match(output,/Line/);assert.match(output,/Logistics/);
  });
  test('v130 private CSV escapes formula-starting pickup names and instructions',()=>{
   const output=csv(data(),true);
   assert.ok(output.includes("'=PRIVATE PICKUP"));
   assert.ok(output.includes("'=IMPORTXML"));
   assert.ok(!csv().includes('IMPORTXML'));
  });

  test('v130 private print resupply section contains all receipts and escaped HTML',()=>{
   const html=printableTripHtml(data(),true,{itinerary:false,resources:false,logistics:false,packing:false,resupply:true});
   assert.match(html,/Private resupply plan/);assert.match(html,/PRIVATE PICKUP/);
   assert.match(html,/Town &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
   assert.match(html,/PRIVATE TASK/);assert.match(html,/PRIVATE PHONE/);
   assert.doesNotMatch(html,/<img src=x onerror=1>|<script>alert/);
   assert.doesNotMatch(html,/Packing checklist|Campsites &amp; water sources/);
  });
  test('v130 private print can independently hide resupply section',()=>{
   const html=printableTripHtml(data(),true,{resupply:false});
   assert.doesNotMatch(html,/Private resupply plan|PRIVATE PICKUP|PRIVATE PHONE|PRIVATE TASK/);
  });

  test('v130 audit is read-only and does not materialize extra saved ledger events',()=>{
   const value=data();const before=structuredClone(value.foodPlan);
   const result=inspect(value);
   assert.equal(result.checkedPickups,1);assert.equal(result.linkedPickups,1);
   assert.deepEqual(value.foodPlan,before);
  });

  test('v130 audit surfaces missing fuel gear and duplicate container tare settings',()=>{
   const value=data();value.foodPlan.resupplyPlan.events[0].fuelInventoryLinked=true;
   value.foodPlan.resupplyPlan.events[0].lines.push({...fuelLine,fuelType:'isobutane-mix',fuelContainerType:'canister',fuelOrder:3,
    fuelLinkedGearItemId:'missing-gear',fuelCountContainerInPack:true});
   const report=inspect(value,[],[]);
   assert.ok(report.findings.some(x=>x.code==='fuel-gear-removed'));
   assert.ok(report.findings.some(x=>x.code==='fuel-tare-duplicate'));
  });

  
  test('v130 existing strict resupply validation and import data remain unchanged',()=>{
   const value=data();const plan=value.foodPlan.resupplyPlan;
   const strict=validateResupplyPlan(plan,days,route,['meal']);
   assert.deepEqual(strict,plan);
   assert.deepEqual(readFoodPlan({foodPlan:JSON.stringify(value.foodPlan)})?.resupplyPlan,undefined);
  });
}


