const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {presentItineraryEvent,isTimelineEvent,itineraryEventWarnings}=loadSource('lib/itinerary-event-presentation.ts');
const jsx=(type,props)=>({type,props:props??{}});
const mocks={react:{useState:v=>[v,()=>{}]},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'lucide-react':new Proxy({}, {get:(_,key)=>String(key)})};
const expand=n=>Array.isArray(n)?n.map(expand):n&&typeof n==='object'&&n.props?typeof n.type==='function'?expand(n.type(n.props)):{...n,props:{...n.props,children:expand(n.props.children)}}:n;
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n&&typeof n==='object'&&n.props?[n,...nodes(n.props.children)]:[];
const text=n=>Array.isArray(n)?n.map(text).join(' '):n&&typeof n==='object'?text(n.props?.children):typeof n==='string'||typeof n==='number'?String(n):'';
const entry=(patch={})=>({id:'water:event:private-id',origin:'water-event',sourceId:'private-id',category:'water',kind:'consume',dayId:'d',label:'Container 1',unit:'L',requested:.25,fulfilled:.25,delta:-.25,evidence:'planned',warnings:[],...patch});
const row=(patch={})=>({id:'private-id',category:'water',dayId:'d',stopId:'a',label:'Drinking',detail:'Container 1',amount:'−0.25 L',order:0,transactions:[entry()],...patch});
test('normal consumption is a compact row without accounting details',()=>{
 const r=row(),before=structuredClone(r);assert.deepEqual(presentItineraryEvent(r,'all'),{label:'Drinking',detail:'Container 1',amount:'−0.25 L',amountNote:'',issues:[]});assert.deepEqual(r,before);
});
test('requested and fulfilled are not confused; warnings never expose source IDs',()=>{
 const r=row({transactions:[entry({requested:2,fulfilled:1,warnings:['Water event private-id could not be fully completed.']})],amount:'−2 L'});
 const display=presentItineraryEvent(r,'all');assert.equal(display.amount,'−2 L');assert.equal(display.amountNote,'1 L fulfilled');assert.match(display.issues.join(' '),/Water use not fully covered/);assert.doesNotMatch(JSON.stringify(display),/private-id|ledger|transaction/);
});
test('refill retains meaningful availability and treatment warnings, not a second source-details panel',()=>{
 const r=row({label:'Refill',amount:'+0.65 L',transactions:[entry({kind:'add',requested:.65,fulfilled:.65,warnings:['Refill private-id: verify source and treatment before drinking.','Refill private-id: mapped water stop has no reported availability. Verify availability.']})]});
 const d=presentItineraryEvent(r,'water');assert.equal(d.label,'Water refill');assert.deepEqual(d.issues,['No treatment planned','Verify water availability']);assert.equal(d.amount,'+0.65 L');
 const unavailable=presentItineraryEvent({...r,transactions:[entry({kind:'add',warnings:['Refill private-id: mapped source is marked unavailable.']})]},'water');assert.ok(unavailable.issues.includes('Water source reported unavailable'));
});
test('meal labels are not repeated and an empty meal is not an accounting error',()=>{
 const r=row({category:'food',label:'Breakfast',detail:'breakfast',amount:'0 items',transactions:[]});assert.deepEqual(presentItineraryEvent(r,'all'),{label:'Breakfast',detail:'No ingredients added',amount:'',amountNote:'',issues:[]});
 const named=presentItineraryEvent({...r,label:'Oatmeal',amount:'1 items',transactions:[entry({category:'food',unit:'units',requested:1,fulfilled:1})]},'all');assert.equal(named.detail,'breakfast · 1 ingredient');
});
test('only generated fuel total is suppressed, not actual fuel events or pickup receipts',()=>{
 const d=row({category:'fuel',derived:true,outcome:entry({origin:'fuel-day',category:'fuel'})});assert.equal(isTimelineEvent(d),false);assert.equal(isTimelineEvent({...d,derived:false}),true);assert.equal(isTimelineEvent({...d,outcome:entry({origin:'day-arrival'})}),true);assert.equal(isTimelineEvent(row()),true);
});
test('pickup receipts remain visible under resource filters, including unknown quantities',()=>{
 const r=row({category:'resupply',label:'Town pickup',detail:'planned',amount:'2 items',transactions:[entry({origin:'unified-line',requested:null,fulfilled:null,evidence:'unknown'}),entry({category:'fuel',requested:10,fulfilled:5})]});assert.deepEqual(presentItineraryEvent(r,'water').issues,['Water quantity uncertain']);assert.match(presentItineraryEvent(r,'all').issues.join(' '),/Fuel use not fully covered/);
});
test('starting and remaining summary render the same typography and preserve zero, unknown and uncertainty',()=>{
 const {SupplySummary}=loadSource('components/builder/TripPlanner/DailyResourceSummary.tsx',mocks);const balances={food:{recorded:null,complete:false},water:{recorded:1.25,complete:false},fuel:{recorded:0,complete:true}};
 const start=expand(SupplySummary({title:'Starting supplies',balances})),end=expand(SupplySummary({title:'Remaining supplies',balances}));
 assert.match(text(end),/Remaining supplies\s+Food\s+Unknown\s+Water\s+1.25 L\s+Uncertain\s+Fuel\s+0 g/);const stripTitle=t=>JSON.stringify(t).replace(/Starting supplies|Remaining supplies/g,'Supplies');assert.equal(stripTitle(start),stripTitle(end));const values=nodes(end).filter(n=>n.props.className?.includes('tabular-nums'));assert.equal(values.length,3);assert.equal(new Set(values.map(n=>n.props.className.replace(/text-gray-(950|500)/g,''))).size,1);
});
test('map popup distinguishes no plan from a planned zero refill, keeps availability, and calls the right action',()=>{
 const Popup=loadSource('components/builder/TripPlanner/WaterWaypointPopup.tsx',mocks).default;let edits=0;const point={id:'a',name:'Oboe Creek',kind:'water',dayId:'d',elevationM:null};const mount=(p=point,refillLiters,onEdit=()=>edits++)=>expand(Popup({point:p,refillLiters,onEdit}));
 let tree=mount();assert.match(text(tree),/Oboe Creek.*Water source.*Planned refill.*Not planned.*Availability unverified.*Plan refill/);nodes(tree).find(n=>n.type==='button').props.onClick();assert.equal(edits,1);
 tree=mount(point,'full');assert.match(text(tree),/Refill to full.*Edit refill/);tree=mount(point,0);assert.match(text(tree),/0 L.*Edit refill/);assert.doesNotMatch(text(tree),/Not planned/);tree=mount({...point,resource:{waterReliability:'unavailable'}},.65);assert.match(text(tree),/0.65 L.*Source unavailable.*Edit refill/);
 assert.equal(nodes(expand(Popup({point,refillLiters:1}))).filter(n=>n.type==='button').length,0);tree=mount({...point,dayId:null});assert.equal(nodes(tree).filter(n=>n.type==='button').length,0);assert.match(text(tree),/Assign this stop to a day/);
});


