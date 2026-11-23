import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateWaterPlan,projectWaterPlan,readWaterPlan} from '../lib/water-system.ts';
import {analyzeScheduledWaterRoute} from '../lib/water-route-plan.ts';
import {adviseCleanContainerFill,simulateMissedRefill,reviewTreatmentGear,scenarioScheduledEvents} from '../lib/water-advisory.ts';
const days=['d1','d2'];
const mk=()=>({startingLiters:1,countInPack:true,reserveLiters:.5,
 containers:[{id:'a',name:'Clean bottle',kind:'clean',capacityL:3,startingLiters:1},
 {id:'b',name:'Clean pouch',kind:'clean',capacityL:2,startingLiters:0},
 {id:'raw',name:'Dirty bag',kind:'untreated',capacityL:3,startingLiters:0}],events:[]});
const e=(id,position,kind,liters,containerId,props={})=>({id,dayId:'d1',position,kind,liters,containerId,...props});
const f={id:'filter1',name:'Trail filter',remainingCapacityLiters:1.2,linkedGearItemId:'gear1'};
const stops=[{id:'start',name:'Trailhead',kind:'trailhead'},
{id:'stream',name:'Stream',kind:'water',resource:{refillConfirmed:true}},
{id:'end',name:'Camp',kind:'camp'}];
const steps=[{fromId:'start',toId:'stream',movingHours:2,distanceKm:4},
{fromId:'stream',toId:'end',movingHours:2,distanceKm:4}];

