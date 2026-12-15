const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const jsx=(type,props)=>({type,props:props??{}});
// The exported source editor is tested with only its JSX runtime and UI boundaries.
// Unrelated itinerary imports are mocked so tests do not initialize routes or server actions.
const mocks={react:{},'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':{},'next/navigation':{},
 './StopSelectPicker':{default:'StopSelectPicker'},'@/components/build/DateRangePicker':{default:'DateRangePicker'}};
for(const spec of ['@/components/builder/WaterRateSettings','@/lib/tracked-build-actions','./WeatherPanel','@/lib/weather/locations','@/lib/waypoint-map','@/lib/overnight-handoffs','@/lib/itinerary-timing','@/lib/route-analysis-insights','./WaypointIcon','./WaypointSearch','./StopTimePicker','@/lib/itinerary-stop-distance','@/lib/water-itinerary','@/lib/route-day-summary','@/components/builder/TripFoodDraft','@/components/builder/MealPlanningSection','@/lib/meal-template-toolbar-events','@/lib/meal-itinerary','./ConsumablesItinerary','./ItineraryWarnings','./PermitReservationManager','./TripInformation'])mocks[spec]={};
mocks["react-dom"]={createPortal:node=>node};
mocks["../workspace/WorkspaceContext"]={useWorkspace:()=>null};
const {WaterSourceEditor,StopTimingDisplay}=loadSource('components/builder/TripPlanner/DayStopsItinerary.tsx',mocks);
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n&&typeof n==='object'&&n.props?[n,...nodes(n.props.children)]:[];
const resource={detail:'Old observation',access:'Old access note',checkedOn:'2026-11-20',sourceUrl:'https://example.org/source',sourceName:'Old source',refillConfirmed:true};
function mount(reliability,routeProps={}){const calls=[];const point={id:'creek',resource:{...resource,waterReliability:reliability}};const tree=nodes(WaterSourceEditor({point,route:{updateStop:(...args)=>calls.push(args),...routeProps}}));return {tree,calls,point,select:tree.find(n=>n.type==='StopSelectPicker'),date:tree.find(n=>n.type==='DateRangePicker')};}
test('four reliability options, no observation date; old observations are unknown',()=>{for(const r of ['unknown','reliable','seasonal','unavailable','reported']){const m=mount(r);assert.equal(Boolean(m.date),false);assert.equal(m.tree.filter(n=>n.type==='textarea').length,0);assert.equal(m.select.props.value,r==='reported'?'unknown':r);assert.deepEqual(m.select.props.options.map(o=>o.value),['unknown','reliable','seasonal','unavailable']);assert.equal(m.tree.find(n=>n.type==='a').props.href,resource.sourceUrl);}});
test('changing reliability preserves other metadata',()=>{const m=mount('unknown');m.select.props.onChange('reliable');assert.deepEqual(m.calls,[['creek',{resource:{...m.point.resource,waterReliability:'reliable',reliabilityOrigin:'manual',refillConfirmed:false}}]]);});
test('source editing respects pending and read-only states',()=>{for(const flags of [{pending:true},{readOnly:true}]){const m=mount('reliable',flags);assert.equal(m.select.props.disabled,true);}});

