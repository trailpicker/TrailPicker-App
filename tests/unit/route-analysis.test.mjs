// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/hiking-time.ts";
import * as dep4 from "../../lib/route-metrics.ts";
import * as dep5 from "../../lib/itinerary-timing.ts";

import * as dep8 from "../../lib/pack-intelligence.ts";
import * as dep9 from "../../lib/route-analysis-insights.ts";
import * as dep10 from "../../lib/trail-routing.ts";
import * as dep11 from "../../lib/route-profile-visual.ts";



// hiking time
{
  const test = dep1.default;
  const assert = dep2.default;
  const { classicNaismithMinutes, sacReferenceMinutes, toblerKmh, gradeAdjustedSpeedKmh, estimateWalkingTime } = dep3;
  const { computeRouteMetrics, DEFAULT_HIKING_PACE_KMH } = dep4;

  const pointsFor = (distance, gain, spacing=100) => {
    const samples=[];
    const count=Math.round(distance/spacing);
    for(let i=0;i<=count;i++) {
      const x=distance*i/count;
      samples.push({distanceM:x,elevationM:650+gain*i/count});
    }
    return samples;
  };
  test('Tobler baseline and directional walking speeds', () => {
    assert.ok(Math.abs(toblerKmh(0)-5.036) < .02);
    assert.ok(toblerKmh(-.05)>toblerKmh(0));
    assert.ok(toblerKmh(-.25)<toblerKmh(0));
    assert.ok(gradeAdjustedSpeedKmh(.10,4)<4);
    assert.ok(gradeAdjustedSpeedKmh(-.05,4)>4);
    assert.throws(()=>gradeAdjustedSpeedKmh(0,0),RangeError);
  });
  test('real recorded geometry uses slope rather than adding ascent twice', () => {
    const distance=14770, ascent=1309, samples=pointsFor(distance,ascent);
    const estimated=estimateWalkingTime(distance,ascent,4,samples);
    assert.equal(estimated.method,'terrain');
    assert.ok(estimated.slopeDistanceM/distance > .98);
    assert.ok(estimated.minutes >= 295 && estimated.minutes <= 330, JSON.stringify(estimated));
    assert.ok(estimated.minutes < Math.round((distance/1000/4+ascent/600)*60));
    // 14.77km, +1309m, 5h moving, 1h rest is an *observed example*;
    // it is not used as a fitted constant in the implementation.
  });
  test('flat versus steep or downhill with identical trail length', () => {
    const flat=estimateWalkingTime(2000,0,4,pointsFor(2000,0));
    const climb=estimateWalkingTime(2000,400,4,pointsFor(2000,400));
    const easyDown=estimateWalkingTime(2000,0,4,pointsFor(2000,-100));
    const sharpDown=estimateWalkingTime(2000,0,4,pointsFor(2000,-600));
    assert.ok(climb.minutes>flat.minutes);
    assert.ok(easyDown.minutes<flat.minutes);
    assert.ok(sharpDown.minutes>flat.minutes);
  });
  test('sparse sample gaps do not imply invented slope; fallback is explicit', () => {
    const sparse=estimateWalkingTime(2500,200,4,[{distanceM:0,elevationM:100},{distanceM:2500,elevationM:300}]);
    assert.equal(sparse.method,'naismith');
    assert.equal(sparse.slopeDistanceM,0);
    assert.equal(sparse.minutes,Math.round((2.5/4+200/600)*60));
    const broken=estimateWalkingTime(1000,400,4,[{distanceM:0,elevationM:100},{distanceM:100,elevationM:120},{distanceM:900,elevationM:480},{distanceM:1000,elevationM:500}]);
    assert.equal(broken.method,'naismith');
    assert.throws(()=>estimateWalkingTime(-1,0,4,null),RangeError);
  });
  test('established reference rules are distinguishable, not blended',()=>{
    assert.equal(classicNaismithMinutes(14770,1309),308);
    assert.equal(sacReferenceMinutes(14770,1309,0),418);
  });
  test('route/day times share slope model and preserve incomplete day boundaries',()=>{
    assert.equal(DEFAULT_HIKING_PACE_KMH,4);
    const a={id:'a',name:'a',lat:49.1,lng:-123.1,dayId:'one',kind:'waypoint',elevationM:null};
    const b={id:'b',name:'b',lat:49.2,lng:-123.2,dayId:'one',kind:'waypoint',elevationM:null};
    const c={id:'c',name:'c',lat:49.20001,lng:-123.2,dayId:'two',kind:'waypoint',elevationM:null};
    const samples=pointsFor(14000,1200,100);
    a.trailToNext={toId:'b',geometry:samples.map(s=>[a.lat+(b.lat-a.lat)*s.distanceM/14000,a.lng+(b.lng-a.lng)*s.distanceM/14000]),distanceM:14000,elevationsM:samples.map(s=>s.elevationM),ascentM:1200,descentM:0,source:'gpx'};
    b.trailToNext={toId:'c',geometry:[[b.lat,b.lng],[c.lat,c.lng]],distanceM:2,elevationsM:[1850,1851],ascentM:1,descentM:0,source:'gpx'};
    const r=computeRouteMetrics([a,b,c],[{id:'one'},{id:'two'}]);
    assert.ok(r.estimatedMinutes>0);
    assert.ok(r.terrainTimeDistanceM>13000);
    assert.equal(r.dayMetrics[0].estimatedMinutes,null);
    assert.ok(r.dayMetrics[0].routedEstimateMinutes>0);
    assert.equal(r.dayMetrics[0].unresolvedLinks,1);
  });
}

