// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/fuel-system.ts";
import * as dep4 from "../../lib/food-plan.ts";
import * as dep5 from "../../lib/fuel-lifecycle.ts";
import * as dep6 from "../../lib/fuel-meals.ts";


import * as dep9 from "../../lib/fuel-audit.ts";
import * as dep10 from "../../lib/trip-resources-export.ts";


// fuel system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateFuelPlan, readFuelPlan} = dep3;

  const days=['day1','day2','day3'];
  const supply=(id,grams,options={})=>({id,name:id,fuelType:'isobutane-mix',containerType:'canister',startingGrams:grams,capacityGrams:230,
    tareGrams:100,countContainerInPack:true,...options});
  const fuel=(supplies=[supply('A',140)],usage=[{dayId:'day1',gramsUsed:70},{dayId:'day2',gramsUsed:70},{dayId:'day3',gramsUsed:0}])=>({mode:'supplies',version:1,supplies,days:usage,countContentsInPack:true,reserveGrams:10});

  test('fuel supply schema round trips with explicit null and refuses unknown fields',()=>{
   const f=fuel([supply('A',null,{capacityGrams:null,tareGrams:null,countContainerInPack:false})],[{dayId:'day1',gramsUsed:null}]);
   assert.deepEqual(validateFuelPlan(f,days),f);assert.deepEqual(readFuelPlan(f),f);
   assert.equal(readFuelPlan({...f,magic:1}),undefined);
   assert.throws(()=>validateFuelPlan({...f,supplies:[{...f.supplies[0],startingGrams:-1}]},days),/Invalid fuel supply/);
   assert.throws(()=>validateFuelPlan({...f,supplies:[{...f.supplies[0],startingGrams:500,capacityGrams:230}]},days),/Invalid fuel supply/);
   assert.throws(()=>validateFuelPlan({...f,supplies:[f.supplies[0],f.supplies[0]]},days),/Duplicate fuel supply/);
   assert.throws(()=>validateFuelPlan({...f,days:[{dayId:'deleted',gramsUsed:1}]},days),/Invalid fuel day/);
   assert.throws(()=>validateFuelPlan({...f,days:[{dayId:'day1',gramsUsed:1,preferredSupplyId:'deleted'}]},days),/Invalid fuel day/);
   assert.throws(()=>validateFuelPlan({...f,days:[{dayId:'day1',gramsUsed:1},{dayId:'day1',gramsUsed:2}]},days),/Duplicate fuel day/);
  });
}

