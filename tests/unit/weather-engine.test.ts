import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {parseEngineForecast,engineWeather,fetchEngine} from '../../lib/weather/engine';
import {forecastSlots,formatForecastHour} from '../../lib/weather/day-view';
import {mergeWeather,needsTemperatureRange} from '../../lib/weather/merge';
const raw=JSON.parse(readFileSync(new URL('../fixtures/weather/engine-v1.json',import.meta.url),'utf8'));
const q={lat:49.75,lng:-123.05,zone:'UTC',date:''};
const alerts={status:'ok' as const,checked:'2026-11-28T04:55:04.605Z',items:[]};
test('actual engine output: coverage, units, missing slots and model transitions',()=>{
  const f=parseEngineForecast(raw,q), result=engineWeather(f,q,alerts);
  assert.equal(f.available.length,224); assert.equal(f.expected.length,240);
  assert.equal(result.hourly[0].precipMm,0); assert.equal(result.hourly[0].pop,null);
  assert.equal(result.hourly[0].wind,0.799); assert.equal(result.hourly[0].humidity,97.598);
  assert.deepEqual(result.engineTransitions.map(t=>[t.from,t.to]),[['HRDPS','RDPS'],['RDPS','GDPS']]);
  assert.equal(result.hourly.filter(h=>h.estimatedFields?.includes('precip_mm')).length,150);
  assert.equal(result.daily.find(d=>d.date==='2026-12-01')?.precipMm,21.102);
  assert.equal(result.daily.at(-1)?.precipMm,null); assert.equal(result.daily.at(-1)?.complete,false);
  assert.equal(result.assessment.completeness.status,'incomplete');
  assert.equal(needsTemperatureRange(result),false);
  assert.equal(mergeWeather(result,result).daily.at(-1)?.precipMm,null);
});
test('date filtering uses target timezone and preserves partial daily coverage',()=>{
  const f=parseEngineForecast(raw,q);
  const result=engineWeather(f,{...q,date:'2026-12-07'},alerts);
  assert.equal(result.hourly.length,13); assert.equal(result.requestedSamples,24); assert.equal(result.daily[0].complete,false);
  assert.equal(engineWeather(f,{...q,date:'2027-01-01'},alerts).forecastStale,true);
});
test('reject malformed responses rather than fabricating data',()=>{
  for(const change of [(r:typeof raw)=>{r.schema_version='2';},(r:typeof raw)=>{r.location.lat=0;},(r:typeof raw)=>{r.hourly[0].wind_kmh='0';},(r:typeof raw)=>{r.hourly[1].valid_time=r.hourly[0].valid_time;},(r:typeof raw)=>{r.coverage.available_hours=0;}]){
    const r=structuredClone(raw);change(r);assert.throws(()=>parseEngineForecast(r,q));
  }
});
test('authenticated fetch shares one full forecast across date and view requests',async()=>{
  const oldFetch=globalThis.fetch, oldUrl=process.env.WEATHER_ENGINE_URL, oldKey=process.env.WEATHER_ENGINE_API_KEY;
  process.env.WEATHER_ENGINE_URL='http://127.0.0.1:6061';process.env.WEATHER_ENGINE_API_KEY='x'.repeat(48);
  let calls=0;
  globalThis.fetch=async(input,init)=>{calls++;const u=new URL(String(input));assert.equal(u.pathname,'/v1/forecast');assert.equal(u.searchParams.get('hours'),'240');assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer '+'x'.repeat(48));return Response.json(raw);};
  try {const [a,b]=await Promise.all([fetchEngine(q),fetchEngine({...q,date:'2026-12-01'})]);assert.equal(a,b);assert.equal(calls,1);}
  finally {globalThis.fetch=oldFetch;if(oldUrl===undefined)delete process.env.WEATHER_ENGINE_URL;else process.env.WEATHER_ENGINE_URL=oldUrl;if(oldKey===undefined)delete process.env.WEATHER_ENGINE_API_KEY;else process.env.WEATHER_ENGINE_API_KEY=oldKey;}
});
test('Vancouver local-midnight aggregation from engine products, not UTC dates',()=>{
  // These two fixtures are computed by Weather Engine daily_rows from the
  // same archived hourly samples, using UTC-08 and UTC-07 respectively.
  const verify=(zone:string,permanentDaylight:boolean)=>{
    const local=structuredClone(raw);
    local.location.timezone=zone;
    const offset=permanentDaylight?7:8;
    for(const row of local.hourly) row.local_time=new Date(Date.parse(row.valid_time)-offset*3600000).toISOString().replace('Z',`-0${offset}:00`);
    const fixture=permanentDaylight?'engine-v1-vancouver-utc7-daily.json':'engine-v1-vancouver-daily.json';
    local.daily=JSON.parse(readFileSync(new URL(`../fixtures/weather/${fixture}`,import.meta.url),'utf8'));
    const localQ={...q,zone};
    const forecast=parseEngineForecast(local,localQ);
    const result=engineWeather(forecast,{...localQ,date:'2026-11-27'},alerts);
    assert.equal(result.hourly.length,permanentDaylight?2:3);
    assert.equal(result.daily[0].date,'2026-11-27');
    assert.equal(result.daily[0].complete,false);
    assert.equal(result.daily[0].precipCoveredHours,permanentDaylight?3:4);
  };
  // Check both independently, even on runtimes with an older IANA database.
  verify('Etc/GMT+8',false);
  verify('Etc/GMT+7',true);
  // Check real Vancouver using the timezone data available to this runtime.
  const atSeven=new Intl.DateTimeFormat('en-US',{timeZone:'America/Vancouver',hour:'2-digit',hourCycle:'h23'}).format(new Date('2026-11-28T07:00:00Z'));
  assert.ok(atSeven==='00'||atSeven==='23',`Unexpected Vancouver winter offset: ${atSeven}`);
  verify('America/Vancouver',atSeven==='00');
});
test('failed engine and invalid URL reject without public HTTP fallback',async()=>{
  const originalFetch=globalThis.fetch, originalURL=process.env.WEATHER_ENGINE_URL, originalKey=process.env.WEATHER_ENGINE_API_KEY;
  process.env.WEATHER_ENGINE_API_KEY='x'.repeat(48);
  process.env.WEATHER_ENGINE_URL='http://127.0.0.1:6061';
  let calls=0;
  globalThis.fetch=async()=>{calls++;return new Response(null,{status:503});};
  try{
    await assert.rejects(fetchEngine({...q,lat:50}),/503/);
    assert.equal(calls,1);
    process.env.WEATHER_ENGINE_URL='http://example.com';
    await assert.rejects(fetchEngine(q),/HTTPS/);
    assert.equal(calls,1);
  }finally{globalThis.fetch=originalFetch;if(originalURL===undefined)delete process.env.WEATHER_ENGINE_URL;else process.env.WEATHER_ENGINE_URL=originalURL;if(originalKey===undefined)delete process.env.WEATHER_ENGINE_API_KEY;else process.env.WEATHER_ENGINE_API_KEY=originalKey;}
});
test('existing weather service calls engine and official alerts, not WMS, for configured provider',async()=>{
  const {getWeather}=await import('../../lib/weather/service');
  const oldFetch=globalThis.fetch, oldUrl=process.env.WEATHER_ENGINE_URL, oldKey=process.env.WEATHER_ENGINE_API_KEY;
  process.env.WEATHER_ENGINE_URL='http://127.0.0.1:6061';process.env.WEATHER_ENGINE_API_KEY='x'.repeat(48);
  const query={...q,lat:49.76};const fixture=structuredClone(raw);fixture.location.lat=query.lat;
  const urls:string[]=[];
  globalThis.fetch=async(input)=>{
    const u=new URL(String(input));urls.push(u.href);
    if(u.hostname==='127.0.0.1')return Response.json(fixture);
    if(u.hostname==='api.weather.gc.ca' && u.pathname.includes('weather-alerts'))return Response.json({features:[],links:[]});
    throw Error('Unexpected forecast provider');
  };
  try{
    const result=await getWeather(query,{summary:true});
    assert.equal(result.provider,'engine');assert.equal(result.alerts.status,'ok');assert.equal(result.hourly.length,224);
    assert.equal(urls.length,2);assert.ok(urls.some(u=>u.includes('/v1/forecast')));assert.ok(urls.some(u=>u.includes('weather-alerts')));
    const date=await getWeather({...query,date:'2026-12-01'},{range:true});assert.equal(date.hourly.length,24);assert.equal(urls.length,2);
  }finally{globalThis.fetch=oldFetch;if(oldUrl===undefined)delete process.env.WEATHER_ENGINE_URL;else process.env.WEATHER_ENGINE_URL=oldUrl;if(oldKey===undefined)delete process.env.WEATHER_ENGINE_API_KEY;else process.env.WEATHER_ENGINE_API_KEY=oldKey;}
});



test('engine civil dates remain authoritative when runtime timezone rules disagree',()=>{
  const local=structuredClone(raw);
  local.location.timezone='Etc/GMT+7'; // Runtime UTC-7; engine uses UTC-8 in this synthetic mismatch.
  local.daily=JSON.parse(readFileSync(new URL('../fixtures/weather/engine-v1-vancouver-daily.json',import.meta.url),'utf8'));
  for(const row of local.hourly) row.local_time=new Date(Date.parse(row.valid_time)-8*3600000).toISOString().replace('Z','-08:00');
  const query={...q,zone:local.location.timezone,date:'2026-11-27'};
  const f=parseEngineForecast(local,query);
  const result=engineWeather(f,query,alerts);
  assert.equal(result.hourly.length,3);
  const slots=forecastSlots(query.date,query.zone,result.hourly,result.expectedTemperatureTimes,true,result.engineLocalTimes);
  assert.equal(slots.length,3);
  assert.equal(formatForecastHour(slots[2].time,query.zone,slots[2].localTime),'11 PM');
  const bad=structuredClone(local); bad.hourly[0].local_time=bad.hourly[1].local_time;
  assert.throws(()=>parseEngineForecast(bad,query));
  local.daily[0].available_samples++;
  assert.throws(()=>parseEngineForecast(local,query));
});
