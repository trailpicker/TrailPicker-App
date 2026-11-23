const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function load(file,deps={}){
 const out=ts.transpileModule(read(file),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},reportDiagnostics:true});
 assert.deepEqual(out.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error)??[],[]);
 const mod={exports:{}};
 new Function('require','module','exports',out.outputText)(name=>{
  if(Object.hasOwn(deps,name))return deps[name];throw Error('Unknown dependency '+name+' in '+file);
 },mod,mod.exports);
 return mod.exports;
}
const estimate=load('lib/food-planning-estimate.ts');
const model=load('lib/food-plan.ts',{'./food-planning-estimate':estimate});
const inventory=load('lib/food-inventory.ts',{'./food-plan':model});
const meals=load('lib/meal-planning.ts',{'./food-plan':model,'./food-inventory':inventory});
let id=0;const uid=()=>`id${++id}`;
const rice={id:'rice',name:'Rice',unitType:'g',gramsPerUnit:1,startingUnits:500,countInPack:true,packageGrams:10};
const oatmeal={id:'oats',name:'Oatmeal',unitType:'packet',gramsPerUnit:75,startingUnits:4,countInPack:true};
const coffee={id:'coffee',name:'Coffee',unitType:'packet',gramsPerUnit:10,startingUnits:4,countInPack:true};
const base=()=>({...model.emptyFoodPlan(),foods:[{...rice},{...oatmeal},{...coffee}],settings:{...model.DEFAULT_FOOD_SETTINGS,startingFuelGrams:500}});
const days=['d1','d2','d3'];
const stop=[{id:'r2',kind:'resupply',dayId:'d2'}];
function withMeal(plan,dayId,slot,items){
 let p=meals.addMealEvent(plan,dayId,slot,uid);
 const event=p.mealEvents.at(-1);
 for(const [foodId,units] of items)p=meals.addMealIngredient(p,event.id,foodId,units,uid);
 return {plan:p,event};
}
function ricePlan(){
 let p=base();
 for(const [i,quantity] of [100,150,100].entries())p=withMeal(p,days[i],'dinner',[['rice',quantity]]).plan;
 return p;
}
test('fresh-start model only schedules inventory-linked grouped meals',()=>{
 const plan=ricePlan();assert.equal(plan.mealEvents.length,3);
 assert.equal(model.scheduledMeals(plan).length,3);
 assert.ok(plan.meals.every(m=>plan.mealEvents.some(e=>e.id===m.eventId)));
 assert.equal(model.validateFoodPlan(plan,days,[]).meals.length,3);
});
test('rice example schedules 350 g and leaves 150 g unassigned',()=>{
 const p=ricePlan(),b=meals.mealBalances(p).find(x=>x.foodId==='rice');
 assert.deepEqual(b,{foodId:'rice',available:500,scheduled:350,unassigned:150,shortfall:0});
 assert.equal(inventory.foodInventoryBalances(p).find(x=>x.foodId==='rice').unassigned,150);
});
test('300 g Day 2 rice is exactly the 500 g supply; 301 g triggers immediate shortage',()=>{
 const p=ricePlan();const second=p.meals[1];
 const exact={...p,meals:p.meals.map(m=>m.id===second.id?{...m,units:300}:m)};
 assert.equal(meals.mealBalances(exact).find(x=>x.foodId==='rice').shortfall,0);
 assert.deepEqual(meals.mealShortages(exact,days,[]),[]);
 const tooMuch={...exact,meals:exact.meals.map(m=>m.id===second.id?{...m,units:301}:m)};
 assert.equal(meals.mealBalances(tooMuch).find(x=>x.foodId==='rice').shortfall,1);
 assert.equal(meals.mealShortages(tooMuch,days,[]).length,1);
});
test('partial 75 g bulk serving is legal and does not alter packed starting quantity',()=>{
 const p=withMeal(base(),'d1','lunch',[['rice',75]]).plan;
 assert.equal(p.foods[0].startingUnits,500);
 assert.equal(meals.mealBalances(p)[0].unassigned,425);
 assert.equal(model.validateFoodPlan(p,days,[]).meals[0].units,75);
});
test('one meal event contains multiple foods with independent allocation',()=>{
 const p=withMeal(base(),'d1','breakfast',[['oats',1],['coffee',1]]).plan;
 assert.equal(p.mealEvents.length,1);assert.equal(p.meals.length,2);
 assert.equal(meals.mealBalances(p).find(b=>b.foodId==='oats').unassigned,3);
 assert.equal(meals.mealBalances(p).find(b=>b.foodId==='coffee').unassigned,3);
});
test('resupply arriving Day 2 does not cover a Day 1 meal',()=>{
 const p=base();p.foods[0].startingUnits=0;p.resupplies=[{id:'res',foodId:'rice',waypointId:'r2',units:500,fuelGrams:0}];
 const early=withMeal(p,'d1','dinner',[['rice',100]]).plan;
 assert.equal(meals.mealBalances(early)[0].shortfall,0);
 assert.equal(meals.mealShortages(early,days,stop)[0].cause,'before-resupply');
 const late=meals.moveMealEvent(early,early.mealEvents[0].id,'d2');
 assert.equal(meals.mealShortages(late,days,stop).length,0);
});
test('copy day regenerates event and ingredient IDs and retains inventory references',()=>{
 const p=withMeal(base(),'d1','breakfast',[['oats',1],['coffee',1]]).plan;
 const copy=meals.copyMealEvents(p,'d1',['d2','d3'],uid);
 assert.equal(copy.mealEvents.length,3);assert.equal(copy.meals.length,6);
 assert.equal(new Set(copy.mealEvents.map(e=>e.id)).size,3);
 assert.equal(new Set(copy.meals.map(m=>m.id)).size,6);
 assert.deepEqual(new Set(copy.meals.map(m=>m.foodId)),new Set(['oats','coffee']));
 assert.equal(copy.foods.length,3);
});
test('moving a meal keeps event and ingredient day and slot synchronized',()=>{
 const p=withMeal(base(),'d1','lunch',[['oats',1]]).plan;
 const moved=meals.moveMealEvent(p,p.mealEvents[0].id,'d3');
 const dinner=meals.updateMealEvent(moved,p.mealEvents[0].id,{slot:'dinner'});
 assert.equal(dinner.mealEvents[0].dayId,'d3');
 assert.equal(dinner.meals[0].dayId,'d3');assert.equal(dinner.meals[0].slot,'dinner');
 assert.equal(model.validateFoodPlan(dinner,days,[]).meals.length,1);
});
test('repeat every day refreshes its copies without adding duplicate meals',()=>{
 const p=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
 const repeat=meals.repeatMealEveryDay(p,p.mealEvents[0].id,days,uid);
 assert.equal(repeat.mealEvents.length,3);assert.equal(repeat.meals.length,3);
 const rerun=meals.repeatMealEveryDay(repeat,p.mealEvents[0].id,days,uid);
 assert.equal(rerun.mealEvents.length,3);assert.equal(rerun.meals.length,3);
 const update={...rerun,meals:rerun.meals.map(m=>m.eventId===p.mealEvents[0].id?{...m,units:2}:m)};
 const ref=meals.repeatMealEveryDay(update,p.mealEvents[0].id,days,uid);
 assert.deepEqual(ref.meals.map(m=>m.units),[2,2,2]);
});
test('duplicating alternatives only changes menu selection, not food inventory',()=>{
 const p=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
 const alt=meals.duplicateScenario(p,'Hot breakfast',uid);
 assert.equal(alt.foods.length,p.foods.length);
 assert.equal(model.scheduledMeals(alt).length,1);
 assert.equal(alt.mealEvents.length,2);
 const changed={...alt,meals:alt.meals.map(m=>m.eventId!==p.mealEvents[0].id?{...m,units:3}:m)};
 assert.equal(meals.mealBalances(changed).find(b=>b.foodId==='oats').scheduled,3);
 const selectedOriginal={...changed,activeMealScenarioId:'default'};
 assert.equal(meals.mealBalances(selectedOriginal).find(b=>b.foodId==='oats').scheduled,1);
 assert.equal(model.projectFoodPlan(selectedOriginal,days,[],0,0).days[0].foodConsumedGrams,75);
 assert.equal(model.projectFoodPlan(changed,days,[],0,0).days[0].foodConsumedGrams,225);
});
test('deleting an alternative preserves the original menu',()=>{
 const p=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
 const alt=meals.duplicateScenario(p,'Alt',uid);
 const back=meals.removeScenario(alt,alt.activeMealScenarioId);
 assert.equal(back.mealEvents.length,1);assert.equal(back.meals.length,1);
 assert.equal(back.activeMealScenarioId,'default');
 assert.throws(()=>meals.removeScenario(back,'default'));
});
test('heated multi-ingredient meal consumes one fuel heating session, not two',()=>{
 let p=withMeal(base(),'d1','dinner',[['oats',1],['coffee',1]]).plan;
 p=meals.updateMealEvent(p,p.mealEvents[0].id,{heated:true});
 assert.equal(model.projectFoodPlan(p,days,[],0,0).fuelNeededGrams,12);
 assert.equal(model.projectFoodPlan(p,days,[],0,0).days[0].heated,1);
});
test('inventory safe-delete and restore retains grouped ingredient link',()=>{
 const p=withMeal(base(),'d1','dinner',[['oats',1],['rice',100]]).plan;
 const archive=inventory.archiveFoods(p,new Set(['rice']),'2026-11-18T12:00:00Z');
 assert.equal(archive.meals.length,1);
 const saved=model.validateFoodPlan(archive,days,[]);
 const loaded=model.readFoodPlan({phase7:JSON.parse(JSON.stringify(saved))});
 assert.equal(loaded.foodTrash[0].meals[0].eventId,p.mealEvents[0].id);
 const restore=inventory.restoreArchivedFood(loaded,'rice',new Set(days),new Set(),uid);
 assert.equal(restore.restoredMeals,1);
 assert.equal(restore.plan.meals.length,2);
 assert.equal(model.validateFoodPlan(restore.plan,days,[]).meals.length,2);
});
test('food trash restoration skips ingredients whose parent meal has moved',()=>{
 const p=withMeal(base(),'d1','dinner',[['oats',1],['rice',100]]).plan;
 const removed=inventory.archiveFoods(p,new Set(['rice']),'2026-11-18T12:00:00Z');
 const moved=meals.moveMealEvent(removed,p.mealEvents[0].id,'d2');
 const restored=inventory.restoreArchivedFood(moved,'rice',new Set(days),new Set(),uid);
 assert.equal(restored.restoredMeals,0);
 assert.equal(restored.skippedMeals,1);
 assert.equal(model.validateFoodPlan(restored.plan,days,[]).meals.length,1);
});
test('strict save rejects old ungrouped meals rather than converting them',()=>{
 const p=base();p.meals=[{id:'old',dayId:'d1',slot:'lunch',foodId:'rice',units:100}];
 assert.throws(()=>model.validateFoodPlan(p,days,[]),/Invalid meal/);
 const loaded=model.readFoodPlan({phase7:p});
 assert.equal(loaded.meals.length,0);
});
test('strict save rejects orphaned ingredient and mismatched day or slot',()=>{
 const p=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
 const invalid={...p,meals:p.meals.map(m=>({...m,eventId:'missing'}))};
 assert.throws(()=>model.validateFoodPlan(invalid,days,[]));
 assert.throws(()=>model.validateFoodPlan({...p,meals:p.meals.map(m=>({...m,dayId:'d2'}))},days,[]));
});
test('meal recipe uses food names/units but applying it allocates only inventory IDs',()=>{
 const p=withMeal(base(),'d1','breakfast',[['oats',1],['coffee',1]]).plan;
 const recipe=meals.recipeFromEvent(p,p.mealEvents[0].id,uid);
 const recipient=base();recipient.foods=recipient.foods.filter(f=>f.id!=='coffee');
 const applied=meals.applyMealRecipe(recipient,recipe,'d2',uid);
 assert.deepEqual(applied.createdFoods,['Coffee']);
 assert.equal(applied.plan.foods.find(f=>f.name==='Coffee').startingUnits,0);
 assert.equal(applied.plan.meals.length,2);
 assert.ok(applied.plan.meals.every(m=>applied.plan.foods.some(f=>f.id===m.foodId)));
 assert.equal(meals.mealShortages(applied.plan,days,[]).some(s=>s.foodId===applied.plan.foods.find(f=>f.name==='Coffee').id),true);
});
test('template validation rejects corrupt oversized quantities and duplicate IDs',()=>{
 const p=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
 const recipe=meals.recipeFromEvent(p,p.mealEvents[0].id,uid);
 assert.equal(meals.validateMealLibrary({version:1,recipes:[recipe]}).recipes.length,1);
 assert.throws(()=>meals.validateMealLibrary({version:1,recipes:[recipe,{...recipe}]}),/Duplicate/);
 assert.throws(()=>meals.validateMealLibrary({version:1,recipes:[{...recipe,ingredients:[{...recipe.ingredients[0],units:Infinity}]}]}));
});
test('preparation requirements warn when equipment is missing, not otherwise',()=>{
 assert.equal(meals.prepWarnings(['stove','pot'],[]).length,2);
 assert.deepEqual(meals.prepWarnings(['stove','pot'],[{name:'MSR stove',category:'cooking'},{name:'Titanium Pot',category:'cookware'}]),[]);
});
test('day windows and flexible second breakfast persist through strict validation',()=>{
 let p=withMeal(base(),'d1','breakfast',[['oats',1]]).plan;
 p=meals.addMealEvent(p,'d1','breakfast',uid);
 p=meals.updateMealEvent(p,p.mealEvents.at(-1).id,{label:'Second breakfast'});
 p.mealDayWindows=[{dayId:'d1',firstSlot:'lunch',lastSlot:'snacks',overnight:false}];
 assert.equal(model.validateFoodPlan(p,days,[]).mealEvents[1].label,'Second breakfast');
 assert.equal(model.validateFoodPlan(p,days,[]).mealDayWindows[0].firstSlot,'lunch');
});
test('UI is a distinct module, keeps inventory and meal titles outside cards, has drag-and-drop',()=>{
 const ui=read('components/builder/MealPlanningSection.tsx');
 assert.match(ui,/Meal planning/);
 assert.match(ui,/onDragStart/);
 assert.match(ui,/onDrop/);
 assert.match(ui,/Quick add missing food/);
 assert.doesNotMatch(ui,/legacySlot|Previous meal:/);
 assert.match(read('components/builder/FoodConsumablesPlanner.tsx'),/MealPlanningSection/);
});
