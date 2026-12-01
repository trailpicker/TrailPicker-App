const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const tokens=loadSource('lib/build-edit-tokens.ts');
const {buildEditTokens}=tokens;
const form=(fields)=>{const f=new FormData();for(const [k,v] of Object.entries(fields))f.set(k,String(v));return f;};
const build=()=>({id:'owned',userId:'owner',draftEpoch:'first',name:'Pack',days:[{id:'d1',date:new Date('2026-11-25')}],routeWaypoints:[],tripLogistics:{notes:'original',phase7:{foods:[],meals:[]},phase6:{settings:{rateLpkm:0.6,reserveL:0.75,capacityL:3},bookings:[]}}});
const food=(name)=>({foods:[{id:'food',name,startingUnits:1,gramsPerUnit:100,countInPack:true}],meals:[]});
function harness(){
 let state=build(),tail=Promise.resolve();let commits=0;
 const mutate=(_id,_uid,_kind,_summary,work)=>{
  const task=tail.then(async()=>{const next=structuredClone(state);const tx={build:{findUnique:async({where})=>where.id===next.id&&where.userId===next.userId?next:null,update:async({data})=>Object.assign(next,data)},tripDay:{findMany:async()=>next.days,findUnique:async()=>next.days[0],update:async({data})=>Object.assign(next.days[0],data)}};const result=await work(tx);state=next;commits++;return result;});tail=task.catch(()=>{});return task;
 };
 const actions=loadSource('lib/trip-planner-actions.ts',{'@/lib/build-edit-tokens':tokens,'@/lib/build-access':{requireBuildAccess:async()=>({userId:'owner'}),requireTripDayAccess:async()=>({accessUserId:'owner'})},'@/lib/build-history':{mutateBuildWithRevision:mutate},'next/cache':{revalidatePath:()=>{}},'@/lib/destinations':{getDestination:()=>null}});
 const saveFood=(expected,name)=>actions.saveTripFoodPlan(form({buildId:'owned',expectedEditToken:expected,foodPlan:JSON.stringify(food(name))}));
 return {actions,saveFood,read:()=>state,tokens:()=>buildEditTokens(state),commits:()=>commits,replace:()=>{state={...state,draftEpoch:'replacement'};}};
}
test('same-scope concurrent full-plan writes: exactly one succeeds, second cannot overwrite',async()=>{
 const h=harness(),old=h.tokens().food;const [first,second]=await Promise.all([h.saveFood(old,'new'),h.saveFood(old,'stale')]);
 assert.equal(typeof first.editToken,'string');assert.deepEqual(second,{editConflict:true});assert.equal(h.read().tripLogistics.phase7.foods[0].name,'new');assert.equal(h.commits(),1);
 const third=await h.saveFood(first.editToken,'later');assert.equal(typeof third.editToken,'string');assert.equal(h.read().tripLogistics.phase7.foods[0].name,'later');
});
test('unrelated notes and water scopes can commit without invalidating a food draft',async()=>{
 const h=harness(),old=h.tokens();const a=await h.actions.saveTripLogistics(form({buildId:'owned',expectedEditToken:old.logistics,notes:'new notes'}));assert.ok(a.editToken);
 const b=await h.actions.saveTripWaterSettings(form({buildId:'owned',expectedEditToken:old.water,waterSettings:JSON.stringify({rateLpkm:0.7,reserveL:1,capacityL:3})}));assert.ok(b.editToken);
 const c=await h.saveFood(old.food,'new food');assert.ok(c.editToken);assert.equal(h.read().tripLogistics.notes,'new notes');assert.equal(h.read().tripLogistics.phase6.settings.rateLpkm,0.7);
});
test('identical restored snapshot rejects old and missing tokens',async()=>{
 const h=harness(),old=h.tokens();h.replace();assert.deepEqual(await h.saveFood(old.food,'stale'),{editConflict:true});assert.deepEqual(await h.actions.saveTripFoodPlan(form({buildId:'owned',foodPlan:JSON.stringify(food('missing'))})),{editConflict:true});assert.equal(h.commits(),0);
});
test('route save requires both route and resource tokens; changing meals invalidates route commit',async()=>{
 const h=harness(),old=h.tokens();await h.saveFood(old.food,'changed');const stale=await h.actions.saveTripRoute(form({buildId:'owned',expectedEditToken:old.route,expectedFoodToken:old.food,waypoints:'[]'}));assert.deepEqual(stale,{editConflict:true});assert.equal(h.commits(),1);
});
test('day note and summary compare the value originally edited',async()=>{
 const h=harness();const a=await h.actions.saveTripDayNote(form({buildId:'owned',dayId:'d1',note:'new note',expectedValue:''}));assert.ok(a.ok);
 assert.deepEqual(await h.actions.saveTripDayNote(form({buildId:'owned',dayId:'d1',note:'stale note',expectedValue:''})),{editConflict:true});
 const b=await h.actions.saveTripDaySummary(form({buildId:'owned',dayId:'d1',summary:'new summary',expectedValue:''}));assert.ok(b.ok);assert.equal(h.read().days[0].notes,'new note');
});
test('tokens canonicalize JSONB property order and distinguish scope and build',()=>{
 const a=build(),b={...a,tripLogistics:{phase6:a.tripLogistics.phase6,phase7:a.tripLogistics.phase7,notes:'original'}};assert.deepEqual(buildEditTokens(a),buildEditTokens(b));assert.notEqual(buildEditTokens(a).food,buildEditTokens(a).route);assert.notEqual(buildEditTokens(a).food,buildEditTokens({...a,id:'another'}).food);
});
test('replacement events ignore the newly mounted epoch and old save status is detached',async()=>{
 const status=loadSource('lib/build-save-status.ts');assert.equal(status.isBuildReplacement({detail:{buildId:'x',draftEpoch:'next'}},'x','next'),false);assert.equal(status.isBuildReplacement({detail:{buildId:'x',draftEpoch:'next'}},'x','old'),true);assert.equal(status.isBuildReplacement({detail:{buildId:'y',draftEpoch:'next'}},'x','old'),false);
 let reject;const pending=status.trackBuildSave('x','food',()=>new Promise((_,r)=>reject=r));const original=global.window;global.window={dispatchEvent:()=>{}};try{status.notifyBuildReplacement('x','next');reject(Error('old save'));await assert.rejects(pending,/old save/);assert.equal(status.getSaveStatus('x').state,'saved');}finally{global.window=original;}
});
const {readBoundedText,RequestTooLarge,fitsByteLimit}=loadSource('lib/request-limits.ts');
test('request size cap measures UTF-8 and streamed bytes, not just headers',async()=>{
 assert.equal(fitsByteLimit('éé',3),false);assert.equal(fitsByteLimit('éé',4),true);
 await assert.rejects(readBoundedText(new Request('https://example.test',{method:'POST',body:'abcd',headers:{'content-length':'1'}}),3),RequestTooLarge);
 assert.equal(await readBoundedText(new Response('éé'),4),'éé');
});
test('routing authenticates and budgets one parsed request, rejects oversized body and invalid via before external work',async()=>{
 const old=process.env.ORS_API_KEY;process.env.ORS_API_KEY='test';const calls=[];
 try{const {trailRoutingRequest}=loadSource('lib/trail-routing-server.ts',{'@/lib/build-access':{requireBuildAccess:async()=>{calls.push('auth');return {userId:'owner'};}},'@/lib/request-budget':{enforceRequestBudget:async()=>calls.push('budget')}});
 const req=value=>new Request('https://example.test',{method:'POST',body:JSON.stringify(value)});const valid={buildId:'owned',from:[49,-123],to:[50,-123],via:[[49.5,-123]]};
 await assert.rejects(trailRoutingRequest(req({...valid,via:[[100,0]]}),'route'),e=>e.status===400);await assert.rejects(trailRoutingRequest(req({...valid,padding:'a'.repeat(3000)}),'route'),e=>e.status===413);assert.deepEqual(calls,[]);const body=await trailRoutingRequest(req(valid),'route');assert.deepEqual(body.via,valid.via);assert.deepEqual(calls,['auth','budget']);
 }finally{if(old===undefined)delete process.env.ORS_API_KEY;else process.env.ORS_API_KEY=old;}
});
const {assessModel}=loadSource('lib/weather/model-forecast.ts');
const sample=(patch={})=>({temperature:10,wind:5,gust:8,pop:null,condition:'Deterministic model sample',...patch});
test('missing gusts or failed sample times prevent an all-clear assessment',()=>{
 const a=assessModel([sample({gust:null})],0,false,{requestedSamples:1,alertsAvailable:true});assert.equal(a.level,'Unknown');assert.equal(a.completeness.status,'incomplete');assert.equal(a.completeness.gust,0);
 const b=assessModel([sample()],0,false,{requestedSamples:2,alertsAvailable:true});assert.equal(b.completeness.status,'incomplete');assert.equal(b.completeness.temperature,1);
});
test('known flags survive incomplete weather; optional layer availability remains explicit',()=>{
 const a=assessModel([sample({wind:70,gust:null})],0,false,{requestedSamples:1,alertsAvailable:true});assert.equal(a.level,'High');assert.equal(a.completeness.status,'incomplete');
 const b=assessModel([sample({gust:null,pop:90})],0,false);assert.equal(b.level,'Caution');assert.equal(b.completeness.status,'incomplete');
 const c=assessModel([sample()],0,false);assert.equal(c.completeness.status,'complete');assert.equal(c.completeness.precipitation,0);assert.equal(c.level,'No flagged factors');
});
test('image policy rejects untrusted host, credentials, nonstandard ports and HTTP',()=>{
 const {safeImageUrl}=loadSource('lib/image-hosts.ts');assert.ok(safeImageUrl('https://durstongear.com/cdn/a.jpg'));for(const u of ['https://evil.example/a','https://durstongear.com.evil.example/a','http://durstongear.com/a','https://name@durstongear.com/a','https://durstongear.com:444/a'])assert.equal(safeImageUrl(u),null);
});
test('budget counters share state across instances and reject without partial global debit (mock transaction)',async()=>{
 const previous=process.env.AUTH_SECRET;process.env.AUTH_SECRET='local-test-secret';let state=new Map();
 const prisma={$transaction:async work=>{const next=new Map(state);await work({$queryRaw:async(_strings,key,limit)=>{const count=next.get(key)||0;if(count>=limit)return [];next.set(key,count+1);return [{count:count+1}];}});state=next;},$executeRaw:async()=>0};
 try{const one=loadSource('lib/request-budget.ts',{'@/lib/prisma':{prisma}}),two=loadSource('lib/request-budget.ts',{'@/lib/prisma':{prisma}});for(let i=0;i<8;i++)await (i%2?one:two).enforceRequestBudget('build-create','caller');await assert.rejects(two.enforceRequestBudget('build-create','caller'),e=>e.status===429);assert.equal(state.get('build-create:global'),8);assert.ok([...state.keys()].every(k=>!k.endsWith(':caller')));await one.enforceRequestBudget('build-create','other');assert.equal(state.get('build-create:global'),9);
 }finally{if(previous===undefined)delete process.env.AUTH_SECRET;else process.env.AUTH_SECRET=previous;}
});


test('stale Prisma schema errors are actionable and do not leak queries or paths', async()=>{
 const {safeBuildSaveMessage,trackBuildSave,getSaveStatus}=loadSource('lib/build-save-status.ts');
 const raw='Invalid `tx.build.findUnique()` invocation in C:\\Users\\Owner\\private.ts\nUnknown field `draftEpoch` for select statement on model `Build`. userId: secret';
 const message=safeBuildSaveMessage(raw);assert.match(message,/out of date/);assert.doesNotMatch(message,/secret|findUnique|private\.ts/);
 await assert.rejects(trackBuildSave('schema','food',async()=>{throw Error(raw)}),/out of date/);
 assert.equal(getSaveStatus('schema').message,message);
 assert.equal(safeBuildSaveMessage('Invalid food plan.'),'Invalid food plan.');
 assert.match(safeBuildSaveMessage('PrismaClientKnownRequestError P2022'),/Could not save to the database/);
});

