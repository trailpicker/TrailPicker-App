const test=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {createConsumablesReport}=loadSource('lib/consumables-report.ts');
const {deriveAutomaticWater,withAutomaticWater}=loadSource('lib/automatic-water.ts');
const {projectWaterPlan,validateWaterPlan}=loadSource('lib/water-system.ts');
const {waterCompatibilityFindings}=loadSource('lib/water-compatibility.ts');
const {presentItineraryEvent}=loadSource('lib/itinerary-event-presentation.ts');
const day=(id,n=1,distanceKm=null)=>({id,date:new Date(Date.UTC(2026,11,n)),distanceKm});
const point=(id,index,kind='waypoint',dayId='d1')=>({id,name:id,lat:49+index*.01,lng:-123,elevationM:null,kind,dayId});
const connect=(a,b,km)=>({...a,trailToNext:{toId:b.id,geometry:[[a.lat,a.lng],[b.lat,b.lng]],distanceM:km*1000,source:'gpx'}});
const route=()=>{const a=point('Trailhead',0,'trailhead'),b={...point('Creek',1,'water'),resource:{waterReliability:'reliable'}},c=point('Hut',2,'camp');return [connect(a,b,4),connect(b,c,8),c];};
const ctx=(days=[day('d1')],people=2)=>({days,people,logistics:{routeTiming:{paceKmh:4,breaks:{style:'minimal',customMinutesPerHour:10,lunchMinutes:0,lunchThresholdMinutes:240}},phase6:{settings:{rateLpkm:.15,reserveL:0,capacityL:4}}}});
const plan=()=>({foods:[],meals:[],water:{startingLiters:4,countInPack:true,reserveLiters:.5,containers:[{id:'a',name:'A',kind:'clean',capacityL:4,startingLiters:4}],events:[]}});
const meal=(stopId='Hut',waterLiters=.75)=>({id:'dinner',dayId:'d1',slot:'dinner',label:'Dinner',notes:'',audience:'group',serves:2,heated:true,requirements:['water'],scenarioId:'default',waterLiters,stopId});
const pack={baseGrams:1000,consumableGrams:0,lines:[]};
const report=(p,r=route(),c=ctx())=>createConsumablesReport(p,c.days.map(d=>d.id),r,pack,c);
const refill=(liters=1.2)=>({id:'refill',dayId:'d1',position:1,kind:'refill',liters,containerId:'a',waypointId:'Creek',sourceQuality:'verified-potable'});
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.002,`${actual} != ${expected}`);
test('walking before a refill frees actual capacity; only explicit cooking events debit water',()=>{
 const p=plan();p.water.events=[refill(),{id:'cook',dayId:'d1',position:2,kind:'consume',liters:.75,containerId:'a',waypointId:'Hut',purpose:'cooking'}];p.mealEvents=[meal()];const before=structuredClone(p),r=report(p);const balances=r.sources.water.eventBalances;
 assert.deepEqual(balances.map(b=>b.kind),['consume','refill','consume','consume']);
 close(balances[0].fulfilledLiters,1.2);close(balances[1].fulfilledLiters,1.2);close(balances[1].overflowLiters,0);
 close(balances[2].fulfilledLiters,2.4);close(balances[3].fulfilledLiters,.75);close(r.dayBalances('d1').end.water.recorded,.85);
 assert.equal(r.sources.automation.days[0].drinkingLiters,3.6);assert.equal(r.sources.automation.days[0].cookingLiters,.75);
 assert.deepEqual(p,before);assert.equal(r.timeline.events.filter(e=>e.origin==='automatic-water').length,2);
 assert.equal(r.timeline.events.find(e=>e.sourceId==='refill').fulfilled,1.2);
});
test('shortage appears on the outgoing leg before a refill, not hidden by later stock',()=>{
 const p=plan();p.water.startingLiters=.5;p.water.containers[0].startingLiters=.5;p.water.events=[refill(4)];const r=report(p);
 const rows=r.itineraryEvents(route(),new Map());const leg=rows.find(e=>e.outcome?.origin==='automatic-water'&&e.stopId==='Trailhead');assert.ok(leg.after);assert.equal(leg.derived,true);
 assert.match(presentItineraryEvent(leg,'water').issues.join(' '),/may run out before the next stop/i);
 assert.equal(r.sources.water.eventBalances[0].shortfallLiters,.7);
 const findings=waterCompatibilityFindings(r,{rateLpkm:.15,reserveL:0,capacityL:4},2,4);assert.ok(findings.some(f=>f.title.includes('May run out')&&f.detail.includes('Creek')));
});
test('automatic water uses all clean containers, never untreated stock',()=>{
 const p=plan();p.water.startingLiters=3;p.water.containers=[{id:'a',name:'A',kind:'clean',capacityL:1,startingLiters:.5},{id:'b',name:'B',kind:'clean',capacityL:1,startingLiters:.5},{id:'raw',name:'Raw',kind:'untreated',capacityL:2,startingLiters:2}];
 const r=report(p),first=r.sources.water.eventBalances[0];close(first.fulfilledLiters,1);close(first.shortfallLiters,.2);close(first.untreatedAfterLiters,2);close(first.cleanAfterLiters,0);
});
test('missing route distance is explicitly uncertain and never invents a walking leg',()=>{
 const p=plan(),points=route();delete points[1].trailToNext;const r=report(p,points);
 assert.equal(r.sources.automation.requests.length,1);assert.equal(r.sources.automation.days[0].incomplete,true);assert.match(r.sources.automation.days[0].warnings.join(' '),/Hut/);assert.equal(r.dayBalances('d1').end.water.complete,false);
});
test('saved daily distance is unplaced, not spread over unknown legs',()=>{
 const p=plan();const r=report(p,[],ctx([day('d1',1,8)]));const req=r.sources.automation.requests[0];assert.equal(req.stopId,undefined);close(req.liters,2.4);assert.equal(r.sources.automation.days[0].incomplete,true);close(r.sources.water.days[0].endLiters,1.6);
});
test('additional manual use is separate from automatic drinking',()=>{
 const p=plan();p.water.events=[{id:'manual',dayId:'d1',position:1,kind:'consume',liters:.2,containerId:'a',purpose:'other',afterWaypointId:'Trailhead'}];const r=report(p);const req=r.sources.automation.requests.find(e=>e.stopId==='Trailhead');close(req.liters,1.2);close(r.sources.water.days[0].usedLiters,3.8);assert.equal(p.water.events.length,1);
});
test('meal quantities never debit water; manual cooking events count once',()=>{
 const p=plan();p.mealEvents=[{...meal(undefined,.3),stopId:undefined,portionMode:'per-person'}];const r=report(p);close(r.sources.automation.days[0].cookingLiters,0);close(r.sources.water.days[0].usedLiters,3.6);assert.equal(r.sources.automation.days[0].incomplete,false);
 p.water.events=[{id:'cook',dayId:'d1',position:1,kind:'consume',liters:.2,containerId:'a',purpose:'cooking'}];const manual=report(p);close(manual.sources.automation.days[0].cookingLiters,.2);close(manual.sources.automation.days[0].manualLiters,0);close(manual.sources.water.eventBalances.at(-1).requestedLiters,.2);assert.equal(manual.sources.automation.days[0].incomplete,true);
});
test('overnight departure consumes on the next day with no duplicate camp leg',()=>{
 const p=plan(),a=point('Start',0,'trailhead'),c=point('Camp',1,'camp'),b=point('End',2,'waypoint','d2');const points=[connect(a,c,4),connect(c,b,4),b];const r=report(p,points,ctx([day('d1'),day('d2',2)]));
 close(r.dayBalances('d1').end.water.recorded,2.8);close(r.dayBalances('d2').start.water.recorded,2.8);close(r.dayBalances('d2').end.water.recorded,1.6);
 const leg=r.itineraryEvents(points,new Map([['d2','Camp']])).find(e=>e.dayId==='d2'&&e.outcome?.origin==='automatic-water');assert.equal(leg.stopId,'Camp');assert.equal(leg.after,true);
});
test('no automatic events are saved or accepted by strict persisted validator',()=>{
 const p=plan(),points=route(),derived=withAutomaticWater(p.water,deriveAutomaticWater(p,['d1'],points,ctx()));assert.equal(p.water.events.length,0);assert.throws(()=>validateWaterPlan(derived,['d1'],points));assert.ok(derived.events.every(e=>e.automatic));
});
test('legacy standalone reports preserve explicit-only semantics without route context',()=>{
 const p=plan();const r=createConsumablesReport(p,['d1'],route(),pack);assert.equal(r.sources.automation,undefined);close(r.sources.water.days[0].endLiters,4);
});
test('linked resupply receipt uses space freed by automatic drinking',()=>{
 const p=plan();const points=route();points[1].kind='resupply';p.resupplyPlan={version:1,events:[{id:'pickup',dayId:'d1',waypointId:'Creek',name:'Pickup',status:'planned',order:1,waterInventoryLinked:true,lines:[{id:'line',category:'water',description:'Water',quantity:1.2,waterPosition:1,waterContainerId:'a',waterSourceQuality:'verified-potable'}]}]};
 const r=report(p,points);const receipt=r.sources.linked.receipts[0];close(receipt.fulfilled,1.2);close(receipt.remaining,4);assert.equal(r.sources.water.totalOverflowLiters,0);
});
test('changes to saved rate and group size regenerate the projection without saving events',()=>{
 const p=plan();const c=ctx([day('d1')],1);c.logistics.phase6.settings.rateLpkm=.1;
 const r=report(p,route(),c);close(r.sources.automation.days[0].drinkingLiters,1.2);close(r.sources.water.days[0].endLiters,2.8);assert.equal(p.water.events.length,0);
});


