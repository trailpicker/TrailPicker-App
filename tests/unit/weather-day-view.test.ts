import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {parseEngineForecast,engineWeather} from '../../lib/weather/engine';
import {forecastDays,defaultForecastDate,selectedForecastDate,forecastSlots,temperatureSegments,dayCoverage,precipitationBars,precipitationChartState,precipitationScaleMax,precipitationBarHeight,forecastLocationLabels,formatForecastHour,chartLabelSlots} from '../../lib/weather/day-view';
const raw=JSON.parse(readFileSync(new URL('../fixtures/weather/engine-v1.json',import.meta.url),'utf8'));
const q={lat:49.75,lng:-123.05,zone:'UTC',date:''};
const alerts={status:'ok' as const,checked:'2026-11-28T04:55:04.605Z',items:[]};
const data=engineWeather(parseEngineForecast(raw,q),q,alerts);
const days=forecastDays(data.daily);
test('all forecast dates retained in order, including unavailable tail',()=>{
  assert.deepEqual(forecastDays([...days].reverse()),days);
  assert.equal(days.at(-1)?.samples,0);
  assert.equal(dayCoverage(days.at(-1)!,true),'unavailable');
  assert.equal(dayCoverage(days[0],true),'partial');
  assert.equal(dayCoverage(days[1],true),'available');
});
test('first forecastable trip day is default, explicit day selection is preserved',()=>{
  assert.equal(defaultForecastDate(days,'2026-12-01','2026-12-03'),'2026-12-01');
  assert.equal(defaultForecastDate(days,'2027-01-01'),days[0].date);
  assert.equal(selectedForecastDate(days,'2026-12-08','2026-12-01'),'2026-12-08');
  assert.equal(selectedForecastDate(days,'2027-01-01','2026-12-01'),'2026-12-01');
});
test('partial day retains unavailable hour slots without fabricating fields',()=>{
  const slots=forecastSlots('2026-12-07','UTC',data.hourly,data.expectedTemperatureTimes,true);
  assert.equal(slots.length,24); assert.equal(slots.filter(s=>s.sample).length,13);
  assert.equal(slots.at(-1)?.sample,null);
  const segments=temperatureSegments(slots,v=>v,true);
  assert.equal(segments.flat().length,13);
  assert.equal(segments[0][0].value,slots[0].sample!.temperature);
});
test('missing hours break the temperature line and Fahrenheit conversion is honored',()=>{
  const slots=forecastSlots('2026-12-01','UTC',data.hourly,data.expectedTemperatureTimes,true);
  slots[4]={...slots[4],sample:null};
  const segments=temperatureSegments(slots,v=>v*9/5+32,true);
  assert.equal(segments.length,2);
  assert.equal(segments[0].length,4);
  assert.equal(segments[0][0].value,slots[0].sample!.temperature!*9/5+32);
  assert.equal(segments.flat().length,23);
});
test('published-only fallback does not create extra hourly slots',()=>{
  const source=data.hourly.slice(0,3);
  const slots=forecastSlots(days[0].date,'UTC',[source[0],source[2]],data.expectedTemperatureTimes,false);
  assert.equal(slots.length,2);
  assert.equal(temperatureSegments(slots,v=>v,false).length,1);
  assert.equal(temperatureSegments(slots,v=>v,true).length,2);
});
test('local-date boundaries are used instead of UTC dates',()=>{
  const slots=forecastSlots('2026-11-27','Etc/GMT+8',data.hourly,data.expectedTemperatureTimes,true);
  assert.equal(slots.length,3); // 05:00–07:00 UTC correspond to Nov 27, 21:00–23:00 PST in this fixture.
  assert.equal(slots[0].time.slice(0,10),'2026-11-28');
});

