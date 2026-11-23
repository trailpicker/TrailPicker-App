import test from 'node:test';
import assert from 'node:assert/strict';
import { readFoodPlan, validateFoodPlan, projectFoodPlan, emptyFoodPlan } from '../lib/food-plan.ts';

const make = () => ({
  ...emptyFoodPlan(),
  foods: [
    { id:'rice',name:'Rice packet',gramsPerUnit:100,startingUnits:3,countInPack:true },
    { id:'bars',name:'Snack bar',gramsPerUnit:50,startingUnits:2,countInPack:true },
  ],
  meals:[{id:'i1',eventId:'m1',dayId:'d1',slot:'dinner',foodId:'rice',units:1},
    {id:'i2',eventId:'m2',dayId:'d2',slot:'lunch',foodId:'bars',units:1}],
  mealEvents:[
    {id:'m1',dayId:'d1',slot:'dinner',label:'Rice dinner',notes:'',audience:'group',serves:1,heated:true,requirements:['stove'],scenarioId:'default'},
    {id:'m2',dayId:'d2',slot:'lunch',label:'Snack lunch',notes:'',audience:'group',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'},
  ],
});
const days=['d1','d2'];
const route=[{id:'s1',kind:'resupply',dayId:'d2'}];

test('empty current plan is valid and round-trips in private logistics',()=>{
  const plan=emptyFoodPlan();
  assert.deepEqual(validateFoodPlan(plan,days,route),plan);
  assert.deepEqual(readFoodPlan({phase7:plan}),plan);
  assert.deepEqual(readFoodPlan(null),plan);
});
test('retired root fuel and resupply ledgers are rejected rather than silently resurrected',()=>{
  for(const extra of [{settings:{startingFuelGrams:30}},{resupplies:[]},{fuelDays:[]}]) {
    assert.throws(()=>validateFoodPlan({...emptyFoodPlan(),...extra},days,route));
  }
});
test('unknown food mass is not silently represented as complete',()=>{
  const p=make();p.foods[0].gramsPerUnit=null;
  const result=projectFoodPlan(p,days,route,0,0);
  assert.equal(result.missingFoodWeights,true);
  assert.equal(result.days[0].foodStartGrams,null);
});
test('food already in Builder can be excluded from double-counted carried mass',()=>{
  const p=make();p.foods[0].countInPack=false;
  const result=projectFoodPlan(p,days,route,500,400);
  assert.equal(result.initialCarriedKnownGrams,1000);
});
test('invalid root properties are rejected by current strict validation',()=>{
  assert.throws(()=>validateFoodPlan({...emptyFoodPlan(),unrecognized:true},days,route));
});