// fuel system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateFuelPlan, readFuelPlan, projectFuelPlan, hasFuelConsumptionEvents} = dep3;
  const {remapFuelPlanDays} = dep5;
  const {emptyFoodPlan, validateFoodPlan, readFoodPlan} = dep4;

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

  test('invalid event inputs are rejected rather than disappearing from saved data',()=>{
   const base=plan([supply('a',20)]);
   const invalid=[event('a','consume','d1','a',10,{grams:-2}),event('a','resupply','d1','a',10,{grams:10}),
     event('a','consume','lost','a',10,{grams:2}),event('a','consume','d1','bad',10,{grams:2}),
     event('a','consume','d1','a',10,{grams:2,time:'99:99'}),event('a','consume','d1','a',10,{grams:2,hack:1}),
     event('a','handoff','d1','a',10,{grams:3})];
   for(const e of invalid)assert.throws(()=>validateFuelPlan({...base,events:[e]},days),/Invalid fuel event|Only fuel consumption/);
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
}

// fuel system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateFuelPlan, projectFuelPlan} = dep3;
  const {projectFuelMeals, scheduleMealFuel} = dep6;
  const {emptyFoodPlan, validateFoodPlan} = dep4;
  const {remapFuelPlanDays} = dep5;
  const ids=['d1','d2'];
  const supply=(id='can',fuelType='isobutane-mix',containerType='canister',grams=150)=>({id,name:id,fuelType,containerType,startingGrams:grams,capacityGrams:230,tareGrams:90,countContainerInPack:true});
  const stove=(extra={})=>({id:'st1',name:'Recorded cooking stove',compatibleFuelTypes:['isobutane-mix'],compatibleContainerTypes:['canister'],gramsPerLiter:12,linkedGearItemId:'gear-stove',...extra});
  const baseFuel=()=>({mode:'supplies',version:1,supplies:[supply()],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0}],reserveGrams:0,countContentsInPack:true,stoves:[stove()],events:[]});
  const food=()=>{const p=emptyFoodPlan();p.mealEvents=[{id:'breakfast',dayId:'d1',slot:'breakfast',label:'Oatmeal',notes:'',audience:'group',serves:2,heated:true,requirements:['stove','pot'],scenarioId:'default',waterLiters:0.3,portionMode:'per-person'}];return p;};
  const gear=[{id:'gear-stove',name:'Stove',quantity:1}];
  const budget=()=>({mealEventId:'breakfast',stoveId:'st1',heatedLiters:0.6});

  test('stove + meal budget persist through strict Food Plan validation',()=>{
   const f=food();f.fuelPlan=baseFuel();f.fuelPlan.mealBudgets=[budget()];
   const copy=validateFoodPlan(f,ids,[]);
   assert.deepEqual(copy.fuelPlan,f.fuelPlan);
   assert.equal(copy.fuelPlan.stoves[0].linkedGearItemId,'gear-stove');
  });
  test('strict validation rejects duplicate IDs, unexpected data, invalid rates, fake meal references',()=>{
   const f=baseFuel();
   const invalid=[{...f,stoves:[stove(),stove()]},
     {...f,stoves:[stove({gramsPerLiter:-3})]},
     {...f,stoves:[stove({gramsPerLiter:0})]},
     {...f,stoves:[stove({compatibleFuelTypes:['propane','propane']})]},
     {...f,stoves:[stove({compatibleContainerTypes:['invalid']})]},
     {...f,stoves:[stove({hacked:true})]},
     {...f,mealBudgets:[budget(),budget()]},
     {...f,mealBudgets:[{...budget(),stoveId:'bad'}]},
     {...f,mealBudgets:[{...budget(),manualGrams:-1}]},
     {...f,mealBudgets:[{...budget(),heatedLiters:Infinity}]},
   ];
   for(const bad of invalid)assert.throws(()=>validateFuelPlan(bad,ids),/Invalid|Duplicate/);
   assert.throws(()=>validateFuelPlan({...f,mealBudgets:[budget()]},ids,[],[],['other-meal']),/Invalid fuel meal budget/);
   const wrong=food();wrong.fuelPlan={...f,mealBudgets:[{mealEventId:'ghost',heatedLiters:1}]};
   assert.throws(()=>validateFoodPlan(wrong,ids,[]),/Invalid fuel meal budget/);
  });

  test('known daily totals prevent unsignalled duplicate debit',()=>{
   const f=baseFuel(); f.days[0].gramsUsed=30;f.mealBudgets=[budget()];
   assert.throws(()=>scheduleMealFuel(food(),f,ids,'breakfast',()=> 'bad'),/Convert the existing daily fuel total/);
   assert.equal(projectFuelPlan(f,ids).days[0].fulfilledGrams,30);
   const r=projectFuelMeals(food(),f,ids,gear).rows[0];
   assert.match(r.warnings.join(' '),/daily fuel total/);
  });

  test('duplicating a trip strips stale stove Builder links while preserving meal IDs',()=>{
   const f=baseFuel();f.mealBudgets=[budget()];
   const mapped=remapFuelPlanDays(f,new Map([['d1','x1'],['d2','x2']]),true);
   assert.equal(mapped.stoves[0].linkedGearItemId,undefined);
   assert.equal(mapped.mealBudgets[0].mealEventId,'breakfast');
   assert.equal(mapped.days[0].dayId,'x1');assert.equal(f.stoves[0].linkedGearItemId,'gear-stove');
  });
}

