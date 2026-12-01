const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const {loadSource}=require('../helpers/load-source.cjs');
const jsx=(type,props)=>({type,props:props??{}}),runtime={jsx,jsxs:jsx,Fragment:'fragment'};
const read=f=>fs.readFileSync(f,'utf8');
const walk=n=>Array.isArray(n)?n.flatMap(walk):n?.props?[n,...walk(n.props.children)]:[];

const inventoryPath='components/builder/UnifiedInventory.tsx',plannerPath='components/builder/FoodConsumablesPlanner.tsx',shellPath='components/ui/PlannerDialog.tsx';
const iconMocks=new Proxy({}, {get:(_,key)=>String(key)});

test('one existing native modal shell is used by inventory, event and resupply editors',()=>{
 for(const f of [inventoryPath,'components/builder/TripPlanner/ConsumableEventDialog.tsx','components/builder/TripPlanner/ResupplyPickupDialog.tsx']){assert.match(read(f),/from "@\/components\/ui\/PlannerDialog"/);assert.match(read(f),/<PlannerDialog /);assert.doesNotMatch(read(f),/<dialog\b|\.showModal\(/);}
 assert.match(read(shellPath),/\.showModal\(/);assert.match(read(shellPath),/backdrop:bg-gray-950\/40/);
});
test('shared native modal opens and closes, prevents cancel default and handles outside clicks only',()=>{
 let opened=0,closed=0,dismissed=0,prevented=0,effect;
 const node={open:false,showModal(){this.open=true;opened++;},close(){this.open=false;closed++;},getBoundingClientRect(){return {left:10,right:100,top:10,bottom:100};}};
 const Dialog=loadSource(shellPath,{react:{useRef:()=>({current:node}),useEffect:fn=>{effect=fn;}},'react/jsx-runtime':runtime}).default;
 let tree=Dialog({open:true,labelledBy:'title',onDismiss:()=>dismissed++,children:'body'});
 assert.equal(tree.type,'dialog');assert.equal(tree.props.hidden,false);assert.equal(tree.props['aria-labelledby'],'title');const cleanup=effect();assert.equal(opened,1);
 tree.props.onCancel({preventDefault:()=>prevented++});assert.equal(prevented,1);assert.equal(dismissed,1);
 tree.props.onClick({target:{},currentTarget:node,clientX:0,clientY:0});tree.props.onClick({target:node,currentTarget:node,clientX:20,clientY:20});assert.equal(dismissed,1);
 tree.props.onClick({target:node,currentTarget:node,clientX:0,clientY:0});assert.equal(dismissed,2);cleanup();assert.equal(closed,1);
 tree=Dialog({open:false,labelledBy:'title',onDismiss:()=>dismissed++,children:'body'});effect();assert.equal(opened,1);assert.equal(tree.props.hidden,true);assert.equal(tree.props.children,'body');
 tree=Dialog({labelledBy:'title',dismissOnBackdrop:false,onDismiss:()=>dismissed++,children:null});tree.props.onClick({target:node,currentTarget:node,clientX:0,clientY:0});assert.equal(dismissed,2);
});
function harness(){
 const states=[];let cursor=0;const react={useState(init){const i=cursor++;if(!(i in states))states[i]=typeof init==='function'?init():init;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useMemo:fn=>fn(),useCallback:fn=>fn,useEffect(){},useRef:v=>({current:v})};
 return {react,render(fn){cursor=0;return fn();}};
}
function planner(){
 const h=harness(), writes=[];const fixture={foods:[{id:'f',name:'Food',unitType:'item',startingUnits:1,gramsPerUnit:100,countInPack:true}],meals:[],water:{startingLiters:0,countInPack:true,reserveLiters:0,containers:[],events:[]}};
 let current=fixture;
 const pack={baseGrams:0,consumableGrams:0,lines:[]};
 const trip={id:'b',days:[],people:1};
 const {createConsumablesReport}=loadSource('lib/consumables-report.ts');
 const report=()=>createConsumablesReport(current,[],[],pack);
 const mocks={react:h.react,'react/jsx-runtime':runtime,'lucide-react':iconMocks,'@/components/builder/TripFoodDraft':{useTripFoodDraft:()=>({plan:current,report:report(),dirty:false,saving:false,status:'',updatePlan:next=>{current=typeof next==='function'?next(current):next;writes.push(current);},save(){}})},'@/components/settings/DisplayPreferencesProvider':{useDisplayPreferences:()=>({weightUnit:'g'})}};
 for(const name of ['WaterSystemSection','FuelPlanningSection','UnifiedCarriedWeight','UnifiedInventory','FoodInventorySection'])mocks['@/components/builder/'+name]={default:name};
 const Planner=loadSource(plannerPath,mocks).default;
 const nodes=()=>walk(h.render(()=>Planner({pack,trip}))),props=name=>nodes().find(n=>n.type===name).props;
 return {props,writes,fixture,get current(){return current;},replace(next){current=next;}};
}
test('new resource is only staged; closing discards it, applying writes exactly once',()=>{
 const p=planner();p.props('UnifiedInventory').onAdd('filter');let ui=p.props('UnifiedInventory');assert.equal(ui.editorNew,true);assert.equal(ui.rows.length,1);assert.equal(p.writes.length,0);
 const water=p.props('WaterSystemSection');assert.equal(water.water.filters.length,1);water.onChange({...water.water,filters:water.water.filters.map(f=>({...f,name:'New filter'}))});p.props('UnifiedInventory').onTarget(null);assert.equal(p.writes.length,0);assert.equal(p.current.water.filters,undefined);
 p.props('UnifiedInventory').onAdd('filter');p.props('UnifiedInventory').onApplyEditor();assert.equal(p.writes.length,1);assert.equal(p.current.water.filters.length,1);assert.equal(p.props('UnifiedInventory').target,null);
});
test('existing food editor cancellation preserves packed stock and export sees applied data only',()=>{
 const p=planner();p.props('UnifiedInventory').onTarget({kind:'food',id:'f'});let f=p.props('FoodInventorySection');f.onChange({...f.plan,foods:f.plan.foods.map(x=>({...x,name:'Edited'}))});f=p.props('FoodInventorySection');assert.equal(f.plan.foods[0].name,'Edited');assert.equal(f.exportFoods[0].name,'Food');p.props('UnifiedInventory').onTarget(null);assert.equal(p.current.foods[0].name,'Food');assert.equal(p.writes.length,0);
 p.props('UnifiedInventory').onTarget({kind:'food',id:'f'});f=p.props('FoodInventorySection');f.onChange({...f.plan,foods:f.plan.foods.map(x=>({...x,name:'Applied'}))});p.props('UnifiedInventory').onApplyEditor();assert.equal(p.current.foods[0].name,'Applied');assert.equal(p.writes.length,1);
});
test('concurrent trip changes cannot be overwritten by a stale inventory dialog',()=>{
 const p=planner();p.props('UnifiedInventory').onAdd('container');p.replace({...p.current,foods:[{...p.current.foods[0],startingUnits:2}]});p.props('UnifiedInventory').onApplyEditor();assert.equal(p.writes.length,0);assert.match(p.props('UnifiedInventory').editorError,/changed while this editor was open/);assert.equal(p.current.foods[0].startingUnits,2);
});
test('left rail unchanged and modal editors have bounded widths; food form keeps existing fields',()=>{
 const s=read(inventoryPath);assert.match(s,/lg:grid-cols-\[232px_minmax\(0,1fr\)\]/);assert.match(s,/aria-label="Inventory categories" className="hidden rounded-xl border border-gray-200 bg-white p-3 lg:block"/);assert.match(s,/size=\{target\?\.kind==='food-batch-edit'\?'wide'/);assert.match(s,/itemColor\[row.group\]/);assert.doesNotMatch(s,/unified-inventory-editor.*scrollIntoView/);const f=read('components/builder/FoodInventorySection.tsx');assert.match(f,/exportFoods=plan.foods/);assert.match(f,/request.respond\(exportFoods\)/);assert.match(f,/Content weight per unit/);
});
test('all modified TypeScript files transpile without syntax errors',()=>{
 for(const file of [shellPath,inventoryPath,plannerPath,'components/builder/FoodInventorySection.tsx','components/builder/TripPlanner/ConsumableEventDialog.tsx','components/builder/TripPlanner/ResupplyPickupDialog.tsx']){const r=ts.transpileModule(read(file),{fileName:file,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.deepEqual(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[],file);}
});


