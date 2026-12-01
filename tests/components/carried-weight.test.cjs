const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const {loadSource}=require('../helpers/load-source.cjs');
const {createConsumablesReport}=loadSource('lib/consumables-report.ts');
const days=['d1','d2'];
const pack={baseGrams:6430,consumableGrams:0,lines:[]};
const zeroPack={baseGrams:0,consumableGrams:0,lines:[]};
const base=()=>({foods:[],meals:[],water:{startingLiters:0,countInPack:true,reserveLiters:0,containers:[],events:[]},fuelPlan:{mode:'supplies',version:1,countContentsInPack:true,reserveGrams:0,supplies:[],days:days.map(dayId=>({dayId,gramsUsed:0})),events:[]}});
const meal={id:'m',dayId:'d1',slot:'dinner',label:'Dinner',notes:'',audience:'person',serves:1,heated:false,requirements:[],scenarioId:'default',stopId:'camp'};
const points=[{id:'town',dayId:'d1',kind:'resupply'},{id:'camp',dayId:'d1',kind:'camp'}];
const fuel=(id,grams)=>({id,name:id,fuelType:'other',containerType:'other',startingGrams:grams,capacityGrams:null,tareGrams:null,countContainerInPack:false});
const foodPlan=()=>({...base(),foods:[{id:'f',name:'Food',unitType:'item',startingUnits:1,gramsPerUnit:100,countInPack:true}],mealEvents:[meal],meals:[{id:'ing',eventId:'m',dayId:'d1',slot:'dinner',foodId:'f',units:1}],resupplyPlan:{version:1,events:[{id:'p',dayId:'d1',name:'Town',waypointId:'town',status:'collected',order:0,notes:'',foodInventoryLinked:true,lines:[{id:'line',category:'food',foodId:'f',description:'Food',unit:'units',quantity:1}]}]}});
const reconcile=d=>assert.ok(Math.abs(d.knownIncreaseGrams-d.knownDecreaseGrams-d.netKnownDeltaGrams)<0.001,JSON.stringify(d));
test('unknown pickup preserves a known 100 g food debit without inventing receipt or exact fulfillment',()=>{
 const p=foodPlan(),before=structuredClone(p),r=createConsumablesReport(p,days,points,pack),day=r.visual.days[0];
 const receipt=r.timeline.events.find(e=>e.sourceId==='line'),eat=r.timeline.events.find(e=>e.sourceId==='ing');
 assert.equal(receipt.delta,null);assert.equal(eat.delta,null);assert.equal(eat.fulfilled,null);
 assert.equal(r.mass.days[0].start.components['food-contents'],100);assert.equal(r.mass.days[0].end.components['food-contents'],0);
 assert.equal(day.knownDecreaseGrams,100);assert.equal(day.netKnownDeltaGrams,-100);assert.equal(day.unattributedKnownDeltaGrams,0);assert.equal(day.incomplete,true);reconcile(day);assert.deepEqual(p,before);
});
test('known later food arrival still adds known stock and packaging after an uncertain receipt',()=>{
 const p=foodPlan();p.foods[0].packageGrams=10;p.resupplyPlan.events.push({...p.resupplyPlan.events[0],id:'p2',order:1,status:'planned',lines:[{...p.resupplyPlan.events[0].lines[0],id:'line2',quantity:2}]});
 const r=createConsumablesReport(p,days,points,pack),d=r.visual.days[0];assert.equal(d.knownIncreaseGrams,220);assert.equal(d.knownDecreaseGrams,100);reconcile(d);assert.equal(d.unattributedKnownDeltaGrams,0);assert.equal(d.incomplete,true);
});
test('partially fulfilled pooled fuel retains counted debit even when other supplies are unknown',()=>{
 const p=base();p.fuelPlan.supplies=[fuel('known',100),fuel('unknown',null)];p.fuelPlan.events=[{id:'use',dayId:'d1',order:0,kind:'consume',supplyId:'auto',grams:150}];p.fuelPlan.days[0].gramsUsed=null;
 const r=createConsumablesReport(p,days,[],pack),d=r.visual.days[0];assert.equal(r.timeline.events.find(e=>e.sourceId==='use').delta,null);assert.equal(d.knownDecreaseGrams,100);assert.equal(d.netKnownDeltaGrams,-100);assert.equal(d.unattributedKnownDeltaGrams,0);reconcile(d);assert.equal(d.incomplete,true);
});
const jsx=(type,props)=>typeof type==='function'?type(props):({type,props:props??{}}),runtime={jsx,jsxs:jsx,Fragment:'fragment'};
const walk=n=>Array.isArray(n)?n.flatMap(walk):n?.props?[n,...walk(n.props.children)]:[];
const text=n=>Array.isArray(n)?n.map(text).join(' '):n?.props?text(n.props.children):typeof n==='string'||typeof n==='number'?String(n):'';
function harness(r,unit='metric'){
 let index=0,state=[],calls=0;
 const Component=loadSource('components/builder/UnifiedCarriedWeight.tsx',{react:{useState:init=>{const i=index++;if(!(i in state))state[i]=init;return [state[i],v=>state[i]=typeof v==='function'?v(state[i]):v];}},'react/jsx-runtime':runtime,'lucide-react':new Proxy({}, {get:(_,key)=>String(key)}),'@/components/settings/DisplayPreferencesProvider':{useDisplayPreferences:()=>({weightUnit:unit})},'./TripPlanner/StopSelectPicker':{default:'DayPicker'}}).default;
 return {render(){index=0;return Component({report:r,onInspectEvents:()=>calls++});},calls:()=>calls};
}
const byGroup=(tree,name)=>walk(tree).find(n=>n.props['data-weight-group']===name);
test('unknown fuel does not masquerade as a zero; actual zero water remains zero',()=>{
 const p=base();p.fuelPlan.supplies=[fuel('unknown',null)];const r=createConsumablesReport(p,days,[],pack),tree=harness(r).render();assert.match(text(byGroup(tree,'fuel')),/Fuel Unknown Unknown/);assert.match(text(byGroup(tree,'water')),/Water 0 g 0 g/);assert.match(text(tree),/Partial estimate/);assert.match(text(tree),/Known total/);assert.doesNotMatch(text(tree),/\d\s*(kg|g)\*/);
});
test('all zero or unknown data gets an honest empty state rather than a fabricated gram axis',()=>{
 const p=base();let t=harness(createConsumablesReport(p,days,[],zeroPack)).render();assert.match(text(t),/No carried weight recorded/);assert.ok(walk(t).some(n=>n.props['data-weight-empty']));assert.doesNotMatch(text(t),/Partial estimate/);
 p.fuelPlan.supplies=[fuel('unknown',null)];t=harness(createConsumablesReport(p,days,[],zeroPack)).render();assert.match(text(t),/No weight data yet/);assert.match(text(t),/Partial estimate/);assert.ok(!walk(t).some(n=>n.props['data-weight-phase']));
});
test('chart selection and Changes mode remain synchronized; no full-column green background',()=>{
 const p=foodPlan(),h=harness(createConsumablesReport(p,days,points,pack));let t=h.render();const chartDay=n=>walk(t).find(e=>e.type==='button'&&e.props['aria-label']?.startsWith(`Day ${n}:`));const pick=()=>walk(t).find(e=>e.type==='DayPicker');chartDay(2).props.onClick();t=h.render();assert.equal(pick().props.value,'d2');walk(t).find(e=>e.type==='button'&&text(e)==='Changes').props.onClick();t=h.render();assert.equal(chartDay(2).props['aria-pressed'],true);assert.doesNotMatch(chartDay(2).props.className,/bg-green/);assert.match(chartDay(1).props['aria-label'],/removed 100 g, net change −100 g/);pick().props.onChange('d1');t=h.render();assert.equal(chartDay(1).props['aria-pressed'],true);walk(t).find(e=>e.type==='button'&&text(e).includes('Inspect events in itinerary')).props.onClick();assert.equal(h.calls(),1);
});
test('remaining genuinely unattributed changes stay visible instead of being fabricated or hidden',()=>{
 const r=createConsumablesReport(foodPlan(),days,points,pack);r.visual.days[0].unattributedKnownDeltaGrams=25;const tree=harness(r).render();assert.match(text(tree),/Unattributed change:.*25 g/);
});
test('single footer and approved layout retain source formatting and both breakdown disclosures',()=>{
 const p=foodPlan(),r=createConsumablesReport(p,days,points,pack),t=harness(r,'imperial').render();assert.match(text(t),/Starting weight/);assert.match(text(t),/Net change/);assert.match(text(t),/lb/);assert.equal(byGroup(t,'builder').type,'details');assert.equal(byGroup(t,'retained').type,'details');assert.equal(walk(t).filter(e=>e.type==='summary'&&text(e).includes('How weight is calculated')).length,1);assert.doesNotMatch(text(t),/Recorded change|Mass-only adjustments \(0\)/);assert.doesNotMatch(fs.readFileSync('components/builder/FoodConsumablesPlanner.tsx','utf8'),/Known masses only/);
});


