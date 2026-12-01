const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.resolve(__dirname,'../..',f),'utf8');
const jsx=(type,props)=>({type,props:props??{}});
const runtime={jsx,jsxs:jsx,Fragment:'fragment'};
function flatten(n){if(Array.isArray(n))return n.flatMap(flatten);if(!n||typeof n!=='object')return [];return [n,...flatten(n.props?.children)];}
function pickerHarness(initial={}){
 let states=[],i=0,ready;
 const react={useState(v){let j=i++;if(!(j in states))states[j]=typeof v==='function'?v():v;return [states[j],n=>{states[j]=typeof n==='function'?n(states[j]):n;}];},useMemo:f=>f(),useEffect:f=>f()};
 const Picker=loadSource('components/build/DestinationPicker.tsx',{react,'react/jsx-runtime':runtime,'@/components/ui/Select':{default:'Select'},'./LocationPicker':{default:'LocationPicker'},'lucide-react':new Proxy({}, {get:(_,k)=>String(k)})}).default;
 function render(){i=0;return flatten(Picker({nameField:'name',latField:'lat',lngField:'lng',onReadyChange:v=>ready=v,...initial}));}
 return {render,ready:()=>ready};
}
test('wide opt-in menus use viewport-bounded widths and wrap option labels',()=>{
 const s=read('components/ui/Select.tsx');assert.match(s,/Math\.min\(Math\.max\(rect\?\.width \|\| 180, menuMinWidth \?\? 0\), viewportWidth - 2 \* MARGIN\)/);assert.match(s,/menuMinWidth \? "block whitespace-normal break-words" : "block truncate"/);
 const p=pickerHarness();const selects=p.render().filter(n=>n.type==='Select');assert.deepEqual(selects.map(n=>n.props.menuMinWidth),[280,180]);assert.ok(selects.every(n=>n.props.align==='right'));
});
test('region, difficulty and dog filters still control actual catalog results',()=>{
 const p=pickerHarness();let nodes=p.render();const region=nodes.find(n=>n.type==='Select'&&n.props.ariaLabel==='Region');const choice=region.props.options.find(o=>o.value!=='All').value;region.props.onChange(choice);nodes=p.render();let cards=nodes.filter(n=>n.props.destination);assert.ok(cards.length);assert.ok(cards.every(n=>n.props.destination.region===choice));
 nodes.find(n=>n.type==='Select'&&n.props.ariaLabel==='Difficulty').props.onChange('hard');nodes=p.render();assert.ok(nodes.filter(n=>n.props.destination).every(n=>n.props.destination.difficulty==='hard'));
 nodes.find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});nodes=p.render();assert.ok(nodes.filter(n=>n.props.destination).every(n=>['leashed','under-control'].includes(n.props.destination.dogs)));
});
test('catalog selection updates readiness and hidden form values without changing catalog labels',()=>{
 const p=pickerHarness();let nodes=p.render();assert.equal(p.ready(),false);const first=nodes.find(n=>n.props.destination);const d=first.props.destination;first.props.onSelect();nodes=p.render();assert.equal(p.ready(),true);assert.equal(nodes.find(n=>n.props.name==='name').props.value,`${d.name}, ${d.park}`);assert.equal(nodes.find(n=>n.props.name==='lat').props.value,d.latitude);
});
test('both parent forms gate confirmation and retain existing candidate validation',()=>{
 for(const f of ['components/build/CreateTripDetails.tsx','components/builder/TripPlanner/TripEditForm.tsx']){const s=read(f);assert.match(s,/onReadyChange=\{setPickerReady\}/);assert.match(s,/disabled=\{!pickerReady\}[\s\S]{0,300}Use this destination/);assert.match(s,/if \(!next\.name\)/);assert.match(s,/if \([\s\S]*?Number\.isFinite\(Number\(next\.lat\)\)/);}
});
test('redundant visual elements removed while featured ordering remains',()=>{const s=read('components/build/DestinationPicker.tsx');assert.doesNotMatch(s,/destination\.featured &&|text-gray-300" \/>|bg-amber-50 px-4 py-3/);assert.match(s,/Number\(b\.featured\) - Number\(a\.featured\)/);assert.match(s,/Dog-friendly only/);assert.match(s,/scrollbar-gutter:stable/);});
