const test=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {transformTripReferences,copiedGearIds}=loadSource('lib/trip-reference-transform.ts');
const {parseLogistics}=loadSource('lib/build-validation.ts');
const {validatedRoute}=loadSource('lib/itinerary-links.ts');
const {projectUnifiedCarriedMass}=loadSource('lib/unified-consumables-mass.ts');
const days=['d1','d2','d3'].map((id,i)=>({id,date:`2026-07-0${i+1}`}));
const mappedDays=days.map((d,i)=>({...d,id:`new${i+1}`}));
const gear={id:'old-gear',gearId:null,gearName:'Equipment',gearNameSnapshot:'Equipment',quantity:1,isConsumable:false,isWorn:false,customCategory:'Other',weightSnapshot:1000,priceSnapshot:10,customWeight:123};
const timing={paceKmh:3,breaks:{style:'custom',customMinutesPerHour:5,lunchMinutes:20,lunchThresholdMinutes:180}};
const waterSettings={rateLpkm:0.6,automaticDrinking:true,reserveL:0.75,capacityL:3};
const point=(id,kind,dayId)=>({id,kind,dayId,name:id,lat:49,lng:-123,elevationM:900});
const route=()=>validatedRoute([point('camp','camp','d1'),point('stream','water','d2'),point('pickup','resupply','d3')]);
const food=(id)=>({id,name:id,gramsPerUnit:100,startingUnits:3,countInPack:true});
const meal=(id,dayId,extra={})=>({id,dayId,slot:'dinner',label:'Dinner',notes:'',audience:'group',serves:1,heated:true,requirements:['stove'],scenarioId:'default',...extra});
const ingredient=(id,eventId,dayId,foodId='rice')=>({id,eventId,dayId,slot:'dinner',foodId,units:1});
const disposal=(id,dayId,foodId='rice')=>({id,dayId,foodId,grams:2});
const fuelSupply=(id,extra={})=>({id,name:id,fuelType:'other',containerType:'other',startingGrams:40,capacityGrams:100,tareGrams:10,countContainerInPack:false,...extra});
const fixture=()=>({routeTiming:timing,phase6:{settings:waterSettings,bookings:[{id:'booking',waypointId:'camp',dayId:'d1',campground:'Camp',status:'confirmed',arrival:'2026-07-01',departure:'2026-07-02',provider:'Park',confirmation:'private',notes:''}]},arrangements:[{id:'permit',kind:'permit',category:'other',name:'Permit',status:'confirmed',startDate:'2026-07-03',endDate:'',provider:'Park',confirmation:'private',bookingUrl:'',notes:'',dayId:'d3'}],phase7:{
  foods:[{...food('rice'),packageGrams:2}],meals:[ingredient('m1','meal','d1'),ingredient('m3','repeat3','d3')],
  mealEvents:[meal('meal','d1',{repeatKey:'repeat',stopId:'camp'}),meal('repeat3','d3',{repeatKey:'repeat'})],mealRepeats:[{id:'repeat',sourceEventId:'meal',firstDayId:'d1',lastDayId:'d3',weekdays:[0,1,2,3,4,5,6],skipDayIds:['d2'],followTripEnd:false}],
  packagingDisposals:[disposal('p1','d1'),disposal('p3','d3')],foodTrash:[{id:'archived',deletedAt:'2026-07-01T00:00:00Z',food:food('archived'),meals:[ingredient('archived-meal','meal','d1','archived')],packagingDisposals:[disposal('archived-disposal','d2','archived')]}],
  water:{startingLiters:2,countInPack:true,reserveLiters:0,containers:[{id:'bottle',name:'Bottle',kind:'clean',capacityL:3,startingLiters:2,linkedGearItemId:gear.id}],treatmentSupplies:[{id:'tablet',name:'Tablet',startingUnits:3,litersPerUnit:1,linkedGearItemId:gear.id}],filters:[{id:'filter',name:'Filter',remainingCapacityLiters:20,linkedGearItemId:gear.id}],events:[{id:'drink',dayId:'d1',position:0,kind:'consume',liters:0.5,containerId:'bottle',afterWaypointId:'camp'},{id:'refill',dayId:'d2',position:0,kind:'refill',liters:1,containerId:'bottle',waypointId:'stream',sourceQuality:'verified-potable'}]},
  fuelPlan:{version:1,mode:'supplies',countContentsInPack:true,reserveGrams:0,supplies:[fuelSupply('fuel',{linkedGearItemId:gear.id}),fuelSupply('arrival',{arrivalEventId:'fuel-arrival'})],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0},{dayId:'d3',gramsUsed:0}],stoves:[{id:'stove',name:'Stove',compatibleFuelTypes:['other'],linkedGearItemId:gear.id}],mealBudgets:[{mealEventId:'meal',manualGrams:10,stoveId:'stove'},{mealEventId:'repeat3',manualGrams:10}],forecastSettings:{uncertaintyPercent:null,days:[{dayId:'d2',ambientC:5},{dayId:'d3',ambientC:1}]},events:[{id:'fuel-use',dayId:'d1',order:0,kind:'consume',supplyId:'fuel',grams:10,mealEventId:'meal',afterWaypointId:'camp'},{id:'fuel-arrival',dayId:'d3',order:0,kind:'resupply',supplyId:'arrival'}]},
  resupplyPlan:{version:1,events:[{id:'rs',dayId:'d3',name:'Pickup',status:'planned',order:0,waypointId:'pickup',notes:'',lines:[{id:'fuel-line',category:'fuel',description:'Fuel',quantity:40,unit:'g',fuelLinkedGearItemId:gear.id}]}]},
}});
function checkMapped(root,points,target,gearId){
  const [a,b,c]=target; const p=root.phase7;
  assert.deepEqual(points.map(x=>x.dayId),[a,b,c]);
  assert.deepEqual(root.routeTiming,timing);assert.equal(root.phase6.bookings[0].dayId,a);assert.equal(root.phase6.bookings[0].confirmation,'private');assert.equal(root.arrangements[0].dayId,c);
  assert.deepEqual(p.meals.map(m=>m.dayId),[a,c]);assert.deepEqual(p.mealEvents.map(m=>m.dayId),[a,c]);assert.equal(p.mealEvents[0].stopId,'camp');
  assert.deepEqual([p.mealRepeats[0].firstDayId,p.mealRepeats[0].lastDayId,...p.mealRepeats[0].skipDayIds],[a,c,b]);
  assert.deepEqual(p.packagingDisposals.map(x=>x.dayId),[a,c]);assert.equal(p.foodTrash[0].meals[0].dayId,a);assert.equal(p.foodTrash[0].packagingDisposals[0].dayId,b);
  assert.deepEqual(p.water.events.map(x=>x.dayId),[a,b]);assert.equal(p.water.events[0].afterWaypointId,'camp');assert.equal(p.water.events[1].waypointId,'stream');
  assert.deepEqual(p.fuelPlan.days.map(x=>x.dayId),[a,b,c]);assert.deepEqual(p.fuelPlan.events.map(x=>x.dayId),[a,c]);assert.deepEqual(p.fuelPlan.forecastSettings.days.map(x=>x.dayId),[b,c]);assert.equal(p.fuelPlan.supplies[1].arrivalEventId,'fuel-arrival');assert.equal(p.fuelPlan.mealBudgets[0].mealEventId,'meal');
  assert.equal(p.resupplyPlan.events[0].dayId,c);
  for(const row of [...p.water.containers,...p.water.filters,...p.water.treatmentSupplies,p.fuelPlan.supplies[0],...p.fuelPlan.stoves])assert.equal(row.linkedGearItemId,gearId);
  assert.equal(p.resupplyPlan.events[0].lines[0].fuelLinkedGearItemId,gearId);
  assert.doesNotThrow(()=>parseLogistics(root,target,['camp'],['pickup'],points));
}
const form=fields=>{const f=new FormData();for(const [key,val] of Object.entries(fields))f.set(key,String(val));return f;};
const original=()=>({id:'build',userId:'owner',name:'Original',startDate:new Date(days[0].date),endDate:new Date(days[2].date),days:days.map(d=>({...d,date:new Date(d.date)})),items:[gear],routeWaypoints:route(),tripLogistics:fixture()});
function actionHarness(){
  const writes=[],items=[],createdDays=[];const source=original();
  const snapshot={...source,days:days.map(d=>({...d})),startDate:days[0].date,endDate:days[2].date};
  const tx={build:{findUnique:async()=>source,create:async({data})=>{writes.push(data);return {id:'copy'};},update:async({data})=>{writes.push(data);}},
    buildItem:{deleteMany:async()=>{},create:async({data})=>{items.push(data);}},tripDay:{findMany:async()=>source.days,deleteMany:async()=>{},createMany:async({data})=>createdDays.push(...data)},gear:{findMany:async()=>[]},
    buildRevision:{findFirst:async()=>({id:'revision',snapshot,createdAt:new Date('2026-07-01')})}};
  const history={lockBuild:async()=>{},mutateBuildWithRevision:async(_id,_owner,_action,_summary,fn)=>fn(tx),recordBuildRevision:async()=>{},getBuildSnapshot:async()=>snapshot,snapshotsEqual:()=>true};
  const prisma={...tx,$transaction:async fn=>fn(tx)};
  const mocks={'@/lib/request-budget':{},'@/lib/prisma':{prisma},'@/lib/build-access':{requireBuildAccess:async()=>({id:'build',userId:'owner'}),currentBuildUserId:async()=> 'owner',setCurrentBuild:async()=>{}},'@/lib/build-history':history,'@/app/generated/prisma/client':{Prisma:{DbNull:null}},'next/cache':{revalidatePath:()=>{}},'next/navigation':{redirect:()=>{throw Error('redirect');}},'next/headers':{},'@/lib/trip-planner-actions':{},'@/lib/destinations':{getDestination:()=>null},'@/lib/discover-trip':{}};
  return {mocks,writes,items,createdDays,source,snapshot};
}
test('shared transform maps every active day and linked Builder record without mutating source',()=>{
  const p=fixture(),before=structuredClone(p),points=route();const result=transformTripReferences(p,points,[...days].reverse(),mappedDays,{gearIds:copiedGearIds([{sourceId:gear.id,id:'new-gear'}])});
  checkMapped(result.logistics,result.points,mappedDays.map(d=>d.id),'new-gear');assert.deepEqual(p,before);
});
test('duplicateBuild preserves private resources, links and custom weight with new row IDs',async()=>{
  const h=actionHarness(),{duplicateBuild}=loadSource('app/build/actions.ts',h.mocks);
  await assert.rejects(duplicateBuild(form({buildId:'build'})),/redirect/);const saved=h.writes[0];
  assert.notEqual(saved.items.create[0].id,gear.id);assert.equal(saved.items.create[0].customWeight,123);
  checkMapped(saved.tripLogistics,saved.routeWaypoints,saved.days.create.map(d=>d.id),saved.items.create[0].id);
});
test('replacement import preserves links from new exported snapshot IDs',async()=>{
  const h=actionHarness(),{importBuildItems}=loadSource('app/build/actions.ts',h.mocks);
  await importBuildItems(form({buildId:'build',mode:'replace',payload:JSON.stringify(h.snapshot)}));
  const saved=h.writes[0];checkMapped(saved.tripLogistics,saved.routeWaypoints,h.createdDays.map(d=>d.id),h.items[0].id);
  assert.equal(h.items[0].customWeight,123);assert.notEqual(h.items[0].id,gear.id);
});
test('history restore validates old references before remapping all of them',async()=>{
  const h=actionHarness(),{restoreBuildRevision}=loadSource('lib/build-history-actions.ts',h.mocks);
  await restoreBuildRevision('build','revision');const saved=h.writes[0];
  checkMapped(saved.tripLogistics,saved.routeWaypoints,h.createdDays.map(d=>d.id),h.items[0].id);assert.notEqual(h.items[0].id,gear.id);
});
test('legacy export without item IDs detaches links, never guesses identity',()=>{
  const result=transformTripReferences(fixture(),route(),days,mappedDays,{gearIds:new Map()});
  checkMapped(result.logistics,result.points,mappedDays.map(d=>d.id),undefined);
});
test('date shortening clips repeat bounds, removes discarded scheduled usage and keeps reservation information',()=>{
  const result=transformTripReferences(fixture(),route(),days,days.slice(0,2),{pruneRemovedDays:true});const p=result.logistics.phase7;
  assert.equal(result.points[2].dayId,null);assert.equal(result.logistics.arrangements[0].dayId,'');assert.equal(result.logistics.arrangements[0].confirmation,'private');assert.equal(result.logistics.phase6.bookings[0].dayId,'d1');
  assert.deepEqual(p.mealEvents.map(x=>x.id),['meal']);assert.equal(p.mealRepeats[0].lastDayId,'d2');assert.deepEqual(p.mealRepeats[0].skipDayIds,['d2']);assert.deepEqual(p.packagingDisposals.map(x=>x.id),['p1']);
  assert.deepEqual(p.fuelPlan.supplies.map(x=>x.id),['fuel']);assert.deepEqual(p.fuelPlan.mealBudgets.map(x=>x.mealEventId),['meal']);assert.deepEqual(p.fuelPlan.forecastSettings.days.map(x=>x.dayId),['d2']);assert.equal(p.resupplyPlan.events.length,0);assert.equal(p.water.containers[0].linkedGearItemId,gear.id);
});
test('invalid routeTiming and duplicate source IDs fail before replacing data',async()=>{
  const h=actionHarness(),{importBuildItems}=loadSource('app/build/actions.ts',h.mocks);const broken=structuredClone(h.snapshot);broken.tripLogistics.routeTiming.paceKmh=99;
  await assert.rejects(importBuildItems(form({buildId:'build',mode:'replace',payload:JSON.stringify(broken)})),/hiking settings/);assert.equal(h.writes.length,0);
  assert.throws(()=>transformTripReferences(fixture(),route(),[days[0],{...days[1],id:days[0].id},days[2]],mappedDays),/Duplicate itinerary/);
  assert.throws(()=>copiedGearIds([{sourceId:'g',id:'a'},{sourceId:'g',id:'b'}]),/Duplicate source gear/);
});
test('settings-only phase6 from previous releases remains importable',()=>{
  assert.deepEqual(parseLogistics({phase6:{settings:waterSettings}}).phase6,{settings:waterSettings,bookings:[]});
});
test('unknown excluded fuel does not mark carried mass incomplete; counted override still does',()=>{
  const plan={foods:[],meals:[],water:{startingLiters:0,countInPack:true,reserveLiters:0,containers:[],events:[]},fuelPlan:{version:1,mode:'supplies',countContentsInPack:false,reserveGrams:0,supplies:[fuelSupply('fuel')],days:[{dayId:'d1',gramsUsed:null}]}};
  const pack={baseGrams:1000,consumableGrams:0,lines:[]};const mass=()=>projectUnifiedCarriedMass(plan,['d1','d2'],[],pack);
  assert.ok(mass().days.every(d=>d.start.completeGrams===1000&&d.end.completeGrams===1000));plan.fuelPlan.supplies[0].countContentsInPack=true;assert.equal(mass().days[0].end.completeGrams,null);
});
test('confirmed removal of prior day unassigns the inherited campsite meal without deleting it',()=>{
  const plan=fixture();plan.phase7.mealEvents.push(meal('overnight-meal','d2',{stopId:'camp'}));plan.phase7.meals.push(ingredient('overnight-ing','overnight-meal','d2'));
  const result=transformTripReferences(plan,route(),days,days.slice(1),{pruneRemovedDays:true});
  const retained=result.logistics.phase7.mealEvents.find(m=>m.id==='overnight-meal');assert.equal(retained.dayId,'d2');assert.equal(retained.stopId,undefined);
  assert.ok(result.logistics.phase7.meals.some(m=>m.id==='overnight-ing'));assert.equal(result.logistics.phase6.bookings[0].dayId,'');assert.equal(result.logistics.phase6.bookings[0].confirmation,'private');
});
test('saved snapshot includes item identifiers and custom weight for future reference-preserving copies',async()=>{
  const h=actionHarness();const db={build:{findUnique:async()=>({...h.source,days:h.source.days,items:[gear]})}};
  const {getBuildSnapshot}=loadSource('lib/build-history.ts',{'@/lib/prisma':{prisma:db}});
  const snapshot=await getBuildSnapshot('build','owner');assert.equal(snapshot.items[0].id,gear.id);assert.equal(snapshot.items[0].customWeight,123);
});
test('actual date change uses the shared transformation and preserves existing retained day identities',async()=>{
  const h=actionHarness(),{saveTripDetails}=loadSource('lib/trip-planner-actions.ts',{...h.mocks,'@/lib/build-edit-tokens':require('../helpers/edit-boundary.cjs')});
  const fields={buildId:'build',startDate:'2026-07-01',endDate:'2026-07-02'};
  await assert.rejects(saveTripDetails(form(fields)),/confirmation/);assert.equal(h.writes.length,0);
  const {planTripDateChange}=loadSource('lib/trip-date-change.ts');
  const impact=planTripDateChange(h.source,[new Date('2026-07-01'),new Date('2026-07-02')]).impact;
  await saveTripDetails(form({...fields,dateChangeConfirmation:impact.token}));const saved=h.writes.find(x=>x.tripLogistics);
  assert.equal(saved.tripLogistics.arrangements[0].dayId,'');assert.equal(saved.tripLogistics.phase7.resupplyPlan.events[0].dayId,'');assert.equal(saved.tripLogistics.phase7.mealRepeats[0].lastDayId,'d2');assert.equal(saved.routeWaypoints[2].dayId,null);assert.equal(saved.tripLogistics.phase7.water.containers[0].linkedGearItemId,gear.id);
});


