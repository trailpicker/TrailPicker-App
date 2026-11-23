import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWaterPlan, projectWaterPlan, readWaterPlan } from '../lib/water-system.ts';
import { estimateWaterDemand } from '../lib/water-demand.ts';
import { readFileSync } from 'node:fs';

const days=['d1','d2'];
const c=(id,kind,capacityL,startingLiters=0)=>({id,name:id,kind,capacityL,startingLiters});
const make=()=>({startingLiters:1,countInPack:true,reserveLiters:.5,
  containers:[c('clean','clean',3,1),c('raw','untreated',3,0)],events:[]});
const event=(id,dayId,position,kind,liters,containerId,extra={})=>({id,dayId,position,kind,liters,containerId,...extra});

test('v115 treatment details round-trip without altering v114 records',()=>{
  const plan=make();plan.events=[
    event('get','d1',1,'refill',1,'raw',{sourceQuality:'untreated'}),
    event('treat','d1',2,'treat',1,'raw',{targetContainerId:'clean',treatmentMethod:'filter',treatmentGearItemId:'gear-7',treatmentWaitMinutes:10}),
  ];
  plan.demand={campLPerPersonDay:0.3,cookingLPerPersonDay:0.5};
  assert.deepEqual(validateWaterPlan(plan,days),plan);
  assert.deepEqual(readWaterPlan(plan),plan);
  const old=make();old.events=[event('treat','d1',1,'treat',0.5,'raw',{targetContainerId:'clean'})];
  assert.deepEqual(validateWaterPlan(old,days),old);
  const out=projectWaterPlan(old,days);
  assert.ok(out.days[0].warnings.some(w=>w.includes('method not specified')));
});

test('v115 treatment validation rejects nonsensical metadata and unknown attributes',()=>{
  const plan=make();plan.events=[event('t','d1',1,'treat',1,'raw',{targetContainerId:'clean',treatmentMethod:'laser'})];
  assert.throws(()=>validateWaterPlan(plan,days),/Invalid water event/);
  plan.events[0].treatmentMethod='filter';plan.events[0].treatmentWaitMinutes=1441;
  assert.throws(()=>validateWaterPlan(plan,days),/Invalid water event/);
  plan.events[0].treatmentWaitMinutes=20;plan.events[0].treatmentGearItemId='g';
  assert.equal(validateWaterPlan(plan,days).events[0].treatmentMethod,'filter');
  plan.events[0].treatmentMethod=undefined;
  assert.throws(()=>validateWaterPlan(plan,days),/Invalid water event transfer/);
  delete plan.events[0].treatmentGearItemId;delete plan.events[0].treatmentMethod;
  plan.demand={campLPerPersonDay:-1,cookingLPerPersonDay:1};
  assert.throws(()=>validateWaterPlan(plan,days),/Invalid water demand/);
});

test('v115 event trace records requested versus fulfilled, clean and raw balances, overflow, and participant attribution',()=>{
  const plan=make();plan.events=[
    event('drink','d1',1,'consume',.6,'clean',{purpose:'drinking',participantId:'personA'}),
    event('water','d1',2,'refill',5,'raw',{sourceQuality:'untreated'}),
    event('make','d1',3,'treat',2,'raw',{targetContainerId:'clean',treatmentMethod:'chemical'}),
    event('share','d2',1,'consume',3,'clean',{purpose:'cooking'}),
  ];
  const out=projectWaterPlan(validateWaterPlan(plan,days,[],['personA']),days);
  assert.equal(out.eventBalances.length,4);
  assert.deepEqual(out.eventBalances.map(e=>e.id),['drink','water','make','share']);
  assert.equal(out.eventBalances[0].fulfilledLiters,.6);
  assert.equal(out.eventBalances[0].cleanAfterLiters,.4);
  assert.equal(out.eventBalances[1].fulfilledLiters,3);
  assert.equal(out.eventBalances[1].overflowLiters,2);
  assert.equal(out.eventBalances[2].cleanAfterLiters,2.4);
  assert.equal(out.eventBalances[2].untreatedAfterLiters,1);
  assert.equal(out.eventBalances[3].fulfilledLiters,2.4);
  assert.equal(out.eventBalances[3].shortfallLiters,.6);
  assert.equal(out.totalShortfallLiters,.6);
  assert.deepEqual(out.consumedByParticipant,[{participantId:'personA',liters:.6}]);
  assert.equal(out.unattributedConsumptionLiters,2.4);
  assert.ok(out.eventBalances[2].warnings.some(w=>w.includes('Chemical-treatment')));
});

test('v115 demand estimates count real trip duration and participants without modifying inventory',()=>{
  const plan=make();plan.demand={campLPerPersonDay:.25,cookingLPerPersonDay:.5};
  plan.events=[event('a','d1',1,'consume',1.2,'clean',{participantId:'p'})];
  const validated=validateWaterPlan(plan,days,[],['p']);
  const projection=projectWaterPlan(validated,days);
  const report=estimateWaterDemand([{id:'d1',durationMinutes:240},{id:'d2',durationMinutes:null}],validated,projection,2,.6);
  assert.equal(report.days[0].estimatedLiters,6.3);
  assert.equal(report.days[0].scheduledLiters,1.2);
  assert.equal(report.days[0].fulfilledLiters,1);
  assert.equal(report.days[0].differenceLiters,5.1);
  assert.equal(report.days[1].estimatedLiters,null);
  assert.equal(report.unknownDays,1);
  assert.equal(report.shortageDays,1);
  assert.equal(projection.days[0].endLiters,0);
});

test('v115 route and UI present scheduled refills separately from confirmed potential sources',()=>{
  const src=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const route=src('components/builder/WaterPlanningSection.tsx');
  const planner=src('components/builder/FoodConsumablesPlanner.tsx');
  const water=src('components/builder/WaterSystemSection.tsx');
  assert.ok(route.includes('scheduledWaterStops'));
  assert.ok(route.includes('hypothetical'));
  assert.ok(planner.includes('rateLph={readPrivateResources'));
  assert.ok(water.includes('estimateWaterDemand'));
  assert.ok(water.includes('treatmentMethod'));
  assert.ok(water.includes('moveEvent'));
  // v143 moved participant attribution out of Plan and into Forecast.
  const forecast=src('components/builder/WaterForecastSection.tsx');
  assert.ok(forecast.includes('Consumption by participant'));
});

