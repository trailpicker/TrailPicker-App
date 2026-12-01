y
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFoodPlan} from '../lib/food-plan.ts';
import {projectUnifiedCarriedMass} from '../lib/unified-consumables-mass.ts';
import {normalizeConsumablesTimeline} from '../lib/unified-consumables.ts';
import {explainUnifiedForecast} from '../lib/unified-forecast-explain.ts';

const D=['d1','d2','d3'];
const PACK={baseGrams:0,consumableGrams:0,lines:[]};
const food=(props={})=>({id:'oats',name:'Oats',gramsPerUnit:100,startingUnits:1,unitType:'pouch',packageGrams:15,countInPack:true,...props});
const meal=(id,slot,dayId='d1')=>({id,dayId,slot,label:'Meal',notes:'',audience:'person',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'});
const ingredient=(id,slot,units=1,dayId='d1')=>({id:`ing-${id}`,eventId:id,dayId,slot,foodId:'oats',units});
const pickup=(props={})=>({id:'resupply',dayId:'d1',name:'Hut pickup',status:'planned',order:3,notes:'',foodInventoryLinked:true,foodPosition:'after-lunch',lines:[{id:'line1',category:'food',foodId:'oats',description:'Oats',unit:'units',quantity:4}],...props});
const water=(liters=1)=>({countInPack:true,startingLiters:0,reserveLiters:0,days:[],containers:[{id:'b',name:'Bottle',startingLiters:liters,capacityL:3,kind:'clean'}],events:[]});
const fuel=()=>({version:1,mode:'supplies',reserveGrams:0,countContentsInPack:true,supplies:[{id:'fuel',name:'Mixed gas',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],days:D.map(dayId=>({dayId,gramsUsed:0})),events:[]});
const other=()=>({version:1,supplies:[{id:'sun',name:'Sunscreen',category:'Sun protection',unit:'mL',startingQuantity:70,capacity:100,gramsPerUnit:1.2,tareGrams:25,countContentsInPack:true,countTareInPack:true}],events:[]});
const inspect=(plan=emptyFoodPlan(),pack=PACK,route=[])=>{
 const mass=projectUnifiedCarriedMass(plan,D,route,pack),events=normalizeConsumablesTimeline(plan,D,route);
 return explainUnifiedForecast(plan,mass,events);
};
const has=(day,kind)=>day.diagnostics.some(d=>d.status===kind);

// The source ledger remains authoritative. No new debits or phantom pickup credits.
test('v136 empty trip gives no fictional inventory contributions',()=>{
 const r=inspect();assert.equal(r.version,1);assert.equal(r.days.length,3);
 assert.equal(r.days[0].contributions.length,0);assert.equal(r.shortageCount,0);
});
test('v136 unchanged plan is never mutated by explanation generation',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.resupplyPlan={version:1,events:[pickup()]};
 const copy=structuredClone(p);const r=inspect(p);assert.deepEqual(p,copy);assert.ok(r.days[0].contributions.length);
});
test('v136 food ingredient explanation has stable source ID and measured formula',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
 const c=inspect(p).days[0].contributions.find(x=>x.sourceSystem==='meal-ingredient');
 assert.equal(c.itemId,'oats');assert.equal(c.itemName,'Oats');assert.equal(c.sourceId,'ing-lunch');
 assert.equal(c.knownDeltaGrams,-100);assert.match(c.calculation,/100 g/);
});
test('v136 after-lunch pickup never rescues an earlier shortage',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.mealEvents=[meal('lunch','lunch')];
 p.meals=[ingredient('lunch','lunch')];p.resupplyPlan={version:1,events:[pickup()]};
 const r=inspect(p),d=r.days[0];assert.equal(r.shortageCount,1);
 assert.equal(d.diagnostics.find(x=>x.status==='shortage')?.severity,'blocking');
 assert.match(d.diagnostics.find(x=>x.status==='shortage').description,/1 units/);
 assert.ok(d.contributions.some(c=>c.pickupId==='resupply'&&c.knownDeltaGrams===460));
});
test('v136 pickup marker has zero mass and is not a second credit',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.resupplyPlan={version:1,events:[pickup()]};
 const d=inspect(p).days[0],marker=d.contributions.find(c=>c.sourceSystem==='pickup-marker');
 assert.equal(marker.knownDeltaGrams,0);assert.match(marker.calculation,/marker only/i);
 assert.equal(d.contributions.filter(c=>c.knownDeltaGrams===460).length,1);
});
test('v136 food pickup retains original line, item, and pickup references',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.resupplyPlan={version:1,events:[pickup()]};
 const c=inspect(p).days[0].contributions.find(x=>x.sourceSystem==='unified-line');
 assert.equal(c.sourceId,'line1');assert.equal(c.pickupId,'resupply');assert.equal(c.itemName,'Oats');
 assert.match(c.calculation,/packaging added/);
});
test('v136 food residual is zero when source matches all events',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
 const d=inspect(p).days[0];assert.equal(d.netKnownDeltaGrams,-100);assert.equal(d.unattributedKnownDeltaGrams,0);
});
test('v136 multi-component pickup is not incorrectly assigned to food contents alone',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.resupplyPlan={version:1,events:[pickup()]};
 const d=inspect(p).days[0];const foodContents=d.components.find(c=>c.component==='food-contents');
 assert.equal(foodContents.knownDeltaGrams,400);assert.equal(foodContents.eventKnownDeltaGrams,0);
 assert.ok(d.contributions.some(c=>c.component==='multiple'));
});
test('v136 weight changes are ranked by absolute mass not source order',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.resupplyPlan={version:1,events:[pickup()]};
 const d=inspect(p).days[0];assert.equal(d.largestChanges[0].knownDeltaGrams,460);
});
test('v136 fuel consumption carries supply name, identity and balance',()=>{
 const p=emptyFoodPlan();p.fuelPlan=fuel();p.fuelPlan.events=[{id:'cook',dayId:'d1',kind:'consume',order:1,supplyId:'fuel',grams:30}];
 const c=inspect(p).days[0].contributions.find(x=>x.sourceId==='cook');
 assert.equal(c.itemName,'Mixed gas');assert.equal(c.knownDeltaGrams,-30);
 assert.equal(c.balanceAfter,70);assert.equal(c.balanceScope,'category');
});
test('v136 fuel shortage distinguishes requested and fulfilled amounts',()=>{
 const p=emptyFoodPlan();p.fuelPlan=fuel();p.fuelPlan.events=[{id:'too-much',dayId:'d1',kind:'consume',order:1,supplyId:'fuel',grams:200}];
 const d=inspect(p).days[0];assert.ok(has(d,'shortage'));
 const s=d.diagnostics.find(x=>x.status==='shortage');assert.match(s.description,/200 g/);assert.match(s.description,/100 g/);
});
test('v136 water consumption produces a grams-per-litre explanation',()=>{
 const p=emptyFoodPlan();p.water=water();p.water.events=[{id:'drink',dayId:'d1',position:1,kind:'consume',liters:0.3,containerId:'b'}];
 const c=inspect(p).days[0].contributions.find(x=>x.sourceId==='drink');
 assert.equal(c.itemName,'Bottle');assert.equal(c.knownDeltaGrams,-300);assert.match(c.calculation,/1,000 g\/L/);
});
test('v136 water shortage is attributed to the precise event',()=>{
 const p=emptyFoodPlan();p.water=water();p.water.events=[{id:'drink',dayId:'d1',position:1,kind:'consume',liters:2,containerId:'b'}];
 const d=inspect(p).days[0],s=d.diagnostics.find(x=>x.status==='shortage');
 assert.ok(s);assert.match(s.eventId,/drink/);
});
test('v136 water treatment does not appear as a mass change',()=>{
 const p=emptyFoodPlan();p.water={...water(),containers:[{id:'dirty',name:'Untreated',kind:'untreated',startingLiters:1,capacityL:2},{id:'clean',name:'Bottle',kind:'clean',startingLiters:0,capacityL:2}],events:[{id:'filter',dayId:'d1',position:1,kind:'treat',liters:1,containerId:'dirty',targetContainerId:'clean',treatmentMethod:'filter'}]};
 const c=inspect(p).days[0].contributions.find(x=>x.sourceId==='filter');
 assert.equal(c.knownDeltaGrams,0);assert.match(c.calculation,/no net carried water/i);
});
test('v136 other consumable use exposes source-reported mass',()=>{
 const p=emptyFoodPlan();p.otherConsumables=other();p.otherConsumables.events=[{id:'use',supplyId:'sun',dayId:'d1',kind:'use',order:1,quantity:10}];
 const c=inspect(p).days[0].contributions.find(x=>x.sourceId==='use');
 assert.equal(c.itemName,'Sunscreen');assert.equal(c.knownDeltaGrams,-12);assert.match(c.calculation,/source-reported/i);
});
test('v136 unknown food weight shows relevant incomplete-record warning',()=>{
 const p=emptyFoodPlan();p.foods=[food({gramsPerUnit:null})];
 const d=inspect(p).days[0];assert.equal(d.complete,false);assert.ok(has(d,'unknown-mass'));
 assert.ok(d.missingReasons.some(x=>/food/i.test(x)));
});
test('v136 unknown other mass is shown without making up a zero mass guarantee',()=>{
 const p=emptyFoodPlan();p.otherConsumables=other();p.otherConsumables.supplies[0].gramsPerUnit=null;
 const d=inspect(p).days[0];assert.equal(d.complete,false);assert.ok(d.missingReasons.some(x=>/other/i.test(x)));
});
test('v136 missing Builder weight has a precise missing-measurement reason',()=>{
 const pack={baseGrams:0,consumableGrams:0,lines:[{id:'gear',name:'Unknown pack',quantity:1,weightClass:'base',gramsEach:null,grams:null}]};
 const d=inspect(emptyFoodPlan(),pack).days[0];assert.equal(d.complete,false);
 assert.ok(d.missingReasons.some(x=>/Builder/i.test(x)));
});
test('v136 no water plan is incomplete, never assumed zero',()=>{
 const r=inspect();assert.ok(r.initialMissingReasons.some(x=>/water/i.test(x)));
 assert.equal(r.days[0].complete,false);
});
test('v136 identical report is deterministic over repeated explanation calls',()=>{
 const p=emptyFoodPlan();p.foods=[food()];const a=inspect(p),b=inspect(p);assert.deepEqual(a,b);
});
test('v136 ensures unique event IDs across mixed source ledgers',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.water=water();p.fuelPlan=fuel();p.otherConsumables=other();
 const r=inspect(p);const ids=r.days.flatMap(d=>d.contributions.map(c=>c.id));assert.equal(new Set(ids).size,ids.length);
});
test('v136 partial cross-system order is disclosed rather than sorted as a global clock',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.water=water();p.water.events=[{id:'drink',dayId:'d1',position:1,kind:'consume',liters:0.2,containerId:'b'}];
 p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
 const d=inspect(p).days[0];assert.equal(d.partialOrder,true);assert.ok(has(d,'order-uncertain'));
});
test('v136 day-only supply state does not create fake shortages',()=>{
 const p=emptyFoodPlan();p.foods=[food()];const r=inspect(p);assert.equal(r.shortageCount,0);
});
test('v136 unknown unified receipt is diagnosed by its pickup source',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];
 p.resupplyPlan={version:1,events:[pickup({status:'collected',lines:[{id:'line1',category:'food',foodId:'oats',description:'Oats',unit:'units',quantity:4}]})]};
 const d=inspect(p).days[0];assert.ok(has(d,'unknown-quantity'));
 assert.ok(d.diagnostics.some(x=>x.description.includes('unconfirmed')||x.description.includes('missing')));
});
test('v136 source balance is typed as category or item and not presented as participant stock',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
 const c=inspect(p).days[0].contributions.find(x=>x.sourceSystem==='meal-ingredient');
 assert.equal(c.balanceScope,'item');assert.equal(c.balanceAfter,0);
});
test('v136 multiple days preserve previous closing balance as new opening',()=>{
 const p=emptyFoodPlan();p.foods=[food()];p.mealEvents=[meal('lunch','lunch','d2')];p.meals=[ingredient('lunch','lunch',1,'d2')];
 const r=inspect(p);assert.equal(r.days[1].knownOpeningGrams,r.days[0].knownClosingGrams);
});
test('v136 source mass mismatches are surfaced as explicit diagnostic, not a fabricated event',()=>{
 const p=emptyFoodPlan();const m=projectUnifiedCarriedMass(p,D,[],PACK),t=normalizeConsumablesTimeline(p,D,[]);
 m.days[0].unattributedKnownDeltaGrams=25;
 const r=explainUnifiedForecast(p,m,t);
 assert.ok(has(r.days[0],'mass-mismatch'));assert.equal(r.days[0].unattributedKnownDeltaGrams,25);
 assert.equal(r.days[0].contributions.some(c=>c.sourceSystem==='unattributed'),false);
});
test('v136 exposed diagnostics are source-linked and have actionable next steps',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
 const r=inspect(p);const d=r.diagnostics.find(x=>x.status==='shortage');
 assert.ok(d.eventId);assert.ok(d.sourceId);assert.ok(d.nextStep.length>20);
});
test('v136 reports clear shortage totals without counting generic source warnings as shortages',()=>{
 const p=emptyFoodPlan();p.foods=[food({startingUnits:0})];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
 const r=inspect(p);assert.equal(r.shortageCount,1);
 assert.ok(r.diagnostics.some(x=>x.status==='shortage'));
});
test('v136 source comparison reports measured component closing quantities without converting units incorrectly',()=>{
 const p=emptyFoodPlan();p.water=water(2);p.fuelPlan=fuel();p.foods=[food()];p.otherConsumables=other();
 const d=inspect(p).days[0];assert.equal(d.components.find(x=>x.component==='water-contents').closingKnownGrams,2000);
 assert.equal(d.components.find(x=>x.component==='fuel-containers').closingKnownGrams,90);
});
test('v136 source-linked waste disposal keeps the correct original event',()=>{
 const p=emptyFoodPlan();p.otherConsumables=other();p.otherConsumables.supplies[0].usedMassFate='retained-waste';
 p.otherConsumables.events=[{id:'use',supplyId:'sun',dayId:'d1',kind:'use',order:1,quantity:10},
 {id:'waste',supplyId:'sun',dayId:'d1',kind:'discard-waste',order:2,quantity:12}];
 const d=inspect(p).days[0];assert.ok(d.contributions.some(c=>c.sourceId==='waste'&&c.knownDeltaGrams<0));
});
test('v136 diagnostic IDs remain unique after repeated warnings',()=>{
 const p=emptyFoodPlan();p.foods=[food({gramsPerUnit:null})];
 const ids=inspect(p).diagnostics.map(x=>x.id);assert.equal(new Set(ids).size,ids.length);
});

