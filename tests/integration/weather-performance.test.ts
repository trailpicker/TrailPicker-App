import assert from "node:assert/strict";
import { test } from "node:test";
import { WeatherCache, limited, mapWeather } from "../../lib/weather/cache";
import { loadWaypointWeather } from "../../lib/weather/client-cache";
import { getWeather, weatherMetrics } from "../../lib/weather/service";
import { mergeWeather, needsTemperatureRange, rangeLabel } from "../../lib/weather/merge";
import { allTemperatureTimes, MODELS, summarizeModel, type ModelHour } from "../../lib/weather/model-forecast";
import { modelTimes } from "../../lib/weather/core";
const tick = () => new Promise<void>(r => setImmediate(r));
const run = "2026-11-27T00:00:00.000Z";
const now = Date.parse("2026-11-27T12:00:00Z");
const start = Date.parse(run);
const stamp = (h: number) => new Date(start + h * 3600000).toISOString();
// Fixed winter-Pacific fixture: BC changed its time-zone rules in 2026.
const point = { lat:50.12, lng:-122.95, date:"2026-11-28", zone:"America/Los_Angeles" };

test("one cancelled server subscriber does not abort a shared fetch; last subscriber does", async () => {
  const cache = new WeatherCache();
  const a = new AbortController(), b = new AbortController();
  let finish!: (v: number) => void, signal!: AbortSignal, calls = 0;
  const load = (s: AbortSignal) => { calls++; signal=s; return new Promise<number>(r=>{finish=r;}); };
  const first = cache.get("a", 100,0,load,a.signal);
  const second = cache.get("a", 100,0,load,b.signal);
  await tick(); a.abort(); await assert.rejects(first); assert.equal(signal.aborted,false);
  finish(4); assert.equal((await second).value,4); assert.equal(calls,1);
  const c = new AbortController(); const third = cache.get("b",100,0,load,c.signal);
  await tick(); c.abort(); await assert.rejects(third); assert.equal(signal.aborted,true); finish(9);
  assert.equal((await cache.get("b",100,0,async()=>7)).value,7);
});

test("background refinement leaves two interactive slots and cancelled queued jobs never run", async () => {
  let active=0, peak=0, bgStarted=0;
  const releases: (()=>void)[] = [];
  const bg = Array.from({length:6},()=>limited(async()=>{
    bgStarted++; active++; peak=Math.max(peak,active);
    await new Promise<void>(r=>releases.push(r)); active--;
  },undefined,2));
  await tick(); assert.equal(bgStarted,4);
  const cancel = new AbortController(); let ran=false;
  const fg1=limited(async()=>{active++;peak=Math.max(peak,active);await new Promise<void>(r=>releases.push(r));active--;},undefined,0);
  const fg2=limited(async()=>{active++;peak=Math.max(peak,active);await new Promise<void>(r=>releases.push(r));active--;},undefined,0);
  await tick(); const queued=limited(async()=>{ran=true;},cancel.signal,0); cancel.abort(); await assert.rejects(queued);
  assert.equal(peak,6); assert.equal(ran,false);
  releases.splice(0).forEach(r=>r()); await tick(); releases.splice(0).forEach(r=>r());
  await Promise.all([...bg,fg1,fg2]); assert.equal(active,0); assert.equal(bgStarted,6);
});

test("continuous worker pool starts a new timestamp before a slow one completes", async()=>{
  const started:number[]=[]; let release!:()=>void;
  const task=mapWeather([0,1,2,3],2,async v=>{started.push(v);if(v===0)await new Promise<void>(r=>release=r);return v;});
  await tick(); assert.deepEqual(started,[0,1,2,3]);release();assert.deepEqual(await task,[0,1,2,3]);
});

test("capabilities parse native minute steps, deduplicate times and retain available runs",()=>{
  const s=modelTimes(`<Dimension name="time">${stamp(0)}/${stamp(1)}/PT30M,${stamp(1)}</Dimension><Dimension name="reference_time" default="${stamp(6)}">${stamp(0)}/${stamp(6)}/PT6H</Dimension>`);
  assert.equal(s.times.length,3);assert.deepEqual(s.runs,[stamp(0),stamp(6)]);
});

