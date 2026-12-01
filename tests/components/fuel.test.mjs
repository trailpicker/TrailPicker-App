// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// Fuel settings and itinerary daily planning
{
 const require=suiteRequire;
 const {test}=require('node:test');const assert=require('node:assert/strict');
 const {loadSource}=require('./helpers/load-source.cjs');
 const jsx=(type,props)=>({type,props:props??{}});
 const mocks={react:{useState:v=>[v,()=>{}]},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/components/ui/FormSelect':{default:'FormSelect'},'lucide-react':new Proxy({}, {get:(_,name)=>String(name)}),'@/components/builder/TripPlanner/StopSelectPicker':{default:'StopSelectPicker'}};
 const fuel=()=>({version:1,mode:'supplies',countContentsInPack:true,reserveGrams:0,supplies:[{id:'s',name:'Recorded supply',fuelType:'other',containerType:'other',startingGrams:100,capacityGrams:null,tareGrams:null,countContainerInPack:false}],days:[{dayId:'d1',gramsUsed:20},{dayId:'d2',gramsUsed:null}],forecastSettings:{uncertaintyPercent:15,days:[{dayId:'d1',ambientC:4,notes:'old note'}]}});
 const all=n=>Array.isArray(n)?n.flatMap(all):n&&typeof n==='object'&&n.props?[n,...all(n.props.children)]:[];
 const text=n=>JSON.stringify(n);
 const ids=['d1','d2'];
 const createReport=loadSource('lib/consumables-report.ts').createConsumablesReport;
 function daily(p,dayId='d1',blocked=false,filter='all'){
  const changes=[];const plan={foods:[],meals:[],fuelPlan:p};const report=createReport(plan,ids,[],{baseGrams:0,consumableGrams:0,lines:[]});
  let slot=0;const state=[];const local={...mocks,react:{useState(v){const i=slot++;if(!(i in state))state[i]=v;return [state[i],next=>state[i]=typeof next==='function'?next(state[i]):next];}}};
  const Daily=loadSource('components/builder/TripPlanner/DailyResourceSummary.tsx',local).default;
  const render=()=>{slot=0;return Daily({dayId,dayNumber:ids.indexOf(dayId)+1,plan,report,hikingDay:undefined,people:1,rateLpkm:0.6,filter,blocked,onChange:fn=>changes.push(fn(plan))});};let tree=render();
  const open=all(tree).find(n=>n.props['aria-label']===`Edit day ${ids.indexOf(dayId)+1} fuel consumption`);if(open&&!blocked){open.props.onClick();tree=render();}
  return {tree,changes,find:fn=>all(tree).find(fn),report};
 }
 test('legacy daily fuel values remain read-only and shared ledger is unchanged during render',()=>{
  const p=fuel(),snapshot=structuredClone(p),m=daily(p);assert.equal(m.find(n=>n.props['aria-label']==='Day 1 planned fuel use (g)'),undefined);assert.match(text(m.tree),/Existing daily total/);assert.match(text(m.tree),/20 g/);
  assert.equal(m.report.dayBalances('d1').start.fuel.recorded,100);assert.equal(m.report.dayBalances('d1').end.fuel.recorded,80);
  assert.deepEqual(p,snapshot);assert.deepEqual(m.changes,[]);assert.doesNotMatch(text(m.tree),/Default estimate uncertainty|Extra-demand forecast/);
  const blank=daily(p,'d2');assert.match(text(blank.tree),/Unknown/);assert.equal(daily(p,'d1',true).find(n=>n.props['aria-label']==='Edit day 1 fuel consumption'),undefined);
 });
 
 test('event-driven fuel days show the ledger total with no parallel editable quantity',()=>{
  const p=fuel();p.days[0].gramsUsed=null;p.events=[{id:'e',dayId:'d1',order:1,kind:'consume',supplyId:'s',grams:10}];const m=daily(p);assert.equal(m.find(n=>n.props['aria-label']==='Day 1 planned fuel use (g)'),undefined);assert.match(text(m.tree),/10 g/);assert.match(text(m.tree),/Additional use/);assert.equal(m.report.dayBalances('d1').end.fuel.recorded,90);
  const next=daily(p,'d2');assert.equal(next.find(n=>n.props['aria-label']==='Day 2 planned fuel use (g)'),undefined);assert.match(text(next.tree),/Unknown/);assert.deepEqual(next.changes,[]);
  const filtered=daily(p,'d1',false,'water');assert.match(text(filtered.tree),/Starting supplies/);assert.doesNotMatch(text(filtered.tree),/Daily consumption|planned fuel use/);
 });
}

// fuel meals split
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  const {loadSource}=require('./helpers/load-source.cjs');

  const jsx=(type,props)=>({type,props:props??{}});
  const icon=()=>null;
  const row={mealEventId:'m',label:'Breakfast',slot:'breakfast',dayId:'d',serves:1,estimatedGrams:null,scheduledGrams:0,fulfilledGrams:0,missingGrams:null,estimatedMinGrams:null,waterPrepLiters:null,warnings:[]};
  function mount(){
   const fuel={version:1,mode:'supplies',reserveGrams:0,countContentsInPack:true,supplies:[],days:[{dayId:'d',gramsUsed:null}],stoves:[{id:'s',name:'Stove',compatibleFuelTypes:[],notes:'saved note'},{id:'s2',name:'Other stove',compatibleFuelTypes:[],notes:'other note'}],mealBudgets:[{mealEventId:'m',manualGrams:null}],events:[]};
   const changes=[];
   const {default:Meals,CookingEquipmentSection:Equipment}=loadSource('components/builder/FuelMealsSection.tsx',{
    'react':{useState:v=>[v,()=>{}]},
    'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/components/ui/FormSelect':{default:'FormSelect'},'lucide-react':{AlertTriangle:icon,ChevronDown:icon,CookingPot:icon,Link2:icon,Plus:icon,Trash2:icon},
    '@/lib/fuel-builder-links':{fuelGearKind:()=>null},
    '@/lib/fuel-meals':{projectFuelMeals:()=>({rows:[row,{...row,mealEventId:'m2',label:'Other meal'}],totalEstimatedKnownGrams:0,totalScheduledKnownGrams:0,unassignedFuelEventIds:[],warnings:[]}),assessStoveGear:()=>[],scheduleMealFuel:()=>fuel},
   });
   const tree=Meals({mealEventId:'m',fuel,foodPlan:{},days:[{id:'d'}],gear:[],onChange:next=>changes.push(next)});
   const renderEquipment=()=>Equipment({focusId:'s',fuel,gear:[],onChange:next=>changes.push(next)});
   return {tree,renderEquipment,fuel,changes};
  }
  function walk(n){if(Array.isArray(n))return n.flatMap(walk);if(n&&typeof n==='object'&&n.props)return [n,...walk(n.props.children)];return [];}

  test('equipment and meal settings stay in separate panels, with unchanged update paths',()=>{
   const {tree:meals,renderEquipment,fuel,changes}=mount();const before=structuredClone(fuel);
   const equipment=renderEquipment();assert.equal(walk(equipment).some(n=>n.type==='button'&&typeof n.props['aria-expanded']==='boolean'),false);
   assert.match(JSON.stringify(equipment),/Documented assumptions \/ notes/);assert.doesNotMatch(JSON.stringify(equipment),/Manual fuel estimate/);
   assert.equal(walk(meals).filter(n=>n.type==='label'&&Array.isArray(n.props.children)&&n.props.children[0]==='Manual fuel estimate (g, overrides rate)').length,1);
   assert.doesNotMatch(JSON.stringify(equipment),/other note/);
   assert.match(JSON.stringify(meals),/Manual fuel estimate/);assert.doesNotMatch(JSON.stringify(meals),/Verified compatible fuel types/);
   walk(equipment).find(n=>n.type==='input'&&n.props.value==='saved note').props.onChange({target:{value:'edited note'}});
   const manual=walk(meals).find(n=>n.type==='label'&&Array.isArray(n.props.children)&&n.props.children[0]==='Manual fuel estimate (g, overrides rate)');
   manual.props.children[1].props.onChange({target:{value:'0'}});
   assert.deepEqual(changes[0],{...fuel,stoves:[{...fuel.stoves[0],notes:'edited note'},fuel.stoves[1]]});
   assert.deepEqual(changes[1],{...fuel,mealBudgets:[{mealEventId:'m',manualGrams:0}]});assert.deepEqual(fuel,before);
  });
}


