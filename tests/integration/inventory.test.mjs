// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// unified inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  
  const {loadSource}=require('./helpers/load-source.cjs');
  const {removeInventoryRecord}=loadSource('lib/inventory-workspace.ts');
  const food={id:'f',name:'Oatmeal',startingUnits:1,gramsPerUnit:40,countInPack:true,unitType:'item'};
  const container={id:'w',name:'Bottle',startingLiters:0.5,capacityL:1,kind:'clean'};
  const supply={id:'s',name:'Fuel',startingGrams:25,capacityGrams:100,tareGrams:10,fuelType:'other',containerType:'other',countContainerInPack:false};
  const stove={id:'t',name:'Stove',compatibleFuelTypes:[]};
  const plan={foods:[food],meals:[],water:{containers:[container],events:[],startingLiters:0.5,reserveLiters:0.25,countInPack:false},fuelPlan:{mode:'supplies',version:1,supplies:[supply],stoves:[stove],days:[],events:[],countContentsInPack:false,reserveGrams:0}};
  const del=(p,kind,id,gear=[])=>removeInventoryRecord(p,gear,kind,id,'2026-11-25T00:00:00.000Z');

  test('remove food uses persistent archive and does not mutate other inventory',()=>{
   const next=del(plan,'food','f');assert.equal(next.foods.length,0);assert.equal(next.foodTrash[0].id,'f');assert.equal(plan.foods.length,1);assert.deepEqual(next.water,plan.water);assert.deepEqual(next.fuelPlan,plan.fuelPlan);
  });
}