test("native coverage distinguishes sampled extrema, full published steps and remaining-day ranges",()=>{
  const times=Array.from({length:25},(_,i)=>stamp(i+20));
  const published=allTemperatureTimes([{model:MODELS[0],run,times}],"America/Los_Angeles","2026-11-28",now);
  assert.equal(published.length,13);
  const samples=published.map((time,i):ModelHour=>({time,temperature:i===4?-13:4,wind:null,gust:null,pop:null,model:"HRDPS",resolutionKm:2.5,run,condition:"Model sample",sampled:true}));
  const sparse=summarizeModel([samples[0]],point.zone,published,now)[0];
  const complete=summarizeModel(samples,point.zone,published,now)[0];
  assert.equal(sparse.temperatureCoverage?.received,1);assert.match(rangeLabel(sparse),/Sampled range/);
  assert.equal(complete.low,-13);assert.equal(complete.temperatureCoverage?.received,published.length);assert.match(rangeLabel(complete),/Model range/);
  const today=summarizeModel([{...samples[0],time:stamp(12)}],point.zone,[stamp(12)],now)[0];assert.match(rangeLabel(today),/Remaining-day range/);
});

test("ECCC range uses only temperature, skips unavailable layer times, shares verified fields and preserves full extrema in detail",async t=>{
  t.mock.method(Date,"now",()=>now);
  const fetched:URL[]=[];
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL)=>{
    const u=new URL(String(input));fetched.push(u);
    if(u.href.includes("weather-alerts"))return Response.json({features:[]});
    if(u.searchParams.get("REQUEST")==="GetCapabilities"){
      const layer=u.searchParams.get("layer")||"";
      // Gusts are available at a single native time; wind runs are aligned.
      const times=/WGE|WindGust/.test(layer)?stamp(36):`${stamp(12)}/${stamp(47)}/PT1H`;
      return new Response(`<Dimension name="time">${times}</Dimension><Dimension name="reference_time" default="${run}"/>`);
    }
    const layer=u.searchParams.get("LAYERS")||"",time=u.searchParams.get("TIME")!;
    const value=/AirTemp|_TT$/.test(layer)?(Date.parse(time)===Date.parse(stamp(33))?-17:4):10;
    return Response.json({features:[{properties:{value,time,dim_reference_time:u.searchParams.get("DIM_REFERENCE_TIME")}}]});
  });
  const summaryMetrics=weatherMetrics();const summary=await getWeather(point,{summary:true,metrics:summaryMetrics});
  assert.ok(needsTemperatureRange(summary));assert.ok(summaryMetrics.skipped>0);assert.equal(summary.daily[0].temperatureCoverage?.expected,16);
  const summaryFields=fetched.filter(u=>u.searchParams.get("REQUEST")==="GetFeatureInfo");
  assert.ok(summaryFields.filter(u=>/WGE|WindGust/.test(u.searchParams.get("LAYERS")||"")).length<=1);
  const before=fetched.length;const range=await getWeather(point,{range:true});
  const rangeFields=fetched.slice(before).filter(u=>u.searchParams.get("REQUEST")==="GetFeatureInfo");
  assert.ok(rangeFields.every(u=>/AirTemp|_TT$/.test(u.searchParams.get("LAYERS")||"")));
  assert.equal(rangeFields.length,range.expectedTemperatureTimes.length-summary.temperatureSamples.length);
  assert.equal(needsTemperatureRange(range),false);assert.equal(range.daily[0].low,-17);
  const merged=mergeWeather(summary,range);assert.equal(merged.sampleDensity,"summary");assert.equal(merged.daily[0].low,-17);assert.equal(needsTemperatureRange(merged),false);
  assert.ok(merged.hourly.some(h=>h.wind===36));assert.equal(merged.assessment.level,"High");
  const detail=await getWeather(point);const final=mergeWeather(merged,detail);
  assert.equal(final.sampleDensity,"detail");assert.equal(final.daily[0].low,-17);assert.equal(needsTemperatureRange(final),false);
  assert.equal(mergeWeather(final,{...range,modelRunKey:"new run"}),final);
  assert.equal(mergeWeather(final,{...range,query:{...range.query,lat:51}}),final);
});