test('refill shows projected addition instead of requested amount, keeps requested volume and groups source warnings',()=>{
 const refill=(id,fulfilled)=>{const outcome=entry({sourceId:id,kind:'add',requested:2,fulfilled,warnings:['Refill exceeded container capacity.','Verify source and treatment before drinking.']});return row({id,label:'Refill',amount:'+2 L',outcome,transactions:[outcome]});};
 const a=refill('a',1.82),b=refill('b',0),before=structuredClone([a,b]);
 for(const [event,amount] of [[a,'+1.82 L'],[b,'+0 L']]){const d=presentItineraryEvent(event,'all');assert.equal(d.amount,amount);assert.equal(d.detail,'Container 1 · 2 L requested');assert.equal(d.amountNote,'');assert.ok(!d.issues.includes('Water refill or receipt incomplete'));}
 const warnings=itineraryEventWarnings([a,b],'all');assert.equal(warnings.length,3);assert.match(warnings.find(w=>w.title==='Container capacity reached').detail,/1.82 L of 2 L/);assert.ok(warnings.some(w=>w.title==='No refill capacity remaining'));assert.equal(warnings.filter(w=>w.title==='No treatment planned').length,1);assert.deepEqual([a,b],before);
});
test('uncertain refill does not display requested quantity as a projected addition',()=>{
 const r=row({label:'Refill',amount:'+2 L',transactions:[entry({kind:'add',requested:2,fulfilled:null,evidence:'unknown'})]});const d=presentItineraryEvent(r,'all');assert.equal(d.amount,'Unknown');assert.match(d.detail,/2 L requested/);assert.ok(d.issues.includes('Water quantity uncertain'));
});
test('shared warning presentation preserves itinerary warning typography and severity',()=>{
 const W=loadSource('components/builder/TripPlanner/ItineraryWarnings.tsx',mocks).default;assert.equal(W({warnings:[]}),null);
 const tree=expand(W({warnings:[{id:'a',title:'Arrival after sunset',detail:'Est. 7:14 PM · Sunset 5:10 PM'},{id:'b',title:'Early departure',detail:'Sunrise',sunrise:true,advisory:true}]}));
 assert.equal(tree.props.role,'status');assert.equal(tree.props.className,'space-y-2 border-t border-gray-100 px-3 py-2');assert.match(text(tree),/Arrival after sunset.*Sunset 5:10 PM.*Early departure/);assert.ok(nodes(tree).some(n=>n.props.className==='text-xs font-semibold text-amber-900'));assert.ok(nodes(tree).some(n=>n.props.className==='text-xs font-semibold text-gray-700'));
});

