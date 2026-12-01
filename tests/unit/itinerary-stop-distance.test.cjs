const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {loadSource}=require('../helpers/load-source.cjs');
const {itineraryStopDistances}=loadSource('lib/itinerary-stop-distance.ts');
const days=[{id:'d1',date:'2026-11-28'},{id:'d2',date:'2026-11-29'}];
const p=(id,lat,dayId='d1',kind='waypoint')=>({id,name:id,lat,lng:-123,elevationM:null,dayId,kind});
const link=(from,to,distanceM)=>({...from,trailToNext:{toId:to.id,geometry:[[from.lat,from.lng],[to.lat,to.lng]],distanceM,source:'gpx'}});
const dist=(points,day='d1')=>[...itineraryStopDistances(points,days,day)];
test('day distance accumulates actual routed leg length rather than geographic distance',()=>{const a=p('a',49),b=p('b',49.01),c=p('c',49.02);assert.deepEqual(dist([link(a,b,2400),link(b,c,1450),c]),[['a',0],['b',2400],['c',3850]]);});
test('shared campsite resets distance next day and includes outgoing leg',()=>{const a=p('a',49),c=p('camp',49.01,'d1','camp'),b=p('b',49.02,'d2');const points=[link(a,c,2500),link(c,b,1900),b];assert.deepEqual(dist(points),[['a',0],['camp',2500]]);assert.deepEqual(dist(points,'d2'),[['camp',0],['b',1900]]);});
test('explicit new trailhead resets instead of including transfer',()=>{const c=p('camp',49,'d1','camp'),a=p('a',49.1,'d2','trailhead'),b=p('b',49.11,'d2');assert.deepEqual(dist([link(c,a,12000),link(a,b,1600),b],'d2'),[['a',0],['b',1600]]);});
test('legacy overnight duplicate preserves outgoing segment and resets at canonical pin',()=>{const a=p('a',49,'d1','camp'),b=p('b',49,'d2','camp'),c=p('c',49.01,'d2');assert.deepEqual(dist([a,link(b,c,900),c],'d2'),[['a',0],['c',900]]);});
test('missing route never resumes cumulative distance with a partial sum',()=>{const a=p('a',49),b=p('b',49.01),c=p('c',49.02),d=p('d',49.03);assert.deepEqual(dist([link(a,b,1000),b,link(c,d,1500),d]),[['a',0],['b',1000]]);});
test('straight line flag, wrong target and stale geometry cannot count as routed distance',()=>{const a=p('a',49),b=p('b',49.01);for(const start of [{...link(a,b,1000),manualToNext:true},link(a,p('wrong',49.01),1000),{...link(a,b,1000),lat:48}])assert.equal(dist([start,b]).length,1);});
test('an intervening unassigned stop invalidates the cumulative leg',()=>{const a=p('a',49),b=p('b',49.01,null),c=p('c',49.02);assert.deepEqual(dist([link(a,c,2000),b,c]),[['a',0]]);});
test('no route and single day start are safe',()=>{assert.deepEqual(dist([]),[]);assert.deepEqual(dist([p('a',49)]),[['a',0]]);});
const read=f=>fs.readFileSync(path.join(__dirname,'../..',f),'utf8');
test('itinerary keeps read-only resource summaries, source reliability and stop editing but no resource editor',()=>{const s=read('components/builder/TripPlanner/DayStopsItinerary.tsx');assert.doesNotMatch(s,/WaterRefillEditor|Assign meal|Edit refill|Plan refill|Resupply details|onAssignMeal|Source observations|Water observations/);for(const label of ['Source reliability','planned refill','stopMeals.map','fuelEventCount','pickupCount','Earlier','Later','Stop name','Stop note','distanceById.get(stop.id)'])assert.ok(s.includes(label),label);assert.match(s,/distanceM === undefined/);assert.match(s,/font-medium/);});
test('consumables retains scoped meal, water, fuel, resupply and gap controls',()=>{const s=read('components/builder/TripPlanner/ConsumablesItinerary.tsx');for(const label of ['<ConsumableEventDialog','<ResupplyPickupDialog','<EventAddMenu','initialRefill:true','Between stops','Plan resupply'])assert.ok(s.includes(label),label);});



test('consumables uses the same measured daily distance helper and inherited start subtitle',()=>{const s=read('components/builder/TripPlanner/ConsumablesItinerary.tsx');assert.match(s,/itineraryStopDistances\(route.points,orderedDays,day.id\)/);assert.match(s,/distanceById.get\(point.id\)/);assert.match(s,/\(distanceById.get\(point.id\)!\/1000\).toFixed\(1\)/);assert.match(s,/0.0 km · Start · Shared with Day/);assert.match(s,/distanceById.get\(point.id\)===undefined/);assert.match(s,/itineraryEventWarnings\(rows,filter\)/);assert.match(s,/<ItineraryWarnings/);});

