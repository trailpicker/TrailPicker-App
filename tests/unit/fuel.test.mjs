// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";

import * as dep4 from "../../lib/pack-intelligence.ts";
import * as dep5 from "../../lib/fuel-audit.ts";
import * as dep6 from "../../lib/finding-dismissals.ts";
import * as dep7 from "../../lib/fuel-system.ts";
import * as dep8 from "../../lib/food-plan.ts";
import * as dep9 from "../../lib/fuel-lifecycle.ts";
import * as dep10 from "../../lib/fuel-meals.ts";
import * as dep11 from "../../lib/fuel-forecast.ts";

import * as dep13 from "../../lib/trip-resources-export.ts";


// fuel compatibility
{
  const { test } = dep1;
  const assert = dep2.default;

  const { evaluatePackIntelligence } = dep4;
  const { auditFuelPlan } = dep5;
  const { findingFingerprint } = dep6;
  const build={people:1,minTemperature:null,conditions:null,startDate:null,endDate:null};
  const days=['d1','d2'].map((id,i)=>({id,date:new Date(Date.UTC(2026,6,1+i)),minTemperature:null,conditions:null,waterCarryL:null,waterSource:null,distanceKm:null,elevationGainM:null,campsite:null}));
  const plan=()=>({foods:[],meals:[],fuelPlan:{mode:'supplies',version:1,supplies:[{id:'s1',name:'Private supply',fuelType:'other',containerType:'other',startingGrams:null,capacityGrams:null,tareGrams:null,countContainerInPack:true}],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:null}],countContentsInPack:true,reserveGrams:0}});
  const evaluate=(p)=>evaluatePackIntelligence(build,[],days,null,undefined,p).findings.filter(f=>f.id.startsWith('fuel-'));

  test('central compatibility groups missing fuel usage without repeating unknown balances',()=>{
    const p=plan(),snapshot=structuredClone(p);
    const expected=auditFuelPlan(p.fuelPlan,{dayIds:days.map(d=>d.id),gear:[],waypoints:[],participants:[]});
    assert.equal(expected.issues.filter(i=>i.code==='unknown-balance').length,2);
    const findings=evaluate(p);
    const usage=findings.filter(f=>f.id.startsWith('fuel-usage-missing-'));
    assert.equal(usage.length,1);assert.equal(usage[0].level,'unknown');
    assert.match(usage[0].detail,/Day 1, Day 2/);
    assert.equal(findings.filter(f=>f.id.startsWith('fuel-unknown-balance-')).length,0);
    assert.ok(findings.some(f=>f.id.startsWith('fuel-unknown-supply-')));
    assert.ok(findings.some(f=>f.id.startsWith('fuel-unknown-tare-')));
    assert.ok(findings.every(f=>f.section==='compatibility'));assert.equal(new Set(findings.map(f=>f.id)).size,findings.length);
    assert.deepEqual(p,snapshot);
  });
  test('changed data updates findings, confirmed issues are critical, and acknowledgements use stable identity',()=>{
   const p=plan();const first=evaluate(p);const repeated=evaluate(p);
   assert.deepEqual(first,repeated);
   p.fuelPlan.supplies[0].name='Renamed';const next=evaluate(p);
   const old=first.find(f=>f.id.startsWith('fuel-unknown-supply-'));const renamed=next.find(f=>f.id===old.id);
   assert.ok(renamed);assert.notEqual(findingFingerprint(old),findingFingerprint(renamed));
   p.fuelPlan.supplies[0].startingGrams=1;p.fuelPlan.days[0].gramsUsed=2;
   const changed=evaluate(p);assert.ok(changed.some(f=>f.id.startsWith('fuel-known-shortfall-')&&f.level==='critical'));assert.ok(!changed.some(f=>f.id.startsWith('fuel-unknown-supply-')));
  });
}

