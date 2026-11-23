import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFoodPlan} from '../lib/food-plan.ts';
import {previewUnifiedScenario,compareUnifiedConsumablesScenario} from '../lib/unified-forecast-scenarios.ts';
import {normalizeConsumablesTimeline} from '../lib/unified-consumables.ts';
import {projectUnifiedCarriedMass} from '../lib/unified-consumables-mass.ts';
import {explainUnifiedForecast} from '../lib/unified-forecast-explain.ts';
import {createUnifiedVisualAnalysis} from '../lib/unified-visual-analysis.ts';

const D=['day1','day2','day3'];
const PACK={baseGrams:1500,consumableGrams:0,lines:[]};
const R=[{id:'town',name:'Town market',dayId:'day1',kind:'resupply'}];
const food=(startingUnits=1,gramsPerUnit=100)=>({id:'pouch',name:'Pouch',gramsPerUnit,startingUnits,unitType:'pouch',countInPack:true,packageGrams:10});
const meal=(id,dayId,slot='lunch')=>({id,dayId,slot,label:id,notes:'',audience:'person',serves:1,heated:false,requirements:[],scenarioId:'default'});
const ingredient=(id,dayId,units=1)=>({id:`ing-${id}`,eventId:id,foodId:'pouch',dayId,slot:'lunch',units});
const pickup=(p={})=>({id:'pick1',dayId:'day1',name:'Town pickup',status:'planned',order:2,notes:'',foodInventoryLinked:true,
 foodPosition:'after-lunch',waypointId:'town',lines:[{id:'food1',category:'food',foodId:'pouch',unit:'units',quantity:4,description:'Pouch'}],...p});
const water=(liters=2)=>({startingLiters:liters,countInPack:true,reserveLiters:0,
 containers:[{id:'bottle',name:'Bottle',kind:'clean',startingLiters:liters,capacityL:5}],events:[]});