// itinerary timing
{
  const test = dep1.default;
  const assert = dep2.default;
  const { calculateDayItinerary, itineraryTimingIssues, analyzeItineraryTimings, ITINERARY_DEFAULT_BREAKS } = dep5;

  
  const { evaluatePackIntelligence } = dep8;

  const day={id:'day1',date:new Date('2026-11-21T00:00:00Z'),minTemperature:null,conditions:null,campsite:null,waterCarryL:null,waterSource:null,distanceKm:null,elevationGainM:null};
  const coords=[[49.20,-122.98],[49.21,-122.97],[49.22,-122.96],[49.23,-122.95]];
  const stops=coords.map(([lat,lng],i)=>({id:`w${i}`,name:`Stop ${i}`,lat,lng,kind:'waypoint',dayId:day.id,elevationM:null}));
  function mappedSegment(from,to,distanceM=2000){return {toId:to.id,geometry:[[from.lat,from.lng],[to.lat,to.lng]],distanceM,source:'openrouteservice',elevationsM:[100,100],ascentM:0,descentM:0}}
  function route(){const p=structuredClone(stops);for(let i=0;i<p.length-1;i++)p[i].trailToNext=mappedSegment(p[i],p[i+1]);return p}
  const breaks={...ITINERARY_DEFAULT_BREAKS,lunchMinutes:0};

  test('optional scheduling: no clock time means no fabricated clock-time ETAs',()=>{
   const v=calculateDayItinerary(route(),day,4,breaks);
   assert.equal(v.stops.length,4);assert.equal(v.stops.every(s=>s.arrivalMinutes===null),true);
   assert.equal(v.totalMovingMinutes,90);
   assert.equal(itineraryTimingIssues(v,'Day 1').length,0);
   assert.ok(v.solar?.sunriseMinutes!==null);
  });
  test('first stop departure anchors subsequent calculated arrivals and responds to pace',()=>{
   const p=route();p[0].time='08:00';
   const fast=calculateDayItinerary(p,day,5,breaks),slow=calculateDayItinerary(p,day,3,breaks);
   assert.equal(fast.stops[0].scheduledMinutes,480);
   assert.equal(fast.stops[1].arrivalMinutes!==null,true);
   assert.ok(fast.stops[3].arrivalMinutes<slow.stops[3].arrivalMinutes);
   assert.ok(fast.stops.every((s,i)=>i===0||s.legMinutes!==null));
  });
  test('later scheduled arrivals add waiting, earlier ones raise warnings without inventing speed',()=>{
   const p=route();p[0].time='08:00';
   const base=calculateDayItinerary(p,day,4,breaks);
   const predicted=base.stops[1].arrivalMinutes;
   assert.ok(predicted!==null);
   const delayed=structuredClone(p);delayed[1].time='10:30';delayed[1].stayMinutes=20;
   const out=calculateDayItinerary(delayed,day,4,breaks);
   assert.equal(out.stops[1].arrivalMinutes,predicted);
   assert.ok(out.stops[2].arrivalMinutes>base.stops[2].arrivalMinutes);
   const tooEarly=structuredClone(p);tooEarly[1].time='08:10';
   const early=calculateDayItinerary(tooEarly,day,4,breaks);
   assert.ok(early.stops[1].delayMinutes>5);
   assert.ok(itineraryTimingIssues(early,'Day 1').some(issue=>issue.id==='itinerary-late-day1-w1'));
   assert.ok(early.stops[2].arrivalMinutes>=base.stops[2].arrivalMinutes);
  });
  test('first stop is a departure and does not add a stay delay',()=>{
   const p=route();p[0].time='08:00';
   const base=calculateDayItinerary(p,day,4,breaks);p[0].stayMinutes=40;
   const withStay=calculateDayItinerary(p,day,4,breaks);
   assert.equal(withStay.stops[1].arrivalMinutes,base.stops[1].arrivalMinutes);
  });
  test('unmapped or cross-day legs break the ETA chain; later fixed anchors can resume it',()=>{
   const p=route();p[0].time='08:00';delete p[1].trailToNext;
   const incomplete=calculateDayItinerary(p,day,4,breaks);
   assert.equal(incomplete.stops[1].arrivalMinutes!==null,true);
   assert.equal(incomplete.stops[2].arrivalMinutes,null);
   assert.equal(incomplete.stops[3].arrivalMinutes,null);
   const later=structuredClone(p);later[2].time='12:00';
   const anchored=calculateDayItinerary(later,day,4,breaks);
   assert.equal(anchored.stops[2].arrivalMinutes,null);
   assert.ok(anchored.stops[3].arrivalMinutes!==null);
   assert.equal(anchored.stops[2].missingLeg,true);
   const cross=route();cross[2].dayId='day2';cross[0].time='08:00';
   assert.equal(calculateDayItinerary(cross,day,4,breaks).stops.at(-1)?.arrivalMinutes,null);
  });
  test('solar warning appears only when predicted ETA crosses sunset, and is based on date not forecast',()=>{
   const p=route();p[0].time='17:00';
   const v=calculateDayItinerary(p,day,4,breaks);
   const issues=itineraryTimingIssues(v,'Day 1');
   assert.ok(issues.some(i=>i.id==='itinerary-sunset-day1'&&i.severity==='warning'));
   const noDeparture=calculateDayItinerary(route(),day,4,breaks);
   assert.ok(!itineraryTimingIssues(noDeparture,'Day 1').some(i=>i.id.includes('sunset')));
  });

  test('compatibility intelligence reports real itinerary warnings using the same IDs as inline notices',()=>{
   const p=route();p[0].time='17:00';
   const build={people:1,minTemperature:null,conditions:null,startDate:day.date,endDate:day.date,routeWaypoints:p};
   const issues=analyzeItineraryTimings(p,[day],4,breaks).issues;
   assert.ok(issues.some(i=>i.id==='itinerary-sunset-day1'));
   const r=evaluatePackIntelligence(build,[],[day],null,{paceKmh:4,breaks});
   const found=r.findings.find(f=>f.id==='itinerary-sunset-day1');
   assert.ok(found);assert.equal(found.section,'planning');assert.equal(found.level,'review');
  });
}

