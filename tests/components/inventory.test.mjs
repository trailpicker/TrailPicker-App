import {inventoryRowsFixture} from '../fixtures/domain.mjs';
// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// unified inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  const {loadSource}=require('./helpers/load-source.cjs');

  const root='components/builder/';
  const jsx=(type,props)=>({type,props:props??{}});
  const react={useState:initial=>[typeof initial==='function'?initial():initial,()=>{}],useMemo:fn=>fn(),useEffect:()=>{}};
  const icons=new Proxy({}, {get:(_,k)=>String(k)});
  const baseMocks={react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/components/ui/FormSelect':{default:'FormSelect'},'@/components/ui/PlannerDialog':{default:props=>jsx('dialog',{...props,hidden:!props.open}),plannerDialogHeader:'header',plannerDialogClose:'close'},'lucide-react':icons};
  function walk(n){if(Array.isArray(n))return n.flatMap(walk);if(n&&typeof n==='object'&&n.props)return [n,...walk(n.props.children)];return [];}
  const water={startingLiters:0,countInPack:true,reserveLiters:0,containers:[],events:[]};
  const fuel={mode:'supplies',version:1,supplies:[],days:[],countContentsInPack:true,reserveGrams:0};
  const days=[{id:'d1',date:'2026-01-01'}];
  const foodPlan={foods:[],meals:[],mealEvents:[],mealParticipants:[],water,fuelPlan:fuel};
  const props={days,gear:[],foodPlan,onChange:()=>{throw Error('Unexpected write during render');}};

  test('water inventory renders only selected records; chronology belongs to the event dialog',()=>{
   const {default:Water}=loadSource(root+'WaterSystemSection.tsx',baseMocks);
   const sample={...water,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:2,startingLiters:0}]};
   const before=structuredClone(sample),projection=loadSource('lib/water-system.ts').projectWaterPlan(sample,['d1']);
   const tree=Water({...props,water:sample,projection,points:[],inventoryTarget:{kind:'container',id:'bottle'}});
   assert.match(JSON.stringify(tree),/Bottle/);assert.doesNotMatch(JSON.stringify(tree),/Water schedule|Use water|Minimum clean-water reserve/);assert.deepEqual(sample,before);
  });
  test('fuel inventory no longer mounts a stove editor or writes on render',()=>{
   const {default:Fuel}=loadSource(root+'FuelPlanningSection.tsx',{...baseMocks,'@/components/builder/TripPlanner/StopSelectPicker':{default:'StopSelectPicker'}});
   const saved={...fuel,events:[{id:'e1',dayId:'d1',order:1,kind:'consume',supplyId:'auto',grams:0}]};const before=structuredClone(saved);
   const tree=Fuel({...props,inventoryTarget:{kind:'stove',id:'s'},fuel:saved});
   assert.equal(walk(tree).filter(n=>n.type==='section'||n.type==='input'||n.type==='button').length,0);assert.deepEqual(saved,before);
  });
}