test("browser request subscriptions cancel only when the last consumer leaves",async t=>{
  let signal!:AbortSignal,finish!:()=>void,calls=0;
  t.mock.method(globalThis,"fetch",async(_input:RequestInfo|URL,init?:RequestInit)=>{
    calls++;signal=init!.signal!;await new Promise<void>((resolve,reject)=>{finish=resolve;signal.addEventListener("abort",()=>reject(signal.reason),{once:true});});
    return Response.json({generated:run,hourly:[]});
  });
  const a=new AbortController(),b=new AbortController();const url="/api/weather?lat=50&lng=-120&view=range";
  const first=loadWaypointWeather(url,false,a.signal),second=loadWaypointWeather(url,false,b.signal);
  await tick();a.abort();await assert.rejects(first);assert.equal(signal.aborted,false);finish();await second;assert.equal(calls,1);
  const c=new AbortController();const third=loadWaypointWeather(url,true,c.signal);await tick();c.abort();await assert.rejects(third);assert.equal(signal.aborted,true);
});

test("a failed model payload is not cached as a valid temperature and retry bypasses the raw fetch cache",async t=>{
  t.mock.method(Date,"now",()=>now);
  const query={...point,lat:50.2};let broken=true;const retries:RequestInit[]=[];
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL,init?:RequestInit)=>{
    const u=new URL(String(input));
    if(u.href.includes("weather-alerts"))return Response.json({features:[]});
    if(u.searchParams.get("REQUEST")==="GetCapabilities")return new Response(`<Dimension name="time">${stamp(12)}/${stamp(47)}/PT1H</Dimension><Dimension name="reference_time" default="${run}"/>`);
    const time=u.searchParams.get("TIME")!,layer=u.searchParams.get("LAYERS")!;
    if(layer===MODELS[0].temperature&&Date.parse(time)===Date.parse(stamp(32))) {
      retries.push(init!);
      if(broken)return Response.json({features:[{properties:{value:9,time,dim_reference_time:stamp(6)}}]});
    }
    if(broken && Date.parse(time)===Date.parse(stamp(32)))return Response.json({features:[]});
    return Response.json({features:[{properties:{value:9,time,dim_reference_time:u.searchParams.get("DIM_REFERENCE_TIME")}}]});
  });
  const partial=await getWeather(query,{range:true});assert.equal(needsTemperatureRange(partial),true);
  broken=false;const retried=await getWeather(query,{range:true});assert.equal(needsTemperatureRange(retried),false);
  assert.equal(retries.length,2);assert.equal(retries[1].cache,"no-store");
});

test("abandoning a waypoint stops further scheduled upstream requests and allows a clean retry",async t=>{
  t.mock.method(Date,"now",()=>now);
  const query={...point,lat:50.3};const controller=new AbortController();let count=0,slow=true;
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL,init?:RequestInit)=>{
    const u=new URL(String(input));
    if(u.href.includes("weather-alerts"))return Response.json({features:[]});
    if(u.searchParams.get("REQUEST")==="GetCapabilities")return new Response(`<Dimension name="time">${stamp(12)}/${stamp(47)}/PT1H</Dimension><Dimension name="reference_time" default="${run}"/>`);
    count++;
    if(slow)await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(resolve,1000);const abort=()=>{clearTimeout(timer);reject(init?.signal?.reason);};
      init?.signal?.addEventListener("abort",abort,{once:true});if(init?.signal?.aborted)abort();
      if(count===1)setImmediate(()=>controller.abort());
    });
    return Response.json({features:[{properties:{value:5,time:u.searchParams.get("TIME"),dim_reference_time:u.searchParams.get("DIM_REFERENCE_TIME")}}]});
  });
  await assert.rejects(getWeather(query,{range:true,signal:controller.signal}));
  const stopped=count;await tick();assert.equal(count,stopped);assert.ok(stopped<=4);
  slow=false;const fresh=await getWeather(query,{range:true});assert.equal(needsTemperatureRange(fresh),false);
});

