import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyFoodPlan,validateFoodPlan,readFoodPlan,projectFoodPlan} from '../lib/food-plan.ts';
import {validateWaterPlan,readWaterPlan,projectWaterPlan} from '../lib/water-system.ts';
import {normalizeConsumablesTimeline} from '../lib/unified-consumables.ts';
import {projectUnifiedCarriedMass} from '../lib/unified-consumables-mass.ts';
import {archiveFoods,restoreArchivedFood} from '../lib/food-inventory.ts';
import {materializeResupplyLedgers} from '../lib/resupply-ledger.ts';

const days=['d1','d2'];
const stops=[{id:'town',kind:'resupply',dayId:'d2'}];
const food={id:'oat',name:'Oatmeal',startingUnits:1,gramsPerUnit:100,countInPack:true,unitType:'pouch',packageGrams:10};
const mealEvent={id:'breakfast',dayId:'d1',slot:'breakfast',label:'Breakfast',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'};
const meal={id:'ingredient',eventId:'breakfast',dayId:'d1',slot:'breakfast',foodId:'oat',units:1};
const currentWater=()=>({startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:2,startingLiters:1}],events:[{id:'drink',dayId:'d1',kind:'consume',position:10,liters:.5,containerId:'bottle'}]});
const pickup={id:'p1',dayId:'d2',waypointId:'town',name:'Town pickup',status:'planned',order:1,notes:'',foodInventoryLinked:true,foodPosition:'before-breakfast',waterInventoryLinked:false,fuelInventoryLinked:false,lines:[{id:'l1',category:'food',description:'Oatmeal',unit:'units',foodId:'oat',quantity:2}]};
const plan=()=>({...emptyFoodPlan(),foods:[{...food}],mealEvents:[{...mealEvent}],meals:[{...meal}],water:currentWater(),resupplyPlan:{version:1,events:[structuredClone(pickup)]}});

test('v142 current plan round-trips through strict validation',()=>{
 const p=plan();
 const valid=validateFoodPlan(p,days,stops);
 assert.deepEqual(valid,p);
 assert.deepEqual(readFoodPlan({phase7:p}),p);
});

test('v142 retired root fields are rejected rather than migrated',()=>{
 for(const field of ['resupplies','settings','fuelDays']){
  const p={...plan(),[field]:field==='settings'?{}:[]};
  assert.throws(()=>validateFoodPlan(p,days,stops),/Invalid|field|plan/i,field);
  assert.equal(Object.hasOwn(readFoodPlan({phase7:p}),field),false);
 }
});

test('v142 water accepts one event-based model and rejects alternate ledgers',()=>{
 const valid=validateWaterPlan(currentWater(),days,stops);
 assert.deepEqual(readWaterPlan(valid),valid);
 const projected=projectWaterPlan(valid,days,stops);
 assert.equal(projected.days[0].endLiters,.5);
 for(const extra of [{days:[]},{mode:'events'}]){
  const invalid={...valid,...extra};
  assert.throws(()=>validateWaterPlan(invalid,days,stops),/Invalid water plan/);
  assert.equal(readWaterPlan(invalid),undefined);
 }
});

test('v142 current resupply adds food exactly once on its assigned day',()=>{
 const p=plan();
 const forecast=projectFoodPlan(p,days,stops,500,25);
 assert.equal(forecast.days[0].foodConsumedGrams,100);
 assert.equal(forecast.days[0].foodAddedGrams,0);
 assert.equal(forecast.days[1].foodAddedGrams,220);
 const timeline=normalizeConsumablesTimeline(p,days,stops);
 const arrivals=timeline.events.filter(e=>e.category==='food'&&e.kind==='add');
 assert.equal(arrivals.length,1);
 assert.equal(arrivals[0].origin,'unified-line');
 const links=materializeResupplyLedgers(p.resupplyPlan,p.water,p.fuelPlan,days,stops);
 assert.equal(links.issues.length,0);
});

test('v142 Builder consumable gear remains a fixed included quantity; usage is tracked in dedicated ledgers',()=>{
 const p=plan();
 const pack={baseGrams:100,consumableGrams:40,lines:[]};
 const report=projectUnifiedCarriedMass(p,days,stops,pack);
 assert.equal(report.initial.components['builder-consumables'],40);
 assert.equal(report.days[0].end.components['builder-consumables'],40);
 assert.equal(report.days[1].end.components['builder-consumables'],40);
 assert.equal(report.days.flatMap(d=>d.changes).some(c=>c.source.includes('legacy')),false);
});

test('v142 archived food restores meal assignments without deleted pickup transfer logic',()=>{
 const p=plan();
 const archived=archiveFoods(p,new Set(['oat']),new Date('2026-11-20T00:00:00Z').toISOString());
 assert.equal(archived.foodTrash?.[0].meals.length,1);
 assert.equal(Object.hasOwn(archived.foodTrash[0],'resupplies'),false);
 const result=restoreArchivedFood(archived,'oat',new Set(days),()=> 'newid');
 assert.equal(result.restoredMeals,1);
 assert.equal(result.plan.foods.length,1);
 assert.equal(result.plan.meals.length,1);
 assert.deepEqual(result.plan.resupplyPlan,archived.resupplyPlan);
});