// fuel system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {projectFuelPlan, fuelQuantityToGrams} = dep7;
  const { emptyFoodPlan, projectFoodPlan } = dep8;

  const days=['day1','day2','day3'];
  const supply=(id,grams,options={})=>({id,name:id,fuelType:'isobutane-mix',containerType:'canister',startingGrams:grams,capacityGrams:230,
    tareGrams:100,countContainerInPack:true,...options});
  const fuel=(supplies=[supply('A',140)],usage=[{dayId:'day1',gramsUsed:70},{dayId:'day2',gramsUsed:70},{dayId:'day3',gramsUsed:0}])=>({mode:'supplies',version:1,supplies,days:usage,countContentsInPack:true,reserveGrams:10});

  test('two partly-used canisters deplete FIFO; tare stays after contents exhaust',()=>{
   const plan=fuel([supply('A',50),supply('B',70)], [{dayId:'day1',gramsUsed:80},{dayId:'day2',gramsUsed:40},{dayId:'day3',gramsUsed:0}]);
   const original=structuredClone(plan),r=projectFuelPlan(plan,days);
   assert.deepEqual(plan,original);
   assert.equal(r.initialKnownGrams,120);assert.equal(r.initialTareKnownGrams,200);
   assert.equal(r.days[0].fulfilledGrams,80);assert.equal(r.days[0].endGrams,40);assert.equal(r.days[0].tareMassEndGrams,200);
   assert.equal(r.days[1].endGrams,0);assert.equal(r.days[1].shortfallGrams,0);
   assert.equal(r.supplies.find(s=>s.id==='A').remainingGrams,0);
  });
  test('day-specific new supply enters on that day, not at trip start',()=>{
   const plan=fuel([supply('A',20),supply('B',100,{availableDayId:'day2',tareGrams:70})],
    [{dayId:'day1',gramsUsed:30},{dayId:'day2',gramsUsed:40},{dayId:'day3',gramsUsed:0}]);
   const r=projectFuelPlan(plan,days);
   assert.equal(r.initialKnownGrams,20);assert.equal(r.days[0].shortfallGrams,10);
   assert.equal(r.days[1].addedKnownGrams,100);assert.equal(r.days[1].startGrams,100);
   assert.equal(r.days[1].endGrams,60);assert.equal(r.days[1].tareMassStartGrams,170);
  });
  test('unknown usage makes later totals uncertain without treating unknown as zero',()=>{
   const f=fuel([supply('A',200)],[{dayId:'day1',gramsUsed:null},{dayId:'day2',gramsUsed:35}]);
   const r=projectFuelPlan(f,days);
   assert.equal(r.days[0].requestedGrams,null);
   assert.equal(r.days[0].endGrams,null);
   assert.equal(r.days[1].endGrams,null);assert.equal(r.days[1].shortfallGrams,null);
   assert.equal(r.days[2].requestedGrams,null);
   assert.equal(r.hasUnknownDemand,true);
  });
  test('unknown starting supply never creates a falsely certain shortfall or balance',()=>{
   const f=fuel([supply('A',null,{capacityGrams:null}),supply('B',30)],[{dayId:'day1',gramsUsed:50}]);
   const r=projectFuelPlan(f,['day1']);
   assert.equal(r.days[0].fulfilledGrams,30);assert.equal(r.days[0].shortfallGrams,null);
   assert.equal(r.days[0].endGrams,null);
   assert.equal(r.hasUnknownStartingFuel,true);
  });
  test('preferred canister changes allocation but refuses physically unavailable supply',()=>{
   const f=fuel([supply('A',30),supply('B',100,{availableDayId:'day3'})],[{dayId:'day1',gramsUsed:20,preferredSupplyId:'B'}]);
   const r=projectFuelPlan(f,['day1','day2','day3']);
   assert.equal(r.days[0].fulfilledGrams,20);
   assert.ok(r.days[0].warnings.some(w=>w.includes('not yet available')));
  });
  test('reserve warning is advisory and does not remove reserve fuel',()=>{
   const f=fuel([supply('A',20)],[{dayId:'day1',gramsUsed:15}]);f.reserveGrams=10;
   const r=projectFuelPlan(f,['day1']);
   assert.equal(r.days[0].reserveGapGrams,5);
   assert.equal(r.days[0].endGrams,5);
  });
  test('unit conversion requires density for volume and never guesses',()=>{
   assert.equal(fuelQuantityToGrams(0.23,'kg'),230);
   assert.equal(fuelQuantityToGrams(250,'mL'),null);
   assert.equal(fuelQuantityToGrams(250,'mL',0.8),200);
   assert.equal(fuelQuantityToGrams(1,'L',0.8),800);
   assert.equal(fuelQuantityToGrams(1,'fl-oz',0.8),23.659);
   assert.equal(fuelQuantityToGrams(-5,'g'),null);
  });
  test('fuel contents pack flag excludes only contents, not separately counted canister tare',()=>{
   const plan=emptyFoodPlan();plan.fuelPlan=fuel([supply('A',200,{tareGrams:95,countContainerInPack:true})],[{dayId:'day1',gramsUsed:100}]);
   plan.fuelPlan.countContentsInPack=false;
   const f=projectFoodPlan(plan,['day1'],[],1000,0);
   assert.equal(f.initialCarriedKnownGrams,1095);assert.equal(f.days[0].packEndKnownGrams,1095);
  });
}

// fuel system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateFuelPlan, projectFuelPlan, moveFuelEvent, orderedFuelEvents} = dep7;
  const {pruneFuelPlanDays} = dep9;
  const {emptyFoodPlan, validateFoodPlan, projectFoodPlan} = dep8;

  const days=['d1','d2','d3'];
  const supply=(id,n,extra={})=>({id,name:id,fuelType:'isobutane-mix',containerType:'canister',capacityGrams:230,startingGrams:n,tareGrams:100,countContainerInPack:true,...extra});
  const event=(id,kind,dayId,supplyId,order,extra={})=>({id,kind,dayId,supplyId,order,...extra});
  const plan=(supplies,events=[],daily=[{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}])=>({mode:'supplies',version:1,supplies,days:daily,countContentsInPack:true,reserveGrams:10,events});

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
}

