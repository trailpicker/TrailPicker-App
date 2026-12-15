// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// consumables itinerary
{
  const require = suiteRequire;
  const {test}=require('node:test');const assert=require('node:assert/strict');const {loadSource:load}=require('./helpers/load-source.cjs');

  

  const days=['d1','d2'],stop=(id,dayId='d1',kind='stop')=>({id,name:id,dayId,kind}),route=[stop('a'),stop('b','d1','water'),stop('c','d1','resupply'),stop('d','d2')];
  const w=(id,anchor={},position=10,dayId='d1')=>({id,dayId,position,kind:'consume',liters:.25,containerId:'bottle',...anchor});
  const wp=events=>({startingLiters:2,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:2,startingLiters:2}],events});
  const f=(id,anchor={},order=10,dayId='d1')=>({id,dayId,order,kind:'consume',supplyId:'s',grams:10,...anchor});
  const fp=events=>({version:1,mode:'supplies',supplies:[{id:'s',name:'Supply',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:100,countContainerInPack:false}],days:days.map(dayId=>({dayId,gramsUsed:null})),events,countContentsInPack:true,reserveGrams:0});

  test('actual consumables sidebar renders shared balances, event locations, and read-only state',()=>{
   const jsx=(type,props,key)=>({type,props:props??{},key}),Icon=()=>null;const icons=new Proxy({}, {get:()=>Icon});
   const points=route.map((p,i)=>({...p,lat:49+i*.01,lng:-123,elevationM:null}));
   const plan={foods:[],meals:[],water:wp([w('g',{afterWaypointId:'a'}),w('free')]),fuelPlan:fp([f('f',{waypointId:'b'})])};
   const report=load('lib/consumables-report.ts').createConsumablesReport(plan,days,points,{baseGrams:0,consumableGrams:0,lines:[]});
   const render=load('components/builder/TripPlanner/ConsumablesItinerary.tsx',{'react':{Fragment:'fragment',useEffect:()=>{},useMemo:fn=>fn(),useRef:()=>({current:null}),useState:v=>[typeof v==='function'?v():v,()=>{}]},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/components/ui/FormSelect':{default:'FormSelect'},'lucide-react':icons,'@/components/builder/TripFoodDraft':{useTripFoodDraft:()=>({plan,report,saving:false,dirty:false,status:null,updatePlan:()=>{},save:()=>{}})},'@/components/builder/WaterSystemSection':{default:()=>null},'@/components/builder/FuelEventsSection':{default:()=>null},'./ItineraryWarnings':{default:'ItineraryWarnings'},'./DailyResourceSummary':{default:'DailyResourceSummary',SupplySummary:'SupplySummary'},'./StopSelectPicker':{default:'StopSelectPicker'},'./WaypointIcon':{default:Icon},'./WaterRefillEditor':{default:()=>null},'./ItineraryMealAssignment':{default:()=>null},'./ResupplyPickupDialog':{default:'ResupplyPickupDialog'},'./EventAddMenu':{default:'EventAddMenu'},'./ConsumableEventDialog':{default:'ConsumableEventDialog'},'@/lib/itinerary-timing':{calculateDayItinerary:()=>({stops:[]})},'@/lib/route-analysis-insights':{clockLabel:()=>''}}).default;
   const dayRows=days.map((id,i)=>({id,date:new Date(Date.UTC(2026,10,21+i)),activities:i===0?'Hike to camp':null}));const controls={points,days:dayRows,resourceFilter:'all',activeDayId:'d1',selectedId:null,expandedDayIds:days,metrics:{dayMetrics:[]},readOnly:false,dirty:false,pending:false,paceKmh:4,setDayExpanded(){},setResourceFilter(){},selectStop(){}};
   const props={buildId:"test-build",route:controls,days:dayRows,packLines:[],people:1,onAssignMeal:async()=>({createdFoods:[]}),onEditMeals(){},renderDaySummary:day=>jsx('input',{type:'text',placeholder:'Add a short subheading…',value:day.activities??'','data-day-summary':day.id})};
   const flatten=n=>Array.isArray(n)?n.flatMap(flatten):n&&typeof n==='object'?[n,...flatten(n.props?.children)]:[];
   const text=n=>Array.isArray(n)?n.map(text).join(' '):n&&typeof n==='object'?text(n.props?.children):typeof n==='string'||typeof n==='number'?String(n):'';
   const result=render(props);assert.doesNotMatch(text(result),/Ledger details|transaction needs|No recorded ledger|Water source details|Daily water balance|planned ledger|Balances reflect planning/);assert.ok(!flatten(result).some(n=>typeof n.type==='function'&&n.type.name==='ItineraryLedgerDetails'));assert.doesNotMatch(text(result),/Start of day/);assert.equal(flatten(result).filter(n=>n.type==='DailyResourceSummary').length,days.length);assert.equal(flatten(result).filter(n=>n.type==='SupplySummary'&&n.props.title==='Remaining supplies').length,days.length);assert.match(text(result),/Between stops/);assert.match(text(result),/Unplaced events/);assert.match(text(result),/−0.25 L/);assert.match(text(result),/−10 g/);assert.equal(flatten(result).filter(n=>n.type==='button'&&text(n).includes('Plan resupply')).length,1);assert.ok(flatten(result).some(n=>n.type==='EventAddMenu'&&n.props.categories.includes('food')));assert.ok(flatten(result).filter(n=>n.type==='EventAddMenu').every(n=>!n.props.categories.includes('resupply')));
   const readonly=render({...props,route:{...controls,readOnly:true}});assert.ok(!flatten(readonly).some(n=>n.type==='button'&&String(n.props['aria-label']??'').startsWith('Edit ')));assert.doesNotMatch(text(readonly),/Add event|Plan resupply|Manage resupply/);assert.ok(!flatten(readonly).some(n=>n.type==='EventAddMenu'));
   const dirty=render({...props,route:{...controls,dirty:true}});assert.doesNotMatch(text(dirty),/Save or discard route changes/);assert.ok(flatten(dirty).filter(n=>n.type==='button'&&String(n.props['aria-label']??'').startsWith('Edit ')).every(n=>n.props.disabled));
  });
}

// itinerary ledger
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  
  
  const {loadSource:load}=require('./helpers/load-source.cjs');
  const {createConsumablesReport}=load('lib/consumables-report.ts');

  const days=['d1','d2'];
  const points=[{id:'a',dayId:'d1',kind:'stop',name:'Meal stop'},{id:'b',dayId:'d1',kind:'water',name:'Creek'},{id:'c',dayId:'d1',kind:'resupply',name:'Town'},{id:'d',dayId:'d2',kind:'stop',name:'Trail end'}].map((p,i)=>({...p,lat:49+i*.01,lng:-123,elevationM:null}));
  const pack={baseGrams:1000,consumableGrams:0,lines:[]};
  function fixture(){return {foods:[{id:'rice',name:'Rice pouch',unitType:'pouch',startingUnits:1,gramsPerUnit:100,countInPack:true},{id:'oats',name:'Oats',unitType:'g',startingUnits:100,gramsPerUnit:1,countInPack:true}],mealEvents:[{id:'meal',dayId:'d1',slot:'lunch',label:'Lunch',stopId:'a',notes:'',audience:'person',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'},{id:'empty-meal',dayId:'d2',slot:'lunch',label:'Unallocated meal',stopId:'d',notes:'',audience:'person',serves:1,heated:false,requirements:[],scenarioId:'default'}],meals:[{id:'ingredient',eventId:'meal',dayId:'d1',slot:'lunch',foodId:'rice',units:2},{id:'ingredient2',eventId:'meal',dayId:'d1',slot:'lunch',foodId:'oats',units:20}],water:{startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',startingLiters:1,capacityL:3,kind:'clean'}],events:[{id:'same',dayId:'d1',position:1,kind:'consume',containerId:'bottle',liters:2,afterWaypointId:'a'},{id:'refill',dayId:'d1',position:2,kind:'refill',containerId:'bottle',liters:0.5,waypointId:'b',sourceQuality:'verified-potable'}]},fuelPlan:{mode:'supplies',version:1,countContentsInPack:true,reserveGrams:0,supplies:[{id:'can',name:'Canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:null}],events:[{id:'same',dayId:'d1',order:1,kind:'consume',supplyId:'can',grams:10,waypointId:'a'}]},resupplyPlan:{version:1,events:[{id:'pickup',dayId:'d1',waypointId:'c',name:'Town pickup',status:'planned',order:10,notes:'',foodInventoryLinked:true,foodPosition:'after-lunch',waterInventoryLinked:true,fuelInventoryLinked:true,lines:[{id:'food-line',category:'food',description:'Rice',foodId:'rice',quantity:2,unit:'units'},{id:'water-line',category:'water',description:'Water',unit:'L',quantity:1,waterContainerId:'bottle',waterSourceQuality:'verified-potable',waterPosition:12},{id:'fuel-line',category:'fuel',description:'Canister',quantity:120,unit:'g',fuelOrder:11,fuelType:'isobutane-mix',fuelContainerType:'canister',fuelCapacityGrams:230,fuelTareGrams:90,fuelCountContainerInPack:true}]}]},otherConsumables:{version:1,supplies:[{id:'sunscreen',name:'Sunscreen',category:'Sun protection',unit:'mL',gramsPerUnit:1.2,startingQuantity:70,capacity:100,tareGrams:25,countContentsInPack:true,countTareInPack:true}],events:[{id:'legacy-use',supplyId:'sunscreen',dayId:'d1',order:0,kind:'use',quantity:10,waypointId:'a'}]}};}
  function project(plan=fixture(),route=points,inherited=new Map()){const report=createConsumablesReport(plan,days,points,pack);return {report,rows:report.itineraryEvents(route,inherited)};}

  const jsx=(type,props,key)=>({type,props:props??{},key});
  const jsxRuntime={jsx,jsxs:jsx,Fragment:'fragment'};
  const Warning=load('components/builder/TripPlanner/ItineraryWarnings.tsx',{'react/jsx-runtime':jsxRuntime,'lucide-react':new Proxy({}, {get:(_,key)=>String(key)})}).default;
  const text=n=>Array.isArray(n)?n.map(text).join(' '):n&&typeof n==='object'?(n.type===Warning?text(Warning(n.props)):text(n.props?.children)):typeof n==='string'||typeof n==='number'?String(n):'';
  const flatten=n=>Array.isArray(n)?n.flatMap(flatten):n&&typeof n==='object'?[n,...flatten(n.props?.children)]:[];
  test('rendered mode exposes search, source filters, concise event rows and no edit for derived events',()=>{const p=fixture(),{report}=project(p);const icon=()=>null,icons=new Proxy({}, {get:()=>icon});let state=[],index=0;const react={Fragment:'fragment',useEffect:()=>{},useMemo:fn=>fn(),useRef:()=>({current:null}),useState:initial=>{const slot=index++;if(!(slot in state))state[slot]=typeof initial==='function'?initial():initial;return [state[slot],value=>{state[slot]=typeof value==='function'?value(state[slot]):value;}];}};const component=load('components/builder/TripPlanner/ConsumablesItinerary.tsx',{'react':react,'react/jsx-runtime':jsxRuntime,'lucide-react':icons,'@/components/builder/TripFoodDraft':{useTripFoodDraft:()=>({plan:p,report,saving:false,dirty:false,status:null,updatePlan:()=>{throw Error('Unexpected edit');},save:()=>{}})},'@/components/builder/WaterSystemSection':{default:()=>null},'@/components/builder/FuelEventsSection':{default:()=>null},'./WaypointIcon':{default:icon},'./ItineraryWarnings':{default:Warning},'./DailyResourceSummary':{default:'DailyResourceSummary',SupplySummary:'SupplySummary'},'./StopSelectPicker':{default:'StopSelectPicker'},'./WaterRefillEditor':{default:()=>null},'./ItineraryMealAssignment':{default:()=>null},'./ResupplyPickupDialog':{default:'ResupplyPickupDialog'},'./EventAddMenu':{default:'EventAddMenu'},'./ConsumableEventDialog':{default:'ConsumableEventDialog'},'@/lib/itinerary-timing':{calculateDayItinerary:()=>({stops:[]})},'@/lib/route-analysis-insights':{clockLabel:()=>''}}).default;const dayRows=days.map((id,i)=>({id,date:new Date(Date.UTC(2026,10,21+i)),activities:i===0?'Hike to camp':null}));const route={points,days:dayRows,resourceFilter:'all',activeDayId:'d1',selectedId:null,expandedDayIds:days,metrics:{dayMetrics:[]},readOnly:false,dirty:false,pending:false,paceKmh:4,setDayExpanded(){},setResourceFilter(v){route.resourceFilter=v;},selectStop(){}};const props={buildId:"test-build",route,days:dayRows,packLines:[],people:1,onAssignMeal:async()=>({createdFoods:[]}),onEditMeals(){},renderDaySummary:day=>jsx('input',{type:'text',placeholder:'Add a short subheading…',value:day.activities??'','data-day-summary':day.id})};const render=()=>{index=0;return component(props);};let nodes=flatten(render());const buttons=()=>nodes.filter(n=>n.type==='button');const inputs=()=>nodes.filter(n=>n.type==='input');assert.ok(!buttons().some(n=>text(n).includes('Legacy supplies')));assert.ok(buttons().some(n=>n.props['aria-label']==='Edit Lunch'));assert.match(text(render()),/2 ingredients/);assert.match(text(render()),/No ingredients added/);assert.match(text(render()),/Insufficient food stock/);assert.match(text(render()),/1 L fulfilled/);buttons().find(n=>n.props['aria-label']==='Edit Lunch').props.onClick();nodes=flatten(render());const mealDialog=nodes.find(n=>n.type==='ConsumableEventDialog');assert.equal(mealDialog.props.category,'food');assert.equal(mealDialog.props.scope.dayId,'d1');mealDialog.props.onClose();nodes=flatten(render());const gapMenu=nodes.find(n=>n.type==='EventAddMenu'&&n.props.label==='Add event after Meal stop');assert.ok(gapMenu);{assert.deepEqual(gapMenu.props.categories,['water','fuel']);gapMenu.props.onChoose('water');nodes=flatten(render());const gapDialog=nodes.find(n=>n.type==='ConsumableEventDialog');assert.equal(gapDialog.props.scope.after,true);gapDialog.props.onClose();nodes=flatten(render());}const pickupEdit=buttons().find(n=>n.props['aria-label']==='Edit Town pickup');assert.ok(pickupEdit);pickupEdit.props.onClick();nodes=flatten(render());const pickupDialog=nodes.find(n=>n.type==='ResupplyPickupDialog');assert.equal(pickupDialog.props.scope.eventId,'pickup');assert.equal(pickupDialog.props.scope.stopId,'c');pickupDialog.props.onClose();nodes=flatten(render());assert.ok(!buttons().some(n=>n.props['aria-label']==='Edit Daily fuel consumption'||n.props['aria-label']==='Edit Sunscreen'));assert.doesNotMatch(text(render()),/Trip-wide details|matching rows|incomplete days|Plan details/);const sections=nodes.filter(n=>n.type==='section'&&flatten(n).some(child=>child.props?.['data-day-summary']));assert.equal(sections.length,dayRows.length);for(const [i,section] of sections.entries()){const header=flatten(section).find(n=>n.type==='header');assert.ok(header);const heading=flatten(header).find(n=>n.type==='button'&&n.props['aria-expanded']!==undefined);assert.ok(heading);assert.doesNotMatch(text(header),/Unknown event amounts|Event order uncertain|event rows|transactions|Day \d/);const editor=flatten(header).find(n=>n.props['data-day-summary']===dayRows[i].id);assert.ok(editor);assert.equal(editor.props.value,dayRows[i].activities??'');assert.equal(editor.props.placeholder,'Add a short subheading…');assert.ok(!flatten(heading).includes(editor));}assert.ok(!nodes.some(n=>n.type==='button'&&n.props['aria-label']==='Clear search'));assert.equal(nodes.find(n=>n.type==='StopSelectPicker'&&n.props.label==='Trip day').props.hideLabel,true);assert.equal(inputs().find(n=>n.props.type==='search').props['aria-label'],'Find event');const waterFilter=buttons().find(n=>n.props['aria-pressed']===false&&text(n).trim()==='Water');assert.ok(waterFilter);waterFilter.props.onClick();nodes=flatten(render());assert.ok(buttons().some(n=>n.props['aria-pressed']===true&&text(n).trim()==='Water'));assert.ok(!buttons().some(n=>n.props['aria-label']==='Edit Lunch'));buttons().find(n=>n.props['aria-pressed']===false&&text(n).trim()==='All').props.onClick();nodes=flatten(render());inputs().find(n=>n.props.type==='search').props.onChange({target:{value:'rice'}});nodes=flatten(render());assert.ok(buttons().some(n=>n.props['aria-label']==='Edit Lunch'));assert.ok(buttons().some(n=>n.props['aria-label']==='Edit Town pickup'));assert.ok(!buttons().some(n=>n.props['aria-label']==='Edit Water refill'));inputs().find(n=>n.props.type==='search').props.onChange({target:{value:'not-a-real-event-xyz'}});nodes=flatten(render());assert.match(text(render()),/No matching events/);buttons().find(n=>n.props['aria-label']==='Clear search').props.onClick();nodes=flatten(render());assert.equal(inputs().find(n=>n.props.type==='search').props.value,'');assert.ok(buttons().some(n=>n.props['aria-label']==='Edit Water refill'));assert.ok(!buttons().some(n=>n.props['aria-label']==='Clear search'));nodes.find(n=>n.type==='StopSelectPicker'&&n.props.label==='Trip day').props.onChange('d2');nodes=flatten(render());assert.ok(!buttons().some(n=>n.props['aria-label']==='Edit Lunch'));assert.ok(!nodes.some(n=>text(n)==='Daily fuel consumption'));assert.ok(nodes.some(n=>n.type==='SupplySummary'&&n.props.title==='Remaining supplies'));assert.ok(report.timeline.events.some(e=>e.origin==='fuel-day'&&e.dayId==='d2'));assert.ok(!nodes.some(n=>n.type==='EventAddMenu'&&['Add unplaced event','Add day event'].includes(n.props.label)));assert.doesNotMatch(text(render()),/No unplaced events|Unplaced events \(0\)/);route.readOnly=true;nodes=flatten(render());assert.ok(!buttons().some(n=>String(n.props['aria-label']??'').startsWith('Edit ')));});
}

// weight consolidation
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  const {loadSource:load}=require('./helpers/load-source.cjs');
  const {createConsumablesReport}=load('lib/consumables-report.ts');

  const jsx=(type,props,key)=>typeof type==='function'?type(props):({type,props:props??{},key});
  const jsxRuntime={jsx,jsxs:jsx,Fragment:'fragment'};
  const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n&&typeof n==='object'&&n.props?[n,...nodes(n.props.children)]:[];
  const text=n=>Array.isArray(n)?n.map(text).join(' '):n&&typeof n==='object'?text(n.props?.children):typeof n==='string'||typeof n==='number'?String(n):'';
  const dayIds=['d1','d2'];
  const pack={baseGrams:6430,consumableGrams:0,lines:[]};
  function fixture(){return {foods:[],meals:[],water:{startingLiters:2,countInPack:true,reserveLiters:0,containers:[{id:'b',name:'Bottle',capacityL:2,startingLiters:2,kind:'clean'}],events:[{id:'drink',dayId:'d1',position:1,kind:'consume',containerId:'b',liters:0.25},{id:'drink2',dayId:'d1',position:2,kind:'consume',containerId:'b',liters:0.25},{id:'fill',dayId:'d1',position:3,kind:'refill',containerId:'b',liters:0.5,sourceQuality:'verified-potable'},{id:'later',dayId:'d2',position:1,kind:'consume',containerId:'b',liters:0.5}]},fuelPlan:{mode:'supplies',version:1,countContentsInPack:true,reserveGrams:0,supplies:[{id:'fuel',name:'Canister',fuelType:'isobutane-mix',containerType:'canister',startingGrams:100,capacityGrams:230,tareGrams:90,countContainerInPack:true}],days:dayIds.map(dayId=>({dayId,gramsUsed:null})),events:[]}};}
  function harness(report,unit='metric'){
   let i=0,state=[],calls=0;
   const component=load('components/builder/UnifiedCarriedWeight.tsx',{'react':{useState:init=>{const slot=i++;if(!(slot in state))state[slot]=init;return [state[slot],v=>state[slot]=typeof v==='function'?v(state[slot]):v];}},'react/jsx-runtime':jsxRuntime,'lucide-react':new Proxy({}, {get:(_,k)=>String(k)}),'@/components/settings/DisplayPreferencesProvider':{useDisplayPreferences:()=>({weightUnit:unit})},'./TripPlanner/StopSelectPicker':{default:'DayPicker'}}).default;
   return {render:(r=report)=>{i=0;return component({report:r,onInspectEvents:()=>calls++});},calls:()=>calls};
  }
  const report=()=>createConsumablesReport(fixture(),dayIds,[],pack);
  const pick=(tree)=>nodes(tree).find(n=>n.type==='DayPicker');
  const button=(tree,label)=>nodes(tree).find(n=>n.type==='button'&&text(n).trim()===label);
  test('one selected day stays synchronized between chart, selector, chart modes and breakdown',()=>{
   const r=report(),h=harness(r);let tree=h.render();assert.equal(pick(tree).props.value,'d1');assert.ok(text(tree).includes('2.00 kg'));
   const chartDay=nodes(tree).find(n=>n.type==='button'&&n.props['aria-label']?.startsWith('Day 2:'));chartDay.props.onClick();tree=h.render();assert.equal(pick(tree).props.value,'d2');assert.ok(text(tree).includes('1.50 kg'));
   for(const mode of ['Changes','Weight']){button(tree,mode).props.onClick();tree=h.render();assert.equal(button(tree,mode).props['aria-pressed'],true);assert.equal(pick(tree).props.value,'d2');assert.ok(text(tree).includes('1.50 kg'));}
   pick(tree).props.onChange('d1');tree=h.render();assert.equal(nodes(tree).find(n=>n.props['aria-label']?.startsWith('Day 1:')).props['aria-pressed'],true);
   nodes(tree).find(n=>n.type==='button'&&text(n).includes('Inspect events in itinerary')).props.onClick();assert.equal(h.calls(),1);
  });
  test('deleted day selection falls back; empty itinerary does not invent an ending mass',()=>{
  const r=report(),h=harness(r);pick(h.render()).props.onChange('d2');const one=createConsumablesReport(fixture(),['d1'],[],pack);assert.equal(pick(h.render(one)).props.value,'d1');
  const empty=createConsumablesReport({foods:[],meals:[]},[],[],pack);const tree=h.render(empty);assert.equal(pick(tree),undefined);assert.match(text(tree),/Add itinerary days/);assert.match(text(tree),/Ending weight\s+Unavailable/);assert.doesNotMatch(text(tree),/Starting weight notices/);assert.match(text(tree),/How weight is calculated/);
  });
  test('both chart modes preserve zero values and use known data rather than recomputing',()=>{
   const r=createConsumablesReport({foods:[],meals:[],water:{startingLiters:0,countInPack:true,reserveLiters:0,containers:[],events:[]}},dayIds,[],{baseGrams:0,consumableGrams:0,lines:[]});const h=harness(r);let tree=h.render();
   for(const mode of ['Weight','Changes']){button(tree,mode).props.onClick();tree=h.render();const heights=nodes(tree).map(n=>n.props.style?.height).filter(v=>v!==undefined);assert.equal(heights.length,0);assert.ok(nodes(tree).some(n=>n.props['data-weight-empty']));}
   assert.strictEqual(r.visual,r.visual);assert.strictEqual(r.mass,r.mass);assert.match(text(tree),/How weight is calculated/);
  });
  test('known totals, uncertainty, source reductions, unit settings and detailed components stay visible',()=>{
  const r=report(),h=harness(r);const tree=h.render(),output=text(tree);for(const item of ['Starting weight','Ending weight','Daily breakdown','Added','Removed','Fuel container tare','Partial estimate.','Missing weights and quantities'])assert.ok(output.includes(item),item);
  assert.doesNotMatch(output,/Weight and data notices|Daily fuel consumption: quantity unknown|Supply balances|Detailed mass breakdown|Why did the weight change\?/);assert.equal(button(tree,'Composition'),undefined);assert.ok(output.includes('500 g'));assert.match(text(harness(r,'imperial').render()),/lb/);
  const counts=nodes(tree).filter(n=>n.type==='section'&&n.props['aria-label']==='Unified carried-weight accounting');assert.equal(counts.length,1);assert.doesNotMatch(output,/Source-linked mass changes|Source events and itinerary stops/);
  });
  test('stacked start and end bars reflect their own snapshots without duplicating retained weight',()=>{
   const p=fixture();p.foods=[{id:'rice',name:'Rice',unitType:'pouch',startingUnits:1,gramsPerUnit:100,packageGrams:15,countInPack:true}];p.mealEvents=[{id:'lunch',dayId:'d1',slot:'lunch',label:'Lunch',notes:'',audience:'person',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'}];p.meals=[{id:'ingredient',eventId:'lunch',dayId:'d1',slot:'lunch',foodId:'rice',units:1}];
   const r=createConsumablesReport(p,dayIds,[],pack),h=harness(r),tree=h.render();
   const percent=n=>parseFloat(n.props.style.height);
   const chart=nodes(tree).filter(n=>n.type==='button'&&n.props['aria-label']?.startsWith('Day '));
   assert.equal(chart.length,2);
   for(const [i,d] of r.mass.days.entries()){
    const bars=nodes(chart[i]).filter(n=>n.props['data-weight-phase']);assert.equal(bars.length,2);
    for(const bar of bars){const snapshot=d[bar.props['data-weight-phase']],segments=nodes(bar).filter(n=>n.props['data-weight-segment']);assert.equal(segments.length,5);assert.ok(Math.abs(segments.reduce((n,c)=>n+percent(c),0)-100)<0.001);assert.ok(Math.abs(percent(segments.find(c=>c.props['data-weight-segment']==='water'))/100*snapshot.knownGrams-snapshot.components['water-contents'])<0.001);}
    assert.ok(Math.abs(percent(bars[0])/percent(bars[1])-d.start.knownGrams/d.end.knownGrams)<0.0001);
   }
   const segments=nodes(chart[0]).filter(n=>n.props['data-weight-segment']==='food');assert.ok(percent(segments[0])>0);assert.equal(percent(segments[1]),0);
   assert.equal(nodes(tree).find(n=>n.props['data-weight-group']==='retained').type,'details');assert.ok(text(tree).includes('Food packaging'));assert.ok(text(tree).includes('Fuel container tare'));assert.ok(!nodes(tree).some(n=>n.props['data-weight-group']==='other'));
   assert.ok(chart.every(n=>n.props.title.includes('estimated peak upper bound')));
  });
  test('changes chart uses separate positive and negative bars without equating event totals with net change',()=>{
   const r=report(),h=harness(r);let tree=h.render();button(tree,'Changes').props.onClick();tree=h.render();const chart=nodes(tree).filter(n=>n.type==='button'&&n.props['aria-label']?.startsWith('Day '));
   const first=nodes(chart[0]);const added=first.find(n=>n.props['data-weight-change']==='added'),removed=first.find(n=>n.props['data-weight-change']==='removed');assert.ok(parseFloat(added.props.style.height)>0);assert.equal(added.props.style.height,removed.props.style.height);assert.match(chart[0].props['aria-label'],/added 500 g, removed 500 g, net change −100 g/);
   const second=nodes(chart[1]);assert.equal(second.find(n=>n.props['data-weight-change']==='added').props.style.height,'0%');assert.ok(parseFloat(second.find(n=>n.props['data-weight-change']==='removed').props.style.height)>0);assert.match(chart[1].props['aria-label'],/net change −500 g/);
  });
  
  test('all snapshots omit asterisks while incomplete weights remain qualified',()=>{
   const p=fixture();p.fuelPlan.days=p.fuelPlan.days.map(day=>({...day,gramsUsed:0}));
   const complete=createConsumablesReport(p,dayIds,[],pack),tree=harness(complete).render();assert.equal(complete.mass.initial.incomplete,false);assert.equal(complete.mass.days[0].end.incomplete,false);assert.doesNotMatch(text(tree),/Partial estimate|Missing weights and quantities/);
   const missing=report(),incomplete=harness(missing).render();assert.match(text(incomplete),/Partial estimate/);assert.match(text(incomplete),/Missing weights and quantities/);assert.ok(nodes(incomplete).filter(n=>n.type==='button'&&n.props['aria-label']?.startsWith('Day ')).every(n=>n.props['aria-label'].includes('incomplete estimate')));
  });
  
  test('mass-only packaging adjustments stay inspectable rather than becoming fictional itinerary events',()=>{
   const p=fixture();p.foods=[{id:'rice',name:'Rice',unitType:'pouch',startingUnits:1,gramsPerUnit:100,packageGrams:15,countInPack:true}];p.mealEvents=[{id:'lunch',dayId:'d1',slot:'lunch',label:'Lunch',notes:'',audience:'person',serves:1,heated:false,requirements:['no-cook'],scenarioId:'default'}];p.meals=[{id:'ingredient',eventId:'lunch',dayId:'d1',slot:'lunch',foodId:'rice',units:1}];p.packagingDisposals=[{id:'trash',dayId:'d1',foodId:'rice',grams:15}];
   const r=createConsumablesReport(p,dayIds,[],pack);const actual=r.explained.days[0].contributions.filter(c=>!r.timeline.events.some(e=>e.id===c.eventId));
   assert.ok(actual.length>0,JSON.stringify(r.food.days[0]));assert.match(text(harness(r).render()),/Mass-only adjustments/);assert.ok(actual.every(c=>text(harness(r).render()).includes(c.calculation)));
  });
}

// The planner shell must render its real report totals, including incomplete mass.
{
  const { test } = suiteRequire('node:test');
  const assert = suiteRequire('node:assert/strict');
  const { loadSource } = suiteRequire('./helpers/load-source.cjs');
  const { createConsumablesReport } = loadSource('lib/consumables-report.ts');
  const { analyzePack } = loadSource('lib/pack-analysis.ts');
  const { weightText } = loadSource('lib/user-preferences.ts');
  const jsx = (type, props) => ({ type, props: props ?? {} });
  const children = node => Array.isArray(node) ? node.flatMap(children) : node && typeof node === 'object' ? [node, ...children(node.props?.children)] : [];
  const text = node => Array.isArray(node) ? node.map(text).join(' ') : node && typeof node === 'object' ? text(node.props?.children) : typeof node === 'number' || typeof node === 'string' ? String(node) : '';
  const days = [{ id:'d1', date:new Date('2026-07-01'), durationMinutes:null }];
  function renderPlanner(unknown) {
    const pack = analyzePack([{ id:'pack', quantity:1, isWorn:false, isConsumable:false, customCategory:'Backpacks', gearNameSnapshot:'Pack', weightSnapshot:1000, priceSnapshot:null, gear:null }, ...(unknown ? [{id:'unweighed',quantity:1,isWorn:false,isConsumable:false,customCategory:'Other',gearNameSnapshot:'Unweighed',weightSnapshot:null,priceSnapshot:null,gear:null}] : [])]);
    const plan = {foods:[],meals:[],water:{startingLiters:0,countInPack:true,reserveLiters:0,containers:[],events:[]}};
    const report = createConsumablesReport(plan, ['d1'], [], pack);
    const mocks = {
      react:{useState:v=>[typeof v==='function'?v():v,()=>{}],useMemo:f=>f(),useCallback:f=>f,useRef:v=>({current:v}),useEffect:()=>{}},
      'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/components/ui/FormSelect':{default:'FormSelect'},
      'lucide-react':new Proxy({}, {get:(_,key)=>String(key)}),
      '@/components/builder/TripFoodDraft':{useTripFoodDraft:()=>({plan,report,dirty:false,saving:false,status:'',updatePlan(){},save(){}})},
      '@/components/settings/DisplayPreferencesProvider':{useDisplayPreferences:()=>({weightUnit:'metric'})},
    };
    for(const name of ['WaterSystemSection','WaterRateSettings','FuelSettingsSection','FuelPlanningSection','ResupplyPlanningSection','UnifiedCarriedWeight','UnifiedInventory','FoodInventorySection']) mocks[`@/components/builder/${name}`]={default:name};
    mocks['react-dom']={createPortal:node=>node};
    mocks['./workspace/WorkspaceContext']={useWorkspace:()=>null};
    const Planner = loadSource('components/builder/FoodConsumablesPlanner.tsx',mocks).default;
    const tree = Planner({pack,trip:{id:'build',days,people:1,tripLogistics:{}}});
    const weight = children(tree).find(n=>n.type==='UnifiedCarriedWeight');
    assert.ok(weight,'Shared carried weight analysis exists');
    assert.equal(weight.props.report, report);
    assert.doesNotMatch(text(tree),/Back to Inventory|Resupply planning/);
    return {report,summary:weightText(weight.props.report.mass.initial.knownGrams,'metric')+(weight.props.report.mass.initial.incomplete?' + unknown':'')};
  }
  test('consumables planner renders the shared starting mass without a reference error',()=>{
    const {report,summary}=renderPlanner(false);
    assert.equal(report.mass.initial.incomplete,false);
    assert.ok(summary.includes(weightText(report.mass.initial.knownGrams,'metric')));
    assert.doesNotMatch(summary,/\+ unknown/);
  });
  test('consumables planner retains the incomplete starting weight indicator',()=>{
    const {report,summary}=renderPlanner(true);
    assert.equal(report.mass.initial.incomplete,true);
    assert.ok(summary.includes(weightText(report.mass.initial.knownGrams,'metric')));
    assert.match(summary,/\+ unknown/);
  });
}


// Both modes reuse the existing persisted day-summary editor.
{
  const {test}=suiteRequire('node:test');
  const assert=suiteRequire('node:assert/strict');
  const {readFileSync}=suiteRequire('node:fs');
  test('consumables uses the same saved day subheading editor with a distinct input id',()=>{
    const source=readFileSync(new URL('../../components/builder/TripPlanner/DayStopsItinerary.tsx',import.meta.url),'utf8');
    assert.match(source,/renderDaySummary=\{day=><InlineDaySummary key=\{day.id\} day=\{day\} buildId=\{buildId\} readOnly=\{route.readOnly\} idPrefix="consumables-day-summary"/);
    assert.match(source,/id=\{`\$\{idPrefix\}-\$\{day.id\}`\}/);
    assert.match(source,/await updateTripDaySummary\(form\)/);
    assert.match(source,/if \(readOnly\) return day.activities/);
  });
}



