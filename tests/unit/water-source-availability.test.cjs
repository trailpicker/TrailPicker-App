const test=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {projectWaterPlan}=loadSource('lib/water-system.ts');
const {createConsumablesReport}=loadSource('lib/consumables-report.ts');
const {waterArrivalBalances}=loadSource('lib/water-assessment-view.ts');
const {parseResourceAnnotation}=loadSource('lib/trip-resources.ts');
const {waterAvailabilityLabel}=loadSource('lib/water-itinerary.ts');
const {exportWaterPlanCsv}=loadSource('lib/trip-resources-export.ts');
const {waterCompatibilityFindings}=loadSource('lib/water-compatibility.ts');
const {itineraryEventWarnings}=loadSource('lib/itinerary-event-presentation.ts');
const dayIds=['d1','d2'];
const days=dayIds.map((id,i)=>({id,date:new Date(Date.UTC(2026,11,5+i))}));
const context={days,people:2,logistics:{phase6:{settings:{automaticDrinking:false,rateLpkm:null,reserveL:0,capacityL:4}}}};
const pack={baseGrams:1000,consumableGrams:0,lines:[]};
const point=(id,kind,dayId='d1',resource)=>({id,name:id,kind,dayId,lat:49,lng:-123,resource});
const route=status=>[point('start','trailhead'),point('creek','water','d1',{waterReliability:status}),point('camp','camp'),point('end','waypoint','d2')];
const refill=(allocation='full')=>({id:'fill',dayId:'d1',position:2,kind:'refill',waypointId:'creek',containerId:allocation? '':'a',allocation,liters:allocation==='full'?0:2,sourceQuality:'unknown'});
const use=(id,position,waypointId,liters,dayId='d1')=>({id,dayId,position,kind:'consume',containerId:'a',waypointId,liters,purpose:'drinking'});
const water=(allocation='full')=>({startingLiters:1,countInPack:true,containers:[{id:'a',name:'Bottle',kind:'clean',capacityL:4,startingLiters:1}],events:[use('before',1,'creek',.25),refill(allocation),use('after',3,'creek',.25),use('camp-use',4,'camp',2),use('next',1,'end',.25,'d2')]});
const report=(status,allocation='full',c=context)=>createConsumablesReport({foods:[],meals:[],water:water(allocation)},dayIds,route(status),pack,c);
for(const status of ['unknown','seasonal','reliable','unavailable','reported'])test('forecast: '+status,()=>{
 const p=water(),snapshot=structuredClone(p),r=projectWaterPlan(p,dayIds,route(status)),b=r.eventBalances.find(b=>b.id==='fill');
 assert.equal(b.requestedLiters,3.25);assert.equal(b.fulfilledLiters,status==='unavailable'?0:3.25);assert.equal(b.overflowLiters,0);assert.equal(b.sourceAvailability,status==='unavailable'?'unavailable':status==='reliable'?undefined:'conditional');
 assert.equal(r.days[0].endLiters,status==='unavailable'?0:1.75);assert.equal(r.days[0].shortfallLiters,status==='unavailable'?1.5:0);assert.deepEqual(p,snapshot);
 if(status!=='unavailable')assert.ok(b.warnings.some(w=>w.includes('No treatment planned')));
});
for(const allocation of ['amount',null])test('unavailable blocks '+(allocation??'individual container')+' refill',()=>{
 const p=water();p.events[1]=refill(allocation);const b=projectWaterPlan(p,dayIds,route('unavailable')).eventBalances[1];assert.equal(b.fulfilledLiters,0);assert.equal(b.cleanAfterLiters,.75);assert.equal(b.overflowLiters,0);
});
test('uncertainty starts at refill, not earlier same-stop event or arrival, and carries across days',()=>{
 const r=report('unknown'),s=r.sources,a=waterArrivalBalances(r);assert.equal(a.get('d1').get('start'),1);assert.equal(a.get('d1').get('creek'),1);assert.equal(a.get('d1').get('camp'),null);assert.equal(a.get('d2').get('end'),null);assert.equal(s.waterEventUncertain('d1','before'),false);assert.equal(s.waterEventUncertain('d1','fill',true),false);assert.equal(s.waterEventUncertain('d1','fill'),true);assert.equal(s.waterEventUncertain('d1','after'),true);assert.equal(s.waterEventUncertain('d2','next'),true);assert.match(s.waterUncertainty.get('d2').join(' '),/source availability/);
});
test('reliable and unavailable are not unknown availability; unavailable exposes shortage',()=>{
 for(const status of ['reliable','unavailable']){const r=report(status);assert.equal(r.sources.waterUncertainty.size,0);assert.equal(waterArrivalBalances(r).get('d1').get('camp'),status==='unavailable'?.5:3.75);}
 const r=report('unavailable'),f=waterCompatibilityFindings(r,{rateLpkm:null,reserveL:0,capacityL:4},2,4);assert.ok(f.some(x=>x.detail.includes('No water is credited')));assert.ok(!f.some(x=>x.id.includes('refill-gap')));
 const warnings=itineraryEventWarnings(r.itineraryEvents(route('unavailable'),new Map()).filter(e=>e.id==='fill'),'water');assert.ok(warnings.some(w=>w.detail==='No water is credited from this refill.'));assert.ok(!warnings.some(w=>w.title==='Refill incomplete'));
});
test('old observation does not silently become reliable; parser accepts new choices',()=>{for(const s of ['unknown','reliable','seasonal','unavailable'])assert.equal(parseResourceAnnotation({waterReliability:s}).waterReliability,s);assert.equal(parseResourceAnnotation({waterReliability:'reported',checkedOn:'2026-11-20'}).waterReliability,'unknown');assert.equal(waterAvailabilityLabel({waterReliability:'reported'}),'Availability unverified');assert.throws(()=>parseResourceAnnotation({waterReliability:'certain'}));});
test('conditional availability is propagated even without automatic drinking context',()=>{const r=createConsumablesReport({foods:[],meals:[],water:water()},dayIds,route('seasonal'),pack);assert.ok(r.sources.waterUncertainty.has('d2'));});

