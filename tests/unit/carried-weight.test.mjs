// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/food-plan.ts";
import * as dep4 from "../../lib/unified-consumables-mass.ts";
import * as dep5 from "../../lib/unified-consumables.ts";
import * as dep6 from "../../lib/unified-forecast-explain.ts";
import * as dep7 from "../../lib/unified-visual-analysis.ts";


// unified forecast explain
{
  const test = dep1.default;
  const assert = dep2.default;
  const { emptyFoodPlan } = dep3;
  const { projectUnifiedCarriedMass } = dep4;
  const { normalizeConsumablesTimeline } = dep5;
  const { explainUnifiedForecast } = dep6;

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
  
  test('v136 unknown food weight shows relevant incomplete-record warning',()=>{
   const p=emptyFoodPlan();p.foods=[food({gramsPerUnit:null})];
   const d=inspect(p).days[0];assert.equal(d.complete,false);assert.ok(has(d,'unknown-mass'));
   assert.ok(d.missingReasons.some(x=>/food/i.test(x)));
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
  
  test('v136 diagnostic IDs remain unique after repeated warnings',()=>{
   const p=emptyFoodPlan();p.foods=[food({gramsPerUnit:null})];
   const ids=inspect(p).diagnostics.map(x=>x.id);assert.equal(new Set(ids).size,ids.length);
  });
}

// unified mass
{
  const test = dep1.default;
  const assert = dep2.default;
  const { emptyFoodPlan, projectFoodPlan } = dep3;
  const { projectUnifiedCarriedMass } = dep4;
  const { normalizeConsumablesTimeline } = dep5;
  const d=['d1','d2','d3'];
  const pack=(baseGrams=0,consumableGrams=0,lines=[])=>({baseGrams,consumableGrams,lines});
  const basic=()=>emptyFoodPlan();
  const food=(patch={})=>({id:'oat',name:'Oatmeal',gramsPerUnit:100,startingUnits:1,unitType:'pouch',packageGrams:15,countInPack:true,...patch});
  const meal=(id,slot,dayId='d1')=>({id,dayId,slot,label:'Food',notes:'',audience:'person',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'});
  const ingredient=(id,slot,units=1,dayId='d1')=>({id:'ing-'+id,eventId:id,dayId,slot,foodId:'oat',units});
  const pickup=(patch={})=>({id:'pickup',dayId:'d1',name:'Package',status:'planned',order:5,notes:'',foodInventoryLinked:true,foodPosition:'after-lunch',lines:[{id:'foodline',category:'food',description:'Oats',foodId:'oat',quantity:4,unit:'units'}],...patch});
  const water=(liters=1)=>({startingLiters:0,countInPack:true,days:[],reserveLiters:0,
   containers:[{id:'b',name:'Bottle',capacityL:3,startingLiters:liters,kind:'clean'}],events:[]});
  const fuel=()=>({mode:'supplies',version:1,countContentsInPack:true,reserveGrams:0,
   supplies:[{id:'f1',name:'Canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],
   days:d.map(dayId=>({dayId,gramsUsed:0})),events:[]});
  const other=(patch={},events=[])=>({version:1,supplies:[{id:'sun',name:'Sun',category:'Sun protection',unit:'mL',gramsPerUnit:1.2,startingQuantity:70,capacity:100,tareGrams:25,countContentsInPack:true,countTareInPack:true,...patch}],events});
  const go=(plan,p=pack(),route=[])=>projectUnifiedCarriedMass(plan,d,route,p);
  const approx=(a,b)=>assert.ok(Math.abs(a-b)<0.02,`expected ${a}≈${b}`);

  test('v135 empty trip has no invented supply mass; builder and unknown water are distinguished',()=>{
   const r=go(basic(),pack(2000));assert.equal(r.days.length,3);assert.equal(r.initial.knownGrams,2000);
   assert.equal(r.initial.completeGrams,null);assert.match(r.initial.missingReasons.join(' '),/Water/);
   assert.equal(r.days[0].start.components['builder-base'],2000);
  });
  test('v135 simple food contents and retained packaging remain separate',()=>{
   const p=basic();p.foods=[food()];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
   const r=go(p);assert.equal(r.initial.components['food-contents'],100);assert.equal(r.initial.components['food-packaging'],15);
   assert.equal(r.days[0].end.components['food-contents'],0);assert.equal(r.days[0].end.components['food-packaging'],15);
   assert.equal(r.days[0].changes.find(c=>c.source==='meal-ingredient').knownDeltaGrams,-100);
   approx(r.days[0].netKnownChangeGrams,-100);approx(r.days[0].unattributedKnownDeltaGrams,0);
  });
  test('v135 pickup after lunch adds contents and retained package mass once',()=>{
   const p=basic();p.foods=[food()];p.mealEvents=[meal('lunch','lunch'),meal('dinner','dinner')];
   p.meals=[ingredient('lunch','lunch'),ingredient('dinner','dinner')];p.resupplyPlan={version:1,events:[pickup()]};
   const r=go(p);assert.equal(r.days[0].start.knownGrams,115);
   assert.equal(r.days[0].end.components['food-contents'],300);
   assert.equal(r.days[0].end.components['food-packaging'],75);
   approx(r.days[0].end.knownGrams,375);approx(r.days[0].netKnownChangeGrams,260);
   approx(r.days[0].unattributedKnownDeltaGrams,0);
   assert.equal(r.days[0].changes.find(x=>x.source==='unified-line').knownDeltaGrams,460);
   assert.equal(r.days[0].changes.find(x=>x.source==='pickup-marker').knownDeltaGrams,0);
  });
  test('v135 food packaging disposal is represented as source-projected mass only',()=>{
   const p=basic();p.foods=[food()];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];
   p.packagingDisposals=[{id:'trash',dayId:'d1',foodId:'oat',grams:15}];
   const r=go(p);approx(r.days[0].end.knownGrams,0);
   assert.ok(r.days[0].changes.some(x=>x.source==='food-packaging-disposals'&&x.knownDeltaGrams===-15));
   approx(r.days[0].unattributedKnownDeltaGrams,0);
  });
  test('v135 initial water uses actual container contents, not stale manual starting field',()=>{
   const p=basic();p.water=water(2);
   const source=projectFoodPlan(p,d,[],0,0);approx(source.initialCarriedKnownGrams,2000);
   const r=go(p);approx(r.initial.knownGrams,2000);approx(r.days[0].start.knownGrams,2000);
   assert.equal(r.days[0].start.components['water-contents'],2000);
   assert.ok(!r.issues.some(x=>x.code==='source-initial-mass-mismatch'));
  });
  test('v135 water changes use fulfilled volume and never debit treatment as mass',()=>{
   const p=basic();p.water=water(1);
   p.water.events=[{id:'drink',dayId:'d1',position:10,kind:'consume',liters:2,containerId:'b'},
    {id:'fill',dayId:'d1',position:11,kind:'refill',liters:2,containerId:'b',sourceQuality:'verified-potable'}];
   const r=go(p);const changes=r.days[0].changes;
   assert.equal(changes.find(x=>x.sourceId==='drink').knownDeltaGrams,-1000);
   assert.equal(changes.find(x=>x.sourceId==='fill').knownDeltaGrams,2000);
   approx(r.days[0].end.knownGrams,2000);approx(r.days[0].unattributedKnownDeltaGrams,0);
  });
  test('v135 water treatment/transfer has zero net carried mass',()=>{
   const p=basic();p.water={...water(),containers:[{id:'dirty',name:'Raw',kind:'untreated',startingLiters:1,capacityL:2},{id:'clean',name:'Clean',kind:'clean',startingLiters:0,capacityL:2}],events:[
    {id:'filter',dayId:'d1',position:1,kind:'treat',liters:1,containerId:'dirty',targetContainerId:'clean',treatmentMethod:'filter'}]};
   const r=go(p);approx(r.days[0].end.knownGrams,1000);
   assert.equal(r.days[0].changes.find(c=>c.sourceId==='filter').knownDeltaGrams,0);
  });
  test('v135 fuel contents and tare are distinct; only contents deplete',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.events=[{id:'cook',dayId:'d1',order:1,kind:'consume',supplyId:'f1',grams:30}];
   const r=go(p);assert.equal(r.initial.components['fuel-contents'],100);
   assert.equal(r.initial.components['fuel-containers'],90);
   assert.equal(r.days[0].end.components['fuel-contents'],70);
   assert.equal(r.days[0].end.components['fuel-containers'],90);
   assert.equal(r.days[0].changes.find(x=>x.sourceId==='cook').knownDeltaGrams,-30);
   approx(r.days[0].unattributedKnownDeltaGrams,0);
  });
  test('v135 fuel container linked to counted Builder gear is excluded once',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.supplies[0].linkedGearItemId='gear-fuel';
   const r=go(p,pack(90,0,[{id:'gear-fuel',name:'Canister',quantity:1,weightClass:'base',gramsEach:90,grams:90}]));
   assert.equal(r.initial.components['fuel-containers'],0);assert.equal(r.initial.components['builder-base'],90);
   assert.equal(r.initial.knownGrams,190);assert.equal(r.days[0].start.knownGrams,190);
   assert.ok(r.issues.some(x=>x.code==='verify-full-canister-builder-weight'));
  });
  test('v135 no tare removal when linked Builder canister is discarded',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.supplies[0].linkedGearItemId='gear-fuel';
   p.fuelPlan.events=[{id:'burn',dayId:'d1',kind:'consume',order:1,supplyId:'f1',grams:100},
    {id:'discard',dayId:'d1',kind:'discard',order:2,supplyId:'f1'}];
   const r=go(p,pack(90,0,[{id:'gear-fuel',name:'Canister',quantity:1,weightClass:'base',gramsEach:90,grams:90}]));
   assert.equal(r.days[0].end.knownGrams,90);
   assert.equal(r.days[0].changes.find(x=>x.sourceId==='discard').knownDeltaGrams,0);
  });
  test('v135 multiple supplies linked to one Builder quantity do not all lose their tare',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.supplies.push({...p.fuelPlan.supplies[0],id:'f2',name:'Second'});
   for(const s of p.fuelPlan.supplies)s.linkedGearItemId='gear-fuel';
   const r=go(p,pack(90,0,[{id:'gear-fuel',name:'Canister',quantity:1,weightClass:'base',gramsEach:90,grams:90}]));
   assert.equal(r.initial.components['fuel-contents'],200);
   assert.equal(r.initial.components['fuel-containers'],90);
   assert.equal(r.initial.knownGrams,380);
   assert.ok(r.issues.some(x=>x.code==='duplicate-builder-gear-capacity'));
  });
  test('v135 fuel arrival midway through the trip adds content and empty canister at event',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.supplies[0].arrivalEventId='res';
   p.fuelPlan.events=[{id:'res',dayId:'d2',kind:'resupply',order:1,supplyId:'f1'}];
   const r=go(p);assert.equal(r.initial.components['fuel-containers'],0);
   assert.equal(r.days[0].end.knownGrams,0);assert.equal(r.days[1].end.knownGrams,190);
   assert.equal(r.days[1].changes.find(x=>x.sourceId==='res').knownDeltaGrams,190);
   approx(r.days[1].unattributedKnownDeltaGrams,0);
  });
  test('v135 unknown weight stays unknown, with known packaging still shown',()=>{
   const p=basic();p.foods=[food({gramsPerUnit:null})];
   const r=go(p);assert.equal(r.initial.completeGrams,null);assert.ok(r.initial.missingReasons.some(s=>/food/i.test(s)));
   assert.equal(r.initial.components['food-packaging'],15);
   assert.equal(r.days[0].end.incomplete,true);
  });
  test('v135 unknown water pickup marks later days incomplete, not an assumed zero receipt',()=>{
   const p=basic();p.water=water(1);p.resupplyPlan={version:1,events:[pickup({status:'collected',foodInventoryLinked:false,waterInventoryLinked:true,dayId:'d2',lines:[
    {id:'w',category:'water',description:'Tap water',quantity:2,unit:'L',waterContainerId:'b',waterSourceQuality:'verified-potable',waterPosition:12}]})]};
   const r=go(p);assert.equal(r.days[0].end.incomplete,false);
   assert.equal(r.days[1].end.incomplete,true);assert.equal(r.days[2].start.incomplete,true);
   assert.match(r.days[2].start.missingReasons.join(' '),/water quantity or estimate is incomplete/i);assert.equal(r.days[2].start.completeGrams,null);
  });
  
  
  test('v135 worn gear is excluded from carried weight and does not cover pack tare',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.supplies[0].linkedGearItemId='worn';
   const r=go(p,pack(0,0,[{id:'worn',name:'Clothes',quantity:1,weightClass:'worn',gramsEach:90,grams:90}]));
   assert.equal(r.initial.knownGrams,190);assert.equal(r.initial.components['fuel-containers'],90);
  });
  test('v135 unknown Builder gear is flagged as incomplete without adding imaginary grams',()=>{
   const r=go(basic(),pack(0,0,[{id:'unmeasured',name:'Unweighed pack',quantity:1,weightClass:'base',gramsEach:null,grams:null}]));
   assert.equal(r.initial.completeGrams,null);assert.deepEqual(r.builderUnknownItems,['Unweighed pack']);
  });
  test('v135 source mass accounting leaves the caller and underlying ledger untouched',()=>{
   const p=basic();p.foods=[food()];p.water=water();p.fuelPlan=fuel();p.otherConsumables=other();
   const before=structuredClone(p);const r=go(p);
   assert.deepEqual(p,before);assert.equal(r.days.length,3);assert.equal(normalizeConsumablesTimeline(p,d).version,1);
   assert.equal(r.days[0].start.sourceDifferenceGrams,0);assert.equal(r.days[0].end.sourceDifferenceGrams,0);
  });
  test('v135 event explanations retain original IDs and pickup provenance',()=>{
   const p=basic();p.foods=[food({startingUnits:0})];p.resupplyPlan={version:1,events:[pickup()]};
   const r=go(p);const e=r.days[0].changes.find(x=>x.source==='unified-line');
   assert.equal(e.sourceId,'foodline');assert.equal(e.pickupId,'pickup');assert.equal(e.knownDeltaGrams,460);
  });
  test('v135 unknown mass cannot become a falsely complete peak value',()=>{
   const p=basic();p.foods=[food({gramsPerUnit:null})];
   const r=go(p);assert.equal(r.days[0].start.completeGrams,null);
   assert.equal(r.days[0].end.completeGrams,null);
   if(r.days[0].peakUpperKnownGrams!==null) assert.ok(r.days[0].warnings.some(x=>x.includes('conservative')));
  });
  test('v135 positive peak is an upper estimate and never a fake exact event-time peak',()=>{
   const p=basic();p.foods=[food({startingUnits:0})];p.resupplyPlan={version:1,events:[pickup()]};
   const r=go(p);const row=r.days[0];
   assert.ok(row.peakUpperKnownGrams>=Math.max(row.start.knownGrams,row.end.knownGrams));
   assert.equal(row.crossSystemOrderKnown,true);assert.ok(row.warnings.some(x=>x.includes('conservative')));
  });
  test('v135 invalid discard must not make a Builder-linked fuel tare reappear',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.supplies[0].linkedGearItemId='gear-fuel';
   p.fuelPlan.events=[{id:'bad',dayId:'d1',kind:'discard',order:1,supplyId:'f1'}];
   const r=go(p,pack(90,0,[{id:'gear-fuel',name:'Canister',quantity:1,weightClass:'base',gramsEach:90,grams:90}]));
   assert.equal(r.initial.knownGrams,190);assert.equal(r.days[0].end.knownGrams,190);
   assert.equal(r.days[0].end.components['fuel-containers'],0);
   assert.equal(r.days[0].changes.find(x=>x.sourceId==='bad').knownDeltaGrams,0);
  });
  test('v135 deferred fuel supply at day start is included only when available',()=>{
   const p=basic();p.fuelPlan=fuel();p.fuelPlan.supplies[0].availableDayId='d2';
   const r=go(p);
   assert.equal(r.initial.knownGrams,0);assert.equal(r.days[0].end.knownGrams,0);
   assert.equal(r.days[1].start.knownGrams,190);
   assert.equal(r.days[1].changes.find(c=>c.source==='day-arrival').knownDeltaGrams,190);
  });
  
}