test('trip group size controls drinking; meal servings do not debit water',()=>{
 const p=plan();p.mealParticipants=[{id:'old',name:'Old roster'}];p.mealEvents=[{...meal(),portionMode:'per-person',serves:1}];
 const r=report(p,route(),ctx([day('d1')],3));
 close(r.sources.automation.days[0].drinkingLiters,5.4);
 close(r.sources.automation.days[0].cookingLiters,0);
});
test('water CSV includes the same automatic deductions as the itinerary report',()=>{
 const {exportWaterPlanCsv}=loadSource('lib/trip-resources-export.ts');
 const p=plan();p.water.events=[refill()];p.mealEvents=[meal()];const c=ctx();const r=report(p,route(),c);
 const csv=exportWaterPlanCsv({name:'Trip',days:c.days,points:route(),foodPlan:p,people:c.people,planningLogistics:c.logistics},true);
 assert.match(csv,/Drinking water · before Creek/);assert.doesNotMatch(csv,/Dinner · cooking water/);
 assert.ok(csv.includes(`"${r.sources.water.days[0].cleanEndLiters}"`));
});

const sharedRefill=(allocation='full',liters=0)=>({...refill(liters),allocation,containerId:''});
test('shared full refill re-evaluates route consumption and fills clean containers only',()=>{
 const p=plan();p.water.containers=[{id:'a',name:'A',kind:'clean',capacityL:1,startingLiters:1},{id:'b',name:'B',kind:'clean',capacityL:2,startingLiters:2},{id:'raw',name:'Raw',kind:'untreated',capacityL:2,startingLiters:1}];p.water.events=[sharedRefill()];
 const valid=validateWaterPlan(p.water,['d1'],route());assert.equal(valid.events[0].allocation,'full');const original=structuredClone(p);
 const r=report(p),b=r.sources.water.eventBalances.find(e=>e.id==='refill');close(b.cleanBeforeLiters,1.8);close(b.requestedLiters,1.2);close(b.cleanAfterLiters,3);close(b.untreatedAfterLiters,1);close(b.overflowLiters,0);
 close(r.timeline.events.find(e=>e.sourceId==='refill').requested,1.2);assert.match(presentItineraryEvent(r.itineraryEvents(route(),new Map()).find(e=>e.id==='refill'),'water').amount,/1.2 L/);
 const changed=report(p,route(),ctx([day('d1')],1));close(changed.sources.water.eventBalances.find(e=>e.id==='refill').requestedLiters,.6);assert.deepEqual(p,original);
});
test('shared amount fills multiple containers and warns about overflow; pooled extra use never touches untreated water',()=>{
 const p=plan();p.water.containers=[{id:'a',name:'A',kind:'clean',capacityL:1,startingLiters:.5},{id:'b',name:'B',kind:'clean',capacityL:2,startingLiters:1.5},{id:'raw',name:'Raw',kind:'untreated',capacityL:3,startingLiters:2}];p.water.events=[sharedRefill('amount',3),{id:'extra',dayId:'d1',position:2,kind:'consume',allocation:'amount',containerId:'',liters:4,purpose:'other'}];
 const valid=validateWaterPlan(p.water,['d1'],route());const r=projectWaterPlan(valid,['d1'],route());const [add,use]=r.eventBalances;close(add.fulfilledLiters,1);close(add.overflowLiters,2);close(use.fulfilledLiters,3);close(use.shortfallLiters,1);close(use.untreatedAfterLiters,2);
});
test('full refill at full capacity is valid, adds nothing and does not overflow',()=>{const p=plan();p.water.events=[sharedRefill()];const r=projectWaterPlan(validateWaterPlan(p.water,['d1'],route()),['d1'],route());close(r.eventBalances[0].requestedLiters,0);close(r.totalOverflowLiters,0);});
test('full instructions reject invalid quantities, container references, or untreated allocation',()=>{const p=plan();for(const e of [{...sharedRefill(),liters:1},{...sharedRefill(),containerId:'missing'},{...sharedRefill(),sourceQuality:'untreated'},{...sharedRefill(),kind:'consume',sourceQuality:undefined}])assert.throws(()=>validateWaterPlan({...p.water,events:[e]},['d1'],route()));});
test('export uses resolved full refill quantity instead of the zero instruction',()=>{const p=plan();p.water.events=[sharedRefill()];const c=ctx();const {exportWaterPlanCsv}=loadSource('lib/trip-resources-export.ts');const csv=exportWaterPlanCsv({name:'Trip',days:c.days,points:route(),foodPlan:p,people:c.people,planningLogistics:c.logistics},true);assert.match(csv,/refill: Refill to full[^\n]*"1.2","1.2"/);});

