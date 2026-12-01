// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/food-plan.ts";
import * as dep4 from "../../lib/food-inventory.ts";
import * as dep5 from "../../lib/resupply-plan.ts";
import * as dep6 from "../../lib/resupply-logistics.ts";
import * as dep7 from "../../lib/resupply-ledger.ts";



// resupply food
{
  const test = dep1.default;
  const assert = dep2.default;
  const {emptyFoodPlan, validateFoodPlan, projectFoodPlan} = dep3;
  const { foodInventoryBalances, removeFoodsAndReferences, convertFoodMeasurement } = dep4;
  const {resupplyPlanIssues, validateResupplyPlan} = dep5;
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
   const p=setup({...pickup(),foodPosition:undefined,waypointId:undefined});p.foods[0].startingUnits=0;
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
}

// resupply logistics
{
  const test = dep1.default;
  const assert = dep2.default;
  const { validateResupplyPlan, readResupplyPlan, resupplyPlanIssues,  } = dep5;
  const {preparationChecklist, reconcileResupplyEvent, pruneResupplyParticipants} = dep6;
  const { emptyFoodPlan, validateFoodPlan, projectFoodPlan } = dep3;
  const { materializeResupplyLedgers } = dep7;
  const days=['d1','d2'];const stops=[{id:'town',dayId:'d2',name:'Town stop',kind:'resupply'}];
  const participants=[{id:'a',name:'Anna'},{id:'b',name:'Bo'}];
  const f={id:'food',category:'food',description:'Pouch',unit:'units',quantity:4,foodId:'pouch',receivedQuantity:3,allocations:[{participantId:'a',quantity:2},{participantId:'b',quantity:1}]};
  const w={id:'water',category:'water',description:'Water',unit:'L',quantity:2,receivedQuantity:1,allocations:[{participantId:'a',quantity:1}]};
  const fuelLine={id:'fuel',category:'fuel',description:'New canister',unit:'g',quantity:100,receivedQuantity:80,assignedParticipantId:'b',fuelType:'isobutane-mix',fuelContainerType:'canister',fuelOrder:20};
  const event=(patch={})=>({id:'ev',name:'Town pickup',dayId:'d2',order:0,status:'collected',notes:'',foodPosition:'after-lunch',foodInventoryLinked:true,
    checklist:[{id:'c1',label:'Prepare box',done:true},{id:'c2',label:'Confirm pickup',done:false}],
    logistics:{pickupInstructions:'Behind the lodge',reference:'Box 3',contact:'Office',deadline:'before 16:00',packageWeightGrams:400},
    lines:[structuredClone(f),structuredClone(w),structuredClone(fuelLine)],...patch});
  const plan=(e=event())=>({version:1,events:[e]});
  const valid=(p)=>validateResupplyPlan(p,days,stops,['pouch'],participants.map(p=>p.id));
  const food=()=>({id:'pouch',name:'Pouch',gramsPerUnit:100,startingUnits:1,countInPack:true});
  const foodPlan=(p=plan())=>{const x=emptyFoodPlan();x.foods=[food()];x.mealParticipants=participants;x.resupplyPlan=p;return x;};

   test('v128 logistics, checklists and allocations survive strict validation and read roundtrip',()=>{
    const p=plan();assert.deepEqual(valid(p),p);assert.deepEqual(readResupplyPlan(p),p);
    assert.deepEqual(validateFoodPlan(foodPlan(p),days,stops).resupplyPlan,p);
   });

   
   

   

   test('checklist generation is bounded, separate from receipts and editable',()=>{
    let i=0;const p=event();const before=structuredClone(p);
    const checklist=preparationChecklist(p,()=>`id${++i}`);
    assert.equal(checklist.length,6);assert.ok(checklist.every(x=>!x.done));
    assert.deepEqual(p,before);assert.equal(valid(plan({...p,checklist})).events[0].checklist.length,6);
   });

   test('shipping package weight is preparation metadata, not added to the food forecast',()=>{
    const a=foodPlan(plan(event({logistics:{packageWeightGrams:9000}})));
    const b=foodPlan(plan(event({logistics:{packageWeightGrams:0}})));
    assert.deepEqual(projectFoodPlan(a,days,stops,0,0).days,projectFoodPlan(b,days,stops,0,0).days);
   });
   test('reconciliation shows shortfall, unknown receipts, over-delivery without inventing amounts',()=>{
    const rec=reconcileResupplyEvent(event(),participants);
    assert.equal(rec.phase,'received');assert.equal(rec.lines[0].shortfall,1);
    assert.equal(rec.lines[1].shortfall,1);assert.equal(rec.lines[2].shortfall,20);
    assert.equal(rec.lines[0].unassigned,0);assert.equal(rec.checklistComplete,1);
    const unknown=reconcileResupplyEvent(event({lines:[{...f,receivedQuantity:undefined}]}),participants);
    assert.equal(unknown.lines[0].available,null);assert.equal(unknown.missingReceipts,1);
    assert.equal(unknown.lines[0].shortfall,null);
    const extra=reconcileResupplyEvent(event({lines:[{...f,receivedQuantity:8}]}),participants);
    assert.equal(extra.lines[0].surplus,4);
   });
   test('statuses determine forecast type, not merely checklist completion or confirmation',()=>{
    for(const status of ['draft','missed','cancelled']){
      const r=reconcileResupplyEvent(event({status}),participants);
      assert.equal(r.lines[0].available,0);
    }
    for(const status of ['planned','arranged','confirmed']){
      const r=reconcileResupplyEvent(event({status}),participants);
      assert.equal(r.lines[0].available,4);assert.equal(r.phase,'planned');
    }
    assert.equal(reconcileResupplyEvent(event({status:'collected',checklist:[]}),participants).lines[0].available,3);
   });
   test('group allocation does not add food credits or count water twice',()=>{
    const withPeople=foodPlan();const without=foodPlan(plan(event({lines:[{...f,allocations:undefined},w,fuelLine]})));
    assert.deepEqual(projectFoodPlan(withPeople,days,stops,0,0).days,projectFoodPlan(without,days,stops,0,0).days);
   });

   
   test('partial receipt below planned allocations produces actionable warning',()=>{
    const e=event({lines:[{...f,receivedQuantity:1}]});
    const r=reconcileResupplyEvent(e,participants);
    assert.ok(r.issues.some(x=>x.includes('exceed')));
    assert.ok(resupplyPlanIssues(plan(e),days,stops,['pouch'],participants.map(x=>x.id)).some(x=>x.code==='allocation-shortfall'));
    assert.deepEqual(valid(plan(e)).events[0].lines[0].allocations,f.allocations);
   });
   test('unknown allocation does not become zero or a complete group split',()=>{
    const e=event({lines:[{...f,allocations:[{participantId:'a',quantity:null}]}]});
    const r=reconcileResupplyEvent(e,participants);
    assert.equal(r.lines[0].unassigned,null);assert.ok(r.issues.some(x=>x.includes('unknown')));
    assert.deepEqual(valid(plan(e)).events[0].lines[0].allocations,e.lines[0].allocations);
   });
   test('fuel supplies keep one owner, not fractional allocations',()=>{
    const p=plan();p.events[0].lines[2].allocations=[{participantId:'a',quantity:50}];
    assert.throws(()=>valid(p),/Invalid resupply contents/);
    delete p.events[0].lines[2].allocations;p.events[0].lines[2].assignedParticipantId='bad';
    assert.throws(()=>valid(p),/Invalid resupply contents/);
   });
   test('fuel owner is projected to an existing fuel supply, with no additional containers',()=>{
    const fuel={mode:'supplies',version:1,supplies:[],days:[{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:null}],reserveGrams:0,countContentsInPack:true,events:[]};
    const p=plan(event({fuelInventoryLinked:true,foodInventoryLinked:false,lines:[{...fuelLine,quantity:80,receivedQuantity:80,assignedParticipantId:'b'}]}));
    const projected=materializeResupplyLedgers(p,undefined,fuel,days,stops);
    assert.equal(projected.fuel.supplies.length,1);
    assert.equal(projected.fuel.supplies[0].participantId,'b');
   });
   test('roster removal only prunes owner/allocations, not deliveries',()=>{
    const before=plan();const pruned=pruneResupplyParticipants(before,new Set(['a']));
    assert.equal(pruned.events[0].lines[0].allocations.length,1);
    assert.equal(pruned.events[0].lines[2].assignedParticipantId,undefined);
    assert.deepEqual(pruned.events[0].lines.map(l=>l.quantity),before.events[0].lines.map(l=>l.quantity));
    assert.equal(pruned.events[0].lines[0].receivedQuantity,3);
    assert.equal(before.events[0].lines[0].allocations.length,2);
   });
   
   test('invalid logistics properties and unknown top-level keys are rejected',()=>{
    const p=plan();p.events[0].logistics.packageWeightGrams=Infinity;
    assert.throws(()=>valid(p),/Invalid resupply event/);
    p.events[0].logistics.packageWeightGrams=400;p.events[0].logistics.token='bad';
    assert.throws(()=>valid(p),/Invalid resupply event/);
   });
   
}

