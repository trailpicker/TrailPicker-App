import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFuelPlan, readFuelPlan, projectFuelPlan, moveFuelEvent, orderedFuelEvents, hasFuelConsumptionEvents } from '../lib/fuel-system.ts';
import { pruneFuelPlanDays, remapFuelPlanDays } from '../lib/fuel-lifecycle.ts';
import { emptyFoodPlan, validateFoodPlan, readFoodPlan, projectFoodPlan } from '../lib/food-plan.ts';

const days=['d1','d2','d3'];
const supply=(id,n,extra={})=>({id,name:id,fuelType:'isobutane-mix',containerType:'canister',capacityGrams:230,startingGrams:n,tareGrams:100,countContainerInPack:true,...extra});
const event=(id,kind,dayId,supplyId,order,extra={})=>({id,kind,dayId,supplyId,order,...extra});
const plan=(supplies,events=[],daily=[{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}])=>({mode:'supplies',version:1,supplies,days:daily,countContentsInPack:true,reserveGrams:10,events});

test('new event schema is strictly validated and round-trips through FoodPlan',()=>{
 const f=plan([supply('a',50,{participantId:'person'})],[event('e','consume','d1','a',10,{grams:20,waypointId:'stop',time:'12:30'})],
   [{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}]);
 assert.deepEqual(validateFuelPlan(f,days,['stop'],['person']),f);
 assert.deepEqual(readFuelPlan(f),f);
 assert.throws(()=>validateFuelPlan(f,days,['wrong'],['person']),/Invalid fuel event/);
 assert.throws(()=>validateFuelPlan(f,days,['stop'],['other']),/Invalid fuel supply/);
 const food=emptyFoodPlan();food.fuelPlan={...f,supplies:[supply('a',50)],events:[{...f.events[0],waypointId:'stop'}]};
 assert.deepEqual(validateFoodPlan(food,days,[{id:'stop',kind:'resupply'}]).fuelPlan,food.fuelPlan);
 assert.deepEqual(readFoodPlan({phase7:food}).fuelPlan,food.fuelPlan);
});
test('stop resupply activates whole new supply at exact event order, only once',()=>{
 const f=plan([supply('a',40),supply('b',100,{arrivalEventId:'r'})],[
  event('before','consume','d2','b',10,{grams:20}),event('r','resupply','d2','b',20,{waypointId:'stop'}),
  event('after','consume','d2','b',30,{grams:25})],
  [{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:null},{dayId:'d3',gramsUsed:0}]);
 const original=structuredClone(f);
 const result=projectFuelPlan(validateFuelPlan(f,days,['stop']),days);
 assert.deepEqual(f,original);
 assert.equal(result.initialKnownGrams,40);
 assert.equal(result.days[1].startGrams,40);
 assert.equal(result.days[1].addedKnownGrams,100);
 assert.equal(result.eventResults[0].shortfallGrams,20);
 assert.equal(result.eventResults[1].remainingTotalGrams,140);
 assert.equal(result.eventResults[2].remainingSupplyGrams,75);
 assert.equal(result.days[1].endGrams,115);
 assert.equal(result.days[1].fulfilledGrams,25);
 assert.equal(result.totalShortfallKnownGrams,20);
});
test('event consumption never duplicates an existing daily total',()=>{
 const f=plan([supply('a',100)],[event('eat','consume','d1','a',10,{grams:30})]);
 assert.throws(()=>validateFuelPlan({...f,days:[{dayId:'d1',gramsUsed:40}]},days),/cannot both debit/);
 const good={...f,days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:10},{dayId:'d3',gramsUsed:0}]};
 assert.equal(hasFuelConsumptionEvents(good,'d1'),true);
 const r=projectFuelPlan(good,days);
 assert.equal(r.days[0].fulfilledGrams,30);
 assert.equal(r.days[1].fulfilledGrams,10);
 assert.equal(r.days[2].endGrams,60);
 assert.equal(r.totalRequestedKnownGrams,40);
});
test('preferred supply usage targets only the named supply',()=>{
 const f=plan([supply('a',10),supply('b',100)],[event('e','consume','d1','a',10,{grams:35})],
   [{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}]);
 const r=projectFuelPlan(f,days);
 assert.equal(r.days[0].fulfilledGrams,10);
 assert.equal(r.days[0].shortfallGrams,25);
 assert.equal(r.supplies.find(s=>s.id==='b').remainingGrams,100);
});
test('unknown event consumption propagates unknown balances to following days',()=>{
 const f=plan([supply('a',50)],[event('e','consume','d1','a',10,{grams:null})],
   [{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:25}]);
 const r=projectFuelPlan(f,days);
 assert.equal(r.days[0].endGrams,null);
 assert.equal(r.days[1].endGrams,null);
 assert.equal(r.days[1].shortfallGrams,null);
 assert.equal(r.hasUnknownDemand,true);
});
test('handoff changes container owner, not fuel mass or supply inventory',()=>{
 const f=plan([supply('a',45,{participantId:'p1'})],[event('give','handoff','d1','a',10,{participantId:'p2'})]);
 const r=projectFuelPlan(validateFuelPlan(f,days,[],['p1','p2']),days);
 assert.equal(r.eventResults[0].ownerId,'p2');
 assert.equal(r.eventResults[0].remainingTotalGrams,45);
 assert.equal(r.days[0].fulfilledGrams,0);
 assert.equal(r.days[0].tareMassEndGrams,100);
});
test('cannot discard non-empty canister; empty container removal stops counted tare, not Builder mass',()=>{
 const f=plan([supply('a',20)],[event('early','discard','d1','a',10),event('burn','consume','d1','a',20,{grams:20}),event('late','discard','d1','a',30)],
   [{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}]);
 const r=projectFuelPlan(f,days);
 assert.ok(r.eventResults[0].warnings.some(w=>w.includes('still contains')));
 assert.equal(r.eventResults[1].fulfilledGrams,20);
 assert.equal(r.days[0].tareMassStartGrams,100);
 assert.equal(r.days[0].tareMassEndGrams,0);
 assert.equal(r.days[0].endGrams,0);
 assert.equal(r.supplies[0].isAvailable,false);
});
test('event order is authoritative; moving event changes available inventory at consumption',()=>{
 const f=plan([supply('a',90,{arrivalEventId:'r'})],[event('r','resupply','d2','a',20),event('c','consume','d2','a',30,{grams:50})],
   [{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:null},{dayId:'d3',gramsUsed:0}]);
 assert.equal(projectFuelPlan(f,days).days[1].fulfilledGrams,50);
 const moved=moveFuelEvent(f.events,'c',-1,days);
 assert.equal(projectFuelPlan({...f,events:moved},days).days[1].fulfilledGrams,0);
 assert.equal(projectFuelPlan({...f,events:moved},days).days[1].shortfallGrams,50);
 assert.deepEqual(orderedFuelEvents(moved,days).map(e=>e.id),['c','r']);
});
test('arrival references must agree and cannot grant fuel twice',()=>{
 const f=plan([supply('a',100,{arrivalEventId:'r'})],[event('r','resupply','d2','a',10)]);
 assert.deepEqual(validateFuelPlan(f,days),f);
 assert.throws(()=>validateFuelPlan({...f,events:[]},days),/resupply event does not match/);
 assert.throws(()=>validateFuelPlan({...f,events:[...f.events,event('r2','resupply','d3','a',10)]},days),/must activate exactly one/);
 assert.throws(()=>validateFuelPlan({...f,supplies:[supply('a',100,{arrivalEventId:'r',availableDayId:'d2'})]},days),/Invalid fuel supply/);
});
test('invalid event inputs are rejected rather than disappearing from saved data',()=>{
 const base=plan([supply('a',20)]);
 const invalid=[event('a','consume','d1','a',10,{grams:-2}),event('a','resupply','d1','a',10,{grams:10}),
   event('a','consume','lost','a',10,{grams:2}),event('a','consume','d1','bad',10,{grams:2}),
   event('a','consume','d1','a',10,{grams:2,time:'99:99'}),event('a','consume','d1','a',10,{grams:2,hack:1}),
   event('a','handoff','d1','a',10,{grams:3})];
 for(const e of invalid)assert.throws(()=>validateFuelPlan({...base,events:[e]},days),/Invalid fuel event|Only fuel consumption/);
});
test('unknown supply quantity does not create a certain fuel shortfall',()=>{
 const f=plan([supply('a',null,{capacityGrams:null})],[event('u','consume','d1','a',10,{grams:12})],
  [{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}]);
 const r=projectFuelPlan(f,days);
 assert.equal(r.eventResults[0].shortfallGrams,null);
 assert.equal(r.days[0].endGrams,null);
});
test('new supply arrival increases mid-day carried peak without pretending it was there at day start',()=>{
 const f=plan([supply('a',20),supply('b',100,{arrivalEventId:'r',tareGrams:50})],[event('r','resupply','d2','b',20)]);
 const r=projectFuelPlan(f,days);
 assert.equal(r.days[1].knownStartGrams,20);
 assert.equal(r.days[1].knownEndGrams,120);
 assert.equal(r.days[1].peakCarriedFuelMassGrams,270);
 assert.equal(r.days[1].tareMassEndGrams,150);
});
test('time conflicts warn without silently reordering the ledger',()=>{
 const f=plan([supply('a',100)],[event('e1','consume','d1','a',10,{grams:10,time:'16:00'}),event('e2','consume','d1','a',20,{grams:5,time:'10:00'})],
  [{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}]);
 const r=projectFuelPlan(f,days);
 assert.equal(r.eventResults[0].eventId,'e1');
 assert.ok(r.eventResults[1].warnings.some(w=>w.includes('Clock time')));
});
test('day pruning removes orphaned event supplies and their dependent references',()=>{
 const f=plan([supply('a',20),supply('b',60,{arrivalEventId:'arrival'}),supply('c',80,{availableDayId:'d3'})],
  [event('arrival','resupply','d2','b',10),event('burn','consume','d3','b',10,{grams:12}),event('other','consume','d3','a',20,{grams:4})],
  [{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:null,preferredSupplyId:'b'}]);
 const pruned=pruneFuelPlanDays(f,new Set(['d2']));
 assert.deepEqual(pruned.supplies.map(s=>s.id),['a','c']);
 assert.deepEqual(pruned.events.map(e=>e.id),['other']);
 assert.equal(pruned.days.find(d=>d.dayId==='d3').preferredSupplyId,undefined);
 assert.deepEqual(validateFuelPlan(pruned,['d1','d3']),pruned);
});
test('import/copy remaps event days, schedule days and strips obsolete Builder gear references',()=>{
 const f=plan([supply('a',20,{linkedGearItemId:'oldGear',availableDayId:'d2'}),supply('b',80,{arrivalEventId:'arrival'})],
  [event('arrival','resupply','d2','b',10),event('eat','consume','d3','a',10,{grams:7})],
  [{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:null}]);
 const old=structuredClone(f);
 const mapped=remapFuelPlanDays(f,new Map([['d1','x1'],['d2','x2'],['d3','x3']]),true);
 assert.deepEqual(mapped.events.map(e=>e.dayId),['x2','x3']);
 assert.equal(mapped.supplies[0].availableDayId,'x2');
 assert.equal(mapped.supplies[0].linkedGearItemId,undefined);
 assert.deepEqual(f,old);
 assert.deepEqual(validateFuelPlan(mapped,['x1','x2','x3']),mapped);
});
test('complex event plan integrates with food carried mass without counting future supply at trip start',()=>{
 const food=emptyFoodPlan();food.fuelPlan=plan([supply('a',20),supply('b',80,{arrivalEventId:'r',tareGrams:40})],
  [event('r','resupply','d2','b',10),event('e','consume','d2','b',20,{grams:30})],
  [{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:null},{dayId:'d3',gramsUsed:0}]);
 assert.deepEqual(validateFoodPlan(food,days,[]).fuelPlan,food.fuelPlan);
 const r=projectFoodPlan(food,days,[],0,0);
 assert.equal(r.initialCarriedKnownGrams,120);
 assert.equal(r.days[1].fuelAddedGrams,80);
 assert.equal(r.days[1].fuelConsumedGrams,30);
});
test('converting manual total to an automatic consumption event preserves FIFO across supplies',()=>{
 const original=plan([supply('a',10),supply('b',100)],[],[{dayId:'d1',gramsUsed:35},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}]);
 const baseline=projectFuelPlan(original,days);
 const converted={...original,days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}],
   events:[event('use','consume','d1','auto',10,{grams:35})]};
 const verified=validateFuelPlan(converted,days);
 const r=projectFuelPlan(verified,days);
 assert.equal(r.days[0].fulfilledGrams,baseline.days[0].fulfilledGrams);
 assert.equal(r.days[0].endGrams,baseline.days[0].endGrams);
 assert.equal(r.supplies[0].remainingGrams,baseline.supplies[0].remainingGrams);
 assert.equal(r.supplies[1].remainingGrams,baseline.supplies[1].remainingGrams);
 assert.equal(r.totalRequestedKnownGrams,35);
 assert.equal(r.eventResults[0].remainingSupplyGrams,null);
});
test('automatic event can prioritize a supply then fall back to others',()=>{
 const f=plan([supply('a',50),supply('b',20)],[event('use','consume','d1','auto',10,{grams:30,preferredSupplyId:'b'})],
  [{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}]);
 const r=projectFuelPlan(validateFuelPlan(f,days),days);
 assert.equal(r.supplies[0].remainingGrams,40);
 assert.equal(r.supplies[1].remainingGrams,0);
 assert.equal(r.days[0].shortfallGrams,0);
 assert.throws(()=>validateFuelPlan({...f,events:[{...f.events[0],preferredSupplyId:'gone'}]},days),/Invalid fuel event/);
});
test('pruning preserves auto events, clearing preferences for removed supplies',()=>{
 const f=plan([supply('a',50),supply('b',20,{availableDayId:'d2'})],
  [event('use','consume','d3','auto',10,{grams:22,preferredSupplyId:'b'})],
  [{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:null}]);
 const trimmed=pruneFuelPlanDays(f,new Set(['d2']));
 assert.equal(trimmed.events[0].supplyId,'auto');
 assert.equal(trimmed.events[0].preferredSupplyId,undefined);
 assert.deepEqual(validateFuelPlan(trimmed,['d1','d3']),trimmed);
});