// route analysis
{
  const test = dep1.default;
  const assert = dep2.default;
  const { computeRouteMetrics, completeDaySummaries } = dep4;

  const point = (id, dayId, lat, lng) => ({ id, name: id, kind: "waypoint", lat, lng, elevationM: null, dayId });
  const routed = (from, to, { elevation = true } = {}) => ({
    toId: to.id, source: "gpx", geometry: [[from.lat, from.lng], [to.lat, to.lng]], distanceM: 1500,
    ...(elevation ? { elevationsM: [200, 290], ascentM: 90, descentM: 0 } : {}),
  });

  test("elevation profile samples stay aligned with day ids", () => {
    const a = point("a", "one", 49.2, -123.2);
    const b = point("b", "one", 49.201, -123.201);
    const c = point("c", "two", 49.202, -123.202);
    const d = point("d", "two", 49.203, -123.203);
    a.trailToNext = routed(a, b);
    b.trailToNext = routed(b, c);
    c.trailToNext = routed(c, d, { elevation: false });
    const result = computeRouteMetrics([a, b, c, d], [{ id: "one" }, { id: "two" }]);
    assert.deepEqual(result.profileDayIds, ["one", null]);
    assert.equal(result.profileSections.length, result.profileDayIds.length);
    assert.equal(result.unassignedDaySegments, 1);
    assert.equal(result.ascentM, null, "missing elevation cannot become a total");
    assert.deepEqual(completeDaySummaries(result), [], "cross-day links cannot overwrite day records");
  });

  test("unrouted and no-elevation links do not invent samples", () => {
    const a = point("a", "one", 49.2, -123.2);
    const b = point("b", "one", 49.201, -123.201);
    const c = point("c", "one", 49.202, -123.202);
    a.trailToNext = routed(a, b, { elevation: false });
    b.manualToNext = true;
    const result = computeRouteMetrics([a, b, c], [{ id: "one" }]);
    assert.deepEqual(result.profileSections, []);
    assert.deepEqual(result.profileDayIds, []);
    assert.equal(result.estimatedMinutes, null);
    assert.equal(result.unroutedSegments, 1);
  });

  test("nine mapped 3D sections without provider totals get real sample-based climb estimates", () => {
    const points = Array.from({ length: 10 }, (_, i) => point(`point-${i}`, "one", 49.2 + i * .001, -123.2 - i * .001));
    for (let i = 0; i < 9; i++) points[i].trailToNext = {
      toId: points[i+1].id, source: "openrouteservice",
      geometry: [[points[i].lat, points[i].lng],[points[i+1].lat, points[i+1].lng]],
      distanceM: 1632, elevationsM: [300 + i * 40, 340 + i * 40],
      // No ascentM/descentM, exactly the situation in the reported UI.
    };
    const m = computeRouteMetrics(points, [{id: "one"}], 3.5);
    assert.equal(m.profileSections.length, 9);
    assert.equal(m.climbedSegments, 9);
    assert.equal(m.sampleDerivedSegments, 9);
    assert.equal(m.unroutedSegments, 0);
    assert.equal(m.ascentM, 360);
    assert.equal(m.descentM, 0);
    assert.ok(m.estimatedMinutes > 0);
    assert.ok(m.dayMetrics[0].estimatedMinutes > 0);
    assert.equal(m.dayMetrics[0].routedEstimateMinutes > 0, true);
    assert.deepEqual(completeDaySummaries(m), [], "estimated elevations do not overwrite manual day stats");
  });

  test("time for mapped same-day sections remains visible when another leg crosses days", () => {
    const a = point("a", "one", 49.2, -123.2);
    const b = point("b", "one", 49.201, -123.201);
    const c = point("c", "two", 49.2015, -123.2015);
    a.trailToNext = {toId: "b", source: "gpx", geometry: [[a.lat,a.lng],[b.lat,b.lng]], distanceM: 14690, elevationsM: [100,250]};
    b.trailToNext = {toId: "c", source: "gpx", geometry: [[b.lat,b.lng],[c.lat,c.lng]], distanceM: 80, elevationsM: [250,260]};
    const m = computeRouteMetrics([a,b,c],[{id:"one"},{id:"two"}]);
    assert.equal(m.distanceM, 14770);
    assert.equal(m.dayMetrics[0].distanceM,14690);
    assert.equal(m.dayMetrics[0].unresolvedLinks,1);
    assert.equal(m.dayMetrics[0].estimatedMinutes,null, "complete day time still blocked");
    assert.ok(m.dayMetrics[0].routedEstimateMinutes > 0, "assigned mapped leg has an honest partial time");
    assert.equal(m.estimatedMinutes !== null,true,"whole-route time independent of day assignment");
  });

  test("missing all sampled elevations still cannot produce complete ascent or day time", () => {
    const a = point("a","one",49.2,-123.2), b = point("b","one",49.201,-123.201);
    a.trailToNext = routed(a,b,{elevation:false});
    const m = computeRouteMetrics([a,b],[{id:"one"}]);
    assert.equal(m.profileSections.length,0);
    assert.equal(m.ascentM,null);
    assert.equal(m.sampleDerivedSegments,0);
    assert.equal(m.dayMetrics[0].estimatedMinutes,null);
    assert.ok(m.dayMetrics[0].routedEstimateMinutes > 0);
  });
}

