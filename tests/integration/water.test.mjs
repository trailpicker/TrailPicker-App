// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/trip-resources-export.ts";
import * as dep4 from "../../lib/food-plan.ts";
import * as dep5 from "../../lib/water-system.ts";



import * as dep9 from "../../lib/water-advisory.ts";



// water export
{
  const test = dep1.default;
  const assert = dep2.default;
  const { exportWaterPlanCsv, printableTripHtml } = dep3;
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

  test('private water CSV includes event fulfillment and escapes spreadsheet formula notes',()=>{
   const csv=exportWaterPlanCsv(data(),true);
   assert.match(csv,/Event/);assert.match(csv,/cooking/);assert.match(csv,/0.25/);
   // Note cannot start a new CSV cell with = after CSV escaping.
   assert.match(csv,/Stop: Creek <danger>.*=HYPERLINK/);
  });
  test('printable water plan needs private flag and enabled resources, with escaped HTML',()=>{
   const payload=data();
   assert.doesNotMatch(printableTripHtml(payload,false),/Personal water plan|Bottle &lt;script&gt;/);
   const privateHtml=printableTripHtml(payload,true,{resources:true});
   assert.match(privateHtml,/Personal water plan/);assert.match(privateHtml,/Bottle &lt;script&gt;/);
   assert.match(privateHtml,/Creek &lt;danger&gt;/);
   assert.doesNotMatch(privateHtml,/<img onerror=|<script>/);
   assert.doesNotMatch(printableTripHtml(payload,true,{resources:false}),/Personal water plan/);
  });
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateWaterPlan} = dep5;

  const days=['d1','d2','d3'];

  const container=(id,kind,capacityL,startingLiters=0)=>({id,name:id,kind,capacityL,startingLiters});
  const water=()=>({startingLiters:2,countInPack:true,reserveLiters:0.5,
    containers:[container('bottle','clean',3,2),container('dirty','untreated',2,0)],events:[]});
  const ev=(id,dayId,position,kind,liters,containerId,extra={})=>({id,dayId,position,kind,liters,containerId,...extra});

  test('strict model rejects duplicate IDs, overfull starts, unknown fields, participants and too many containers',()=>{
    const p=water();p.containers[1].id='bottle';assert.throws(()=>validateWaterPlan(p,days),/Duplicate water container/);
    p.containers[1].id='dirty';p.containers[0].startingLiters=5;
    assert.throws(()=>validateWaterPlan(p,days),/Invalid water container/);
    p.containers[0].startingLiters=2;p.events=[ev('use','d1',1,'consume',1,'bottle',{participantId:'missing'})];
    assert.throws(()=>validateWaterPlan(p,days),/Invalid water event/);
    assert.equal(validateWaterPlan(p,days,[],['missing']).events[0].participantId,'missing');
    p.events[0].script='bad';assert.throws(()=>validateWaterPlan(p,days,[],['missing']),/Invalid water event/);
  });
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;
  const { validateWaterPlan, projectWaterPlan, readWaterPlan } = dep5;

  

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

    assert.deepEqual(validateWaterPlan(plan,days),plan);
    assert.deepEqual(readWaterPlan(plan),plan);
    const old=make();old.events=[event('treat','d1',1,'treat',0.5,'raw',{targetContainerId:'clean'})];
    assert.deepEqual(validateWaterPlan(old,days),old);
    const out=projectWaterPlan(old,days);
    assert.ok(out.days[0].warnings.some(w=>w.includes('method not specified')));
  });
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateWaterPlan, readWaterPlan} = dep5;

  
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
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;

  const { validateWaterPlan, projectWaterPlan, readWaterPlan } = dep5;

  const {simulateMissedRefill, scenarioScheduledEvents} = dep9;
  const days=['d1','d2'];
  const mk=()=>({startingLiters:1,countInPack:true,reserveLiters:.5,
   containers:[{id:'a',name:'Clean bottle',kind:'clean',capacityL:3,startingLiters:1},
   {id:'b',name:'Clean pouch',kind:'clean',capacityL:2,startingLiters:0},
   {id:'raw',name:'Dirty bag',kind:'untreated',capacityL:3,startingLiters:0}],events:[]});
  const e=(id,position,kind,liters,containerId,props={})=>({id,dayId:'d1',position,kind,liters,containerId,...props});
  const f={id:'filter1',name:'Trail filter',remainingCapacityLiters:1.2,linkedGearItemId:'gear1'};

  

  test('v117 filter data saves and reads without changing v114-v116 defaults',()=>{
   const plan=mk();assert.deepEqual(validateWaterPlan(plan,days),plan);
   plan.filters=[f];plan.events=[e('fill',1,'refill',2,'raw',{sourceQuality:'untreated'}),
   e('filter',2,'treat',1.1,'raw',{targetContainerId:'a',treatmentMethod:'filter',filterId:'filter1',treatmentGearItemId:'gear1'})];
   assert.deepEqual(validateWaterPlan(plan,days),plan);
   assert.deepEqual(readWaterPlan(plan),plan);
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
}

// water system
{
  const test = dep1.default;
  const assert = dep2.default;
  const {validateWaterPlan} = dep5;

  

  const { validateFoodPlan, emptyFoodPlan, readFoodPlan } = dep4;

  const route=[{id:'a',name:'Start',kind:'trailhead',dayId:'d1'},{id:'b',name:'Creek',kind:'water',dayId:'d1'},
   {id:'c',name:'Camp',kind:'camp',dayId:'d1'},{id:'d',name:'Morning',kind:'camp',dayId:'d2'}];
  const mk=()=>({startingLiters:2,countInPack:true,reserveLiters:0,
   containers:[{id:'bottle',name:'Bottle',capacityL:5,startingLiters:2,kind:'clean'}],events:[]});
  const ev=(id,position,waypointId,kind='consume')=>({id,dayId:'d1',position,waypointId,kind,liters:0.5,containerId:'bottle',
   ...(kind==='refill'?{sourceQuality:'verified-potable'}:{purpose:'cooking'})});

  test('cross-day link is rejected by strict validation; valid non-refill stop link saves',()=>{
   const p=mk();p.events=[ev('a1',1,'a')];assert.deepEqual(validateWaterPlan(p,['d1'],route),p);
   p.events=[ev('wrongday',1,'d')];assert.throws(()=>validateWaterPlan(p,['d1','d2'],route),/Invalid water event transfer/);
  });

  function food(){const base=emptyFoodPlan();base.mealParticipants=[{id:'p1',name:'Hiker 1'},{id:'p2',name:'Hiker 2'}];
   base.mealEvents=[{id:'m1',dayId:'d1',slot:'dinner',label:'Oats',notes:'',audience:'group',serves:2,portionMode:'per-person',heated:true,requirements:['water'],scenarioId:'default',waterLiters:0.4},
   {id:'m2',dayId:'d1',slot:'breakfast',label:'Coffee',notes:'',audience:'group',serves:2,portionMode:'total',heated:true,requirements:['water'],scenarioId:'default',waterLiters:0.5},
   {id:'m3',dayId:'d2',slot:'dinner',label:'Unknown',notes:'',audience:'group',serves:2,portionMode:'total',heated:true,requirements:['water'],scenarioId:'default'},
   {id:'m4',dayId:'d2',slot:'lunch',label:'Trail snack',notes:'',audience:'group',serves:2,portionMode:'total',heated:false,requirements:[],scenarioId:'default'}];
   return base;}

  test('water quantity validator supports optional waterLiters, rejects invalid values and round trips',()=>{
   const f=food();const valid=validateFoodPlan(f,['d1','d2'],route);
   assert.equal(valid.mealEvents[0].waterLiters,0.4);
   assert.equal(readFoodPlan({phase7:f}).mealEvents[0].waterLiters,0.4);
   f.mealEvents[0].waterLiters=-2;assert.throws(()=>validateFoodPlan(f,['d1','d2'],route),/Invalid meal event/);
   f.mealEvents[0].waterLiters=Infinity;assert.throws(()=>validateFoodPlan(f,['d1','d2'],route),/Invalid meal event/);
   f.mealEvents[0].waterLiters=undefined;
   assert.doesNotThrow(()=>validateFoodPlan(f,['d1','d2'],route));
  });
}

// water compatibility
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');
  
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const {createConsumablesReport}=load('lib/consumables-report.ts');
  const {waterCompatibilityFindings}=load('lib/water-compatibility.ts');
  const {findingFingerprint}=load('lib/finding-dismissals.ts');
  const days=['d1','d2'],settings={rateLpkm:.6,capacityL:3,reserveL:0},pack={baseGrams:0,consumableGrams:0,lines:[]};
  const points=()=>{const p=[{id:'a',name:'Start',dayId:'d1',kind:'trailhead',lat:49,lng:-123,elevationM:100},{id:'b',name:'Creek',dayId:'d1',kind:'water',lat:49.01,lng:-123,elevationM:100,resource:{refillConfirmed:true,waterReliability:'unknown'}},{id:'c',name:'Town',dayId:'d2',kind:'resupply',lat:49.02,lng:-123,elevationM:100},{id:'d',name:'End',dayId:'d2',kind:'camp',lat:49.03,lng:-123,elevationM:100}];p.slice(0,-1).forEach((x,i)=>{const y=p[i+1];x.trailToNext={toId:y.id,distanceM:4000,source:'gpx',ascentM:0,descentM:0,geometry:[[x.lat,x.lng],[y.lat,y.lng]],elevationsM:[100,100]};});return p;};
  const refill=(id,waypointId,dayId,liters=1)=>({id,dayId,position:2,kind:'refill',liters,containerId:'bottle',waypointId,sourceQuality:'verified-potable'});
  const plan=()=>({foods:[],meals:[],water:{startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:1,startingLiters:1}],events:[refill('ref','b','d1')]}});
  const report=(p=plan(),route=points(),people=2)=>createConsumablesReport(p,days,route,pack,{days:days.map((id,i)=>({id,date:new Date(Date.UTC(2026,6,i+1))})),logistics:{phase6:{settings}},people});
  const findings=(p=plan(),route=points(),people=2)=>waterCompatibilityFindings(report(p,route,people),settings,people,4);
  const has=(f,code)=>f.find(v=>v.id.startsWith('water-'+code+'-'));
  test('automatic consumption checks report shortages without crediting an unscheduled source',()=>{const p=plan();p.water.events=[refill('ref','c','d2')];const f=findings(p);const gap=has(f,'auto-shortfall');assert.equal(gap.level,'review');assert.ok(!f.some(v=>v.id.startsWith('water-source-')&&v.detail.includes('Creek')));assert.ok(f.every(v=>v.section==='compatibility'));});
  test('missing geometry is unknown rather than a manufactured shortage',()=>{const p=plan(),route=points();p.water.events=[];delete route[0].trailToNext;const f=findings(p,route);assert.equal(has(f,'auto-incomplete').level,'unknown');assert.ok(!has(f,'capacity'));});
  test('refill reliability uses saved reliability rather than obsolete selection; unavailable overrides old flag',()=>{const p=plan(),route=points();let f=findings(p,route);assert.equal(has(f,'source').level,'unknown');route[1].resource={waterReliability:'reliable',refillConfirmed:false};assert.ok(!has(findings(p,route),'source'));route[1].resource={waterReliability:'unavailable',refillConfirmed:true};assert.equal(has(findings(p,route),'source').level,'review');});
  test('fulfilled refill and recorded shortfall are different findings with stable identities',()=>{const manualFindings=p=>waterCompatibilityFindings(createConsumablesReport(p,days,points(),pack),settings,2,4);const p=plan();p.water.events.unshift({id:'use',dayId:'d1',position:1,kind:'consume',liters:.25,containerId:'bottle'});const before=JSON.stringify(p);const f=manualFindings(p);assert.match(has(f,'refill-gap').detail,/1 L requested, 0.25 L fulfilled/);assert.equal(JSON.stringify(p),before);assert.deepEqual(f,manualFindings(p));p.water.events[0].liters=.5;const next=has(manualFindings(p),'refill-gap');assert.equal(next.id,has(f,'refill-gap').id);assert.notEqual(findingFingerprint(next),findingFingerprint(has(f,'refill-gap')));p.water.events[0].liters=2;assert.match(has(manualFindings(p),'ledger-shortfall').detail,/1 L/);});
  test('first-stop and unplaced refill events retain source findings',()=>{const p=plan(),route=points();route[0].kind='water';route[0].resource={waterReliability:'unknown'};p.water.events=[refill('first','a','d1'),refill('unplaced',undefined,'d2')];const f=findings(p,route);assert.match(has(f,'source').detail,/Start/);assert.ok(has(f,'unplaced-refill'));});
  test('linked unknown receipt not counted as a planned refill, emits explicit finding',()=>{const p=plan();p.water.events=[];p.resupplyPlan={version:1,events:[{id:'pickup',dayId:'d2',waypointId:'c',name:'Town',status:'collected',order:10,notes:'',waterInventoryLinked:true,lines:[{id:'receipt',category:'water',description:'Water',unit:'L',quantity:1,waterContainerId:'bottle',waterSourceQuality:'verified-potable',waterPosition:12}]}]};const f=findings(p);assert.match(has(f,'receipt-unknown').detail,/Town/);assert.ok(!has(f,'refill-gap'));assert.ok(has(f,'auto-shortfall'));assert.equal(report(p).sources.linked.receipts.find(r=>r.eventId==='pickup'&&r.category==='water').requested,null);});
  test('report reuse avoids a second water projection and findings do not write inventory',()=>{const p=plan(),r=report(p);const water=r.sources.water;const before=JSON.stringify(r.plan);waterCompatibilityFindings(r,settings,2,4);assert.strictEqual(r.sources.water,water);assert.equal(JSON.stringify(r.plan),before);});

  test('pack intelligence central entry point uses private saved-route report and excludes public water data',()=>{
   // Mock ONLY the unrelated itinerary timing/solar boundary. The water engine, readWaypoints,
   // report facade, compatibility engine and finding conversion all execute actual source.
   const {evaluatePackIntelligence}=load('lib/pack-intelligence.ts',{'./itinerary-timing':{analyzeItineraryTimings:()=>({issues:[]}),ITINERARY_DEFAULT_BREAKS:{}},'./route-timing-preferences':{readRouteTimingPreferences:()=>({paceKmh:4,breaks:{}})}});
   const p=plan(),saved=points(),draft=points();delete draft[0].trailToNext;
   const build={people:2,minTemperature:null,conditions:null,startDate:null,endDate:null,routeWaypoints:draft,tripLogistics:{phase7:p,phase6:{settings}}};
   const dateDays=days.map((id,i)=>({id,date:new Date(Date.UTC(2026,6,i+1)),minTemperature:null,conditions:null,waterCarryL:null,waterSource:null,distanceKm:null,elevationGainM:null,campsite:null}));
   const waterOnly=r=>r.findings.filter(f=>f.id.startsWith('water-'));
   assert.equal(waterOnly(evaluatePackIntelligence(build,[],dateDays)).length,0);
   const fallback=waterOnly(evaluatePackIntelligence(build,[],dateDays,null,undefined,p,{savedRouteWaypoints:saved}));
   const shared=waterOnly(evaluatePackIntelligence(build,[],dateDays,null,undefined,p,{savedRouteWaypoints:saved,report:report(p,saved)}));
   assert.deepEqual(shared,fallback);assert.ok(has(shared,'auto-shortfall'));assert.ok(!has(shared,'auto-incomplete'));
   assert.ok(has(waterOnly(evaluatePackIntelligence(build,[],dateDays,null,undefined,p)),'auto-incomplete'));
  });
  test('invalid anchors are grouped in one finding even with a single waypoint',()=>{const p=plan(),route=points().slice(0,1);const f=findings(p,route);assert.ok(has(f,'anchor-audit'));assert.doesNotMatch(has(f,'anchor-audit').detail,/\bref\b/);});
}