// fuel system
{
  const test = dep1.default;
  const assert = dep2.default;
  const { validateFuelPlan, projectFuelPlan, readFuelPlan } = dep7;
  const { projectFuelMeals, scheduleMealFuel, assessStoveSupply, assessStoveGear } = dep10;
  const {emptyFoodPlan, projectFoodPlan} = dep8;
  const {pruneFuelPlanDays} = dep9;
  const ids=['d1','d2'];
  const supply=(id='can',fuelType='isobutane-mix',containerType='canister',grams=150)=>({id,name:id,fuelType,containerType,startingGrams:grams,capacityGrams:230,tareGrams:90,countContainerInPack:true});
  const stove=(extra={})=>({id:'st1',name:'Recorded cooking stove',compatibleFuelTypes:['isobutane-mix'],compatibleContainerTypes:['canister'],gramsPerLiter:12,linkedGearItemId:'gear-stove',...extra});
  const baseFuel=()=>({mode:'supplies',version:1,supplies:[supply()],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0}],reserveGrams:0,countContentsInPack:true,stoves:[stove()],events:[]});
  const food=()=>{const p=emptyFoodPlan();p.mealEvents=[{id:'breakfast',dayId:'d1',slot:'breakfast',label:'Oatmeal',notes:'',audience:'group',serves:2,heated:true,requirements:['stove','pot'],scenarioId:'default',waterLiters:0.3,portionMode:'per-person'}];return p;};
  const gear=[{id:'gear-stove',name:'Stove',quantity:1}];
  const budget=()=>({mealEventId:'breakfast',stoveId:'st1',heatedLiters:0.6});
  test('v121 schema remains optional and old v120 fuel plans validate byte-for-byte',()=>{
   const original=baseFuel(); delete original.stoves;
   assert.deepEqual(validateFuelPlan(original,ids),original);
   assert.deepEqual(readFuelPlan(original),original);
  });

  test('consumption event meal/stove IDs are validated, only consume may link',()=>{
   const f=baseFuel();
   const consume={id:'e1',kind:'consume',dayId:'d1',order:10,supplyId:'can',grams:5,mealEventId:'breakfast',stoveId:'st1'};
   assert.deepEqual(validateFuelPlan({...f,events:[consume]},ids,[],[],['breakfast']).events,[consume]);
   assert.throws(()=>validateFuelPlan({...f,events:[{...consume,stoveId:'unknown'}]},ids),/Invalid fuel event/);
   assert.throws(()=>validateFuelPlan({...f,events:[{...consume,mealEventId:'gone'}]},ids,[],[],['breakfast']),/Invalid fuel event/);
   assert.throws(()=>validateFuelPlan({...f,events:[{...consume,kind:'handoff',grams:undefined}]},ids),/Only fuel consumption/);
  });
  test('group preparation water follows explicit meal servings, but heated water does not get inferred',()=>{
   const p=food();p.mealParticipants=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}];
   const f=baseFuel(); f.mealBudgets=[{mealEventId:'breakfast',stoveId:'st1'}];
   const r=projectFuelMeals(p,f,ids,gear).rows[0];
   assert.equal(r.serves,2);assert.equal(r.waterPrepLiters,0.6);assert.equal(r.heatedLiters,null);
   assert.equal(r.estimatedGrams,null);assert.equal(r.scheduledGrams,0);
  });
  test('manual grams override calculated heated-litres times user rate, without ledger debit',()=>{
   const p=food(),f=baseFuel();f.mealBudgets=[budget()];
   const before=structuredClone(f);
   let r=projectFuelMeals(p,f,ids,gear).rows[0];
   assert.equal(r.estimatedGrams,7.2);assert.equal(r.missingGrams,7.2);
   assert.deepEqual(f,before);assert.equal(projectFuelPlan(f,ids).initialKnownGrams,150);
   f.mealBudgets=[{...budget(),manualGrams:9}];
   r=projectFuelMeals(p,f,ids,gear).rows[0];assert.equal(r.estimatedGrams,9);
  });
  test('explicit scheduling debits once and repeated scheduling cannot double-count',()=>{
   const p=food(),f=baseFuel();f.mealBudgets=[budget()];
   const added=scheduleMealFuel(p,f,ids,'breakfast',()=> 'fuel-for-breakfast');
   assert.equal(added.events[0].grams,7.2);assert.equal(added.events[0].stoveId,'st1');
   assert.equal(added.events[0].mealEventId,'breakfast');
   assert.equal(projectFuelPlan(added,ids).days[0].endGrams,142.8);
   const report=projectFuelMeals(p,added,ids,gear).rows[0];
   assert.equal(report.missingGrams,0);assert.equal(report.fulfilledGrams,7.2);
   assert.throws(()=>scheduleMealFuel(p,added,ids,'breakfast',()=> 'repeat'),/No known/);
   assert.equal(f.events.length,0);
  });

  test('linked partial usage schedules only the gap, unlinked usage does not count as meal coverage',()=>{
   const f=baseFuel();f.mealBudgets=[budget()];
   f.events=[{id:'e',dayId:'d1',kind:'consume',supplyId:'can',order:10,grams:3,mealEventId:'breakfast'},
             {id:'e2',dayId:'d1',kind:'consume',supplyId:'can',order:20,grams:20}];
   const r=projectFuelMeals(food(),f,ids,gear);
   assert.equal(r.rows[0].missingGrams,4.2);assert.deepEqual(r.unassignedFuelEventIds,['e2']);
   const next=scheduleMealFuel(food(),f,ids,'breakfast',()=> 'remaining');
   assert.equal(next.events[2].grams,4.2);
   assert.equal(projectFuelMeals(food(),next,ids,gear).rows[0].missingGrams,0);
  });
  test('fuel compatibility checks type and container separately and never invents compatibility',()=>{
   assert.deepEqual(assessStoveSupply(stove(),supply()).filter(x=>x.includes('not in')),[]);
   assert.ok(assessStoveSupply(stove(),supply('liquid','white-gas','bottle')).some(w=>w.includes('Fuel type')));
   assert.ok(assessStoveSupply(stove(),supply('b','isobutane-mix','bottle')).some(w=>w.includes('Container type')));
   assert.equal(assessStoveSupply(stove({compatibleFuelTypes:[],compatibleContainerTypes:[]}),supply()).length,2);
   assert.equal(assessStoveSupply(undefined,supply()).length,1);
  });
  test('Builder gear references detect removed and zero-quantity stoves',()=>{
   assert.equal(assessStoveGear(stove(),gear).length,0);
   assert.match(assessStoveGear(stove(),[])[0],/removed/);
   assert.match(assessStoveGear(stove(),[{...gear[0],quantity:0}])[0],/zero quantity/);
   assert.match(assessStoveGear(stove({linkedGearItemId:undefined}),gear)[0],/not linked/);
  });
  test('insufficient actual fuel warns even if budget was allocated',()=>{
   const p=food(),f=baseFuel();f.supplies=[supply('can','isobutane-mix','canister',2)];
   f.mealBudgets=[{...budget(),manualGrams:7}];
   const added=scheduleMealFuel(p,f,ids,'breakfast',()=> 'e');
   const r=projectFuelMeals(p,added,ids,gear).rows[0];
   assert.equal(r.scheduledGrams,7);assert.equal(r.fulfilledGrams,2);
   assert.equal(r.missingGrams,0);assert.match(r.warnings.join(' '),/not fully fulfilled/);
  });
  
  test('changing meal day is visible and does not silently move fuel consumption',()=>{
   const f=baseFuel();f.mealBudgets=[budget()];f.events=[{id:'use',dayId:'d2',kind:'consume',supplyId:'can',order:10,grams:4,mealEventId:'breakfast'}];
   assert.match(projectFuelMeals(food(),f,ids,gear).rows[0].warnings.join(' '),/different itinerary day/);
  });
  test('no-cook meals with positive fuel and unheated meals with heating flag are warned',()=>{
   const p=food();p.mealEvents[0].heated=false;p.mealEvents[0].requirements=['no-cook'];
   const f=baseFuel();f.mealBudgets=[{...budget(),manualGrams:10}];
   const r=projectFuelMeals(p,f,ids,gear).rows[0];
   assert.match(r.warnings.join(' '),/unheated/);assert.match(r.warnings.join(' '),/no-cook/);
  });
  test('fuel forecast and meal estimates never double count contents or tare mass',()=>{
   const p=food();p.fuelPlan=baseFuel();p.fuelPlan.mealBudgets=[budget()];
   const before=projectFoodPlan(p,ids,[],1000,0);
   const after=projectFoodPlan({...p,fuelPlan:{...p.fuelPlan,mealBudgets:[{...budget(),manualGrams:80}]}},ids,[],1000,0);
   assert.equal(before.initialCarriedKnownGrams,after.initialCarriedKnownGrams);
   assert.equal(before.days[0].fuelEndGrams,after.days[0].fuelEndGrams);
  });
  test('day deletion prunes removed meal budgets and clears orphaned links',()=>{
   const f=baseFuel();f.mealBudgets=[budget(),{mealEventId:'removed',manualGrams:20}];
   f.events=[{id:'old',dayId:'d1',kind:'consume',supplyId:'can',order:10,grams:3,mealEventId:'removed'}];
   const pruned=pruneFuelPlanDays(f,new Set(),new Set(['breakfast']));
   assert.deepEqual(pruned.mealBudgets,[budget()]);assert.equal(pruned.events[0].mealEventId,undefined);
   assert.equal(f.events[0].mealEventId,'removed');
  });

  test('stove fuel compatibility appears in meal-linked consumption warning',()=>{
   const f=baseFuel();f.supplies=[supply('liquid','white-gas','bottle')];f.mealBudgets=[budget()];
   f.events=[{id:'burn',dayId:'d1',kind:'consume',supplyId:'liquid',order:10,grams:7.2,mealEventId:'breakfast',stoveId:'st1'}];
   assert.match(projectFuelMeals(food(),f,ids,gear).rows[0].warnings.join(' '),/not in the stove/);
  });
}

