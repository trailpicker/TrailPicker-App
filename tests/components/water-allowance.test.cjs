const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const jsx=(type,props)=>({type,props:props??{}});
function mount(){
 let i=0;const slots=[],refs=[],calls=[],marks=[];let refreshes=0;let failure=null;
 const logistics={phase6:{settings:{rateLpkm:.6,reserveL:1.25,capacityL:4},bookings:[]}};
 const hooks={useState(initial){const j=i++;if(!(j in slots))slots[j]=initial;return [slots[j],value=>{slots[j]=typeof value==='function'?value(slots[j]):value;}]},useRef(initial){const j=i++;return refs[j]??(refs[j]={current:initial});},useEffect(){}};
 const mod=loadSource('components/builder/WaterRateSettings.tsx',{
  react:hooks,'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':{Droplets:'Droplets'},'@/components/ui/Select':{default:'Select'},'next/navigation':{useRouter:()=>({refresh:()=>refreshes++})},
  '@/lib/tracked-build-actions':{saveTripWaterSettings:async form=>{calls.push(Object.fromEntries(form));if(failure)throw new Error(failure);return {editToken:'updated-token'};}},
  '@/lib/build-save-status':{markBuildDirty:(...args)=>marks.push(args),clearBuildDirty:()=>{},failBuildSave:()=>{},isBuildReplacement:()=>false}
 });
 const render=()=>{i=0;return mod.useWaterAllowance({buildId:'trip',logistics,editToken:'original-token'});};
 return {render,calls,marks,get refreshes(){return refreshes},fail(message){failure=message},Editor:mod.default,Advanced:mod.WaterRateAdvanced,scope:mod.drinkingEstimateScope};
}
test('shared allowance draft previews estimates and saves only the existing water settings with the edit token',async()=>{
 const m=mount();let a=m.render();assert.equal(a.rateLpkm,.6);assert.equal(a.dirty,false);
 a.change('0.8');a=m.render();assert.equal(a.rateLpkm,.8);assert.equal(a.dirty,true);assert.equal(m.calls.length,0);
 await a.save();a=m.render();assert.equal(a.dirty,false);assert.equal(m.refreshes,1);assert.equal(m.calls[0].buildId,'trip');assert.equal(m.calls[0].expectedEditToken,'original-token');assert.deepEqual(JSON.parse(m.calls[0].waterSettings),{rateLpkm:.8,automaticDrinking:true,reserveL:1.25,capacityL:4});
 a.change('0.9');a=m.render();await a.save();assert.equal(m.calls[1].expectedEditToken,'updated-token');assert.equal(JSON.parse(m.calls[1].waterSettings).rateLpkm,.9);
});
test('invalid custom rate stays unsaved; cancellation restores committed rate',async()=>{
 const m=mount();let a=m.render();a.change('0');a=m.render();assert.equal(a.valid,false);assert.equal(a.rateLpkm,.6);await a.save();assert.equal(m.calls.length,0);a.change('11');a=m.render();assert.equal(a.valid,false);a.cancel();a=m.render();assert.equal(a.dirty,false);assert.equal(a.rateLpkm,.6);
});
test('failed save leaves the allowance draft available for retry',async()=>{
 const m=mount();let a=m.render();a.change('0.4');a=m.render();m.fail('Save conflict');await a.save();a=m.render();assert.equal(a.error,'Save conflict');assert.equal(a.dirty,true);assert.equal(a.rateLpkm,.4);assert.equal(a.saving,false);assert.equal(m.refreshes,0);
});


