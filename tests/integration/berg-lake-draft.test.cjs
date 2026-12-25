const test=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const sent=[];
const {startDestinationPlan}=loadSource('app/discover/actions.ts',{
 'next/cache':{revalidatePath(){}},'next/navigation':{redirect(){}},
 '@/lib/prisma':{prisma:{}},'@/lib/build-access':{},'@/lib/build-history':{},'@/lib/itinerary-links':{},
 '@/app/build/actions':{createBuild:async form=>sent.push(Object.fromEntries(form))}
});
const input=(overrides={})=>{const f=new FormData();for(const [k,v] of Object.entries({destinationId:'berg-lake-trail',name:'Draft',startDate:'2027-08-02',endDate:'2027-08-05',people:'2',seedItinerary:'1',bergCampSequence:'whitehorn-robson,berg-lake-robson,whitehorn-robson',...overrides}))if(v!==null)f.set(k,v);return f};
test('Discover forwards only validated Berg Lake sequence into private creation flow',async()=>{
 sent.length=0;await startDestinationPlan(input({isPublic:'1',routeWaypoints:'forged'}));
 assert.equal(sent.length,1);assert.equal(sent[0].discoverPlan,'1');
 assert.equal(sent[0].bergCampSequence,'whitehorn-robson,berg-lake-robson,whitehorn-robson');
 assert.ok(!('isPublic' in sent[0])&&!('routeWaypoints' in sent[0]));
});
test('Discover rejects forged IDs, inappropriate destination, mismatched dates, invalid dates and excessive party size',async()=>{
 sent.length=0;
 for(const bad of [{bergCampSequence:'trailhead,berg-lake-robson,whitehorn-robson'},{destinationId:'garibaldi-lake'},{endDate:'2027-08-04'},{endDate:'2027-08-40'},{people:'13'},{seedItinerary:null}])await assert.rejects(startDestinationPlan(input(bad)),/Berg Lake/);
 assert.equal(sent.length,0);
});
test('build transaction seeds real editable days and leaves route, metrics, and bookings empty',async()=>{
 const writes={build:null,days:null,redirect:null};
 const {createBuild}=loadSource('app/build/actions.ts',{
  'next/navigation':{redirect:url=>{writes.redirect=url}},
  'next/headers':{headers:async()=>({}),cookies:async()=>({})},
  'next/cache':{revalidatePath(){}},
  '@/lib/prisma':{prisma:{userSettings:{findUnique:async()=>({defaultBuildPublic:true})},$transaction:async fn=>fn({build:{create:async({data})=>{writes.build=data;return {...data,id:'draft-1'}}},tripDay:{createMany:async({data})=>{writes.days=data}}})}},
  '@/lib/trip-planner-actions':{},
  '@/lib/request-budget':{enforceRequestBudget:async()=>{},anonymousCaller:()=>''},
  '@/lib/build-access':{currentBuildUserId:async()=> 'user-test',setCurrentBuild:async()=>{}},
  '@/lib/guest-build-token':{},'@/app/generated/prisma/client':{},'@/lib/itinerary-links':{},'@/lib/trip-reference-transform':{},
  '@/lib/build-history':{recordBuildRevision:async()=>{}},
 });
 const f=input({discoverPlan:'1'});await createBuild(f);
 assert.equal(writes.build.isPublic,false);assert.equal(writes.days.length,4);assert.equal(writes.redirect,'/build/draft-1?tab=trip');
 assert.equal(writes.days[0].campsite,'Whitehorn Campground');assert.equal(writes.days[1].campsite,'Berg Lake Campground');assert.ok(!('campsite' in writes.days[3]));
 assert.ok(writes.days.every(d=>!('distanceKm' in d)&&!('durationMinutes' in d)&&!('reservation' in d)));
 assert.ok(!('routeWaypoints' in writes.build));assert.match(writes.build.tripLogistics.reservations,/No booking/);
 sent.length=0;
 await startDestinationPlan(input({bergMapped:'1',routeWaypoints:'forged'}));
 const withMap=new FormData();
 for(const [key,value] of Object.entries(sent[0]))withMap.set(key,value);
 await createBuild(withMap);
 assert.equal(writes.build.isPublic,false);
 assert.ok(writes.build.routeWaypoints.length>8);
 assert.ok(writes.build.routeWaypoints.every(p=>writes.days.some(day=>day.id===p.dayId)));
 assert.ok(writes.days.every(d=>d.distanceKm>0&&d.durationMinutes>0&&!d.reservation));
 // direct createBuild calls must revalidate and cannot bypass Discover action
 writes.build=null;
 await assert.rejects(createBuild(input({discoverPlan:'1',bergCampSequence:'wrong,berg-lake-robson,whitehorn-robson'})),/Invalid Berg Lake draft/);
 assert.equal(writes.build,null);
});