// fuel system
{
  const test = dep1.default;
  const assert = dep2.default;
  const { validateFuelPlan, projectFuelPlan } = dep7;
  const { projectFuelMeals } = dep10;
  const { projectFuelOutlook } = dep11;
  const { pruneFuelPlanDays, remapFuelPlanDays } = dep9;
  const { validateFoodPlan, emptyFoodPlan } = dep8;

  const days=['d1','d2'];
  const stove=()=>({id:'st',name:'Test stove',compatibleFuelTypes:[],gramsPerLiter:10,
   gramsPerSimmerMinute:0.8,extraGramsPerSnowMeltLiter:3});
  const supply=(starting=100)=>({id:'a',name:'Can',fuelType:'isobutane-mix',containerType:'canister',
   capacityGrams:230,startingGrams:starting,tareGrams:90,countContainerInPack:true});
  const food=()=>{const p=emptyFoodPlan();p.mealEvents=[{id:'m',dayId:'d1',slot:'dinner',label:'Soup',notes:'',audience:'group',serves:2,
   heated:true,requirements:['stove'],scenarioId:'default'}];return p;};
  const fuel=()=>({mode:'supplies',version:1,supplies:[supply()],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0}],
   reserveGrams:0,countContentsInPack:true,stoves:[stove()],mealBudgets:[{mealEventId:'m',stoveId:'st',heatedLiters:1,simmerMinutes:5,snowMeltLiters:2}],
   events:[{id:'e',kind:'consume',dayId:'d1',order:10,supplyId:'a',grams:5,mealEventId:'m',stoveId:'st'}],
   forecastSettings:{uncertaintyPercent:20,days:[{dayId:'d1',environmentalAdjustmentPercent:25,ambientC:-10,elevationMeters:2200,windExposure:'exposed'}]}});
  const row=(f=fuel())=>projectFuelMeals(food(),f,days).rows[0];

  test('schema preserves v121 plans and optional forecast settings stay absent',()=>{
   const f=fuel();delete f.forecastSettings;delete f.stoves[0].gramsPerSimmerMinute;delete f.stoves[0].extraGramsPerSnowMeltLiter;
   delete f.mealBudgets[0].simmerMinutes;delete f.mealBudgets[0].snowMeltLiters;
   assert.deepEqual(validateFuelPlan(f,days),f);
  });
  test('new forecast settings and activity rates survive Food Plan validation',()=>{
   const f=food();f.fuelPlan=fuel();assert.deepEqual(validateFoodPlan(f,days,[]).fuelPlan,f.fuelPlan);
  });
  test('heated, simmer and snow-melt components sum before the manual day adjustment',()=>{
   const r=row();assert.equal(r.baseEstimatedGrams,20);assert.equal(r.estimatedGrams,25);
   assert.equal(r.estimatedMinGrams,20);assert.equal(r.estimatedMaxGrams,30);
   assert.equal(r.scheduledGrams,5);assert.equal(r.missingGrams,20);
  });
  test('unknown simmer rate prevents a partial misleading estimate',()=>{
   const f=fuel();f.stoves[0].gramsPerSimmerMinute=null;
   const r=row(f);assert.equal(r.estimatedGrams,null);assert.match(r.warnings.join(' '),/Simmering requires/);
  });
  test('unknown incremental snow-melting rate does not silently become zero',()=>{
   const f=fuel();delete f.stoves[0].extraGramsPerSnowMeltLiter;
   assert.equal(row(f).estimatedGrams,null);
   assert.match(row(f).warnings.join(' '),/Snow melting requires/);
  });
  test('manual estimate overrides both stove rates and environmental adjustment',()=>{
   const f=fuel();f.mealBudgets[0].manualGrams=12;
   const r=row(f);assert.equal(r.baseEstimatedGrams,12);assert.equal(r.estimatedGrams,12);
   assert.equal(r.estimatedMinGrams,9.6);assert.equal(r.estimatedMaxGrams,14.4);
   assert.match(r.warnings.join(' '),/Manual fuel estimate overrides/);
  });
  test('environmental observations alone never change stove performance',()=>{
   const f=fuel();delete f.forecastSettings.days[0].environmentalAdjustmentPercent;
   assert.equal(row(f).estimatedGrams,20);
   f.forecastSettings.days[0].ambientC=-30;f.forecastSettings.days[0].elevationMeters=5000;
   assert.equal(row(f).estimatedGrams,20);
  });
  test('unset uncertainty never yields fake zero-width confidence interval',()=>{
   const f=fuel();f.forecastSettings.uncertaintyPercent=null;
   assert.equal(row(f).estimatedGrams,25);assert.equal(row(f).estimatedMinGrams,null);assert.equal(row(f).estimatedMaxGrams,null);
   assert.equal(projectFuelOutlook(food(),f,days).days[0].projectedEndWorstCaseGrams,null);
  });
  test('daily uncertainty override applies to its day, global default remains unchanged',()=>{
   const f=fuel();f.forecastSettings.days[0].uncertaintyPercent=50;
   assert.equal(row(f).estimatedMinGrams,12.5);assert.equal(row(f).estimatedMaxGrams,37.5);
   assert.equal(f.forecastSettings.uncertaintyPercent,20);
  });
  test('forecast replay has bounded totals and does not change authoritative ledger',()=>{
   const f=fuel(),snapshot=structuredClone(f);
   const output=projectFuelOutlook(food(),f,days);
   assert.deepEqual(f,snapshot);
   assert.equal(output.days[0].endGrams,95);
   assert.equal(output.days[0].unallocatedGrams,20);
   assert.equal(output.days[0].projectedEndBestCaseGrams,80); // 95 minus (20 - 5)
   assert.equal(output.days[0].projectedEndWorstCaseGrams,70); // 95 minus (30 - 5)
   assert.equal(output.days[1].projectedEndWorstCaseGrams,70);
   assert.equal(projectFuelPlan(f,days).days[1].endGrams,95);
  });
  test('forecast recognizes reserves and shortages under high demand',()=>{
   const f=fuel();f.supplies=[supply(22)];f.reserveGrams=12;
   const output=projectFuelOutlook(food(),f,days).days[0];
   assert.equal(output.endGrams,17);assert.equal(output.projectedEndWorstCaseGrams,0);
   assert.equal(output.projectedReserveGapWorstCaseGrams,12);
   assert.equal(output.projectedShortfallWorstCaseGrams,8);
   assert.match(output.warnings.join(' '),/cannot be fully met/);
  });
  test('forecast never double-counts a day with a manual daily total',()=>{
   const f=fuel();f.events=[];f.days=[{dayId:'d1',gramsUsed:5},{dayId:'d2',gramsUsed:0}];
   const result=projectFuelOutlook(food(),f,days);
   assert.equal(result.days[0].endGrams,95);
   assert.equal(result.days[0].projectedEndWorstCaseGrams,null);
   assert.match(result.days[0].warnings.join(' '),/may already include/);
  });
  test('unknown manual daily consumption blocks all subsequent bounded forecasts',()=>{
   const f=fuel();f.events=[];f.days=[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0}];
   const result=projectFuelOutlook(food(),f,days);
   assert.equal(result.days[0].projectedEndBestCaseGrams,null);
   assert.equal(result.days[1].projectedEndBestCaseGrams,null);
  });
  test('unknown event amount prevents a confidently exact remainder',()=>{
   const f=fuel();f.events[0].grams=null;
   const result=projectFuelOutlook(food(),f,days);
   assert.equal(result.days[0].endGrams,null);
   assert.equal(result.days[0].projectedEndWorstCaseGrams,null);
  });
  test('missing container tare makes carried-mass result unknown, not zero',()=>{
   const f=fuel();f.supplies[0].tareGrams=null;
   const result=projectFuelOutlook(food(),f,days);
   assert.equal(result.days[0].fuelCarriedEndGrams,null);
   assert.equal(result.days[0].peakFuelCarriedGrams,null);
   assert.equal(result.days[0].endGrams,95);
  });
  test('daily-use only known plan reports a useful peak after morning resupply',()=>{
   const f=fuel();f.events=[];f.mealBudgets=[];f.days=[{dayId:'d1',gramsUsed:15},{dayId:'d2',gramsUsed:0}];
   const original=projectFuelPlan(f,days);
   assert.equal(original.days[0].peakCarriedFuelMassGrams,190);
   assert.equal(projectFuelOutlook(food(),f,days).days[0].peakFuelCarriedGrams,190);
  });
  test('forecast settings are pruned and remapped when trip days change',()=>{
   const f=fuel();f.forecastSettings.days.push({dayId:'d2',environmentalAdjustmentPercent:10});
   const pruned=pruneFuelPlanDays(f,new Set(['d1']),new Set());
   assert.deepEqual(pruned.forecastSettings.days.map(d=>d.dayId),['d2']);
   const remapped=remapFuelPlanDays(pruned,new Map([['d2','new-day']]));
   assert.deepEqual(remapped.forecastSettings.days.map(d=>d.dayId),['new-day']);
   assert.equal(remapped.forecastSettings.uncertaintyPercent,20);
  });

  test('zero uncertainty and zero activity are valid explicit values',()=>{
   const f=fuel();f.forecastSettings.uncertaintyPercent=0;
   f.mealBudgets[0]={mealEventId:'m',stoveId:'st',heatedLiters:0,simmerMinutes:0,snowMeltLiters:0};
   const r=row(f);assert.equal(r.estimatedGrams,0);assert.equal(r.estimatedMinGrams,0);
   assert.equal(r.missingGrams,0);
  });

  test('mid-day arrival of unknown fuel never reports an exact peak carried mass',()=>{
   const f=fuel();f.supplies.push({id:'later',name:'Mystery canister',fuelType:'other',containerType:'canister',capacityGrams:null,startingGrams:null,tareGrams:80,countContainerInPack:true,arrivalEventId:'r'});
   f.events.push({id:'r',kind:'resupply',dayId:'d1',order:20,supplyId:'later'});
   const summary=projectFuelOutlook(food(),f,days);
   assert.equal(summary.days[0].peakFuelCarriedGrams,null);
   assert.equal(summary.days[0].endGrams,null);
  });
}

