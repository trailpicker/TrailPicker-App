// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/trip-resources-export.ts";
import * as dep4 from "../../lib/food-plan.ts";
import * as dep5 from "../../lib/water-system.ts";



import * as dep9 from "../../lib/water-advisory.ts";

import * as dep11 from "../../lib/water-itinerary.ts";



// water export
{
  const test = dep1.default;
  const assert = dep2.default;
  const {exportWaterPlanCsv} = dep3;
  const { emptyFoodPlan } = dep4;
  const data=()=>{
   const foodPlan=emptyFoodPlan();
   foodPlan.water={startingLiters:1,countInPack:true,reserveLiters:0,
     containers:[{id:'c',name:'Bottle <script>',kind:'clean',startingLiters:1,capacityL:2}],
     events:[{id:'e1',dayId:'d1',position:1,kind:'consume',purpose:'cooking',liters:0.25,containerId:'c',
       waypointId:'s1',note:'=HYPERLINK("http://malicious.example") <img onerror="bad">'}]};
   return {name:'Water export',days:[{id:'d1',date:new Date('2026-07-04T12:00:00Z')}],
   points:[{id:'s1',name:'Creek <danger>',kind:'water',dayId:'d1'}],logistics:{},bookings:[],packLines:[],foodPlan};
  };
  test('water CSV defaults to day summaries; no event, container or note detail leaks',()=>{
   const csv=exportWaterPlanCsv(data());
   assert.match(csv,/Daily balance/);assert.match(csv,/0.75/);
   assert.doesNotMatch(csv,/Bottle|HYPERLINK|<danger>|Event,/);
  });
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;
  const { validateWaterPlan, readWaterPlan, projectWaterPlan } = dep5;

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
    const out=projectWaterPlan(validated,days,route);
    assert.equal(out.days[0].cleanEndLiters,1.25);
    assert.equal(out.days[1].refilledLiters,1.5);
    assert.equal(out.days[1].treatedLiters,1.25);
    assert.equal(out.days[1].cleanEndLiters,1.5);
    assert.equal(out.days[1].untreatedEndLiters,0.25);
    assert.equal(out.days[2].endLiters,1.5);
    assert.equal(out.totalShortfallLiters,0);
    assert.ok(out.days[1].warnings.some(w=>/verify availability/i.test(w)));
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

  test('unavailable and seasonal route sources trigger warnings, even when linked to event',()=>{
    const p=water();p.events=[ev('x','d2',1,'refill',1,'dirty',{sourceQuality:'untreated',waypointId:'stream'})];
    const unavailable=projectWaterPlan(p,days,[{id:'stream',resource:{waterReliability:'unavailable',refillConfirmed:true}}]);
    assert.ok(unavailable.days[1].warnings.some(w=>w.includes('marked unavailable')));
    const seasonal=projectWaterPlan(p,days,[{id:'stream',resource:{waterReliability:'seasonal',refillConfirmed:false}}]);
    assert.ok(seasonal.days[1].warnings.some(w=>w.includes('seasonal')));
    assert.equal(unavailable.eventBalances[0].fulfilledLiters,0);
    assert.equal(unavailable.eventBalances[0].overflowLiters,0);
    assert.equal(seasonal.eventBalances[0].sourceAvailability,'conditional');
  });
  test('within-day peak reflects refill before later consumption',()=>{
    const p=water();p.events=[ev('a','d1',1,'refill',1,'bottle',{sourceQuality:'unknown'}),ev('b','d1',2,'consume',1.5,'bottle',{purpose:'drinking'})];
    assert.equal(projectWaterPlan(p,days).days[0].peakLiters,3);
    assert.equal(projectWaterPlan(p,days).days[0].endLiters,1.5);
  });
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateWaterPlan, projectWaterPlan} = dep5;
  

  const days=['d1','d2'];
  const c=(id,kind,capacityL,startingLiters=0)=>({id,name:id,kind,capacityL,startingLiters});
  const make=()=>({startingLiters:1,countInPack:true,reserveLiters:.5,
    containers:[c('clean','clean',3,1),c('raw','untreated',3,0)],events:[]});
  const event=(id,dayId,position,kind,liters,containerId,extra={})=>({id,dayId,position,kind,liters,containerId,...extra});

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
    assert.throws(()=>validateWaterPlan(plan,days),/Invalid water plan/);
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

  
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateWaterPlan, projectWaterPlan} = dep5;
  

  const days=['d1','d2'];
  const blank=()=>({startingLiters:1,countInPack:true,reserveLiters:.5,
    containers:[{id:'clean',name:'Clean bottle',kind:'clean',capacityL:3,startingLiters:1},
      {id:'dirty',name:'Dirty bottle',kind:'untreated',capacityL:3,startingLiters:0}],events:[]});
  const event=(id,dayId,position,kind,liters,containerId,extras={})=>({id,dayId,position,kind,liters,containerId,...extras});
  const supply={id:'tabs',name:'Manufacturer tablets',startingUnits:2,litersPerUnit:1};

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

  
  
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;

  const {projectWaterPlan} = dep5;
  
  const {adviseCleanContainerFill, reviewTreatmentGear} = dep9;
  const days=['d1','d2'];
  const mk=()=>({startingLiters:1,countInPack:true,reserveLiters:.5,
   containers:[{id:'a',name:'Clean bottle',kind:'clean',capacityL:3,startingLiters:1},
   {id:'b',name:'Clean pouch',kind:'clean',capacityL:2,startingLiters:0},
   {id:'raw',name:'Dirty bag',kind:'untreated',capacityL:3,startingLiters:0}],events:[]});
  const e=(id,position,kind,liters,containerId,props={})=>({id,dayId:'d1',position,kind,liters,containerId,...props});
  const f={id:'filter1',name:'Trail filter',remainingCapacityLiters:1.2,linkedGearItemId:'gear1'};
  
  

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
   const p=mk();p.filters=[{...f,remainingCapacityLiters:0,capacityTrackingEnabled:true}];p.events=[e('fill',1,'refill',2,'raw',{sourceQuality:'untreated'}),
   e('filter',2,'treat',1,'raw',{targetContainerId:'a',treatmentMethod:'filter',filterId:'filter1'}),
   e('drink',3,'consume',.5,'a')];
   const r=projectWaterPlan(p,days);
   assert.equal(r.eventBalances[1].fulfilledLiters,0);
   assert.equal(r.eventBalances[2].fulfilledLiters,.5);
   assert.equal(r.days[0].shortfallLiters,1);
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

  
  test('v117 equipment advisory flags missing gear and mismatched filter links but not unproven suitability',()=>{
   const p=mk();p.filters=[f];p.events=[e('t1',1,'treat',1,'raw',{targetContainerId:'a',treatmentMethod:'filter',filterId:'filter1',treatmentGearItemId:'other'})];
   let issues=reviewTreatmentGear(p,[{id:'gear1',name:'Filter',quantity:1},{id:'other',name:'Other',quantity:1}]);
   assert.ok(issues.some(i=>i.message.includes('different Builder gear')));
   p.events[0].treatmentGearItemId='gear1';
   assert.deepEqual(reviewTreatmentGear(p,[{id:'gear1',name:'Filter',quantity:1}]),[]);
   issues=reviewTreatmentGear(p,[{id:'gear1',name:'Filter',quantity:0}]);
   assert.ok(issues.some(i=>i.message.includes('zero quantity')));
  });
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {projectWaterPlan} = dep5;
  
  const { auditWaterItinerary, alignWaterEventsToItinerary } = dep11;
  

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

  
  

  

  test('water source balances reflect the LAST event linked to a stop in ledger order',async()=>{
   const {summarizeWaterStopBalances}=await import("../../lib/water-itinerary.ts");
   const plan=mk();plan.events=[ev('drink',10,'a'),ev('refill',20,'b','refill'),ev('drink2',30,'b')];
   const projection=projectWaterPlan(plan,['d1']);
   const report=summarizeWaterStopBalances(plan,projection);
   assert.equal(report.find(s=>s.stopId==='a').cleanAfterLiters,1.5);
   assert.equal(report.find(s=>s.stopId==='b').eventCount,2);
   assert.equal(report.find(s=>s.stopId==='b').cleanAfterLiters,1.5);
   assert.equal(report.find(s=>s.stopId==='b').lastEventId,'drink2');
  });

  
  
}

