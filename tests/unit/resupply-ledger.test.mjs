// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/food-plan.ts";


import * as dep6 from "../../lib/resupply-ledger.ts";
import * as dep7 from "../../lib/resupply-audit.ts";
import * as dep8 from "../../lib/trip-resources-export.ts";


// resupply forecast


// resupply stabilization
{
  const test = dep1.default;
  const assert = dep2.default;
  const {emptyFoodPlan} = dep3;
  const {auditResupplyPlan} = dep7;
  const { exportResupplyPlanCsv, printableTripHtml } = dep8;

  const { materializeResupplyLedgers } = dep6;

  const days=['d1','d2','d3'];
  const route=[{id:'stop',dayId:'d2',name:'Town <script>alert(1)</script>',kind:'resupply'}];
  const foodLine={id:'foodline',category:'food',description:'Secret trail meal',foodId:'meal',quantity:4,unit:'units'};
  const waterLine={id:'waterline',category:'water',description:'Water',quantity:1.5,unit:'L'};
  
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

  test('v130 default CSV aggregates category and day without exposing pickup identities',()=>{
   const output=csv();
   assert.match(output,/Daily summary/);assert.match(output,/Day 2/);assert.match(output,/"4"/);
   for(const privateValue of ['PRIVATE PICKUP','PRIVATE NOTE','PRIVATE PHONE','PRIVATE REFERENCE','PRIVATE TASK','Secret trail meal','Town <script>'])
     assert.ok(!output.includes(privateValue),`leaked ${privateValue}`);
  });

  test('v130 default printable document never reveals pickup details even when section selected',()=>{
   const html=printableTripHtml(data(),false,{resupply:true});
   assert.doesNotMatch(html,/PRIVATE PICKUP|PRIVATE NOTE|PRIVATE PHONE|Private resupply plan|PRIVATE TASK/);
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

  test('v130 fuel and water link faults appear in same audit as food and route warnings',()=>{
   const value=data();value.foodPlan.resupplyPlan.events[0].waterInventoryLinked=true;
   value.foodPlan.resupplyPlan.events[0].lines.push({...waterLine});
   const report=inspect(value);
   assert.ok(report.findings.some(x=>x.code.startsWith('water-')));
   assert.ok(report.findings.some(x=>x.code==='water-container-missing'));
  });
  
  

  test('v130 cross-ledger projection only credits linked water/fuel when configured',()=>{
   const value=data();const plan=value.foodPlan.resupplyPlan;
   const before=structuredClone(plan);
   const linked=materializeResupplyLedgers(plan,undefined,undefined,days,route);
   assert.equal(linked.water,undefined);assert.equal(linked.fuel,undefined);
   assert.deepEqual(plan,before);
  });
}


