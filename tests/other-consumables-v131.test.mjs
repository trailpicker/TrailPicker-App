import test from 'node:test';
import assert from 'node:assert/strict';
import {readOtherConsumables,validateOtherConsumables,projectOtherStartingMass,emptyOtherConsumablesPlan,pruneOtherParticipants,detachOtherGearLinks} from '../lib/other-consumables.ts';
import {emptyFoodPlan,validateFoodPlan,readFoodPlan,projectFoodPlan} from '../lib/food-plan.ts';
import fs from 'node:fs';
const supply=(patch={})=>({id:'other-1',name:'Sunscreen',category:'Sun protection',unit:'mL',gramsPerUnit:1.2,
  startingQuantity:70,capacity:100,tareGrams:25,countContentsInPack:true,countTareInPack:true,...patch});
const plan=(...rows)=>({version:1,supplies:rows});
const fp=(other,participants=[])=>{const v=emptyFoodPlan();v.otherConsumables=other;v.mealParticipants=participants;return v;};
const days=['day-one','day-two'];
const valid=(other,participants=[])=>validateFoodPlan(fp(other,participants),days,[]);
const forecast=(other,base=1000,builder=100)=>projectFoodPlan(fp(other),days,[],base,builder);

test('v131 empty inventory is valid and has no mass',()=>{
 assert.deepEqual(validateOtherConsumables(emptyOtherConsumablesPlan()),emptyOtherConsumablesPlan());
 assert.deepEqual(projectOtherStartingMass(undefined),{knownGrams:0,contentsKnownGrams:0,tareKnownGrams:0,hasUnknownMass:false,supplies:[]});
});
test('v131 partial sunscreen tracks contents and retained packaging independently',()=>{
 const p=plan(supply());const mass=projectOtherStartingMass(p);
 assert.equal(mass.contentsKnownGrams,84);assert.equal(mass.tareKnownGrams,25);assert.equal(mass.knownGrams,109);
 assert.equal(mass.hasUnknownMass,false);
 assert.deepEqual(validateOtherConsumables(p),p);
});
test('v131 water-like units do not imply density; mL mass is unknown unless entered',()=>{
 const result=projectOtherStartingMass(plan(supply({gramsPerUnit:null})));
 assert.equal(result.knownGrams,25);assert.equal(result.hasUnknownMass,true);
});
test('v131 unknown starting quantity stays unknown not zero',()=>{
 const result=projectOtherStartingMass(plan(supply({startingQuantity:null})));
 assert.equal(result.contentsKnownGrams,0);assert.equal(result.tareKnownGrams,25);
 assert.equal(result.hasUnknownMass,true);
});
test('v131 unknown mass of zero stock does not trigger false uncertainty',()=>{
 const result=projectOtherStartingMass(plan(supply({startingQuantity:0,gramsPerUnit:null,tareGrams:0})));
 assert.equal(result.knownGrams,0);assert.equal(result.hasUnknownMass,false);
});
test('v131 automatic grams and kilograms conversions require fixed unit mass',()=>{
 const grams=supply({unit:'g',gramsPerUnit:1,startingQuantity:150,capacity:200});
 const kilograms=supply({id:'other-2',unit:'kg',gramsPerUnit:1000,startingQuantity:0.1,capacity:0.2});
 assert.equal(projectOtherStartingMass(plan(grams,kilograms)).contentsKnownGrams,250);
 assert.throws(()=>validateOtherConsumables(plan({...grams,gramsPerUnit:1.1})),/Invalid Other/);
 assert.throws(()=>validateOtherConsumables(plan({...kilograms,gramsPerUnit:999})),/Invalid Other/);
});
test('v131 linked Builder container never counts tare again',()=>{
 const linked=supply({linkedGearItemId:'bottle',countTareInPack:false});
 const mass=projectOtherStartingMass(plan(linked));assert.equal(mass.knownGrams,84);
 assert.throws(()=>validateOtherConsumables(plan({...linked,countTareInPack:true})),/Invalid Other/);
});
test('v131 all weight inclusion flags can be turned off for Builder counted full product',()=>{
 const s=supply({countContentsInPack:false,countTareInPack:false,gramsPerUnit:null,startingQuantity:null});
 const mass=projectOtherStartingMass(plan(s));assert.equal(mass.knownGrams,0);assert.equal(mass.hasUnknownMass,false);
});
test('v131 missing tare counts as uncertainty only if explicitly included',()=>{
 assert.equal(projectOtherStartingMass(plan(supply({tareGrams:null,countTareInPack:false}))).hasUnknownMass,false);
 assert.equal(projectOtherStartingMass(plan(supply({tareGrams:null,countTareInPack:true}))).hasUnknownMass,true);
});
test('v131 optional capacity accepts partial supplies but rejects overflow',()=>{
 const base=supply({startingQuantity:70,capacity:100});assert.deepEqual(validateOtherConsumables(plan(base)).supplies[0],base);
 assert.throws(()=>validateOtherConsumables(plan({...base,startingQuantity:101})),/Invalid Other/);
});
test('v131 countable pieces and uses must use whole numbers',()=>{
 assert.throws(()=>validateOtherConsumables(plan(supply({unit:'piece',startingQuantity:1.5}))),/Invalid Other/);
 assert.throws(()=>validateOtherConsumables(plan(supply({unit:'use',capacity:1.5}))),/Invalid Other/);
 assert.deepEqual(validateOtherConsumables(plan(supply({unit:'piece',startingQuantity:12,capacity:20}))).supplies[0].startingQuantity,12);
});
test('v131 custom units need user label; category may be custom',()=>{
 assert.throws(()=>validateOtherConsumables(plan(supply({unit:'custom'}))),/Invalid Other/);
 assert.equal(validateOtherConsumables(plan(supply({unit:'custom',customUnit:'wipes',category:'First aid'}))).supplies[0].customUnit,'wipes');
 assert.throws(()=>validateOtherConsumables(plan(supply({unit:'mL',customUnit:'wipes'}))),/Invalid Other/);
});
test('v131 private server validation rejects duplicate IDs, unknown fields and malformed plans',()=>{
 assert.throws(()=>validateOtherConsumables(plan(supply(),supply())),/Duplicate Other/);
 assert.throws(()=>validateOtherConsumables(plan({...supply(),injected:true})),/Invalid Other/);
 assert.throws(()=>validateOtherConsumables({version:2,supplies:[]}),/Invalid Other/);
 assert.throws(()=>validateOtherConsumables(plan({...supply(),startingQuantity:Infinity})),/Invalid Other/);
 assert.throws(()=>validateOtherConsumables(plan({...supply(),countContentsInPack:'true'})),/Invalid Other/);
});
test('v131 participant ownership requires an existing roster entry on save',()=>{
 assert.throws(()=>validateOtherConsumables(plan(supply({participantId:'absent'})),['one']),/Invalid Other/);
 assert.doesNotThrow(()=>validateOtherConsumables(plan(supply({participantId:'one'})),['one']));
});
test('v131 pruning removed participants preserves supplies and quantities',()=>{
 const original=plan(supply({participantId:'gone'}));const before=structuredClone(original);
 const clean=pruneOtherParticipants(original,new Set());
 assert.equal(clean.supplies[0].participantId,undefined);assert.equal(clean.supplies[0].startingQuantity,70);
 assert.deepEqual(original,before);
});
test('v131 duplication detaches stale Builder ID and does not count tare automatically',()=>{
 const original=plan(supply({linkedGearItemId:'old-build-item',countTareInPack:false}));
 const clean=detachOtherGearLinks(original);
 assert.equal(clean.supplies[0].linkedGearItemId,undefined);
 assert.equal(clean.supplies[0].countTareInPack,false);
 assert.equal(clean.supplies[0].startingQuantity,70);
 assert.equal(original.supplies[0].linkedGearItemId,'old-build-item');
});
test('v131 non-throwing read drops invalid rows and duplicate IDs',()=>{
 const raw=plan(supply(),{...supply(),id:'bad',startingQuantity:-10},supply());
 const result=readOtherConsumables(raw);
 assert.equal(result.supplies.length,1);
 assert.equal(readOtherConsumables({version:9,supplies:[]}),undefined);
});
test('v131 round-trip in private phase7 keeps other inventory intact',()=>{
 const other=plan(supply());const validated=valid(other);
 assert.deepEqual(validated.otherConsumables,other);
 assert.deepEqual(readFoodPlan({phase7:validated}).otherConsumables,other);
});
test('v131 existing Food plan still validates without other inventory',()=>{
 const initial=emptyFoodPlan();assert.deepEqual(validateFoodPlan(initial,days,[]),initial);
 assert.deepEqual(readFoodPlan({phase7:initial}),initial);
});
test('v131 Food plan rejects invalid other inventory instead of silently saving it',()=>{
 assert.throws(()=>valid(plan({...supply(),gramsPerUnit:-5})),/Invalid Other/);
});
test('v131 other supply mass appears once in starting and each daily forecast',()=>{
 const result=forecast(plan(supply()));
 assert.equal(result.otherStartingKnownGrams,109);
 assert.equal(result.initialCarriedKnownGrams,1209);
 assert.equal(result.days[0].packStartKnownGrams,1209);
 assert.equal(result.days[0].packEndKnownGrams,1209);
 assert.equal(result.days[1].packStartKnownGrams,1209);
});
test('v131 unknown Other mass carries incomplete flag without inventing an estimate',()=>{
 const result=forecast(plan(supply({gramsPerUnit:null,startingQuantity:null})));
 assert.equal(result.otherHasUnknownMass,true);
 assert.equal(result.otherStartingKnownGrams,25);
 assert.equal(result.initialCarriedKnownGrams,1125);
});
test('v131 UI provides the current Other supplies resource editor',()=>{
 const ui=fs.readFileSync(new URL('../components/builder/FoodConsumablesPlanner.tsx',import.meta.url),'utf8');
 assert.match(ui,/resource === "other"/);
 assert.match(ui,/OtherConsumablesSection value=\{plan.otherConsumables\}/);
 assert.doesNotMatch(ui,/Legacy Builder consumable mass used per day/);
 assert.match(ui,/otherMass.hasUnknownMass/);
});
test('v131 import and duplication clear obsolete Builder references',()=>{
 const action=fs.readFileSync(new URL('../app/build/actions.ts',import.meta.url),'utf8');
 assert.match(action,/phase7.otherConsumables \? \{otherConsumables:detachOtherGearLinks/);
 assert.match(action,/otherConsumables:detachOtherGearLinks\(remapOtherConsumableDays\(other,duplicateDayIds\)\)/);
});

