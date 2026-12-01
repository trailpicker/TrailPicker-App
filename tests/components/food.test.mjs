// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));


// meal autosave
{
  const require = suiteRequire;
  const {test}=require('node:test');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');const path=require('node:path');const ts=require('typescript');const Module=require('node:module');
  const root=path.resolve(testDirectory,'..');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
  const draft='components/builder/TripFoodDraft.tsx';
  // Exercise the provider with deterministic timers and a small hook harness.
  function harness(){
   const hooks=[], cleanups=[], timers=new Map(), calls=[], messages=[], events=new Map();let index=0, id=0, refreshes=0, trip={id:'trip',days:[{id:'d1',date:'2026-01-01'},{id:'d2',date:'2026-01-02'}],tripLogistics:{foods:[],meals:[]}};
   const react={useMemo:fn=>{index++;return fn();},createContext:()=>({Provider:'provider'}),useRef:v=>{const i=index++;return hooks[i]??(hooks[i]={current:v});},useState:v=>{const i=index++;if(!(i in hooks))hooks[i]=typeof v==='function'?v():v;return [hooks[i],next=>{hooks[i]=typeof next==='function'?next(hooks[i]):next;}];},useCallback:(fn,deps)=>{const i=index++;if(!hooks[i]||!deps.every((v,j)=>Object.is(v,hooks[i].deps[j])))hooks[i]={fn,deps};return hooks[i].fn;},useEffect:(fn,deps)=>{const i=index++;if(!hooks[i]||!deps.every((v,j)=>Object.is(v,hooks[i][j]))){cleanups[i]?.();hooks[i]=deps;cleanups[i]=fn();}}};
   const router={refresh:()=>{refreshes++;}};
   const filename=path.join(root,draft), m=new Module(filename);
   const stubs={react,'react/jsx-runtime':{jsx:(_type,props)=>props.value},'next/navigation':{useRouter:()=>router},'@/lib/tracked-build-actions':{saveTripFoodPlan:form=>new Promise((resolve,reject)=>calls.push({plan:JSON.parse(form.get('foodPlan')),resolve,reject}))},'@/lib/build-save-status':{isBuildReplacement:(event,id,epoch)=>typeof event.detail==='string'?event.detail===id:event.detail?.buildId===id&&event.detail.draftEpoch!==epoch,markBuildDirty:()=>messages.push('dirty'),clearBuildDirty:()=>messages.push('saved'),failBuildSave:()=>messages.push('error')},'@/lib/food-plan':{readFoodPlan:v=>v},'@/lib/trip-planner':{readWaypoints:v=>v??[]},'@/lib/consumables-report':require('./helpers/load-source.cjs').loadSource('lib/consumables-report.ts'),'@/lib/water-itinerary':require('./helpers/load-source.cjs').loadSource('lib/water-itinerary.ts'),'@/lib/resupply-logistics':require('./helpers/load-source.cjs').loadSource('lib/resupply-logistics.ts'),'@/lib/resupply-edit':require('./helpers/load-source.cjs').loadSource('lib/resupply-edit.ts'),'@/lib/fuel-builder-links':require('./helpers/load-source.cjs').loadSource('lib/fuel-builder-links.ts')};
   m.require=name=>{if(name in stubs)return stubs[name];throw Error(name);};
   const compiled=ts.transpileModule(read(draft),{fileName:filename,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
   // Inject local timer/window mocks into the module without touching global timers.
   global.__v155Timer={set:fn=>{timers.set(++id,fn);return id;},clear:n=>timers.delete(n),window:{addEventListener:(k,fn)=>events.set(k,fn),removeEventListener:k=>events.delete(k)}};
   m._compile('const setTimeout=global.__v155Timer.set,clearTimeout=global.__v155Timer.clear,window=global.__v155Timer.window;\n'+compiled,filename);
   delete global.__v155Timer;
   function render(){index=0;return m.exports.TripFoodDraftProvider({trip,children:null,pack:{baseGrams:0,consumableGrams:0,lines:[]}});}
   return {render,calls,messages,timers,flush:()=>{const jobs=[...timers.values()];timers.clear();jobs.forEach(fn=>fn());},unmount:()=>cleanups.forEach(fn=>fn?.()),replace:()=>events.get('trailpicker:build-replaced')?.({detail:'trip'}),refreshes:()=>refreshes};
  }
  const plan=n=>({foods:[],mealEvents:[{id:'meal',serves:n}]});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  test('no hydration save; manual inventory changes remain manual',async()=>{const h=harness();let c=h.render();h.flush();assert.equal(h.calls.length,0);c.updatePlan(plan(1));h.flush();assert.equal(h.calls.length,0);const done=h.render().save();assert.equal(h.calls.length,1);h.calls[0].resolve();await done;assert.equal(h.render().dirty,false);});
  test('meal changes debounce and newer edits during a save are serialized',async()=>{const h=harness();const c=h.render();c.updatePlan(plan(1),true);c.updatePlan(plan(2),true);assert.equal(h.timers.size,1);h.flush();assert.equal(h.calls.length,1);assert.equal(h.calls[0].plan.mealEvents[0].serves,2);h.render().updatePlan(plan(3),true);assert.equal(h.calls.length,1);h.calls[0].resolve();await tick();assert.equal(h.calls.length,2);assert.equal(h.calls[1].plan.mealEvents[0].serves,3);assert.equal(h.render().dirty,true);h.calls[1].resolve();await tick();assert.equal(h.render().dirty,false);});
  test('failure retains draft and a subsequent meal edit retries',async()=>{const h=harness();h.render().updatePlan(plan(1),true);h.flush();h.calls[0].reject(Error('offline'));await tick();assert.equal(h.render().dirty,true);assert.equal(h.render().status,'offline');assert.ok(h.messages.includes('error'));h.render().updatePlan(plan(2),true);h.flush();h.calls[1].resolve();await tick();assert.equal(h.render().dirty,false);});
  test('restore permanently invalidates the old provider; ordinary navigation flushes a current pending edit',async()=>{const old=harness();old.render().updatePlan(plan(1),true);old.replace();old.flush();old.render().updatePlan(plan(2),true);old.unmount();assert.equal(old.calls.length,0);const fresh=harness();fresh.render().updatePlan(plan(2),true);fresh.unmount();assert.equal(fresh.calls.length,1);fresh.calls[0].resolve();await tick();});
  test('an in-flight old response cannot start another autosave after replacement',async()=>{const h=harness();h.render().updatePlan(plan(1),true);h.flush();assert.equal(h.calls.length,1);h.render().updatePlan(plan(2),true);h.replace();h.calls[0].resolve({editToken:'old-result',plan:plan(1)});await tick();h.flush();assert.equal(h.calls.length,1);assert.equal(h.refreshes(),0);assert.equal(h.render().dirty,false);});

  const waterPlan=()=>({startingLiters:0,countInPack:true,reserveLiters:0,containers:[{id:'b',name:'Bottle',kind:'clean',capacityL:1,startingLiters:0}],events:[{id:'f',dayId:'d1',position:1,kind:'refill',containerId:'b',liters:.5,waypointId:'w',sourceQuality:'unknown'}]});
  const movedRoute=[{id:'w',kind:'water',dayId:'d2',name:'Creek'}];
  const resultFor=(water)=>({water,points:movedRoute,dayIds:['d1','d2'],redirects:{}});
  test('route write barrier rejects unsaved plan and does not lose that draft',async()=>{const h=harness();h.render().updatePlan({...plan(2),water:waterPlan()});let called=false;await assert.rejects(h.render().runRouteSave(async()=>{called=true;return resultFor(waterPlan());},[]),/Save your changes/);assert.equal(called,false);assert.equal(h.render().dirty,true);assert.equal(h.render().plan.mealEvents[0].serves,2);});
  test('route transaction result rebases a newer food-only edit before the next autosave',async()=>{const h=harness();let finish;const route=h.render().runRouteSave(()=>new Promise(resolve=>finish=resolve),[]);h.render().updatePlan(current=>({...current,...plan(3)}),true);h.flush();assert.equal(h.calls.length,0);const water=waterPlan();water.events[0].dayId='d2';finish(resultFor(water));await route;assert.equal(h.render().plan.mealEvents[0].serves,3);assert.deepEqual(h.render().plan.water,water);assert.deepEqual(h.render().report.route,movedRoute);h.flush();assert.equal(h.calls.length,1);assert.equal(h.calls[0].plan.water.events[0].dayId,'d2');h.calls[0].resolve();await tick();assert.equal(h.render().dirty,false);});
  test('a water edit during the route transaction is re-anchored without replacing its new amount',async()=>{const h=harness();let finish;const route=h.render().runRouteSave(()=>new Promise(resolve=>finish=resolve),[]);const newer=waterPlan();newer.events[0].liters=.9;h.render().updatePlan(current=>({...current,water:newer}),true);const canonical=waterPlan();canonical.events[0].dayId='d2';finish(resultFor(canonical));await route;assert.equal(h.render().plan.water.events[0].liters,.9);assert.equal(h.render().plan.water.events[0].dayId,'d2');h.flush();assert.equal(h.calls[0].plan.water.events[0].liters,.9);h.calls[0].resolve();await tick();});
  test('a newly introduced event cannot be silently detached by an already-running route save',async()=>{const h=harness();let finish;const route=h.render().runRouteSave(()=>new Promise(resolve=>finish=resolve),[]);h.render().updatePlan(current=>({...current,water:waterPlan()}),true);finish({water:undefined,points:[],dayIds:['d1','d2'],redirects:{}});await route;h.flush();assert.equal(h.calls.length,0);assert.equal(h.render().plan.water.events[0].waypointId,'w');assert.match(h.render().status,/Resolve them/);assert.equal(h.render().dirty,true);});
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
  void (fs.readFileSync(path.join(root,'components/builder/MealPlanningSection.tsx'),'utf8'));
  function harness(){
   let cursor=0,closed=false;const states=[];
   const react={useState:init=>{const i=cursor++;if(!(i in states))states[i]=typeof init==='function'?init():init;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useRef:v=>{const i=cursor++;return states[i]??(states[i]={current:v});},useMemo:fn=>fn(),useEffect:()=>{}};
   const jsx=(type,props)=>({type,props});
   const component=load('components/builder/MealPlanningSection.tsx',{'react':react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'lucide-react':new Proxy({}, {get:(_,name)=>String(name)}),'@/lib/meal-template-actions':{},'./MyMealsTripPicker':{default:'picker'},'../ui/Select':{default:'Select'},'./FuelMealsSection':{default:'MealFuelEditor'},'@/lib/meal-itinerary':{mealLocationChoices:(points,days,dayId)=>points.filter(p=>p.dayId===dayId)}}).default;
   const days=[{id:'d1',date:new Date('2026-11-21')},{id:'d2',date:new Date('2026-11-22')}];
   let plan={...model.emptyFoodPlan(),foods:[{id:'oats',name:'Oats',unitType:'g',startingUnits:500,gramsPerUnit:1,countInPack:true},{id:'coffee',name:'Coffee',unitType:'packet',startingUnits:4,gramsPerUnit:10,countInPack:true}]};
   const render=()=>{cursor=0;return component({buildId:'b',plan,onChange:p=>{plan=p;},days,route:[{id:'camp',dayId:'d2',name:'Camp'}],gear:[],people:2,selectedDayId:'d2',onClose:()=>{closed=true;}});};
   const all=(node,predicate)=>{if(Array.isArray(node))return node.flatMap(n=>all(n,predicate));if(!node||typeof node!=='object'||!node.props)return [];return [...(predicate(node)?[node]:[]),...all(node.props.children,predicate)];};
   const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):typeof node==='string'||typeof node==='number'?String(node):'';
   const find=(tree,type,label)=>{const node=all(tree,n=>n.type===type&&(n.props['aria-label']===label||text(n).trim()===label))[0];assert.ok(node,`${type}: ${label}`);return node;};
   return {render,all,text,find,plan:()=>plan,closed:()=>closed};
  }

  test('ingredient selection adds the chosen inventory food, not the first food; stop changes retain ingredients',()=>{const h=harness();h.find(h.render(),'button','Add breakfast meal').props.onClick();let tree=h.render();const addFood=h.all(tree,n=>typeof n.type==='function'&&n.type.name==='CustomSelect'&&n.props.ariaLabel==='Select food from inventory')[0];assert.ok(addFood);addFood.props.onChange('coffee');assert.equal(h.plan().meals[0].foodId,'coffee');tree=h.render();const stop=h.all(tree,n=>typeof n.type==='function'&&n.type.name==='CustomSelect'&&n.props.ariaLabel==='Assign to stop')[0];assert.ok(stop);stop.props.onChange('camp');assert.equal(h.plan().mealEvents[0].stopId,'camp');assert.equal(h.plan().meals.length,1);assert.equal(h.plan().foods[1].startingUnits,4);});
}