const {refillProjection}=loadSource('lib/itinerary-event-presentation.ts');
const refillRow=(id,fulfilled,extraWarnings=[])=>row({id,label:'Refill',amount:'+2 L',transactions:[entry({kind:'add',requested:2,fulfilled,warnings:['Refill exceeded container capacity',...extraWarnings]})]});
test('partial refill uses projected accepted amount and preserves requested amount',()=>{
 const r=refillRow('r1',1.82);const before=structuredClone(r);
 assert.deepEqual(refillProjection(r),{amount:'+1.82 L',requested:'2 L',accepted:'1.82 L',partial:true,empty:false});assert.deepEqual(r,before);
 assert.equal(refillProjection(refillRow('r2',0)).amount,'+0 L');assert.equal(refillProjection(row()),null);
});
test('card warnings combine duplicate source messages but retain different capacity shortfalls',()=>{
 const source='Verify source and treatment before drinking';const a=refillRow('r1',1.82,[source]),b=refillRow('r2',0,[source]);const w=itineraryEventWarnings([a,b],'water');
 assert.equal(w.length,3);assert.equal(w.filter(x=>x.title==='No treatment planned').length,1);assert.ok(w.some(x=>x.title==='Container capacity reached'&&x.detail.includes('1.82 L of 2 L')));assert.ok(w.some(x=>x.title==='No refill capacity remaining'&&x.detail.includes('0 L of 2 L')));assert.ok(!w.some(x=>x.title==='Refill incomplete'));
});
test('unknown outcomes and other source warnings are retained',()=>{
 const r=row({label:'Refill',transactions:[entry({kind:'add',requested:2,fulfilled:null,evidence:'unknown',warnings:['Water source marked unavailable','Review water treatment']})]});assert.equal(refillProjection(r),null);const w=itineraryEventWarnings([r],'water');assert.ok(w.some(x=>x.title==='Water quantity uncertain'));assert.ok(w.some(x=>x.title==='Water source reported unavailable'));assert.ok(w.some(x=>x.title==='Review water treatment'));
});
test('shared warning component matches established itinerary styling, includes advisory variant',()=>{
 const Warning=loadSource('components/builder/TripPlanner/ItineraryWarnings.tsx',mocks).default;
 assert.equal(Warning({warnings:[]}),null);
 const tree=expand(Warning({warnings:[{id:'sunset',title:'Arrival after sunset',detail:'Est. 7:14 PM · Sunset 5:10 PM'},{id:'sunrise',title:'Early departure',detail:'Sunrise at 8:00 AM',sunrise:true,advisory:true}]}));
 assert.equal(tree.props.className,'space-y-2 border-t border-gray-100 px-3 py-2');assert.match(text(tree),/Arrival after sunset.*Est\. 7:14 PM.*Early departure/);assert.equal(nodes(tree).filter(n=>n.type==='AlertTriangle').length,1);assert.equal(nodes(tree).filter(n=>n.type==='Sunrise').length,1);
});

