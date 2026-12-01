const test=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const jsx=(type,props)=>({type,props:props??{}});
const Editor=loadSource('components/builder/FuelPlanningSection.tsx',{
 'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},
 'lucide-react':new Proxy({}, {get:(_,name)=>String(name)}),
 '@/components/builder/TripPlanner/StopSelectPicker':{default:'Picker'},
 '@/components/builder/FuelMealsSection':{CookingEquipmentSection:'Equipment'},
}).default;
const {validateFuelPlan,projectFuelPlan,fuelCategory,countsFuelContents,FUEL_TYPES}=loadSource('lib/fuel-system.ts');
const {addInventoryRecord}=loadSource('lib/inventory-workspace.ts');
const {assessStoveSupply}=loadSource('lib/fuel-meals.ts');
const {auditFuelPlan}=loadSource('lib/fuel-audit.ts');
const supply=(overrides={})=>({id:'s',name:'Supply',fuelType:'other',containerType:'other',capacityGrams:null,startingGrams:null,tareGrams:null,countContainerInPack:false,countContentsInPack:true,...overrides});
const plan=s=>({mode:'supplies',version:1,supplies:[s],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:null}],reserveGrams:0,countContentsInPack:true,events:[]});
const gear={id:'g',name:'Builder fuel',category:'Cooking',subcategorySlug:'fuel',quantity:1,weightClass:'base',gramsEach:250};
const walk=n=>Array.isArray(n)?n.flatMap(walk):n&&typeof n==='object'&&n.props?[n,...walk(n.props.children)]:[];
function mount(p,lines=[]){const changes=[];const tree=Editor({inventoryTarget:{kind:'fuel',id:p.supplies[0].id},fuel:p,days:[{id:'d1'},{id:'d2'}],gear:lines,onChange:v=>changes.push(v)});const nodes=walk(tree);return {tree,changes,nodes,picker:label=>nodes.find(n=>n.type==='Picker'&&n.props.label===label),amount:()=>nodes.find(n=>n.type==='input'&&n.props.type==='number')};}
test('manual new supply has four primary fields and four capitalized fuel categories',()=>{
 const p=addInventoryRecord({foods:[],meals:[]},'fuel','s').fuelPlan;
 const m=mount(p);assert.equal(p.supplies[0].fuelType,'canister-gas');assert.equal(m.picker('Fuel type').props.value,'canister-gas');
 assert.deepEqual(m.picker('Fuel type').props.options.map(x=>x.label),['Canister gas','Liquid fuel','Solid fuel','Other']);
 assert.equal(m.nodes.filter(n=>n.type==='input'||n.type==='Picker').length,4);
 assert.doesNotMatch(JSON.stringify(m.tree),/Advanced details|Available from|Container type|Empty container weight|Contents weight|Full capacity|Notes/);
 assert.equal(m.amount().props.value,'');assert.equal(m.amount().props.placeholder,'Unknown');assert.deepEqual(m.changes,[]);
 assert.doesNotThrow(()=>validateFuelPlan(p));
});
test('every legacy fuel category maps without modifying the saved exact fuel or other metadata',()=>{
 for(const [type,category] of [['isobutane-mix','canister-gas'],['propane','canister-gas'],['butane','canister-gas'],['white-gas','liquid-fuel'],['alcohol','liquid-fuel'],['solid','solid-fuel'],['wood','solid-fuel'],['other','other']]){
  const s=supply({fuelType:type,containerType:'bottle',capacityGrams:500,tareGrams:50,startingGrams:150,availableDayId:'d2',notes:'legacy',countContainerInPack:true,countContentsInPack:false});const p=plan(s),before=structuredClone(p),m=mount(p);
  assert.equal(fuelCategory(type),category);assert.equal(m.picker('Fuel type').props.value,category);
  m.picker('Fuel type').props.onChange(category);assert.deepEqual(m.changes,[]);
  m.amount().props.onChange({target:{value:'125'}});assert.deepEqual(m.changes[0].supplies[0],{...s,startingGrams:125});assert.deepEqual(p,before);assert.doesNotThrow(()=>validateFuelPlan(m.changes[0],['d1','d2']));
 }
});
test('changing broad category does not assert a specific fuel or change saved container/accounting data',()=>{
 const s=supply({fuelType:'propane',containerType:'cartridge',capacityGrams:250,startingGrams:100,notes:'saved'}),m=mount(plan(s));
 m.picker('Fuel type').props.onChange('liquid-fuel');assert.deepEqual(m.changes[0].supplies[0],{...s,fuelType:'liquid-fuel'});assert.doesNotThrow(()=>validateFuelPlan(m.changes[0]));
 assert.ok(!FUEL_TYPES.includes('liquid-fuel'));m.picker('Fuel type').props.onChange('bogus');assert.equal(m.changes.length,1);
});
test('unknown and zero starting fuel stay distinct',()=>{const m=mount(plan(supply({startingGrams:100})));m.amount().props.onChange({target:{value:''}});m.amount().props.onChange({target:{value:'0'}});assert.equal(m.changes[0].supplies[0].startingGrams,null);assert.equal(m.changes[1].supplies[0].startingGrams,0);});
test('legacy weight basis remains unchanged; new links require confirmation instead of guessing',()=>{
 const p=plan(supply({startingGrams:100})),m=mount(p,[gear]);m.picker('Linked Builder gear (optional)').props.onChange('g');const linked=m.changes[0];assert.equal(linked.supplies[0].countContentsInPack,undefined);
 const next=mount(linked,[gear]);assert.equal(next.picker('Builder weight').props.value,'unconfirmed');next.picker('Builder weight').props.onChange('full');assert.equal(countsFuelContents(next.changes[0],next.changes[0].supplies[0]),false);next.picker('Builder weight').props.onChange('empty');assert.equal(countsFuelContents(next.changes[1],next.changes[1].supplies[0]),true);
 const legacy=plan(supply({linkedGearItemId:'g',countContentsInPack:undefined,startingGrams:100}));const l=mount(legacy,[gear]);assert.equal(l.picker('Builder weight').props.value,'unconfirmed');assert.deepEqual(l.changes,[]);assert.equal(countsFuelContents(legacy,legacy.supplies[0]),true);
});
test('generic categories never certify stove compatibility, known incompatible exact types still warn',()=>{
 const stove={id:'st',name:'Stove',compatibleFuelTypes:['propane'],compatibleContainerTypes:['canister']};
 const s=supply({fuelType:'canister-gas',containerType:'canister',startingGrams:100});
 assert.match(assessStoveSupply(stove,s).join(' '),/not verified/);
 const p=plan(s);p.stoves=[stove];p.events=[{id:'e',dayId:'d1',order:1,kind:'consume',supplyId:'s',stoveId:'st',grams:10}];
 const codes=p=>auditFuelPlan(p,{dayIds:['d1','d2']}).issues.map(i=>i.code);
 assert.ok(codes(p).includes('fuel-type-unverified'));assert.ok(!codes(p).includes('fuel-incompatible'));
 p.supplies[0].fuelType='alcohol';assert.ok(codes(p).includes('fuel-incompatible'));
});
test('old capacity remains enforceable and is removed only by explicit user choice',()=>{
 const s=supply({capacityGrams:100,startingGrams:50,notes:'keep'}),m=mount(plan(s));assert.equal(m.amount().props.max,100);
 const clear=m.nodes.find(n=>n.type==='button'&&n.props.children==='Remove recorded limit');assert.ok(clear);clear.props.onClick();assert.deepEqual(m.changes[0].supplies[0],{...s,capacityGrams:null});
});
test('generic supply remains usable by the unchanged mass ledger',()=>{
 const p=plan(supply({fuelType:'liquid-fuel',startingGrams:100}));p.days[0].gramsUsed=20;const result=projectFuelPlan(validateFuelPlan(p),['d1','d2']);assert.equal(result.days[0].endGrams,80);
});
