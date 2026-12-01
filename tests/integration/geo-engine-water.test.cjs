const test=require('node:test'),assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {geoWaterClassification,parseOsmWaterSource}=loadSource('lib/osm-water-source.ts');
const {applyOsmWaterMatch}=loadSource('lib/water-source-draft.ts');
const {parseResourceAnnotation,forecastWaterReliability}=loadSource('lib/trip-resources.ts');
const {projectWaterPlan}=loadSource('lib/water-system.ts');
const {createConsumablesReport}=loadSource('lib/consumables-report.ts');
const {waterAvailabilityLabel}=loadSource('lib/water-itinerary.ts');
const {exportWaterPlanCsv}=loadSource('lib/trip-resources-export.ts');
const {waterCompatibilityFindings}=loadSource('lib/water-compatibility.ts');
const {routeForSave}=loadSource('lib/waypoint-map.ts');
const point=[49,-123], stamp='2026-11-29T22:28:43.073Z';
const raw=(tags={waterway:'stream'},basis='osm_default',reliability='reliable')=>({match:{source:{type:'way',id:12,tags,detectedAt:stamp},basis,reliability,forecastReliability:basis==='osm_default'?'unknown':reliability},reason:'matched',dataset:{demo:false,classificationVersion:2,region:'british-columbia'},timings:{indexMs:.2,matchingMs:.1,totalMs:.5}});
const source=(tags={waterway:'stream'},basis='osm_default')=>({...raw(tags,basis).match.source,basis});
const waypoint={id:'creek',name:'Creek',kind:'water',dayId:'d1',lat:49,lng:-123,elevationM:null};
const assumed={waterReliability:'reliable',reliabilityOrigin:'osm',osmSource:source()};
for(const [tags,reliability,basis] of [
  [{waterway:'stream'},'reliable','osm_default'],[{waterway:'river'},'reliable','osm_default'],[{waterway:'ditch'},'unknown'],[{natural:'water'},'unknown'],[{waterway:'stream',intermittent:'dry'},'unknown'],[{waterway:'stream',intermittent:'yes'},'seasonal','explicit'],[{waterway:'stream',intermittent:'no'},'reliable','explicit'],[{waterway:'stream',seasonal:'spring;summer;autumn'},'seasonal','explicit'],[{waterway:'stream',seasonal:'no',intermittent:'yes'},'unknown'],[{waterway:'stream',seasonal:'maybe',intermittent:'no'},'unknown'],
])test('Geo classification '+JSON.stringify(tags),()=>assert.deepEqual(geoWaterClassification(tags),basis?{reliability,basis}:{reliability}));
test('default classification round trips and remains conditional; manual override remains manual',()=>{
 const p=applyOsmWaterMatch(waypoint,{reliability:'reliable',source:source()},point);
 assert.equal(p.resource.osmSource.basis,'osm_default');assert.deepEqual(routeForSave([p])[0].resource,parseResourceAnnotation(p.resource));assert.equal(forecastWaterReliability(p.resource),'unknown');assert.equal(waterAvailabilityLabel(p.resource),'Likely year-round · Auto-detected');
 const manual={...p,resource:{...p.resource,reliabilityOrigin:'manual',waterReliability:'unavailable'}};assert.equal(applyOsmWaterMatch(manual,{reliability:'reliable',source:source()},point),manual);assert.equal(forecastWaterReliability(manual.resource),'unavailable');assert.equal(forecastWaterReliability({...p.resource,reliabilityOrigin:'manual'}),'reliable');
 assert.equal(parseOsmWaterSource(source({waterway:'stream',intermittent:'yes'})),undefined);assert.equal(parseOsmWaterSource(source({waterway:'stream'},'explicit')),undefined);
});
const route=[{id:'start',name:'Start',kind:'trailhead',dayId:'d1',lat:49,lng:-123}, {...waypoint,resource:assumed},{id:'end',name:'End',kind:'camp',dayId:'d1',lat:49,lng:-123},{id:'next',name:'Next',kind:'waypoint',dayId:'d2',lat:49,lng:-123}];
const plan={startingLiters:1,countInPack:true,containers:[{id:'a',name:'Bottle',kind:'clean',capacityL:4,startingLiters:1}],events:[{id:'before',kind:'consume',dayId:'d1',position:1,containerId:'a',waypointId:'creek',liters:.25},{id:'fill',kind:'refill',dayId:'d1',position:2,containerId:'',allocation:'full',waypointId:'creek',liters:0,sourceQuality:'unknown'},{id:'after',kind:'consume',dayId:'d1',position:3,containerId:'a',waypointId:'end',liters:1}]};
test('assumed source credits a conditional refill and propagates uncertainty to later days and exports',()=>{
 const dayIds=['d1','d2'],days=dayIds.map((id,i)=>({id,date:new Date(Date.UTC(2026,11,5+i))}));
 const projection=projectWaterPlan(plan,dayIds,route);const fill=projection.eventBalances.find(e=>e.id==='fill');assert.equal(fill.sourceAvailability,'conditional');assert.equal(fill.fulfilledLiters,3.25);assert.ok(fill.warnings.some(w=>w.includes('OSM default')));
 const foodPlan={foods:[],meals:[],water:plan},logistics={phase6:{settings:{automaticDrinking:false,rateLpkm:null,reserveL:0,capacityL:4}}};const report=createConsumablesReport(foodPlan,dayIds,route,{baseGrams:1000,consumableGrams:0,lines:[]},{days,people:1,logistics});assert.equal(report.sources.waterEventUncertain('d1','before'),false);assert.equal(report.sources.waterEventUncertain('d1','fill'),true);assert.ok(report.sources.waterUncertainty.has('d2'));assert.match(exportWaterPlanCsv({foodPlan,days,points:route,people:1,planningLogistics:logistics},true),/Conditional on source availability/);assert.ok(waterCompatibilityFindings(report,{rateLpkm:null,reserveL:0,capacityL:4},1,4).some(f=>f.title==='Water · Likely year-round water source'&&f.detail.includes('Current availability has not been verified')));
 for(const [resource,availability] of [[{...assumed,reliabilityOrigin:'manual'},undefined],[{...assumed,osmSource:source({waterway:'stream',intermittent:'no'},'explicit')},undefined],[{...assumed,reliabilityOrigin:'manual',waterReliability:'unavailable'},'unavailable']])assert.equal(projectWaterPlan(plan,dayIds,route.map(p=>p.id==='creek'?{...p,resource}:p)).eventBalances.find(e=>e.id==='fill').sourceAvailability,availability);
});
test('server calls only configured Geo Engine, validates contract, forwards safe timings and bearer token',async()=>{
 const original=global.fetch,base=process.env.GEO_ENGINE_URL,token=process.env.GEO_ENGINE_API_TOKEN;
 process.env.GEO_ENGINE_URL='http://127.0.0.1:6070';process.env.GEO_ENGINE_API_TOKEN='test-token';let calls=0,response=raw();
 try{
 global.fetch=async(url,opts)=>{calls++;assert.equal(url.href,'http://127.0.0.1:6070/api/water-source');assert.equal(opts.headers.Authorization,'Bearer test-token');assert.deepEqual(JSON.parse(opts.body),{point,preferred:{type:'way',id:12}});return Response.json(response);};
 const {lookupGeoWaterSource}=loadSource('lib/geo-water-server.ts'),t={};const args=[point,{type:'way',id:12},t];const result=await lookupGeoWaterSource(...args);assert.equal(result.match.source.basis,'osm_default');assert.equal(result.match.reliability,'reliable');assert.equal(t.engineMs,.5);assert.ok(t.geoMs>=0);assert.equal(calls,1);
 response=raw({waterway:'stream',intermittent:'yes'},'explicit','seasonal');assert.equal((await lookupGeoWaterSource(...args)).match.reliability,'seasonal');
 response={...raw(),match:null,reason:'ambiguous'};assert.deepEqual(await lookupGeoWaterSource(...args),{match:null,reason:'ambiguous'});
 response=raw();response.match.forecastReliability='reliable';await assert.rejects(lookupGeoWaterSource(...args),e=>e.code==='GEO_INVALID_RESPONSE');
 response=raw();response.dataset.demo=true;await assert.rejects(lookupGeoWaterSource(...args),e=>e.code==='GEO_INCOMPATIBLE_DATASET');
 response=raw();response.dataset.classificationVersion=1;await assert.rejects(lookupGeoWaterSource(...args),e=>e.code==='GEO_INCOMPATIBLE_DATASET');
 assert.equal(calls,6);
 }finally{global.fetch=original;if(base===undefined)delete process.env.GEO_ENGINE_URL;else process.env.GEO_ENGINE_URL=base;if(token===undefined)delete process.env.GEO_ENGINE_API_TOKEN;else process.env.GEO_ENGINE_API_TOKEN=token;}
});

