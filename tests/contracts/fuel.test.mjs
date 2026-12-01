// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "node:fs";
// Load production source using the existing boundary-aware helper. No timezone lookup is needed for these fixtures.
const dep4 = suiteRequire('./helpers/load-source.cjs').loadSource('lib/pack-intelligence.ts');

const testBaseURL = new URL('../suite.mjs', import.meta.url).href;

// fuel compatibility
{
  const { test } = dep1;
  const assert = dep2.default;
  const { readFileSync } = dep3;
  const { evaluatePackIntelligence } = dep4;

  
  const build={people:1,minTemperature:null,conditions:null,startDate:null,endDate:null};
  const days=['d1','d2'].map((id,i)=>({id,date:new Date(Date.UTC(2026,6,1+i)),minTemperature:null,conditions:null,waterCarryL:null,waterSource:null,distanceKm:null,elevationGainM:null,campsite:null}));
  const plan=()=>({foods:[],meals:[],fuelPlan:{mode:'supplies',version:1,supplies:[{id:'s1',name:'Private supply',fuelType:'other',containerType:'other',startingGrams:null,capacityGrams:null,tareGrams:null,countContainerInPack:true}],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:null}],countContentsInPack:true,reserveGrams:0}});
  const evaluate=(p)=>evaluatePackIntelligence(build,[],days,null,undefined,p).findings.filter(f=>f.id.startsWith('fuel-'));
  const read=p=>readFileSync(new URL('../'+p,testBaseURL),'utf8');

  test('public and absent plans do not expose private fuel findings',()=>{
   assert.deepEqual(evaluate(undefined),[]);assert.deepEqual(evaluate({foods:[],meals:[]}),[]);
   assert.ok(!evaluatePackIntelligence({...build,tripLogistics:{phase7:plan()}},[],days).findings.some(f=>f.id.startsWith('fuel-')));
   assert.match(read('app/build/[id]/page.tsx'),/view\.canEdit\?plannedFood:undefined/);
   assert.match(read('components/builder/CompatibilityDetails.tsx'),/readOnly\?undefined:foodPlan/);
  });
  
}

// fuel builder
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');

  

  

  const line=(id,subcategorySlug,quantity=1,name=id)=>({id,name,subcategorySlug,category:'Cooking',quantity,weightClass:'base',gramsEach:360,grams:360*quantity,priceEachCad:null,priceCad:null});
  void (line('fuel-line','fuel',2,'Fuel canister'));

  test('supply editor is scoped to a selected record, uses custom selectors, and no ownership editing remains',()=>{const root=path.resolve(testDirectory,'..');const read=f=>fs.readFileSync(path.join(root,f),'utf8');const section=read('components/builder/FuelPlanningSection.tsx');assert.match(section,/supplies\.filter\(s=>s\.id===focusId\)/);assert.doesNotMatch(section,/aria-expanded=\{open\}|unifiedInventory/);assert.match(section,/StopSelectPicker label="Fuel type"/);assert.doesNotMatch(section,/Carried by/);assert.doesNotMatch(read('components/builder/TripPlanner/ConsumableEventDialog.tsx'),/New owner|>Handoff<|Named participant assignments/);for(const file of ['components/builder/FuelPlanningSection.tsx','components/builder/TripPlanner/ConsumableEventDialog.tsx','components/builder/FuelMealsSection.tsx','components/builder/TripFoodDraft.tsx','components/builder/TripPlanner/TripPlanner.tsx','lib/pack-analysis.ts','lib/fuel-builder-links.ts']){const r=ts.transpileModule(read(file),{fileName:file,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}});assert.deepEqual(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).map(d=>ts.flattenDiagnosticMessageText(d.messageText," ")),[],file);}});
}

