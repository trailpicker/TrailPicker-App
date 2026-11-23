import test from 'node:test';
import assert from 'node:assert/strict';
import {auditFuelPlan} from '../lib/fuel-audit.ts';
import {projectFuelPlan,validateFuelPlan} from '../lib/fuel-system.ts';
import {emptyFoodPlan} from '../lib/food-plan.ts';
import {exportFuelPlanCsv,exportPackCsv,printableTripHtml} from '../lib/trip-resources-export.ts';

const days=['d1','d2'];
const supply=(patch={})=>({id:'c1',name:'Small canister',fuelType:'isobutane-mix',containerType:'canister',capacityGrams:230,
  startingGrams:90,tareGrams:95,countContainerInPack:false,linkedGearItemId:'container',...patch});
const plan=()=>({mode:'supplies',version:1,supplies:[supply()],countContentsInPack:true,reserveGrams:10,
  days:[{dayId:'d1',gramsUsed:20},{dayId:'d2',gramsUsed:30}]});
const stop=(id,dayId='d1',time='12:00')=>({id,name:id,kind:'resupply',dayId,time,lat:49,lng:-123,elevationM:null});
const context=()=>({dayIds:days,waypoints:[stop('s1'),stop('s2')],gear:[{id:'container',name:'Fuel container',quantity:1}],
  participants:[{id:'p1',name:'Person'}],meals:[{id:'m1',dayId:'d1',scenarioId:'default'}]});
const exportData=(p=plan())=>{const food=emptyFoodPlan();food.fuelPlan=p;
  return {name:'Fuel report',days:days.map((id,i)=>({id,date:new Date(Date.UTC(2026,6,1+i))})),points:[stop('s1'),stop('s2')],
    logistics:{},bookings:[],packLines:[{name:'Fuel container',category:'Cooking',quantity:1,gramsEach:95,grams:95,weightClass:'base'}],foodPlan:food};};
const codes=(p,c=context())=>auditFuelPlan(p,c).issues.map(i=>i.code);

