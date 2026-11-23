import test from 'node:test';
import assert from 'node:assert/strict';
import {validateResupplyPlan,readResupplyPlan,resupplyPlanIssues,remapResupplyPlanDays,pruneResupplyPlanDays} from '../lib/resupply-plan.ts';
import {saveResupplyPackage,applyResupplyPackage,deleteResupplyPackage,preparationChecklist,
  reconcileResupplyEvent,participantResupplyBreakdown,pruneResupplyParticipants} from '../lib/resupply-logistics.ts';
import {emptyFoodPlan,validateFoodPlan,projectFoodPlan,readFoodPlan} from '../lib/food-plan.ts';
import {materializeResupplyLedgers} from '../lib/resupply-ledger.ts';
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
 test('template stores planned contents but no receipts, assignments, IDs of applied transactions or positions',()=>{
  const p=plan();const saved=saveResupplyPackage(p,'ev','pkg','Weekend box');
  assert.equal(saved.templates.length,1);const t=saved.templates[0];
  assert.equal(t.lines[0].quantity,4);assert.equal(t.lines[0].receivedQuantity,undefined);
  assert.equal(t.lines[0].allocations,undefined);assert.equal(t.lines[2].assignedParticipantId,undefined);
  assert.equal(t.lines[2].fuelOrder,undefined);
  assert.equal(t.lines[0].id,'food');assert.equal(p.templates,undefined);
  assert.deepEqual(valid(saved),saved);
 });
 test('apply template replaces contents and mints distinct stable IDs on every application',()=>{
  const saved=saveResupplyPackage(plan(),'ev','pkg','Food pickup');let next=0;
  const applied=applyResupplyPackage(saved,'ev','pkg',()=>`new${++next}`);
  assert.deepEqual(applied.events[0].lines.map(l=>l.id),['new1','new2','new3']);
  assert.equal(applied.events[0].lines[0].receivedQuantity,undefined);
  assert.equal(applied.events[0].lines[2].fuelOrder,undefined);
  assert.deepEqual(valid(applied),applied);
  assert.deepEqual(saved.events[0].lines[0],f);
 });
 test('template is immutable after pickup receipt edits and deletion leaves pickup lines untouched',()=>{
  const saved=saveResupplyPackage(plan(),'ev','pkg','Box');
  const applied=applyResupplyPackage(saved,'ev','pkg',(()=>{let i=0;return()=>`new${++i}`})());
  applied.events[0].lines[0].receivedQuantity=1;
  assert.equal(saved.templates[0].lines[0].receivedQuantity,undefined);
  const deleted=deleteResupplyPackage(applied,'pkg');
  assert.equal(deleted.templates.length,0);assert.equal(deleted.events[0].lines[0].receivedQuantity,1);
  assert.equal(deleted.events[0].templateId,undefined);
 });
 test('template rejects unexpected receipt/position fields and duplicate template IDs',()=>{
  let p=saveResupplyPackage(plan(),'ev','pkg','A');
  assert.throws(()=>saveResupplyPackage(p,'ev','pkg','B'),/Duplicate/);
  p.templates[0].lines[0].receivedQuantity=3;
  assert.throws(()=>valid(p),/Invalid resupply package contents/);
 });
 test('template rejects forged refs and malformed quantities',()=>{
  let p=saveResupplyPackage(plan(),'ev','pkg','A');
  p.templates[0].lines[0].quantity=-1;
  assert.throws(()=>valid(p),/Invalid resupply package contents/);
  p.templates[0].lines[0].quantity=1;
  p.templates[0].lines[0].secret='hidden';
  assert.throws(()=>valid(p),/Invalid resupply package contents/);
 });
 test('template IDs do not interfere with original line IDs and cannot duplicate active transaction IDs',()=>{
  const p=saveResupplyPackage(plan(),'ev','pkg','A');
  assert.deepEqual(p.events[0].lines.map(l=>l.id),['food','water','fuel']);
  assert.throws(()=>applyResupplyPackage(p,'ev','pkg',()=> 'food'),/Duplicate/);
 });
 test('checklist generation is bounded, separate from receipts and editable',()=>{
  let i=0;const p=event();const before=structuredClone(p);
  const checklist=preparationChecklist(p,()=>`id${++i}`);
  assert.equal(checklist.length,6);assert.ok(checklist.every(x=>!x.done));
  assert.deepEqual(p,before);assert.equal(valid(plan({...p,checklist})).events[0].checklist.length,6);
 });
 test('checklist duplicate IDs and incorrect state are rejected',()=>{
  const e=event();e.checklist.push({...e.checklist[0]});
  assert.throws(()=>valid(plan(e)),/Invalid resupply event/);
  e.checklist.pop();e.checklist[0].done='yes';
  assert.throws(()=>valid(plan(e)),/Invalid resupply event/);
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
 test('participants receive advisory per-item breakdown, including intact fuel ownership',()=>{
  const b=participantResupplyBreakdown(event(),participants);
  assert.equal(b[0].assignments.length,2);
  assert.equal(b[1].assignments.find(x=>x.kind==='intact-fuel-supply').quantity,80);
 });
 test('duplicate, invalid, or excess allocations are rejected at save time',()=>{
  const e=event();e.lines[0].allocations.push({participantId:'a',quantity:1});
  assert.throws(()=>valid(plan(e)),/Invalid resupply contents/);
  e.lines[0].allocations.pop();e.lines[0].allocations[0].quantity=10;
  assert.throws(()=>valid(plan(e)),/Invalid resupply contents/);
  e.lines[0].allocations[0].quantity=2;e.lines[0].allocations[0].participantId='removed';
  assert.throws(()=>valid(plan(e)),/Invalid resupply contents/);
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
 test('trip day remapping preserves templates and logistics, removal drops only deleted pickups',()=>{
  const p=saveResupplyPackage(plan(),'ev','pkg','A');
  const remapped=remapResupplyPlanDays(p,new Map([['d2','new']]));
  assert.equal(remapped.events[0].dayId,'new');assert.deepEqual(remapped.templates,p.templates);
  const removed=pruneResupplyPlanDays(p,new Set(['d2']));
  assert.equal(removed.events.length,0);assert.equal(removed.templates.length,1);
 });
 test('invalid logistics properties and unknown top-level keys are rejected',()=>{
  const p=plan();p.events[0].logistics.packageWeightGrams=Infinity;
  assert.throws(()=>valid(p),/Invalid resupply event/);
  p.events[0].logistics.packageWeightGrams=400;p.events[0].logistics.token='bad';
  assert.throws(()=>valid(p),/Invalid resupply event/);
 });
 test('template-only food references remain readable after item is deleted',()=>{
  const template=saveResupplyPackage(plan(),'ev','pkg','A');
  template.events=[];
  assert.deepEqual(readResupplyPlan(template),template);
 });