// route analysis
{
  const test = dep1.default;
  const assert = dep2.default;
  const { analyzeTerrain, approximateDaylight, checkDaySchedule, clockLabel, DEFAULT_BREAK_SETTINGS, estimateBreaks, parseClock } = dep9;
  const { computeRouteMetrics } = dep4;

  const sample = (distanceM, elevationM) => ({ distanceM, elevationM });

  test("break frequency is separate from pace; lunch is planned in the itinerary", () => {
    assert.deepEqual(estimateBreaks(300), { shortMinutes: 50, lunchMinutes: 0, totalMinutes: 50 });
    assert.deepEqual(estimateBreaks(300, {...DEFAULT_BREAK_SETTINGS, style: "minimal"}), {shortMinutes: 25, lunchMinutes: 0, totalMinutes: 25});
    assert.deepEqual(estimateBreaks(300, {...DEFAULT_BREAK_SETTINGS, style: "frequent"}), {shortMinutes: 75, lunchMinutes: 0, totalMinutes: 75});
    assert.deepEqual(estimateBreaks(300, {...DEFAULT_BREAK_SETTINGS, style: "custom", customMinutesPerHour: 25, lunchMinutes: 0}), {shortMinutes: 125, lunchMinutes: 0, totalMinutes: 125});
    assert.deepEqual(estimateBreaks(239), {shortMinutes: 40, lunchMinutes: 0, totalMinutes: 40});
    assert.equal(estimateBreaks(null), null);
    assert.equal(estimateBreaks(-5), null);
    const twoDays = estimateBreaks(300).totalMinutes + estimateBreaks(120).totalMinutes;
    assert.equal(twoDays, 70, "the default only adds short breaks, not a hidden lunch stop");
    assert.deepEqual(estimateBreaks(300, {...DEFAULT_BREAK_SETTINGS, lunchMinutes: 30}),
      {shortMinutes: 50, lunchMinutes: 30, totalMinutes: 80}, "explicit lunch options remain compatible with callers");
  });

  test("break settings clamp invalid values to avoid bogus times", () => {
    const r = estimateBreaks(60, {style:"custom", customMinutesPerHour:900, lunchMinutes:1000, lunchThresholdMinutes:0});
    assert.deepEqual(r,{shortMinutes:30,lunchMinutes:120,totalMinutes:150});
  });

  test("terrain windows identify sustained climbs, descents, and bands from contiguous samples", () => {
    // Each 100 m sample rises 20m over 600m, then falls 20m over 600m.
    const sections = [[...Array.from({length:7}, (_,i)=>sample(i*100, 100+i*20)),
      ...Array.from({length:6},(_,i)=>sample((i+7)*100, 220-(i+1)*20))]];
    const a = analyzeTerrain(sections,["one"]);
    assert.equal(a.analyzedDistanceM, 1200);
    assert.equal(a.steepDistanceM, 1200);
    assert.equal(a.gentleDistanceM, 0);
    assert.ok(a.hardestClimb);
    assert.ok(a.hardestDescent);
    assert.equal(a.hardestClimb.direction,"climb");
    assert.equal(a.hardestClimb.startM,0);
    assert.equal(a.hardestClimb.endM,600);
    assert.equal(a.hardestClimb.gainM,120);
    assert.equal(a.hardestClimb.dayId,"one");
    assert.equal(a.hardestDescent.startM,600);
    assert.equal(a.hardestDescent.endM,1200);
  });

  test("sparse, gapped and disconnected profile samples do not fabricate slopes", () => {
    const a=analyzeTerrain([
      [sample(0,100),sample(1000,700)], // 1km jump must not imply uniform grade
      [sample(2000,150),sample(2100,155),sample(2200,160)],
      [sample(5000,100),sample(5100,105),sample(5200,110)],
    ],["one","one","two"]);
    assert.equal(a.analyzedDistanceM,400);
    assert.equal(a.hardestClimb,null);
    assert.equal(a.hardestDescent,null);
    assert.equal(a.totalProfileDistanceM,1400);
    assert.ok(a.cells.every(c=>c.endM-c.startM <= 200));
  });

  test("no grades merge across day assignment boundaries", () => {
    const one=[0,100,200,300].map(d => sample(d,100+d*.2));
    const two=[300,400,500,600].map(d => sample(d,160+(d-300)*.2));
    const r=analyzeTerrain([one,two],["day-a","day-b"]);
    assert.equal(r.hardestClimb,null,"each day has only 300 m, not 600 m sustained");
  });

  test("approximate daylight returns plausible local civil times in Vancouver in winter and summer", () => {
    const winter=approximateDaylight("2026-11-14",49.25,-123.1,"America/Vancouver");
    // B.C. stays UTC−7 year-round starting November 2026.
    assert.ok(winter.sunriseMinutes > 480 && winter.sunriseMinutes < 540, JSON.stringify(winter));
    assert.ok(winter.sunsetMinutes > 1020 && winter.sunsetMinutes < 1100, JSON.stringify(winter));
    const summer=approximateDaylight("2026-07-14",49.25,-123.1,"America/Vancouver");
    assert.ok(summer.sunriseMinutes < winter.sunriseMinutes);
    assert.ok(summer.sunsetMinutes > winter.sunsetMinutes);
    assert.equal(approximateDaylight("bad",49,-123,"America/Vancouver").sunsetMinutes,null);
    assert.equal(approximateDaylight("2026-11-14",49,-123,"Not/AZone").sunsetMinutes,null);
  });

  test("daylight checks flag tight finishing and schedule conflicts", () => {
    const solar={sunriseMinutes:440,sunsetMinutes:990,zone:"America/Vancouver"};
    const okay=checkDaySchedule("09:00",300,solar,"17:30");
    assert.equal(okay.finishMinutes,840);
    assert.equal(okay.status,"before-sunset");
    assert.equal(okay.arrivalConflict,false);
    const tight=checkDaySchedule("12:00",240,solar,"15:00");
    assert.equal(tight.status,"tight-daylight");
    assert.equal(tight.arrivalConflict,true);
    const late=checkDaySchedule("14:00",240,solar);
    assert.equal(late.status,"after-sunset");
    assert.equal(checkDaySchedule("???",200,solar),null);
    assert.equal(checkDaySchedule("08:00",null,solar),null);
    assert.equal(parseClock("24:00"),null);
    assert.equal(parseClock("09:30"),570);
    assert.equal(clockLabel(990),"4:30 PM");
    assert.equal(clockLabel(1510),"1:10 AM (+1d)");
  });

  const p = (id, dayId, lat, lng) => ({id, name:id, lat, lng, kind:"waypoint", elevationM:null, dayId});
  test("an unassigned cross-day leg even shorter than 10m blocks a fully verified day schedule", () => {
    const a=p("a","day1",49.2,-123.2), b=p("b","day1",49.2005,-123.2), c=p("c","day2",49.20051,-123.2);
    a.trailToNext={toId:b.id,geometry:[[a.lat,a.lng],[b.lat,b.lng]],distanceM:500,elevationsM:[100,150],source:"gpx"};
    b.trailToNext={toId:c.id,geometry:[[b.lat,b.lng],[c.lat,c.lng]],distanceM:2,elevationsM:[150,151],source:"gpx"};
    const metrics=computeRouteMetrics([a,b,c],[{id:"day1"},{id:"day2"}]);
    assert.equal(metrics.dayMetrics[0].estimatedMinutes,null);
    assert.equal(metrics.dayMetrics[0].unresolvedLinks,1);
    assert.equal(metrics.unassignedDayDistanceM,2);
    assert.ok(metrics.dayMetrics[0].routedEstimateMinutes > 0);
  });
}

