const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {routeModeDecision}=loadSource('lib/route-mode-switch.ts');
const {mealRouteConflict}=loadSource('lib/meal-itinerary.ts');
const {pickupRouteConflict}=loadSource('lib/itinerary-consumables.ts');
const jsx=(type,props)=>({type,props:props??{}});
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'&&node.props?[node,...flatten(node.props.children)]:[];
const text=node=>Array.isArray(node)?node.map(text).join(' '):node&&typeof node==='object'?text(node.props?.children):typeof node==='string'||typeof node==='number'?String(node):'';
const point=(id,extra={})=>({id,name:id,dayId:'d1',kind:'waypoint',lat:49.1,lng:-123.1,elevationM:null,...extra});
const days=[{id:'d1',date:'2026-11-21'},{id:'d2',date:'2026-11-22'}];
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const sameDeps=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));

// Run the real TripRoute component and its effects/callbacks with a small
// deterministic hook harness. Browser/React scheduling is covered separately
// by the native-dialog smoke check; no provider, database or routing API calls.
function mount(t,{points=[point('a',{kind:'water'})],readOnly=false,plan={foods:[],meals:[]},workspace=null}={}){
 const slots=[];let i=0,tree,changes=false,work=[],effects=[],controls,reportRoute=points,refreshes=0;
 const timers=new Map(),requests=[],saves=[];let timerId=0,confirm=true;
 const browser=new EventTarget();browser.setTimeout=(fn)=>{timers.set(++timerId,fn);return timerId;};browser.clearTimeout=id=>timers.delete(id);browser.confirm=()=>confirm;
 const old={window:global.window,document:global.document,fetch:global.fetch};
 global.window=browser;global.document={getElementById:()=>({scrollIntoView(){}})};
 global.fetch=(url,options)=>{const d=deferred();requests.push({...d,url,options});return d.promise;};
 const hook={
  useState(initial){const at=i++;if(!slots[at])slots[at]={value:typeof initial==='function'?initial():initial};return [slots[at].value,next=>{const value=typeof next==='function'?next(slots[at].value):next;if(!Object.is(value,slots[at].value)){slots[at].value=value;changes=true;}}];},
  useRef(initial){const at=i++;if(!slots[at])slots[at]={current:initial};return slots[at];},
  useMemo(fn,deps){const at=i++;if(!slots[at]||!sameDeps(slots[at].deps,deps))slots[at]={deps,value:fn()};return slots[at].value;},
  useEffect(fn,deps){const at=i++;const slot=slots[at];if(!slot||!sameDeps(slot.deps,deps))effects.push(()=>{slot?.cleanup?.();slots[at]={deps,cleanup:fn()};});},
  useTransition(){const [pending,setPending]=hook.useState(false);return [pending,fn=>{setPending(true);const promise=Promise.resolve(fn()).finally(()=>setPending(false));work.push(promise);}];}
 };
 const mocks={react:hook,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'lucide-react':new Proxy({}, {get:(_,key)=>String(key)}),'next/dynamic':()=> 'RouteMap','next/navigation':{useRouter:()=>({refresh(){refreshes++;}})},'@/lib/tracked-build-actions':{saveTripRoute(form){const d=deferred();saves.push({...d,form});return d.promise;},saveRouteTimingPreferences:async()=>({})},'@/components/builder/TripFoodDraft':{useTripFoodDraft:()=>({plan,report:{route:reportRoute},runRouteSave:async commit=>{const result=await commit('food-token');reportRoute=result.points;return result;}})},'./WaypointIcon':{default:'WaypointIcon'},'./ResizableRouteLayout':{default:'Layout'},'./RouteProfileDock':{default:'Profile'},'./ResizableElevationDock':{default:'ElevationDock'},'./RouteAnalysisSection':{default:'Analysis'},'./RouteModeSwitchDialog':{default:'SwitchDialog'}};
 // transpileModule has no esModuleInterop; default imports need explicit exports.
 mocks['next/dynamic']={default:()=> 'RouteMap'};
 mocks['../workspace/WorkspaceContext']={useWorkspace:()=>workspace};
 mocks['./WeatherPanel']={default:'WeatherPanel'};
 const Route=loadSource('components/builder/TripPlanner/TripRoute.tsx',mocks).default;
 let props={buildId:'trip',value:points,lat:null,lng:null,days,readOnly,renderItinerary:()=>null,editTokens:{route:'route-token',timing:'timing-token'}};
 function render(){let count=0;do{changes=false;i=0;effects=[];tree=Route(props);for(const run of effects)run();assert.ok(++count<30,'render loop');}while(changes);const nodes=flatten(tree);controls=nodes.find(n=>n.props.controls)?.props.controls;assert.ok(controls);return nodes;}
 const nodes=()=>flatten(tree);
 const button=label=>{const n=nodes().find(n=>n.type==='button'&&text(n).trim()===label);assert.ok(n,label);return n;};
 const click=label=>{const n=button(label);assert.ok(!n.props.disabled,`${label} disabled`);n.props.onClick();render();};
 const dialog=()=>nodes().find(n=>n.type==='SwitchDialog')?.props;
 const map=()=>nodes().find(n=>n.type==='RouteMap').props;
 const tick=async()=>{await Promise.resolve();await Promise.resolve();render();};
 const finish=async()=>{await Promise.all(work);work=[];await tick();};
 const runTimers=()=>{for(const [id,fn] of [...timers]){timers.delete(id);void fn();}};
 const changeName=name=>{click('Edit route');controls.updateStop(points[0].id,{name});render();};
 const importRoute=next=>{let response;browser.dispatchEvent(new CustomEvent('trailpicker:gpx-toolbar-import',{detail:{buildId:'trip',points:next,respond:(ok,message)=>{response={ok,message};}}}));render();return response;};
 t.after(()=>{for(const slot of slots)slot?.cleanup?.();for(const [k,v] of Object.entries(old)){if(v===undefined)delete global[k];else global[k]=v;}});
 render();
 return {render,nodes,button,click,dialog,map,tick,finish,runTimers,changeName,saves,requests,importRoute,browser,controls:()=>controls,refreshes:()=>refreshes,confirm:v=>confirm=v,serverRoute(next){reportRoute=next;props={...props,value:next,editTokens:{...props.editTokens,route:'new-server-token'}};render();}};
}