// unified inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  
  const {loadSource}=require('./helpers/load-source.cjs');
  const root='components/builder/';

  const {inventoryRows}=loadSource('lib/inventory-workspace.ts');
  const f={id:'f',name:'Oatmeal',unitType:'item',startingUnits:4,gramsPerUnit:50,countInPack:true,notes:'Breakfast'};
  const w={id:'w',name:'Bottle',capacityL:1,startingLiters:0.5,kind:'clean',linkedGearItemId:'bottle'};
  const fuel={id:'s',name:'Fuel record',fuelType:'other',containerType:'other',capacityGrams:null,startingGrams:null,tareGrams:null,countContainerInPack:false,linkedGearItemId:'canister',availableDayId:'d2'};
  const plan={foods:[f],meals:[],mealEvents:[],water:{startingLiters:0.5,containers:[w],events:[],reserveLiters:0,countInPack:true,filters:[{id:'filter',name:'Filter',remainingCapacityLiters:0,linkedGearItemId:'missing'}]},fuelPlan:{mode:'supplies',version:1,supplies:[fuel],days:[],countContentsInPack:true,reserveGrams:0,stoves:[{id:'stove',name:'Stove record',linkedGearItemId:'stove-gear',compatibleFuelTypes:[]}]}};
  const gear=[{id:'bottle',name:'Bottle',category:'Water',quantity:1,weightClass:'base'},{id:'canister',name:'Canister',category:'Cooking',subcategorySlug:'fuel',quantity:1,weightClass:'base'},{id:'stove-gear',name:'Stove',category:'Cooking',subcategorySlug:'stove',quantity:2,weightClass:'base'}];
  const fmt=n=>`${n} g`;

  const jsx=(type,props)=>({type,props:props??{}});const icons=new Proxy({}, {get:(_,key)=>String(key)});
  function walk(n){if(Array.isArray(n))return n.flatMap(walk);if(n&&typeof n==='object'&&n.props){if(typeof n.type==='function')return walk(n.type(n.props));return [n,...walk(n.props.children)];}return [];}

  const react={useState:initial=>[typeof initial==='function'?initial():initial,()=>{}],useMemo:fn=>fn(),useEffect:()=>{},useRef:x=>({current:x})};
  const mocks={react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/components/ui/FormSelect':{default:'FormSelect'},'@/components/ui/PlannerDialog':{default:props=>jsx('dialog',{...props,hidden:!props.open}),plannerDialogHeader:'header',plannerDialogClose:'close'},'lucide-react':icons,'@/components/builder/TripPlanner/StopSelectPicker':{default:'Picker',__esModule:true}};
  for(const name of ['QuantityStepperControl','RemoveItemControl'])mocks['@/components/builder/'+name]={default:loadSource('components/builder/'+name+'.tsx',{'react/jsx-runtime':mocks['react/jsx-runtime']}).default,__esModule:true};
  test('shared workspace renders actual rows and Edit sends typed identity',()=>{const targets=[],adds=[];const oldRAF=global.requestAnimationFrame;global.requestAnimationFrame=()=>0;try{const {default:Workspace}=loadSource(root+'UnifiedInventory.tsx',mocks);const tree=Workspace({rows:inventoryRows(plan,gear,['d1','d2'],fmt),target:null,onTarget:t=>targets.push(t),onAdd:k=>adds.push(k),summary:[],children:jsx('span',{children:'mounted editor'}),onFoodQuantity:()=>{}});const buttons=walk(tree).filter(n=>n.type==='button');assert.equal(buttons.filter(n=>n.props['aria-label']?.startsWith('Edit ')).length,5);buttons.find(n=>n.props['aria-label']==='Edit Oatmeal').props.onClick();assert.deepEqual(targets,[{kind:'food',id:'f'}]);assert.ok(walk(tree).some(n=>n.props.id==='unified-inventory-editor'&&n.props.hidden));}finally{global.requestAnimationFrame=oldRAF;}});
  test('focused water editor opens only selected container; other inventory and schedule are not rendered',()=>{const {default:Water}=loadSource(root+'WaterSystemSection.tsx',mocks);const water={...plan.water,containers:[w,{...w,id:'other',name:'Other bottle'}]};const projection=loadSource('lib/water-system.ts').projectWaterPlan(water,['d1','d2']);const tree=Water({view:'inventory',inventoryTarget:{kind:'container',id:'w'},water,projection,foodPlan:plan,days:[],hikingDays:[],points:[],gear:[],participants:[],partyCount:1,rateLph:0.6,onChange:()=>{}});const text=JSON.stringify(tree);assert.match(text,/"value":"Bottle"/);assert.doesNotMatch(text,/Other bottle|Water overview|Water schedule|Minimum clean-water reserve/);});
  test('focused fuel editor preserves all records but renders the selected supply only',()=>{const {default:Fuel}=loadSource(root+'FuelPlanningSection.tsx',{...mocks,'@/components/builder/FuelEventsSection':{default:'FuelEventsSection',__esModule:true},'@/components/builder/FuelMealsSection':{default:'FuelMealsSection',CookingEquipmentSection:'CookingEquipmentSection',__esModule:true},'@/components/builder/FuelSettingsSection':{default:'FuelDailyUseSection',__esModule:true}});const before=structuredClone(plan.fuelPlan);const p={...plan.fuelPlan,supplies:[fuel,{...fuel,id:'other',name:'Other supply'}]};const tree=Fuel({view:'inventory',inventoryTarget:{kind:'fuel',id:'s'},fuel:p,foodPlan:plan,days:[{id:'d1'},{id:'d2'}],gear:[],waypoints:[],participants:[],onChange:()=>{}});const text=JSON.stringify(tree);assert.match(text,/Fuel record/);assert.doesNotMatch(text,/Other supply|Known starting fuel|FuelDailyUseSection|CookingEquipmentSection/);assert.deepEqual(plan.fuelPlan,before);});
}