test('Geo Engine finding reaches actual Consumables event warnings, including partial refill, without changing forecast',()=>{
 const {itineraryEventWarnings,presentItineraryEvent}=loadSource('lib/itinerary-event-presentation.ts');
 const partial={...plan,containers:[{...plan.containers[0],capacityL:2,startingLiters:1.45}],startingLiters:1.45,events:[{...plan.events[1],allocation:undefined,containerId:'a',liters:.65}]};
 const make=(resource)=>{const points=route.map(p=>p.id==='creek'?{...p,resource}:p);const report=createConsumablesReport({foods:[],meals:[],water:partial},['d1','d2'],points,{baseGrams:1000,consumableGrams:0,lines:[]});const events=report.itineraryEvents(points,new Map()).filter(e=>e.id==='fill');return {report,events,warnings:itineraryEventWarnings(events,'water')};};
 const mapped=make(assumed);assert.equal(presentItineraryEvent(mapped.events[0],'water').amount,'+0.55 L');assert.ok(mapped.warnings.some(w=>w.title==='Likely year-round water source'));assert.ok(mapped.warnings.some(w=>w.title==='Container capacity reached'));assert.ok(!mapped.warnings.some(w=>w.title==='Water availability unverified'));assert.equal(mapped.report.sources.waterEventUncertain('d1','fill'),true);
 const unknown=make({waterReliability:'unknown'});assert.ok(unknown.warnings.some(w=>w.title==='Water availability unverified'));assert.ok(!unknown.warnings.some(w=>w.title==='Likely year-round water source'));
 const manual=make({...assumed,reliabilityOrigin:'manual'});assert.ok(!manual.warnings.some(w=>w.title==='Likely year-round water source'));assert.equal(manual.report.sources.waterEventUncertain('d1','fill'),false);
 const seasonal=make({waterReliability:'seasonal',reliabilityOrigin:'osm',osmSource:source({waterway:'stream',intermittent:'yes'},'explicit')});assert.ok(seasonal.warnings.some(w=>w.title==='Seasonal source may be dry'));
 const unavailable=make({waterReliability:'unavailable',reliabilityOrigin:'manual'});assert.equal(presentItineraryEvent(unavailable.events[0],'water').amount,'+0 L');assert.ok(unavailable.warnings.some(w=>w.title==='Water source reported unavailable'));
});