test('all mode decisions keep dirty route in itinerary and block saves in flight',()=>{
 for(const mode of ['itinerary','consumables'])for(const target of ['itinerary','consumables'])for(const dirty of [false,true])for(const saving of [false,true]){
  assert.equal(routeModeDecision({mode,dirty,saving},target),saving?'blocked':mode==='itinerary'&&target==='consumables'&&dirty?'confirm':'switch');
 }
});
test('clean switches remove all route map mutation controls; returning starts read-only',async t=>{
 const m=mount(t);m.click('Edit route');assert.equal(m.map().editing,true);const stale=m.controls();m.click('Consumables');assert.equal(m.dialog(),undefined);assert.equal(m.controls().mode,'consumables');assert.equal(m.map().editing,false);for(const key of ['onMove','onInsert','onMoveVia','onRemoveVia','onPick'])assert.equal(m.map()[key],undefined,key);assert.ok(!m.nodes().some(n=>n.type==='button'&&text(n).trim()==='Edit route'));
 stale.updateStop('a',{name:'Stale callback'});m.controls().assignStop('a','d2');m.controls().startAddingToDay('d1','water');m.render();assert.equal(m.controls().points[0].name,'a');assert.equal(m.controls().points[0].dayId,'d1');assert.equal(m.controls().editing,false);
 m.click('Itinerary');assert.equal(m.controls().editing,false);assert.equal(m.button('Edit route').props.disabled,undefined);stale.updateStop('a',{name:'Old edit session'});m.render();assert.equal(m.controls().points[0].name,'a');
});
test('cancel and close keep the unsaved draft and do not change the filter',async t=>{
 const m=mount(t);m.changeName('Draft');m.click('Consumables');assert.equal(m.controls().mode,'itinerary');assert.equal(m.controls().dirty,true);assert.ok(m.dialog());m.controls().updateStop('a',{name:'Behind the modal'});m.render();assert.equal(m.controls().points[0].name,'Draft');m.dialog().onCancel();m.render();assert.equal(m.dialog(),undefined);assert.equal(m.controls().editing,true);assert.equal(m.controls().points[0].name,'Draft');assert.equal(m.saves.length,0);
});
test('discard switches without writing or confirming twice',async t=>{
 const m=mount(t);m.changeName('Draft');m.click('Consumables');m.confirm(false);m.dialog().onDiscard();m.render();assert.equal(m.controls().mode,'consumables');assert.equal(m.controls().dirty,false);assert.equal(m.controls().points[0].name,'a');assert.equal(m.dialog(),undefined);assert.equal(m.saves.length,0);
 m.click('Itinerary');assert.equal(m.controls().points[0].name,'a');assert.equal(m.controls().editing,false);
});
test('save and switch waits for commit, rejects double submission and uses returned saved snapshot',async t=>{
 const m=mount(t);m.changeName('Draft');m.click('Consumables');const dialog=m.dialog();dialog.onSave();dialog.onSave();dialog.onDiscard();dialog.onCancel();m.render();assert.equal(m.saves.length,1);assert.equal(m.controls().mode,'itinerary');assert.equal(m.dialog().busy,true);assert.equal(m.saves[0].form.get('expectedEditToken'),'route-token');assert.equal(m.saves[0].form.get('expectedFoodToken'),'food-token');
 const saved=[point('a',{kind:'water',name:'Committed'})];m.saves[0].resolve({points:saved,dayIds:['d1','d2'],redirects:{},editToken:'saved-token'});await m.finish();assert.equal(m.controls().mode,'consumables');assert.equal(m.controls().dirty,false);assert.equal(m.map().points[0].name,'Committed');assert.equal(m.controls().points[0].name,'Committed');assert.equal(m.dialog(),undefined);assert.equal(m.refreshes(),1);
 m.click('Itinerary');m.changeName('Second draft');m.click('Consumables');m.dialog().onSave();m.render();assert.equal(m.saves[1].form.get('expectedEditToken'),'saved-token');m.saves[1].reject(Error('offline'));await m.finish();
});
test('save failure keeps the draft, modal and retry; database internals are not exposed',async t=>{
 const m=mount(t);m.changeName('Draft');m.click('Consumables');m.dialog().onSave();m.render();m.saves[0].reject(Error('PrismaClient Invalid `tx.build.findUnique()` invocation: Unknown field draftEpoch'));await m.finish();assert.equal(m.controls().mode,'itinerary');assert.equal(m.controls().dirty,true);assert.equal(m.controls().points[0].name,'Draft');assert.match(m.dialog().error,/database client or schema is out of date/i);assert.doesNotMatch(m.dialog().error,/findUnique|draftEpoch/);assert.equal(m.dialog().busy,false);m.dialog().onSave();m.render();assert.equal(m.saves.length,2);m.saves[1].resolve({points:[point('a',{name:'Draft'})],dayIds:['d1','d2'],redirects:{}});await m.finish();assert.equal(m.controls().mode,'consumables');
});
test('external resource navigation respects confirmation and carries requested filter only after switching',async t=>{
 const m=mount(t);m.changeName('Draft');m.browser.dispatchEvent(new CustomEvent('trailpicker:itinerary-consumables',{detail:{buildId:'other',filter:'fuel'}}));m.render();assert.equal(m.dialog(),undefined);m.browser.dispatchEvent(new CustomEvent('trailpicker:itinerary-consumables',{detail:{buildId:'trip',filter:'fuel'}}));m.render();assert.equal(m.controls().mode,'itinerary');assert.equal(m.controls().resourceFilter,'all');m.dialog().onDiscard();m.render();assert.equal(m.controls().mode,'consumables');assert.equal(m.controls().resourceFilter,'fuel');
});
test('map refill shortcuts stay in Consumables and select the scoped stop',async t=>{
 const m=mount(t);m.click('Consumables');m.map().onWaterEdit('a');m.render();assert.equal(m.controls().mode,'consumables');assert.equal(m.controls().editing,false);assert.equal(m.controls().resourceFilter,'water');assert.equal(m.controls().waterEditorRequest.id,'a');assert.equal(m.controls().selectedId,'a');m.map().onSelect('a');m.render();assert.ok(m.controls().mapSelectionRequest>0);
});
test('discard aborts in-flight snap and a late response cannot mutate the saved route',async t=>{
 const m=mount(t);m.click('Edit route');m.map().onMove('a',49.2,-123.2);m.render();assert.equal(m.requests.length,1);m.click('Consumables');assert.equal(m.dialog().routing,true);m.dialog().onDiscard();m.render();assert.equal(m.requests[0].options.signal.aborted,true);m.requests[0].resolve({ok:true,status:200,json:async()=>({point:[49.3,-123.3]})});await m.tick();m.click('Itinerary');assert.equal(m.controls().points[0].lat,49.1);assert.equal(m.controls().dirty,false);assert.equal(m.controls().editing,false);
});
test('discard cancels in-flight trail routing and ignores a late result',async t=>{
 const points=[point('a'),point('b',{lat:49.11})];const m=mount(t,{points});m.changeName('Draft');await m.tick();m.runTimers();assert.equal(m.requests.length,1);m.click('Consumables');assert.equal(m.dialog().routing,true);m.dialog().onDiscard();m.render();assert.equal(m.requests[0].options.signal.aborted,true);m.requests[0].resolve({ok:true,status:200,json:async()=>({geometry:[[49.1,-123.1],[49.11,-123.1]],distanceM:1112})});await m.tick();m.click('Itinerary');assert.equal(m.controls().points[0].name,'a');assert.equal(m.controls().points[0].trailToNext,undefined);assert.equal(m.controls().dirty,false);
});
test('external route refresh never presents a different route from the report in Consumables',async t=>{
 const m=mount(t);m.click('Consumables');m.serverRoute([point('fresh')]);assert.equal(m.controls().points[0].id,'fresh');assert.equal(m.map().points[0].id,'fresh');await m.tick();m.click('Itinerary');assert.equal(m.controls().points[0].id,'fresh');assert.equal(m.controls().dirty,false);
});
test('meal and pickup route guards preserve valid links including overnight starts',()=>{
 const a=point('a'),camp=point('camp',{kind:'camp'}),pickup=point('pickup',{kind:'resupply'}),b=point('b',{dayId:'d2'});const before=[a,pickup,camp,b];
 const mealPlan={foods:[],meals:[],mealEvents:[{id:'m',dayId:'d2',stopId:'camp'}]};assert.equal(mealRouteConflict(mealPlan,before,[a,pickup,camp,{...b,name:'Renamed'}],days),null);assert.match(mealRouteConflict(mealPlan,before,[a,pickup,b],days),/linked meal/);
 const pickupPlan={foods:[],meals:[],resupplyPlan:{events:[{id:'p',dayId:'d1',waypointId:'pickup'}]}};assert.match(pickupRouteConflict(pickupPlan.resupplyPlan,[],undefined,before,[a,camp,b]),/linked resupply pickup/);assert.match(pickupRouteConflict(pickupPlan.resupplyPlan,[],undefined,before,[a,{...pickup,kind:'waypoint'},camp,b]),/linked resupply pickup/);assert.equal(pickupRouteConflict(pickupPlan.resupplyPlan,[],undefined,[a,camp,b],[a,camp,b]),null);
});
test('GPX import is rejected in Consumables and while the confirmation is open',async t=>{
 const m=mount(t);m.click('Consumables');assert.equal(m.importRoute([point('imported')]).ok,false);assert.equal(m.controls().points[0].id,'a');m.click('Itinerary');assert.equal(m.importRoute([point('imported')]).ok,true);assert.equal(m.controls().dirty,true);m.click('Consumables');assert.ok(m.dialog());assert.equal(m.importRoute([point('second')]).ok,false);m.dialog().onDiscard();m.render();assert.equal(m.controls().points[0].id,'a');
});
test('a mode request in the same event tick as a geometry edit cannot drop it',async t=>{
 const m=mount(t);m.click('Edit route');m.controls().updateStop('a',{name:'Queued draft'});m.button('Consumables').props.onClick();m.render();assert.ok(m.dialog());assert.equal(m.controls().points[0].name,'Queued draft');m.dialog().onCancel();m.render();assert.equal(m.controls().dirty,true);
});
test('read-only builds cannot activate mutation handlers in either mode',async t=>{
 const m=mount(t,{readOnly:true});assert.ok(!m.nodes().some(n=>n.type==='button'&&text(n).trim()==='Edit route'));m.controls().editStop('a');m.controls().moveStopToDay('a','d2');m.render();assert.equal(m.controls().dirty,false);m.click('Consumables');assert.equal(m.map().onWaterEdit,undefined);assert.equal(m.importRoute([point('imported')]).ok,false);assert.equal(m.controls().points[0].id,'a');
});
test('a server update while editing preserves the draft and discard restores the latest saved route',async t=>{
 const m=mount(t);m.changeName('Draft');m.click('Consumables');m.serverRoute([point('fresh')]);await m.tick();assert.equal(m.dialog().outdated,true);assert.equal(m.controls().points[0].name,'Draft');m.dialog().onDiscard();m.render();assert.equal(m.controls().mode,'consumables');assert.equal(m.map().points[0].id,'fresh');m.click('Itinerary');assert.equal(m.controls().points[0].id,'fresh');assert.equal(m.controls().dirty,false);
});