// unified inventory
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');

  
  const { loadSource } = require('./helpers/load-source.cjs');
  const file = 'components/builder/UnifiedInventory.tsx';
  const rows = inventoryRowsFixture();
  const jsx = (type,props) => ({type,props:props??{}});
  const flatten = n => Array.isArray(n) ? n.map(flatten).join(' ') : n?.props ? flatten(n.props.children) : typeof n==='string'||typeof n==='number' ? String(n) : '';
  function walk(n){
    if(Array.isArray(n))return n.flatMap(walk);
    if(n&&typeof n==='object'&&n.props){if(typeof n.type==='function')return walk(n.type(n.props));if(n.props.hidden)return [];return [n,...walk(n.props.children)];}
    return [];
  }
  function workspace({active=true, target=null, inputRows=rows, storage=new Map(), blockedStorage=false, directQuantity=false}={}){
    const states=[];let cursor=0;const added=[],targets=[],steps=[],removed=[],quantities=[];let selected=target;
    let mounted=false;const effects=[];
    const react={useEffect:fn=>{if(!mounted)effects.push(fn);},useState:initial=>{const index=cursor++;if(!(index in states))states[index]=typeof initial==='function'?initial():initial;return [states[index],next=>{states[index]=typeof next==='function'?next(states[index]):next;}];}};
    const icons=new Proxy({}, {get:(_,key)=>String(key)});
    const mocks={react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/components/ui/FormSelect':{default:'FormSelect'},'@/components/ui/PlannerDialog':{default:props=>jsx('dialog',{...props,hidden:!props.open}),plannerDialogHeader:'header',plannerDialogClose:'close'},'lucide-react':icons,'@/components/builder/TripPlanner/StopSelectPicker':{default:'Picker',__esModule:true}};
  for(const name of ['QuantityStepperControl','RemoveItemControl'])mocks['@/components/builder/'+name]={default:loadSource('components/builder/'+name+'.tsx',{'react/jsx-runtime':mocks['react/jsx-runtime']}).default,__esModule:true};
    const {default:Workspace}=loadSource(file,mocks);
    const render=()=>{cursor=0;return Workspace({rows:inputRows,target:selected,onTarget:t=>{selected=t;targets.push(t);},onAdd:k=>added.push(k),summary:[{label:'Food',value:'Unknown',detail:'1 item · Weight missing'},{label:'Water',value:'0.5 L',detail:'1 L capacity'},{label:'Fuel',value:'Unknown',detail:'1 supply · Amount missing'}],children:jsx('span',{children:'mounted editor'}),archiveCount:2,onFoodQuantity:(id,d)=>steps.push([id,d]),onSetFoodQuantity:directQuantity?(id,v)=>quantities.push([id,v]):undefined,onRemove:row=>removed.push(row.id),active});};
    const nodes=()=>{const tree=render();if(!mounted){mounted=true;effects.splice(0).forEach(fn=>fn());return walk(render());}return walk(tree);};
    const button=(label)=>{const found=nodes().find(n=>n.type==='button'&&(n.props['aria-label']===label||flatten(n).trim()===label));assert.ok(found,`Missing button: ${label}`);return found;};
    const click=label=>button(label).props.onClick();
    const category=label=>button(label==='All'?'All items':label).props.onClick();
    const sort=value=>nodes().find(n=>n.type==='FormSelect'&&n.props['aria-label']==='Sort inventory').props.onChange({target:{value}});
    const search=value=>nodes().find(n=>n.props['aria-label']==='Search all inventory').props.onChange({target:{value}});
    const attention=checked=>nodes().find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked}});
    const text=()=>nodes().map(flatten).join(' ');
    const oldRAF=global.requestAnimationFrame;const oldWindow=global.window;const oldQueue=global.queueMicrotask;global.requestAnimationFrame=()=>0;global.queueMicrotask=fn=>fn();global.window={addEventListener:()=>{},removeEventListener:()=>{},localStorage:{getItem:key=>{if(blockedStorage)throw Error("blocked");return storage.get(key)??null;},setItem:(key,value)=>{if(blockedStorage)throw Error("blocked");storage.set(key,value);}}};
    return {nodes,button,click,category,sort,search,attention,text,added,targets,steps,removed,quantities,render,restore:()=>{global.requestAnimationFrame=oldRAF;global.window=oldWindow;global.queueMicrotask=oldQueue;}};
  }
  test('All defaults to one flat list with category navigation and contextual actions',()=>{
   const w=workspace();try{const n=w.nodes();assert.equal(n.filter(x=>x.type==='ul').length,1);assert.equal(n.filter(x=>x.type==='li').length,4);assert.equal(n.filter(x=>x.props['data-inventory-group-header']).length,0);assert.ok(w.button('All items').props['aria-pressed']);assert.match(w.text(),/Linked from Builder/);assert.match(w.text(),/Not set/);assert.doesNotMatch(w.text(),/Batch edit food|Recently removed/);assert.equal(n.filter(x=>x.type==='button'&&x.props['aria-label']?.startsWith('Edit ')).length,4);}finally{w.restore();}
  });

  test('category-specific fields and archive/batch actions are retained; tabs reset the editor',()=>{
   const w=workspace();try{w.category('Food');assert.match(w.text(),/Scheduled/);assert.match(w.text(),/Unassigned/);assert.doesNotMatch(w.text(),/Canister/);w.click('Batch edit food');assert.deepEqual(w.targets.at(-1),{kind:'food-batch-edit'});w.click('Recently removed (2)');assert.deepEqual(w.targets.at(-1),{kind:'food-trash'});w.category('Water');assert.equal(w.targets.at(-1),null);assert.match(w.text(),/Capacity/);assert.doesNotMatch(w.text(),/Batch edit food/);w.category('Fuel');assert.match(w.text(),/Available/);assert.match(w.text(),/Day 2/);}finally{w.restore();}
  });
  test('item name and pencil open same editor, quantity steppers remain wired',()=>{
   const w=workspace();try{w.click('Oatmeal');assert.deepEqual(w.targets.at(-1),{kind:'food',id:'f'});assert.match(w.text(),/mounted editor/);w.click('Close editor for Oatmeal');assert.equal(w.targets.at(-1),null);w.click('Edit Oatmeal');assert.deepEqual(w.targets.at(-1),{kind:'food',id:'f'});w.click('Increase Oatmeal');w.click('Decrease Oatmeal');assert.deepEqual(w.steps,[['f',1],['f',-1]]);w.click('Close inventory editor');assert.equal(w.targets.at(-1),null);}finally{w.restore();}
  });
  test('global add from any category and empty-state add use original typed handlers',()=>{
   const w=workspace();try{w.click('Add item');w.click('My Foods');assert.deepEqual(w.targets.at(-1),{kind:'food-library'});w.category('Water');w.click('Add item');w.click('Water container');assert.deepEqual(w.added,['container']);w.category('Equipment');w.click('Add item');w.click('Water filter');assert.deepEqual(w.added,['container','filter']);w.category('Fuel');w.click('Add item');w.click('Batch add food');assert.deepEqual(w.targets.at(-1),{kind:'food-batch-add'});assert.match(w.text(),/Oatmeal/);assert.doesNotMatch(w.text(),/Canister/);}finally{w.restore();}
   const empty=workspace({inputRows:[]});try{empty.click('Add equipment');empty.click('Water treatment supply');assert.deepEqual(empty.added,['treatment']);}finally{empty.restore();}
  });

  test('search, attention filter, reset, empty category and inactive editor visibility work',()=>{
   const w=workspace();try{w.search('breakfast');assert.match(w.text(),/Oatmeal/);assert.doesNotMatch(w.text(),/Canister/);w.click('Clear search');w.attention(true);assert.match(w.text(),/Canister/);assert.doesNotMatch(w.text(),/Bottle/);w.attention(false);assert.match(w.text(),/Bottle/);w.search('not a real item');assert.match(w.text(),/No matching items/);w.click('Clear filters');assert.match(w.text(),/Bottle/);}finally{w.restore();}
   const empty=workspace({inputRows:[]});try{assert.match(empty.text(),/Your inventory is empty/);empty.category('Water');assert.match(empty.text(),/No water containers yet/);empty.click('Add water');assert.deepEqual(empty.added,['container']);}finally{empty.restore();}
   const inactive=workspace({active:false});try{assert.match(inactive.text(),/mounted editor/);assert.equal(inactive.nodes().some(n=>n.props['aria-label']==='Search all inventory'),false);assert.equal(inactive.nodes().filter(n=>n.type==='aside').length,0);}finally{inactive.restore();}
  });

  // v172: Builder row markup and alternative grid use the same state and actions.
  test('row defaults to flat workspace and uses a single column header; grouped mode retains empty groups',()=>{
   const w=workspace({inputRows:rows.filter(r=>r.group!=="water")});try{const n=w.nodes();assert.ok(n.some(x=>x.props['data-inventory-view']==='row'));assert.equal(n.filter(x=>x.props['data-inventory-columns']).length,1);assert.ok(n.some(x=>x.props.className?.includes('rounded-full border border-gray-300 bg-white')));assert.ok(n.some(x=>x.type==='aside'));assert.equal(n.filter(x=>x.type==='li').length,3);w.sort('grouped');assert.equal(w.nodes().filter(x=>x.props['data-inventory-group-header']).length,4);w.click('Add water');assert.deepEqual(w.added,['container']);}finally{w.restore();}
  });

  test('grid switches without losing search, selection or quantity actions; same item IDs',()=>{
   const w=workspace();try{
   w.click('Oatmeal');w.click('Grid view');assert.ok(w.nodes().some(x=>x.props['data-inventory-view']==='grid'));
   assert.equal(w.button('Grid view').props['aria-pressed'],true);assert.match(w.text(),/mounted editor/);assert.ok(w.button('Close editor for Oatmeal'));
   w.click('Increase Oatmeal');w.click('Decrease Oatmeal');assert.deepEqual(w.steps,[['f',1],['f',-1]]);
   w.click('Close editor for Oatmeal');w.click('Edit Bottle');assert.deepEqual(w.targets.at(-1),{kind:'container',id:'w'});
   w.nodes().find(n=>n.props['aria-label']==='Search all inventory').props.onChange({target:{value:'breakfast'}});
   assert.match(w.text(),/Oatmeal/);assert.doesNotMatch(w.text(),/Canister/);w.click('Row view');assert.match(w.text(),/Oatmeal/);assert.doesNotMatch(w.text(),/Canister/);
   }finally{w.restore();}
  });
  test('grid preference persists across mount and invalid/blocked storage safely defaults to rows',()=>{
   const storage=new Map();const a=workspace({storage});try{a.click('Grid view');assert.equal(storage.get('trailpicker.inventory.view'),'grid');}finally{a.restore();}
   const b=workspace({storage});try{assert.equal(b.button('Grid view').props['aria-pressed'],true);b.click('Row view');assert.equal(storage.get('trailpicker.inventory.view'),'row');}finally{b.restore();}
   const c=workspace({storage:new Map([['trailpicker.inventory.view','bad']])});try{assert.equal(c.button('Row view').props['aria-pressed'],true);}finally{c.restore();}
   const d=workspace({blockedStorage:true});try{assert.equal(d.button('Row view').props['aria-pressed'],true);d.click('Grid view');assert.equal(d.button('Grid view').props['aria-pressed'],true);}finally{d.restore();}
  });
  test('grid keeps contextual editors, global add and missing quantities/linked weight semantics',()=>{
   const w=workspace();try{w.click('Grid view');assert.match(w.text(),/In Builder/);assert.match(w.text(),/Not set/);w.category('Food');assert.match(w.text(),/Scheduled/);w.click('Batch edit food');assert.deepEqual(w.targets.at(-1),{kind:'food-batch-edit'});w.category('Water');w.click('Add item');w.click('Water container');assert.deepEqual(w.added,['container']);w.category('Equipment');w.click('Add item');w.click('Water filter');assert.deepEqual(w.added,['container','filter']);}finally{w.restore();}
  });

  test('both layouts use the shared Builder delete and stepper controls, with blocked states',()=>{
   const w=workspace({inputRows:[{...rows[0],stepQuantity:1,decreaseDisabled:true},{...rows[3],removeBlocked:'Remove in Builder'}]});try{
   for(const view of ['Row view','Grid view']){w.click(view);assert.equal(w.button('Decrease Oatmeal').props.disabled,true);assert.equal(w.button('Remove Stove').props.disabled,true);assert.equal(w.button('Remove Stove').props.title,'Remove in Builder');w.click('Remove Oatmeal');assert.equal(w.button('Remove Oatmeal').props.disabled,false);assert.equal(flatten(w.button('Remove Oatmeal')).trim(),'×');assert.ok(!w.nodes().some(n=>n.props['aria-label']==='Inventory settings'));}
   assert.deepEqual(w.removed,['f','f']);
   }finally{w.restore();}
  });

  test('101 food items collapse in optional grouping; non-sticky rail and grid preserve state',()=>{
   const foods=Array.from({length:101},(_,i)=>({...rows[0],id:`food-${i}`,name:`Food ${i+1}`,knownWeightGrams:50,weight:'50 g',weightIncomplete:false}));
   const w=workspace({inputRows:[...foods,...rows.slice(1)]});try{assert.equal(w.nodes().filter(n=>n.type==='li').length,104);assert.ok(w.nodes().some(n=>n.props['aria-label']==='Inventory navigation'));assert.ok(!w.nodes().some(n=>n.props.className?.split?.(' ').includes('sticky')));w.sort('grouped');w.click('Collapse Food');assert.equal(w.nodes().filter(n=>n.type==='li').length,3);w.click('Grid view');assert.equal(w.nodes().filter(n=>n.type==='li').length,3);w.click('Expand Food');assert.equal(w.nodes().filter(n=>n.type==='li').length,104);w.click('Collapse Food');w.category('Food');assert.equal(w.nodes().filter(n=>n.type==='li').length,101);assert.equal(w.nodes().find(n=>n.props['aria-label']==='Sort inventory').props.value,'original');}finally{w.restore();}
  });

  test('search expands a collapsed matching group, clearing restores collapsed state',()=>{
   const w=workspace();try{w.sort('grouped');w.click('Collapse Food');const input=()=>w.nodes().find(n=>n.props['aria-label']==='Search all inventory');input().props.onChange({target:{value:'oatmeal'}});assert.ok(w.button('Edit Oatmeal'));assert.equal(w.button('Collapse Food').props.disabled,true);w.click('Clear search');assert.ok(w.button('Expand Food'));assert.ok(!w.nodes().some(n=>n.props['aria-label']==='Edit Oatmeal'));}finally{w.restore();}
  });
  test('direct quantity entry is wired in both views and rejects invalid text',()=>{
   const w=workspace({directQuantity:true});try{
   for(const view of ['Row view','Grid view']){w.click(view);const input=w.nodes().find(n=>n.props['aria-label']==='Quantity for Oatmeal');assert.ok(input);assert.equal(String(input.props.defaultValue),'4');
   const field={value:'250.125'};input.props.onBlur({currentTarget:field});assert.deepEqual(w.quantities.at(-1),['f',250.125]);
   for(const value of ['','-1','10001','Infinity','1.0001','1e3']){const invalid={value};input.props.onBlur({currentTarget:invalid});assert.equal(invalid.value,'4');}
   const field2={value:'6',blur:()=>{}};input.props.onKeyDown({key:'Escape',currentTarget:field2,preventDefault:()=>{}});assert.equal(field2.value,'4');}
   assert.equal(w.quantities.length,2);
   }finally{w.restore();}
  });
  test('Food group batch actions open existing batch editor without changing the view',()=>{const w=workspace();try{w.sort('grouped');w.click('Batch edit food');assert.deepEqual(w.targets.at(-1),{kind:'food-batch-edit'});assert.equal(w.button('Row view').props['aria-pressed'],true);}finally{w.restore();}});

  // v175: visual hierarchy changes are intentional, but both layouts retain actions.
  test('category headers show counts and separately counted subtotal without duplicating add or batch controls',()=>{
   const w=workspace({inputRows:[{...rows[0],knownWeightGrams:200,weight:'200 g',weightIncomplete:false},rows[3]]});try{
   w.sort('grouped');
   for(const view of ['Row view','Grid view']){
   w.click(view);const n=w.nodes();assert.equal(n.filter(x=>x.props['data-inventory-group-header']===true).length,4);
   assert.match(w.text(),/1 item/);assert.match(w.text(),/200 g/);assert.match(w.text(),/Weight in Builder/);
   assert.equal(n.filter(x=>x.type==='button'&&flatten(x).trim()==='Batch edit food').length,1);
   assert.equal(n.filter(x=>x.type==='button'&&x.props['aria-label']==='Add water').length,1);
   assert.equal(w.button('Add water').props.className,w.button('Add food').props.className);
   }
   w.category('Food');assert.equal(w.nodes().filter(x=>x.type==='button'&&flatten(x).trim()==='Batch edit food').length,1);w.click('Recently removed (2)');assert.deepEqual(w.targets.at(-1),{kind:'food-trash'});
   }finally{w.restore();}
  });
  test('column labels render once only in row view with visible records',()=>{
   const w=workspace();try{assert.equal(w.nodes().filter(x=>x.props['data-inventory-columns']===true).length,1);w.click('Grid view');assert.equal(w.nodes().filter(x=>x.props['data-inventory-columns']===true).length,0);w.click('Row view');w.nodes().find(n=>n.props['aria-label']==='Search all inventory').props.onChange({target:{value:'no such item'}});assert.equal(w.nodes().filter(x=>x.props['data-inventory-columns']===true).length,0);assert.match(w.text(),/No matching items/);}finally{w.restore();}
  });

  test('mobile category selector shares desktop category state and clears editor when navigating',()=>{const w=workspace();try{w.click('Edit Oatmeal');w.nodes().find(n=>n.props['aria-label']==='Inventory category').props.onChange({target:{value:'water'}});assert.equal(w.targets.at(-1),null);assert.ok(w.button('Water').props['aria-pressed']);assert.equal(w.nodes().filter(n=>n.type==='li').length,1);w.category('All');assert.equal(w.nodes().find(n=>n.props['aria-label']==='Inventory category').props.value,'all');}finally{w.restore();}});
  test('known inventory weight excludes linked and explicitly excluded weight, and missing totals remain flagged',()=>{const w=workspace({inputRows:[{...rows[0],knownWeightGrams:200,weight:'200 g',weightIncomplete:false,attention:false},{...rows[1],knownWeightGrams:500,weight:'Excluded'},{...rows[2],knownWeightGrams:0,weightIncomplete:true},{...rows[3],knownWeightGrams:1000}]});try{const rail=w.nodes().find(n=>n.type==='aside');assert.match(flatten(rail),/Known inventory weight 200 g/);assert.ok(w.nodes().some(n=>n.props.title==='Weight total incomplete'));assert.match(flatten(rail),/1\s+item needs\s+details/);}finally{w.restore();}});
  test('needs-details count and filter include incomplete weights even if row attention is false',()=>{const w=workspace({inputRows:[{...rows[0],attention:false,weightIncomplete:true},{...rows[1],knownWeightGrams:500},{...rows[3]}]});try{w.attention(true);assert.equal(w.nodes().filter(n=>n.type==='li').length,1);assert.match(w.text(),/1\s+item needs\s+details/);}finally{w.restore();}});
}



