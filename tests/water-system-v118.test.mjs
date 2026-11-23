import test from 'node:test';
import assert from 'node:assert/strict';
import {validateWaterPlan,projectWaterPlan} from '../lib/water-system.ts';
import {summarizeMealWater} from '../lib/water-meals.ts';
import {auditWaterItinerary,alignWaterEventsToItinerary} from '../lib/water-itinerary.ts';
import {estimateWaterDemand} from '../lib/water-demand.ts';
import {validateFoodPlan,emptyFoodPlan,readFoodPlan} from '../lib/food-plan.ts';

const route=[{id:'a',name:'Start',kind:'trailhead',dayId:'d1'},{id:'b',name:'Creek',kind:'water',dayId:'d1'},
 {id:'c',name:'Camp',kind:'camp',dayId:'d1'},{id:'d',name:'Morning',kind:'camp',dayId:'d2'}];
const mk=()=>({startingLiters:2,countInPack:true,reserveLiters:0,
 containers:[{id:'bottle',name:'Bottle',capacityL:5,startingLiters:2,kind:'clean'}],events:[]});
const ev=(id,position,waypointId,kind='consume')=>({id,dayId:'d1',position,waypointId,kind,liters:0.5,containerId:'bottle',
 ...(kind==='refill'?{sourceQuality:'verified-potable'}:{purpose:'cooking'})});

test('linked event alignment preserves unlinked slot and within-stop order, and is idempotent',()=>{
 const plan=mk();plan.events=[ev('creek',10,'b'),ev('free',20,undefined),ev('start1',30,'a'),ev('start2',40,'a'),ev('camp',50,'c')];
 const audit=auditWaterItinerary(plan,['d1'],route);assert.equal(audit.anchoredEvents,4);
 assert.equal(audit.reorderedCount,3);
 const aligned=alignWaterEventsToItinerary(plan,['d1'],route);
 assert.deepEqual([...aligned.events].sort((a,b)=>a.position-b.position).map(e=>e.id),['start1','free','start2','creek','camp']);
 assert.deepEqual(plan.events.map(e=>e.position),[10,20,30,40,50]);
 assert.equal(auditWaterItinerary(aligned,['d1'],route).reorderedCount,0);
 assert.strictEqual(alignWaterEventsToItinerary(aligned,['d1'],route),aligned);
});
test('audit detects deleted, wrong-day and wrong-kind source anchors without inventing itinerary stops',()=>{
 const plan=mk();plan.events=[ev('missing',1,'gone'),ev('wrongday',2,'d'),ev('nonwater',3,'c','refill')];
 const audit=auditWaterItinerary(plan,['d1','d2'],route);
 assert.equal(audit.warnings.some(w=>w.includes('missing itinerary')),true);
 assert.equal(audit.warnings.some(w=>w.includes('another day')),true);
 assert.equal(audit.warnings.some(w=>w.includes('not a water source')),true);
 assert.deepEqual(alignWaterEventsToItinerary(plan,['d1','d2'],route),plan);
});
test('cross-day link is rejected by strict validation; valid non-refill stop link saves',()=>{
 const p=mk();p.events=[ev('a1',1,'a')];assert.deepEqual(validateWaterPlan(p,['d1'],route),p);
 p.events=[ev('wrongday',1,'d')];assert.throws(()=>validateWaterPlan(p,['d1','d2'],route),/Invalid water event transfer/);
});

function food(){const base=emptyFoodPlan();base.mealParticipants=[{id:'p1',name:'Hiker 1'},{id:'p2',name:'Hiker 2'}];
 base.mealEvents=[{id:'m1',dayId:'d1',slot:'dinner',label:'Oats',notes:'',audience:'group',serves:2,portionMode:'per-person',heated:true,requirements:['water'],scenarioId:'default',waterLiters:0.4},
 {id:'m2',dayId:'d1',slot:'breakfast',label:'Coffee',notes:'',audience:'group',serves:2,portionMode:'total',heated:true,requirements:['water'],scenarioId:'default',waterLiters:0.5},
 {id:'m3',dayId:'d2',slot:'dinner',label:'Unknown',notes:'',audience:'group',serves:2,portionMode:'total',heated:true,requirements:['water'],scenarioId:'default'},
 {id:'alternative',dayId:'d1',slot:'dinner',label:'Alternative',notes:'',audience:'group',serves:2,portionMode:'total',heated:true,requirements:['water'],scenarioId:'alternative',waterLiters:9}];
 base.mealScenarios=[{id:'alternative',name:'Alt menu'}];return base;}
