// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// food inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');
  const path=require('node:path');
  
  const root=path.resolve(testDirectory,'..');
  const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');
  const inv=load('lib/food-inventory.ts',{'./food-plan':model});
  void (load('lib/food-library.ts',{'./food-plan':model,'./food-inventory':inv}));
  
  
  
  void (['d1','d2'].map(dayId=>({id:'event-'+dayId,dayId,slot:'lunch',label:'Lunch',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'})));

  
  

  test('scoped food editors retain advanced controls on demand',()=>{
   const ui=read('components/builder/FoodInventorySection.tsx');
   const planner=read('components/builder/FoodConsumablesPlanner.tsx');
   assert.match(ui,/aria-label="Food editor"/);assert.doesNotMatch(ui,/food-inventory-heading|!unified/);
   for(const t of ['Batch food entry','My Foods','Batch edit','Packaging disposal','Save bundle','Food name to add','Archive food','Undo deletion','Search inventory','Select visible'])assert.ok(ui.includes(t),t);
   assert.ok(ui.includes('FOOD_INVENTORY_IMPORT')); // The mounted food editor handles the shared dialog import event.
   assert.ok(planner.includes('<FoodInventorySection'));
   assert.ok(!planner.includes('<MealPlanningSection'));
  });
}

// food inventory
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const root = path.resolve(testDirectory, '..');
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

  // Compile touched TSX with the same React JSX transform as the project.

  test('v139 moves food import/export out of Inventory to existing Builder menus', () => {
    const toolbar = read('components/builder/BuildDataTools.tsx');
    const inventory = read('components/builder/FoodInventorySection.tsx');
    assert.match(toolbar, /Food inventory/);
    assert.match(toolbar, /startFoodImport\(\)/);
    assert.match(toolbar, /runFoodExport\(\)/);
    assert.match(toolbar, /csvKind === "food" \? exportFoodInventoryCSVSafe/);
    assert.match(toolbar, /getTripExportData\(buildId\)/);
    assert.match(toolbar, /FOOD_INVENTORY_EXPORT_REQUEST/);
    assert.match(toolbar, /FOOD_INVENTORY_PENDING_PREFIX/);
    assert.doesNotMatch(inventory, /Export JSON<\/button>|Export CSV<\/button>|> Import<\/button>/);
    assert.match(inventory, /Review imported foods/);
    assert.match(inventory, /applyFoodImport/);
    assert.match(inventory, /FOOD_INVENTORY_IMPORT/);
    assert.match(inventory, /request\.respond\(exportFoods\)/);
    assert.match(read('components/builder/FoodConsumablesPlanner.tsx'), /FoodInventorySection buildId=\{trip\.id\}/);
  });

  test('v139 Food Details matches Route custom selects and keeps essential actions', () => {
    const ui = read('components/builder/FoodInventorySection.tsx');
    assert.match(ui, /TripPlanner\/StopSelectPicker/);
    assert.match(ui, /<StopSelectPicker label="Measurement"/);
    assert.match(ui, /<StopSelectPicker label="Category \(optional\)"/);
    assert.match(ui, /<StopSelectPicker label="Disposal day"/);
    assert.match(ui, /<StopSelectPicker label="When a food already exists"/);
    assert.doesNotMatch(ui, /<select\b/);
    assert.match(ui, /Advanced details/);
    assert.match(ui, /Packaging weight/);
    assert.match(ui, /Save to My Foods/);
    assert.match(ui, /Duplicate food/);
    assert.match(ui, /Archive food/);
    assert.match(ui, /Existing custom details/);
    assert.doesNotMatch(ui, />Custom details<|>Add field<|Default disposal day/);
    assert.match(ui, /reviewImportedInventory/);
  });

  // Run genuine business-logic roundtrips with a scoped TS module loader, without
  // requiring Next.js or DB access. Loader caches modules before evaluating to
  // mirror CommonJS cyclic import behavior.

  
}

// itinerary meals
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const read=p=>fs.readFileSync(path.join(testDirectory,'..',p),'utf8');
  const draft='components/builder/TripFoodDraft.tsx', itinerary='components/builder/TripPlanner/DayStopsItinerary.tsx', consumables='components/builder/FoodConsumablesPlanner.tsx';
  test('one shared draft and save action for itinerary and inventory',()=>{assert.match(read(draft),/await saveTripFoodPlan\(form\)/);assert.match(read(itinerary),/useTripFoodDraft\(\)/);assert.match(read(consumables),/useTripFoodDraft\(\)/);assert.doesNotMatch(read(consumables),/<MealPlanningSection|setPlanState/);assert.doesNotMatch(read(itinerary),/await assignTripMealLocation/);assert.match(read('components/builder/TripPlanner/TripPlanner.tsx'),/<TripFoodDraftProvider/);});
  test('day meal editor supports unassigned meals, location selection and recipe import',()=>{assert.match(read(itinerary),/const dayMeals=itineraryMeals\(foodPlan,day.id\)/);assert.match(read(itinerary),/No assigned stop/);assert.match(read(itinerary),/selectedDayId=\{editorDay/);assert.doesNotMatch(read(itinerary),/Assign meal|onAssignMeal/);assert.match(read("components/builder/TripPlanner/ConsumablesItinerary.tsx"),/<ConsumableEventDialog/);assert.match(read('components/builder/MealPlanningSection.tsx'),/mealLocationChoices\(route,sorted,event.dayId\)/);assert.match(read(itinerary),/!route.readOnly&&<><dialog/);});
}

// meal autosave
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');const path=require('node:path');const ts=require('typescript');
  const root=path.resolve(testDirectory,'..');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
  const draft='components/builder/TripFoodDraft.tsx';const itinerary='components/builder/TripPlanner/DayStopsItinerary.tsx';
  // Exercise the provider with deterministic timers and a small hook harness.
  
  

  test('both itinerary edit paths use shared autosave and no duplicate save UI remains',()=>{const s=read(itinerary);assert.match(s,/updatePlan\(next,true\)/);assert.match(s,/onChange=\{updateMeals\}/);const events=read('components/builder/TripPlanner/ConsumablesItinerary.tsx');assert.match(events,/useTripFoodDraft\(\)/);assert.match(events,/commitEventPlan=\{commitEventPlan\}/);assert.doesNotMatch(s,/Unsaved meal|Save changes|All changes saved/);for(const f of [draft,itinerary]){const r=ts.transpileModule(read(f),{fileName:f,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext}});assert.deepEqual(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[]);}});

  

}