const textOf=n=>Array.isArray(n)?n.map(textOf).join(''):n==null||typeof n==='boolean'?'':typeof n==='object'?textOf(n.props?.children):String(n);
const timingRows=(props)=>StopTimingDisplay({time:null,predicted:null,...props}).props.children.filter(x=>x&&typeof x==='object').map(textOf);
test('estimated arrival keeps two lines with or without a stop duration',()=>{
  assert.deepEqual(timingRows({predicted:'12:33 PM',stayMinutes:15}),['Est. 12:33 PM','15 min stop']);
  assert.deepEqual(timingRows({predicted:'12:33 PM',stayMinutes:0}),['12:33 PM','Est. arrival']);
  assert.deepEqual(timingRows({predicted:'12:33 PM',stayMinutes:75}),['Est. 12:33 PM','1h 15m stop']);
});
test('scheduled arrival combines time and duration; estimate is on second line',()=>{
  assert.deepEqual(timingRows({time:'12:30 PM',predicted:'12:33 PM',stayMinutes:15}),['12:30 PM · 15 min stop','Est. 12:33 PM']);
  assert.deepEqual(timingRows({time:'12:30 PM',predicted:'12:33 PM',stayMinutes:0}),['12:30 PM','Est. 12:33 PM']);
  assert.deepEqual(timingRows({time:'12:30 PM',stayMinutes:15}),['12:30 PM · 15 min stop','Scheduled']);
});
test('departure does not display a stay; rough estimates and late colors remain',()=>{
  assert.deepEqual(timingRows({time:'9:00 AM',predicted:'9:00 AM',departure:true,stayMinutes:15}),['9:00 AM','Departure']);
  assert.deepEqual(timingRows({predicted:'12:33 PM',approximate:true}),['12:33 PM','Est. arrival · rough']);
  assert.deepEqual(timingRows({predicted:'12:33 PM',stayMinutes:null}),['12:33 PM','Est. arrival']);
  assert.deepEqual(timingRows({predicted:'12:33 PM',approximate:true,stayMinutes:15}),['Est. 12:33 PM · rough','15 min stop']);
  assert.deepEqual(timingRows({predicted:'9:00 AM',departure:true,stayMinutes:15}),['9:00 AM','Est. departure']);
  assert.deepEqual(timingRows({stayMinutes:15}),['15 min stop']);
  assert.deepEqual(timingRows({stayMinutes:0}),[]);
  const late=nodes(StopTimingDisplay({time:'12:30 PM',predicted:'1:00 PM',delayed:true}));assert.match(late.find(n=>textOf(n)==='Est. 1:00 PM').props.className,/text-amber-800/);
});
test('water reliability is a regular form field without a separate section, campsite accordion is removed and stop notes stay',()=>{
  const fs=require('node:fs'),path=require('node:path');const s=fs.readFileSync(path.join(__dirname,'../../components/builder/TripPlanner/DayStopsItinerary.tsx'),'utf8');
  assert.match(s,/point.kind === "water" && <WaterSourceEditor point=\{point\} route=\{route\} \/>\}/);assert.doesNotMatch(s,/Water source details/);
  assert.doesNotMatch(s,/ResourceDetailsEditor|Campsite details|Hide campsite details|Campsite facilities \/ observations|resourceOpen/);assert.match(s,/Stop duration \(min\)/);assert.match(s,/Stop note \(optional\)/);
  assert.match(s,/<StopTimingDisplay time=\{time\} predicted=\{predicted\} departure=\{firstInDay \|\| Boolean\(inherited\)\}/);
});

test('removing campsite annotations UI preserves ordinary stop and inherited departure editors',()=>{
  const fs=require('node:fs'),path=require('node:path');const s=fs.readFileSync(path.join(__dirname,'../../components/builder/TripPlanner/DayStopsItinerary.tsx'),'utf8');
  for(const token of ['Campsite name','Next morning departure (optional)','Departure note (optional)','Stop note (optional)','nextDayDepartureTime','nextDayDepartureNote'])assert.ok(s.includes(token),token);
  assert.doesNotMatch(s,/Access \/ restrictions|Resource notes are saved|Save route to keep these waypoint details/);
});


