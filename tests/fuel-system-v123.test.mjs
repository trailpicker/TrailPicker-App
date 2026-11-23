import test from 'node:test';
import assert from 'node:assert/strict';
import {validateFuelPlan,readFuelPlan,projectFuelPlan} from '../lib/fuel-system.ts';
import {previewFuelScenario,compareFuelScenario,fuelBundleOptions,optimizeFuelBundle} from '../lib/fuel-scenarios.ts';
import {pruneFuelPlanDays,remapFuelPlanDays} from '../lib/fuel-lifecycle.ts';
import {validateFoodPlan,emptyFoodPlan} from '../lib/food-plan.ts';

const dayIds=['d1','d2'];
const supply=(id,starting=100,props={})=>({id,name:id,fuelType:'isobutane-mix',containerType:'canister',
  capacityGrams:230,startingGrams:starting,tareGrams:100,countContainerInPack:true,...props});
const scenario=(patch={})=>({id:'sc',name:'More fuel demanded',consumptionPercent:150,reserveGrams:null,startingOverrides:[],...patch});
const base=()=>({mode:'supplies',version:1,countContentsInPack:true,reserveGrams:15,
  supplies:[supply('a',50),supply('b',100,{arrivalEventId:'arr'})],
  days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:20}],
  events:[{id:'first',dayId:'d1',order:10,kind:'consume',supplyId:'a',grams:20},
    {id:'arr',dayId:'d1',order:20,kind:'resupply',supplyId:'b'},
    {id:'later',dayId:'d1',order:30,kind:'consume',supplyId:'auto',grams:30}]});