// fuel system


// fuel system
{
  const test = dep1.default;
  const assert = dep2.default;
  const { auditFuelPlan } = dep5;
  const { validateFuelPlan } = dep7;
  const { emptyFoodPlan } = dep8;
  const {exportFuelPlanCsv, exportPackCsv} = dep13;

  const days=['d1','d2'];
  const supply=(patch={})=>({id:'c1',name:'Small canister',fuelType:'isobutane-mix',containerType:'canister',capacityGrams:230,
    startingGrams:90,tareGrams:95,countContainerInPack:false,linkedGearItemId:'container',...patch});
  const plan=()=>({mode:'supplies',version:1,supplies:[supply()],countContentsInPack:true,reserveGrams:10,
    days:[{dayId:'d1',gramsUsed:20},{dayId:'d2',gramsUsed:30}]});
  const stop=(id,dayId='d1',time='12:00')=>({id,name:id,kind:'resupply',dayId,time,lat:49,lng:-123,elevationM:null});
  const context=()=>({dayIds:days,waypoints:[stop('s1'),stop('s2')],gear:[{id:'container',name:'Fuel container',quantity:1}],
    participants:[{id:'p1',name:'Person'}],meals:[{id:'m1',dayId:'d1',scenarioId:'default'}]});
  const exportData=(p=plan())=>{const food=emptyFoodPlan();food.fuelPlan=p;
    return {name:'Fuel report',days:days.map((id,i)=>({id,date:new Date(Date.UTC(2026,6,1+i))})),points:[stop('s1'),stop('s2')],
      logistics:{},bookings:[],packLines:[{name:'Fuel container',category:'Cooking',quantity:1,gramsEach:95,grams:95,weightClass:'base'}],foodPlan:food};};
  const codes=(p,c=context())=>auditFuelPlan(p,c).issues.map(i=>i.code);

  test('v124 audit is non-mutating and reports measured known plan as consistent',()=>{
    const p=plan(),snapshot=structuredClone(p);
    const r=auditFuelPlan(p,context());assert.equal(r.errors,0);assert.equal(r.warnings,0);
    assert.deepEqual(p,snapshot);
    assert.deepEqual(validateFuelPlan(p,days),p);
  });

  test('audit identifies missing equipment, insufficient Builder quantity and missing owner',()=>{
    const p=plan();p.supplies.push(supply({id:'c2',name:'Second canister',participantId:'ghost'}));
    const issue=codes(p);assert.ok(issue.includes('duplicate-container-reference'));assert.ok(issue.includes('missing-owner'));
    const c=context();c.gear=[];assert.ok(codes(p,c).includes('missing-container-gear'));
  });
  test('audit finds stale stop, wrong day, and reverse stop order in non-mutating ledger',()=>{
    const p=plan();p.days[0].gramsUsed=null;p.events=[
      {id:'e1',dayId:'d1',order:1,kind:'consume',supplyId:'c1',grams:10,waypointId:'s2'},
      {id:'e2',dayId:'d1',order:2,kind:'consume',supplyId:'c1',grams:10,waypointId:'s1'},
      {id:'e3',dayId:'d2',order:1,kind:'resupply',supplyId:'c1',waypointId:'deleted'}];
    // The last entry is intentionally an inconsistent editor state, not a validated persisted plan.
    const issue=codes(p);
    assert.ok(issue.includes('stop-order-conflict'));assert.ok(issue.includes('missing-stop'));
    p.events[0].dayId='d2';assert.ok(codes(p).includes('stop-day-mismatch'));
  });
  test('explicit stove incompatibility is identified, unverified compatibility is not invented',()=>{
    const p=plan();p.days[0].gramsUsed=null;
    p.stoves=[{id:'st',name:'Stove',compatibleFuelTypes:['alcohol'],compatibleContainerTypes:['bottle']}];
    p.events=[{id:'e1',dayId:'d1',order:1,kind:'consume',supplyId:'c1',grams:15,stoveId:'st'}];
    const issue=codes(p);assert.ok(issue.includes('fuel-incompatible'));assert.ok(issue.includes('connector-incompatible'));
    p.stoves[0].compatibleFuelTypes=[];p.stoves[0].compatibleContainerTypes=[];
    assert.ok(!codes(p).includes('fuel-incompatible'));
  });
  test('known shortage and reserve gap are reported separately from unknown demand',()=>{
    const p=plan();p.days[0].gramsUsed=95;p.reserveGrams=20;
    assert.ok(codes(p).includes('known-shortfall'));assert.ok(codes(p).includes('reserve-gap'));
    p.days[0].gramsUsed=null;
    assert.ok(codes(p).includes('unknown-balance'));
    assert.ok(!codes(p).includes('known-shortfall'));
  });

  test('unknown quantities remain blank in CSV rather than converting to zero',()=>{
    const p=plan();p.days[0].gramsUsed=null;p.supplies[0].startingGrams=null;
    const csv=exportFuelPlanCsv(exportData(p));
    assert.match(csv,/Unquantified supply or consumption/);
    assert.doesNotMatch(csv,/NaN|Infinity/);
  });

  test('fuel packing CSV includes contents once and excludes Builder-linked tare',()=>{
    const data=exportData(),csv=exportPackCsv(data);
    assert.match(csv,/Small canister · fuel contents/);
    assert.doesNotMatch(csv,/Small canister · empty container/);
    assert.match(csv,/"90"/);
    assert.match(csv,/"Fuel container"/);
  });
  test('fuel packing CSV uses container tare only if not included in Builder',()=>{
    const p=plan();delete p.supplies[0].linkedGearItemId;p.supplies[0].countContainerInPack=true;
    const csv=exportPackCsv(exportData(p));
    assert.match(csv,/Small canister · empty container/);
    assert.match(csv,/"95"/);
  });
  test('fuel supplies arriving later are not listed as departure packing contents',()=>{
    const p=plan();p.supplies.push(supply({id:'later',name:'LATER-FUEL',availableDayId:'d2'}));
    const csv=exportPackCsv(exportData(p));assert.doesNotMatch(csv,/LATER-FUEL/);
    const privateCsv=exportFuelPlanCsv(exportData(p),true);assert.match(privateCsv,/LATER-FUEL/);
  });

  test('audit warns about backwards clock ordering without changing event order',()=>{
    const p=plan();p.days[0].gramsUsed=null;
    p.events=[{id:'morning',dayId:'d1',kind:'consume',order:1,supplyId:'c1',grams:5,time:'12:00'},
      {id:'afternoon',dayId:'d1',kind:'consume',order:2,supplyId:'c1',grams:5,time:'09:00'}];
    assert.ok(codes(p).includes('clock-order-conflict'));
    assert.equal(p.events[0].id,'morning');
  });
  test('audit does not invent meal-day mismatch when meal roster was not supplied',()=>{
    const p=plan();p.days[0].gramsUsed=null;
    p.events=[{id:'e',dayId:'d1',kind:'consume',order:1,supplyId:'c1',grams:5,mealEventId:'m1'}];
    const c=context();delete c.meals;
    assert.ok(!codes(p,c).includes('meal-day-mismatch'));
  });
}