// resupply plan
{
  const test = dep1.default;
  const assert = dep2.default;
  const { emptyResupplyPlan, validateResupplyPlan, readResupplyPlan, orderedResupplyEvents, moveResupplyEvent, setResupplyDay, resupplyPlanIssues, remapResupplyPlanDays, pruneResupplyPlanDays } = dep5;
  const {emptyFoodPlan, projectFoodPlan} = dep3;

  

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

  test('new planned pickups do not alter old food ledger or pack mass',()=>{
    const foodPlan=emptyFoodPlan();foodPlan.foods=[food];
    const before=projectFoodPlan(foodPlan,days,points,1000,0);
    foodPlan.resupplyPlan=plan([event('collected',{status:'collected'})]);
    const after=projectFoodPlan(foodPlan,days,points,1000,0);
    assert.deepEqual(after,before);
  });

  test('limits prevent oversized pickup lists and unbounded quantities',()=>{
    const p=plan([event('a',{lines:[{...lines[1],quantity:1001}]})]);
    assert.throws(()=>validate(p),/Invalid resupply contents/);
    assert.throws(()=>validate(plan(Array.from({length:251},(_,i)=>event(`id${i}`,{order:i,lines:[]})))),/Invalid resupply plan/);
    assert.throws(()=>validate(plan([event('a',{lines:Array.from({length:81},(_,i)=>({id:`line${i}`,category:'fuel',description:'Canister',quantity:100,unit:'g'}))})])),/Invalid resupply event/);
  });
}