// water layout
{
  const test = dep1.default;
  const assert = dep2.default;

  
  
  const { auditWaterItinerary, alignWaterEventsToItinerary } = dep11;

  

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
}

// water consolidation
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const model=load('lib/water-assessment-view.ts');
  const {createConsumablesReport}=load('lib/consumables-report.ts');
  const days=['d1','d2'],pack={baseGrams:0,consumableGrams:0,lines:[]};
  const points=()=>{const p=[{id:'a',name:'Start',dayId:'d1',kind:'trailhead',lat:49,lng:-123},{id:'b',name:'Creek',dayId:'d1',kind:'water',lat:49.01,lng:-123,resource:{refillConfirmed:true,waterReliability:'reliable'}},{id:'c',name:'Town',dayId:'d2',kind:'resupply',lat:49.02,lng:-123},{id:'d',name:'End',dayId:'d2',kind:'camp',lat:49.03,lng:-123}];p.slice(0,-1).forEach((x,i)=>{const y=p[i+1];x.trailToNext={toId:y.id,distanceM:4000,source:"gpx",ascentM:0,descentM:0,geometry:[[x.lat,x.lng],[y.lat,y.lng]],elevationsM:[100,100]};});return p;};
  const fixture=()=>({foods:[],meals:[],water:{startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:3,startingLiters:1}],events:[{id:'refill-a',dayId:'d2',position:1,kind:'refill',liters:1,containerId:'bottle',waypointId:'c',sourceQuality:'verified-potable'},{id:'use-a',dayId:'d1',position:1,kind:'consume',liters:.25,containerId:'bottle'}]}});
  const report=(p=fixture(),route=points())=>createConsumablesReport(p,days,route,pack);
  
  
  test('shared projection supplies stop outcome without mutations',()=>{const p=fixture(),before=JSON.stringify(p),r=report(p),stops=model.waterStopSummaries(r);assert.equal(stops.get('c').balance.cleanAfterLiters,1.75);assert.equal(stops.get('c').fulfilled,1);assert.equal(JSON.stringify(p),before);assert.match(model.waterNotice('Refill refill-a: verify source.',r),/Town/);assert.doesNotMatch(model.waterNotice('Refill refill-a: verify source.',r),/refill-a/);});
  
  
}