// water itinerary
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');
  const {loadSource:load}=require('./helpers/load-source.cjs');
  
  
  const {reconcileWaterRoute}=load('lib/water-itinerary.ts');
  const {readWaterPlan, validateWaterPlan}=load('lib/water-system.ts');

  const days=['d1','d2'];const stop=(id,dayId='d1',kind='water')=>({id,name:id,kind,dayId,lat:49,lng:-123,elevationM:null});
  const route=[stop('a'),stop('b'),stop('c','d2')];
  const clean={id:'bottle',name:'Bottle',kind:'clean',capacityL:2,startingLiters:.5};
  const dirty={id:'pouch',name:'Pouch',kind:'untreated',capacityL:2,startingLiters:0};
  const plan=()=>({startingLiters:.5,countInPack:true,reserveLiters:.25,containers:[clean,dirty],events:[]});
  const refill=(id,waypointId='a',dayId='d1',position=1,containerId='bottle',sourceQuality='unknown')=>({id,waypointId,dayId,position,kind:'refill',containerId,sourceQuality,liters:.75});
  const use=(id,waypointId,dayId='d1',position=2)=>({id,...(waypointId?{waypointId}:{}),dayId,position,kind:'consume',containerId:'bottle',purpose:'drinking',liters:.1});
  
  

  

  test('same-stop refill and consumption survive persisted plan reading in either order',()=>{
   for(const events of [[refill('f'),use('u','a')],[use('u','a'),refill('f')]]){const p={...plan(),events};assert.deepEqual(readWaterPlan(JSON.parse(JSON.stringify(p))),p);}
   const legacy={...plan(),events:[refill('f'),use('u','a','d2')]};assert.deepEqual(readWaterPlan(legacy),legacy);assert.throws(()=>validateWaterPlan(legacy,days,route),/Invalid water event/);
  });

  test('overnight duplicate redirect retains non-refill events and matches actual saved day',()=>{
   const p={...plan(),events:[use('u','duplicate','d2')]};const nextRoute=[stop('main','d1','camp')];const next=reconcileWaterRoute(p,days,nextRoute,[],{duplicate:'main'});assert.equal(next.events[0].waypointId,'main');assert.equal(next.events[0].dayId,'d1');assert.deepEqual(validateWaterPlan(next,days,nextRoute),next);
  });

}

// water