// fuel builder
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const {reconcileFuelBuilder,fuelGearKind}=load('lib/fuel-builder-links.ts');
  const {validateFuelPlan}=load('lib/fuel-system.ts');
  const {analyzePack}=load('lib/pack-analysis.ts');
  const empty=()=>({foods:[],meals:[]});
  const line=(id,subcategorySlug,quantity=1,name=id)=>({id,name,subcategorySlug,category:'Cooking',quantity,weightClass:'base',gramsEach:360,grams:360*quantity,priceEachCad:null,priceCad:null});
  const fuel=line('fuel-line','fuel',2,'Fuel canister');const stove=line('stove-line','stove',1,'Stove');
  const day='d1';
  test('catalog metadata reaches PackLine; nonfuel gear is not auto linked',()=>{const pack=analyzePack([{id:'fuel-line',quantity:2,isWorn:false,isConsumable:false,customCategory:null,gearNameSnapshot:null,weightSnapshot:null,priceSnapshot:null,gear:{name:'Fuel canister',weight_g:360,price_cad:12,category:{name:'Cooking'},subcategory:{slug:'fuel'}}}]);assert.equal(pack.lines[0].subcategorySlug,'fuel');assert.equal(fuelGearKind(pack.lines[0]),'fuel');assert.equal(fuelGearKind(line('pot','cookware')),undefined);assert.equal(fuelGearKind({...fuel,weightClass:'worn'}),undefined);});
  test('auto creates a fuel plan from gear with stable IDs and unknown quantities; stove data never guessed',()=>{const p=reconcileFuelBuilder(empty(),[fuel,stove,line('pot','cookware')]);assert.equal(p.fuelPlan.supplies.length,2);assert.equal(p.fuelPlan.stoves.length,1);assert.ok(p.fuelPlan.supplies.every(s=>s.linkedGearItemId===fuel.id&&s.startingGrams===null&&s.tareGrams===null&&!s.countContainerInPack));assert.deepEqual(p.fuelPlan.stoves[0].compatibleFuelTypes,[]);assert.equal(p.fuelPlan.stoves[0].gramsPerLiter,undefined);assert.equal(reconcileFuelBuilder(p,[fuel,stove]),p);assert.doesNotThrow(()=>validateFuelPlan(JSON.parse(JSON.stringify(p.fuelPlan)),[day]));});

  test('quantity reduction removes only untouched placeholders; recorded supplies and meal references survive',()=>{const p=reconcileFuelBuilder(empty(),[fuel,stove]);p.fuelPlan.supplies[0].startingGrams=90;const stoveId=p.fuelPlan.stoves[0].id;p.fuelPlan.mealBudgets=[{mealEventId:'meal',stoveId}];const q=reconcileFuelBuilder(p,[{...fuel,quantity:1}]);assert.equal(q.fuelPlan.supplies.length,1);assert.equal(q.fuelPlan.supplies[0].startingGrams,90);assert.equal(q.fuelPlan.stoves[0].id,stoveId);const r=reconcileFuelBuilder(q,[]);assert.equal(r.fuelPlan.supplies.length,1);assert.equal(r.fuelPlan.supplies[0].linkedGearItemId,fuel.id);assert.equal(reconcileFuelBuilder(r,[fuel]).fuelPlan.supplies.length,2);});
  test('manual record can replace an untouched automatic placeholder',()=>{const p=reconcileFuelBuilder(empty(),[{...fuel,quantity:1}]);p.fuelPlan.supplies.push({...p.fuelPlan.supplies[0],id:'manual',startingGrams:70});const q=reconcileFuelBuilder(p,[{...fuel,quantity:1}]);assert.deepEqual(q.fuelPlan.supplies.map(s=>s.id),['manual']);});
}

