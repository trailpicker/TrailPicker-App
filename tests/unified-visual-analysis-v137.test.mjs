import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFoodPlan} from '../lib/food-plan.ts';
import {normalizeConsumablesTimeline} from '../lib/unified-consumables.ts';
import {projectUnifiedCarriedMass} from '../lib/unified-consumables-mass.ts';
import {explainUnifiedForecast} from '../lib/unified-forecast-explain.ts';
import {createUnifiedVisualAnalysis} from '../lib/unified-visual-analysis.ts';

const D=['day1','day2','day3'];
const PACK={baseGrams:1250,consumableGrams:0,lines:[]};
const food=(p={})=>({id:'oats',name:'Oat pouches',gramsPerUnit:100,startingUnits:1,unitType:'pouch',packageGrams:15,countInPack:true,...p});
const meal=(id,slot,dayId='day1')=>({id,dayId,slot,label:'Meal',notes:'',audience:'person',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'});
const ingredient=(id,slot,units=1,dayId='day1')=>({id:`ing-${id}`,eventId:id,dayId,slot,foodId:'oats',units});
const pickup=(p={})=>({id:'pickup',dayId:'day1',name:'Town resupply',status:'planned',order:3,notes:'',foodInventoryLinked:true,foodPosition:'after-lunch',waypointId:'town',lines:[{id:'line1',category:'food',foodId:'oats',description:'Oat pouches',unit:'units',quantity:4}],...p});
const water=(liters=1)=>({countInPack:true,startingLiters:0,reserveLiters:0,days:[],containers:[{id:'water',name:'Water bottle',startingLiters:liters,capacityL:3,kind:'clean'}],events:[]});
const fuel=()=>({version:1,mode:'supplies',reserveGrams:0,countContentsInPack:true,supplies:[{id:'canister',name:'Gas canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],days:D.map(dayId=>({dayId,gramsUsed:0})),events:[]});
const other=()=>({version:1,supplies:[{id:'sun',name:'Sunscreen',category:'Sun protection',unit:'mL',startingQuantity:70,capacity:100,gramsPerUnit:1.2,tareGrams:25,countContentsInPack:true,countTareInPack:true}],events:[]});
const route=[{id:'town',name:'Town store',kind:'resupply',dayId:'day1'}];
const visual=(p=emptyFoodPlan(),r=route)=>{
 const mass=projectUnifiedCarriedMass(p,D,r,PACK),timeline=normalizeConsumablesTimeline(p,D,r);
 const explanation=explainUnifiedForecast(p,mass,timeline);
 return {mass,timeline,explanation,chart:createUnifiedVisualAnalysis(mass,explanation,timeline,r)};
};

test('v137 empty project includes three days and no fictional supply events',()=>{
 const r=visual();assert.equal(r.chart.version,1);assert.equal(r.chart.days.length,3);
 assert.equal(r.chart.pickupMarkerCount,0);assert.equal(r.chart.events.length,0);
});
test('v137 charts never change the source plan or projection objects',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
 p.resupplyPlan={version:1,events:[pickup()]};const before=structuredClone(p);
 const report=visual(p);const massBefore=structuredClone(report.mass), timelineBefore=structuredClone(report.timeline);
 createUnifiedVisualAnalysis(report.mass,report.explanation,report.timeline,route);
 assert.deepEqual(p,before);assert.deepEqual(report.mass,massBefore);assert.deepEqual(report.timeline,timelineBefore);
});
test('v137 day end weight exactly equals authoritative mass projection',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.water=water();p.fuelPlan=fuel();p.otherConsumables=other();
 const {chart,mass}=visual(p);for(let i=0;i<3;i++){
  assert.equal(chart.days[i].knownEndGrams,mass.days[i].end.knownGrams);
  assert.equal(chart.days[i].knownStartGrams,mass.days[i].start.knownGrams);
  assert.equal(chart.days[i].peakUpperKnownGrams,mass.days[i].peakUpperKnownGrams);
 }
});
test('v137 composition sums to the known end-of-day subtotal without double counting',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.water=water();p.fuelPlan=fuel();p.otherConsumables=other();
 const {chart}=visual(p);for(const d of chart.days)
  assert.ok(Math.abs(d.groups.reduce((sum,g)=>sum+g.grams,0)-d.knownEndGrams)<0.001);
});
test('v137 mass categories separately retain food contents and packaging',()=>{
 const p=emptyFoodPlan();p.foods=[food()];const d=visual(p).chart.days[0];
 assert.equal(d.groups.find(g=>g.key==='food').grams,100);
 assert.equal(d.groups.find(g=>g.key==='retained').grams,15);
});
test('v137 unchanged Builder mass appears only in Builder category',()=>{
 const d=visual().chart.days[0];assert.equal(d.groups.find(g=>g.key==='builder').grams,1250);
 assert.equal(d.groups.find(g=>g.key==='food').grams,0);
});
test('v137 day selection indices match itinerary day order',()=>{
 const ds=visual().chart.days;assert.deepEqual(ds.map(d=>d.dayNumber),[1,2,3]);
 assert.deepEqual(ds.map(d=>d.dayId),D);
});
test('v137 display includes meal consumption event with its original ledger id',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
 const e=visual(p).chart.days[0].events.find(x=>x.sourceId==='ing-lunch');
 assert.equal(e.category,'food');assert.equal(e.kind,'consume');assert.equal(e.deltaGrams,-100);
 assert.match(e.calculation,/100 g/);
});
test('v137 lunch shortage before afternoon pickup stays a blocking diagnostic',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
 p.resupplyPlan={version:1,events:[pickup()]};const d=visual(p).chart.days[0];
 assert.ok(d.diagnostics.some(x=>x.status==='shortage'&&x.severity==='blocking'));
});
test('v137 pickup marker is never an extra mass addition',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.resupplyPlan={version:1,events:[pickup()]};
 const {chart}=visual(p);const d=chart.days[0];
 const markers=d.events.filter(e=>e.isPickupMarker);
 assert.equal(markers.length,1);assert.equal(markers[0].deltaGrams,0);
 assert.equal(chart.pickupMarkerCount,1);
 assert.equal(d.events.filter(e=>e.deltaGrams===460).length,1);
});
test('v137 stop names derive from existing route and never invent a new stop',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.resupplyPlan={version:1,events:[pickup()]};
 const {chart}=visual(p);const marker=chart.days[0].events.find(e=>e.isPickupMarker);
 assert.equal(marker.waypointId,'town');assert.equal(marker.waypointName,'Town store');
});
test('v137 missing stop name falls back to original waypoint reference',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.resupplyPlan={version:1,events:[pickup()]};
 const {chart}=visual(p,[{id:'town',kind:'resupply',dayId:'day1'}]);
 const marker=chart.days[0].events.find(e=>e.isPickupMarker);
 assert.equal(marker.waypointId,'town');assert.equal(marker.waypointName,undefined);
});
test('v137 pickup line and pickup marker keep their own stable references',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.resupplyPlan={version:1,events:[pickup()]};
 const events=visual(p).chart.days[0].events;
 assert.equal(new Set(events.map(e=>e.id)).size,events.length);
 assert.ok(events.some(e=>e.pickupId==='pickup'&&e.sourceId==='line1'));
});
test('v137 known changes are not converted to a fabricated global clock order',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.water=water();p.water.events=[{id:'sip',dayId:'day1',position:3,kind:'consume',containerId:'water',liters:0.2}];
 p.mealEvents=[meal('dinner','dinner')];p.meals=[ingredient('dinner','dinner')];
 const d=visual(p).chart.days[0];assert.equal(d.partialOrder,true);
 assert.ok(d.events.some(e=>e.timing==='meal-slot'));
 assert.ok(d.events.some(e=>e.timing==='local-order'));
});
test('v137 source clock is preserved when a fuel event has a recorded time',()=>{
 const p=emptyFoodPlan();p.fuelPlan=fuel();p.fuelPlan.events=[{id:'fuel-use',kind:'consume',supplyId:'canister',dayId:'day1',order:2,time:'18:30',grams:20}];
 const e=visual(p).chart.days[0].events.find(e=>e.sourceId==='fuel-use');
 assert.equal(e.clock,'18:30');assert.equal(e.timing,'clock');
});
test('v137 fuel container mass is counted once in the known day end',()=>{
 const p=emptyFoodPlan();p.fuelPlan=fuel();const d=visual(p).chart.days[0];
 assert.equal(d.groups.find(g=>g.key==='fuel').grams,100);
 assert.equal(d.groups.find(g=>g.key==='retained').grams,90);
});
test('v137 retained other waste stays grouped separately from contents',()=>{
 const p=emptyFoodPlan();p.otherConsumables=other();const d=visual(p).chart.days[0];
 assert.equal(d.groups.find(g=>g.key==='other').grams,84);
 assert.equal(d.groups.find(g=>g.key==='retained').grams,25);
});
test('v137 missing mass gets reported as incomplete, not converted to complete',()=>{
 const p=emptyFoodPlan();p.foods=[food({gramsPerUnit:null})];const {chart}=visual(p);
 assert.equal(chart.days[0].incomplete,true);assert.ok(chart.missingDayCount>0);
});
test('v137 unknown fuel quantity remains incomplete',()=>{
 const p=emptyFoodPlan();p.fuelPlan=fuel();p.fuelPlan.supplies[0].startingGrams=null;
 const d=visual(p).chart.days[0];assert.equal(d.incomplete,true);
});
test('v137 peak estimate is the mass source report bound, not a reconstructed timestamp',()=>{
 const p=emptyFoodPlan();p.water=water();const {chart,mass}=visual(p);
 assert.equal(chart.days[0].peakUpperKnownGrams,mass.days[0].peakUpperKnownGrams);
});
test('v137 source events preserve inventory balance scope without independent credits',()=>{
 const p=emptyFoodPlan();p.water=water();p.water.events=[{id:'drink',dayId:'day1',position:1,kind:'consume',containerId:'water',liters:0.5}];
 const e=visual(p).chart.days[0].events.find(x=>x.sourceId==='drink');
 assert.equal(e.inventoryDelta,-0.5);assert.equal(e.balanceAfter,0.5);
});
test('v137 participants are not given invented total pack weights',()=>{
 const p=emptyFoodPlan();p.water=water();p.water.events=[{id:'drink',dayId:'day1',position:1,kind:'consume',containerId:'water',liters:0.25,participantId:'hiker-1'}];
 const d=visual(p).chart.days[0];assert.equal(d.participantChanges.length,1);
 assert.equal(d.participantChanges[0].grams,-250);assert.equal(d.participantChanges[0].participantId,'hiker-1');
});
test('v137 days with no events have zero known additions and reductions',()=>{
 const d=visual().chart.days[1];assert.equal(d.knownIncreaseGrams,0);assert.equal(d.knownDecreaseGrams,0);
});
test('v137 mass breakdown uses a deterministic fixed six-group schema',()=>{
 const keys=visual().chart.days[0].groups.map(g=>g.key);
 assert.deepEqual(keys,['builder','food','water','fuel','other','retained']);
});
test('v137 repeat projections produce stable event identities and source order',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];p.resupplyPlan={version:1,events:[pickup()]};
 const a=visual(p).chart,b=visual(p).chart;
 assert.deepEqual(a,b);
});
test('v137 chart remains usable without any itinerary days',()=>{
 const p=emptyFoodPlan();const m=projectUnifiedCarriedMass(p,[],[],PACK),t=normalizeConsumablesTimeline(p,[],[]),e=explainUnifiedForecast(p,m,t);
 const result=createUnifiedVisualAnalysis(m,e,t,[]);
 assert.equal(result.days.length,0);assert.equal(result.maxKnownGrams,1);
});