test('unplaced consumption keeps its request but hides hypothetical fulfillment and shortage',()=>{
 const outcome=entry({requested:.25,fulfilled:0,delta:0,warnings:['Water event private-id could not be fully completed.','Additional water use exceeds available clean water.']});
 const a=row({stopId:null,outcome,transactions:[outcome]});const b={...a,id:'b'};
 const before=structuredClone([a,b]);const display=presentItineraryEvent(a,'all');assert.equal(display.amount,'−0.25 L');assert.equal(display.amountNote,'');assert.deepEqual(display.issues,[]);
 const warnings=itineraryEventWarnings([a,b],'all');assert.equal(warnings.length,1);assert.equal(warnings[0].title,'Event timing unknown');assert.match(warnings[0].detail,/day end/);
 assert.deepEqual([a,b],before);
 const placed={...a,stopId:'a'};assert.match(presentItineraryEvent(placed,'all').amountNote,/0 L fulfilled/);assert.ok(itineraryEventWarnings([placed],'all').some(w=>w.title==='Insufficient water for this event'));
});
test('unplaced refill shows planned amount or fill-to-full rather than speculative accepted volume',()=>{
 const outcome=entry({kind:'add',requested:2,fulfilled:0,warnings:['Refill exceeded container capacity.','Verify source and treatment before drinking.','Refill is not linked to a mapped source.']});
 const event=row({stopId:null,label:'Refill',amount:'+2 L',outcome,transactions:[outcome]});
 const display=presentItineraryEvent(event,'water');assert.equal(display.amount,'+2 L');assert.equal(display.amountNote,'');assert.equal(refillProjection(event),null);assert.ok(!display.issues.includes('Container capacity exceeded'));assert.ok(display.issues.includes('Water source not linked'));assert.ok(display.issues.includes('No treatment planned'));
 const full=presentItineraryEvent({...event,detail:'Refill to full',amount:'+0 L'},'water');assert.equal(full.amount,'');assert.equal(full.detail,'Refill to full');
});
test('unplaced card keeps editing, hides timing warning, collapses per day and opens for search',()=>{
 const outcome=entry({requested:.25,fulfilled:0,delta:0,balanceAfter:0,cleanBalanceAfter:0,warnings:['Water event could not be fully completed.']});
 const rows=[row({stopId:null,outcome,transactions:[outcome]})];let index=0;const slots=[];
 const report={sources:{},itineraryEvents:()=>rows,dayBalances:()=>undefined};
 const react={Fragment:'fragment',useEffect:()=>{},useMemo:fn=>fn(),useRef:v=>({current:v}),useState:initial=>{const i=index++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];}};
 const Component=loadSource('components/builder/TripPlanner/ConsumablesItinerary.tsx',{...mocks,react,'@/components/builder/TripFoodDraft':{useTripFoodDraft:()=>({plan:{},report})},'@/lib/water-assessment-view':{waterArrivalBalances:()=>new Map()},'@/lib/itinerary-timing':{calculateDayItinerary:()=>({stops:[]})},'./WaypointIcon':{default:'WaypointIcon'},'./ItineraryWarnings':loadSource('components/builder/TripPlanner/ItineraryWarnings.tsx',mocks),'./DailyResourceSummary':{default:'DailyResourceSummary',SupplySummary:'SupplySummary'},'./StopSelectPicker':{default:'StopSelectPicker'},'./EventAddMenu':{default:'EventAddMenu'},'./ConsumableEventDialog':{default:'ConsumableEventDialog'},'./ResupplyPickupDialog':{default:'ResupplyPickupDialog'}}).default;
 const days=[{id:'d',date:'2026-12-05'}],route={points:[],days,resourceFilter:'all',expandedDayIds:['d'],metrics:{dayMetrics:[]},readOnly:false,dirty:false,pending:false};const props={buildId:'trip',days,route,people:2,packLines:[],renderDaySummary:()=>null,onEditMeals:()=>{}};
 const render=()=>{index=0;return expand(Component(props));};let tree=render();const getHeading=()=>nodes(tree).find(n=>n.type==='button'&&text(n).includes('Unplaced events'));const edit=()=>nodes(tree).find(n=>n.props['aria-label']==='Edit Drinking');const menu=()=>nodes(tree).find(n=>n.type==='EventAddMenu'&&n.props.label==='Add day event');
 assert.equal(getHeading().props['aria-expanded'],true);assert.ok(edit());assert.ok(menu());assert.ok(!nodes(getHeading()).some(n=>n.type==='Clock'));assert.ok(nodes(getHeading()).some(n=>n.type==='ChevronDown'));assert.doesNotMatch(text(tree),/Event timing unknown/);assert.match(text(tree),/Water events are assumed to occur at day end until scheduled/);assert.equal(nodes(tree).filter(n=>n.type==='AlertTriangle').length,0);assert.ok(!nodes(tree).some(n=>n.type==='EventAddMenu'&&n.props.label==='Add unplaced event'));assert.doesNotMatch(text(tree),/Remaining water uncertain|fulfilled|Insufficient water for this event/);
 getHeading().props.onClick();tree=render();assert.equal(getHeading().props['aria-expanded'],false);assert.ok(!edit());assert.ok(menu());
 nodes(tree).find(n=>n.props['aria-label']==='Find event').props.onChange({target:{value:'Drinking'}});tree=render();assert.equal(getHeading().props['aria-expanded'],true);assert.ok(edit());assert.ok(!menu());
 nodes(tree).find(n=>n.props['aria-label']==='Clear search').props.onClick();tree=render();menu().props.onChoose('water');tree=render();assert.equal(getHeading().props['aria-expanded'],true);assert.deepEqual(nodes(tree).find(n=>n.type==='ConsumableEventDialog').props.scope,{dayId:'d',stopId:null});
 route.points=[{id:'a',dayId:'d',kind:'waypoint',name:'Trailhead',lat:49,lng:-123,elevationM:null}];tree=render();assert.ok(!menu());assert.ok(edit());assert.ok(nodes(tree).some(n=>n.type==='EventAddMenu'&&n.props.label==='Add event after Trailhead'));
 rows.length=0;tree=render();assert.equal(getHeading(),undefined);
});

 test('OSM-default refill explains map inference rather than generic unknown and preserves capacity/treatment findings',()=>{
 const r=refillRow('r1',.55,['Refill r1: mapped water stop has no reported availability. OSM default flow assumption; verify availability.','Refill r1: verify source and treatment before drinking.']);
 const before=structuredClone(r),warnings=itineraryEventWarnings([r],'water');
 assert.ok(warnings.some(w=>w.title==='Likely year-round water source'&&w.detail.includes('Current availability has not been verified')));
 assert.ok(!warnings.some(w=>w.title==='Water availability unverified'));
 assert.ok(warnings.some(w=>w.title==='Container capacity reached'));
 assert.ok(warnings.some(w=>w.title==='No treatment planned'));
 assert.equal(presentItineraryEvent(r,'water').amount,'+0.55 L');assert.deepEqual(r,before);
 });

 test('OSM-default information uses TrailPicker green and retains real amber warnings',()=>{
 const W=loadSource('components/builder/TripPlanner/ItineraryWarnings.tsx',mocks).default;
 const r=refillRow('r1',.55,['OSM default flow assumption; verify availability.','Verify source and treatment before drinking.']);
 const warnings=itineraryEventWarnings([r,r],'water');
 const info=warnings.filter(w=>w.informational);
 assert.equal(info.length,1);assert.equal(info[0].title,'Likely year-round water source');
 assert.equal(info[0].detail,'OpenStreetMap suggests this source flows year-round. Current availability has not been verified.');
 const tree=expand(W({warnings}));
 const icons=nodes(tree).filter(n=>n.type==='Info');assert.equal(icons.length,1);assert.match(icons[0].props.className,/text-green-700/);
 assert.ok(nodes(tree).some(n=>n.props.className==='text-xs font-semibold text-green-800'&&text(n)===info[0].title));
 assert.equal(nodes(tree).filter(n=>n.type==='AlertTriangle').length,2);
 for(const title of ['Container capacity reached','No treatment planned'])assert.ok(nodes(tree).some(n=>n.props.className==='text-xs font-semibold text-amber-900'&&text(n)===title));
 for(const source of ['No reported availability','Seasonal water source','Marked unavailable']){
 const other=itineraryEventWarnings([refillRow('other',2,[source])],'water');assert.ok(other.every(w=>!w.informational));
 }
 });