// route analysis
{
  const test = dep1.default;
  const assert = dep2.default;
  const { computeRouteMetrics, completeDaySummaries, hikingDifficulty } = dep4;
  const { validTrailSegment } = dep10;
  const xy = [[49.2,-123.2],[49.201,-123.201],[49.202,-123.202],[49.203,-123.203]];
  const day = (i, id) => ({id, name:`Stop ${i}`, kind:"waypoint", lat:xy[i][0], lng:xy[i][1], elevationM:null, dayId:id});
  const routed = (a, b, distanceM=2000) => ({toId:b.id, geometry:[[a.lat,a.lng],[b.lat,b.lng]], elevationsM:[300,400], ascentM:100, descentM:0, distanceM, source:"gpx"});
  test("GPX track geometry is valid and daily difficulty varies by effort",()=>{
    const [a,b]=[day(0,"day1"), day(1,"day1")]; a.trailToNext=routed(a,b);
    assert.equal(validTrailSegment(a.trailToNext),true);
    const result=computeRouteMetrics([a,b],[{id:"day1"}],3.5);
    assert.equal(result.dayMetrics[0].difficulty,"Easy");
    assert.deepEqual(completeDaySummaries(result),[{dayId:"day1",distanceKm:2,elevationGainM:100,elevationLossM:0,durationMinutes:44}]);
    assert.equal(hikingDifficulty(8000,350,200),"Moderate");
    assert.equal(hikingDifficulty(15000,800,350),"Challenging");
    assert.equal(hikingDifficulty(25000,1500,480),"Strenuous");
  });
}

