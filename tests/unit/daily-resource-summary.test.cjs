const test=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {waterConsumptionByDay,mealFuelByDay}=loadSource('lib/daily-resource-summary.ts');
const {projectWaterPlan}=loadSource('lib/water-system.ts');
const {projectFuelMeals}=loadSource('lib/fuel-meals.ts');
const {emptyFoodPlan}=loadSource('lib/food-plan.ts');
const {reservedOrders}=loadSource('lib/itinerary-consumables.ts');
const meal=(id,dayId,heated=true)=>({id,dayId,slot:'breakfast',label:id,notes:'',audience:'person',serves:1,heated,requirements:heated?['stove']:['no-cook'],scenarioId:'default'});
const fuel=()=>({mode:'supplies',version:1,supplies:[{id:'s',name:'Supply',fuelType:'other',containerType:'other',startingGrams:100,capacityGrams:null,tareGrams:null,countContainerInPack:false}],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:null}],reserveGrams:0,countContentsInPack:true,events:[],mealBudgets:[{mealEventId:'m1',manualGrams:10}]});
const jsx=(type,props)=>({type,props:props??{}});
const mocks={react:{useState:v=>[v,()=>{}]},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/components/ui/FormSelect':{default:'FormSelect'},'lucide-react':new Proxy({}, {get:(_,name)=>String(name)})};
const walk=n=>Array.isArray(n)?n.flatMap(walk):n&&typeof n==='object'&&n.props?[n,...walk(n.props.children)]:[];
const days=['d1','d2'];
test('daily water attribution uses fulfilled quantities, excludes refills and other days',()=>{
 const p=emptyFoodPlan();p.water={startingLiters:0,countInPack:true,reserveLiters:0,containers:[{id:'c',name:'C',capacityL:2,startingLiters:1,kind:'clean'}],events:[{id:'a',dayId:'d1',position:1,kind:'consume',containerId:'c',liters:.4,participantId:'p1'},{id:'b',dayId:'d1',position:2,kind:'consume',containerId:'c',liters:1},{id:'c',dayId:'d2',position:1,kind:'refill',containerId:'c',liters:.5}]};
 const projection=projectWaterPlan(p.water,days);const snapshot=structuredClone(p);assert.deepEqual(waterConsumptionByDay(p,projection,'d1'),{eventCount:2,totalLiters:1,sharedLiters:.6,participants:[{participantId:'p1',liters:.4}]});assert.deepEqual(waterConsumptionByDay(p,projection,'d2'),{eventCount:1,totalLiters:0,sharedLiters:0,participants:[]});assert.deepEqual(p,snapshot);
});
test('daily meal estimate excludes cold meals with no budget and preserves partial quantities',()=>{
 const p=emptyFoodPlan();p.fuelPlan=fuel();p.mealEvents=[meal('m1','d1'),meal('m2','d1'),meal('cold','d1',false),meal('other','d2')];const report=projectFuelMeals(p,p.fuelPlan,days);assert.deepEqual(mealFuelByDay(p,report.rows,'d1'),{count:2,knownGrams:10,unknownCount:1});assert.deepEqual(mealFuelByDay(p,report.rows,'d2'),{count:1,knownGrams:0,unknownCount:1});assert.equal(p.fuelPlan.events.length,0);
});
test('meal editor schedules only selected meal at its valid stop without moving reserved pickup',()=>{
 const p=emptyFoodPlan();p.fuelPlan=fuel();p.mealEvents=[{...meal('m1','d1'),stopId:'camp'},meal('m2','d2')];p.resupplyPlan={version:1,events:[{id:'pickup',dayId:'d1',name:'Pickup',status:'planned',order:1,waypointId:'start',notes:'',fuelInventoryLinked:true,lines:[{category:'fuel',fuelOrder:10}]}]};const points=[{id:'start',dayId:'d1',kind:'start'},{id:'camp',dayId:'d1',kind:'camp'}];const snapshot=structuredClone(p);const changes=[];const Editor=loadSource('components/builder/FuelMealsSection.tsx',mocks).default;
 const mount=plan=>Editor({mealEventId:'m1',fuel:plan.fuelPlan,foodPlan:plan,days:days.map(id=>({id})),gear:[],points,onChange:f=>changes.push(f)});
 const button=tree=>walk(tree).find(n=>n.type==='button'&&JSON.stringify(n.props.children).includes('Schedule missing fuel'));
 const tree=mount(p);assert.equal(walk(tree).filter(n=>n.type==='input'&&n.props.placeholder==='Use stove rate').length,1);assert.equal(button(tree).props.disabled,false);button(tree).props.onClick();assert.equal(changes.length,1);const e=changes[0].events[0];assert.equal(e.mealEventId,'m1');assert.equal(e.waypointId,'camp');assert.equal(e.grams,10);assert.ok(e.order>reservedOrders(p.resupplyPlan,'fuel','d1')[0].order);assert.deepEqual(p,snapshot);assert.equal(button(mount({...p,fuelPlan:changes[0]})).props.disabled,true);
 const existing={...p,fuelPlan:{...p.fuelPlan,days:[{dayId:'d1',gramsUsed:0},{dayId:'d2',gramsUsed:null}]}};assert.equal(button(mount(existing)).props.disabled,true);
});




test('daily water warnings keep the three projection states distinct and omit a clean day',()=>{
 const {dailyWaterWarning}=loadSource('lib/daily-resource-summary.ts');
 const report=(amount,reasons=[])=>({route:[],sources:{water:{days:[{dayId:'d1',shortfallLiters:amount}]},waterUncertainty:new Map([['d1',reasons]])}});
 assert.equal(dailyWaterWarning(report(0),'d1'),null);
 assert.equal(dailyWaterWarning(report(.5),'d1').title,'Water shortage');
 const uncertain=dailyWaterWarning(report(.5,['Projected refills depend on unknown, assumed or seasonal source availability.','Unplaced water events count toward daily totals. The remaining-water projection assumes they occur at day end; actual balances may differ.']),'d1');
 assert.equal(uncertain.title,'Possible water shortage');assert.equal(uncertain.amount,.5);assert.deepEqual(uncertain.reasons.map(r=>r.title),['Uncertain refill availability','Unplaced water events']);assert.deepEqual(uncertain.locations,[]);
 const unknown=dailyWaterWarning(report(0,['One or more water receipts have unknown quantities.']),'d1');assert.equal(unknown.title,'Water balance uncertain');assert.equal(unknown.amount,null);
});
test('affected locations use actual consumption shortfalls, never guessed or private IDs',()=>{
 const {dailyWaterWarning}=loadSource('lib/daily-resource-summary.ts');
 const report={route:[{id:'a',name:'Trailhead'},{id:'b',name:'Creek'}],sources:{water:{days:[{dayId:'d1',shortfallLiters:.5}],eventBalances:[{id:'auto',dayId:'d1',kind:'consume',shortfallLiters:.5},{id:'free',dayId:'d1',kind:'consume',shortfallLiters:.1},{id:'other',dayId:'d2',kind:'consume',shortfallLiters:1}]},waterPlan:{events:[{id:'auto',afterWaypointId:'a',automatic:{destinationId:'b'}},{id:'free'},{id:'other',waypointId:'b'}]},waterUncertainty:new Map()}};
 const before=structuredClone(report);assert.deepEqual(dailyWaterWarning(report,'d1').locations,['Trailhead → Creek']);assert.deepEqual(report,before);
});