// fuel system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateFuelPlan} = dep3;

  

  

  const days=['d1','d2'];
  const stove=()=>({id:'st',name:'Test stove',compatibleFuelTypes:[],gramsPerLiter:10,
   gramsPerSimmerMinute:0.8,extraGramsPerSnowMeltLiter:3});
  const supply=(starting=100)=>({id:'a',name:'Can',fuelType:'isobutane-mix',containerType:'canister',
   capacityGrams:230,startingGrams:starting,tareGrams:90,countContainerInPack:true});

  const fuel=()=>({mode:'supplies',version:1,supplies:[supply()],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0}],
   reserveGrams:0,countContentsInPack:true,stoves:[stove()],mealBudgets:[{mealEventId:'m',stoveId:'st',heatedLiters:1,simmerMinutes:5,snowMeltLiters:2}],
   events:[{id:'e',kind:'consume',dayId:'d1',order:10,supplyId:'a',grams:5,mealEventId:'m',stoveId:'st'}],
   forecastSettings:{uncertaintyPercent:20,days:[{dayId:'d1',environmentalAdjustmentPercent:25,ambientC:-10,elevationMeters:2200,windExposure:'exposed'}]}});

  test('strict input validation rejects unsafe ranges and duplicate/day-stale records',()=>{
   const f=fuel();const wrong=[
    {...f,forecastSettings:{...f.forecastSettings,uncertaintyPercent:101}},
    {...f,forecastSettings:{...f.forecastSettings,uncertaintyPercent:-1}},
    {...f,forecastSettings:{...f.forecastSettings,days:[{dayId:'d1',environmentalAdjustmentPercent:301}]}},
    {...f,forecastSettings:{...f.forecastSettings,days:[{dayId:'d1',ambientC:-100}]}},
    {...f,forecastSettings:{...f.forecastSettings,days:[{dayId:'d1'},{dayId:'d1'}]}},
    {...f,forecastSettings:{...f.forecastSettings,days:[{dayId:'missing'}]}},
    {...f,stoves:[{...stove(),gramsPerSimmerMinute:-1}]},
    {...f,stoves:[{...stove(),extraGramsPerSnowMeltLiter:10001}]},
    {...f,mealBudgets:[{...f.mealBudgets[0],simmerMinutes:Infinity}]},
    {...f,mealBudgets:[{...f.mealBudgets[0],snowMeltLiters:-1}]},
   ];
   for(const bad of wrong)assert.throws(()=>validateFuelPlan(bad,days),/Invalid|Duplicate/);
  });
}

// fuel system


