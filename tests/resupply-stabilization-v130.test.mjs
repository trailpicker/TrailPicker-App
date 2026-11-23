import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFoodPlan,readFoodPlan,validateFoodPlan} from '../lib/food-plan.ts';
import {auditResupplyPlan,repairResupplyMetadata} from '../lib/resupply-audit.ts';
import {exportResupplyPlanCsv,printableTripHtml} from '../lib/trip-resources-export.ts';
import {validateResupplyPlan} from '../lib/resupply-plan.ts';
import {materializeResupplyLedgers} from '../lib/resupply-ledger.ts';

const days=['d1','d2','d3'];
const route=[{id:'stop',dayId:'d2',name:'Town <script>alert(1)</script>',kind:'resupply'}];
const foodLine={id:'foodline',category:'food',description:'Secret trail meal',foodId:'meal',quantity:4,unit:'units'};
const waterLine={id:'waterline',category:'water',description:'Water',quantity:1.5,unit:'L'};
const fuelLine={id:'fuelline',category:'fuel',description:'Fuel',quantity:230,unit:'g'};
const pickup=(overrides={})=>({id:'pickup',dayId:'d2',name:'=PRIVATE PICKUP',status:'planned',order:0,
 waypointId:'stop',time:'15:00',notes:'PRIVATE NOTE <img src=x onerror=1>',
 foodInventoryLinked:true,foodPosition:'after-lunch',logistics:{contact:'PRIVATE PHONE',reference:'PRIVATE REFERENCE',pickupInstructions:'=IMPORTXML("http://example.org")'},
 checklist:[{id:'c1',label:'PRIVATE TASK',done:false}],lines:[{...foodLine}],...overrides});
const data=(overrides={})=>{
 const foodPlan=emptyFoodPlan();foodPlan.foods=[{id:'meal',name:'Meal',unitType:'pouch',startingUnits:1,gramsPerUnit:100,countInPack:true}];
 foodPlan.resupplyPlan={version:1,events:[pickup()]};
 return {name:'Resupply export',days:days.map((id,i)=>({id,date:new Date(Date.UTC(2026,6,1+i))})),points:route,logistics:{},bookings:[],packLines:[],foodPlan,...overrides};
};
const inspect=(value=data(),people=[],gear=[])=>auditResupplyPlan(value.foodPlan,days,route,people,gear);
const csv=(value=data(),privateDetails=false)=>exportResupplyPlanCsv(value,privateDetails);

