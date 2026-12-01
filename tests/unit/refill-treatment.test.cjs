const test=require('node:test');const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {validateWaterPlan,projectWaterPlan,readWaterPlan}=loadSource('lib/water-system.ts');
const {createConsumablesReport}=loadSource('lib/consumables-report.ts');
const {presentItineraryEvent,itineraryEventWarnings}=loadSource('lib/itinerary-event-presentation.ts');
const {reviewTreatmentGear}=loadSource('lib/water-advisory.ts');
const days=['d1','d2'],points=[{id:'creek',dayId:'d1',kind:'water',name:'Creek',resource:{waterReliability:'reliable'}},{id:'next',dayId:'d2',kind:'water',name:'Next',resource:{waterReliability:'reliable'}}];
const fill=(id='fill',extra={})=>({id,dayId:'d1',position:1,kind:'refill',containerId:'',allocation:'full',liters:0,sourceQuality:'unknown',waypointId:'creek',treatmentMethod:'filter',filterId:'f',...extra});
const plan=()=>({startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'b',name:'Bottle',capacityL:3,startingLiters:1,kind:'clean'},{id:'raw',name:'Raw',capacityL:2,startingLiters:0,kind:'untreated'}],filters:[{id:'f',name:'Filter',remainingCapacityLiters:1.5,linkedGearItemId:'gear'}],treatmentSupplies:[{id:'c',name:'Tablets',startingUnits:2,litersPerUnit:.5}],events:[fill()]});
const run=(p,route=points)=>projectWaterPlan(validateWaterPlan(p,days,route),days,route);
test('inline filter refill validates, uses rated capacity, credits water exactly once, and retains actual capacity warning',()=>{const p=plan(),snapshot=structuredClone(p);const v=validateWaterPlan(p,days,points);assert.deepEqual(readWaterPlan(v),v);const r=run(p),b=r.eventBalances[0];assert.equal(b.fulfilledLiters,1.5);assert.equal(b.cleanAfterLiters,2.5);assert.equal(b.shortfallLiters,.5);assert.equal(b.overflowLiters,0);assert.equal(b.filterLitersUsed,1.5);assert.equal(r.filterBalances[0].remainingLiters,0);assert.equal(r.days[0].refilledLiters,1.5);assert.equal(r.days[0].treatedLiters,1.5);assert.match(b.warnings.join(' '),/insufficient user-entered remaining rated capacity/);assert.doesNotMatch(b.warnings.join(' '),/Water safety unverified/);assert.deepEqual(p,snapshot);});
test('filter stock is shared across days and separate treatment events',()=>{const p=plan();p.filters[0].remainingCapacityLiters=2.5;p.events.push({id:'drink',dayId:'d1',position:2,kind:'consume',containerId:'b',liters:2});p.events.push(fill('second',{dayId:'d2',waypointId:'next'}));const r=run(p);assert.equal(r.eventBalances[0].fulfilledLiters,2);assert.equal(r.eventBalances[2].fulfilledLiters,.5);assert.equal(r.filterBalances[0].usedLiters,2.5);});
test('inventory switch overrides legacy event opt-outs and distinguishes unknown from exhausted',()=>{const p=plan();p.filters[0].remainingCapacityLiters=0;assert.equal(run(p).eventBalances[0].fulfilledLiters,2);p.filters[0].capacityTrackingEnabled=true;assert.equal(run(p).eventBalances[0].fulfilledLiters,0);p.events[0].filterCapacityUntracked=true;assert.equal(run(p).eventBalances[0].fulfilledLiters,0);p.filters[0].capacityTrackingEnabled=false;const r=run(p);assert.equal(r.eventBalances[0].fulfilledLiters,2);assert.equal(r.filterBalances[0].usedLiters,0);assert.doesNotMatch(r.eventBalances[0].warnings.join(' '),/untracked/);assert.equal(validateWaterPlan(p,days,points).filters[0].capacityTrackingEnabled,false);assert.equal(validateWaterPlan(p,days,points).events[0].filterCapacityUntracked,true);});
test('disabling tracking preserves stored positive capacity and applies to separate treatment too',()=>{const p=plan();p.filters[0].capacityTrackingEnabled=false;p.filters[0].remainingCapacityLiters=.25;p.containers[1].startingLiters=1;p.startingLiters=2;p.events=[{id:'treat',dayId:'d1',position:1,kind:'treat',containerId:'raw',targetContainerId:'b',liters:1,treatmentMethod:'filter',filterId:'f'}];assert.equal(run(p).eventBalances[0].fulfilledLiters,1);assert.equal(run(p).filterBalances[0].usedLiters,0);p.filters[0].capacityTrackingEnabled=true;assert.equal(run(p).eventBalances[0].fulfilledLiters,.25);assert.equal(run(p).filterBalances[0].remainingLiters,0);p.filters[0].capacityTrackingEnabled='false';assert.throws(()=>validateWaterPlan(p,days,points));});
test('chemical refill debits units only for fitting water and shares supply stock',()=>{const p=plan();p.events=[fill('first',{allocation:'amount',liters:.4,treatmentMethod:'chemical',filterId:undefined,treatmentSupplyId:'c'}),fill('second',{position:2,allocation:'amount',liters:2,treatmentMethod:'chemical',filterId:undefined,treatmentSupplyId:'c'})];const r=run(p);assert.equal(r.eventBalances[0].treatmentUnitsUsed,1);assert.equal(r.eventBalances[1].fulfilledLiters,.5);assert.equal(r.eventBalances[1].treatmentUnitsUsed,1);assert.equal(r.treatmentSupplyBalances[0].remainingUnits,0);});
test('unavailable source does not credit water or deduct treatment inventory',()=>{const p=plan(),route=structuredClone(points);route[0].resource.waterReliability='unavailable';const r=run(p,route);assert.equal(r.eventBalances[0].fulfilledLiters,0);assert.equal(r.filterBalances[0].usedLiters,0);assert.equal(r.days[0].shortfallLiters,0);});
test('custom refill to one clean container respects both storage and treatment constraints',()=>{const p=plan();p.events=[fill('fill',{allocation:undefined,containerId:'b',liters:3})];const b=run(p).eventBalances[0];assert.equal(b.fulfilledLiters,1.5);assert.equal(b.overflowLiters,1);assert.equal(b.shortfallLiters,.5);});
test('invalid treatment references and untreated container treatment are rejected',()=>{for(const extra of [{filterId:'missing'},{filterId:undefined},{treatmentMethod:'boil',filterId:undefined},{allocation:undefined,containerId:'raw',sourceQuality:'untreated',liters:1},{treatmentMethod:'chemical',filterId:undefined,treatmentSupplyId:'c',filterCapacityUntracked:true}]){const p=plan();p.events=[fill('fill',extra)];assert.throws(()=>validateWaterPlan(p,days,points));}});
test('itinerary exposes selected treatment and capacity warning, gear checks include refill',()=>{const p=plan();const r=createConsumablesReport({foods:[],meals:[],water:p},days,points,{baseGrams:0,consumableGrams:0,lines:[]});const e=r.itineraryEvents(points,new Map()).find(e=>e.id==='fill');assert.match(presentItineraryEvent(e,'water').detail,/Treatment: Filter/);assert.ok(itineraryEventWarnings([e],'water').some(w=>w.title==='Check remaining filter capacity'));assert.ok(reviewTreatmentGear(p,[]).some(i=>i.eventId==='fill'));});
test('simultaneous storage and treatment limits do not mislabel the treatment-limited receipt as container space',()=>{const p=plan();p.events=[fill('fill',{allocation:'amount',liters:3})];const r=createConsumablesReport({foods:[],meals:[],water:p},days,points,{baseGrams:0,consumableGrams:0,lines:[]});const e=r.itineraryEvents(points,new Map()).find(e=>e.id==='fill');const w=itineraryEventWarnings([e],'water');assert.equal(w.find(x=>x.title==='Container capacity reached').detail,'Requested refill exceeds available container capacity.');assert.ok(w.some(x=>x.title==='Check remaining filter capacity'));});