test('clear estimate persists null, not zero or an hourly default',async()=>{const m=mount();let a=m.render();a.change('');a=m.render();assert.equal(a.rateLpkm,null);assert.equal(a.valid,true);await a.save();assert.equal(JSON.parse(m.calls[0].waterSettings).rateLpkm,null);});
const walk=n=>Array.isArray(n)?n.flatMap(walk):n&&typeof n==='object'&&n.props?[n,...walk(n.props.children)]:[];
const text=n=>Array.isArray(n)?n.map(text).join(' '):n&&typeof n==='object'?text(n.props?.children):typeof n==='string'||typeof n==='number'?String(n):'';
const scopeProps={people:2,days:[{distanceKm:14.7,warnings:[]}],expectedDays:1,scopeLabel:'Day 1'};
test('option 9 displays quantities per person, with the group total and no exposed numeric input',()=>{
 const m=mount();let a=m.render();const tree=m.Editor({allowance:a,...scopeProps});
 const nodes=walk(tree);const choices=nodes.filter(n=>n.type==='button'&&n.props['aria-pressed']!==undefined);
 assert.equal(choices.length,3);assert.deepEqual(choices.map(n=>text(n).replace(/\s+/g," ").trim()),['2.2 L Lower per person','3.1 L Middle per person','4.4 L Higher per person']);
 assert.equal(choices.filter(n=>n.props['aria-pressed']).length,0);assert.match(text(tree),/Custom estimate in use/);assert.match(text(tree),/Day 1.*2 people/);assert.equal(nodes.filter(n=>n.type==='input').length,0);
 const advanced=walk(m.Advanced({allowance:a})).filter(n=>n.type==='input');assert.equal(advanced.length,1);assert.equal(advanced[0].props['aria-label'],'Drinking water estimate (L/km/person)');assert.doesNotMatch(text(tree),/L\/h|L\/km/);
});
test('selecting an amount updates the group preview and persists only the existing rate on save',async()=>{
 const m=mount();let a=m.render();a.change('');a=m.render();let tree=m.Editor({allowance:a,...scopeProps});assert.match(text(tree),/Choose an estimate to get started/);assert.equal(walk(tree).filter(n=>n.props['aria-pressed']===true).length,0);
 walk(tree).find(n=>n.props['aria-label']?.startsWith('Middle estimate')).props.onClick();a=m.render();tree=m.Editor({allowance:a,...scopeProps});assert.match(text(tree),/6.2\s+L/);assert.match(text(tree),/3.1 L\/person/);assert.equal(walk(tree).filter(n=>n.props['aria-pressed']===true).length,1);assert.equal(m.calls.length,0);
 await a.save();assert.equal(JSON.parse(m.calls[0].waterSettings).rateLpkm,.21);
});
test('scope uses known route distances and exposes incomplete coverage rather than an invented total',()=>{
 const m=mount();assert.deepEqual(m.scope([{distanceKm:5,warnings:[]},{distanceKm:8,warnings:[]}],2),{km:13,partial:false});assert.deepEqual(m.scope([{distanceKm:5,warnings:['Route distance is incomplete.']}],1),{km:5,partial:true});assert.deepEqual(m.scope([{distanceKm:null,warnings:[]}],1),{km:null,partial:true});assert.deepEqual(m.scope([{distanceKm:5,warnings:[]}],2),{km:5,partial:true});
 const a=m.render();const tree=m.Editor({allowance:a,people:2,days:[{distanceKm:5,warnings:[]}],expectedDays:2});assert.match(text(tree),/known distance only/);assert.match(text(tree),/exclude unknown distances/);
 const missing=m.Editor({allowance:a,people:2,days:[{distanceKm:null,warnings:[]}],expectedDays:1});assert.match(text(missing),/Route distance is unavailable/);assert.doesNotMatch(text(missing),/0.0 L/);
});
test('settings panel opens first, closes and reopens without dropping the settings body or touching events',()=>{
 let index=0;const slots=[];let scope;
 const mockReport={sources:{},itineraryEvents:()=>[],route:[],waterContext:undefined};
 const component=loadSource('components/builder/TripPlanner/ConsumablesItinerary.tsx',{
  react:{Fragment:'fragment',useEffect:()=>{},useMemo:fn=>fn(),useRef:initial=>({current:initial}),useState:initial=>{const i=index++;if(!(i in slots))slots[i]=initial;return [slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next;}];}},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'lucide-react':new Proxy({},{get:(_,k)=>String(k)}),'@/components/builder/TripFoodDraft':{useTripFoodDraft:()=>({plan:{},report:mockReport,saving:false,dirty:false,status:null})},'@/lib/water-assessment-view':{waterArrivalBalances:()=>new Map()},'./ItineraryWarnings':{default:'ItineraryWarnings'},'./DailyResourceSummary':{default:'DailyResourceSummary',SupplySummary:'SupplySummary'},'./StopSelectPicker':{default:'StopSelectPicker'},'./WaypointIcon':{default:'WaypointIcon'},'./EventAddMenu':{default:'EventAddMenu'},'./ConsumableEventDialog':{default:'ConsumableEventDialog'},'./ResupplyPickupDialog':{default:'ResupplyPickupDialog'},'./ItineraryWarnings':{default:'ItineraryWarnings'}
 }).default;
 const days=[{id:'d1',date:'2026-11-28'},{id:'d2',date:'2026-11-29'}];const route={points:[],resourceFilter:'all',expandedDayIds:[],setDayExpanded:()=>{},metrics:{dayMetrics:[]},readOnly:false,dirty:false,pending:false};
 const props={buildId:'trip',route,days,packLines:[],people:2,onEditMeals:()=>{},renderDaySummary:()=>null,rateEditor:s=>{scope=s;return jsx('span',{children:'Water options'});},rateAdvancedEditor:jsx('input',{'aria-label':'Custom water rate'})};
 const render=()=>{index=0;return walk(component(props));};let nodes=render();const body=()=>nodes.find(n=>n.props.id==='consumables-resource-settings');assert.equal(body().props.hidden,false);assert.deepEqual(scope,{dayIds:['d1','d2'],label:'Entire trip'});assert.ok(nodes.indexOf(body())<nodes.findIndex(n=>n.type==='header'));
 nodes.find(n=>n.props['aria-label']==='Close resource settings').props.onClick();nodes=render();assert.equal(body().props.hidden,true);assert.match(text(body()),/Water options/);nodes.find(n=>n.type==='button'&&text(n).trim()==='Show settings').props.onClick();nodes=render();assert.equal(body().props.hidden,false);
 nodes.find(n=>n.type==='StopSelectPicker').props.onChange('d2');nodes=render();assert.deepEqual(scope,{dayIds:['d2'],label:'Day 2'});route.readOnly=true;nodes=render();assert.equal(body(),undefined);
});