// unified visual analysis
{
  const test = dep1.default;
  const assert = dep2.default;
  const { emptyFoodPlan } = dep3;
  const { normalizeConsumablesTimeline } = dep5;
  const { projectUnifiedCarriedMass } = dep4;
  const { explainUnifiedForecast } = dep6;
  const { createUnifiedVisualAnalysis } = dep7;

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
  test('shared composition projection reconciles both day edges and partitions every mass component once',()=>{
   const {massGroups,VISUAL_GROUP_COMPONENTS}=dep7;
   assert.deepEqual(Object.values(VISUAL_GROUP_COMPONENTS).flat().sort(),[...dep4.MASS_COMPONENTS].sort());
   const p=emptyFoodPlan();p.foods=[food()];p.mealEvents=[meal('lunch','lunch')];p.meals=[ingredient('lunch','lunch')];p.water=water();p.fuelPlan=fuel();p.otherConsumables=other();
   const {mass,chart}=visual(p);
   for(const [i,day] of mass.days.entries()){
    for(const snapshot of [day.start,day.end])assert.ok(Math.abs(massGroups(snapshot).reduce((sum,g)=>sum+g.grams,0)-snapshot.knownGrams)<0.001);
    assert.deepEqual(massGroups(day.end),chart.days[i].groups);
   }
   assert.equal(massGroups(mass.days[0].start).find(g=>g.key==='food').grams,100);
   assert.equal(massGroups(mass.days[0].end).find(g=>g.key==='food').grams,0);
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
  test('v137 mass breakdown uses a deterministic fixed five-group schema',()=>{
   const keys=visual().chart.days[0].groups.map(g=>g.key);
   assert.deepEqual(keys,['builder','food','water','fuel','retained']);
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
}