// The combined card keeps starting balances independent of the resource filter.
{
 const require=suiteRequire;
 const {test}=require('node:test');const assert=require('node:assert/strict');
 const {loadSource}=require('./helpers/load-source.cjs');
 const jsx=(type,props)=>({type,props:props??{}});
 const mocks={react:{useState:v=>[v,()=>{}]},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/components/ui/FormSelect':{default:'FormSelect'},'lucide-react':new Proxy({}, {get:(_,name)=>String(name)})};
 const createReport=loadSource('lib/consumables-report.ts').createConsumablesReport;
 const expand=n=>Array.isArray(n)?n.map(expand):n&&typeof n==='object'&&n.props?typeof n.type==='function'?expand(n.type(n.props)):{...n,props:{...n.props,children:expand(n.props.children)}}:n;
 const walk=n=>Array.isArray(n)?n.flatMap(walk):n&&typeof n==='object'&&n.props?[n,...walk(n.props.children)]:[];
 const visible=n=>Array.isArray(n)?n.map(visible).join(' '):n&&typeof n==='object'&&n.props?(n.props.className??'').split(' ').includes('sr-only')?'':visible(n.props.children):typeof n==='string'||typeof n==='number'?String(n):'';
 const plan=()=>({foods:[{id:'unknown-food',name:'Food',gramsPerUnit:null,startingUnits:1,countInPack:true}],meals:[],water:{startingLiters:2,countInPack:true,reserveLiters:0,containers:[{id:'b',name:'Bottle',kind:'clean',capacityL:2,startingLiters:2}],events:[{id:'w',dayId:'d1',position:1,kind:'consume',containerId:'b',liters:.5}]},fuelPlan:{version:1,mode:'supplies',countContentsInPack:true,reserveGrams:0,supplies:[{id:'f',name:'Supply',fuelType:'other',containerType:'other',startingGrams:0,capacityGrams:null,tareGrams:null,countContainerInPack:false}],days:[{dayId:'d1',gramsUsed:null}],events:[]}});
 function mount(p=plan(),filter='all',hikingDay={id:'d1',durationMinutes:360,source:'route'},blocked=false){
  const report=createReport(p,['d1'],[],{baseGrams:0,consumableGrams:0,lines:[]},{days:[{id:'d1',date:new Date('2026-12-01'),distanceKm:hikingDay?.durationMinutes==null?null:hikingDay.durationMinutes/60}],people:1,logistics:{phase6:{settings:{rateLpkm:1}}}});const changes=[];
  let slot=0;const state=[];const local={...mocks,react:{useState(v){const i=slot++;if(!(i in state))state[i]=v;return [state[i],next=>state[i]=typeof next==='function'?next(state[i]):next];}}};const Daily=loadSource('components/builder/TripPlanner/DailyResourceSummary.tsx',local).default;
  const render=()=>{slot=0;return expand(Daily({dayId:'d1',dayNumber:1,plan:p,report,hikingDay,people:1,rateLpkm:1,filter,blocked,onChange:fn=>changes.push(fn(p))}));};let tree=render();
  return {tree,changes,report,nodes:walk(tree),text:visible(tree),openFuel(){walk(tree).find(n=>n.props['aria-label']==='Edit day 1 fuel consumption')?.props.onClick();tree=render();return walk(tree);}};
 }
 test('one compact daily card contains starting balances, water and fuel',()=>{
  const p=plan(),before=structuredClone(p),m=mount(p);
  assert.equal(m.nodes.filter(n=>n.type==='section').length,1);
  assert.deepEqual(m.nodes.filter(n=>n.type==='h4').map(n=>visible(n).trim()),['Starting supplies','Planned daily use']);
  assert.match(m.text,/Food\s+Unknown\s+Water\s+2 L\s+Fuel\s+0 g/);
  assert.match(m.text,/Estimated drinking\s+6 L/);
  assert.match(m.text,/6\.5 L\s+Partial forecast/);
  assert.doesNotMatch(m.text,/Planned\s+0\.5 L/);assert.ok(!m.nodes.some(n=>n.props.role==='progressbar'));
  assert.doesNotMatch(m.text,/planned ledger|Daily total|Blank = unknown|Estimate only|Recorded fulfilled use/);
  assert.deepEqual(p,before);assert.deepEqual(m.changes,[]);
  assert.equal(m.report.dayBalances('d1').end.water.recorded,0);
 });
 test('category filters keep starting supplies while showing only the matching consumption rows',()=>{
  for(const filter of ['all','water','fuel','food','resupply','other']){
   const m=mount(plan(),filter);assert.match(m.text,/Starting supplies/);
   assert.equal(m.nodes.some(n=>n.props['aria-label']==='Day 1 fuel plan'),['all','fuel'].includes(filter));assert.equal(m.nodes.some(n=>n.props['aria-label']==='Edit day 1 fuel consumption'),false);
   assert.equal(m.text.includes('Estimated'),['all','water'].includes(filter));
   assert.equal(m.text.includes('Daily consumption'),false);
  }
  const none=mount({foods:[],meals:[]});assert.match(none.text,/Starting supplies/);assert.doesNotMatch(none.text,/Daily consumption/);
 });
 test('event-driven fuel summary preserves unknown vs explicit zero and is read-only',()=>{
  const p=plan(),m=mount(p);assert.match(m.text,/No fuel-use events planned\s+Unknown/);assert.equal(m.nodes.some(n=>n.props['aria-label']==='Edit day 1 fuel consumption'),false);
  const q=structuredClone(p);q.fuelPlan.events=[{id:'f0',dayId:'d1',order:1,kind:'consume',supplyId:'auto',grams:0}];const zero=mount(q);assert.match(zero.text,/From planned events\s+0 g/);assert.deepEqual(zero.changes,[]);assert.deepEqual(mount(p,'all',undefined,true).changes,[]);
 });
 test('water comparison preserves partial and unknown estimates without turning them into zero',()=>{
  assert.match(mount(plan(),'water',{id:'d1',durationMinutes:360,source:'partial-route'}).text,/Possible water shortage|Water shortage|Water balance uncertain/);
  assert.match(mount(plan(),'water',{id:'d1',durationMinutes:null,source:'unknown'}).text,/Estimated drinking\s+Unknown/);
 });
 test('daily cards no longer repeat trip-wide reserve settings',()=>{const m=mount();assert.doesNotMatch(m.text,/Minimum clean-water reserve|Minimum fuel reserve/);});
 test('automatic and manual water use show the projected shortage',()=>{
  const p=plan();p.water.events[0].liters=3;const m=mount(p);assert.match(m.text,/Possible water shortage/);const details=m.nodes.find(n=>n.type==='details');assert.ok(details);assert.ok(!details.props.open);assert.match(visible(details),/Why is this uncertain/);assert.equal(m.report.dayBalances('d1').end.water.recorded,0);
 });
 test('meal preparation water remains reference only until a manual cooking event is added',()=>{
  const p=plan();p.mealEvents=[{id:'m',dayId:'d1',slot:'dinner',label:'Dinner',notes:'',audience:'person',serves:1,heated:true,requirements:['water'],scenarioId:'default',waterLiters:.3}];
  const before=structuredClone(p),m=mount(p);
  assert.doesNotMatch(m.text,/Cooking\s+0\.3 L/);assert.ok(!m.nodes.some(n=>n.type==='button'&&visible(n)==='Schedule missing meal water'));
  assert.ok(m.report.sources.waterPlan.events.every(e=>e.automatic?.kind!=='cooking'));
  assert.deepEqual(p,before);assert.deepEqual(m.changes,[]);
 });

}