test('custom estimate never looks selected; only a saved or drafted preset has selected styling',()=>{
 const m=mount();let a=m.render();const props={people:2,days:[{distanceKm:25.7,warnings:[]}],expectedDays:1};
 let tree=m.Editor({allowance:a,...props});let choices=walk(tree).filter(n=>n.props['aria-pressed']!==undefined);
 assert.equal(choices.filter(n=>n.props['aria-pressed']).length,0);assert.match(text(tree),/30.8\s+L/);assert.match(text(tree),/Custom estimate in use/);
 for(const choice of choices){assert.doesNotMatch(choice.props.className,/bg-green-50|hover:bg-green/);assert.match(choice.props.className,/hover:bg-gray-50/);}
 choices[0].props.onClick();a=m.render();tree=m.Editor({allowance:a,...props});choices=walk(tree).filter(n=>n.props['aria-pressed']!==undefined);
 assert.equal(choices.filter(n=>n.props['aria-pressed']).length,1);assert.match(choices[0].props.className,/bg-green-50/);assert.doesNotMatch(text(tree),/Custom estimate in use/);assert.match(text(tree),/7.7\s+L/);
});

test('automatic drinking defaults on; disabling saves the flag and preserves the custom rate',async()=>{
 const m=mount();let a=m.render();assert.equal(a.automaticDrinking,true);
 let tree=m.Editor({allowance:a,...scopeProps});const toggle=walk(tree).find(n=>n.props.role==='switch');assert.equal(toggle.props['aria-checked'],true);toggle.props.onClick();a=m.render();
 tree=m.Editor({allowance:a,...scopeProps});assert.equal(a.automaticDrinking,false);assert.equal(a.rateLpkm,.6);assert.equal(walk(tree).filter(n=>n.props['aria-pressed']!==undefined).length,0);assert.match(text(tree),/Add drinking, cooking/);assert.equal(m.Advanced({allowance:a}),null);
 await a.save();a=m.render();assert.equal(JSON.parse(m.calls[0].waterSettings).automaticDrinking,false);assert.equal(JSON.parse(m.calls[0].waterSettings).rateLpkm,.6);
 a.toggle();a=m.render();a.cancel();a=m.render();assert.equal(a.automaticDrinking,false);a.toggle();a=m.render();await a.save();assert.equal(JSON.parse(m.calls[1].waterSettings).automaticDrinking,true);
});


test('drinking estimate summary uses existing neutral and green utilities',()=>{
 const m=mount();const tree=m.Editor({allowance:m.render(),...scopeProps});
 const nodes=walk(tree);const summary=nodes.find(n=>n.props['aria-live']==='polite');
 assert.ok(summary);assert.match(summary.props.className,/\bbg-gray-50\b/);
 assert.ok(walk(summary).some(n=>/\btext-green-800\b/.test(n.props.className??'')&&/17.6/.test(text(n))));
});