test('distance rate is independent of pace, elevation, and saved duration',()=>{
 const p=plan(),c=ctx(),points=route();const before=report(p,points,c);
 c.logistics.routeTiming.paceKmh=1;c.days[0].durationMinutes=999;c.days[0].distanceKm=100;
 points[0].trailToNext.elevationsM=[0,1000];points[0].trailToNext.ascentM=1000;points[0].trailToNext.descentM=0;
 const after=report(p,points,c);close(before.sources.automation.days[0].drinkingLiters,3.6);close(after.sources.automation.days[0].drinkingLiters,3.6);assert.equal(after.sources.automation.days[0].distanceKm,12);
});
test('old hourly settings and unset distance rate do not silently become distance consumption',()=>{
 const p=plan(),c=ctx();c.logistics.phase6.settings={rateLph:.6,reserveL:0,capacityL:4};p.mealEvents=[meal()];
 const r=report(p,route(),c);assert.equal(r.sources.automation.rateLpkm,null);assert.equal(r.sources.automation.days[0].drinkingLiters,null);assert.equal(r.sources.automation.requests.filter(e=>e.kind==='drinking').length,0);close(r.sources.automation.days[0].cookingLiters,0);assert.equal(r.dayBalances('d1').end.water.complete,false);
});
test('manual/unrouted legs cannot use a stale saved distance to imply a complete forecast',()=>{
 const p=plan(),c=ctx(),points=route();points[1].manualToNext=true;c.days[0].distanceKm=100;
 const r=report(p,points,c);close(r.sources.automation.days[0].drinkingLiters,1.2);assert.equal(r.sources.automation.days[0].incomplete,true);
});
test('arrival amounts read from same ledger before local refill, and become unknown on incomplete routes',()=>{
 const {waterArrivalBalances}=loadSource('lib/water-assessment-view.ts');const p=plan();p.water.events=[sharedRefill()];const r=report(p);const a=waterArrivalBalances(r).get('d1');close(a.get('Trailhead'),4);close(a.get('Creek'),2.8);close(a.get('Hut'),1.6);
 const points=route();delete points[1].trailToNext;assert.equal(waterArrivalBalances(report(p,points)).get('d1').get('Hut'),null);
});
test('incomplete distance forecast propagates across days and is marked in exported water CSV',()=>{
 const {exportWaterPlanCsv}=loadSource('lib/trip-resources-export.ts');const p=plan(),c=ctx([day('d1'),day('d2',2)]);c.logistics.phase6.settings.rateLpkm=null;
 const r=report(p,route(),c);assert.equal(r.sources.waterUncertainty.has('d1'),true);assert.equal(r.sources.waterUncertainty.has('d2'),true);assert.equal(r.dayBalances('d2').end.water.complete,false);
 const csv=exportWaterPlanCsv({name:'Trip',days:c.days,points:route(),foodPlan:p,people:c.people,planningLogistics:c.logistics},true);
 assert.match(csv,/Incomplete forecast: Choose a drinking-water estimate/);assert.match(csv,/"Daily balance","Day 1","Water total","","4","0","",""/);
});

