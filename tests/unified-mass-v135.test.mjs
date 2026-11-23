import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFoodPlan,projectFoodPlan} from '../lib/food-plan.ts';
import {projectUnifiedCarriedMass} from '../lib/unified-consumables-mass.ts';
import {normalizeConsumablesTimeline} from '../lib/unified-consumables.ts';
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
 assert.match(r.days[2].start.missingReasons.join(' '),/unknown quantity/);
});
test('v135 retained-waste supply keeps total mass until disposal',()=>{
 const p=basic();p.otherConsumables=other({usedMassFate:'retained-waste'},[
  {id:'use',supplyId:'sun',dayId:'d1',order:1,kind:'use',quantity:10},
  {id:'throw',supplyId:'sun',dayId:'d2',order:1,kind:'discard-waste',quantity:12}]);
 const r=go(p);assert.equal(r.initial.components['other-contents'],84);
 assert.equal(r.days[0].end.components['other-contents'],72);
 assert.equal(r.days[0].end.components['other-waste'],12);
 assert.equal(r.days[0].end.knownGrams,109);
 assert.equal(r.days[1].end.components['other-waste'],0);
 assert.equal(r.days[1].end.knownGrams,97);
 approx(r.days[0].unattributedKnownDeltaGrams,0);
 approx(r.days[1].unattributedKnownDeltaGrams,0);
});
test('v135 packaging removal affects only separately counted packaging',()=>{
 const p=basic();p.otherConsumables=other({startingQuantity:0},[
  {id:'discard',supplyId:'sun',dayId:'d1',order:1,kind:'discard-packaging',quantity:0}]);
 const r=go(p);assert.equal(r.initial.components['other-packaging'],25);
 assert.equal(r.days[0].end.components['other-packaging'],0);
 assert.equal(r.days[0].changes.find(c=>c.sourceId==='discard').knownDeltaGrams,-25);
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
test('v135 participants are referenced rather than multiplying total inventory mass',()=>{
 const p=basic();p.otherConsumables=other({participantId:'p1'});
 p.mealParticipants=[{id:'p1',name:'One'},{id:'p2',name:'Two'}];
 const r=go(p);
 assert.equal(r.initial.knownGrams,109);assert.equal(r.days[0].end.knownGrams,109);
});