test('v130 no resupply produces header-only CSV and no private document section',()=>{
 const value=data();value.foodPlan.resupplyPlan=undefined;
 assert.equal(csv(value).split('\r\n').filter(Boolean).length,1);
 assert.doesNotMatch(printableTripHtml(value,true),/Private resupply plan/);
});
test('v130 default CSV aggregates category and day without exposing pickup identities',()=>{
 const output=csv();
 assert.match(output,/Daily summary/);assert.match(output,/Day 2/);assert.match(output,/"4"/);
 for(const privateValue of ['PRIVATE PICKUP','PRIVATE NOTE','PRIVATE PHONE','PRIVATE REFERENCE','PRIVATE TASK','Secret trail meal','Town <script>'])
   assert.ok(!output.includes(privateValue),`leaked ${privateValue}`);
});
test('v130 private CSV contains explicitly requested receipt and logistical details',()=>{
 const output=csv(data(),true);
 for(const value of ['PRIVATE PICKUP','Secret trail meal','PRIVATE PHONE','PRIVATE TASK','PRIVATE REFERENCE'])assert.ok(output.includes(value));
 assert.match(output,/Pickup/);assert.match(output,/Line/);assert.match(output,/Logistics/);
});
test('v130 private CSV escapes formula-starting pickup names and instructions',()=>{
 const output=csv(data(),true);
 assert.ok(output.includes("'=PRIVATE PICKUP"));
 assert.ok(output.includes("'=IMPORTXML"));
 assert.ok(!csv().includes('IMPORTXML'));
});
test('v130 default printable document never reveals pickup details even when section selected',()=>{
 const html=printableTripHtml(data(),false,{resupply:true});
 assert.doesNotMatch(html,/PRIVATE PICKUP|PRIVATE NOTE|PRIVATE PHONE|Private resupply plan|PRIVATE TASK/);
});
test('v130 private print resupply section contains all receipts and escaped HTML',()=>{
 const html=printableTripHtml(data(),true,{itinerary:false,resources:false,logistics:false,packing:false,resupply:true});
 assert.match(html,/Private resupply plan/);assert.match(html,/PRIVATE PICKUP/);
 assert.match(html,/Town &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 assert.match(html,/PRIVATE TASK/);assert.match(html,/PRIVATE PHONE/);
 assert.doesNotMatch(html,/<img src=x onerror=1>|<script>alert/);
 assert.doesNotMatch(html,/Packing checklist|Campsites &amp; water sources/);
});
test('v130 private print can independently hide resupply section',()=>{
 const html=printableTripHtml(data(),true,{resupply:false});
 assert.doesNotMatch(html,/Private resupply plan|PRIVATE PICKUP|PRIVATE PHONE|PRIVATE TASK/);
});
test('v130 summaries retain food grams and food units separately',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].lines.push({id:'g',category:'food',description:'Bulk rice',quantity:180,unit:'g',foodId:'meal'});
 const output=csv(value);
 assert.ok(output.includes('"food","units"'));assert.ok(output.includes('"food","g"'));
 assert.ok(!output.includes('"184"'));
});
test('v130 default CSV preserves unknown requested quantities as unknown, not zero',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].lines[0].quantity=null;
 const output=csv(value);
 assert.match(output,/Unknown/);assert.match(output,/"Yes"/);
});
test('v130 collected with no actual receipt does not credit expected quantity',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].status='collected';
 const output=csv(value);
 assert.match(output,/"Unknown"/);
 assert.equal(inspect(value).findings.some(f=>f.code==='unrecorded-receipt'),true);
});
test('v130 collected with actual receipt uses it rather than planned amount',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].status='collected';
 value.foodPlan.resupplyPlan.events[0].lines[0].receivedQuantity=2;
 const output=csv(value);
 assert.match(output,/"4","2"/);assert.equal(inspect(value).findings.some(f=>f.code==='unrecorded-receipt'),false);
});
test('v130 missed pickup has no forecast credit',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].status='missed';
 assert.match(csv(value),/"4","0"/);
});
test('v130 logistics-only lines have no stock credit and are labelled in audit',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].foodInventoryLinked=false;
 assert.equal(inspect(value).findings.some(f=>f.code==='food-logistics-only'),true);
 assert.match(csv(value),/"0","4","0"/);
});
test('v130 audit is read-only and does not materialize extra saved ledger events',()=>{
 const value=data();const before=structuredClone(value.foodPlan);
 const result=inspect(value);
 assert.equal(result.checkedPickups,1);assert.equal(result.linkedPickups,1);
 assert.deepEqual(value.foodPlan,before);
});
test('v130 audit catches a deleted itinerary day as blocking',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].dayId='removed';
 assert.ok(inspect(value).findings.some(f=>f.code==='missing-day'&&f.severity==='error'));
});
test('v130 audit catches missing food item references and conflicts',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].lines[0].foodId='deleted';
 assert.ok(inspect(value).findings.some(f=>f.code==='missing-food'&&f.severity==='error'));
 assert.ok(inspect(value).findings.some(f=>f.code==='food-inventory-link'));
});
test('v130 audit preserves waypoint ordering warnings and does not auto-reorder',()=>{
 const value=data();const a=pickup({id:'a',order:0,time:'18:00',lines:[{...foodLine,id:'f1'}]});
 const b=pickup({id:'b',order:1,time:'09:00',lines:[{...foodLine,id:'f2'}]});
 value.foodPlan.resupplyPlan.events=[a,b];
 assert.ok(inspect(value).findings.some(f=>f.code==='time-order'));
 assert.deepEqual(value.foodPlan.resupplyPlan.events.map(x=>x.id),['a','b']);
});
test('v130 audit reports unconfirmed pickups separately from unknown receipts',()=>{
 const value=data();const report=inspect(value);
 assert.ok(report.findings.some(x=>x.code==='unconfirmed-pickup'));
 assert.ok(!report.findings.some(x=>x.code==='unrecorded-receipt'));
});
test('v130 audit surfaces missing fuel gear and duplicate container tare settings',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].fuelInventoryLinked=true;
 value.foodPlan.resupplyPlan.events[0].lines.push({...fuelLine,fuelType:'isobutane-mix',fuelContainerType:'canister',fuelOrder:3,
  fuelLinkedGearItemId:'missing-gear',fuelCountContainerInPack:true});
 const report=inspect(value,[],[]);
 assert.ok(report.findings.some(x=>x.code==='fuel-gear-removed'));
 assert.ok(report.findings.some(x=>x.code==='fuel-tare-duplicate'));
});
test('v130 fuel and water link faults appear in same audit as food and route warnings',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].waterInventoryLinked=true;
 value.foodPlan.resupplyPlan.events[0].lines.push({...waterLine});
 const report=inspect(value);
 assert.ok(report.findings.some(x=>x.code==='water-mode'));
 assert.ok(report.findings.some(x=>x.code==='water-container-missing'));
});
test('v130 explicit repair detaches only deleted waypoint and template metadata',()=>{
 const value=data();const event=value.foodPlan.resupplyPlan.events[0];
 event.waypointId='deleted-stop';event.templateId='deleted-template';
 value.foodPlan.resupplyPlan.scenarios=[{id:'s1',name:'Gone',kind:'missed',eventId:'removed'},
  {id:'s2',name:'Keep',kind:'missed',eventId:'pickup'}];
 const before=structuredClone(value.foodPlan.resupplyPlan);
 const fixed=repairResupplyMetadata(before,route,[]);
 assert.equal(fixed.events[0].waypointId,undefined);
 assert.equal(fixed.events[0].templateId,undefined);
 assert.equal(fixed.scenarios.length,1);
 assert.equal(fixed.events[0].lines[0].quantity,4);
 assert.equal(fixed.events[0].lines[0].foodId,'meal');
 assert.equal(fixed.events[0].dayId,'d2');
 assert.deepEqual(before,value.foodPlan.resupplyPlan);
});
test('v130 explicit repair prunes deleted participant metadata without extra receipts',()=>{
 const value=data();const event=value.foodPlan.resupplyPlan.events[0];
 event.lines[0].allocations=[{participantId:'deleted',quantity:2},{participantId:'keep',quantity:2}];
 event.lines.push({...fuelLine,assignedParticipantId:'deleted'});
 const fixed=repairResupplyMetadata(value.foodPlan.resupplyPlan,route,['keep']);
 assert.deepEqual(fixed.events[0].lines[0].allocations,[{participantId:'keep',quantity:2}]);
 assert.equal(fixed.events[0].lines[1].assignedParticipantId,undefined);
 assert.deepEqual(fixed.events[0].lines.map(l=>l.quantity),[4,230]);
});
test('v130 repair is idempotent and preserves valid saved receipts',()=>{
 const value=data();value.foodPlan.resupplyPlan.events[0].status='collected';
 value.foodPlan.resupplyPlan.events[0].lines[0].receivedQuantity=3;
 const fixed=repairResupplyMetadata(value.foodPlan.resupplyPlan,route,[]);
 assert.deepEqual(repairResupplyMetadata(fixed,route,[]),fixed);
 assert.equal(fixed.events[0].lines[0].receivedQuantity,3);
});
test('v130 existing strict resupply validation and import data remain unchanged',()=>{
 const value=data();const plan=value.foodPlan.resupplyPlan;
 const strict=validateResupplyPlan(plan,days,route,['meal']);
 assert.deepEqual(strict,plan);
 assert.deepEqual(readFoodPlan({foodPlan:JSON.stringify(value.foodPlan)})?.resupplyPlan,undefined);
});
test('v130 cross-ledger projection only credits linked water/fuel when configured',()=>{
 const value=data();const plan=value.foodPlan.resupplyPlan;
 const before=structuredClone(plan);
 const linked=materializeResupplyLedgers(plan,undefined,undefined,days,route);
 assert.equal(linked.water,undefined);assert.equal(linked.fuel,undefined);
 assert.deepEqual(plan,before);
});