test('OSM-default refill preserves arrival and event quantities as conditional estimates',()=>{
 const dayIds=['d1','d2'],days=dayIds.map((id,i)=>({id,date:new Date(Date.UTC(2026,11,5+i))}));
 const logistics={phase6:{settings:{automaticDrinking:false,rateLpkm:null,reserveL:0,capacityL:4}}};
 const r=createConsumablesReport({foods:[],meals:[],water:plan},dayIds,route,{baseGrams:1000,consumableGrams:0,lines:[]},{days,people:1,logistics});
 const {waterArrivalBalances}=loadSource('lib/water-assessment-view.ts');const a=waterArrivalBalances(r,true);
 assert.equal(a.get('d1').get('creek'),1);assert.equal(r.sources.waterArrivalStatus('d1','creek'),'estimated');
 assert.equal(a.get('d1').get('end'),4);assert.equal(r.sources.waterArrivalStatus('d1','end'),'conditional');
 assert.equal(a.get('d2').get('next'),3);assert.equal(r.sources.waterArrivalStatus('d2','next'),'conditional');
 assert.equal(r.sources.waterEventBalanceStatus('d1','fill'),'conditional');assert.equal(r.sources.waterEventBalanceStatus('d1','after'),'conditional');
 assert.equal(r.sources.waterEventUncertain('d1','fill'),true);assert.equal(waterArrivalBalances(r).get('d1').get('end'),null);
});