test('v123 optional scenarios preserve all earlier fuel records',()=>{
 const f=base();assert.deepEqual(validateFuelPlan(f,dayIds),f);
 assert.deepEqual(readFuelPlan(f),f);
});
test('scenario records round trip through strict fuel and Food Plan validation',()=>{
 const f={...base(),scenarios:[scenario({startingOverrides:[{supplyId:'a',grams:25}],moveResupply:{eventId:'arr',dayId:'d2'}})]};
 assert.deepEqual(validateFuelPlan(f,dayIds),f);
 const food=emptyFoodPlan();food.fuelPlan=f;
 assert.deepEqual(validateFoodPlan(food,dayIds,[]).fuelPlan.scenarios,f.scenarios);
});
test('starting fuel overrides and reserves affect preview without changing the saved ledger',()=>{
 const f=base(),unchanged=structuredClone(f),sc=scenario({consumptionPercent:100,reserveGrams:60,
  startingOverrides:[{supplyId:'a',grams:30}]});
 const copy=previewFuelScenario(f,sc);
 assert.equal(copy.supplies[0].startingGrams,30);assert.equal(copy.reserveGrams,60);
 assert.equal(projectFuelPlan(f,dayIds).days[0].endGrams,100);
 assert.equal(compareFuelScenario(f,sc,dayIds).scenarioFinalGrams,60);
 assert.deepEqual(f,unchanged);
});
test('demand multiplier applies to consumption events and daily usage totals once',()=>{
 const f=base();const sc=scenario({consumptionPercent:150});
 const copy=previewFuelScenario(f,sc);
 assert.deepEqual(copy.events.filter(e=>e.kind==='consume').map(e=>e.grams),[30,45]);
 assert.equal(copy.days[1].gramsUsed,30);
 const c=compareFuelScenario(f,sc,dayIds);
 assert.equal(c.baselineFinalGrams,80);
 assert.equal(c.scenarioFinalGrams,45);
 assert.equal(c.status,'no-known-shortage');
});
test('omit the resupply and detect shortage, without adding or activating phantom fuel',()=>{
 const f=base(),sc=scenario({consumptionPercent:100,omitResupplyEventId:'arr'});
 const c=compareFuelScenario(f,sc,dayIds);
 assert.equal(c.scenarioFinalGrams,0);
 assert.equal(c.scenarioConfirmedShortfallGrams,20);
 assert.equal(c.status,'known-shortage');
 assert.match(c.warnings.join(' '),/excluded/);
 assert.equal(f.events.length,3);
});
test('moved resupply is not available to consumption on an earlier day',()=>{
 const f=base(),sc=scenario({consumptionPercent:100,moveResupply:{eventId:'arr',dayId:'d2'}});
 const altered=previewFuelScenario(f,sc);
 const moved=altered.events.find(e=>e.id==='arr');
 assert.equal(moved.order,0);assert.equal(moved.dayId,'d2');assert.equal(moved.waypointId,undefined);
 const result=compareFuelScenario(f,sc,dayIds);
 assert.equal(result.days[0].scenarioShortfallGrams,0); // a has 50 g; d1 use totals 50
 assert.equal(result.days[0].scenarioEndGrams,0);
 assert.equal(result.days[1].scenarioEndGrams,80);
});
test('moving later resupply prevents an earlier shortage from being retroactively repaired',()=>{
 const f=base();f.events[2].grams=80;
 const c=compareFuelScenario(f,scenario({consumptionPercent:100,moveResupply:{eventId:'arr',dayId:'d2'}}),dayIds);
 assert.equal(c.days[0].scenarioShortfallGrams,50);
 assert.equal(c.status,'known-shortage');
});
test('null consumption remains unknown after scaling and no precise status is claimed',()=>{
 const f=base();f.events[0].grams=null;
 const c=compareFuelScenario(f,scenario(),dayIds);
 assert.equal(c.days[0].scenarioEndGrams,null);
 assert.equal(c.scenarioConfirmedShortfallGrams,null);
 assert.equal(c.status,'uncertain');
});
test('unknown fuel and container mass never produce a fabricated exact packed mass',()=>{
 const f=base();f.supplies[0].tareGrams=null;
 assert.equal(compareFuelScenario(f,scenario(),dayIds).scenarioMaxPeakFuelMassGrams,null);
 f.supplies[0].startingGrams=null;
 assert.equal(compareFuelScenario(f,scenario(),dayIds).scenarioInitialGrams,null);
});
test('known scenario reserve gaps do not debit reserve fuel',()=>{
 const f=base();const c=compareFuelScenario(f,scenario({consumptionPercent:100,reserveGrams:100}),dayIds);
 assert.equal(c.scenarioMaxReserveGapGrams,20);
 assert.equal(c.scenarioFinalGrams,80);
});
test('scenario dates remap with itinerary changes and are pruned when deleted',()=>{
 const f={...base(),scenarios:[scenario({moveResupply:{eventId:'arr',dayId:'d2'},omitResupplyEventId:undefined,
  startingOverrides:[{supplyId:'b',grams:75}]})]};
 const mapped=remapFuelPlanDays(f,new Map([['d2','replacement']]));
 assert.equal(mapped.scenarios[0].moveResupply.dayId,'replacement');
 assert.equal(validateFuelPlan(mapped,['d1','replacement']).scenarios[0].moveResupply.dayId,'replacement');
 const removed=pruneFuelPlanDays(f,new Set(['d1']));
 assert.equal(removed.scenarios[0].moveResupply,undefined);
 assert.equal(removed.scenarios[0].startingOverrides.length,0);
});
test('schema rejects duplicate, wrong reference, unsafe quantity, and contradictory scenario choices',()=>{
 const f=base();const bad=[
   {...f,scenarios:[scenario({consumptionPercent:-1})]},
   {...f,scenarios:[scenario({consumptionPercent:301})]},
   {...f,scenarios:[scenario({reserveGrams:Infinity})]},
   {...f,scenarios:[scenario(),scenario()]},
   {...f,scenarios:[scenario({id:''})]},
   {...f,scenarios:[scenario({startingOverrides:[{supplyId:'a',grams:300}]})]},
   {...f,scenarios:[scenario({startingOverrides:[{supplyId:'ghost',grams:10}]})]},
   {...f,scenarios:[scenario({startingOverrides:[{supplyId:'a',grams:5},{supplyId:'a',grams:6}]})]},
   {...f,scenarios:[scenario({omitResupplyEventId:'first'})]},
   {...f,scenarios:[scenario({moveResupply:{eventId:'first',dayId:'d2'}})]},
   {...f,scenarios:[scenario({moveResupply:{eventId:'arr',dayId:'deleted'}})]},
   {...f,scenarios:[scenario({omitResupplyEventId:'arr',moveResupply:{eventId:'arr',dayId:'d2'}})]},
   {...f,scenarios:[scenario({magic:true})]},
 ];
 for(const wrong of bad)assert.throws(()=>validateFuelPlan(wrong,dayIds),/Invalid|Duplicate|Cannot omit/);
});
test('bundle optimizer chooses the lowest physical mass for adequate fuel',()=>{
 const choices=[{id:'small',name:'Small',fuelType:'isobutane-mix',fuelGrams:100,tareGrams:70},
   {id:'large',name:'Large',fuelType:'isobutane-mix',fuelGrams:230,tareGrams:100}];
 const result=optimizeFuelBundle(choices,200,'isobutane-mix',{maxContainers:3});
 assert.equal(result.alternatives[0].containers,1);
 assert.equal(result.alternatives[0].counts[0].id,'large');
 assert.equal(result.alternatives[0].totalPhysicalGrams,330);
 assert.equal(result.alternatives[0].surplusFuelGrams,30);
});
test('bundle optimizer honors max containers and can report no feasible combination',()=>{
 const only=[{id:'one',name:'One',fuelType:'isobutane-mix',fuelGrams:60,tareGrams:50}];
 assert.equal(optimizeFuelBundle(only,120,'isobutane-mix',{maxContainers:1}).alternatives.length,0);
 assert.equal(optimizeFuelBundle(only,120,'isobutane-mix',{maxContainers:2}).alternatives[0].containers,2);
});
test('bundle comparison never mixes different fuel types',()=>{
 const choices=[{id:'a',name:'A',fuelType:'alcohol',fuelGrams:70,tareGrams:10},
  {id:'b',name:'B',fuelType:'isobutane-mix',fuelGrams:70,tareGrams:10}];
 const result=optimizeFuelBundle(choices,100,'alcohol',{maxContainers:3});
 assert.deepEqual(result.alternatives[0].counts.map(c=>c.id),['a']);
});
test('unknown tare and contents exclude candidate instead of assuming zero',()=>{
 const choices=[{id:'mystery',name:'Mystery',fuelType:'alcohol',fuelGrams:200,tareGrams:null},
  {id:'known',name:'Known',fuelType:'alcohol',fuelGrams:100,tareGrams:30}];
 const result=optimizeFuelBundle(choices,100,'alcohol');
 assert.equal(result.alternatives[0].counts[0].id,'known');
 assert.match(result.warnings.join(' '),/excluded/);
});
test('unmeasured demand and missing fuel type prevent a false optimal bundle',()=>{
 const choices=[{id:'x',name:'X',fuelType:'other',fuelGrams:100,tareGrams:10}];
 assert.deepEqual(optimizeFuelBundle(choices,null,'other').alternatives,[]);
 assert.deepEqual(optimizeFuelBundle(choices,100,null).alternatives,[]);
 assert.equal(optimizeFuelBundle(choices,-5,'other').targetGrams,null);
});
test('bundle derives starting choices, not supplies reserved for later days/events',()=>{
 const choices=fuelBundleOptions(base().supplies);
 assert.deepEqual(choices.map(c=>c.id),['a']);
});
test('zero-demand scenario can contain zero containers without fabricated fuel',()=>{
 const choices=[{id:'x',name:'X',fuelType:'other',fuelGrams:100,tareGrams:10}];
 const result=optimizeFuelBundle(choices,0,'other');
 assert.equal(result.alternatives[0].fuelGrams,0);
 assert.equal(result.alternatives[0].containers,0);
});
test('packing optimizer is deterministic, bounded, and does not mutate candidate supplies',()=>{
 const choices=Array.from({length:12},(_,i)=>({id:String(i),name:'N'+i,fuelType:'alcohol',fuelGrams:25+i,tareGrams:10}));
 const before=structuredClone(choices);
 const a=optimizeFuelBundle(choices,150,'alcohol',{maxContainers:7,maxPerOption:3});
 const b=optimizeFuelBundle(choices,150,'alcohol',{maxContainers:7,maxPerOption:3});
 assert.deepEqual(choices,before);assert.deepEqual(a,b);
 assert.ok(a.alternatives.length<=5);assert.match(a.warnings.join(' '),/first 10/);
});