test('manual mode ignores route distance and keeps the saved rate, manual drinking and cooking, and refills',()=>{
 const p=plan(),c=ctx(),points=route();delete points[1].trailToNext;c.logistics.phase6.settings.automaticDrinking=false;
 p.mealEvents=[meal()];p.water.events=[{id:'manual',dayId:'d1',position:1,kind:'consume',liters:.5,containerId:'a',waypointId:'Trailhead',purpose:'drinking'},sharedRefill(),{id:'cook',dayId:'d1',position:2,kind:'consume',liters:.3,containerId:'a',waypointId:'Hut',purpose:'cooking'}];p.water.events[1].position=3;
 const r=report(p,points,c);assert.equal(r.sources.automation.automaticDrinking,false);assert.equal(r.sources.automation.requests.length,0);assert.equal(r.sources.automation.rateLpkm,.15);assert.equal(r.sources.waterUncertainty.has('d1'),false);close(r.sources.water.eventBalances.find(e=>e.id==='refill').fulfilledLiters,.5);close(r.sources.water.days[0].cleanEndLiters,3.7);close(r.sources.automation.days[0].cookingLiters,.3);close(r.sources.automation.days[0].manualLiters,.5);
});
test('missing later route distance never erases earlier arrivals or manual event balances',()=>{
 const {waterArrivalBalances}=loadSource('lib/water-assessment-view.ts');const p=plan(),points=route();delete points[1].trailToNext;p.water.events=[{id:'first',dayId:'d1',position:1,kind:'consume',liters:.2,containerId:'a',waypointId:'Trailhead',purpose:'drinking'},sharedRefill()];p.water.events[1].position=2;
 const r=report(p,points);const a=waterArrivalBalances(r).get('d1');close(a.get('Trailhead'),4);close(a.get('Creek'),2.6);assert.equal(a.get('Hut'),null);assert.equal(r.sources.waterEventUncertain('d1','first'),false);assert.equal(r.sources.waterEventUncertain('d1','refill'),false);assert.equal(r.dayBalances('d1').end.water.complete,false);
});
test('unplaced manual use only makes projected day end and subsequent days uncertain',()=>{
 const {waterArrivalBalances}=loadSource('lib/water-assessment-view.ts');const p=plan();p.water.events=[{id:'unplaced',dayId:'d1',position:1,kind:'consume',liters:.2,containerId:'a',purpose:'cooking'}];const r=report(p);const a=waterArrivalBalances(r).get('d1');close(a.get('Trailhead'),4);close(a.get('Hut'),.4);assert.equal(r.sources.waterEventUncertain('d1','unplaced'),true);assert.equal(r.dayBalances('d1').end.water.complete,false);
});
test('unset automatic rate leaves starting water visible but later arrivals unknown',()=>{
 const {waterArrivalBalances}=loadSource('lib/water-assessment-view.ts');const c=ctx();c.logistics.phase6.settings.rateLpkm=null;const a=waterArrivalBalances(report(plan(),route(),c)).get('d1');close(a.get('Trailhead'),4);assert.equal(a.get('Creek'),null);
});
test('automatic flag is strictly validated and defaults to true for existing trips',()=>{
 const {readPrivateResources,validatePrivateResources}=loadSource('lib/trip-resources.ts');assert.equal(readPrivateResources(null).settings.automaticDrinking,true);const settings={rateLpkm:.15,reserveL:0,capacityL:4,automaticDrinking:false};assert.equal(validatePrivateResources({settings,bookings:[]},[],[]).settings.automaticDrinking,false);assert.throws(()=>validatePrivateResources({settings:{...settings,automaticDrinking:'false'},bookings:[]},[],[]),/automatic drinking/);
});

