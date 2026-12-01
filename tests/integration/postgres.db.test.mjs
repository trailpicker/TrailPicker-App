import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const {loadSource}=createRequire(import.meta.url)('../helpers/load-source.cjs');
const enabled=process.env.TRAILPICKER_DB_TESTS==='1';
const form=fields=>{const f=new FormData();for(const [key,value] of Object.entries(fields))f.set(key,String(value));return f;};
// This suite is deliberately opt-in. Never use a development or production DB.
test('PostgreSQL: concurrent full-plan writes, restore epoch, transaction rollback, history and request budgets', {skip:!enabled,timeout:120_000},async()=>{
 const connectionString=process.env.DATABASE_URL;
 assert.ok(connectionString,'Use a dedicated test database.');
 assert.match(new URL(connectionString).pathname,/_test$/,'Refusing to run outside a database whose name ends in _test.');
 const {PrismaClient,Prisma}=await import('../../app/generated/prisma/client.ts');
 const {PrismaPg}=await import('@prisma/adapter-pg');
 const prisma=new PrismaClient({adapter:new PrismaPg({connectionString,max:8})});
 const history=loadSource('lib/build-history.ts',{'@/lib/prisma':{prisma}});
 const tokens=loadSource('lib/build-edit-tokens.ts');
 let id;
 const access={requireBuildAccess:async buildId=>{assert.equal(buildId,id);return {id,userId:null};}};
 const actions=loadSource('lib/trip-planner-actions.ts',{'@/lib/build-edit-tokens':tokens,'@/lib/build-access':access,'@/lib/build-history':history,'next/cache':{revalidatePath:()=>{}},'@/lib/destinations':{getDestination:()=>null}});
 const restore=loadSource('lib/build-history-actions.ts',{'@/lib/prisma':{prisma},'@/app/generated/prisma/client':{Prisma},'@/lib/build-access':access,'@/lib/build-history':history,'next/cache':{revalidatePath:()=>{}}});
 const budget=loadSource('lib/request-budget.ts',{'@/lib/prisma':{prisma}});
 try{
  const created=await prisma.build.create({data:{name:'Concurrency test',userId:null,draftEpoch:'initial',tripLogistics:{phase7:{foods:[],meals:[]}}}});id=created.id;
  await history.ensureBuildRevisionBaseline(id,null);
  const baseline=await prisma.buildRevision.findFirstOrThrow({where:{buildId:id,action:'baseline'}});
  const current=()=>tokens.currentBuildEditTokens(prisma,id,null);
  const payload=name=>({foods:[{id:'test-food',name,startingUnits:1,gramsPerUnit:100,countInPack:true}],meals:[]});
  const save=(expected,name)=>actions.saveTripFoodPlan(form({buildId:id,expectedEditToken:expected,foodPlan:JSON.stringify(payload(name))}));
  const initial=await current();const writes=await Promise.all([save(initial.food,'first'),save(initial.food,'second')]);
  assert.equal(writes.filter(w=>w.editConflict===true).length,1);assert.equal(writes.filter(w=>typeof w.editToken==='string').length,1);
  const after=await prisma.build.findUniqueOrThrow({where:{id}});assert.ok(['first','second'].includes(after.tripLogistics.phase7.foods[0].name));
  const beforeRestore=await current();await restore.restoreBuildRevision(id,baseline.id);
  const restored=await prisma.build.findUniqueOrThrow({where:{id}});assert.notEqual(restored.draftEpoch,'initial');assert.equal(restored.tripLogistics.phase7.foods.length,0);
  assert.deepEqual(await save(beforeRestore.food,'stale after restore'),{editConflict:true});assert.deepEqual(await save(initial.food,'stale from original'),{editConflict:true});
  const countBefore=await prisma.buildRevision.count({where:{buildId:id}});
  await assert.rejects(history.mutateBuildWithRevision(id,null,'trip','rollback',async tx=>{await tx.build.update({where:{id},data:{name:'should not persist'}});throw Error('rollback');}),/rollback/);
  assert.equal((await prisma.build.findUniqueOrThrow({where:{id}})).name,'Concurrency test');assert.equal(await prisma.buildRevision.count({where:{buildId:id}}),countBefore);
  const list=await restore.getBuildHistory(id);assert.ok(list.length>=3);assert.ok(list.every(r=>typeof r.itemCount==='number'&&typeof r.dayCount==='number'&&!('snapshot' in r)));
  await prisma.requestBudget.deleteMany({where:{key:{startsWith:'build-create:'}}});
  const results=await Promise.allSettled(Array.from({length:10},()=>budget.enforceRequestBudget('build-create','db-test')));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,8);assert.equal(results.filter(r=>r.status==='rejected'&&r.reason.status===429).length,2);
  assert.equal((await prisma.requestBudget.findUniqueOrThrow({where:{key:'build-create:global'}})).count,8);
 }finally{if(id)await prisma.build.deleteMany({where:{id}});await prisma.requestBudget.deleteMany({where:{key:{startsWith:'build-create:'}}});await prisma.$disconnect();}
});