test('precipitation bars retain true zero, positive amounts and missing data separately',()=>{
  const slots=forecastSlots('2026-12-01','UTC',data.hourly,data.expectedTemperatureTimes,true).slice(0,4);
  slots[0]={...slots[0],sample:{...slots[0].sample!,precipMm:0}};
  slots[1]={...slots[1],sample:{...slots[1].sample!,precipMm:0.04}};
  slots[2]={...slots[2],sample:null};
  slots[3]={...slots[3],sample:{...slots[3].sample!,precipMm:-1}};
  assert.deepEqual(precipitationBars(slots).map(b=>b.value),[0,0.04,null,null]);
  assert.deepEqual(precipitationBars(slots).map(b=>b.time),slots.map(s=>s.time));
});
test('chart labels sample real times, retain endpoints and do not duplicate labels',()=>{
  const slots=forecastSlots('2026-12-01','UTC',data.hourly,data.expectedTemperatureTimes,true);
  const labels=chartLabelSlots(slots,5);
  assert.equal(labels.length,5);
  assert.equal(labels[0],slots[0]);assert.equal(labels.at(-1),slots.at(-1));
  assert.equal(new Set(labels.map(s=>s.time)).size,5);
  assert.deepEqual(chartLabelSlots(slots.slice(0,2),9),slots.slice(0,2));
  assert.deepEqual(chartLabelSlots([],5),[]);
});

 test('complete dry day collapses precipitation chart, but wet and partial days retain it',()=>{
   const dry=[{value:0},{value:0}];
   assert.deepEqual(precipitationChartState(dry,true),{maxPrecip:0,hasPrecip:true,showPrecip:false});
   assert.equal(precipitationChartState(dry,false).showPrecip,true);
   assert.equal(precipitationChartState([{value:0},{value:null}],true).showPrecip,true);
   assert.deepEqual(precipitationChartState([{value:0},{value:0.04}],true),{maxPrecip:0.04,hasPrecip:true,showPrecip:true});
   assert.deepEqual(precipitationChartState([{value:null}],false),{maxPrecip:0,hasPrecip:false,showPrecip:false});
   assert.equal(precipitationChartState([],true).hasPrecip,false);
 });
 test('hour labels use consistent compact local time without hiding nonzero minutes',()=>{
   assert.equal(formatForecastHour('2026-11-28T00:00:00Z','UTC'),'12 AM');
   assert.equal(formatForecastHour('2026-11-28T13:00:00Z','UTC'),'1 PM');
   assert.equal(formatForecastHour('2026-11-28T13:00:00Z','Etc/GMT+8'),'5 AM');
   assert.equal(formatForecastHour('2026-11-28T00:00:00Z','Asia/Kolkata'),'5:30 AM');
 });


test('precipitation uses a common forecast-wide scale with a one millimetre floor',()=>{
  const trace=[{precipMm:0.04},{precipMm:0.08}];
  const wet=[{precipMm:0.7},{precipMm:2.3}];
  const scale=precipitationScaleMax([...trace,...wet]);
  assert.equal(scale,3);
  assert.equal(precipitationScaleMax(trace),1);
  assert.equal(precipitationScaleMax([{precipMm:null},{precipMm:NaN},{precipMm:-2},{}]),1);
  assert.equal(precipitationScaleMax([]),1);
  assert.equal(precipitationBarHeight(0,scale,35),0);
  assert.ok(Math.abs(precipitationBarHeight(0.7,scale,35)/precipitationBarHeight(0.1,scale,35)-7)<1e-10);
  assert.ok(precipitationBarHeight(2.3,scale,35)<35);
  const fixtureScale=precipitationScaleMax(data.hourly);
  assert.ok(data.hourly.every(hour=>hour.precipMm==null||hour.precipMm<=fixtureScale));
});

test('forecast labels shorten addresses without modifying waypoint names',()=>{
  const points=[{id:'hut',name:'Kees and Claire Hut, Russet Lake Trail, British Columbia, Canada'}, {id:'trail',name:'Parking Lot'}, {id:'coords',name:'49.2, -123.4'}];
  const labels=forecastLocationLabels(points);
  assert.equal(labels.get('hut'),'Kees and Claire Hut, British Columbia');
  assert.equal(labels.get('trail'),'Parking Lot');
  assert.equal(labels.get('coords'),'49.2, -123.4');
  assert.equal(points[0].name,'Kees and Claire Hut, Russet Lake Trail, British Columbia, Canada');
});

test('duplicate forecast names retain distinguishing context and unique labels',()=>{
  const labels=forecastLocationLabels([{id:'a',name:'Parking Lot, North Trail'},{id:'b',name:'Parking Lot, South Trail'},{id:'c',name:'Camp'},{id:'d',name:'Camp'},{id:'e',name:'Camp (1)'},{id:'f',name:'Camp (2)'}]);
  assert.equal(labels.get('a'),'Parking Lot, North Trail');
  assert.equal(labels.get('b'),'Parking Lot, South Trail');
  assert.equal(new Set(labels.values()).size,6);
});


test('every positive trace has the same visible marker at every scale; zero remains dry',()=>{
  for(const scale of [1,3,20,100]) {
    for(const value of [0.000001,0.001,0.05,0.099999]) assert.equal(precipitationBarHeight(value,scale,35),2);
    assert.equal(precipitationBarHeight(0,scale,35),0);
    assert.equal(precipitationBarHeight(0.1,scale,35),0.1/scale*35);
  }
  assert.equal(precipitationBarHeight(NaN,1,35),0);
  assert.equal(precipitationBarHeight(-0.01,1,35),0);
});

test('Overview and Weather use identical trip labels even with duplicate waypoints',()=>{
  const name="Kees and Claire Hut, Russet Lake Trail, Area C (Pemberton Valley/Mount Currie/D'Arcy), Squamish-Lillooet Regional District, British Columbia, Canada";
  const labels=forecastLocationLabels([{id:'waypoint',name},{id:'trip-location',name}]);
  assert.equal(labels.get('trip-location'),'Kees and Claire Hut, British Columbia');
  assert.equal(labels.get('waypoint'),'Kees and Claire Hut, British Columbia (2)');
  assert.equal(forecastLocationLabels([{id:'trip-location',name,destinationId:'catalog'}]).get('trip-location'),name);
});
