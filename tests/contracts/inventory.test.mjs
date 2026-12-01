// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// unified inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs'), path=require('node:path');

  const read=f=>fs.readFileSync(path.join(testDirectory,'..',f),'utf8');
  const root='components/builder/';

  

  

  void ({startingLiters:0,countInPack:true,reserveLiters:0,containers:[],events:[]});

  

  
  const readPlanner=()=>read(root+'FoodConsumablesPlanner.tsx');
  test('Inventory is the only supply workspace; scoped editors and imports remain connected',()=>{
   const s=readPlanner();assert.doesNotMatch(s,/resourceTabs|consumables-resource-tab-|role="tablist"|Plan consumption in itinerary/);
   assert.match(s,/setInventoryTarget\(\{kind:'food-import'\}\)/);assert.doesNotMatch(s,/resupplyOpen|consumables-resupply-editor|Back to Inventory/);
   assert.match(s,/hidden=\{!foodTarget\}[\s\S]*?<FoodInventorySection/);
   assert.equal((s.match(/<WaterSystemSection /g)||[]).length,1);assert.equal((s.match(/<FuelPlanningSection /g)||[]).length,1);
   assert.match(s,/<WaterSystemSection[^>]*inventoryTarget=\{inventoryTarget\}/);
   assert.doesNotMatch(s,/Resource settings|<WaterSystemSection view="settings"|<FuelSettingsSection |<WaterRateSettings /);
   assert.match(s,/onChange=\{fuelPlan=>changeEditorPlan\(\{\.\.\.editorPlan,fuelPlan\}\)\}/);
   assert.match(s,/onChange=\{updateWater\}/);assert.match(s,/onChange=\{changeEditorPlan\}/);
  });
  test('duplicate analysis panels are removed while carried weight and resupply editing remain',()=>{
   const s=readPlanner();for(const x of ['<UnifiedCarriedWeight ','const forecast=report.food','report.sources'])assert.ok(s.includes(x),x);assert.doesNotMatch(s,/<UnifiedConsumptionTimeline |ResupplyPlanningSection|Resupply analysis|Daily water balance/);const itinerary=read(root+'TripPlanner/ConsumablesItinerary.tsx');assert.match(itinerary,/<ResupplyPickupDialog /);assert.match(itinerary,/Plan resupply/);assert.match(read('lib/consumables-findings.ts'),/auditResupplyPlan/);assert.match(fs.readFileSync(path.join(testDirectory,'../components/builder/UnifiedCarriedWeight.tsx'),'utf8'),/Inspect events in itinerary/);
  });
}

// unified inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs'),path=require('node:path');
  const root='components/builder/';
  const read=f=>fs.readFileSync(path.join(testDirectory,'..',f),'utf8');

  test('bundle import reveals the shared inventory editor',()=>{const food=read(root+'FoodInventorySection.tsx');assert.match(food,/function addBundle[\s\S]*?onRevealImport\?\.\(\)/);assert.match(read(root+'FoodConsumablesPlanner.tsx'),/onRevealImport=\{revealImport\}/);});
}

// unified inventory
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  

  

  

  test('summary copy distinguishes unknown from zero and handles singular counts',()=>{
   const source=fs.readFileSync(path.join(testDirectory,'../components/builder/FoodConsumablesPlanner.tsx'),'utf8');
   assert.match(source,/foodCount===1\?'item':'items'/);assert.match(source,/fuelCount===1\?'supply':'supplies'/);assert.match(source,/Weight missing/);assert.match(source,/Amount missing/);
  });

  // v172: Builder row markup and alternative grid use the same state and actions.

  // v175: visual hierarchy changes are intentional, but both layouts retain actions.
}

// unified inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');
  

  

  

  

  

  test('Builder and Inventory use shared quantity and removal controls',()=>{
   const root='components/builder/';const inventory=fs.readFileSync(root+'UnifiedInventory.tsx','utf8');assert.doesNotMatch(inventory,/Inventory settings|emptyText/);
   for(const [name,control] of [['QuantityStepper','QuantityStepperControl'],['RemoveGearButton','RemoveItemControl']]){assert.match(fs.readFileSync(root+name+'.tsx','utf8'),new RegExp('<'+control));assert.match(inventory,new RegExp('<'+control));}
   assert.match(fs.readFileSync('app/globals.css','utf8'),/\.builder-quantity-stepper button:disabled \{ cursor: default; \}/);

  });
}



