import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { projectWaterPlan } from '../lib/water-system.ts';
import { estimateWaterDemand } from '../lib/water-demand.ts';
import { auditWaterItinerary, alignWaterEventsToItinerary } from '../lib/water-itinerary.ts';

const read=async file=>readFile(new URL(`../components/builder/${file}`,import.meta.url),'utf8');

test('v143 Water has four distinct plan groups, not nine loose panels',async()=>{
  const ui=await read('WaterSystemSection.tsx');
  for(const name of ['Overview','Carrying &amp; treatment','Water requirements','Water schedule'])
    assert.ok(ui.includes(name),`Missing ${name}`);
  for(const name of ['Daily water balance','Consumption attribution','Align linked event order'])
    assert.ok(!ui.includes(name),`Old panel still in Water editor: ${name}`);
  assert.ok(ui.includes('Treatment equipment'));
  assert.ok(ui.includes('Additional event types'));
  assert.ok(ui.includes('if(kind==="consume"&&!clean)return'));
  assert.ok(ui.includes('disabled={!displayDay||!containers.some(c=>c.kind==="clean")}'));
  assert.ok(ui.includes('Scheduled water events on selected day'));
});

test('v143 daily balances and attribution appear in Forecast, not duplicated in Plan',async()=>{
  const planner=await read('FoodConsumablesPlanner.tsx');
  const result=await read('WaterForecastSection.tsx');
  assert.ok(planner.includes('WaterForecastSection water={unified.water}'));
  assert.ok(planner.includes('WaterPlanningSection buildId={trip.id}'));
  assert.ok(planner.indexOf('<WaterForecastSection')>planner.indexOf('Consumption forecast'));
  assert.ok(result.includes('Daily water balance'));
  assert.ok(result.includes('Consumption by participant'));
  assert.ok(!planner.includes('Route carry estimates'));
});

test('v143 Water Schedule offers mapped stop refill shortcuts and automatic ordering',async()=>{
  const ui=await read('WaterSystemSection.tsx');
  assert.ok(ui.includes('Plan refill'));
  assert.ok(ui.includes('stop.resource?.refillConfirmed'));
  assert.ok(ui.includes('onChange(alignWaterEventsToItinerary(plan,dayIds,points))'));
  assert.ok(ui.includes('const commit=(next:WaterPlan)=>onChange(alignWaterEventsToItinerary(next,dayIds,points))'));
  assert.ok(!ui.includes('Align linked event order ('));
});

test('water event projection and water demand estimation remain separate and do not claim zero demand for missing route duration',()=>{
  const plan={startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'b',name:'Bottle',kind:'clean',capacityL:2,startingLiters:1}],events:[]};
  const projected=projectWaterPlan(plan,['d1','d2']);
  const estimated=estimateWaterDemand([{id:'d1',durationMinutes:null},{id:'d2',durationMinutes:120}],plan,projected,2,0.6);
  assert.equal(projected.totalShortfallLiters,0);
  assert.equal(estimated.unknownDays,1);
  assert.equal(estimated.days[0].estimatedLiters,null);
  assert.equal(estimated.days[1].estimatedLiters,2.4);
});

test('automatic itinerary alignment reorders only mapped slots; reapplication is idempotent',()=>{
  const route=[{id:'a',name:'Start',dayId:'d1',kind:'trailhead'},{id:'b',name:'Creek',dayId:'d1',kind:'water'}];
  const mk=(id,position,waypointId)=>({id,dayId:'d1',position,kind:'consume',liters:.1,containerId:'bottle',...(waypointId?{waypointId}:{})});
  const plan={startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:2,startingLiters:1}],events:[mk('b',10,'b'),mk('unmapped',20),mk('a',30,'a')]};
  assert.ok(auditWaterItinerary(plan,['d1'],route).reorderedCount>0);
  const aligned=alignWaterEventsToItinerary(plan,['d1'],route);
  assert.deepEqual([...aligned.events].sort((a,b)=>a.position-b.position).map(event=>event.id),['a','unmapped','b']);
  assert.equal(auditWaterItinerary(aligned,['d1'],route).reorderedCount,0);
  assert.strictEqual(alignWaterEventsToItinerary(aligned,['d1'],route),aligned);
});
