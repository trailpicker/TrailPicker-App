import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateWaterPlan, readWaterPlan, projectWaterPlan,
} from '../lib/water-system.ts';

const days=['d1','d2','d3'];
const route=[{id:'stream',kind:'water',dayId:'d2'}];
const container=(id,kind,capacityL,startingLiters=0)=>({id,name:id,kind,capacityL,startingLiters});
const water=()=>({startingLiters:2,countInPack:true,reserveLiters:0.5,
  containers:[container('bottle','clean',3,2),container('dirty','untreated',2,0)],events:[]});
const ev=(id,dayId,position,kind,liters,containerId,extra={})=>({id,dayId,position,kind,liters,containerId,...extra});
test('chronological refill, treatment, consumption, transfer and discard track clean and untreated separately',()=>{
  const plan=water();
  plan.events=[
    ev('1','d1',10,'consume',0.75,'bottle',{purpose:'drinking'}),
    ev('2','d2',10,'refill',1.5,'dirty',{sourceQuality:'untreated',waypointId:'stream'}),
    ev('3','d2',20,'treat',1.25,'dirty',{targetContainerId:'bottle'}),
    ev('4','d2',30,'consume',1,'bottle',{purpose:'cooking'}),
    ev('5','d3',10,'discard',0.25,'dirty'),
  ];
  const validated=validateWaterPlan(plan,days,route);
  assert.deepEqual(readWaterPlan(validated),validated);
  const out=projectWaterPlan(validated,days);
  assert.equal(out.days[0].cleanEndLiters,1.25);
  assert.equal(out.days[1].refilledLiters,1.5);
  assert.equal(out.days[1].treatedLiters,1.25);
  assert.equal(out.days[1].cleanEndLiters,1.5);
  assert.equal(out.days[1].untreatedEndLiters,0.25);
  assert.equal(out.days[2].endLiters,1.5);
  assert.equal(out.totalShortfallLiters,0);
  assert.ok(out.days[1].warnings.some(w=>w.includes('verify source')));
});
test('simulation honors tank capacity and reports shortage without creating water',()=>{
  const p=water();p.events=[
    ev('fill','d1',1,'refill',2,'bottle',{sourceQuality:'unknown'}),
    ev('drink','d1',2,'consume',5,'bottle',{purpose:'drinking'}),
  ];
  const out=projectWaterPlan(validateWaterPlan(p,days),days);
  assert.equal(out.days[0].refilledLiters,1);
  assert.equal(out.days[0].overflowLiters,1);
  assert.equal(out.days[0].usedLiters,3);
  assert.equal(out.days[0].shortfallLiters,2);
  assert.equal(out.totalShortfallLiters,2);
  assert.equal(out.days[0].endLiters,0);
  assert.equal(out.days[0].reserveGapLiters,0.5);
});
test('event position controls depletion and changing order changes the outcome',()=>{
  const p=water();p.containers=[container('bottle','clean',2,0)];p.startingLiters=0;
  p.events=[ev('a','d1',20,'refill',1,'bottle',{sourceQuality:'verified-potable'}),ev('b','d1',10,'consume',1,'bottle',{purpose:'drinking'})];
  const first=projectWaterPlan(validateWaterPlan(p,days),days).days[0];
  assert.equal(first.shortfallLiters,1);assert.equal(first.endLiters,1);
  p.events[0].position=1;
  const next=projectWaterPlan(validateWaterPlan(p,days),days).days[0];
  assert.equal(next.shortfallLiters,0);assert.equal(next.endLiters,0);
});
test('invalid references and impossible water status changes are rejected',()=>{
  const p=water();
  p.events=[ev('a','d2',10,'refill',0.5,'dirty',{sourceQuality:'untreated',waypointId:'lost'})];
  assert.throws(()=>validateWaterPlan(p,days,route),/Invalid water event/);
  p.events[0].waypointId='stream';p.events[0].dayId='d1';
  assert.throws(()=>validateWaterPlan(p,days,route),/Invalid water event transfer/);
  p.events[0].dayId='d2';p.events[0].sourceQuality='verified-potable';
  assert.throws(()=>validateWaterPlan(p,days,route),/Invalid water event transfer/);
  p.events=[ev('bad','d1',10,'consume',1,'dirty')];
  assert.throws(()=>validateWaterPlan(p,days,route),/Invalid water event transfer/);
  p.events=[ev('bad','d1',10,'treat',1,'bottle',{targetContainerId:'dirty'})];
  assert.throws(()=>validateWaterPlan(p,days,route),/Invalid water event transfer/);
});
test('strict model rejects duplicate IDs, overfull starts, unknown fields, participants and too many containers',()=>{
  const p=water();p.containers[1].id='bottle';assert.throws(()=>validateWaterPlan(p,days),/Duplicate water container/);
  p.containers[1].id='dirty';p.containers[0].startingLiters=5;
  assert.throws(()=>validateWaterPlan(p,days),/Invalid water container/);
  p.containers[0].startingLiters=2;p.events=[ev('use','d1',1,'consume',1,'bottle',{participantId:'missing'})];
  assert.throws(()=>validateWaterPlan(p,days),/Invalid water event/);
  assert.equal(validateWaterPlan(p,days,[],['missing']).events[0].participantId,'missing');
  p.events[0].script='bad';assert.throws(()=>validateWaterPlan(p,days,[],['missing']),/Invalid water event/);
});

test('unavailable and seasonal route sources trigger warnings, even when linked to event',()=>{
  const p=water();p.events=[ev('x','d2',1,'refill',1,'dirty',{sourceQuality:'untreated',waypointId:'stream'})];
  const unavailable=projectWaterPlan(p,days,[{id:'stream',resource:{waterReliability:'unavailable',refillConfirmed:true}}]);
  assert.ok(unavailable.days[1].warnings.some(w=>w.includes('marked unavailable')));
  const seasonal=projectWaterPlan(p,days,[{id:'stream',resource:{waterReliability:'seasonal',refillConfirmed:false}}]);
  assert.ok(seasonal.days[1].warnings.some(w=>w.includes('seasonal')));
  assert.ok(seasonal.days[1].warnings.some(w=>w.includes('not confirmed')));
});
test('within-day peak reflects refill before later consumption',()=>{
  const p=water();p.events=[ev('a','d1',1,'refill',1,'bottle',{sourceQuality:'unknown'}),ev('b','d1',2,'consume',1.5,'bottle',{purpose:'drinking'})];
  assert.equal(projectWaterPlan(p,days).days[0].peakLiters,3);
  assert.equal(projectWaterPlan(p,days).days[0].endLiters,1.5);
});
test('integration links advanced water to private plan, carried mass, trip day edits and import/clone',async()=>{
  const fs=await import('node:fs');
  const read=path=>fs.readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
  const food=read('lib/food-plan.ts');const importer=read('app/build/actions.ts');
  const trip=read('lib/trip-planner-actions.ts');const planner=read('components/builder/FoodConsumablesPlanner.tsx');
  for(const token of ['readWaterPlan','validateWaterPlan','projectWaterPlan','waterPeakLiters'])assert.ok(food.includes(token),token);
  assert.ok(importer.includes('phase7.water.events'));
  assert.ok(trip.includes('oldWater.events'));
  assert.ok(planner.includes('WaterSystemSection'));
  assert.ok(planner.includes('detailedWater={unified.water}'), 'route forecast must use combined water transactions');
  assert.ok(planner.includes('materializeResupplyLedgers'), 'private inventory projects linked resupply');
});

