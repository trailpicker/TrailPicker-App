import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mapData,network,mainLines,mainDistanceM,mainDistanceTo,distanceM,segmentMetrics,profileFor} from '../../lib/berg-lake-network.ts';
import {camps,season,sections,sideGuides} from '../../lib/berg-lake-guide.ts';
import {presets,validateCampSequence,makeBergDraft,bergDaySeed} from '../../lib/berg-lake-itinerary.ts';

test('eight actual main sections are contiguous with valid geometry and plausible total',()=>{
 assert.equal(mainLines.length,8);
 assert.ok(mainDistanceM>21000&&mainDistanceM<23000);
 for(const [i,s] of mainLines.entries()){
  assert.equal(s.id,sections[i].id);
  assert.ok(s.geometry.length>10);
  assert.ok(s.geometry.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)&&x<-119&&x>-120&&y>53&&y<54));
  assert.ok(s.geometry.slice(1).every((p,j)=>distanceM(p,s.geometry[j])<400));
  if(i)assert.deepEqual(s.geometry[0],mainLines[i-1].geometry.at(-1));
  assert.ok(s.endOffsetM<=120);
  assert.ok(segmentMetrics(s).gainM>=0);
 }
});
test('OSM route source ways do not use mapped access=no or private routes',()=>{
 const raw=JSON.parse(readFileSync(new URL('../../data/berg-lake-osm.json',import.meta.url)));
 for(const segment of raw.segments)for(const id of segment.osmWayIds){
  assert.ok(raw.ways[id]);
  assert.ok(!['no','private'].includes(raw.ways[id].tags.access));
 }
 assert.ok(raw.segments.some(s=>s.osmWayIds.includes('1412305411')));
 assert.ok(raw.segments.some(s=>s.osmWayIds.includes('1412305412')));
 assert.ok(raw.license.includes('ODbL'));
});
test('elevation profiles cover each mapped main section with monotonically increasing distance',()=>{
 for(const s of mainLines){
  const p=profileFor(s.id);
  assert.ok(p.length>5);assert.equal(p[0][0],0);
  assert.ok(Math.abs(p.at(-1)[0]-segmentMetrics(s).distanceM)<1);
  assert.ok(p.every(([d,h],i)=>Number.isFinite(d)&&h>=700&&h<=2200&&(!i||d>p[i-1][0])));
 }
 const p=profileFor(null);
 assert.ok(Math.abs(p.at(-1)[0]-mainDistanceM)<1);
 assert.ok(p.every(([d],i)=>!i||d>p[i-1][0]));
});
test('official campsite capacities sum to 103 and mapped distances rise along corridor',()=>{
 assert.equal(camps.reduce((sum,c)=>sum+c.sites,0),103);
 let prev=0;
 for(const c of camps){const d=mainDistanceTo(c.id);assert.ok(d>prev);prev=d;assert.ok(mapData.pins.some(p=>p.id===c.id&&p.featureType==='campground'));}
 assert.equal(mainDistanceTo('not-real'),null);
 assert.equal(season.reservationStart,'2027-05-28');assert.equal(season.reservationEnd,'2027-09-29');
});
test('side routes are independently mapped without inventing a complete loop',()=>{
 for(const g of sideGuides){const r=network.routes.find(r=>r.id===g.id);assert.ok(r.segmentIds.length);assert.ok(r.segmentIds.every(id=>mapData.segments.some(s=>s.id===id)));}
 assert.equal(mapData.segments.filter(s=>s.routeId==='mumm-basin').length,2);
});
test('all draft durations preserve user overnight choices and return to trailhead',()=>{
 for(const count of [3,4,5]){
  const nights=validateCampSequence(presets[count].nights.join(','),count);
  assert.deepEqual(nights,presets[count].nights);
  const days=makeBergDraft(nights);
  assert.equal(days.length,count);assert.equal(days[0].start,'trailhead');assert.equal(days.at(-1).end,'trailhead');assert.equal(days.at(-1).campsite,null);
  for(let i=1;i<days.length;i++)assert.equal(days[i].start,days[i-1].end);
  for(let i=0;i<count;i++){
   const seed=bergDaySeed(nights,i);assert.ok(seed.notes.includes('not a booking'));assert.ok(!('distanceKm' in seed)&&!('routeWaypoints' in seed)&&!('durationMinutes' in seed));
  }
 }
 assert.equal(makeBergDraft(presets[5].nights)[2].start,makeBergDraft(presets[5].nights)[2].end);
});
test('forged camp IDs, extra camps, bad count and non-string inputs are rejected',()=>{
 for(const [input,count] of [[null,4],['unknown,whitehorn-robson',3],[presets[4].nights.join(','),3],[presets[4].nights.join(','),366],[new File(['a'],'x'),4]])assert.equal(validateCampSequence(input,count),null);
});
