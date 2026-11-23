import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyResupplyPlan,validateResupplyPlan,readResupplyPlan,orderedResupplyEvents,moveResupplyEvent,
  setResupplyDay,resupplyPlanIssues,remapResupplyPlanDays,pruneResupplyPlanDays} from '../lib/resupply-plan.ts';
import {emptyFoodPlan,readFoodPlan,validateFoodPlan,projectFoodPlan} from '../lib/food-plan.ts';
import {parseLogistics} from '../lib/build-validation.ts';
import {emptyLogistics} from '../lib/trip-planner.ts';

const days=['day1','day2','day3'];
const points=[{id:'first',dayId:'day3',kind:'waypoint',name:'Trail pass',time:'10:30'},
  {id:'second',dayId:'day3',kind:'resupply',name:'Town stop',time:'16:00'},
  {id:'lake',dayId:'day1',kind:'water',name:'Lake'}];
const food={id:'pouch',name:'Meal pouch',gramsPerUnit:120,startingUnits:1,countInPack:true};
const lines=[{id:'l1',category:'food',description:'Meal pouch',quantity:4,unit:'units',foodId:'pouch'},
  {id:'l2',category:'water',description:'Cache water',quantity:2,unit:'L'},
  {id:'l3',category:'fuel',description:'Canister',quantity:230,unit:'g'}];
const event=(id='pickup',patch={})=>({id,dayId:'day3',order:0,name:'Resupply at town',status:'planned',notes:'',lines:structuredClone(lines),...patch});
const plan=(events=[event()])=>({version:1,events});
const validate=(p)=>validateResupplyPlan(p,days,points,['pouch']);
const issues=(p)=>resupplyPlanIssues(p,days,points,['pouch']).map(x=>x.code);