const fuel=(g=100)=>({version:1,mode:'supplies',reserveGrams:0,countContentsInPack:true,
 supplies:[{id:'can',name:'Canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:g,capacityGrams:230,tareGrams:90,countContainerInPack:true}],
 days:D.map(dayId=>({dayId,gramsUsed:0})),events:[]});
const other=()=>({version:1,supplies:[{id:'sun',name:'Sunscreen',category:'Sun protection',unit:'mL',startingQuantity:70,capacity:100,gramsPerUnit:1,tareGrams:20,countContentsInPack:true,countTareInPack:true}],events:[]});
const demand=(category,percent)=>({kind:'demand',category,percent});
const pickupCase=(kind,extras={})=>({kind:'pickup',pickup:{id:'scenario',name:'What if',kind,eventId:'pick1',...extras}});
const compare=(p,s,days=D,route=R,pack=PACK)=>compareUnifiedConsumablesScenario(p,s,days,route,pack);

function allSystems(){const p=emptyFoodPlan();p.foods=[food(2)];p.water=water();p.fuelPlan=fuel();p.otherConsumables=other();return p;}

test('v138 resupply scenario is in-memory and never mutates source records',()=>{
 const p=allSystems();p.resupplyPlan={version:1,events:[pickup()]};const before=structuredClone(p);
 const c=compare(p,pickupCase('missed'));assert.equal(c.valid,true);assert.deepEqual(p,before);
 assert.deepEqual(p.resupplyPlan.events,[pickup()]);
});
test('v138 resupply scenario uses same canonical source projection as v137',()=>{
 const p=allSystems();p.resupplyPlan={version:1,events:[pickup()]};
 const c=compare(p,pickupCase('missed'));
 const mass=projectUnifiedCarriedMass(p,D,R,PACK);const timeline=normalizeConsumablesTimeline(p,D,R);
 const chart=createUnifiedVisualAnalysis(mass,explainUnifiedForecast(p,mass,timeline),timeline,R);
 assert.deepEqual(c.baseline,chart);
});
test('v138 saved pickup omission decreases inventory but never creates a duplicate pickup credit',()=>{
 const p=emptyFoodPlan();p.foods=[food(0)];p.resupplyPlan={version:1,events:[pickup()]};
 const c=compare(p,pickupCase('missed'));
 assert.equal(c.valid,true);assert.ok(c.baseline.days[0].knownEndGrams>c.alternative.days[0].knownEndGrams);
 assert.equal(c.baseline.days[0].pickupCount,1);
 assert.equal(c.alternative.days[0].pickupCount,1); // missed pickup still exists as a logistics marker
 assert.equal(c.alternative.days[0].events.filter(e=>e.isPickupMarker).every(e=>e.deltaGrams===0),true);
 assert.equal(c.baseline.days[0].events.filter(e=>e.isPickupMarker).every(e=>e.deltaGrams===0),true);
});
test('v138 Day 1 lunch remains before afternoon pickup in both forecasts',()=>{
 const p=emptyFoodPlan();p.foods=[food(0)];p.mealEvents=[meal('lunch','day1')];p.meals=[ingredient('lunch','day1')];p.resupplyPlan={version:1,events:[pickup()]};
 const c=compare(p,pickupCase('missed'));
 assert.ok(c.baselineKnownShortages>=1);assert.ok(c.alternativeKnownShortages>=1);
});
test('v138 missed pickup can create a new Day 1 dinner shortage',()=>{
 const p=emptyFoodPlan();p.foods=[food(0)];p.mealEvents=[meal('dinner','day1','dinner')];p.meals=[{...ingredient('dinner','day1'),slot:'dinner'}];p.resupplyPlan={version:1,events:[pickup()]};
 const c=compare(p,pickupCase('missed'));assert.equal(c.baselineKnownShortages,0);
 assert.equal(c.alternativeKnownShortages,1);
 assert.equal(c.newlyBlocking.length,1);
});
test('v138 delayed pickup shifts stock to the later day, not earlier meals',()=>{
 const p=emptyFoodPlan();p.foods=[food(0)];p.resupplyPlan={version:1,events:[pickup()]};
 const c=compare(p,pickupCase('delay',{delayDays:1}));
 assert.equal(c.valid,true);assert.ok(c.baseline.days[0].knownEndGrams>c.alternative.days[0].knownEndGrams);
 assert.equal(c.alternative.days[1].pickupCount,1);
});
test('v138 out-of-trip delayed pickup becomes missed without adding supplies',()=>{
 const p=emptyFoodPlan();p.foods=[food(0)];p.resupplyPlan={version:1,events:[pickup()]};
 const c=compare(p,pickupCase('delay',{delayDays:7}));
 assert.equal(c.valid,true);assert.equal(c.alternative.days[0].pickupCount,1); // missed pickup still exists as a logistics marker
 assert.equal(c.alternative.days[0].events.filter(e=>e.isPickupMarker).every(e=>e.deltaGrams===0),true);
 assert.match(c.warnings.join(' '),/after the trip/);
});
test('v138 partial pickup retains half planned receipt without extra credits',()=>{
 const p=emptyFoodPlan();p.foods=[food(0)];p.resupplyPlan={version:1,events:[pickup()]};
 const c=compare(p,pickupCase('partial',{receiptPercent:50}));
 assert.equal(c.valid,true);assert.equal(c.baseline.days[0].knownEndGrams-c.alternative.days[0].knownEndGrams,220);
});
test('v138 up-front food removes its original pickup event and changes Day 1 access',()=>{
 const p=emptyFoodPlan();p.foods=[food(0)];p.resupplyPlan={version:1,events:[pickup({...{dayId:'day2'}})]};
 const c=compare(p,pickupCase('upfront-food'));assert.equal(c.valid,true);
 assert.ok(c.alternative.days[0].knownEndGrams>c.baseline.days[0].knownEndGrams);
});
test('v138 missing pickup ID is an invalid no-op, not an invented delivery',()=>{
 const p=emptyFoodPlan();p.foods=[food(0)];p.resupplyPlan={version:1,events:[pickup()]};
 const c=compare(p,pickupCase('missed',{eventId:'unknown'}));
 assert.equal(c.valid,false);assert.deepEqual(c.baseline,c.alternative);assert.match(c.warnings.join(' '),/missing/);
});
test('v138 invalid delay duration cannot silently apply',()=>{
 const p=emptyFoodPlan();p.resupplyPlan={version:1,events:[pickup()]};
 for(const d of [-1,0,8,NaN,0.5]) assert.equal(previewUnifiedScenario(p,pickupCase('delay',{delayDays:d}),D).valid,false);
});
test('v138 invalid percentages cannot silently apply',()=>{
 const p=allSystems();for(const n of [-1,201,NaN,Infinity]) assert.equal(previewUnifiedScenario(p,demand('all',n),D).valid,false);
 for(const n of [-1,101,NaN])assert.equal(previewUnifiedScenario(p,pickupCase('partial',{receiptPercent:n}),D).valid,false);
});
test('v138 demand scenario scales active meal allocation, not starting inventory',()=>{
 const p=emptyFoodPlan();p.foods=[food(3)];p.mealEvents=[meal('lunch','day1')];p.meals=[ingredient('lunch','day1')];
 const alt=previewUnifiedScenario(p,demand('food',200),D);assert.equal(alt.valid,true);
 assert.equal(alt.plan.meals[0].units,2);assert.equal(alt.plan.foods[0].startingUnits,3);
 assert.equal(p.meals[0].units,1);
 const c=compare(p,demand('food',200));assert.equal(c.days[0].alternativeKnownEndGrams-c.days[0].baselineKnownEndGrams,-100);
 assert.equal(c.days[0].endDifferenceGrams,null); // No fuel/water plan; do not mislabel a known subtotal as complete
});
test('v138 inactive meal scenario is not scaled',()=>{
 const p=emptyFoodPlan();p.foods=[food(3)];p.mealEvents=[meal('lunch','day1'),{...meal('alt','day1'),scenarioId:'alternative'}];
 p.meals=[ingredient('lunch','day1'),ingredient('alt','day1')];
 const r=previewUnifiedScenario(p,demand('food',200),D);
 assert.equal(r.plan.meals[0].units,2);assert.equal(r.plan.meals[1].units,1);
});
test('v138 meal quantity overflow blocks impossible changes',()=>{
 const p=emptyFoodPlan();p.foods=[food(3)];p.mealEvents=[meal('lunch','day1')];p.meals=[ingredient('lunch','day1',9000)];
 assert.equal(previewUnifiedScenario(p,demand('food',200),D).valid,false);
});
test('v138 water event-mode consume volume scales and source refill remains unchanged',()=>{
 const p=emptyFoodPlan();p.water=water();p.water.events=[{id:'refill',dayId:'day1',position:0,kind:'refill',containerId:'bottle',liters:1,sourceQuality:'verified-potable'},
 {id:'drink',dayId:'day1',position:1,kind:'consume',containerId:'bottle',liters:1}];
 const r=previewUnifiedScenario(p,demand('water',150),D);assert.equal(r.valid,true);
 assert.equal(r.plan.water.events[0].liters,1);assert.equal(r.plan.water.events[1].liters,1.5);
 assert.equal(p.water.events[1].liters,1);
});
test('v138 water consumption above available reports source shortage',()=>{
 const p=emptyFoodPlan();p.water=water(1);p.water.events=[{id:'drink',dayId:'day1',position:1,kind:'consume',containerId:'bottle',liters:1}];
 const c=compare(p,demand('water',200));assert.equal(c.baselineKnownShortages,0);
 assert.ok(c.alternativeKnownShortages>=1);
});
test('v138 fuel daily usage and event usage scale while canister supply does not',()=>{
 const p=emptyFoodPlan();p.fuelPlan=fuel();p.fuelPlan.days[0].gramsUsed=20;
 p.fuelPlan.events=[{id:'boil',kind:'consume',dayId:'day2',order:1,supplyId:'can',grams:30}];
 const r=previewUnifiedScenario(p,demand('fuel',200),D);
 assert.equal(r.plan.fuelPlan.days[0].gramsUsed,40);assert.equal(r.plan.fuelPlan.events[0].grams,60);
 assert.equal(r.plan.fuelPlan.supplies[0].startingGrams,100);
});
test('v138 unknown fuel daily usage stays unknown and is not treated as zero',()=>{
 const p=emptyFoodPlan();p.fuelPlan=fuel(null);p.fuelPlan.days[0].gramsUsed=null;
 const r=previewUnifiedScenario(p,demand('fuel',150),D);
 assert.equal(r.plan.fuelPlan.days[0].gramsUsed,null);
 const c=compare(p,demand('fuel',150));assert.equal(c.days[0].endDifferenceGrams,null);
});
test('v138 other consumable use scales but does not scale replenishment',()=>{
 const p=emptyFoodPlan();p.otherConsumables=other();p.otherConsumables.events=[
 {id:'used',supplyId:'sun',dayId:'day1',order:0,kind:'use',quantity:10},
 {id:'replenish',supplyId:'sun',dayId:'day2',order:0,kind:'replenish',quantity:20}];
 const r=previewUnifiedScenario(p,demand('other',200),D);
 assert.equal(r.plan.otherConsumables.events[0].quantity,20);assert.equal(r.plan.otherConsumables.events[1].quantity,20);
});
test('v138 fractional physical pieces remain unmodified and produce a warning',()=>{
 const p=emptyFoodPlan();p.otherConsumables=other();p.otherConsumables.supplies[0].unit='piece';p.otherConsumables.supplies[0].gramsPerUnit=1;
 p.otherConsumables.events=[{id:'used',supplyId:'sun',dayId:'day1',order:0,kind:'use',quantity:1}];
 const r=previewUnifiedScenario(p,demand('other',150),D);
 assert.equal(r.valid,false);assert.equal(r.plan.otherConsumables.events[0].quantity,1);
 assert.match(r.warnings.join(' '),/fractional/);
});
test('v138 100% demand is an explicit no-op',()=>{
 const p=allSystems();p.water.events=[{id:'drink',dayId:'day1',position:0,kind:'consume',containerId:'bottle',liters:1}];
 const r=previewUnifiedScenario(p,demand('water',100),D);
 assert.equal(r.valid,false);assert.equal(r.affectedInputCount,0);
});
test('v138 empty itinerary has no fabricated mass peak',()=>{
 const p=allSystems();const c=compare(p,demand('all',150),[]);
 assert.equal(c.valid,false);assert.equal(c.peakDifferenceGrams,null);assert.equal(c.days.length,0);
});
test('v138 known complete final mass differences use mass projectors, not new weight math',()=>{
 const p=emptyFoodPlan();p.foods=[food(3)];p.mealEvents=[meal('lunch','day1')];p.meals=[ingredient('lunch','day1')];
 p.water=water(0);
 p.fuelPlan=fuel(0); // Fully measured zero fuel and explicit known daily usage
 const c=compare(p,demand('food',150));
 assert.equal(c.days[0].endDifferenceGrams,-50);
 assert.equal(c.alternativeEndGrams-c.baselineEndGrams,-50);
});
test('v138 unknown food weight suppresses falsely precise delta',()=>{
 const p=emptyFoodPlan();p.foods=[food(3,null)];p.mealEvents=[meal('lunch','day1')];p.meals=[ingredient('lunch','day1')];
 const c=compare(p,demand('food',150));
 assert.equal(c.endDifferenceGrams,null);assert.equal(c.days[0].endDifferenceGrams,null);
 assert.ok(c.baselineReadiness.unknownMass>0||c.baseline.days[0].incomplete);
});
test('v138 phase 8 produces prioritized actionable diagnostics',()=>{
 const p=emptyFoodPlan();p.foods=[food(0)];p.mealEvents=[meal('lunch','day1')];p.meals=[ingredient('lunch','day1')];
 const c=compare(p,demand('food',200));
 assert.ok(c.alternativeReadiness.blocking>=1);
 assert.equal(c.alternativeReadiness.top[0].severity,'blocking');
 assert.match(c.alternativeReadiness.top[0].nextStep,/Inspect/);
});
test('v138 never invents a global timestamp for mixed-source events',()=>{
 const p=allSystems();p.water.events=[{id:'sip',dayId:'day1',position:1,kind:'consume',containerId:'bottle',liters:1}];
 p.mealEvents=[meal('lunch','day1')];p.meals=[ingredient('lunch','day1')];
 const c=compare(p,demand('all',150));
 assert.equal(c.baseline.days[0].partialOrder,true);
 assert.equal(c.alternative.days[0].partialOrder,true);
 assert.match(c.warnings.join(' '),/order/);
});
test('v138 deterministic comparison is stable and does not mutate date/stop fields',()=>{
 const p=allSystems();p.resupplyPlan={version:1,events:[pickup()]};const before=structuredClone({p,R,D,PACK});
 const first=compare(p,pickupCase('delay',{delayDays:1}));const again=compare(p,pickupCase('delay',{delayDays:1}));
 assert.deepEqual(first,again);assert.deepEqual({p,R,D,PACK},before);
});

test('v138 saved Fuel scenario reuses its existing scenario engine without touching Food or Water',()=>{
 const p=allSystems();p.fuelPlan.days[0].gramsUsed=20;
 const before=structuredClone(p);
 const s={kind:'fuel-preset',fuel:{id:'fsc',name:'High usage',consumptionPercent:200,reserveGrams:null,startingOverrides:[]}};
 const result=previewUnifiedScenario(p,s,D);
 assert.equal(result.valid,true);
 assert.equal(result.plan.fuelPlan.days[0].gramsUsed,40);
 assert.deepEqual(result.plan.foods,p.foods);
 assert.deepEqual(result.plan.water,p.water);
 assert.deepEqual(p,before);
 const c=compare(p,s);
 assert.equal(c.valid,true);
 assert.equal(c.days[0].alternativeKnownEndGrams,c.baseline.days[0].knownEndGrams-20);
});
test('v138 Fuel scenario can change starting contents without changing canister tare',()=>{
 const p=allSystems();const s={kind:'fuel-preset',fuel:{id:'fsc',name:'Less fuel',consumptionPercent:100,reserveGrams:null,startingOverrides:[{supplyId:'can',grams:40}]}};
 const r=previewUnifiedScenario(p,s,D);
 assert.equal(r.valid,true);assert.equal(r.plan.fuelPlan.supplies[0].startingGrams,40);
 assert.equal(r.plan.fuelPlan.supplies[0].tareGrams,90);
 assert.equal(p.fuelPlan.supplies[0].startingGrams,100);
});
test('v138 invalid saved fuel reference remains a no-op',()=>{
 const p=allSystems();
 const s={kind:'fuel-preset',fuel:{id:'fsc',name:'Stale',consumptionPercent:100,reserveGrams:null,startingOverrides:[{supplyId:'missing',grams:40}]}};
 const result=previewUnifiedScenario(p,s,D);assert.equal(result.valid,false);assert.equal(result.plan,p);
});
test('v138 saved fuel scenario does not invent a unified pickup event to omit',()=>{
 const p=allSystems();p.resupplyPlan={version:1,events:[pickup()]};
 const s={kind:'fuel-preset',fuel:{id:'fsc',name:'Miss linked',consumptionPercent:100,reserveGrams:null,
   startingOverrides:[],omitResupplyEventId:'virtual-resupply'}};
 const result=previewUnifiedScenario(p,s,D);
 assert.equal(result.valid,false);assert.match(result.warnings.join(' '),/Unified pickup/);
});
test('v138 saved Fuel scenario absent Fuel plan is explicitly unsupported',()=>{
 const p=emptyFoodPlan();const s={kind:'fuel-preset',fuel:{id:'fsc',name:'No plan',consumptionPercent:200,reserveGrams:null,startingOverrides:[]}};
 const c=compare(p,s);assert.equal(c.valid,false);assert.deepEqual(c.baseline,c.alternative);
});
test('v138 saved Fuel scenario refuses contents above the measured canister capacity',()=>{
 const p=allSystems();const s={kind:'fuel-preset',fuel:{id:'fsc',name:'Oversized',consumptionPercent:100,reserveGrams:null,startingOverrides:[{supplyId:'can',grams:300}]}};
 const result=previewUnifiedScenario(p,s,D);assert.equal(result.valid,false);assert.equal(result.plan,p);
});