// v243.hotfix3: the same source-quality and equipment state must produce the
// same treatment notice regardless of whether flow was manually set or inferred.
const {waterCompatibilityFindings}=loadSource('lib/water-compatibility.ts');
const {consumablesFindings}=loadSource('lib/consumables-findings.ts');
const settings={rateLpkm:null,reserveL:0,capacityL:3,automaticDrinking:false};
const makeReport=(p,route=points)=>createConsumablesReport({foods:[],meals:[],water:p},days,route,{baseGrams:0,consumableGrams:0,lines:[{id:'gear',name:'Filter',quantity:1}]});
const warningRows=(r,id='fill')=>itineraryEventWarnings(r.itineraryEvents(r.route,new Map()).filter(e=>e.id===id),'water');
const compatibility=r=>[...waterCompatibilityFindings(r,settings,1,4),...consumablesFindings(r)];
test('manual reliable and OSM inferred sources have identical untreated-refill notices',()=>{
 const p=plan();p.events=[fill('fill',{treatmentMethod:undefined,filterId:undefined})];
 const manual=structuredClone(points),osm=structuredClone(points);manual[0].resource.reliabilityOrigin='manual';osm[0].resource={waterReliability:'reliable',reliabilityOrigin:'osm',osmSource:{basis:'osm_default'}};
 const a=makeReport(p,manual),b=makeReport(p,osm),aw=warningRows(a),bw=warningRows(b);
 const notice=aw.find(w=>w.title==='No treatment planned');assert.ok(notice);assert.equal(notice.detail,'Water safety is unverified. Plan appropriate treatment before drinking.');assert.deepEqual(bw.find(w=>w.title==='No treatment planned'),notice);
 assert.ok(!aw.some(w=>/availability|year-round/i.test(w.title)));assert.ok(bw.some(w=>w.title==='Likely year-round water source'&&w.informational));
 for(const r of [a,b]){assert.ok(compatibility(r).some(w=>w.title==='Water · No treatment planned'&&w.level==='review'));assert.equal(r.sources.water.eventBalances[0].fulfilledLiters,2);}
});
test('recorded potable quality suppresses missing treatment notice, without suppressing availability',()=>{
 const p=plan();p.events=[fill('fill',{treatmentMethod:undefined,filterId:undefined,sourceQuality:'verified-potable'})];const route=structuredClone(points);route[0].resource.waterReliability='seasonal';const r=makeReport(p,route);
 assert.ok(warningRows(r).some(w=>w.title==='Seasonal source may be dry'));assert.ok(!warningRows(r).some(w=>/No treatment planned|Water safety unverified/.test(w.title)));assert.ok(!compatibility(r).some(w=>w.title==='Water · No treatment planned'));
});
test('assigned filter is named; capacity off produces no notices, while tracked shortage remains a warning',()=>{
 const p=plan();p.filters[0].capacityTrackingEnabled=false;p.filters[0].remainingCapacityLiters=0;let r=makeReport(p),w=warningRows(r),f=compatibility(r);
 const row=r.itineraryEvents(r.route,new Map()).find(e=>e.id==='fill');assert.match(presentItineraryEvent(row,'water').detail,/Treatment: Filter/);assert.deepEqual(w,[]);assert.ok(!f.some(x=>/Filter capacity not tracked|Water safety unverified|Treatment needs review/.test(x.title)));assert.equal(r.sources.water.eventBalances[0].fulfilledLiters,2);
 p.filters[0].capacityTrackingEnabled=true;r=makeReport(p);w=warningRows(r);f=compatibility(r);assert.ok(w.some(x=>x.title==='Check remaining filter capacity'&&!x.advisory&&!x.informational));assert.ok(f.some(x=>x.title==='Water · Treatment needs review'&&x.level==='review'));assert.equal(r.sources.water.eventBalances[0].fulfilledLiters,0);
});
test('chemical depletion and missing treatment equipment remain warnings',()=>{
 const p=plan();p.events=[fill('fill',{treatmentMethod:'chemical',filterId:undefined,treatmentSupplyId:'c'})];let r=makeReport(p);assert.match(presentItineraryEvent(r.itineraryEvents(r.route,new Map()).find(e=>e.id==='fill'),'water').detail,/Treatment: Tablets/);assert.ok(warningRows(r).some(w=>w.title==='Insufficient treatment supplies'));assert.equal(r.sources.water.eventBalances[0].fulfilledLiters,1);
 p.events=[fill('fill',{filterId:'missing'})];r=makeReport(p);assert.ok(warningRows(r).some(w=>w.title==='Treatment equipment missing'));assert.equal(r.sources.water.eventBalances[0].fulfilledLiters,0);
});
test('unavailable source does not suggest treatment or credit water; unplaced source still has safety notice',()=>{
 const p=plan();p.events=[fill('fill',{treatmentMethod:undefined,filterId:undefined})];const route=structuredClone(points);route[0].resource.waterReliability='unavailable';let r=makeReport(p,route);assert.ok(warningRows(r).some(w=>w.title==='Water source reported unavailable'));assert.ok(!warningRows(r).some(w=>w.title==='No treatment planned'));assert.equal(r.sources.water.eventBalances[0].fulfilledLiters,0);
 p.events[0].waypointId=undefined;r=makeReport(p);assert.ok(warningRows(r).some(w=>w.title==='No treatment planned'));assert.ok(compatibility(r).some(x=>x.title==='Water · No treatment planned'));
});

