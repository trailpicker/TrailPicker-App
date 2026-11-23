import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWaterPlan, projectWaterPlan, readWaterPlan } from '../lib/water-system.ts';
import { analyzeScheduledWaterRoute } from '../lib/water-route-plan.ts';
import { readFileSync } from 'node:fs';
const days=['d1','d2'];
const blank=()=>({startingLiters:1,countInPack:true,reserveLiters:.5,
  containers:[{id:'clean',name:'Clean bottle',kind:'clean',capacityL:3,startingLiters:1},
    {id:'dirty',name:'Dirty bottle',kind:'untreated',capacityL:3,startingLiters:0}],events:[]});
const event=(id,dayId,position,kind,liters,containerId,extras={})=>({id,dayId,position,kind,liters,containerId,...extras});
const supply={id:'tabs',name:'Manufacturer tablets',startingUnits:2,litersPerUnit:1};
test('v116 round-trip optional treatment supplies; v115 event models remain untouched',()=>{
  const plan=blank();assert.deepEqual(validateWaterPlan(plan,days),plan);
  plan.treatmentSupplies=[supply];
  plan.events=[event('raw','d1',1,'refill',3,'dirty',{sourceQuality:'untreated'}),
    event('chem','d1',2,'treat',2,'dirty',{targetContainerId:'clean',treatmentMethod:'chemical',treatmentSupplyId:'tabs'})];
  assert.deepEqual(validateWaterPlan(plan,days),plan);
  assert.deepEqual(readWaterPlan(plan),plan);
});
test('v116 treatment consumes real tablet units and limits water transfer at exhaustion',()=>{
  const plan=blank();plan.treatmentSupplies=[supply];plan.events=[
    event('fill','d1',1,'refill',3,'dirty',{sourceQuality:'untreated'}),
    event('treat1','d1',2,'treat',1.2,'dirty',{targetContainerId:'clean',treatmentMethod:'chemical',treatmentSupplyId:'tabs'}),
    event('treat2','d2',1,'treat',1,'dirty',{targetContainerId:'clean',treatmentMethod:'chemical',treatmentSupplyId:'tabs'}),
  ];
  const report=projectWaterPlan(validateWaterPlan(plan,days),days);
  assert.equal(report.eventBalances[1].fulfilledLiters,1.2);
  assert.equal(report.eventBalances[1].treatmentUnitsUsed,2);
  assert.equal(report.eventBalances[1].treatmentUnitsRemaining,0);
  assert.equal(report.eventBalances[2].fulfilledLiters,0);
  assert.equal(report.eventBalances[2].shortfallLiters,1);
  assert.equal(report.days[1].shortfallLiters,1);
  assert.equal(report.days[0].treatedLiters,1.2);
  assert.deepEqual(report.treatmentSupplyBalances,[{id:'tabs',name:'Manufacturer tablets',startingUnits:2,usedUnits:2,remainingUnits:0}]);
  assert.ok(report.eventBalances[2].warnings.some(w=>w.includes('insufficient')));
});
test('v116 partial treatment rounds tablets per event and leaves unused supply intact',()=>{
  const plan=blank();plan.treatmentSupplies=[{...supply,startingUnits:3}];plan.events=[
    event('fill','d1',1,'refill',2,'dirty',{sourceQuality:'untreated'}),
    event('one','d1',2,'treat',0.2,'dirty',{targetContainerId:'clean',treatmentMethod:'chemical',treatmentSupplyId:'tabs'}),
    event('two','d1',3,'treat',0.2,'dirty',{targetContainerId:'clean',treatmentMethod:'chemical',treatmentSupplyId:'tabs'}),
  ];
  const r=projectWaterPlan(plan,days);
  assert.equal(r.treatmentSupplyBalances[0].remainingUnits,1);
  assert.equal(r.eventBalances[1].treatmentUnitsUsed,1);
  assert.equal(r.eventBalances[2].treatmentUnitsUsed,1);
});
test('v116 chemical treatments without linked supplies remain advisory, not magically bounded',()=>{
  const p=blank();p.events=[event('fill','d1',1,'refill',1,'dirty',{sourceQuality:'untreated'}),
    event('chemical','d1',2,'treat',1,'dirty',{targetContainerId:'clean',treatmentMethod:'chemical'})];
  const out=projectWaterPlan(p,days);
  assert.equal(out.days[0].treatedLiters,1);
  assert.ok(out.days[0].warnings.some(w=>w.includes('untracked')));
  assert.deepEqual(out.treatmentSupplyBalances,[]);
});
test('v116 strict validation rejects invalid supply quantities, duplicates, unknown IDs and non-chemical references',()=>{
  const p=blank();p.treatmentSupplies=[supply,{...supply}];
  assert.throws(()=>validateWaterPlan(p,days),/Duplicate water treatment supply/);
  p.treatmentSupplies=[{...supply,startingUnits:-1}];
  assert.throws(()=>validateWaterPlan(p,days),/Invalid water treatment supply/);
  p.treatmentSupplies=[supply];
  p.events=[event('x','d1',1,'treat',.5,'dirty',{targetContainerId:'clean',treatmentMethod:'filter',treatmentSupplyId:'tabs'})];
  assert.throws(()=>validateWaterPlan(p,days),/Invalid water event transfer/);
  p.events[0].treatmentMethod='chemical';p.events[0].treatmentSupplyId='missing';
  assert.throws(()=>validateWaterPlan(p,days),/Invalid water event/);
  p.events[0].treatmentSupplyId='tabs';
  assert.equal(validateWaterPlan(p,days).events[0].treatmentSupplyId,'tabs');
});
test('v116 planned route splits only at scheduled mapped refills and uses group capacity',()=>{
  const p=blank();p.events=[event('ref','d1',1,'refill',2,'clean',{sourceQuality:'unknown',waypointId:'B'})];
  const projection=projectWaterPlan(p,days,[{id:'B',resource:{refillConfirmed:false}}]);
  const points=[{id:'A',name:'Start',kind:'trailhead'},
    {id:'B',name:'Creek',kind:'water',resource:{refillConfirmed:false,waterReliability:'seasonal'}},
    {id:'C',name:'Unscheduled stream',kind:'water',resource:{refillConfirmed:true}},
    {id:'D',name:'Camp',kind:'camp'}];
  const steps=[{fromId:'A',toId:'B',movingHours:3,distanceKm:5},
    {fromId:'B',toId:'C',movingHours:2,distanceKm:4},
    {fromId:'C',toId:'D',movingHours:3,distanceKm:6}];
  const report=analyzeScheduledWaterRoute(points,steps,p,projection,2,.6);
  assert.equal(report.intervals.length,2);
  assert.deepEqual(report.intervals.map(i=>[i.fromName,i.toName]),[['Start','Creek'],['Creek','Camp']]);
  assert.equal(report.intervals[0].requiredLiters,4.1);
  assert.equal(report.intervals[1].requiredLiters,6.5);
  assert.equal(report.intervals[0].capacityGapLiters,0);
  assert.equal(report.intervals[1].capacityGapLiters,.5);
  assert.equal(report.intervals[0].refillRequestedLiters,2);
  assert.equal(report.intervals[0].refillFulfilledLiters,2);
  assert.equal(report.intervals[0].refillSourceStatus,'scheduled-unverified');
  assert.ok(report.intervals[0].warnings.some(w=>w.includes('seasonal')));
  assert.equal(report.overCapacityIntervals,1);
});
test('v116 unknown route geometry stays unknown and missing route links are reported',()=>{
  const p=blank();p.events=[event('ref','d1',1,'refill',1,'clean',{sourceQuality:'unknown',waypointId:'elsewhere'})];
  const out=analyzeScheduledWaterRoute([{id:'A',name:'A',kind:'trailhead'},{id:'B',name:'B',kind:'camp'}],
    [{fromId:'A',toId:'B',movingHours:null,distanceKm:null}],p,projectWaterPlan(p,days),1,.6);
  assert.equal(out.unmatchedRefillEvents,1);
  assert.equal(out.intervals[0].requiredLiters,null);
  assert.equal(out.unknownIntervals,1);
});
test('v116 UI wiring keeps previous water and food integration in place',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const water=read('components/builder/WaterSystemSection.tsx');
  const route=read('components/builder/WaterPlanningSection.tsx');
  const planner=read('components/builder/FoodConsumablesPlanner.tsx');
  assert.ok(water.includes('Chemical treatment supplies'));
  assert.ok(water.includes('treatmentSupplyId'));
  assert.ok(route.includes('analyzeScheduledWaterRoute'));
  assert.ok(route.includes('Scheduled refill route assessment'));
  assert.ok(planner.includes('tripDayIds={dayIds}'));
  assert.ok(planner.includes('participantCount='));
});