test('v117 filter data saves and reads without changing v114-v116 defaults',()=>{
 const plan=mk();assert.deepEqual(validateWaterPlan(plan,days),plan);
 plan.filters=[f];plan.events=[e('fill',1,'refill',2,'raw',{sourceQuality:'untreated'}),
 e('filter',2,'treat',1.1,'raw',{targetContainerId:'a',treatmentMethod:'filter',filterId:'filter1',treatmentGearItemId:'gear1'})];
 assert.deepEqual(validateWaterPlan(plan,days),plan);
 assert.deepEqual(readWaterPlan(plan),plan);
});
test('v117 finite filter lifetime limits fulfilled treated volume by remaining rated capacity',()=>{
 const p=mk();p.filters=[f];p.events=[e('fill',1,'refill',3,'raw',{sourceQuality:'untreated'}),
 e('first',2,'treat',1,'raw',{targetContainerId:'a',treatmentMethod:'filter',filterId:'filter1'}),
 e('second',3,'treat',1,'raw',{targetContainerId:'a',treatmentMethod:'filter',filterId:'filter1'})];
 const r=projectWaterPlan(p,days);
 assert.equal(r.eventBalances[1].fulfilledLiters,1);
 assert.equal(r.eventBalances[2].fulfilledLiters,.2);
 assert.equal(r.eventBalances[2].shortfallLiters,.8);
 assert.equal(r.eventBalances[2].filterLitersRemaining,0);
 assert.deepEqual(r.filterBalances,[{id:'filter1',name:'Trail filter',startingLiters:1.2,usedLiters:1.2,remainingLiters:0}]);
 assert.ok(r.eventBalances[2].warnings.some(w=>w.includes('insufficient')));
});
test('v117 untouched/untracked filter methods continue to work with cautionary warning',()=>{
 const p=mk();p.events=[e('fill',1,'refill',1,'raw',{sourceQuality:'untreated'}),
 e('treat',2,'treat',1,'raw',{targetContainerId:'a',treatmentMethod:'filter'})];
 const r=projectWaterPlan(p,days);
 assert.equal(r.eventBalances[1].fulfilledLiters,1);
 assert.ok(r.eventBalances[1].warnings.some(w=>w.includes('untracked')));
 assert.deepEqual(r.filterBalances,[]);
});
test('v117 zero filter capacity blocks only linked filter treatment, not unrelated events',()=>{
 const p=mk();p.filters=[{...f,remainingCapacityLiters:0}];p.events=[e('fill',1,'refill',2,'raw',{sourceQuality:'untreated'}),
 e('filter',2,'treat',1,'raw',{targetContainerId:'a',treatmentMethod:'filter',filterId:'filter1'}),
 e('drink',3,'consume',.5,'a')];
 const r=projectWaterPlan(p,days);
 assert.equal(r.eventBalances[1].fulfilledLiters,0);
 assert.equal(r.eventBalances[2].fulfilledLiters,.5);
 assert.equal(r.days[0].shortfallLiters,1);
});
test('v117 strict filter validation rejects duplicates, negative capacities, invalid IDs, and wrong methods',()=>{
 const p=mk();p.filters=[f,{...f}];assert.throws(()=>validateWaterPlan(p,days),/Duplicate water filter/);
 p.filters=[{...f,remainingCapacityLiters:-1}];assert.throws(()=>validateWaterPlan(p,days),/Invalid filter capacity/);
 p.filters=[f];p.events=[e('x',1,'treat',1,'raw',{targetContainerId:'a',treatmentMethod:'chemical',filterId:'filter1'})];
 assert.throws(()=>validateWaterPlan(p,days),/Invalid water event transfer/);
 p.events[0].treatmentMethod='filter';p.events[0].filterId='missing';
 assert.throws(()=>validateWaterPlan(p,days),/Invalid water event/);
 p.events[0].filterId='filter1';assert.equal(validateWaterPlan(p,days).events[0].filterId,'filter1');
 p.events[0].kind='refill';assert.throws(()=>validateWaterPlan(p,days));
});
test('v117 clean container fill advice excludes untreated storage and respects existing water',()=>{
 const c=mk().containers;
 const r=adviseCleanContainerFill(c,4,'starting');
 assert.equal(r.cleanCapacityLiters,5);
 assert.equal(r.startingCleanLiters,1);
 assert.equal(r.suggestedAddLiters,3);
 assert.equal(r.unmetLiters,0);
 assert.equal(r.steps.reduce((n,s)=>n+s.addLiters,0),3);
 assert.ok(r.steps.every(s=>s.containerId!=='raw'));
 assert.equal(r.steps.filter(s=>s.containerId==='raw').length,0);
});
test('v117 loadout notes clean storage shortage even if dirty containers make total capacity appear enough',()=>{
 const advice=adviseCleanContainerFill(mk().containers,6.5,'empty');
 assert.equal(advice.cleanCapacityLiters,5);
 assert.equal(advice.unmetLiters,1.5);
 assert.equal(advice.suggestedAddLiters,5);
 assert.equal(advice.additionalNeededLiters,6.5);
});
test('v117 refill scenarios remove all events from chosen waypoint without changing saved data',()=>{
 const p=mk();p.events=[e('ref1',1,'refill',1,'a',{waypointId:'stream',sourceQuality:'unknown'}),
 e('ref2',2,'refill',1,'b',{waypointId:'stream',sourceQuality:'unknown'}),
 e('drink',3,'consume',2,'a')];
 const saved=JSON.stringify(p);
 const missed=simulateMissedRefill(p,'stream');
 assert.deepEqual(missed.events.map(x=>x.id),['drink']);
 assert.equal(JSON.stringify(p),saved);
 assert.equal(projectWaterPlan(p,days).totalShortfallLiters,0);
 assert.equal(projectWaterPlan(missed,days).totalShortfallLiters,1);
 assert.deepEqual(scenarioScheduledEvents(p,{demandMultiplier:1.25,missedSourceId:'stream'}),missed.events);
});
test('v117 higher what-if multiplier changes route estimates, not inventory consumption',()=>{
 const p=mk();p.events=[e('r',1,'refill',1,'a',{waypointId:'stream',sourceQuality:'unknown'})];
 const proj=projectWaterPlan(p,days,stops);
 const baseline=analyzeScheduledWaterRoute(stops,steps,p,proj,2,1);
 const higher=analyzeScheduledWaterRoute(stops,steps,p,proj,2,2.5);
 assert.deepEqual(baseline.intervals.map(x=>x.requiredLiters),[4.5,4.5]);
 assert.deepEqual(higher.intervals.map(x=>x.requiredLiters),[10.5,10.5]);
 assert.equal(proj.days[0].usedLiters,0);
});
test('v117 equipment advisory flags missing gear and mismatched filter links but not unproven suitability',()=>{
 const p=mk();p.filters=[f];p.events=[e('t1',1,'treat',1,'raw',{targetContainerId:'a',treatmentMethod:'filter',filterId:'filter1',treatmentGearItemId:'other'})];
 let issues=reviewTreatmentGear(p,[{id:'gear1',name:'Filter',quantity:1},{id:'other',name:'Other',quantity:1}]);
 assert.ok(issues.some(i=>i.message.includes('different Builder gear')));
 p.events[0].treatmentGearItemId='gear1';
 assert.deepEqual(reviewTreatmentGear(p,[{id:'gear1',name:'Filter',quantity:1}]),[]);
 issues=reviewTreatmentGear(p,[{id:'gear1',name:'Filter',quantity:0}]);
 assert.ok(issues.some(i=>i.message.includes('zero quantity')));
});
test('v117 UI includes filter editing and read-only scenario controls',()=>{
 const file=rel=>readFileSync(new URL('../'+rel,import.meta.url),'utf8');
 const ui=file('components/builder/WaterSystemSection.tsx');
 const route=file('components/builder/WaterPlanningSection.tsx');
 assert.match(ui,/Water filter lifetime/);
 assert.match(ui,/filterId/);
 assert.match(route,/What-if water scenarios/);
 assert.match(route,/adviseCleanContainerFill/);
 assert.match(route,/simulateMissedRefill/);
});

