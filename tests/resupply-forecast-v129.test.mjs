import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFoodPlan,projectFoodPlan,validateFoodPlan,readFoodPlan} from '../lib/food-plan.ts';
import {analyzeResupplyForecast,simulateResupplyScenario,compareResupplyScenario} from '../lib/resupply-forecast.ts';
import {emptyResupplyPlan,validateResupplyPlan,readResupplyPlan,resupplyPlanIssues,remapResupplyPlanDays,pruneResupplyPlanDays} from '../lib/resupply-plan.ts';
import {materializeResupplyLedgers} from '../lib/resupply-ledger.ts';

const days=['d1','d2','d3','d4'];
const route=[{id:'town',kind:'resupply',dayId:'d2',name:'Town'}];
const foodItem={id:'pouch',name:'Pouch',startingUnits:1,gramsPerUnit:100,countInPack:true,unitType:'pouch'};
const meal=(id,dayId,slot,units)=>({
  event:{id,dayId,slot,label:id,notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'},
  entry:{id:`entry-${id}`,eventId:id,dayId,slot,foodId:'pouch',units}
});
const foodLine={id:'foodline',category:'food',description:'Meal pouch',unit:'units',quantity:4,foodId:'pouch'};
const waterLine={id:'waterline',category:'water',description:'Clean water',unit:'L',quantity:1,
  waterContainerId:'clean',waterSourceQuality:'verified-potable',waterPosition:10};
const fuelLine={id:'fuelline',category:'fuel',description:'Full canister',unit:'g',quantity:100,
  fuelType:'isobutane-mix',fuelContainerType:'canister',fuelCapacityGrams:100,fuelTareGrams:50,
  fuelCountContainerInPack:true,fuelOrder:10};
const water=()=>({startingLiters:1,countInPack:true,reserveLiters:0,
  containers:[{id:'clean',name:'Clean water',kind:'clean',capacityL:3,startingLiters:1}],
  events:[{id:'drink',dayId:'d3',position:2,kind:'consume',containerId:'clean',liters:1.5}]});
const fuel=()=>({mode:'supplies',version:1,supplies:[{id:'starter',name:'Starter',fuelType:'isobutane-mix',containerType:'canister',capacityGrams:5,startingGrams:5,tareGrams:10,countContainerInPack:true}],
  days:days.map(dayId=>({dayId,gramsUsed:dayId==='d3'?null:0})),reserveGrams:0,countContentsInPack:true,
  events:[{id:'cook',dayId:'d3',order:3,kind:'consume',supplyId:'auto',grams:50}]});
const pickup=(overrides={})=>({id:'pickup',name:'Town pickup',dayId:'d2',order:0,status:'planned',notes:'',waypointId:'town',
  foodInventoryLinked:true,foodPosition:'after-lunch',lines:[{...foodLine}],...overrides});
const state=(overrides={})=>{
  const fp=emptyFoodPlan();fp.foods=[{...foodItem}];
  const meals=[meal('breakfast','d1','breakfast',1),meal('dinner','d2','dinner',1),meal('next','d3','lunch',3)];
  fp.mealEvents=meals.map(x=>x.event);fp.meals=meals.map(x=>x.entry);
  fp.resupplyPlan={version:1,events:[pickup()]};
  return Object.assign(fp,overrides);
};
const scenarios={
  missed:{id:'s1',name:'Missed',kind:'missed',eventId:'pickup'},
  delayed:{id:'s2',name:'Delayed',kind:'delay',eventId:'pickup',delayDays:1},
  partial:{id:'s3',name:'Quarter',kind:'partial',eventId:'pickup',receiptPercent:25},
  upfront:{id:'s4',name:'All food upfront',kind:'upfront-food'},
};
const forecast=fp=>analyzeResupplyForecast(fp,days,route,500,0);
const compare=(fp,s)=>compareResupplyScenario(fp,s,days,route,500,0);

 test('v129 baseline groups days into pickup-delimited segments and identifies known end balances',()=>{
  const out=forecast(state());
  assert.deepEqual(out.segments.map(s=>[s.startDay,s.endDay,s.pickupIds.length]),[[1,2,1],[3,4,0]]);
  assert.equal(out.days[1].foodEndKnownGrams,300);
  assert.equal(out.days[2].foodEndKnownGrams,0);
  assert.equal(out.daysWithKnownShortage,0);
  assert.equal(out.daysWithUncertainty,0);
 });
 test('v129 missing a food pickup creates shortages instead of fictional inventory',()=>{
  const fp=state();const before=structuredClone(fp);
  const result=compare(fp,scenarios.missed);
  assert.equal(result.baseline.totalFoodShortfallUnits,0);
  assert.equal(result.alternative.totalFoodShortfallUnits,4);
  assert.equal(result.alternative.daysWithKnownShortage,2);
  assert.deepEqual(fp,before);
 });
 test('v129 delaying pickup to Day 3 after dinner cannot rescue Day 2 dinner or Day 3 lunch',()=>{
  const result=compare(state(),scenarios.delayed);
  assert.equal(result.alternative.totalFoodShortfallUnits,4);
  assert.equal(result.alternative.days[2].foodEndKnownGrams,400);
  const simulation=simulateResupplyScenario(state().resupplyPlan,scenarios.delayed,days);
  assert.equal(simulation.plan.events[0].dayId,'d3');
  assert.equal(simulation.plan.events[0].foodPosition,'after-dinner');
  assert.equal(simulation.plan.events[0].waypointId,undefined);
 });
 test('v129 partial collection uses scenario percentage of planned receipt',()=>{
  const result=compare(state(),scenarios.partial);
  assert.equal(result.alternative.totalFoodShortfallUnits,3);
  const sim=simulateResupplyScenario(state().resupplyPlan,scenarios.partial,days);
  assert.equal(sim.plan.events[0].lines[0].receivedQuantity,1);
  assert.equal(sim.plan.events[0].status,'partially-collected');
 });
 test('v129 collected receipts are scaled from actual received quantities, not original expectation',()=>{
  const fp=state();fp.resupplyPlan.events[0].status='collected';fp.resupplyPlan.events[0].lines[0].receivedQuantity=2;
  const alt=simulateResupplyScenario(fp.resupplyPlan,scenarios.partial,days);
  assert.equal(alt.plan.events[0].lines[0].receivedQuantity,.5);
  assert.equal(compare(fp,scenarios.partial).alternative.totalFoodShortfallUnits,3.5);
 });
 test('v129 unknown collected quantity stays unknown under partial scenarios',()=>{
  const fp=state();fp.resupplyPlan.events[0].status='collected';
  const sim=simulateResupplyScenario(fp.resupplyPlan,scenarios.partial,days);
  assert.equal(sim.plan.events[0].lines[0].receivedQuantity,null);
  assert.equal(compare(fp,scenarios.partial).alternative.daysWithUncertainty,3);
 });
 test('v129 all-food-upfront carries more on Day 1 and leaves original ledger unaffected',()=>{
  const fp=state();const before=structuredClone(fp);
  const result=compare(fp,scenarios.upfront);
  assert.equal(result.alternative.totalFoodShortfallUnits,0);
  assert.equal(result.alternative.days[0].foodEndKnownGrams,400);
  assert.ok(result.alternative.maxPackUpperBoundGrams>result.baseline.maxPackUpperBoundGrams);
  assert.ok(result.maxMassDifferenceGrams>0);
  assert.deepEqual(fp,before);
 });
 test('v129 upfront-food keeps linked water and fuel pickups on their original day',()=>{
  const fp=state();fp.water=water();fp.fuelPlan=fuel();
  fp.resupplyPlan.events[0]={...pickup(),waterInventoryLinked:true,fuelInventoryLinked:true,
    lines:[{...foodLine},{...waterLine},{...fuelLine}]};
  const original=structuredClone(fp);
  const sim=simulateResupplyScenario(fp.resupplyPlan,scenarios.upfront,days,fp.water,fp.fuelPlan);
  assert.equal(sim.plan.events.length,2);
  assert.deepEqual(sim.plan.events.find(x=>x.id==='pickup').lines.map(x=>x.category),['water','fuel']);
  assert.equal(sim.plan.events.find(x=>x.id==='pickup').dayId,'d2');
  assert.equal(sim.plan.events.find(x=>x.id!=='pickup').dayId,'d1');
  const ledgers=materializeResupplyLedgers(sim.plan,fp.water,fp.fuelPlan,days,route);
  assert.equal(ledgers.water.events.at(-1).dayId,'d2');
  assert.equal(ledgers.fuel.events.at(-1).dayId,'d2');
  assert.equal(ledgers.issues.length,0);
  assert.deepEqual(fp,original);
 });
 test('v129 missing joint pickup makes water and fuel shortages visible',()=>{
  const fp=state();fp.water=water();fp.fuelPlan=fuel();
  fp.resupplyPlan.events[0]={...pickup(),waterInventoryLinked:true,fuelInventoryLinked:true,
    lines:[{...foodLine},{...waterLine},{...fuelLine}]};
  const result=compare(fp,scenarios.missed);
  assert.equal(result.baseline.totalWaterShortfallLiters,0);
  assert.equal(result.alternative.totalWaterShortfallLiters,.5);
  assert.equal(result.baseline.totalFuelShortfallGrams,0);
  assert.equal(result.alternative.totalFuelShortfallGrams,45);
  assert.equal(result.alternative.totalFoodShortfallUnits,4);
 });
 test('v129 delayed linked water/fuel pickups use fresh destination-day positions',()=>{
  const fp=state();fp.water=water();fp.fuelPlan=fuel();
  fp.resupplyPlan.events[0]={...pickup(),waterInventoryLinked:true,fuelInventoryLinked:true,
    lines:[{...foodLine},{...waterLine},{...fuelLine}]};
  const sim=simulateResupplyScenario(fp.resupplyPlan,scenarios.delayed,days,fp.water,fp.fuelPlan);
  assert.ok(sim.plan.events[0].lines.find(l=>l.id==='waterline').waterPosition>2);
  assert.ok(sim.plan.events[0].lines.find(l=>l.id==='fuelline').fuelOrder>3);
  assert.equal(materializeResupplyLedgers(sim.plan,fp.water,fp.fuelPlan,days,route).issues.length,0);
 });
 test('v129 delay beyond itinerary treats event as missed rather than using outside-trip supplies',()=>{
  const scenario={...scenarios.delayed,delayDays:3};
  const sim=simulateResupplyScenario(state().resupplyPlan,scenario,days);
  assert.equal(sim.plan.events[0].status,'missed');
  assert.ok(sim.warnings.some(x=>x.includes('after the trip')));
 });
 test('v129 scenarios with missing target are inert and produce an explicit warning',()=>{
  const scenario={...scenarios.missed,eventId:'deleted'};
  const fp=state();const result=compare(fp,scenario);
  assert.deepEqual(result.alternative.days,result.baseline.days);
  assert.ok(result.warnings.some(x=>x.includes('removed')));
 });
 test('v129 unknown food mass suppresses precise pack weight rather than reporting a plausible total',()=>{
  const fp=state();fp.foods[0].gramsPerUnit=null;
  const result=forecast(fp);
  assert.equal(result.maxPackUpperBoundGrams,null);
  assert.equal(result.daysWithUncertainty,4);
  assert.equal(result.segments[0].peakUpperBoundGrams,null);
 });
 test('v129 unknown linked water receipt suppresses precise total and carries warnings',()=>{
  const fp=state();fp.water=water();
  fp.resupplyPlan.events[0]={...pickup({status:'collected'}),waterInventoryLinked:true,
    lines:[{...foodLine,receivedQuantity:4},{...waterLine,receivedQuantity:null}]};
  const result=forecast(fp);
  assert.equal(result.daysWithUncertainty,4);
  assert.equal(result.maxPackUpperBoundGrams,null);
  assert.ok(result.days[2].warnings.some(w=>w.includes('unknown volume')));
 });
 test('v129 simultaneous pickups on one day group into ONE day-level segment, not fabricated times',()=>{
  const fp=state();fp.resupplyPlan.events.push({...pickup({id:'second',order:1,name:'Second'}),lines:[{...foodLine,id:'other'}]});
  const result=forecast(fp);
  assert.deepEqual(result.segments.map(s=>[s.startDay,s.endDay,s.pickupIds.length]),[[1,2,2],[3,4,0]]);
 });
 test('v129 empty itinerary gives a coherent no-data result',()=>{
  const fp=emptyFoodPlan();const result=analyzeResupplyForecast(fp,[],[],0,0);
  assert.equal(result.maxPackUpperBoundGrams,null);
  assert.equal(result.segments.length,0);
  assert.ok(result.warnings.some(x=>x.includes('itinerary')));
 });
 test('v129 unlinked pickups are excluded from inventory while retained as logistics checkpoints',()=>{
  const fp=state();fp.resupplyPlan.events[0].foodInventoryLinked=false;
  const result=forecast(fp);
  assert.equal(result.days[1].pickupIds.length,1);
  assert.ok(result.warnings.some(x=>x.includes('logistics-only')));
  assert.equal(result.totalFoodShortfallUnits,4);
 });
 test('v129 strict schema stores all four scenario types, including combined plan roundtrip',()=>{
  const fp=state();fp.resupplyPlan.scenarios=Object.values(scenarios);
  assert.deepEqual(validateResupplyPlan(fp.resupplyPlan,days,route,['pouch']),fp.resupplyPlan);
  assert.deepEqual(readResupplyPlan(fp.resupplyPlan),fp.resupplyPlan);
  assert.deepEqual(validateFoodPlan(fp,days,route).resupplyPlan,fp.resupplyPlan);
  assert.deepEqual(readFoodPlan({phase7:fp}).resupplyPlan,fp.resupplyPlan);
 });
 test('v129 invalid saved scenario fields, duplicates, and overly long lists are rejected',()=>{
  const fp=state();const p=fp.resupplyPlan;
  for(const invalid of [
    {...scenarios.missed,other:'untrusted'},
    {...scenarios.delayed,delayDays:0},
    {...scenarios.partial,receiptPercent:101},
    {...scenarios.upfront,eventId:'pickup'},
    {...scenarios.missed,name:''},
    {...scenarios.missed,kind:'teleport'},
  ]){
    assert.throws(()=>validateResupplyPlan({...p,scenarios:[invalid]},days,route,['pouch']),/Invalid|Unexpected/);
  }
  assert.throws(()=>validateResupplyPlan({...p,scenarios:[scenarios.missed,scenarios.missed]},days,route,['pouch']),/Invalid/);
  assert.throws(()=>validateResupplyPlan({...p,scenarios:Array(13).fill(scenarios.missed)},days,route,['pouch']),/Invalid/);
 });
 test('v129 removed pickup is detected in the audit but does not make all saved resupplies unreadable',()=>{
  const p={version:1,events:[],scenarios:[scenarios.missed]};
  assert.deepEqual(readResupplyPlan(p),p);
  assert.ok(resupplyPlanIssues(p,days,route,['pouch']).some(x=>x.code==='scenario-missing-pickup'));
 });
 test('v129 day remap preserves scenarios and day prune cleans targets',()=>{
  const p={version:1,events:[pickup()],scenarios:[scenarios.missed,scenarios.upfront]};
  const mapped=remapResupplyPlanDays(p,new Map([['d2','new']]));
  assert.equal(mapped.events[0].dayId,'new');assert.deepEqual(mapped.scenarios,p.scenarios);
  const pruned=pruneResupplyPlanDays(p,new Set(['d2']));
  assert.deepEqual(pruned.scenarios,[scenarios.upfront]);
  assert.deepEqual(p.scenarios,[scenarios.missed,scenarios.upfront]);
 });
 test('v129 read-only comparisons do not overwrite food, water, fuel, or scenario records',()=>{
  const fp=state();fp.water=water();fp.fuelPlan=fuel();
  fp.resupplyPlan.events[0]={...pickup(),waterInventoryLinked:true,fuelInventoryLinked:true,lines:[{...foodLine},{...waterLine},{...fuelLine}]};
  fp.resupplyPlan.scenarios=Object.values(scenarios);
  const before=structuredClone(fp);
  for(const s of Object.values(scenarios))compare(fp,s);
  assert.deepEqual(fp,before);
 });
test('v129 unknown Builder mass prevents exact pack-bound comparison',()=>{
 const fp=state();
 const a=analyzeResupplyForecast(fp,days,route,500,0,true);
 assert.equal(a.maxPackUpperBoundGrams,null);
 assert.equal(a.daysWithUncertainty,4);
 assert.ok(a.warnings.some(w=>w.includes('Builder gear')));
 const result=compareResupplyScenario(fp,scenarios.upfront,days,route,500,0,true);
 assert.equal(result.maxMassDifferenceGrams,null);
});
test('v129 fuel with unknown daily use remains unknown instead of borrowing a known-mass fallback',()=>{
 const fp=state();fp.fuelPlan=fuel();fp.fuelPlan.days[0].gramsUsed=null;
 const result=forecast(fp);
 assert.equal(result.days[0].fuelEndGrams,null);
 assert.equal(result.maxPackUpperBoundGrams,null);
});
test('v129 pickup on last day produces one complete segment and no trailing empty segment',()=>{
 const fp=state();fp.resupplyPlan.events[0].dayId='d4';
 const result=forecast(fp);
 assert.equal(result.segments.length,1);
 assert.deepEqual([result.segments[0].startDay,result.segments[0].endDay],[1,4]);
});
test('v129 frontloading nothing never mints food when no arrivals are linked',()=>{
 const fp=state();fp.resupplyPlan.events[0].foodInventoryLinked=false;
 const before=structuredClone(fp);
 const result=compare(fp,scenarios.upfront);
 assert.deepEqual(result.alternative.days,result.baseline.days);
 assert.deepEqual(fp,before);
});

