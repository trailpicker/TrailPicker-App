import test from 'node:test';
import assert from 'node:assert/strict';
import { exportWaterPlanCsv,printableTripHtml } from '../lib/trip-resources-export.ts';
import { emptyFoodPlan } from '../lib/food-plan.ts';
const data=()=>{
 const foodPlan=emptyFoodPlan();
 foodPlan.water={startingLiters:1,countInPack:true,reserveLiters:0,
   containers:[{id:'c',name:'Bottle <script>',kind:'clean',startingLiters:1,capacityL:2}],
   events:[{id:'e1',dayId:'d1',position:1,kind:'consume',purpose:'cooking',liters:0.25,containerId:'c',
     waypointId:'s1',note:'=HYPERLINK("http://malicious.example") <img onerror="bad">'}]};
 return {name:'Water export',days:[{id:'d1',date:new Date('2026-07-04T12:00:00Z')}],
 points:[{id:'s1',name:'Creek <danger>',kind:'water',dayId:'d1'}],logistics:{},bookings:[],packLines:[],foodPlan};
};
test('water CSV defaults to day summaries; no event, container or note detail leaks',()=>{
 const csv=exportWaterPlanCsv(data());
 assert.match(csv,/Daily balance/);assert.match(csv,/0.75/);
 assert.doesNotMatch(csv,/Bottle|HYPERLINK|<danger>|Event,/);
});
test('private water CSV includes event fulfillment and escapes spreadsheet formula notes',()=>{
 const csv=exportWaterPlanCsv(data(),true);
 assert.match(csv,/Event/);assert.match(csv,/cooking/);assert.match(csv,/0.25/);
 // Note cannot start a new CSV cell with = after CSV escaping.
 assert.match(csv,/Stop: Creek <danger>.*=HYPERLINK/);
});
test('printable water plan needs private flag and enabled resources, with escaped HTML',()=>{
 const payload=data();
 assert.doesNotMatch(printableTripHtml(payload,false),/Personal water plan|Bottle &lt;script&gt;/);
 const privateHtml=printableTripHtml(payload,true,{resources:true});
 assert.match(privateHtml,/Personal water plan/);assert.match(privateHtml,/Bottle &lt;script&gt;/);
 assert.match(privateHtml,/Creek &lt;danger&gt;/);
 assert.doesNotMatch(privateHtml,/<img onerror=|<script>/);
 assert.doesNotMatch(printableTripHtml(payload,true,{resources:false}),/Personal water plan/);
});
