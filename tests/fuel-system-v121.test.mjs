import test from 'node:test';
import assert from 'node:assert/strict';
import {validateFuelPlan,projectFuelPlan,readFuelPlan} from '../lib/fuel-system.ts';
import {projectFuelMeals,scheduleMealFuel,assessStoveSupply,assessStoveGear} from '../lib/fuel-meals.ts';
import {emptyFoodPlan,validateFoodPlan,projectFoodPlan} from '../lib/food-plan.ts';
import {pruneFuelPlanDays,remapFuelPlanDays} from '../lib/fuel-lifecycle.ts';
const ids=['d1','d2'];
const supply=(id='can',fuelType='isobutane-mix',containerType='canister',grams=150)=>({id,name:id,fuelType,containerType,startingGrams:grams,capacityGrams:230,tareGrams:90,countContainerInPack:true});
const stove=(extra={})=>({id:'st1',name:'Recorded cooking stove',compatibleFuelTypes:['isobutane-mix'],compatibleContainerTypes:['canister'],gramsPerLiter:12,linkedGearItemId:'gear-stove',...extra});
const baseFuel=()=>({mode:'supplies',version:1,supplies:[supply()],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0}],reserveGrams:0,countContentsInPack:true,stoves:[stove()],events:[]});
const food=()=>{const p=emptyFoodPlan();p.mealEvents=[{id:'breakfast',dayId:'d1',slot:'breakfast',label:'Oatmeal',notes:'',audience:'group',serves:2,heated:true,requirements:['stove','pot'],scenarioId:'default',waterLiters:0.3,portionMode:'per-person'}];return p;};
const gear=[{id:'gear-stove',name:'Stove',quantity:1}];
const budget=()=>({mealEventId:'breakfast',stoveId:'st1',heatedLiters:0.6});
test('v121 schema remains optional and old v120 fuel plans validate byte-for-byte',()=>{
 const original=baseFuel(); delete original.stoves;
 assert.deepEqual(validateFuelPlan(original,ids),original);
 assert.deepEqual(readFuelPlan(original),original);
});
test('stove + meal budget persist through strict Food Plan validation',()=>{
 const f=food();f.fuelPlan=baseFuel();f.fuelPlan.mealBudgets=[budget()];
 const copy=validateFoodPlan(f,ids,[]);
 assert.deepEqual(copy.fuelPlan,f.fuelPlan);
 assert.equal(copy.fuelPlan.stoves[0].linkedGearItemId,'gear-stove');
});
test('strict validation rejects duplicate IDs, unexpected data, invalid rates, fake meal references',()=>{
 const f=baseFuel();
 const invalid=[{...f,stoves:[stove(),stove()]},
   {...f,stoves:[stove({gramsPerLiter:-3})]},
   {...f,stoves:[stove({gramsPerLiter:0})]},
   {...f,stoves:[stove({compatibleFuelTypes:['propane','propane']})]},
   {...f,stoves:[stove({compatibleContainerTypes:['invalid']})]},
   {...f,stoves:[stove({hacked:true})]},
   {...f,mealBudgets:[budget(),budget()]},
   {...f,mealBudgets:[{...budget(),stoveId:'bad'}]},
   {...f,mealBudgets:[{...budget(),manualGrams:-1}]},
   {...f,mealBudgets:[{...budget(),heatedLiters:Infinity}]},
 ];
 for(const bad of invalid)assert.throws(()=>validateFuelPlan(bad,ids),/Invalid|Duplicate/);
 assert.throws(()=>validateFuelPlan({...f,mealBudgets:[budget()]},ids,[],[],['other-meal']),/Invalid fuel meal budget/);
 const wrong=food();wrong.fuelPlan={...f,mealBudgets:[{mealEventId:'ghost',heatedLiters:1}]};
 assert.throws(()=>validateFoodPlan(wrong,ids,[]),/Invalid fuel meal budget/);
});
test('consumption event meal/stove IDs are validated, only consume may link',()=>{
 const f=baseFuel();
 const consume={id:'e1',kind:'consume',dayId:'d1',order:10,supplyId:'can',grams:5,mealEventId:'breakfast',stoveId:'st1'};
 assert.deepEqual(validateFuelPlan({...f,events:[consume]},ids,[],[],['breakfast']).events,[consume]);
 assert.throws(()=>validateFuelPlan({...f,events:[{...consume,stoveId:'unknown'}]},ids),/Invalid fuel event/);
 assert.throws(()=>validateFuelPlan({...f,events:[{...consume,mealEventId:'gone'}]},ids,[],[],['breakfast']),/Invalid fuel event/);
 assert.throws(()=>validateFuelPlan({...f,events:[{...consume,kind:'handoff',grams:undefined}]},ids),/Only fuel consumption/);
});
test('group preparation water follows meal roster, but heated water does not get inferred',()=>{
 const p=food();p.mealParticipants=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}];
 const f=baseFuel(); f.mealBudgets=[{mealEventId:'breakfast',stoveId:'st1'}];
 const r=projectFuelMeals(p,f,ids,gear).rows[0];
 assert.equal(r.serves,3);assert.equal(r.waterPrepLiters,0.9);assert.equal(r.heatedLiters,null);
 assert.equal(r.estimatedGrams,null);assert.equal(r.scheduledGrams,0);
});
test('manual grams override calculated heated-litres times user rate, without ledger debit',()=>{
 const p=food(),f=baseFuel();f.mealBudgets=[budget()];
 const before=structuredClone(f);
 let r=projectFuelMeals(p,f,ids,gear).rows[0];
 assert.equal(r.estimatedGrams,7.2);assert.equal(r.missingGrams,7.2);
 assert.deepEqual(f,before);assert.equal(projectFuelPlan(f,ids).initialKnownGrams,150);
 f.mealBudgets=[{...budget(),manualGrams:9}];
 r=projectFuelMeals(p,f,ids,gear).rows[0];assert.equal(r.estimatedGrams,9);
});
test('explicit scheduling debits once and repeated scheduling cannot double-count',()=>{
 const p=food(),f=baseFuel();f.mealBudgets=[budget()];
 const added=scheduleMealFuel(p,f,ids,'breakfast',()=> 'fuel-for-breakfast');
 assert.equal(added.events[0].grams,7.2);assert.equal(added.events[0].stoveId,'st1');
 assert.equal(added.events[0].mealEventId,'breakfast');
 assert.equal(projectFuelPlan(added,ids).days[0].endGrams,142.8);
 const report=projectFuelMeals(p,added,ids,gear).rows[0];
 assert.equal(report.missingGrams,0);assert.equal(report.fulfilledGrams,7.2);
 assert.throws(()=>scheduleMealFuel(p,added,ids,'breakfast',()=> 'repeat'),/No known/);
 assert.equal(f.events.length,0);
});
test('known daily totals prevent unsignalled duplicate debit',()=>{
 const f=baseFuel(); f.days[0].gramsUsed=30;f.mealBudgets=[budget()];
 assert.throws(()=>scheduleMealFuel(food(),f,ids,'breakfast',()=> 'bad'),/Convert the existing daily fuel total/);
 assert.equal(projectFuelPlan(f,ids).days[0].fulfilledGrams,30);
 const r=projectFuelMeals(food(),f,ids,gear).rows[0];
 assert.match(r.warnings.join(' '),/daily fuel total/);
});
test('linked partial usage schedules only the gap, unlinked usage does not count as meal coverage',()=>{
 const f=baseFuel();f.mealBudgets=[budget()];
 f.events=[{id:'e',dayId:'d1',kind:'consume',supplyId:'can',order:10,grams:3,mealEventId:'breakfast'},
           {id:'e2',dayId:'d1',kind:'consume',supplyId:'can',order:20,grams:20}];
 const r=projectFuelMeals(food(),f,ids,gear);
 assert.equal(r.rows[0].missingGrams,4.2);assert.deepEqual(r.unassignedFuelEventIds,['e2']);
 const next=scheduleMealFuel(food(),f,ids,'breakfast',()=> 'remaining');
 assert.equal(next.events[2].grams,4.2);
 assert.equal(projectFuelMeals(food(),next,ids,gear).rows[0].missingGrams,0);
});
test('fuel compatibility checks type and container separately and never invents compatibility',()=>{
 assert.deepEqual(assessStoveSupply(stove(),supply()).filter(x=>x.includes('not in')),[]);
 assert.ok(assessStoveSupply(stove(),supply('liquid','white-gas','bottle')).some(w=>w.includes('Fuel type')));
 assert.ok(assessStoveSupply(stove(),supply('b','isobutane-mix','bottle')).some(w=>w.includes('Container type')));
 assert.equal(assessStoveSupply(stove({compatibleFuelTypes:[],compatibleContainerTypes:[]}),supply()).length,2);
 assert.equal(assessStoveSupply(undefined,supply()).length,1);
});
test('Builder gear references detect removed and zero-quantity stoves',()=>{
 assert.equal(assessStoveGear(stove(),gear).length,0);
 assert.match(assessStoveGear(stove(),[])[0],/removed/);
 assert.match(assessStoveGear(stove(),[{...gear[0],quantity:0}])[0],/zero quantity/);
 assert.match(assessStoveGear(stove({linkedGearItemId:undefined}),gear)[0],/not linked/);
});
test('insufficient actual fuel warns even if budget was allocated',()=>{
 const p=food(),f=baseFuel();f.supplies=[supply('can','isobutane-mix','canister',2)];
 f.mealBudgets=[{...budget(),manualGrams:7}];
 const added=scheduleMealFuel(p,f,ids,'breakfast',()=> 'e');
 const r=projectFuelMeals(p,added,ids,gear).rows[0];
 assert.equal(r.scheduledGrams,7);assert.equal(r.fulfilledGrams,2);
 assert.equal(r.missingGrams,0);assert.match(r.warnings.join(' '),/not fully fulfilled/);
});
test('inactive meal scenarios never add advisory demand, but linked fuel events still debit',()=>{
 const p=food();p.mealEvents.push({...p.mealEvents[0],id:'other',scenarioId:'alternative',label:'Alternative lunch'});
 const f=baseFuel();f.mealBudgets=[budget(),{mealEventId:'other',manualGrams:17}];
 f.events=[{id:'ea',dayId:'d1',kind:'consume',supplyId:'can',grams:9,order:10,mealEventId:'other'}];
 const r=projectFuelMeals(p,f,ids,gear);
 assert.equal(r.rows.length,1);assert.equal(r.totalEstimatedKnownGrams,7.2);
 assert.match(r.warnings.join(' '),/inactive/);
 assert.equal(projectFuelPlan(f,ids).days[0].fulfilledGrams,9);
});
test('changing meal day is visible and does not silently move fuel consumption',()=>{
 const f=baseFuel();f.mealBudgets=[budget()];f.events=[{id:'use',dayId:'d2',kind:'consume',supplyId:'can',order:10,grams:4,mealEventId:'breakfast'}];
 assert.match(projectFuelMeals(food(),f,ids,gear).rows[0].warnings.join(' '),/different itinerary day/);
});
test('no-cook meals with positive fuel and unheated meals with heating flag are warned',()=>{
 const p=food();p.mealEvents[0].heated=false;p.mealEvents[0].requirements=['no-cook'];
 const f=baseFuel();f.mealBudgets=[{...budget(),manualGrams:10}];
 const r=projectFuelMeals(p,f,ids,gear).rows[0];
 assert.match(r.warnings.join(' '),/unheated/);assert.match(r.warnings.join(' '),/no-cook/);
});
test('fuel forecast and meal estimates never double count contents or tare mass',()=>{
 const p=food();p.fuelPlan=baseFuel();p.fuelPlan.mealBudgets=[budget()];
 const before=projectFoodPlan(p,ids,[],1000,0);
 const after=projectFoodPlan({...p,fuelPlan:{...p.fuelPlan,mealBudgets:[{...budget(),manualGrams:80}]}},ids,[],1000,0);
 assert.equal(before.initialCarriedKnownGrams,after.initialCarriedKnownGrams);
 assert.equal(before.days[0].fuelEndGrams,after.days[0].fuelEndGrams);
});
test('day deletion prunes removed meal budgets and clears orphaned links',()=>{
 const f=baseFuel();f.mealBudgets=[budget(),{mealEventId:'removed',manualGrams:20}];
 f.events=[{id:'old',dayId:'d1',kind:'consume',supplyId:'can',order:10,grams:3,mealEventId:'removed'}];
 const pruned=pruneFuelPlanDays(f,new Set(),new Set(['breakfast']));
 assert.deepEqual(pruned.mealBudgets,[budget()]);assert.equal(pruned.events[0].mealEventId,undefined);
 assert.equal(f.events[0].mealEventId,'removed');
});
test('duplicating a trip strips stale stove Builder links while preserving meal IDs',()=>{
 const f=baseFuel();f.mealBudgets=[budget()];
 const mapped=remapFuelPlanDays(f,new Map([['d1','x1'],['d2','x2']]),true);
 assert.equal(mapped.stoves[0].linkedGearItemId,undefined);
 assert.equal(mapped.mealBudgets[0].mealEventId,'breakfast');
 assert.equal(mapped.days[0].dayId,'x1');assert.equal(f.stoves[0].linkedGearItemId,'gear-stove');
});
test('stove fuel compatibility appears in meal-linked consumption warning',()=>{
 const f=baseFuel();f.supplies=[supply('liquid','white-gas','bottle')];f.mealBudgets=[budget()];
 f.events=[{id:'burn',dayId:'d1',kind:'consume',supplyId:'liquid',order:10,grams:7.2,mealEventId:'breakfast',stoveId:'st1'}];
 assert.match(projectFuelMeals(food(),f,ids,gear).rows[0].warnings.join(' '),/not in the stove/);
});

