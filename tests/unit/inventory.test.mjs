// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';


const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// unified inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  
  const {loadSource}=require('./helpers/load-source.cjs');

  
  const {inventoryRows,filterInventoryRows,addInventoryRecord,stepInventoryFood}=loadSource('lib/inventory-workspace.ts');
  const f={id:'f',name:'Oatmeal',unitType:'item',startingUnits:4,gramsPerUnit:50,countInPack:true,notes:'Breakfast'};
  const w={id:'w',name:'Bottle',capacityL:1,startingLiters:0.5,kind:'clean',linkedGearItemId:'bottle'};
  const fuel={id:'s',name:'Fuel record',fuelType:'other',containerType:'other',capacityGrams:null,startingGrams:null,tareGrams:null,countContainerInPack:false,linkedGearItemId:'canister',availableDayId:'d2'};
  const plan={foods:[f],meals:[],mealEvents:[],water:{startingLiters:0.5,containers:[w],events:[],reserveLiters:0,countInPack:true,filters:[{id:'filter',name:'Filter',remainingCapacityLiters:0,linkedGearItemId:'missing'}]},fuelPlan:{mode:'supplies',version:1,supplies:[fuel],days:[],countContentsInPack:true,reserveGrams:0,stoves:[{id:'stove',name:'Stove record',linkedGearItemId:'stove-gear',compatibleFuelTypes:[]}]}};
  const gear=[{id:'bottle',name:'Bottle',category:'Water',quantity:1,weightClass:'base'},{id:'canister',name:'Canister',category:'Cooking',subcategorySlug:'fuel',quantity:1,weightClass:'base'},{id:'stove-gear',name:'Stove',category:'Cooking',subcategorySlug:'stove',quantity:2,weightClass:'base'}];
  const fmt=n=>`${n} g`;
  test('one projected row per underlying inventory record, with stable IDs and no model mutations',()=>{const before=structuredClone(plan);const rows=inventoryRows(plan,gear,['d1','d2'],fmt);assert.equal(rows.length,5);assert.deepEqual(rows.map(r=>r.id),['f','w','filter','s','stove']);assert.equal(rows[0].weight,'200 g');assert.equal(rows[1].weight,'500 g');assert.equal(rows[3].quantity,'Unknown');assert.equal(rows[3].weight,'Unknown');assert.equal(rows[3].availability,'Day 2');assert.equal(rows[4].weight,'In Builder');assert.equal(rows[4].quantity,'2 items');assert.equal(rows[2].attention,true);assert.deepEqual(plan,before);});
  test('search, category, attention and sorting compose',()=>{const rows=inventoryRows(plan,gear,['d1','d2'],fmt);assert.deepEqual(filterInventoryRows(rows,'food','breakfast',false,'original').map(r=>r.id),['f']);assert.deepEqual(filterInventoryRows(rows,'water','',false,'original').map(r=>r.id),['w']);assert.deepEqual(filterInventoryRows(rows,'equipment','',false,'name').map(r=>r.id),['filter','stove']);assert.deepEqual(filterInventoryRows(rows,'all','',true,'original').map(r=>r.id),['filter','s']);assert.deepEqual(filterInventoryRows(rows,'fuel','no match',false,'name'),[]);});
  test('linked contents and equipment weight are not reported twice',()=>{const p=structuredClone(plan);p.fuelPlan.supplies[0].startingGrams=25;p.fuelPlan.supplies[0].countContentsInPack=false;const rows=inventoryRows(p,gear,['d1','d2'],fmt);assert.equal(rows.find(r=>r.id==='s').weight,'In Builder');p.water.countInPack=false;assert.equal(inventoryRows(p,gear,[],fmt).find(r=>r.id==='w').weight,'Excluded');});
  test('add actions preserve existing records and initialize the proper model without inventing fuel quantities',()=>{const before=structuredClone(plan);let p=plan;for(const kind of ['container','treatment','filter','fuel','stove']){p=addInventoryRecord(p,kind,'new-'+kind);assert.ok(p);assert.equal(inventoryRows(p,gear,['d1','d2'],fmt).find(r=>r.id==='new-'+kind).kind,kind);}assert.equal(p.fuelPlan.supplies[1].startingGrams,null);assert.equal(p.water.startingLiters,0.5);assert.deepEqual(p.meals,plan.meals);assert.deepEqual(p.fuelPlan.days,plan.fuelPlan.days);assert.deepEqual(plan,before);assert.equal(addInventoryRecord({...plan,water:{...plan.water,containers:Array.from({length:24},(_,i)=>({...w,id:String(i)}))}},'container','overflow'),null);});
  test('new blank trip can add each inventory kind; quantity controls are bounded',()=>{let p={foods:[],meals:[]};p=addInventoryRecord(p,'container','w');p=addInventoryRecord(p,'fuel','s');assert.equal(p.water.startingLiters,0);assert.equal(p.fuelPlan.supplies.length,1);const next=stepInventoryFood(plan,'f',1);assert.equal(next.foods[0].startingUnits,5);assert.equal(plan.foods[0].startingUnits,4);assert.equal(stepInventoryFood({...plan,foods:[{...f,startingUnits:0}]},'f',-1).foods[0].startingUnits,0);assert.equal(stepInventoryFood({...plan,foods:[{...f,unitType:'g',startingUnits:20}]},'f',1).foods[0].startingUnits,45);});
  const jsx=(type,props)=>({type,props:props??{}});const icons=new Proxy({}, {get:(_,key)=>String(key)});

  
  const react={useState:initial=>[typeof initial==='function'?initial():initial,()=>{}],useMemo:fn=>fn(),useEffect:()=>{},useRef:x=>({current:x})};
  const mocks={react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/components/ui/FormSelect':{default:'FormSelect'},'lucide-react':icons,'@/components/builder/TripPlanner/StopSelectPicker':{default:'Picker',__esModule:true}};
  for(const name of ['QuantityStepperControl','RemoveItemControl'])mocks['@/components/builder/'+name]={default:loadSource('components/builder/'+name+'.tsx',{'react/jsx-runtime':mocks['react/jsx-runtime']}).default,__esModule:true};
}