test('exactly sufficient tracked capacity creates no refill warning but subsequent demand is checked',()=>{
 const p=plan();p.filters[0].capacityTrackingEnabled=true;p.filters[0].remainingCapacityLiters=2;
 let r=makeReport(p);assert.deepEqual(warningRows(r),[]);assert.equal(r.sources.water.filterBalances[0].remainingLiters,0);
 p.events.push({id:'drink',dayId:'d1',position:2,kind:'consume',containerId:'b',liters:1,waypointId:'creek'});p.events.push(fill('next-fill',{dayId:'d2',waypointId:'next'}));r=makeReport(p);assert.ok(warningRows(r,'next-fill').some(w=>w.title==='Check remaining filter capacity'));
});
test('configured filter leaves inferred source availability warning unchanged',()=>{
 const p=plan();p.filters[0].capacityTrackingEnabled=false;const route=structuredClone(points);route[0].resource={waterReliability:'reliable',reliabilityOrigin:'osm',osmSource:{basis:'osm_default'}};
 const r=makeReport(p,route);assert.deepEqual(warningRows(r).map(w=>w.title),['Likely year-round water source']);assert.equal(r.sources.water.eventBalances[0].sourceAvailability,'conditional');
});
test('disabled linked filter capacity does not produce a separate treatment capacity warning',()=>{
 const p=plan();p.filters[0].capacityTrackingEnabled=false;p.containers[1].startingLiters=1;p.startingLiters=2;p.events=[{id:'treat',dayId:'d1',position:1,kind:'treat',containerId:'raw',targetContainerId:'b',liters:1,treatmentMethod:'filter',filterId:'f',treatmentGearItemId:'gear'}];const r=run(p);assert.equal(r.eventBalances[0].fulfilledLiters,1);assert.deepEqual(r.eventBalances[0].warnings,[]);
});
