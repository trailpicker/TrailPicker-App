const test=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {planTripDateChange}=loadSource('lib/trip-date-change.ts');
const {getDateRange}=loadSource('lib/trip.ts');
const {readResupplyPlan,validateResupplyPlan}=loadSource('lib/resupply-plan.ts');
const {linkedFoodArrivals}=loadSource('lib/resupply-food.ts');
const {materializeResupplyLedgers}=loadSource('lib/resupply-ledger.ts');

const range=(a,b)=>getDateRange(new Date(a),new Date(b));
const iso=d=>new Date(d).toISOString().slice(0,10);
const point=(id,dayId,kind)=>({id,dayId,kind,name:id,lat:49,lng:-123,elevationM:100});
const booking=(dayId='d3')=>({id:'booking',dayId,waypointId:'camp',campground:'Camp',status:'confirmed',arrival:'2026-07-03',departure:'2026-07-04',provider:'Park',confirmation:'private',notes:'retain'});
const food={id:'food',name:'Food',startingUnits:1,gramsPerUnit:100,countInPack:true};
const pickup={id:'pickup',dayId:'d3',waypointId:'town',name:'Town',status:'planned',notes:'private pickup',order:0,foodInventoryLinked:true,foodPosition:'before-breakfast',lines:[{id:'food-line',category:'food',description:'Food',foodId:'food',quantity:3,unit:'units'}]};
const base=()=>({days:range('2026-07-01','2026-07-03').map((date,i)=>({id:`d${i+1}`,date,notes:i===2?'Last day notes':null})),routeWaypoints:[point('trail','d1','trailhead'),point('camp','d3','camp'),point('town','d3','resupply')],tripLogistics:{phase6:{settings:{rateLpkm:0.6,reserveL:0.75,capacityL:3},bookings:[booking()]},phase7:{foods:[food],meals:[{id:'m',eventId:'breakfast',dayId:'d3',slot:'breakfast',foodId:'food',units:1}],mealEvents:[{id:'breakfast',dayId:'d3',slot:'breakfast',label:'Breakfast',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:'default'}],resupplyPlan:{version:1,events:[pickup]}}}});
const change=(s,a,b)=>planTripDateChange(s,range(a,b));
const values=(o)=>{const f=new FormData();Object.entries(o).forEach(([k,v])=>f.set(k,v));return f;};
const form=(a,b,token)=>values({buildId:'b',startDate:a,endDate:b,...(token?{dateChangeConfirmation:token}:{})});
function harness(source=base()){
 let state=structuredClone(source),writes=[],fail=false;
 let serial=0;
 const tx={build:{findUnique:async()=>structuredClone(state),update:async({data})=>{writes.push('build');if(fail)throw Error('Save failed');Object.assign(state,data);}},tripDay:{findMany:async()=>structuredClone(state.days),deleteMany:async({where})=>{writes.push('delete');state.days=state.days.filter(d=>!where.id.in.includes(d.id));},update:async({where,data})=>{writes.push('move');assert.ok(!state.days.some(d=>d.id!==where.id&&iso(d.date)===iso(data.date)));Object.assign(state.days.find(d=>d.id===where.id),data);},createMany:async({data})=>{writes.push('create');for(const row of data){assert.ok(!state.days.some(d=>iso(d.date)===iso(row.date)));state.days.push({id:`new${++serial}`,date:row.date});}}}};
 const actions=loadSource('lib/trip-planner-actions.ts',{'@/lib/build-access':{requireBuildAccess:async id=>{if(id!=='b')throw Error('Forbidden');return {id,userId:'owner'};}},'@/lib/build-history':{mutateBuildWithRevision:async(_id,_owner,_action,_summary,fn)=>{const old=structuredClone(state);try{return await fn(tx);}catch(e){state=old;throw e;}}},'@/lib/build-edit-tokens':require('../helpers/edit-boundary.cjs'),'@/lib/destinations':{getDestination:()=>null},'next/cache':{revalidatePath:()=>{}}});
 return {actions,writes,get state(){return state;},set fail(v){fail=v;}};
}
test('same-duration shift preserves identities, itinerary, meals, pickups and actual booking dates',()=>{
 const s=base(),result=change(s,'2026-08-01','2026-08-03');assert.equal(result.impact.requiresConfirmation,false);assert.deepEqual(result.moves.map(m=>m.id),['d1','d2','d3']);assert.equal(result.linked.logistics.phase6.bookings[0].arrival,'2026-07-03');assert.equal(result.linked.logistics.phase6.bookings[0].dayId,'d3');assert.equal(result.linked.logistics.phase7.meals[0].dayId,'d3');assert.equal(result.linked.logistics.phase7.resupplyPlan.events[0].dayId,'d3');assert.equal(result.linked.points[2].dayId,'d3');assert.deepEqual(s,base());
});
test('shift and extend only creates surplus days',()=>{const r=change(base(),'2026-06-20','2026-06-24');assert.equal(r.retained.length,3);assert.deepEqual(r.newDates.map(iso),['2026-06-23','2026-06-24']);assert.equal(r.impact.requiresConfirmation,false);});
test('shortening unassigns stops and pickups and retains booking confirmation, drops scheduled usage',()=>{
 const r=change(base(),'2026-08-01','2026-08-02');assert.deepEqual(r.impact.unassigned,{stops:2,pickups:1,reservations:1});assert.equal(r.impact.removed.meals,1);assert.equal(r.impact.removed.dayDetails,1);assert.equal(r.impact.requiresConfirmation,true);assert.equal(r.linked.points[1].dayId,null);assert.equal(r.linked.logistics.phase6.bookings[0].dayId,'');assert.equal(r.linked.logistics.phase6.bookings[0].confirmation,'private');assert.equal(r.linked.logistics.phase7.meals.length,0);const kept=r.linked.logistics.phase7.resupplyPlan.events[0];assert.equal(kept.dayId,'');assert.equal(kept.waypointId,undefined);assert.deepEqual(kept.lines,pickup.lines);assert.equal(kept.notes,pickup.notes);assert.equal(linkedFoodArrivals(r.linked.logistics.phase7.resupplyPlan).length,0);
});
test('unassigned pickups validate and round trip; a bogus nonempty day still fails',()=>{const p={version:1,events:[{...pickup,dayId:'',waypointId:undefined}]};assert.deepEqual(readResupplyPlan(p),JSON.parse(JSON.stringify(p)));assert.doesNotThrow(()=>validateResupplyPlan(p,['d1'],[],['food']));assert.throws(()=>validateResupplyPlan({version:1,events:[{...p.events[0],dayId:'invalid'}]},['d1'],[],['food']),/itinerary link/);});
test('unassigned pickup excluded from actual water and fuel arrivals',()=>{const p={version:1,events:[{...pickup,dayId:'',waypointId:undefined,waterInventoryLinked:true,fuelInventoryLinked:true,lines:[...pickup.lines,{id:'water',category:'water',quantity:2,description:'Water',unit:'L'},{id:'fuel',category:'fuel',quantity:100,description:'Fuel',unit:'g'}]}]};const result=materializeResupplyLedgers(p,undefined,undefined,['d1'],[]);assert.equal(result.receipts.length,0);assert.equal(result.issues.length,0);});
test('stale booking day and stop repaired during date change, other booking fields preserved',()=>{const s=base();s.tripLogistics.phase6.bookings[0]={...booking('missing'),waypointId:'missing-stop'};const r=change(s,'2026-08-01','2026-08-03');const b=r.linked.logistics.phase6.bookings[0];assert.equal(b.dayId,'');assert.equal(b.waypointId,'');assert.equal(b.confirmation,'private');assert.equal(b.departure,'2026-07-04');});
test('shortening truly empty days requires no confirmation',()=>{const s={days:base().days.map(d=>({...d,notes:null})),routeWaypoints:null,tripLogistics:null};assert.equal(change(s,'2026-07-01','2026-07-02').impact.requiresConfirmation,false);});
test('removing all dates preserves all unassigned pickups and starting food',()=>{const r=planTripDateChange(base(),[]);assert.equal(r.impact.requiresConfirmation,true);assert.equal(r.linked.logistics.phase7.resupplyPlan.events[0].dayId,'');assert.equal(r.linked.logistics.phase7.foods[0].startingUnits,1);assert.ok(r.linked.points.every(p=>p.dayId===null));});
test('overlapping forward and backward shifts avoid unique-key collisions',async()=>{for(const [a,b] of [['2026-07-02','2026-07-04'],['2026-06-30','2026-07-02']]){const h=harness();await h.actions.saveTripDetails(form(a,b));assert.deepEqual(h.state.days.map(d=>iso(d.date)),range(a,b).map(iso));assert.deepEqual(h.state.days.map(d=>d.id),['d1','d2','d3']);}});
test('shortening blocks missing or stale confirmation before any domain write',async()=>{const h=harness();const r=change(h.state,'2026-07-01','2026-07-02');await assert.rejects(h.actions.saveTripDetails(form('2026-07-01','2026-07-02')),/confirmation/);h.state.days[2].notes='changed';await assert.rejects(h.actions.saveTripDetails(form('2026-07-01','2026-07-02',r.impact.token)),/confirmation/);assert.equal(h.writes.length,0);});
test('shortening followed by extension does not restore deleted events',async()=>{const h=harness();const r=change(h.state,'2026-07-03','2026-07-04');await h.actions.saveTripDetails(form('2026-07-03','2026-07-04',r.impact.token));assert.deepEqual(h.state.days.map(d=>d.id),['d1','d2']);await h.actions.saveTripDetails(form('2026-07-03','2026-07-05'));assert.equal(h.state.tripLogistics.phase7.meals.length,0);assert.equal(h.state.tripLogistics.phase7.resupplyPlan.events[0].dayId,'');assert.equal(h.state.days[2].id,'new1');});
test('transaction rollback retains days and all plan data after failure',async()=>{const h=harness(),old=structuredClone(h.state);h.fail=true;const r=change(h.state,'2026-07-03','2026-07-04');await assert.rejects(h.actions.saveTripDetails(form('2026-07-03','2026-07-04',r.impact.token)),/Save failed/);assert.deepEqual(h.state,old);});
test('reordering JSON keys does not invalidate the preview token, real edit does',()=>{const s=base(),r=change(s,'2026-07-01','2026-07-02');s.tripLogistics={phase7:s.tripLogistics.phase7,phase6:s.tripLogistics.phase6};assert.equal(change(s,'2026-07-01','2026-07-02').impact.token,r.impact.token);s.days[0].notes='edit';assert.notEqual(change(s,'2026-07-01','2026-07-02').impact.token,r.impact.token);});
test('unassigned pickup can be assigned through existing editor and inventory is then credited',()=>{const s=change(base(),'2026-07-01','2026-07-02').linked.logistics.phase7;const {prepareResupplySave}=loadSource('lib/resupply-edit.ts');const {setResupplyDay}=loadSource('lib/resupply-plan.ts');const next=prepareResupplySave(s,{...s,resupplyPlan:setResupplyDay(s.resupplyPlan,'pickup','d2')},{days:['d1','d2'],points:[]});assert.equal(linkedFoodArrivals(next.resupplyPlan)[0].quantity,3);assert.equal(linkedFoodArrivals(next.resupplyPlan)[0].dayId,'d2');});
test('weekday repeat follows shifted day identities; shortening closes follow-trip-end bounds',()=>{
 const s=base();const {configureMealRepeat,syncMealRepeatRules}=loadSource('lib/meal-planning.ts');let n=0;const uid=()=>`generated-${++n}`;
 const original=s.tripLogistics.phase7;
 original.mealEvents[0].dayId='d1';original.meals[0].dayId='d1';
 s.tripLogistics.phase7=configureMealRepeat(original,'breakfast',s.days,{firstDayId:'d1',lastDayId:'d3',weekdays:[3,4,5],skipDayIds:[],followTripEnd:true},uid);
 const moved=change(s,'2026-07-02','2026-07-04');const p=moved.linked.logistics.phase7;
 assert.deepEqual(p.mealRepeats[0].weekdays,[4,5,6]);const newDays=s.days.map((d,i)=>({...d,date:range('2026-07-02','2026-07-04')[i]}));
 assert.deepEqual(syncMealRepeatRules(p,newDays,uid).mealEvents.map(e=>e.id).sort(),p.mealEvents.map(e=>e.id).sort());
 const shorter=change(s,'2026-07-02','2026-07-03').linked.logistics.phase7;
 assert.equal(shorter.mealRepeats[0].followTripEnd,false);assert.equal(shorter.mealRepeats[0].lastDayId,'d2');
 assert.equal(syncMealRepeatRules(shorter,newDays,uid).mealEvents.length,2);
});
test('read-only preview requires access and is bound to the persisted plan',async()=>{
 const source=base();let reads=0,locks=0;
 const preview=loadSource('lib/trip-date-change-actions.ts',{'./prisma':{prisma:{$transaction:async fn=>fn({build:{findUnique:async()=>{reads++;return source;}}})}},'./build-access':{requireBuildAccess:async id=>{if(id!=='b')throw Error('Forbidden');return {id,userId:'owner'};}},'./build-history':{lockBuild:async()=>{locks++;}}});
 await assert.rejects(preview.previewTripDateChange('not-owned','2026-07-02','2026-07-03'),/Forbidden/);assert.equal(reads,0);
 const impact=await preview.previewTripDateChange('b','2026-07-02','2026-07-03');assert.equal(impact.token,change(source,'2026-07-02','2026-07-03').impact.token);assert.equal(reads,1);assert.equal(locks,1);
});
test('date editing guard ignores its own dirty form but detects other pending drafts',async()=>{const status=loadSource('lib/build-save-status.ts');status.markBuildDirty('b','trip-details');assert.equal(status.hasPendingBuildChanges('b','trip-details'),false);status.markBuildDirty('b','logistics:food');assert.equal(status.hasPendingBuildChanges('b','trip-details'),true);status.clearBuildDirty('b','logistics:food');let done;const pending=status.trackBuildSave('b','route',()=>new Promise(r=>{done=r;}));assert.equal(status.hasPendingBuildChanges('b','trip-details'),true);done();await pending;assert.equal(status.hasPendingBuildChanges('b','trip-details'),false);});