test('v222 hides map refill actions in Itinerary and routes external requests to Consumables',t=>{
 const m=mount(t);assert.equal(m.map().onWaterEdit,undefined);m.controls().openWaterEditor('a');m.render();assert.equal(m.controls().mode,'consumables');assert.equal(m.controls().resourceFilter,'water');assert.equal(m.controls().waterEditorRequest.id,'a');assert.equal(m.controls().selectedId,'a');assert.equal(m.controls().editing,false);m.click('Itinerary');assert.equal(m.map().onWaterEdit,undefined);
});
test('v222 refill navigation respects unsaved route confirmation',t=>{
 const m=mount(t);m.changeName('Draft');m.controls().openWaterEditor('a');m.render();assert.equal(m.controls().mode,'itinerary');assert.ok(m.dialog());assert.equal(m.controls().waterEditorRequest,null);m.dialog().onCancel();m.render();assert.equal(m.controls().points[0].name,'Draft');m.controls().openWaterEditor('a');m.render();m.dialog().onDiscard();m.render();assert.equal(m.controls().mode,'consumables');assert.equal(m.controls().points[0].name,'a');assert.equal(m.controls().waterEditorRequest.id,'a');
});


const osmReply=(id=123)=>({ok:true,status:200,json:async()=>({match:{reliability:'seasonal',source:{type:'way',id,detectedAt:'2026-11-29T12:00:00.000Z',tags:{waterway:'stream',intermittent:'yes'}}}})});
test('water detection uses Photon identity and waits for final snapped coordinates',async t=>{
 const m=mount(t,{points:[]});m.controls().startAddingToDay('d1','water');m.render();m.controls().choosePlace({id:'W:123',name:'Creek',lat:49,lng:-123,detail:'',osmRef:{type:'way',id:123}});m.render();assert.equal(m.requests.length,1);assert.equal(m.requests[0].url,'/api/trails/snap');const id=m.controls().points[0].id;assert.equal(m.controls().waterLookupStates[id],'checking');m.requests[0].resolve({ok:true,status:200,json:async()=>({point:[49.0001,-123.0001]})});await m.tick();await m.tick();assert.equal(m.requests.length,2);assert.equal(m.requests[1].url,'/api/water-source');assert.deepEqual(JSON.parse(m.requests[1].options.body),{buildId:'trip',point:[49.0001,-123.0001],preferred:{type:'way',id:123}});m.requests[1].resolve(osmReply());await m.tick();await m.tick();assert.equal(m.controls().points[0].resource.waterReliability,'seasonal');assert.equal(m.controls().points[0].resource.reliabilityOrigin,'osm');assert.equal(m.controls().waterLookupStates[id],undefined);
});
test('existing saved stops are not scanned; explicit detection cannot overwrite a manual choice',async t=>{
 const m=mount(t);assert.equal(m.requests.length,0);m.click('Edit route');assert.equal(m.requests.length,0);m.controls().detectWaterSource('a');m.render();assert.equal(m.requests.length,1);m.controls().updateStop('a',{resource:{waterReliability:'unavailable',reliabilityOrigin:'manual'}});m.render();assert.equal(m.requests[0].options.signal.aborted,true);m.requests[0].resolve(osmReply());await m.tick();assert.equal(m.controls().points[0].resource.waterReliability,'unavailable');m.controls().detectWaterSource('a');m.render();assert.equal(m.requests.length,1);
});
test('moving an automatically classified source invalidates metadata and retries after snap',async t=>{
 const source={type:'way',id:123,detectedAt:'2026-11-29T12:00:00.000Z',tags:{waterway:'stream',intermittent:'yes'}};const m=mount(t,{points:[point('a',{kind:'water',resource:{waterReliability:'seasonal',reliabilityOrigin:'osm',osmSource:source}})]});m.click('Edit route');m.map().onMove('a',49.2,-123.2);m.render();assert.equal(m.controls().points[0].resource.waterReliability,'unknown');assert.equal(m.controls().points[0].resource.osmSource,undefined);assert.equal(m.requests.length,1);m.requests[0].resolve({ok:true,status:200,json:async()=>({point:[49.2001,-123.2001]})});await m.tick();await m.tick();assert.equal(m.requests.length,2);m.requests[1].resolve(osmReply(456));await m.tick();await m.tick();assert.equal(m.controls().points[0].resource.osmSource.id,456);
});
test('save while lookup is in progress never delays save or mutates committed snapshot',async t=>{
 const m=mount(t);m.changeName('Updated');m.controls().detectWaterSource('a');m.render();m.click('Save route');assert.equal(m.saves.length,1);assert.equal(m.requests[0].options.signal.aborted,true);const saved=JSON.parse(m.saves[0].form.get('waypoints'));assert.equal(saved[0].resource,undefined);m.requests[0].resolve(osmReply());await m.tick();m.saves[0].resolve({points:saved,dayIds:['d1','d2'],redirects:{}});await m.finish();assert.equal(m.controls().points[0].resource,undefined);
});
test('deleting a source aborts detection and late replies cannot recreate it',async t=>{
 const m=mount(t);m.click('Edit route');m.controls().detectWaterSource('a');m.render();m.controls().removeStop('a');m.render();assert.equal(m.requests[0].options.signal.aborted,true);m.requests[0].resolve(osmReply());await m.tick();assert.equal(m.controls().points.length,0);
});