test('OSM provenance is visible and manual override can restore detected value',()=>{
 const calls=[];const osmSource={type:'way',id:123,detectedAt:'2026-11-29T12:00:00.000Z',tags:{waterway:'stream',intermittent:'yes'}};
 const point={id:'creek',kind:'water',resource:{waterReliability:'unavailable',reliabilityOrigin:'manual',osmSource}};
 const tree=nodes(WaterSourceEditor({point,route:{updateStop:(...a)=>calls.push(a)}}));
 assert.equal(tree.find(n=>n.type==='a').props.href,'https://www.openstreetmap.org/way/123');
 assert.ok(tree.some(n=>n.type==='p'&&textOf(n).includes('Current availability and water safety unverified.')));
 tree.find(n=>n.type==='button'&&textOf(n)==='Restore detected value').props.onClick();
 assert.equal(calls[0][1].resource.reliabilityOrigin,'osm');assert.equal(calls[0][1].resource.waterReliability,'seasonal');
});
test('existing unknown sources can be checked and pending unknown can be locked manually',()=>{
 const calls=[];const point={id:'creek',kind:'water',resource:{waterReliability:'unknown'}};
 const route={detectWaterSource:id=>calls.push(id),updateStop:(...a)=>calls.push(a)};
 const tree=nodes(WaterSourceEditor({point,route}));tree.find(n=>n.type==='button'&&textOf(n)==='Detect reliability').props.onClick();assert.equal(calls[0],'creek');
 const pending=nodes(WaterSourceEditor({point,route:{...route,waterLookupStates:{creek:'checking'}}}));assert.ok(pending.some(n=>n.props.role==='status'&&textOf(n)==='Detecting…'));pending.find(n=>n.type==='button'&&textOf(n)==='Keep Unknown').props.onClick();assert.equal(calls[1][1].resource.reliabilityOrigin,'manual');
 const locked=nodes(WaterSourceEditor({point:{...point,resource:{waterReliability:'unknown',reliabilityOrigin:'manual'}},route}));assert.ok(!locked.some(n=>n.type==='button'&&textOf(n)==='Detect reliability'));
});
test('OSM default assumptions are labelled auto-detected and restored with provenance',()=>{
 const calls=[];const osmSource={type:'way',id:123,detectedAt:'2026-11-29T12:00:00.000Z',tags:{waterway:'stream'},basis:'osm_default'};
 const point={id:'creek',kind:'water',resource:{waterReliability:'reliable',reliabilityOrigin:'osm',osmSource}};
 const route={updateStop:(...a)=>calls.push(a)};
 const tree=nodes(WaterSourceEditor({point,route}));
 assert.ok(tree.some(n=>n.type==='a'&&textOf(n)==='Auto-detected'&&n.props.href==='https://www.openstreetmap.org/way/123'));
 assert.ok(tree.some(n=>n.type==='p'&&textOf(n)==='Based on OpenStreetMap data. Current availability and water safety unverified.'));
 assert.ok(!tree.some(n=>n.type==='p'&&/OSM default|Conditional refill/.test(textOf(n))));
 tree.find(n=>n.type==='StopSelectPicker').props.onChange('seasonal');assert.equal(calls[0][1].resource.reliabilityOrigin,'manual');
 const manual=nodes(WaterSourceEditor({point:{...point,resource:calls[0][1].resource},route}));assert.ok(manual.some(n=>n.type==='a'&&textOf(n)==='Manual'));assert.ok(!manual.some(n=>n.type==='a'&&textOf(n)==='Auto-detected'));manual.find(n=>n.type==='button'&&textOf(n)==='Restore detected value').props.onClick();assert.equal(calls[1][1].resource.waterReliability,'reliable');assert.equal(calls[1][1].resource.osmSource.basis,'osm_default');assert.equal(calls[1][1].resource.reliabilityOrigin,'osm');
});

test('source editor keeps the menu descriptions but compacts the selected value and removes repeated save guidance',()=>{
 const osmSource={type:'way',id:123,detectedAt:'2026-11-29T12:00:00.000Z',tags:{waterway:'stream'},basis:'osm_default'};
 const point={id:'creek',kind:'water',resource:{waterReliability:'reliable',reliabilityOrigin:'osm',osmSource}};
 const tree=nodes(WaterSourceEditor({point,route:{dirty:true,updateStop(){}}}));
 const select=tree.find(n=>n.type==='StopSelectPicker');assert.equal(select.props.showSelectedDetail,false);assert.equal(select.props.hideLabel,true);assert.equal(select.props.label,'Source reliability');assert.ok(select.props.options.every(o=>o.detail));
 assert.ok(tree.some(n=>n.type==='a'&&textOf(n)==='OpenStreetMap data'&&n.props.href==='https://www.openstreetmap.org/copyright'));
 assert.ok(!tree.some(n=>n.type==='p'&&textOf(n).includes('Save route to keep source details')));
});