// route profile visual
{
  const test = dep1.default;
  const assert = dep2.default;
  const { buildTerrainStrokes, preserveProfileExtrema, terrainStrokeColor } = dep11;

  const cell = (startM,endM,gradePct,band) => ({startM,endM,gradePct,band,dayId:null});

  test('Profile decimation keeps the original summit, low point and route endpoints', () => {
    const samples = Array.from({length:1200}, (_, i) => ({distanceM:i*10,elevationM:1000 + i*0.01}));
    samples[392].elevationM=2134;
    samples[707].elevationM=403;
    const reduced = preserveProfileExtrema(samples, 200);
    assert.ok(reduced.length <= 202);
    assert.equal(reduced[0],samples[0]);
    assert.equal(reduced.at(-1),samples.at(-1));
    assert.ok(reduced.includes(samples[392]));
    assert.ok(reduced.includes(samples[707]));
  });

  test('Slope overlay follows sampled elevation and uses actual 200 m terrain windows', () => {
    const sections = [[{distanceM:0,elevationM:500},{distanceM:100,elevationM:504},{distanceM:200,elevationM:510},{distanceM:300,elevationM:527},{distanceM:400,elevationM:550}]];
    const strokes = buildTerrainStrokes(sections,[cell(0,200,5,'moderate'),cell(200,400,20,'steep')]);
    assert.equal(strokes.length,2);
    assert.deepEqual(strokes[0].points.map(point=>point.elevationM),[500,504,510]);
    assert.deepEqual(strokes[1].points.map(point=>point.elevationM),[510,527,550]);
    assert.notEqual(terrainStrokeColor('gentle'),terrainStrokeColor('steep'));
  });

  test('Missing sections and sparse elevation gaps never receive invented slope strokes', () => {
    const disconnected = [[{distanceM:0,elevationM:200},{distanceM:200,elevationM:220}], [{distanceM:600,elevationM:600},{distanceM:800,elevationM:700}]];
    assert.equal(buildTerrainStrokes(disconnected,[cell(200,600,45,'steep')]).length,0);
    const sparse = [[{distanceM:0,elevationM:100},{distanceM:100,elevationM:110},{distanceM:900,elevationM:800}]];
    assert.equal(buildTerrainStrokes(sparse,[cell(100,400,80,'steep')]).length,0);
  });
}