test('opening an unchecked water waypoint automatically looks up once, not on each text edit',async t=>{
 const m=mount(t);m.controls().editStop('a');m.render();assert.equal(m.requests.length,1);assert.equal(m.requests[0].url,'/api/water-source');
 m.controls().updateStop('a',{name:'Creek'});m.render();assert.equal(m.requests.length,1);
 m.requests[0].resolve({ok:true,status:200,json:async()=>({match:null,reason:'no_nearby_source'})});await m.tick();await m.tick();
 assert.equal(m.controls().waterLookupStates.a,'none');m.controls().updateStop('a',{note:'A note'});m.render();assert.equal(m.requests.length,1);
 m.controls().detectWaterSource('a');m.render();assert.equal(m.requests.length,2);
});
test('direct coordinate edit uses one snap and one lookup at the snapped position',async t=>{
 const m=mount(t);m.click('Edit route');m.controls().updateStop('a',{lat:49.2,lng:-123.2});m.render();assert.equal(m.requests.length,1);assert.equal(m.requests[0].url,'/api/trails/snap');
 m.requests[0].resolve({ok:true,status:200,json:async()=>({point:[49.2001,-123.2001]})});await m.tick();await m.tick();
 assert.equal(m.requests.length,2);assert.equal(m.requests[1].url,'/api/water-source');assert.deepEqual(JSON.parse(m.requests[1].options.body).point,[49.2001,-123.2001]);
 m.requests[1].resolve(osmReply(987));await m.tick();await m.tick();assert.equal(m.controls().points[0].resource.osmSource.id,987);
 m.controls().updateStop('a',{name:'Named creek'});m.render();assert.equal(m.requests.length,2);
});
test('converting an ordinary stop to water automatically detects without a coordinate edit',async t=>{
 const m=mount(t,{points:[point('a')]});m.click('Edit route');m.controls().updateStop('a',{kind:'water'});m.render();assert.equal(m.requests.length,1);assert.equal(m.requests[0].url,'/api/water-source');m.requests[0].resolve(osmReply());await m.tick();await m.tick();assert.equal(m.controls().points[0].resource.waterReliability,'seasonal');
});