// Daily fuel editing (shared itinerary model)
{
 const require=suiteRequire;
 const {test}=require('node:test');const assert=require('node:assert/strict');
 const {loadSource}=require('./helpers/load-source.cjs');
 const {setDailyFuelUse,projectFuelPlan}=loadSource('lib/fuel-system.ts');
 test('daily edit preserves forecast assumptions, blank and zero are distinct',()=>{
  const p={version:1,mode:'supplies',countContentsInPack:true,reserveGrams:0,supplies:[],days:[{dayId:'d1',gramsUsed:null}],forecastSettings:{uncertaintyPercent:15,days:[{dayId:'d1',ambientC:4,notes:'old note'}]}};
  const zero=setDailyFuelUse(p,'d1',0);const blank=setDailyFuelUse(zero,'d1',null);assert.equal(zero.days[0].gramsUsed,0);assert.equal(blank.days[0].gramsUsed,null);assert.deepEqual(blank.forecastSettings,p.forecastSettings);assert.equal(projectFuelPlan(zero,['d1']).days[0].requestedGrams,0);assert.equal(projectFuelPlan(blank,['d1']).days[0].requestedGrams,null);
 });
 test('daily edit rejects invalid quantities and event-driven days',()=>{const p={version:1,mode:'supplies',countContentsInPack:true,reserveGrams:0,supplies:[],days:[]};for(const value of [-1,Infinity,NaN,100001])assert.throws(()=>setDailyFuelUse(p,'d',value),/Invalid/);const eventPlan={...p,events:[{id:'e',dayId:'d',kind:'consume',supplyId:'auto',grams:0,order:1}]};assert.throws(()=>setDailyFuelUse(eventPlan,'d',0),/Edit the fuel events/);assert.deepEqual(eventPlan.days,[]);});
}