test('expanded daily water warning has neutral copy and distinct uncertainty icons',()=>{
 const Daily=loadSource('components/builder/TripPlanner/DailyResourceSummary.tsx',mocks).default;
 const reasons=['Unplaced water events count toward daily totals.','Projected refills depend on unknown, assumed or seasonal source availability.','One or more water receipts have unknown quantities.','Saved daily distance is not mapped.','Other incomplete information.'];
 const report={route:[],dayBalances:()=>undefined,sources:{water:{days:[{dayId:'d',shortfallLiters:.5}]},waterUncertainty:new Map([['d',reasons]])}};
 const render=()=>expand(Daily({dayId:'d',dayNumber:1,plan:{},report,rateLpkm:null,filter:'water',blocked:false,onChange:()=>{}}));
 const detail=nodes(render()).find(n=>n.type==='details');assert.ok(detail);assert.equal(detail.props.open,undefined);
 const summary=nodes(detail).find(n=>n.type==='summary');assert.match(text(summary),/Possible water shortage.*0.5 L/);assert.ok(nodes(summary).some(n=>n.type==='AlertTriangle'));
 const heading=nodes(detail).find(n=>n.type==='p'&&text(n)==='Why is this uncertain?');assert.match(heading.props.className,/text-gray-900/);assert.doesNotMatch(heading.props.className,/text-amber/);
 const items=nodes(detail).filter(n=>n.type==='li');assert.equal(items.length,5);
 for(const [i,icon] of ['Clock','Droplets','Droplets','MapPin','Info'].entries()){
  const row=nodes(items[i]);const symbol=row.find(n=>n.type===icon);assert.ok(symbol);assert.match(symbol.props.className,/text-amber-700/);assert.equal(symbol.props['aria-hidden'],'true');assert.ok(row.some(n=>n.type==='p'&&n.props.className.includes('text-gray-900')));assert.ok(row.some(n=>n.type==='p'&&n.props.className.includes('text-gray-600')));
 }
 assert.deepEqual(report.sources.waterUncertainty.get('d'),reasons);
 report.sources.waterUncertainty.set('d',[]);const known=nodes(render()).find(n=>n.type==='details');assert.match(text(known),/Water shortage/);assert.doesNotMatch(text(known),/Why is this uncertain/);assert.ok(nodes(known).some(n=>n.type==='p'&&n.props.className.includes('text-gray-600')&&text(n).includes('not confirmed trail conditions')));
});