// water itinerary
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');
  const {loadSource:load}=require('./helpers/load-source.cjs');
  
  
  const {isMappedWaterRefill, waterRouteImpact, reconcileWaterRoute, auditWaterItinerary}=load('lib/water-itinerary.ts');
  const {validateWaterPlan, projectWaterPlan}=load('lib/water-system.ts');
  const {compactDayRouteSummary}=load('lib/route-day-summary.ts');
  const days=['d1','d2'];const stop=(id,dayId='d1',kind='water')=>({id,name:id,kind,dayId,lat:49,lng:-123,elevationM:null});
  const route=[stop('a'),stop('b'),stop('c','d2')];
  const clean={id:'bottle',name:'Bottle',kind:'clean',capacityL:2,startingLiters:.5};
  const dirty={id:'pouch',name:'Pouch',kind:'untreated',capacityL:2,startingLiters:0};
  const plan=()=>({startingLiters:.5,countInPack:true,reserveLiters:.25,containers:[clean,dirty],events:[]});
  const refill=(id,waypointId='a',dayId='d1',position=1,containerId='bottle',sourceQuality='unknown')=>({id,waypointId,dayId,position,kind:'refill',containerId,sourceQuality,liters:.75});
  const use=(id,waypointId,dayId='d1',position=2)=>({id,...(waypointId?{waypointId}:{}),dayId,position,kind:'consume',containerId:'bottle',purpose:'drinking',liters:.1});
  
  const order=(p,d)=>p.events.filter(e=>e.dayId===d).sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id)).map(e=>e.id);

  
  
  

  test('source reliability changes do not add, delete or change the amount of water events',()=>{
   const p={...plan(),events:[refill('f')]};const newRoute=route.map(s=>({...s,resource:{waterReliability:'unavailable',refillConfirmed:false}}));assert.strictEqual(reconcileWaterRoute(p,days,newRoute),p);
   const projection=projectWaterPlan(p,days,newRoute);assert.equal(p.events[0].liters,.75);assert.equal(projection.days[0].refilledLiters,0);const trace=projection.eventBalances.find(e=>e.id==='f');assert.equal(trace.requestedLiters,.75);assert.equal(trace.fulfilledLiters,0);assert.equal(trace.sourceAvailability,'unavailable');assert.match(JSON.stringify(projection),/unavailable/i);
  });
  test('moving a water stop to a different day migrates all linked water events and keeps the other events',()=>{
   const p={...plan(),events:[refill('f'),use('u','a'),use('keep',undefined,'d1',3),use('d2u',undefined,'d2',4),refill('other','c','d2',5)]};const nextRoute=[stop('b'),stop('a','d2'),stop('c','d2')];
   assert.deepEqual(waterRouteImpact(p,days,nextRoute),{detachIds:[],movedIds:['f','u']});const next=reconcileWaterRoute(p,days,nextRoute);
   assert.deepEqual(order(next,'d1'),['keep']);assert.deepEqual(order(next,'d2'),['d2u','f','u','other']);assert.deepEqual(next.events.find(e=>e.id==='f'),{...p.events[0],dayId:'d2',position:2});
   assert.deepEqual(validateWaterPlan(next,days,nextRoute),next);assert.strictEqual(reconcileWaterRoute(next,days,nextRoute),next);
  });
  test('within-day reorder preserves unmapped slots and existing per-stop sequence',()=>{
   const p={...plan(),events:[refill('f'),use('u','a'),use('free',undefined,'d1',3),refill('b1','b','d1',4)]};const nextRoute=[route[1],route[0],route[2]];const next=reconcileWaterRoute(p,days,nextRoute);assert.deepEqual(order(next,'d1'),['b1','f','free','u']);assert.equal(auditWaterItinerary(next,days,nextRoute).reorderedCount,0);
  });
  
  test('refills at resupply locations remain valid daily records; a changed camp stops being a refill anchor',()=>{
   const p={...plan(),events:[refill('f')]};const resupply=[stop('a','d1','resupply')];assert.equal(isMappedWaterRefill(p.events[0],resupply),false);assert.strictEqual(reconcileWaterRoute(p,days,resupply),p);assert.deepEqual(validateWaterPlan(p,days,resupply),p);
   assert.deepEqual(waterRouteImpact(p,days,[stop('a','d1','camp')]).detachIds,['f']);assert.equal(isMappedWaterRefill(p.events[0],route),true);
  });

  function actionsHarness(water){const previous={phase7:{foods:[{id:'f1'}],water,fuelPlan:{preserve:'fuel'},resupplyPlan:{preserve:'resupply'}},phase6:{bookings:[],settings:{rateLpkm:.5,reserveL:.25,capacityL:4}},custom:{keep:true}};const writes=[];const tripDays=days.map((id,i)=>({id,date:new Date(Date.UTC(2026,7,i+1))}));const tx={tripDay:{findMany:async({where})=>where.id?.in?tripDays.filter(d=>where.id.in.includes(d.id)):tripDays,update:async()=>({})},build:{findUnique:async()=>({tripLogistics:previous,routeWaypoints:route}),update:async v=>writes.push(v)}};
   const actions=load('lib/trip-planner-actions.ts',{'@/lib/build-edit-tokens':suiteRequire('./helpers/edit-boundary.cjs'),'@/lib/build-access':{requireBuildAccess:async()=>({userId:'owner'})},'next/cache':{revalidatePath:()=>{}},'@/lib/destinations':{},'@/lib/trip':{},'@/lib/trip-planner':{},'@/lib/build-history':{mutateBuildWithRevision:async(_id,_user,_type,_label,fn)=>fn(tx)},'@/lib/build-validation':{},'@/lib/itinerary-links':{validatedRoute:p=>p},'@/lib/overnight-handoffs':{consolidateOvernightStops:p=>({points:p,replacedIds:{}})},'@/lib/route-metrics':{computeRouteMetrics:()=>({dayMetrics:[]}),routeDaySummaryUpdates:()=>[],DEFAULT_HIKING_PACE_KMH:4},'@/lib/trip-resources':{readPrivateResources:r=>r.phase6},'@/lib/trip-arrangements':{},'@/lib/food-plan':{readFoodPlan:()=>({mealParticipants:[]}),validateFoodPlan:p=>p},'@/lib/route-timing-preferences':{}});
   const save=(points,detach=[])=>{const f=new FormData();f.set('buildId','owned');f.set('waypoints',JSON.stringify(points));f.set('detachWaterEventIds',JSON.stringify(detach));return actions.saveTripRoute(f);};return {writes,previous,save};}
  test('server route action writes reconciled water and route together, preserves all other logistics',async()=>{const h=actionsHarness({...plan(),events:[refill('f')]});const newRoute=[stop('a','d2'),route[1],route[2]];const result=await h.save(newRoute);assert.equal(h.writes.length,1);const data=h.writes[0].data;assert.deepEqual(data.routeWaypoints,newRoute);assert.equal(data.tripLogistics.phase7.water.events[0].dayId,'d2');assert.deepEqual(data.tripLogistics.phase7.foods,h.previous.phase7.foods);assert.deepEqual(data.tripLogistics.phase7.fuelPlan,h.previous.phase7.fuelPlan);assert.deepEqual(data.tripLogistics.phase7.resupplyPlan,h.previous.phase7.resupplyPlan);assert.deepEqual(data.tripLogistics.custom,h.previous.custom);assert.deepEqual(result.water,data.tripLogistics.phase7.water);});
  test('server rejects unapproved detachment before write and commits only explicitly accepted detach IDs',async()=>{const h=actionsHarness({...plan(),events:[refill('f')]});await assert.rejects(h.save([route[1],route[2]]),/Resolve them/);assert.equal(h.writes.length,0);await h.save([route[1],route[2]],['f']);assert.equal(h.writes.length,1);assert.equal(h.writes[0].data.tripLogistics.phase7.water.events[0].waypointId,undefined);});
  test('route statistics compact sample-based estimates and preserve unknown/partial status',()=>{const metric={distanceM:14700,knownAscentM:1307,knownDescentM:26,segments:1,climbedSegments:1,sampleDerivedSegments:1,estimatedMinutes:305,straightLineDistanceM:0,unresolvedLinks:0};assert.equal(compactDayRouteSummary(metric).text,'14.7 km · ↑ ~1,307 m · ↓ ~26 m · ~5h 5m');assert.match(compactDayRouteSummary(metric).title,/estimated from samples/);assert.equal(compactDayRouteSummary({...metric,climbedSegments:0,estimatedMinutes:null,unresolvedLinks:1}).text,'≥ 14.7 km · Elevation unknown · Partial data');});
}

// water