// meal editor
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');const path=require('node:path');
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');

  const root=path.resolve(testDirectory,'..');
  const source=fs.readFileSync(path.join(root,'components/builder/MealPlanningSection.tsx'),'utf8');
  function harness(){
   let cursor=0,closed=false;const states=[];
   const react={useState:init=>{const i=cursor++;if(!(i in states))states[i]=typeof init==='function'?init():init;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useRef:v=>{const i=cursor++;return states[i]??(states[i]={current:v});},useMemo:fn=>fn(),useEffect:()=>{}};
   const jsx=(type,props)=>({type,props});
   const component=load('components/builder/MealPlanningSection.tsx',{'react':react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'lucide-react':new Proxy({}, {get:(_,name)=>String(name)}),'@/lib/meal-template-actions':{},'./MyMealsTripPicker':{default:'picker'},'../ui/Select':{default:'Select'},'./FuelMealsSection':{default:'FuelMealsSection'},'@/lib/meal-itinerary':{mealLocationChoices:(points,days,dayId)=>points.filter(p=>p.dayId===dayId)}}).default;
   const days=[{id:'d1',date:new Date('2026-11-21')},{id:'d2',date:new Date('2026-11-22')}];
   let plan={...model.emptyFoodPlan(),foods:[{id:'oats',name:'Oats',unitType:'g',startingUnits:500,gramsPerUnit:1,countInPack:true},{id:'coffee',name:'Coffee',unitType:'packet',startingUnits:4,gramsPerUnit:10,countInPack:true}]};
   const render=()=>{cursor=0;return component({buildId:'b',plan,onChange:p=>{plan=p;},days,route:[{id:'camp',dayId:'d2',name:'Camp'}],gear:[],people:2,selectedDayId:'d2',onClose:()=>{closed=true;}});};
   const all=(node,predicate)=>{if(Array.isArray(node))return node.flatMap(n=>all(n,predicate));if(!node||typeof node!=='object'||!node.props)return [];return [...(predicate(node)?[node]:[]),...all(node.props.children,predicate)];};
   const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):typeof node==='string'||typeof node==='number'?String(node):'';
   const find=(tree,type,label)=>{const node=all(tree,n=>n.type===type&&(n.props['aria-label']===label||text(n).trim()===label))[0];assert.ok(node,`${type}: ${label}`);return node;};
   return {render,all,text,find,plan:()=>plan,closed:()=>closed};
  }
  test('day editor inherits itinerary day, creates meal and closes through parent',()=>{const h=harness();let tree=h.render();assert.ok(h.text(tree).includes('Meals'));assert.equal(h.all(tree,n=>n.type==='select').length,0);h.find(tree,'button','Add breakfast meal').props.onClick();assert.equal(h.plan().mealEvents[0].dayId,'d2');assert.equal(h.plan().mealEvents[0].serves,2);tree=h.render();assert.ok(h.text(tree).includes('Meal name'));assert.equal(h.all(tree,n=>n.type==='select'&&String(n.props['aria-label']).startsWith('Move')).length,0);h.find(tree,'button','Close meals').props.onClick();assert.ok(h.closed());});

  test('preparation and advanced panels are closed initially; saved recipes and repeats remain accessible',()=>{const h=harness();h.find(h.render(),'button','Add breakfast meal').props.onClick();const tree=h.render();const details=h.all(tree,n=>n.type==='details');for(const title of ['Preparation','Advanced settings']){const panel=details.find(n=>h.all(n,p=>p.type==='summary'&&h.text(p).trim()===title).length);assert.ok(panel,title);assert.ok(!panel.props.open);}assert.ok(h.text(tree).includes('Save to My Meals'));assert.ok(h.text(tree).includes('Set repeat pattern'));assert.doesNotMatch(source,/Saved meal name|Shared meals can use total or per-person quantities|Move .* to day/);assert.equal((source.match(/Copy this day to other days/g)||[]).length,1);});
}