// unified inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');

  
  const {loadSource}=require('./helpers/load-source.cjs');
  const {inventoryRows,stepInventoryFood,removeInventoryRecord,inventoryRemovalBlock}=loadSource('lib/inventory-workspace.ts');
  const food={id:'f',name:'Oatmeal',startingUnits:1,gramsPerUnit:40,countInPack:true,unitType:'item'};
  const container={id:'w',name:'Bottle',startingLiters:0.5,capacityL:1,kind:'clean'};
  const supply={id:'s',name:'Fuel',startingGrams:25,capacityGrams:100,tareGrams:10,fuelType:'other',containerType:'other',countContainerInPack:false};
  const stove={id:'t',name:'Stove',compatibleFuelTypes:[]};
  const plan={foods:[food],meals:[],water:{containers:[container],events:[],startingLiters:0.5,reserveLiters:0.25,countInPack:false},fuelPlan:{mode:'supplies',version:1,supplies:[supply],stoves:[stove],days:[],events:[],countContentsInPack:false,reserveGrams:0}};
  const del=(p,kind,id,gear=[])=>removeInventoryRecord(p,gear,kind,id,'2026-11-25T00:00:00.000Z');
  test('quantity limits use underlying values; zero stock remains valid in the editor',()=>{
   assert.equal(stepInventoryFood(plan,'f',-1).foods[0].startingUnits,1);
   assert.equal(stepInventoryFood(plan,'f',1).foods[0].startingUnits,2);
   const row=inventoryRows(plan,[],[],String)[0];assert.equal(row.stepQuantity,1);assert.equal(row.decreaseDisabled,true);assert.equal(row.stepUnit,undefined);
   const bulk={...plan,foods:[{...food,unitType:'g',gramsPerUnit:1,startingUnits:20}]};assert.equal(stepInventoryFood(bulk,'f',-1).foods[0].startingUnits,0);assert.equal(inventoryRows(bulk,[],[],String)[0].stepUnit,'g');
  });

  test('water deletion recalculates starting volume and protects event and resupply references',()=>{
   const next=del(plan,'container','w');assert.equal(next.water.startingLiters,0);assert.equal(next.water.countInPack,false);assert.equal(next.water.reserveLiters,0.25);
   const linked={...plan,water:{...plan.water,events:[{containerId:'w'}]}};assert.throws(()=>del(linked,'container','w'),/linked water/);
   const pickup={...plan,resupplyPlan:{events:[{lines:[{waterContainerId:'w'}]}]}};assert.throws(()=>del(pickup,'container','w'),/linked water/);
  });
  test('manual fuel/stove removal clears existing dependent references but not weight defaults',()=>{
   const linked={...plan,fuelPlan:{...plan.fuelPlan,events:[{id:'a',supplyId:'s'},{id:'b',supplyId:'auto',preferredSupplyId:'s',stoveId:'t'}],days:[{dayId:'d',gramsUsed:2,preferredSupplyId:'s'}],mealBudgets:[{id:'m',stoveId:'t'}]}};
   const a=del(linked,'fuel','s');assert.equal(a.fuelPlan.supplies.length,0);assert.equal(a.fuelPlan.events.length,1);assert.equal(a.fuelPlan.events[0].preferredSupplyId,undefined);assert.equal(a.fuelPlan.days[0].preferredSupplyId,undefined);assert.equal(a.fuelPlan.countContentsInPack,false);
   const b=del(a,'stove','t');assert.equal(b.fuelPlan.stoves.length,0);assert.equal(b.fuelPlan.mealBudgets[0].stoveId,undefined);assert.equal(b.fuelPlan.events[0].stoveId,undefined);
  });
  test('automatic Builder-linked equipment cannot be deleted through the draft',()=>{
   const linked={...plan,fuelPlan:{...plan.fuelPlan,supplies:[{...supply,linkedGearItemId:'g'}],stoves:[{...stove,linkedGearItemId:'h'}]}};
   const gear=[{id:'g',name:'Canister',category:'Cooking',subcategorySlug:'fuel',quantity:1,weightClass:'base'},{id:'h',name:'Stove',category:'Cooking',subcategorySlug:'stove',quantity:1,weightClass:'base'}];
   assert.match(inventoryRemovalBlock(linked,gear,'fuel','s'),/Builder/);assert.throws(()=>del(linked,'stove','t',gear),/Builder/);assert.match(inventoryRows(linked,gear,[],String).find(r=>r.id==='t').removeBlocked,/Builder/);
  });
}