test('placing a water waypoint directly on the map automatically checks the final position',async t=>{
 const m=mount(t,{points:[]});m.controls().startAddingToDay('d1','water');m.render();m.map().onPick(49,-123);m.render();assert.equal(m.requests.length,1);assert.equal(m.requests[0].url,'/api/trails/snap');
 m.requests[0].resolve({ok:true,status:200,json:async()=>({point:[49,-123]})});await m.tick();await m.tick();assert.equal(m.requests.length,2);assert.equal(m.requests[1].url,'/api/water-source');assert.deepEqual(JSON.parse(m.requests[1].options.body).point,[49,-123]);m.requests[1].resolve(osmReply());await m.tick();await m.tick();assert.equal(m.controls().points[0].resource.waterReliability,'seasonal');
});


// The opt-in shell exposes contextual tools without changing the route-mode safety rules.
test('experimental terrain and weather retain dirty route; Events still asks before switching', t=>{
 const workspace={active:'route',routePanel:'itinerary',expanded:false,navigate(target){if(target.panel)this.routePanel=target.panel;},setExpanded(next){this.expanded=typeof next==='function'?next(this.expanded):next;}};
 const m=mount(t,{workspace});m.changeName('Unsaved route');m.click('Terrain');assert.equal(workspace.routePanel,'terrain');assert.equal(m.controls().dirty,true);assert.equal(m.controls().points[0].name,'Unsaved route');m.click('Weather');assert.equal(workspace.routePanel,'weather');assert.equal(m.controls().dirty,true);m.click('Events');assert.equal(workspace.routePanel,'itinerary');assert.ok(m.dialog());assert.equal(m.controls().mode,'itinerary');m.dialog().onCancel();m.render();assert.equal(m.controls().points[0].name,'Unsaved route');assert.equal(m.saves.length,0);
});