// fuel daily
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
  test('compact daily editor retains remaining detailed panels and does not convert existing schedules',()=>{
   const read=n=>fs.readFileSync(path.join(testDirectory,'..','components/builder',n+'.tsx'),'utf8');
   const s=read('FuelPlanningSection');
   assert.match(read('MealPlanningSection'),/<FuelMealsSection mealEventId=/);assert.doesNotMatch(s,/<FuelMealsSection /);assert.doesNotMatch(s,/<FuelEventsSection /);assert.match(read('TripPlanner/ConsumablesItinerary'),/<ConsumableEventDialog /);assert.doesNotMatch(read('TripPlanner/ConsumablesItinerary'),/<FuelEventsSection /);assert.match(read('TripPlanner/ConsumableEventDialog'),/commitEventPlan/);
   assert.match(read('TripPlanner/ConsumablesItinerary'),/<DailyResourceSummary /);const daily=read('TripPlanner/DailyResourceSummary');
   assert.match(read('TripPlanner/ConsumablesItinerary'),/Minimum fuel reserve/);assert.match(daily,/Planned daily use/);assert.match(daily,/dailyFuelUse\(plan,report\.timeline/);assert.match(read('TripPlanner/ConsumablesItinerary'),/disabled=\{blocked\}/);assert.doesNotMatch(s+daily,/convertFuelToDaily|Preferred supply<select/);
   for(const n of ['FuelPlanningSection','TripPlanner/ConsumableEventDialog','FuelMealsSection','TripPlanner/DailyResourceSummary']){const x=ts.transpileModule(read(n),{fileName:n+'.tsx',reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});assert.deepEqual(x.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[],n);}
  });
}

// fuel forecast merge
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  const fs=require('node:fs'),path=require('node:path');
  const read=f=>fs.readFileSync(path.resolve(testDirectory,'..',f),'utf8');

  

  test('one daily panel, no standalone forecast panel; unrelated sections stay mounted',()=>{
   const source=read('components/builder/FuelPlanningSection.tsx');assert.equal((read('components/builder/TripPlanner/ConsumablesItinerary.tsx').match(/<DailyResourceSummary /g)||[]).length,1);assert.doesNotMatch(source,/Fuel estimates &amp; forecasting|<FuelSettingsSection|<FuelAuditSection|<FuelScenariosSection/);assert.match(read('components/builder/MealPlanningSection.tsx'),/<FuelMealsSection mealEventId=/);assert.doesNotMatch(source,/<FuelEventsSection /);assert.match(read("components/builder/TripPlanner/ConsumablesItinerary.tsx"),/<ConsumableEventDialog /);assert.doesNotMatch(read("components/builder/TripPlanner/ConsumablesItinerary.tsx"),/<FuelEventsSection /);
  });
}

// fuel scenario retirement
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs'),path=require('node:path');
  const root=path.resolve(testDirectory,'..');
  const read=f=>fs.readFileSync(path.join(root,f),'utf8');
  test('standalone fuel scenario UI is not mounted, remaining panels are intact',()=>{
   const source=read('components/builder/FuelPlanningSection.tsx');
   assert.doesNotMatch(source,/FuelScenariosSection|Saved scenarios/);
   assert.doesNotMatch(source,/<FuelMealsSection |<FuelDailyUseSection /);assert.match(read('components/builder/MealPlanningSection.tsx'),/<FuelMealsSection mealEventId=/);assert.match(read('components/builder/TripPlanner/ConsumablesItinerary.tsx'),/<DailyResourceSummary /);
   assert.doesNotMatch(source,/<FuelEventsSection /);assert.match(read('components/builder/TripPlanner/ConsumablesItinerary.tsx'),/<ConsumableEventDialog /);assert.doesNotMatch(read('components/builder/TripPlanner/ConsumablesItinerary.tsx'),/<FuelEventsSection /);
   assert.match(source,/Fuel supplies/);assert.match(read('components/builder/TripPlanner/DailyResourceSummary.tsx'),/Planned daily use/);assert.match(read('components/builder/TripPlanner/ConsumablesItinerary.tsx'),/Minimum fuel reserve/);
   assert.doesNotMatch(source,/scenarios:fuel\.scenarios\?\.map/);
  });
  
}