// meal plan
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');
  const path=require('node:path');

  

  const root=path.resolve(testDirectory,'..');

  

  test('v151 patch contains no previous version controls or trip participant card',()=>{
   const component=fs.readFileSync(path.join(root,'components/builder/MealPlanningSection.tsx'),'utf8');
   for(const token of ['Meal plan version','Compare alternatives','Duplicate selected menu','Trip participants','Reusable meal templates'])assert.ok(!component.includes(token),token);
   assert.ok(component.includes('Save to My Meals'));
  });
}

// meal planning
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');
  const path=require('node:path');
  
  const root=path.resolve(testDirectory,'..');
  const read=p=>fs.readFileSync(path.join(root,p),'utf8');
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');
  const inventory=load('lib/food-inventory.ts',{'./food-plan':model});
  const meals=load('lib/meal-planning.ts',{'./food-plan':model,'./food-inventory':inventory});
  let id=0;const uid=()=>`id${++id}`;
  const rice={id:'rice',name:'Rice',unitType:'g',gramsPerUnit:1,startingUnits:500,countInPack:true,packageGrams:10};
  const oatmeal={id:'oats',name:'Oatmeal',unitType:'packet',gramsPerUnit:75,startingUnits:4,countInPack:true};
  const coffee={id:'coffee',name:'Coffee',unitType:'packet',gramsPerUnit:10,startingUnits:4,countInPack:true};
  const base=()=>({...model.emptyFoodPlan(),foods:[{...rice},{...oatmeal},{...coffee}]});

  
  function withMeal(plan,dayId,slot,items){
   let p=meals.addMealEvent(plan,dayId,slot,uid);
   const event=p.mealEvents.at(-1);
   for(const [foodId,units] of items)p=meals.addMealIngredient(p,event.id,foodId,units,uid);
   return {plan:p,event};
  }

  test('v151 retains original menu when selected, discarding only inactive alternatives',()=>{
   const first=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
   const input={...first,mealScenarios:[{id:'alt',name:'Alternative'}],activeMealScenarioId:'default',
    mealEvents:[...first.mealEvents,{...first.mealEvents[0],id:'alt-event',scenarioId:'alt'}],
    meals:[...first.meals,{...first.meals[0],id:'alt-ingredient',eventId:'alt-event',units:3}]};
   const read=model.readFoodPlan({phase7:input});
   assert.equal(read.mealEvents.length,1);assert.equal(read.meals.length,1);
   assert.equal(read.mealEvents[0].id,first.mealEvents[0].id);
   assert.equal(meals.mealBalances(read).find(b=>b.foodId==='oats').scheduled,1);
  });

  test('UI is a distinct module, keeps inventory separate and inherits the selected itinerary day',()=>{
   const ui=read('components/builder/MealPlanningSection.tsx');
   assert.match(ui,/Meal planning/);
   assert.doesNotMatch(ui,/onDragStart/);
   assert.doesNotMatch(ui,/Move .* to day/);
   assert.match(ui,/Add new food/);
   assert.doesNotMatch(ui,/legacySlot|Previous meal:/);
   assert.match(read('components/builder/TripPlanner/DayStopsItinerary.tsx'),/<MealPlanningSection/);
   assert.doesNotMatch(read('components/builder/FoodConsumablesPlanner.tsx'),/<MealPlanningSection/);
  });
}

