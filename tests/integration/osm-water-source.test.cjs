const {test}=require('node:test');const assert=require('node:assert/strict');const {loadSource}=require('../helpers/load-source.cjs');
const request=(body)=>new Request('https://trailpicker.test/api/water-source',{method:'POST',body:JSON.stringify(body)});
const input={buildId:'owned',point:[49,-123]};
function api({access=true,limited=false,unavailable=false,budgetReason}={}){const calls=[];class RequestBudgetError extends Error{constructor(status,reason){super();this.status=status;this.reason=reason;this.databaseCode=reason==='database'?'P2021':undefined;}}const {POST}=loadSource('app/api/water-source/route.ts',{'@/lib/build-access':{requireBuildAccess:async id=>{calls.push(['access',id]);if(!access)throw Error();return {userId:'owner'};}},'@/lib/request-budget':{RequestBudgetError,anonymousCaller:()=> 'guest',enforceRequestBudget:async(...args)=>{calls.push(args);if(limited)throw new RequestBudgetError(429);if(budgetReason)throw new RequestBudgetError(503,budgetReason);}},'@/lib/geo-water-server':{GeoLookupUnavailable:loadSource('lib/geo-water-server.ts').GeoLookupUnavailable,lookupGeoWaterSource:async(...args)=>{calls.push(['lookup',...args]);if(unavailable)throw Error();return {match:null,reason:'no_nearby_source'};}}});return {POST,calls};}
test('lookup endpoint validates request before authorization or upstream work',async()=>{const {POST,calls}=api();for(const body of [null,{}, {...input,point:[100,0]},{...input,preferred:{type:'way',id:'1;node(2)'}}])assert.equal((await POST(request(body))).status,400);assert.equal((await POST(request({...input,padding:'a'.repeat(3000)}))).status,413);assert.deepEqual(calls,[]);});
test('access and per-source request budget checked before lookup',async()=>{const h=api();const r=await h.POST(request({...input,preferred:{type:'way',id:12}}));assert.equal(r.status,200);const body=await r.json();assert.equal(body.match,null);assert.ok(body.timings.totalMs>=0);assert.ok(body.timings.accessMs>=0);assert.ok(body.timings.budgetMs>=0);assert.deepEqual(h.calls.slice(0,2),[['access','owned'],['water-source','user:owner']]);assert.deepEqual(h.calls[2].slice(0,3),['lookup',[49,-123],{type:'way',id:12}]);});
test('unauthorized and limited callers do not reach provider',async()=>{const a=api({access:false});assert.equal((await a.POST(request(input))).status,403);assert.equal(a.calls.length,1);const b=api({limited:true});const r=await b.POST(request(input));assert.equal(r.status,429);assert.equal(r.headers.get('retry-after'),'60');assert.equal(b.calls.length,2);});
test('provider failure returns retryable error without fabricated classification',async()=>{const a=api({unavailable:true});assert.equal((await a.POST(request(input))).status,503);});
test('budget diagnostics distinguish missing configuration and database errors without upstream calls',async()=>{
  for(const [reason,code] of [['missing-secret','BUDGET_MISSING_SECRET'],['database','BUDGET_DATABASE_ERROR']]){
    const {POST,calls}=api({budgetReason:reason});const r=await POST(request(input));assert.equal(r.status,503);const body=await r.json();assert.equal(body.code,code);assert.equal(body.stage,'budget');assert.equal(body.databaseCode,reason==='database'?'P2021':undefined);assert.equal(calls.length,2);
  }
});
test('real budget class identifies missing secret and sanitizes database errors',async()=>{
  const old=process.env.AUTH_SECRET;try{
    delete process.env.AUTH_SECRET;
    const {enforceRequestBudget}=loadSource('lib/request-budget.ts',{'@/lib/prisma':{prisma:{$transaction:async()=>{throw Object.assign(Error('secret db details'),{code:'P2021'});}}}});
    await assert.rejects(enforceRequestBudget('water-source','guest'),e=>e.status===503&&e.reason==='missing-secret');
    process.env.AUTH_SECRET='test-only';await assert.rejects(enforceRequestBudget('water-source','guest'),e=>e.reason==='database'&&e.databaseCode==='P2021'&&!e.message.includes('secret db details'));
  }finally{if(old===undefined)delete process.env.AUTH_SECRET;else process.env.AUTH_SECRET=old;}
});
test('real Geo Engine errors surface precise safe JSON diagnostics through the API',async()=>{
  const original=global.fetch,old=process.env.GEO_ENGINE_URL;
  process.env.GEO_ENGINE_URL='http://127.0.0.1:6070';
  try{
    const scenarios=[
      [()=>new Response('private upstream response',{status:504}),'GEO_HTTP_ERROR',{upstreamStatus:504}],
      [()=>{throw Error('private connection info')},'GEO_CONNECTION_FAILED',{}],
      [()=>new Response(JSON.stringify({code:'DATASET_NOT_READY'}),{status:503}),'GEO_DATASET_NOT_READY',{}],
      [()=>new Response(JSON.stringify({code:'INDEX_UNAVAILABLE'}),{status:503}),'GEO_INDEX_UNAVAILABLE',{}],
      [()=>new Response('private HTML'),'GEO_INVALID_RESPONSE',{}],
      [()=>new Response('{}'),'GEO_INCOMPATIBLE_DATASET',{}],
      [()=>new Response('x',{headers:{'content-length':'1000001'}}),'GEO_RESPONSE_TOO_LARGE',{}],
      [()=>new Response('private authorization',{status:401}),'GEO_AUTH_FAILED',{}],
    ];
    for(const [fetch,code,extra] of scenarios){
      global.fetch=async()=>fetch();
      const {POST}=loadSource('app/api/water-source/route.ts',{'@/lib/build-access':{requireBuildAccess:async()=>({userId:'owner'})},'@/lib/request-budget':{enforceRequestBudget:async()=>{},anonymousCaller:()=> 'guest',RequestBudgetError:class extends Error{}}});
      const r=await POST(request(input));assert.equal(r.status,503);const result=await r.json();assert.equal(result.code,code);assert.equal(result.stage,'geo-engine');for(const [k,v] of Object.entries(extra))assert.equal(result[k],v);assert.doesNotMatch(JSON.stringify(result),/private/);assert.ok(result.timings.totalMs>=0);assert.ok(result.timings.geoMs>=0);
    }
  }finally{global.fetch=original;if(old===undefined)delete process.env.GEO_ENGINE_URL;else process.env.GEO_ENGINE_URL=old;}
});
