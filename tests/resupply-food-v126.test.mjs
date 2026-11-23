import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFoodPlan,validateFoodPlan,readFoodPlan,projectFoodPlan} from '../lib/food-plan.ts';
import {foodInventoryBalances,removeFoodsAndReferences,convertFoodMeasurement} from '../lib/food-inventory.ts';
import {linkedFoodArrivals,foodPickupQuantity,linkedFoodConflicts} from '../lib/resupply-food.ts';
import {resupplyPlanIssues,validateResupplyPlan,moveResupplyEvent} from '../lib/resupply-plan.ts';
const days=['d1','d2','d3'];
const stops=[{id:'town',dayId:'d3',kind:'resupply'},{id:'camp',dayId:'d3',kind:'camp'}];
const food={id:'pouch',name:'Pouch',startingUnits:1,gramsPerUnit:100,packageGrams:10,countInPack:true,unitType:'pouch'};
const meal=(slot,id)=>({id:'i-'+id,eventId:id,foodId:'pouch',dayId:'d3',slot,units:1});
const event=(slot,id)=>({id,dayId:'d3',slot,label:id,notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'});
const line=(qty=4,extra={})=>({id:'line',category:'food',description:'Pouch',quantity:qty,unit:'units',foodId:'pouch',...extra});
const pickup=(extra={})=>({id:'pickup',dayId:'d3',order:0,name:'Afternoon pickup',status:'planned',notes:'',waypointId:'town',foodPosition:'after-lunch',foodInventoryLinked:true,lines:[line()],...extra});
const setup=(supply=pickup())=>{
 const p=emptyFoodPlan();p.foods=[structuredClone(food)];p.mealEvents=[event('lunch','lunch'),event('dinner','dinner')];p.meals=[meal('lunch','lunch'),meal('dinner','dinner')];
 p.resupplyPlan={version:1,events:[supply]};return p;
};
const forecast=(p)=>projectFoodPlan(p,days,stops,1000,0);
const shortage=(row)=>row.shortfalls.reduce((sum,s)=>sum+s.missingUnits,0);

test('afternoon pickup after lunch leaves morning 1, lunch 0, dinner 3',()=>{
 const p=setup(),r=forecast(p);assert.equal(shortage(r.days[2]),0);
 assert.equal(r.foodPickupTrace[0].before,0);assert.equal(r.foodPickupTrace[0].after,4);
 assert.equal(r.days[2].foodAddedGrams,440);assert.equal(r.days[2].foodConsumedGrams,200);
 assert.equal(r.days[2].foodEndGrams,350); // 3 pouches plus packaging retained until explicitly disposed
 assert.equal(r.days[2].foodPeakKnownGrams,450);
 assert.equal(r.days[2].packPeakKnownGrams,1450);
});
test('late pickup cannot satisfy lunch, but can satisfy dinner',()=>{
 const p=setup();p.foods[0].startingUnits=0;const r=forecast(p);
 assert.equal(shortage(r.days[2]),1);assert.equal(r.foodPickupTrace[0].before,0);
 assert.equal(r.days[2].foodConsumedGrams,100);
});
test('unanchored pickup conservatively enters after dinner',()=>{
 const p=setup({...pickup(),foodPosition:undefined});p.foods[0].startingUnits=0;
 const r=forecast(p);assert.equal(shortage(r.days[2]),2);
 assert.equal(r.days[2].foodEndGrams,440);
 assert.ok(resupplyPlanIssues(p.resupplyPlan,days,stops,['pouch']).some(i=>i.code==='food-order-uncertain'));
});
test('before breakfast pickup satisfies both meals without retroactive consumption',()=>{
 const p=setup({...pickup(),foodPosition:'before-breakfast'});p.foods[0].startingUnits=0;
 const r=forecast(p);assert.equal(shortage(r.days[2]),0);
 assert.equal(r.foodPickupTrace[0].before,0);assert.equal(r.days[2].foodConsumedGrams,200);
});
test('after breakfast pickup satisfies lunch; after lunch pickup does not',()=>{
 const p=setup({...pickup(),foodPosition:'after-breakfast'});p.foods[0].startingUnits=0;
 assert.equal(shortage(forecast(p).days[2]),0);
 p.resupplyPlan.events[0].foodPosition='after-lunch';assert.equal(shortage(forecast(p).days[2]),1);
});
test('two same-day pickups honor explicit ordering and no duplicate credit',()=>{
 const p=setup();p.foods[0].startingUnits=0;
 p.resupplyPlan.events=[pickup({id:'b',order:1,lines:[line(2,{id:'b1'})]}),pickup({id:'a',order:0,lines:[line(3,{id:'a1'})]})];
 const r=forecast(p);assert.deepEqual(r.foodPickupTrace.map(x=>[x.eventId,x.before,x.after]),[['a',0,3],['b',3,5]]);
 const before=structuredClone(p);const moved=moveResupplyEvent(p.resupplyPlan,'b',-1);
 assert.deepEqual(p,before);assert.deepEqual(forecast({...p,resupplyPlan:moved}).foodPickupTrace.map(x=>x.eventId),['b','a']);
});
test('v125 scheduling records remain inert unless explicitly opted in',()=>{
 const p=setup({...pickup(),foodInventoryLinked:undefined});const basic={...p,resupplyPlan:undefined};
 assert.deepEqual(forecast(p),forecast(basic));
 assert.equal(foodInventoryBalances(p)[0].restock,0);
});
test('draft, missed and cancelled pickups never create stock',()=>{
 for(const status of ['draft','missed','cancelled']){
  const p=setup({...pickup(),status});assert.deepEqual(forecast(p),forecast({...p,resupplyPlan:undefined}));
 }
});
test('collected without received quantities credits nothing and remains explicitly uncertain',()=>{
 const p=setup({...pickup(),status:'collected'});
 const r=forecast(p);assert.equal(r.days[2].foodResupplyUncertain,true);
 assert.equal(r.foodPickupTrace[0].quantity,null);assert.equal(r.foodPickupTrace[0].after,0);
 assert.ok(resupplyPlanIssues(p.resupplyPlan,days,stops,['pouch']).some(i=>i.code==='receipt-unrecorded'));
 assert.equal(foodInventoryBalances(p)[0].restock,0);
});
test('partial receipt records actual stock even when less than expected',()=>{
 const p=setup({...pickup(),status:'partially-collected',lines:[line(4,{receivedQuantity:2})]});
 assert.equal(forecast(p).days[2].foodAddedGrams,220);
 assert.equal(forecast(p).foodPickupTrace[0].quantity,2);
 assert.equal(foodInventoryBalances(p)[0].restock,2);
});
test('zero quantity is distinct from unknown receipt',()=>{
 const p=setup({...pickup(),status:'collected',lines:[line(4,{receivedQuantity:0})]});
 assert.equal(forecast(p).days[2].foodResupplyUncertain,undefined);
 assert.equal(forecast(p).foodPickupTrace?.length??0,0);
 assert.equal(foodInventoryBalances(p)[0].restock,0);
});
test('unknown planned quantity never becomes 0 in the trace',()=>{
 const p=setup({...pickup(),lines:[line(null)]});
 assert.equal(forecast(p).foodPickupTrace[0].quantity,null);
 assert.equal(forecast(p).days[2].foodResupplyUncertain,true);
});
test('editing a pickup quantity recalculates without creating separate ledger records',()=>{
 const p=setup(),before=structuredClone(p),one=forecast(p);
 const edited=structuredClone(p);edited.resupplyPlan.events[0].lines[0].quantity=2;
 const two=forecast(edited);assert.equal(one.days[2].foodAddedGrams,440);
 assert.equal(two.days[2].foodAddedGrams,220);assert.deepEqual(p,before);
 assert.equal(forecast(edited).days[2].foodAddedGrams,220);
});
test('trip day ordering controls availability on the following day',()=>{
 const p=setup({...pickup(),foodPosition:undefined});p.foods[0].startingUnits=0;
 p.mealEvents.push({...event('breakfast','breakfast'),dayId:'d2'});
 // Next day = d3? Pickup d2 before later day d3, so food available to d3.
 p.resupplyPlan.events[0].dayId='d2';p.resupplyPlan.events[0].waypointId=undefined;
 assert.equal(shortage(forecast(p).days[2]),0);
});
test('linked item unit must match Food Inventory measurement',()=>{
 const p=setup({...pickup(),lines:[line(3,{unit:'g'})]});
 assert.throws(()=>validateFoodPlan(p,days,stops),/incompatible unit/);
});
test('two distinct foods in one pickup are valid and separately tracked',()=>{
 const p=setup();p.foods.push({...food,id:'bar',name:'Bar',startingUnits:0,gramsPerUnit:20});
 p.resupplyPlan.events[0].lines.push({id:'other',category:'food',description:'Bar',foodId:'bar',unit:'units',quantity:3});
 validateFoodPlan(p,days,stops);const r=forecast(p);
 assert.deepEqual(r.foodPickupTrace.map(t=>[t.foodId,t.quantity]),[['pouch',4],['bar',3]]);
 assert.equal(r.days[2].foodAddedGrams,530); // 440 + 90 including new packaging
});
test('stale food IDs and duplicate food lines are blocked',()=>{
 const p=setup();p.resupplyPlan.events[0].lines[0].foodId='removed';
 assert.throws(()=>validateFoodPlan(p,days,stops),/Invalid resupply contents/);
 p.resupplyPlan.events[0].lines[0].foodId='pouch';p.resupplyPlan.events[0].lines.push({...line(),id:'duplicate'});
 assert.throws(()=>validateFoodPlan(p,days,stops),/repeats Pouch/);
});
test('food removal clears only affected resupply lines, preserving other contents',()=>{
 const p=setup();p.resupplyPlan.events[0].lines.push({id:'water',category:'water',description:'Water',quantity:2,unit:'L'});
 const removed=removeFoodsAndReferences(p,new Set(['pouch']));
 assert.equal(removed.resupplyPlan.events[0].lines.length,1);
 assert.equal(removed.resupplyPlan.events[0].lines[0].category,'water');
 assert.equal(removed.foods.length,0);
 validateFoodPlan(removed,days,stops);
});
test('converting linked countable food to bulk refuses destructive conversion',()=>{
 const p=setup();p.meals=[];
 assert.throws(()=>convertFoodMeasurement(p,'pouch','g'),/Remove or reassign scheduled meals and resupplies/);
});
test('received quantities validate non-negative, finite and category-specific',()=>{
 const p=setup({...pickup(),status:'collected',lines:[line(4,{receivedQuantity:2})]});
 assert.equal(validateResupplyPlan(p.resupplyPlan,days,stops,['pouch']).events[0].lines[0].receivedQuantity,2);
 p.resupplyPlan.events[0].lines[0].receivedQuantity=-1;
 assert.throws(()=>validateResupplyPlan(p.resupplyPlan,days,stops,['pouch']),/Invalid resupply contents/);
 p.resupplyPlan.events[0].lines[0].receivedQuantity=NaN;
 assert.throws(()=>validateResupplyPlan(p.resupplyPlan,days,stops,['pouch']),/Invalid resupply contents/);
});
test('new fields round-trip through strict save and nonthrowing private read',()=>{
 const p=setup({...pickup(),status:'collected',lines:[line(4,{receivedQuantity:3})]});
 assert.deepEqual(validateFoodPlan(p,days,stops).resupplyPlan,p.resupplyPlan);
 assert.deepEqual(readFoodPlan({phase7:p}).resupplyPlan,p.resupplyPlan);
});
test('unlinked food description is rejected when pickup is active to prevent false promises',()=>{
 const p=setup({...pickup(),lines:[{id:'x',category:'food',description:'Unmatched',quantity:2,unit:'units'}]});
 assert.throws(()=>validateFoodPlan(p,days,stops),/unlinked food line/);
});

test('uncertainty from unknown food receipts follows later itinerary days',()=>{
 const p=setup({...pickup(),status:'partially-collected',lines:[line(4,{receivedQuantity:null})]});
 p.resupplyPlan.events[0].dayId='d1';p.resupplyPlan.events[0].waypointId=undefined;
 const r=forecast(p);
 assert.equal(r.days[0].foodResupplyUncertain,true);
 assert.equal(r.days[1].foodResupplyUncertain,true);
 assert.equal(r.days[2].foodResupplyUncertain,true);
 assert.equal(foodInventoryBalances(p)[0].supplyUncertain,true);
});