// fuel system
{
  const test = dep1.default;
  const assert = dep2.default;
  const { auditFuelPlan } = dep9;

  const { emptyFoodPlan } = dep4;
  const {exportFuelPlanCsv, printableTripHtml} = dep10;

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

  test('audit catches unverified tare and duplicate Builder tare counting',()=>{
    const p=plan();p.supplies[0].tareGrams=null;p.supplies[0].countContainerInPack=true;
    assert.ok(codes(p).includes('unknown-tare'));assert.ok(codes(p).includes('duplicate-tare'));
  });

  test('fuel CSV without private data shows daily summaries but never names, notes, stops or individual events',()=>{
    const p=plan();p.days[0].gramsUsed=null;
    p.events=[{id:'ev',dayId:'d1',order:10,kind:'consume',supplyId:'c1',grams:15,notes:'secret =SUM(1,2)',waypointId:'s1'}];
    p.supplies[0].name='PRIVATE-SUPPLY';p.supplies[0].notes='PRIVATE-NOTES';
    const csv=exportFuelPlanCsv(exportData(p));
    assert.match(csv,/Daily balance/);assert.match(csv,/75/);
    assert.doesNotMatch(csv,/PRIVATE|secret|s1|"Event"|"Supply"/);
  });
  test('private fuel CSV exposes event requested and fulfilled amounts and protects formula cells',()=>{
    const p=plan();p.days[0].gramsUsed=null;
    p.events=[{id:'ev',dayId:'d1',order:10,kind:'consume',supplyId:'c1',grams:15,waypointId:'s1',notes:'=HYPERLINK("bad")'}];
    p.supplies[0].name='=SUM(1,2)';
    const csv=exportFuelPlanCsv(exportData(p),true);
    assert.match(csv,/"Event"/);assert.match(csv,/"Supply"/);assert.match(csv,/"15"/);
    assert.match(csv,/"'=SUM\(1,2\)"/);
    assert.match(csv,/Stop: s1/);
    assert.match(csv,/=HYPERLINK/);
  });

  test('printable fuel ledger requires private flag AND packing section',()=>{
    const p=plan();p.supplies[0].name='<img onerror="x">';p.supplies[0].notes='<script>not-safe</script>';
    const data=exportData(p);
    assert.doesNotMatch(printableTripHtml(data,false),/Personal fuel plan|not-safe|&lt;img/);
    assert.doesNotMatch(printableTripHtml(data,true,{packing:false}),/Personal fuel plan|not-safe/);
    const html=printableTripHtml(data,true,{packing:true});
    assert.match(html,/Personal fuel plan/);assert.match(html,/&lt;img onerror=&quot;x&quot;&gt;/);
    assert.match(html,/&lt;script&gt;not-safe&lt;\/script&gt;/);
    assert.doesNotMatch(html,/<script>not-safe<\/script>|<img onerror/);
  });

  test('document export still escapes water and other content after fuel addition',()=>{
    const data=exportData();data.name='<script>bad</script>';
    assert.doesNotMatch(printableTripHtml(data,true),/<script>bad<\/script>/);
    assert.match(printableTripHtml(data,true),/&lt;script&gt;bad/);
  });
}

// fuel builder
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const {reconcileFuelBuilder}=load('lib/fuel-builder-links.ts');
  const {projectFuelPlan}=load('lib/fuel-system.ts');

  const empty=()=>({foods:[],meals:[]});
  const line=(id,subcategorySlug,quantity=1,name=id)=>({id,name,subcategorySlug,category:'Cooking',quantity,weightClass:'base',gramsEach:360,grams:360*quantity,priceEachCad:null,priceCad:null});
  const fuel=line('fuel-line','fuel',2,'Fuel canister');
  const day='d1';

  test('existing linked records retain amounts and prevent duplicate auto entries and tare',()=>{const p=reconcileFuelBuilder(empty(),[fuel]);const s=p.fuelPlan.supplies[0];s.startingGrams=90;s.tareGrams=60;s.countContainerInPack=true;s.participantId='person';p.fuelPlan.days=[{dayId:day,gramsUsed:10}];const next=reconcileFuelBuilder(p,[{...fuel,name:'Renamed'}]);assert.equal(next.fuelPlan.supplies[0].id,s.id);assert.equal(next.fuelPlan.supplies[0].startingGrams,90);assert.equal(next.fuelPlan.supplies[0].name,'Renamed');assert.equal(next.fuelPlan.supplies[0].participantId,undefined);assert.equal(projectFuelPlan(next.fuelPlan,[day]).initialTareKnownGrams,0);});

  test('ownership removal preserves consumption, arrival and recorded quantity',()=>{const p=reconcileFuelBuilder(empty(),[{...fuel,quantity:1}]);const s=p.fuelPlan.supplies[0];s.startingGrams=100;s.participantId='p';p.fuelPlan.events=[{id:'h',dayId:day,order:1,kind:'handoff',supplyId:s.id,participantId:'p'},{id:'c',dayId:day,order:2,kind:'consume',supplyId:s.id,grams:20}];const before=projectFuelPlan(p.fuelPlan,[day]);const q=reconcileFuelBuilder(p,[{...fuel,quantity:1}]);assert.deepEqual(q.fuelPlan.events.map(e=>e.id),['c']);assert.equal(projectFuelPlan(q.fuelPlan,[day]).days[0].endGrams,before.days[0].endGrams);assert.equal(q.fuelPlan.supplies[0].participantId,undefined);});
}

