import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFoodPlan} from '../lib/food-plan.ts';
import {parseLogistics} from '../lib/build-validation.ts';
import {exportPackCsv,printableTripHtml} from '../lib/trip-resources-export.ts';
import {emptyLogistics} from '../lib/trip-planner.ts';

const plan={...emptyFoodPlan(),foods:[{id:'f',name:'=Sensitive name',gramsPerUnit:180,startingUnits:2,countInPack:true}],
  meals:[{id:'ingredient',eventId:'m',dayId:'d',slot:'dinner',foodId:'f',units:1}],
  mealEvents:[{id:'m',dayId:'d',slot:'dinner',label:'Dinner',notes:'',audience:'group',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'}],
  resupplyPlan:{version:1,events:[{id:'r',dayId:'d',name:'Pickup',status:'planned',order:0,notes:'',waypointId:'rs',foodInventoryLinked:true,foodPosition:'before-breakfast',lines:[{id:'line1',category:'food',description:'Meal supply',foodId:'f',unit:'units',quantity:2}]}]}};

test('current consumables plan survives logistics import validation with route/day references',()=>{
 const parsed=parseLogistics({...emptyLogistics,phase7:plan},['d'],[{id:'rs',kind:'resupply',dayId:'d'}],['rs']);
 assert.deepEqual(parsed?.phase7,plan);
 assert.equal(parsed?.phase6,undefined);
 assert.throws(()=>parseLogistics({...emptyLogistics,phase7:plan},['d'],[],[]),/Resupply|Invalid/);
});
test('packing CSV and print view show planned food without raw formula execution',()=>{
 const payload={name:'Test',packLines:[],days:[{id:'d',date:new Date('2026-06-01T12:00:00Z'),startLocation:null,endLocation:null,notes:null}],
  points:[],logistics:emptyLogistics,bookings:[],foodPlan:plan};
 const csv=exportPackCsv(payload);
 assert.match(csv,/'=Sensitive name/);
 const html=printableTripHtml(payload);
 assert.match(html,/Food &amp; meals/);
 assert.match(html,/Day 1 · dinner/);
 assert.match(html,/=Sensitive name/);
});
test('private plans are optional to logistics exports',()=>{
 const csv=exportPackCsv({packLines:[]});
 assert.match(csv,/Item/);
});