// unified inventory
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const {loadSource}=require('./helpers/load-source.cjs');
  const {inventoryRows,filterInventoryRows,inventoryGroupWeight,setInventoryFoodQuantity}=loadSource('lib/inventory-workspace.ts');
  const foods=[{id:'p',name:'Packets',startingUnits:5,unitType:'packet',gramsPerUnit:40,countInPack:true},{id:'g',name:'Granola',startingUnits:90,unitType:'g',gramsPerUnit:1,countInPack:true},{id:'g2',name:'Rice',startingUnits:250,unitType:'g',gramsPerUnit:1,countInPack:true},{id:'u',name:'Unknown',startingUnits:4,unitType:'packet',gramsPerUnit:null,countInPack:true}];
  const plan={foods,meals:[]};const fmt=n=>`${n} g`;
  test('weight sorting uses numeric grams and moves incomplete weights last; quantity sorts within units',()=>{const r=inventoryRows(plan,[],[],fmt);assert.deepEqual(filterInventoryRows(r,'food','',false,'weight').map(x=>x.id),['g2','p','g','u']);assert.deepEqual(filterInventoryRows(r,'food','',false,'quantity').map(x=>x.id),['g2','g','p','u']);assert.deepEqual(r.map(x=>x.id),['p','g','g2','u']);});
  test('subtotal retains incomplete weight and excludes Builder or excluded rows',()=>{const r=inventoryRows(plan,[],[],fmt);assert.equal(inventoryGroupWeight(r,fmt),'540 g + ?');assert.equal(inventoryGroupWeight([r[0],{weight:'In Builder',knownWeightGrams:900},{weight:'Excluded',knownWeightGrams:100}],fmt),'200 g');assert.equal(inventoryGroupWeight([r[3]],fmt),'Not set');assert.equal(inventoryGroupWeight([],fmt),'0 g');});
  test('direct quantity changes are bounded, precise, immutable and leave linked IDs intact',()=>{const next=setInventoryFoodQuantity(plan,'g',123.4567);assert.equal(next.foods[1].startingUnits,123.457);assert.equal(plan.foods[1].startingUnits,90);assert.equal(next.foods[0],plan.foods[0]);assert.equal(setInventoryFoodQuantity(plan,'g',0).foods[1].startingUnits,0);for(const value of [NaN,Infinity,-1,10001])assert.equal(setInventoryFoodQuantity(plan,'g',value),plan);});
}