test('empty v1 model is valid and no migration is required',()=>{
  assert.deepEqual(validate(emptyResupplyPlan()),emptyResupplyPlan());
  assert.deepEqual(readResupplyPlan(emptyResupplyPlan()),emptyResupplyPlan());
});
test('food, water, fuel planned lines survive strict round trip',()=>{
  const p=plan();assert.deepEqual(validate(p),p);assert.deepEqual(readResupplyPlan(p),p);
});
test('multiple resupplies per day have explicit deterministic sequence, not insertion order',()=>{
  const p=plan([event('late',{order:2,lines:[]}),event('early',{order:0,lines:[]}),event('middle',{order:1,lines:[]})]);
  assert.deepEqual(orderedResupplyEvents(validate(p),days).map(e=>e.id),['early','middle','late']);
});
test('moving an event earlier changes its same-day order without mutating input',()=>{
  const p=plan([event('a',{order:0,lines:[]}),event('b',{order:1,lines:[]})]);const before=structuredClone(p);
  const next=moveResupplyEvent(p,'b',-1);
  assert.deepEqual(orderedResupplyEvents(next,days).map(e=>e.id),['b','a']);assert.deepEqual(p,before);
  assert.deepEqual(validate(next),next);
  assert.equal(moveResupplyEvent(next,'b',-1),next);
});
test('rescheduling to another day clears stale stop and time, assigns free order',()=>{
  const p=plan([event('a',{dayId:'day1',order:4,waypointId:'lake',time:'10:00',lines:[]}),event('b',{dayId:'day2',order:2,lines:[]})]);
  const next=setResupplyDay(p,'a','day2');
  const a=next.events.find(e=>e.id==='a');assert.equal(a.dayId,'day2');assert.equal(a.order,3);
  assert.equal(a.waypointId,undefined);assert.equal(a.time,undefined);validate(next);
});
test('draft, confirmed and collected all remain planning-only until later integration',()=>{
  for(const status of ['draft','planned','arranged','confirmed','partially-collected','collected','missed','cancelled']){
    assert.equal(validate(plan([event('a',{status})])).events[0].status,status);
  }
});
test('partial or unknown quantity is retained as null, not converted to zero',()=>{
  const p=plan([event('a',{lines:[{...lines[1],quantity:null}]})]);
  assert.equal(validate(p).events[0].lines[0].quantity,null);
  assert.ok(issues(p).includes('unknown-quantity'));
});
test('invalid time, negative amount, mismatched units and unknown properties are rejected',()=>{
  assert.throws(()=>validate(plan([event('a',{time:'25:00'})])),/Invalid resupply event/);
  assert.throws(()=>validate(plan([event('a',{lines:[{...lines[1],quantity:-1}]})])),/Invalid resupply contents/);
  assert.throws(()=>validate(plan([event('a',{lines:[{...lines[1],unit:'g'}]})])),/Invalid resupply contents/);
  assert.throws(()=>validate({...plan(),hacked:true}),/Invalid resupply plan/);
  assert.throws(()=>validate(plan([event('a',{unexpected:'x'})])),/Invalid resupply event/);
  assert.equal(readResupplyPlan(plan([event('a',{unexpected:'x'})])),undefined);
});
test('duplicate pickup ids, content ids and same-day order are rejected',()=>{
  assert.throws(()=>validate(plan([event('a',{lines:[]}),event('a',{order:1,lines:[]})])),/Invalid resupply event/);
  assert.throws(()=>validate(plan([event('a',{lines:[lines[0],lines[0]]})])),/Invalid resupply contents/);
  assert.throws(()=>validate(plan([event('a',{lines:[]}),event('b',{lines:[]})])),/Duplicate resupply order/);
});
test('removed day or waypoint fail strict save, remain readable for repair',()=>{
  const invalid=plan([event('a',{dayId:'removed',waypointId:'deleted'})]);
  assert.throws(()=>validate(invalid),/Invalid resupply event/);
  assert.deepEqual(readResupplyPlan(invalid),invalid);
  const found=resupplyPlanIssues(invalid,days,points,['pouch']).map(i=>i.code);
  assert.ok(found.includes('missing-day'));assert.ok(found.includes('missing-waypoint'));
});
test('waypoint can be any existing itinerary stop, not only special resupply markers',()=>{
  assert.equal(validate(plan([event('a',{waypointId:'first'})])).events[0].waypointId,'first');
  assert.equal(validate(plan([event('a',{dayId:'day1',waypointId:'lake'})])).events[0].waypointId,'lake');
});
test('audit catches mismatched stop/day, route order and reversed clock times',()=>{
  const p=plan([event('late',{order:0,time:'17:00',waypointId:'second',lines:[]}),
    event('early',{order:1,time:'12:00',waypointId:'first',lines:[]})]);
  assert.ok(issues(p).includes('time-order'));assert.ok(issues(p).includes('waypoint-order'));
  const wrong=plan([event('x',{dayId:'day1',waypointId:'second',lines:[]})]);
  assert.ok(issues(wrong).includes('waypoint-day'));
});
test('audit shows ambiguous within-day ordering rather than assuming availability',()=>{
  const p=plan([event('a',{order:0,lines:[],time:undefined}),event('b',{order:1,lines:[],time:undefined})]);
  assert.ok(issues(p).includes('time-uncertain'));
});
test('remapping copied day IDs and pruning removed days is immutable',()=>{
  const p=plan([event('a',{dayId:'day1',lines:[]}),event('b',{dayId:'day3',lines:[]})]);
  const snapshot=structuredClone(p);
  const mapped=remapResupplyPlanDays(p,new Map([['day1','copy1'],['day3','copy3']]));
  assert.deepEqual(mapped.events.map(e=>e.dayId),['copy1','copy3']);
  assert.deepEqual(pruneResupplyPlanDays(p,new Set(['day3'])).events.map(e=>e.id),['a']);
  assert.deepEqual(p,snapshot);
});
test('v125 schedule survives private FoodPlan serialization and import validation',()=>{
  const foodPlan=emptyFoodPlan();foodPlan.foods=[food];foodPlan.resupplyPlan=plan();
  const valid=validateFoodPlan(foodPlan,days,points);assert.deepEqual(valid.resupplyPlan,foodPlan.resupplyPlan);
  assert.deepEqual(readFoodPlan({phase7:foodPlan}).resupplyPlan,foodPlan.resupplyPlan);
  const root=parseLogistics({...emptyLogistics,phase7:foodPlan},days,[],['second'],points);
  assert.deepEqual(root.phase7.resupplyPlan,foodPlan.resupplyPlan);
});
test('new planned pickups do not alter old food ledger or pack mass',()=>{
  const foodPlan=emptyFoodPlan();foodPlan.foods=[food];
  const before=projectFoodPlan(foodPlan,days,points,1000,0);
  foodPlan.resupplyPlan=plan([event('collected',{status:'collected'})]);
  const after=projectFoodPlan(foodPlan,days,points,1000,0);
  assert.deepEqual(after,before);
});
test('invalid linked Food Inventory references fail save and receive audit warnings',()=>{
  const p=plan([event('a',{lines:[{...lines[0],foodId:'removed'}]})]);
  assert.throws(()=>validate(p),/Invalid resupply contents/);
  assert.ok(issues(p).includes('missing-food'));
});
test('limits prevent oversized pickup lists and unbounded quantities',()=>{
  const p=plan([event('a',{lines:[{...lines[1],quantity:1001}]})]);
  assert.throws(()=>validate(p),/Invalid resupply contents/);
  assert.throws(()=>validate(plan(Array.from({length:251},(_,i)=>event(`id${i}`,{order:i,lines:[]})))),/Invalid resupply plan/);
  assert.throws(()=>validate(plan([event('a',{lines:Array.from({length:81},(_,i)=>({id:`line${i}`,category:'fuel',description:'Canister',quantity:100,unit:'g'}))})])),/Invalid resupply event/);
});