test('unplaced water still counts toward daily demand and shortages are conditional, not stop-specific',()=>{
 const p=plan();p.water.events=[{id:'unplaced',dayId:'d1',position:1,kind:'consume',liters:1,containerId:'a',purpose:'drinking'}];const r=report(p);
 close(r.sources.automation.days[0].manualLiters,1);close(r.sources.water.days[0].shortfallLiters,.6);assert.equal(r.dayBalances('d1').end.water.complete,false);
 const unplaced=r.itineraryEvents(route(),new Map()).find(e=>e.id==='unplaced');assert.equal(unplaced.stopId,null);assert.equal(presentItineraryEvent(unplaced,'all').amountNote,'');assert.ok(!presentItineraryEvent(unplaced,'all').issues.includes('Water use not fully covered'));
 const findings=waterCompatibilityFindings(r,{rateLpkm:.15,reserveL:0,capacityL:4},2,4);assert.ok(findings.some(f=>f.title.includes('Possible daily shortage')&&f.detail.includes('event timing')));assert.ok(!findings.some(f=>f.title.includes('May run out before next stop')));
});

test('conditional source estimates survive automatic drinking, but not missing route distance',()=>{
 const {waterArrivalBalances}=loadSource('lib/water-assessment-view.ts');const p=plan(),points=route();points[1].resource={waterReliability:'seasonal'};p.water.events=[refill()];
 let r=report(p,points);close(waterArrivalBalances(r,true).get('d1').get('Hut'),1.6);assert.equal(r.sources.waterArrivalStatus('d1','Hut'),'conditional');
 const outgoing=r.timeline.events.find(e=>e.origin==='automatic-water'&&e.sourceId.includes('Creek:Hut'));assert.ok(outgoing);assert.equal(r.sources.waterEventBalanceStatus('d1',outgoing.sourceId),'conditional');
 delete points[1].trailToNext;r=report(p,points);assert.equal(waterArrivalBalances(r,true).get('d1').get('Hut'),null);assert.equal(r.sources.waterArrivalStatus('d1','Hut'),'unknown');assert.equal(r.sources.waterEventBalanceStatus('d1','refill'),'conditional');
});