test('exports exclude unavailable refill and explicitly mark conditional receipts',()=>{for(const status of ['unknown','unavailable']){const csv=exportWaterPlanCsv({foodPlan:{foods:[],meals:[],water:water()},days,points:route(status),people:2,planningLogistics:context.logistics},true);assert.match(csv,status==='unknown'?/Conditional on source availability/:/Source unavailable; no water credited/);if(status==='unknown')assert.match(csv,/Incomplete forecast/);}});

test('conditional estimates retain amounts through the refill and overnight, without changing strict forecast completeness',()=>{
 for(const status of ['unknown','seasonal']){
  const r=report(status),s=r.sources,a=waterArrivalBalances(r,true);
  assert.equal(a.get('d1').get('creek'),1);assert.equal(s.waterArrivalStatus('d1','creek'),'estimated');
  assert.equal(a.get('d1').get('camp'),3.75);assert.equal(s.waterArrivalStatus('d1','camp'),'conditional');
  assert.equal(a.get('d2').get('end'),1.75);assert.equal(s.waterArrivalStatus('d2','end'),'conditional');
  assert.equal(s.waterEventBalanceStatus('d1','before'),'estimated');assert.equal(s.waterEventBalanceStatus('d1','fill',true),'estimated');
  assert.equal(s.waterEventBalanceStatus('d1','fill'),'conditional');assert.equal(s.waterEventBalanceStatus('d1','after'),'conditional');assert.equal(s.waterEventBalanceStatus('d2','next'),'conditional');
  assert.equal(s.waterEventUncertain('d2','next'),true);assert.equal(r.dayBalances('d2').end.water.complete,false);
 }
});
test('unavailable refill stays excluded and ordinary reliable estimates stay ordinary',()=>{
 for(const status of ['reliable','unavailable']){const r=report(status);assert.equal(r.sources.waterArrivalStatus('d1','camp'),'estimated');assert.equal(waterArrivalBalances(r,true).get('d1').get('camp'),status==='unavailable'?.5:3.75);}
});
test('unknown event timing takes precedence over inherited source uncertainty',()=>{
 const p=water();p.events.push({...use('unplaced',5,undefined,.2),waypointId:undefined});
 const r=createConsumablesReport({foods:[],meals:[],water:p},dayIds,route('seasonal'),pack,context);
 assert.equal(r.sources.waterArrivalStatus('d1','camp'),'conditional');assert.equal(waterArrivalBalances(r,true).get('d1').get('camp'),3.75);
 assert.equal(r.sources.waterArrivalStatus('d2','end'),'unknown');assert.equal(waterArrivalBalances(r,true).get('d2').get('end'),null);assert.equal(r.sources.waterEventBalanceStatus('d2','next'),'unknown');
});

