import test from 'node:test';
import assert from 'node:assert/strict';
import {validateFuelPlan,readFuelPlan,projectFuelPlan,fuelQuantityToGrams} from '../lib/fuel-system.ts';
import {emptyFoodPlan,readFoodPlan,validateFoodPlan,projectFoodPlan} from '../lib/food-plan.ts';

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
test('two partly-used canisters deplete FIFO; tare stays after contents exhaust',()=>{
 const plan=fuel([supply('A',50),supply('B',70)], [{dayId:'day1',gramsUsed:80},{dayId:'day2',gramsUsed:40},{dayId:'day3',gramsUsed:0}]);
 const original=structuredClone(plan),r=projectFuelPlan(plan,days);
 assert.deepEqual(plan,original);
 assert.equal(r.initialKnownGrams,120);assert.equal(r.initialTareKnownGrams,200);
 assert.equal(r.days[0].fulfilledGrams,80);assert.equal(r.days[0].endGrams,40);assert.equal(r.days[0].tareMassEndGrams,200);
 assert.equal(r.days[1].endGrams,0);assert.equal(r.days[1].shortfallGrams,0);
 assert.equal(r.supplies.find(s=>s.id==='A').remainingGrams,0);
});
test('day-specific new supply enters on that day, not at trip start',()=>{
 const plan=fuel([supply('A',20),supply('B',100,{availableDayId:'day2',tareGrams:70})],
  [{dayId:'day1',gramsUsed:30},{dayId:'day2',gramsUsed:40},{dayId:'day3',gramsUsed:0}]);
 const r=projectFuelPlan(plan,days);
 assert.equal(r.initialKnownGrams,20);assert.equal(r.days[0].shortfallGrams,10);
 assert.equal(r.days[1].addedKnownGrams,100);assert.equal(r.days[1].startGrams,100);
 assert.equal(r.days[1].endGrams,60);assert.equal(r.days[1].tareMassStartGrams,170);
});
test('unknown usage makes later totals uncertain without treating unknown as zero',()=>{
 const f=fuel([supply('A',200)],[{dayId:'day1',gramsUsed:null},{dayId:'day2',gramsUsed:35}]);
 const r=projectFuelPlan(f,days);
 assert.equal(r.days[0].requestedGrams,null);
 assert.equal(r.days[0].endGrams,null);
 assert.equal(r.days[1].endGrams,null);assert.equal(r.days[1].shortfallGrams,null);
 assert.equal(r.days[2].requestedGrams,null);
 assert.equal(r.hasUnknownDemand,true);
});
test('unknown starting supply never creates a falsely certain shortfall or balance',()=>{
 const f=fuel([supply('A',null,{capacityGrams:null}),supply('B',30)],[{dayId:'day1',gramsUsed:50}]);
 const r=projectFuelPlan(f,['day1']);
 assert.equal(r.days[0].fulfilledGrams,30);assert.equal(r.days[0].shortfallGrams,null);
 assert.equal(r.days[0].endGrams,null);
 assert.equal(r.hasUnknownStartingFuel,true);
});
test('preferred canister changes allocation but refuses physically unavailable supply',()=>{
 const f=fuel([supply('A',30),supply('B',100,{availableDayId:'day3'})],[{dayId:'day1',gramsUsed:20,preferredSupplyId:'B'}]);
 const r=projectFuelPlan(f,['day1','day2','day3']);
 assert.equal(r.days[0].fulfilledGrams,20);
 assert.ok(r.days[0].warnings.some(w=>w.includes('not yet available')));
});
test('reserve warning is advisory and does not remove reserve fuel',()=>{
 const f=fuel([supply('A',20)],[{dayId:'day1',gramsUsed:15}]);f.reserveGrams=10;
 const r=projectFuelPlan(f,['day1']);
 assert.equal(r.days[0].reserveGapGrams,5);
 assert.equal(r.days[0].endGrams,5);
});
test('unit conversion requires density for volume and never guesses',()=>{
 assert.equal(fuelQuantityToGrams(0.23,'kg'),230);
 assert.equal(fuelQuantityToGrams(250,'mL'),null);
 assert.equal(fuelQuantityToGrams(250,'mL',0.8),200);
 assert.equal(fuelQuantityToGrams(1,'L',0.8),800);
 assert.equal(fuelQuantityToGrams(1,'fl-oz',0.8),23.659);
 assert.equal(fuelQuantityToGrams(-5,'g'),null);
});
test('fuel contents pack flag excludes only contents, not separately counted canister tare',()=>{
 const plan=emptyFoodPlan();plan.fuelPlan=fuel([supply('A',200,{tareGrams:95,countContainerInPack:true})],[{dayId:'day1',gramsUsed:100}]);
 plan.fuelPlan.countContentsInPack=false;
 const f=projectFoodPlan(plan,['day1'],[],1000,0);
 assert.equal(f.initialCarriedKnownGrams,1095);assert.equal(f.days[0].packEndKnownGrams,1095);
});