// route analysis unified filter
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  

  
  const { routeAnalysisScope } = require('../lib/route-analysis-scope.ts');
  const breaks = { style:'normal', customMinutesPerHour:10, lunchMinutes:0, lunchThresholdMinutes:240 };
  const first = {
    dayId:'day-1', segments:2, routedSegments:2, climbedSegments:2, sampleDerivedSegments:0,
    distanceM:6000, routedDistanceM:6000, knownAscentM:400, knownDescentM:100,
    terrainTimeDistanceM:5500, estimatedMinutes:120, routedEstimateMinutes:120, unresolvedLinks:0,
  };
  const second = {
    dayId:'day-2', segments:3, routedSegments:3, climbedSegments:3, sampleDerivedSegments:1,
    distanceM:12000, routedDistanceM:12000, knownAscentM:800, knownDescentM:250,
    terrainTimeDistanceM:10500, estimatedMinutes:240, routedEstimateMinutes:240, unresolvedLinks:0,
  };
  const full = {
    segments:5, routedSegments:5, unroutedSegments:0, climbedSegments:5, sampleDerivedSegments:1,
    unassignedDaySegments:0, distanceM:18000, routedDistanceM:18000,
    knownAscentM:1200, knownDescentM:350, terrainTimeDistanceM:16000,
    estimatedMinutes:360, routedEstimateMinutes:360,
    dayMetrics:[first,second],
  };

  test('Entire route keeps separate day break calculations and full distance/ascent/descent',()=>{
   const result=routeAnalysisScope(full,null,breaks);
   assert.equal(result.dayId,null);
   assert.equal(result.movingMinutes,360);
   assert.equal(result.breakMinutes,60);
   assert.equal(result.distanceM,18000);
   assert.equal(result.knownAscentM,1200);
   assert.equal(result.knownDescentM,350);
   assert.equal(result.terrainTimeDistanceM,16000);
   assert.equal(result.complete,true);
   assert.deepEqual(result.issues,[]);
  });
  test('Day 1 and Day 2 filter all metrics, moving minutes and breaks',()=>{
   const one=routeAnalysisScope(full,'day-1',breaks);
   const two=routeAnalysisScope(full,'day-2',breaks);
   assert.deepEqual([one.dayId,one.distanceM,one.knownAscentM,one.knownDescentM,one.movingMinutes,one.breakMinutes],['day-1',6000,400,100,120,20]);
   assert.deepEqual([two.dayId,two.distanceM,two.knownAscentM,two.knownDescentM,two.movingMinutes,two.breakMinutes],['day-2',12000,800,250,240,40]);
   assert.equal(one.terrainTimeDistanceM,5500);
   assert.equal(two.sampleDerivedSegments,1);
   assert.equal(one.complete,true);
   assert.equal(two.complete,true);
  });
  test('Rate and lunch are calculated per day even for the entire-route scope',()=>{
   const setting={...breaks,lunchMinutes:35,lunchThresholdMinutes:200};
   assert.equal(routeAnalysisScope(full,null,setting).breakMinutes,95);
   assert.equal(routeAnalysisScope(full,'day-1',setting).breakMinutes,20);
   assert.equal(routeAnalysisScope(full,'day-2',setting).breakMinutes,75);
  });
  test('Warnings and partial timings follow selected day without leaking another day issues',()=>{
   const data={...full,segments:6,routedSegments:5,unroutedSegments:1,climbedSegments:5,unassignedDaySegments:1,
    dayMetrics:[{...first,estimatedMinutes:null,unresolvedLinks:1},{...second,segments:4,routedSegments:3,estimatedMinutes:null}]};
   const one=routeAnalysisScope(data,'day-1',breaks);
   const two=routeAnalysisScope(data,'day-2',breaks);
   assert.equal(one.movingMinutes,120);
   assert.equal(one.complete,false);
   assert.equal(one.unroutedSegments,0);
   assert.equal(one.issues.length,1);
   assert.match(one.issues[0],/cross-day/);
   assert.equal(two.unroutedSegments,1);
   assert.equal(two.issues.some(issue=>/cross-day/.test(issue)),false);
   assert.match(two.issues[0],/straight-line/);
   assert.equal(routeAnalysisScope(data,null,breaks).issues.length,2);
  });
  test('Empty day is unavailable, unknown day safely falls back to full route',()=>{
   const empty={...first,segments:0,routedSegments:0,climbedSegments:0,estimatedMinutes:null,routedEstimateMinutes:0,distanceM:0,knownAscentM:0};
   const data={...full,dayMetrics:[empty,second]};
   const one=routeAnalysisScope(data,'day-1',breaks);
   assert.equal(one.distanceM,0);
   assert.equal(one.movingMinutes,null);
   assert.equal(one.breakMinutes,null);
   assert.equal(one.complete,false);
   assert.equal(routeAnalysisScope(data,'deleted-id',breaks).dayId,null);
   assert.equal(routeAnalysisScope(data,'deleted-id',breaks).distanceM,18000);
  });
}

// route gradient profile redesign
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  const { analyzeTerrain } = require('../lib/route-analysis-insights.ts');
  const { buildTerrainStrokes, terrainStrokeColor } = require('../lib/route-profile-visual.ts');

  

  
  const point = (d,h) => ({distanceM:d,elevationM:h});

  test('200 m gradient windows color the actual elevation path, with day and gap metadata retained',()=>{
    const samples = [point(0,100),point(100,102),point(200,105),point(300,120),point(400,135),point(500,160),point(600,190)];
    const result = analyzeTerrain([samples], ['day-one']);
    const strokes = buildTerrainStrokes([samples],result.cells);
    assert.equal(strokes.length,3);
    assert.deepEqual(strokes.map(s=>s.band),['gentle','steep','steep']);
    assert.ok(strokes.every(s=>s.dayId==='day-one'));
    assert.deepEqual(strokes[1].points.map(x=>x.elevationM),[105,120,135]);
    assert.equal(terrainStrokeColor('steep'),'#dc2626');
    assert.notEqual(terrainStrokeColor('gentle'),terrainStrokeColor('moderate'));
    assert.deepEqual(buildTerrainStrokes([samples],[{...result.cells[0],startM:700,endM:900}]),[]);
  });
}

// route hiking autosave
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const Module = require('node:module');
  const ts = require('typescript');
  const root = path.resolve(testDirectory, '..');

  function compileRouteTiming() {
    const filename = path.join(root, 'lib/route-timing-preferences.ts');
    const result = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename, reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    });
    assert.deepEqual((result.diagnostics || []).map(d => ts.flattenDiagnosticMessageText(d.messageText, ' ')), []);
    const mod = new Module(filename);
    mod.filename = filename;
    mod.paths = Module._nodeModulePaths(path.dirname(filename));
    mod.require = (name) => {
      if (name === './route-metrics') return { DEFAULT_HIKING_PACE_KMH: 4 };
      if (name === './itinerary-timing') return { ITINERARY_DEFAULT_BREAKS: {
        style: 'minimal', customMinutesPerHour: 10, lunchMinutes: 0, lunchThresholdMinutes: 240,
      } };
      return require(name);
    };
    mod._compile(result.outputText, filename);
    return mod.exports;
  }
  const timing = compileRouteTiming();
  const sample = { paceKmh: 4.5, breaks: { style: 'custom', customMinutesPerHour: 20, lunchMinutes: 45, lunchThresholdMinutes: 300 } };

  test('malformed old data falls back safely, while invalid writes are rejected', () => {
    const invalid = [
      { ...sample, paceKmh: 0 },
      { ...sample, paceKmh: 9 },
      { ...sample, paceKmh: '4' },
      { ...sample, paceKmh: NaN },
      { ...sample, breaks: { ...sample.breaks, style: 'extreme' } },
      { ...sample, breaks: { ...sample.breaks, customMinutesPerHour: 900 } },
      { ...sample, breaks: { ...sample.breaks, lunchMinutes: -1 } },
    ];
    for (const data of invalid) {
      assert.throws(() => timing.validateRouteTimingPreferences(data));
      assert.equal(timing.readRouteTimingPreferences({ routeTiming: data }).paceKmh, 4);
    }
    assert.deepEqual(timing.validateRouteTimingPreferences({ ...sample, unknown: 3, breaks: { ...sample.breaks, unknown: true } }), sample);
  });
}

