import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  validateOtherConsumables,readOtherConsumables,projectOtherConsumables,
  projectOtherStartingMass,pruneOtherConsumableDays,remapOtherConsumableDays,detachOtherGearLinks
} from '../lib/other-consumables.ts';
import {emptyFoodPlan,projectFoodPlan,readFoodPlan,validateFoodPlan} from '../lib/food-plan.ts';
const days=['d1','d2','d3'];
const supply=(patch={})=>({id:'sunscreen',name:'Sunscreen',category:'Sun protection',unit:'mL',gramsPerUnit:1.2,startingQuantity:70,capacity:100,
  tareGrams:25,countContentsInPack:true,countTareInPack:true,...patch});
const other=(events=[],supplies=[supply()])=>({version:1,supplies,events});
const event=(patch={})=>({id:'evt1',supplyId:'sunscreen',dayId:'d1',order:0,kind:'use',quantity:10,...patch});
const projected=(plan,pickups=[])=>projectOtherConsumables(plan,days,pickups);
const food=(plan)=>{const fp=emptyFoodPlan();fp.otherConsumables=plan;return fp;};

test('v132 existing v131 inventories read and project unchanged',()=>{
  const existing={version:1,supplies:[supply()]};
  assert.deepEqual(validateOtherConsumables(existing),existing);
  assert.deepEqual(readOtherConsumables(existing),existing);
  assert.equal(projected(existing).days[0].knownEndGrams,109);
});
test('v132 consumption decreases contents but retains packaging',()=>{
  const result=projected(other([event()]));
  assert.equal(result.days[0].knownStartGrams,109);
  assert.equal(result.days[0].knownEndGrams,97);
  assert.equal(result.days[1].knownStartGrams,97);
  assert.equal(result.trace[0].fulfilled,10);
  assert.equal(result.trace[0].knownMassDeltaGrams,-12);
});
test('v132 replenishment after consumption is chronological and respects capacity',()=>{
  const result=projected(other([event({quantity:65}),event({id:'evt2',kind:'replenish',quantity:90,order:1})]));
  assert.equal(result.trace[0].after,5);
  assert.equal(result.trace[1].before,5);
  assert.equal(result.trace[1].fulfilled,90);
  assert.equal(result.days[0].knownEndGrams,139);
});
test('v132 overflow is limited to remaining capacity and reported',()=>{
  const result=projected(other([event({kind:'replenish',quantity:40})]));
  assert.equal(result.trace[0].fulfilled,30);
  assert.equal(result.endingSupplies[0].quantity,100);
  assert.equal(result.issues[0].code,'capacity-overflow');
});
test('v132 use in excess of stock is limited and warned',()=>{
  const result=projected(other([event({quantity:100})]));
  assert.equal(result.trace[0].fulfilled,70);
  assert.equal(result.endingSupplies[0].quantity,0);
  assert.equal(result.days[0].knownEndGrams,25);
  assert.ok(result.issues.some(issue=>issue.code==='usage-shortfall'));
});
test('v132 retained waste keeps total mass constant until disposal',()=>{
  const plan=other([event(),event({id:'e2',order:1,kind:'discard-waste',quantity:8})],[supply({usedMassFate:'retained-waste'})]);
  const r=projected(plan);
  assert.equal(r.trace[0].knownMassDeltaGrams,0);
  assert.equal(r.trace[1].fulfilled,8);
  assert.equal(r.trace[1].knownMassDeltaGrams,-8);
  assert.equal(r.endingSupplies[0].wasteKnownGrams,4);
  assert.equal(r.days[0].knownEndGrams,101);
});
test('v132 discard-waste cannot remove more mass than retained',()=>{
  const r=projected(other([event(),event({id:'e2',order:1,kind:'discard-waste',quantity:20})],[supply({usedMassFate:'retained-waste'})]));
  assert.equal(r.trace[1].fulfilled,12);
  assert.equal(r.days[0].knownEndGrams,97);
  assert.ok(r.issues.some(i=>i.code==='waste-shortfall'));
});
test('v132 packaging stays until explicitly discarded after depletion',()=>{
  const r=projected(other([event({quantity:70}),event({id:'e2',order:1,kind:'discard-packaging',quantity:0})]));
  assert.equal(r.trace[0].after,0);
  assert.equal(r.trace[1].knownMassDeltaGrams,-25);
  assert.equal(r.days[0].knownEndGrams,0);
  assert.equal(r.endingSupplies[0].packagingPresent,false);
});
test('v132 premature packaging discard is rejected with no mass impact',()=>{
  const r=projected(other([event({kind:'discard-packaging',quantity:0})]));
  assert.equal(r.days[0].knownEndGrams,109);
  assert.ok(r.issues.some(i=>i.code==='container-not-empty'));
});
test('v132 packaging owned by Builder cannot be discarded by Other Consumables',()=>{
  const r=projected(other([event({quantity:70}),event({id:'e2',order:1,kind:'discard-packaging',quantity:0})],
    [supply({linkedGearItemId:'gear-1',countTareInPack:false})]));
  assert.ok(r.issues.some(i=>i.code==='builder-owned-container'));
  assert.equal(r.endingSupplies[0].packagingPresent,true);
});
test('v132 previously discarded container cannot be refilled as though still carried',()=>{
  const r=projected(other([event({quantity:70}),event({id:'e2',order:1,kind:'discard-packaging',quantity:0}),event({id:'e3',order:2,kind:'replenish',quantity:50})]));
  assert.equal(r.endingSupplies[0].quantity,0);
  assert.ok(r.issues.some(i=>i.code==='container-discarded'));
});
test('v132 quantity unknown after usage does not become a fabricated zero',()=>{
  const r=projected(other([event({quantity:null})]));
  assert.equal(r.trace[0].fulfilled,null);
  assert.equal(r.endingSupplies[0].quantity,null);
  assert.equal(r.days[0].knownEndGrams,25);
  assert.equal(r.days[0].unknownEnd,true);
});
test('v132 unknown mass retains known subtotal and uncertainty',()=>{
  const r=projected(other([event({quantity:10})],[supply({gramsPerUnit:null})]));
  assert.equal(r.days[0].knownStartGrams,25);
  assert.equal(r.days[0].knownEndGrams,25);
  assert.equal(r.days[0].unknownDuringDay,true);
});
test('v132 starting zero and empty packaging can be discarded without deficit',()=>{
  const r=projected(other([event({kind:'discard-packaging',quantity:0})],[supply({startingQuantity:0})]));
  assert.equal(r.days[0].knownStartGrams,25);
  assert.equal(r.days[0].knownEndGrams,0);
});
test('v132 planned linked pickup credits stock once and only on pickup day',()=>{
  const p=other([event({kind:'replenish',dayId:'d2',resupplyEventId:'pickup1',quantity:20})]);
  const r=projected(p,[{id:'pickup1',dayId:'d2',status:'planned'}]);
  assert.equal(r.days[0].knownEndGrams,109);
  assert.equal(r.days[1].knownEndGrams,133);
  assert.equal(r.trace.filter(t=>t.eventId==='evt1').length,1);
});
test('v132 missed and draft pickups cannot add stock',()=>{
  for(const status of ['missed','cancelled','draft']){
    const r=projected(other([event({kind:'replenish',resupplyEventId:'pickup1',quantity:20})]),[{id:'pickup1',dayId:'d1',status}]);
    assert.equal(r.days[0].knownEndGrams,109);
    assert.equal(r.trace[0].fulfilled,0);
  }
});
test('v132 deleted linked pickup does not grant stock',()=>{
  const r=projected(other([event({kind:'replenish',resupplyEventId:'gone',quantity:20})]));
  assert.equal(r.days[0].knownEndGrams,109);
  assert.ok(r.issues.some(i=>i.code==='missing-pickup'));
});
test('v132 moved linked pickup changes effective day rather than crediting the old day',()=>{
  const r=projected(other([event({kind:'replenish',resupplyEventId:'pickup1',quantity:20})]),[{id:'pickup1',dayId:'d3',status:'confirmed'}]);
  assert.equal(r.days[0].knownEndGrams,109);
  assert.equal(r.days[2].knownEndGrams,133);
  assert.ok(r.issues.some(i=>i.code==='pickup-day-moved'));
});
test('v132 linked pickup accepts explicit recorded quantity but does not synthesize receipt',()=>{
  const r=projected(other([event({kind:'replenish',quantity:null,resupplyEventId:'pickup1'})]),[{id:'pickup1',dayId:'d1',status:'collected'}]);
  assert.equal(r.trace[0].fulfilled,null);
  assert.equal(r.days[0].unknownEnd,true);
});
test('v132 event validation rejects unknown fields, invalid positions and missing supplies',()=>{
  for(const bad of [event({kind:'burn'}),event({extra:true}),event({dayId:'missing'}),event({supplyId:'gone'}),event({time:'29:00'}),event({order:-1})])
    assert.throws(()=>validateOtherConsumables(other([bad]),[],days),/Invalid Other Consumables event/);
});
test('v132 duplicate IDs, same-day positions and double pickup credit are forbidden',()=>{
  assert.throws(()=>validateOtherConsumables(other([event(),event({order:1})]),[],days),/Duplicate Other Consumables event ID/);
  assert.throws(()=>validateOtherConsumables(other([event(),event({id:'e2'})]),[],days),/Duplicate Other Consumables event position/);
  const e=event({kind:'replenish',resupplyEventId:'pickup1'});
  assert.throws(()=>validateOtherConsumables(other([e,{...e,id:'e2',order:1}]),[],days),/Duplicate Other Consumables replenishment/);
});
test('v132 integer units cannot be consumed fractionally, but volume units can',()=>{
  assert.throws(()=>validateOtherConsumables(other([event({quantity:1.5})],[supply({unit:'piece',gramsPerUnit:5,startingQuantity:12,capacity:20})]),[],days),/whole units/);
  assert.doesNotThrow(()=>validateOtherConsumables(other([event({quantity:1.5})]),[],days));
});
test('v132 strict validation excludes arbitrary resupply linkage on non-replenishment events',()=>{
  assert.throws(()=>validateOtherConsumables(other([event({resupplyEventId:'p1'})]),[],days),/Invalid Other Consumables event/);
  assert.throws(()=>validateOtherConsumables(other([event({waypointId:'gone'})]),[],days,['wp1']),/Invalid Other Consumables event/);
});
test('v132 read filters malformed events while preserving valid ones',()=>{
  const p=other([event(),event({id:'bad',order:1,kind:'invalid'})]);
  assert.equal(readOtherConsumables(p).events.length,1);
  assert.equal(readOtherConsumables(p).events[0].id,'evt1');
});
test('v132 day deletion and duplication preserve independent supply quantities',()=>{
  const p=other([event(),event({id:'e2',dayId:'d2',order:0,kind:'replenish',quantity:20})]);
  const original=structuredClone(p);
  const pruned=pruneOtherConsumableDays(p,new Set(['d2']));
  assert.equal(pruned.events.length,1);
  const copied=remapOtherConsumableDays(p,new Map([['d1','copy1'],['d2','copy2']]));
  assert.equal(copied.events[1].dayId,'copy2');
  assert.deepEqual(p,original);
  assert.equal(detachOtherGearLinks(p).supplies.length,1);
});
test('v132 food plan round-trip preserves events under phase7',()=>{
  const p=other([event()]);
  const validated=validateFoodPlan(food(p),days,[]);
  assert.equal(validated.otherConsumables.events.length,1);
  assert.deepEqual(readFoodPlan({phase7:validated}).otherConsumables,p);
});
test('v132 dynamic mass updates each daily pack balance, including same-day peaks',()=>{
  const p=other([event({quantity:20}),event({id:'e2',order:1,kind:'replenish',quantity:30,dayId:'d1'})]);
  const r=projectFoodPlan(food(p),days,[],1000,100);
  assert.equal(r.days[0].otherStartKnownGrams,109);
  assert.equal(r.days[0].otherEndKnownGrams,121);
  assert.equal(r.days[0].packStartKnownGrams,1209);
  assert.equal(r.days[0].packEndKnownGrams,1221);
  assert.equal(r.days[0].packPeakKnownGrams,1221);
  assert.equal(r.days[1].otherStartKnownGrams,121);
});
test('v132 retained-waste mode leaves weight unchanged until disposal in pack forecasts',()=>{
  const p=other([event({quantity:10}),event({id:'e2',dayId:'d2',order:0,kind:'discard-waste',quantity:12})],[supply({usedMassFate:'retained-waste'})]);
  const r=projectFoodPlan(food(p),days,[],1000,0);
  assert.equal(r.days[0].packStartKnownGrams,1109);
  assert.equal(r.days[0].packEndKnownGrams,1109);
  assert.equal(r.days[1].packEndKnownGrams,1097);
});
test('v132 UI has chronological editing and shows day-level forecasts',()=>{
  const ui=fs.readFileSync(new URL('../components/builder/OtherConsumablesSection.tsx',import.meta.url),'utf8');
  assert.match(ui,/projectOtherConsumables/);
  assert.match(ui,/Replenish supplies/);
  assert.match(ui,/Discard empty packaging/);
  assert.match(ui,/Discard carried waste/);
  assert.match(ui,/Day-by-day Other Consumables forecast/);
});
test('v132 lifecycle maps imported or duplicate day IDs and prunes removed day entries',()=>{
  const actions=fs.readFileSync(new URL('../app/build/actions.ts',import.meta.url),'utf8');
  const lifecycle=fs.readFileSync(new URL('../lib/trip-planner-actions.ts',import.meta.url),'utf8');
  assert.match(actions,/remapOtherConsumableDays\(phase7.otherConsumables,sourceToNewDay\)/);
  assert.match(actions,/remapOtherConsumableDays\(other,duplicateDayIds\)/);
  assert.match(lifecycle,/pruneOtherConsumableDays\(activeOther,removedIds\)/);
});