// meal planning
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
  const root=path.resolve(testDirectory,'..');

  
  void (['a','b','c','d','e','f','g'].map((id,i)=>({id,date:new Date(Date.UTC(2026,10,15+i))})));

  


  test('v151 removes menu versions and participant card but retains My Meals and the meal editor',()=>{const ui=fs.readFileSync(path.join(root,'components/builder/MealPlanningSection.tsx'),'utf8');for(const token of ['Per person','Repeat this meal','Skip specific days','Preparation requirements','Save to My Meals'])assert.ok(ui.includes(token),token);for(const token of ['Trip participants','Meal plan version','Compare alternatives','Duplicate selected menu','Reusable meal templates','Day availability','Use route-based suggestion','Outside this day’s available meal window'])assert.ok(!ui.includes(token),token);assert.ok(fs.readFileSync(path.join(root,'components/profile/MyMealsLibrary.tsx'),'utf8').includes('Add ingredient'));});
}

// my foods
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');const path=require('node:path');

  
  const read=file=>fs.readFileSync(path.join(testDirectory,'..',file),'utf8');

  

  test('library management belongs in profile; trip inventory only imports and saves snapshots',()=>{
   const ui=read('components/builder/FoodInventorySection.tsx');const profile=read('components/profile/MyFoodsLibrary.tsx');
   assert.match(ui,/Add from My Foods/);assert.match(ui,/Manage My Foods/);assert.match(ui,/await putRemoteFoodLibrary\(JSON.stringify\(next\),remote.revision\)/);
   assert.doesNotMatch(ui,/Reusable food library|Foods with spare stock|Foods scheduled|<select\b|Save library<\/button>/);
   for(const name of ['Packaging disposal','Advanced details','Batch edit','Filter inventory status','Save to My Foods'])assert.ok(ui.includes(name));
   assert.match(profile,/Import browser library/);assert.match(profile,/Create kit/);assert.match(profile,/Save food/);assert.match(profile,/remote.revision/);
   assert.match(read('app/profile/layout.tsx'),/profile\/foods/);assert.match(read('components/ProfileDropdown.tsx'),/profile\/foods/);
  });
}

// my meals
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');
  const path=require('node:path');
  
  const root=path.resolve(testDirectory,'..');
  const source=rel=>fs.readFileSync(path.join(root,rel),'utf8');
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const model=load('lib/food-plan.ts');
  const inventory=load('lib/food-inventory.ts',{'./food-plan':model});
  void (load('lib/meal-planning.ts',{'./food-plan':model,'./food-inventory':inventory}));
  

  test('profile library, itinerary, trip planner and account persistence share existing recipe data',()=>{
   assert.match(source('app/profile/layout.tsx'),/\/profile\/meals/);
   assert.match(source('components/builder/MealPlanningSection.tsx'),/Save to My Meals/);
   assert.doesNotMatch(source('components/builder/MealPlanningSection.tsx'),/Reusable meal templates/);
   assert.match(source('components/builder/TripPlanner/ConsumableEventDialog.tsx'),/recipeId/);
   assert.match(source('lib/trip-planner-actions.ts'),/applyMealRecipe\(plan,recipe,dayId/);
   assert.match(source('lib/trip-planner-actions.ts'),/tx\.mealTemplateRecord\.findUnique/);
   assert.match(source('lib/meal-template-actions.ts'),/mutateAccountMeals/);
   assert.match(source('components/profile/MyMealsLibrary.tsx'),/importMyMeals/);
  });

  // Test account mutations without a live Postgres connection.

}