// terrain compact
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  const { notableTerrainFindings } = require('../lib/terrain-gradient-summary.ts');

  const slope = (direction, dayId, startM, endM, gradePct = 12) => ({
    direction, dayId, startM, endM, gradePct, gainM: Math.abs(endM - startM) * Math.abs(gradePct) / 100,
  });

  test('repeated hardest and longest climb is one finding with a combined label', () => {
    const hardest = slope('climb','day-1', 740, 2720, 13.3);
    const longest = { ...hardest };
    const result = notableTerrainFindings(hardest, longest, null);
    assert.equal(result.length, 1);
    assert.equal(result[0].title, 'Hardest & longest steep climb');
    assert.equal(result[0].slope, hardest);
  });

  test('distinct notable climb intervals remain separate, including descent', () => {
    const hardest = slope('climb','one',100,700);
    const longest = slope('climb','one',1100,2200);
    const descent = slope('descent','two',2800,3600, -12);
    const result = notableTerrainFindings(hardest,longest,descent);
    assert.equal(result.length,3);
    assert.deepEqual(result.map(x=>x.title), ['Hardest sustained climb','Longest sustained steep climb','Hardest sustained descent']);
  });

  test('absent slopes do not produce misleading empty placeholder cards', () => {
    assert.deepEqual(notableTerrainFindings(null,null,null), []);
  });
}

// terrain gradient
{
  const require = suiteRequire;
  const test = require('node:test');
  const assert = require('node:assert/strict');

  
  const { analyzeTerrain } = require('../lib/route-analysis-insights.ts');
  const { summarizeGradient } = require('../lib/terrain-gradient-summary.ts');

  const p = (distanceM, elevationM) => ({distanceM, elevationM});

  test('gradient split distinguishes ascent, descent, and near-level terrain', () => {
    const result = summarizeGradient([
      {startM:0,endM:200,gradePct:3,band:'gentle',dayId:'a'},
      {startM:200,endM:400,gradePct:9,band:'moderate',dayId:'a'},
      {startM:400,endM:600,gradePct:15,band:'steep',dayId:'a'},
      {startM:600,endM:800,gradePct:-2,band:'gentle',dayId:'a'},
      {startM:800,endM:1000,gradePct:-9,band:'moderate',dayId:'a'},
      {startM:1000,endM:1200,gradePct:-13,band:'steep',dayId:'a'},
      {startM:1200,endM:1400,gradePct:0.3,band:'gentle',dayId:'a'},
    ]);
    assert.equal(result.analyzedM,1400);
    assert.equal(result.uphill.totalM,600);
    assert.equal(result.downhill.totalM,600);
    assert.equal(result.levelM,200);
    assert.deepEqual([result.uphill.gentleM,result.uphill.moderateM,result.uphill.steepM],[200,200,200]);
    assert.deepEqual([result.downhill.gentleM,result.downhill.moderateM,result.downhill.steepM],[200,200,200]);
  });

  test('longest sustained climb requires >= 500 m at >= 8% without crossing gaps or days', () => {
    const c=(a,b,g,d='one')=>({startM:a,endM:b,gradePct:g,band:g>=12?'steep':'moderate',dayId:d});
    const result=summarizeGradient([c(0,200,9),c(200,400,9),c(400,600,9),
       c(600,800,2),c(800,1000,10),c(1000,1200,10),
       c(1500,1700,10),c(1700,1900,10),c(1900,2100,10),c(2100,2300,10,'two')]);
    assert.equal(result.longestSteepClimb.startM,0);
    assert.equal(result.longestSteepClimb.endM,600);
    assert.equal(result.longestSteepClimb.gainM,54);
    assert.equal(result.longestSteepClimb.dayId,'one');
    assert.equal(summarizeGradient([c(0,200,9),c(200,400,9)]).longestSteepClimb,null);
  });

  test('existing terrain window gap handling is retained', () => {
    const sections=[[p(0,600),p(100,615),p(200,630),p(300,645),p(400,660),p(500,675),p(600,690)],
      [p(1800,700),p(2600,900)]];
    const existing=analyzeTerrain(sections,['a','b']);
    assert.equal(existing.analyzedDistanceM,600);
    assert.equal(summarizeGradient(existing.cells).analyzedM,600);
    assert.equal(summarizeGradient(existing.cells).longestSteepClimb.endM,600);
  });
}