test('meal water follows active scenario, quantity mode and roster; reports missing quantities',()=>{
 const plan=food(),water=mk();water.events=[ev('cook',1,undefined)];water.events[0].liters=0.75;
 const projection=projectWaterPlan(water,['d1','d2']);plan.water=water;
 const report=summarizeMealWater(plan,projection,['d1','d2']);
 assert.equal(report.days[0].plannedLiters,1.3);assert.equal(report.days[0].scheduledLiters,0.75);
 assert.equal(report.days[0].fulfilledLiters,0.75);assert.equal(report.days[0].unscheduledLiters,0.55);
 assert.equal(report.days[1].unquantifiedMeals,1);assert.equal(report.unquantifiedTotal,1);
 plan.activeMealScenarioId='alternative';
 assert.equal(summarizeMealWater(plan,projection,['d1','d2']).days[0].plannedLiters,9);
 assert.equal(plan.water.events[0].liters,0.75); // no automatic ledger debit
});
test('water quantity validator supports optional waterLiters, rejects invalid values and round trips',()=>{
 const f=food();const valid=validateFoodPlan(f,['d1','d2'],route);
 assert.equal(valid.mealEvents[0].waterLiters,0.4);
 assert.equal(readFoodPlan({phase7:f}).mealEvents[0].waterLiters,0.4);
 f.mealEvents[0].waterLiters=-2;assert.throws(()=>validateFoodPlan(f,['d1','d2'],route),/Invalid meal event/);
 f.mealEvents[0].waterLiters=Infinity;assert.throws(()=>validateFoodPlan(f,['d1','d2'],route),/Invalid meal event/);
 f.mealEvents[0].waterLiters=undefined;
 assert.doesNotThrow(()=>validateFoodPlan(f,['d1','d2'],route));
});
test('explicit meal quantities replace generic cooking allowance in daily demand only, without changing stock',()=>{
 const plan=mk();plan.demand={campLPerPersonDay:0.2,cookingLPerPersonDay:0.5};
 const projection=projectWaterPlan(plan,['d1','d2']);
 const dayInputs=[{id:'d1',durationMinutes:120},{id:'d2',durationMinutes:120}];
 const base=estimateWaterDemand(dayInputs,plan,projection,2,0.5);
 const edited=estimateWaterDemand(dayInputs,plan,projection,2,0.5,new Map([['d1',0.8]]));
 assert.equal(base.days[0].estimatedLiters,3.4);assert.equal(edited.days[0].estimatedLiters,3.2);
 assert.equal(edited.days[1].estimatedLiters,3.4);
 assert.equal(projection.days[0].endLiters,2);
});

test('water source balances reflect the LAST event linked to a stop in ledger order',async()=>{
 const {summarizeWaterStopBalances}=await import('../lib/water-itinerary.ts');
 const plan=mk();plan.events=[ev('drink',10,'a'),ev('refill',20,'b','refill'),ev('drink2',30,'b')];
 const projection=projectWaterPlan(plan,['d1']);
 const report=summarizeWaterStopBalances(plan,projection);
 assert.equal(report.find(s=>s.stopId==='a').cleanAfterLiters,1.5);
 assert.equal(report.find(s=>s.stopId==='b').eventCount,2);
 assert.equal(report.find(s=>s.stopId==='b').cleanAfterLiters,1.5);
 assert.equal(report.find(s=>s.stopId==='b').lastEventId,'drink2');
});

test('meal-water scheduling is explicit, uses clean storage and is idempotent',async()=>{
 const {scheduleUnallocatedMealWater}=await import('../lib/water-meals.ts');
 const foodPlan=food(),water=mk();foodPlan.water=water;
 const projection=projectWaterPlan(water,['d1','d2']);let id=0;
 const result=scheduleUnallocatedMealWater(foodPlan,projection,['d1','d2'],()=>`new${++id}`);
 assert.equal(result.water.events.length,1);
 assert.equal(result.water.events[0].purpose,'cooking');
 assert.equal(result.water.events[0].liters,1.3);
 assert.equal(result.water.events[0].containerId,'bottle');
 assert.equal(foodPlan.water.events.length,0);
 const again=scheduleUnallocatedMealWater(result,projectWaterPlan(result.water,['d1','d2']),['d1','d2'],()=>`new${++id}`);
 assert.strictEqual(again,result);
 assert.equal(projectWaterPlan(result.water,['d1','d2']).days[0].usedLiters,1.3);
});
test('meal-water scheduling refuses unknown storage and never creates a refill',async()=>{
 const {scheduleUnallocatedMealWater}=await import('../lib/water-meals.ts');
 const f=food();f.water=mk();f.water.containers[0].kind='untreated';
 assert.throws(()=>scheduleUnallocatedMealWater(f,projectWaterPlan(f.water,['d1']),['d1'],()=>''),/clean-water/);
});