test('v124 audit is non-mutating and reports measured known plan as consistent',()=>{
  const p=plan(),snapshot=structuredClone(p);
  const r=auditFuelPlan(p,context());assert.equal(r.errors,0);assert.equal(r.warnings,0);
  assert.deepEqual(p,snapshot);
  assert.deepEqual(validateFuelPlan(p,days),p);
});
test('audit catches unverified tare and duplicate Builder tare counting',()=>{
  const p=plan();p.supplies[0].tareGrams=null;p.supplies[0].countContainerInPack=true;
  assert.ok(codes(p).includes('unknown-tare'));assert.ok(codes(p).includes('duplicate-tare'));
});
test('audit identifies missing equipment, insufficient Builder quantity and missing owner',()=>{
  const p=plan();p.supplies.push(supply({id:'c2',name:'Second canister',participantId:'ghost'}));
  const issue=codes(p);assert.ok(issue.includes('duplicate-container-reference'));assert.ok(issue.includes('missing-owner'));
  const c=context();c.gear=[];assert.ok(codes(p,c).includes('missing-container-gear'));
});
test('audit finds stale stop, wrong day, and reverse stop order in non-mutating ledger',()=>{
  const p=plan();p.days[0].gramsUsed=null;p.events=[
    {id:'e1',dayId:'d1',order:1,kind:'consume',supplyId:'c1',grams:10,waypointId:'s2'},
    {id:'e2',dayId:'d1',order:2,kind:'consume',supplyId:'c1',grams:10,waypointId:'s1'},
    {id:'e3',dayId:'d2',order:1,kind:'resupply',supplyId:'c1',waypointId:'deleted'}];
  // The last entry is intentionally an inconsistent editor state, not a validated persisted plan.
  const issue=codes(p);
  assert.ok(issue.includes('stop-order-conflict'));assert.ok(issue.includes('missing-stop'));
  p.events[0].dayId='d2';assert.ok(codes(p).includes('stop-day-mismatch'));
});
test('explicit stove incompatibility is identified, unverified compatibility is not invented',()=>{
  const p=plan();p.days[0].gramsUsed=null;
  p.stoves=[{id:'st',name:'Stove',compatibleFuelTypes:['alcohol'],compatibleContainerTypes:['bottle']}];
  p.events=[{id:'e1',dayId:'d1',order:1,kind:'consume',supplyId:'c1',grams:15,stoveId:'st'}];
  const issue=codes(p);assert.ok(issue.includes('fuel-incompatible'));assert.ok(issue.includes('connector-incompatible'));
  p.stoves[0].compatibleFuelTypes=[];p.stoves[0].compatibleContainerTypes=[];
  assert.ok(!codes(p).includes('fuel-incompatible'));
});
test('known shortage and reserve gap are reported separately from unknown demand',()=>{
  const p=plan();p.days[0].gramsUsed=95;p.reserveGrams=20;
  assert.ok(codes(p).includes('known-shortfall'));assert.ok(codes(p).includes('reserve-gap'));
  p.days[0].gramsUsed=null;
  assert.ok(codes(p).includes('unknown-balance'));
  assert.ok(!codes(p).includes('known-shortfall'));
});
test('fuel CSV without private data shows daily summaries but never names, notes, stops or individual events',()=>{
  const p=plan();p.days[0].gramsUsed=null;
  p.events=[{id:'ev',dayId:'d1',order:10,kind:'consume',supplyId:'c1',grams:15,notes:'secret =SUM(1,2)',waypointId:'s1'}];
  p.supplies[0].name='PRIVATE-SUPPLY';p.supplies[0].notes='PRIVATE-NOTES';
  const csv=exportFuelPlanCsv(exportData(p));
  assert.match(csv,/Daily balance/);assert.match(csv,/75/);
  assert.doesNotMatch(csv,/PRIVATE|secret|s1|"Event"|"Supply"/);
});
test('private fuel CSV exposes event requested and fulfilled amounts and protects formula cells',()=>{
  const p=plan();p.days[0].gramsUsed=null;
  p.events=[{id:'ev',dayId:'d1',order:10,kind:'consume',supplyId:'c1',grams:15,waypointId:'s1',notes:'=HYPERLINK("bad")'}];
  p.supplies[0].name='=SUM(1,2)';
  const csv=exportFuelPlanCsv(exportData(p),true);
  assert.match(csv,/"Event"/);assert.match(csv,/"Supply"/);assert.match(csv,/"15"/);
  assert.match(csv,/"'=SUM\(1,2\)"/);
  assert.match(csv,/Stop: s1/);
  assert.match(csv,/=HYPERLINK/);
});
test('unknown quantities remain blank in CSV rather than converting to zero',()=>{
  const p=plan();p.days[0].gramsUsed=null;p.supplies[0].startingGrams=null;
  const csv=exportFuelPlanCsv(exportData(p));
  assert.match(csv,/Unquantified supply or consumption/);
  assert.doesNotMatch(csv,/NaN|Infinity/);
});
test('printable fuel ledger requires private flag AND packing section',()=>{
  const p=plan();p.supplies[0].name='<img onerror="x">';p.supplies[0].notes='<script>not-safe</script>';
  const data=exportData(p);
  assert.doesNotMatch(printableTripHtml(data,false),/Personal fuel plan|not-safe|&lt;img/);
  assert.doesNotMatch(printableTripHtml(data,true,{packing:false}),/Personal fuel plan|not-safe/);
  const html=printableTripHtml(data,true,{packing:true});
  assert.match(html,/Personal fuel plan/);assert.match(html,/&lt;img onerror=&quot;x&quot;&gt;/);
  assert.match(html,/&lt;script&gt;not-safe&lt;\/script&gt;/);
  assert.doesNotMatch(html,/<script>not-safe<\/script>|<img onerror/);
});
test('fuel packing CSV includes contents once and excludes Builder-linked tare',()=>{
  const data=exportData(),csv=exportPackCsv(data);
  assert.match(csv,/Small canister · fuel contents/);
  assert.doesNotMatch(csv,/Small canister · empty container/);
  assert.match(csv,/"90"/);
  assert.match(csv,/"Fuel container"/);
});
test('fuel packing CSV uses container tare only if not included in Builder',()=>{
  const p=plan();delete p.supplies[0].linkedGearItemId;p.supplies[0].countContainerInPack=true;
  const csv=exportPackCsv(exportData(p));
  assert.match(csv,/Small canister · empty container/);
  assert.match(csv,/"95"/);
});
test('fuel supplies arriving later are not listed as departure packing contents',()=>{
  const p=plan();p.supplies.push(supply({id:'later',name:'LATER-FUEL',availableDayId:'d2'}));
  const csv=exportPackCsv(exportData(p));assert.doesNotMatch(csv,/LATER-FUEL/);
  const privateCsv=exportFuelPlanCsv(exportData(p),true);assert.match(privateCsv,/LATER-FUEL/);
});
test('document export still escapes water and other content after fuel addition',()=>{
  const data=exportData();data.name='<script>bad</script>';
  assert.doesNotMatch(printableTripHtml(data,true),/<script>bad<\/script>/);
  assert.match(printableTripHtml(data,true),/&lt;script&gt;bad/);
});

test('audit warns about backwards clock ordering without changing event order',()=>{
  const p=plan();p.days[0].gramsUsed=null;
  p.events=[{id:'morning',dayId:'d1',kind:'consume',order:1,supplyId:'c1',grams:5,time:'12:00'},
    {id:'afternoon',dayId:'d1',kind:'consume',order:2,supplyId:'c1',grams:5,time:'09:00'}];
  assert.ok(codes(p).includes('clock-order-conflict'));
  assert.equal(p.events[0].id,'morning');
});
test('audit does not invent meal-day mismatch when meal roster was not supplied',()=>{
  const p=plan();p.days[0].gramsUsed=null;
  p.events=[{id:'e',dayId:'d1',kind:'consume',order:1,supplyId:'c1',grams:5,mealEventId:'m1'}];
  const c=context();delete c.meals;
  assert.ok(!codes(p,c).includes('meal-day-mismatch'));
});

