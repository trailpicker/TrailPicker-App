// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import { createRequire as createSuiteRequire } from 'node:module';
import { fileURLToPath as suiteFilePath } from 'node:url';
const testDirectory = suiteFilePath(new URL('../', import.meta.url));
const suiteRequire = createSuiteRequire(new URL('../suite.cjs', import.meta.url));
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "../../lib/user-preferences.ts";


// user preferences
{
  const { test } = dep1;
  const assert = dep2.default;
  const {DEFAULT_USER_PREFERENCES, preferencesFromRow} = dep3;

  test("new users start metric and private", () => {
    assert.deepEqual(preferencesFromRow(null), DEFAULT_USER_PREFERENCES);
    assert.equal(preferencesFromRow({ defaultBuildPublic: true }).defaultBuildPublic, true);
    assert.equal(preferencesFromRow({ weightUnit: "invalid" }).weightUnit, "metric");
  });
}

// build history transaction
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');

  

  function harness() {
    const state = {
      build: {
        id: 'build-1', userId: 'user-1', name: 'Pack', destinationId: null,
        location: null, locationLat: null, locationLng: null,
        startDate: null, endDate: null, people: 1, minTemperature: null,
        conditions: null, routeWaypoints: null, tripLogistics: null,
        items: [], days: [], updatedAt: new Date(),
      },
      revisions: [],
    };
    let failRevision = false;
    const calls = [];
    const prisma = {
      $transaction: async (fn) => {
        // In-memory transaction staging: only successful callbacks are committed.
        const next = structuredClone(state);
        const tx = {
          $queryRaw: async () => { calls.push('lock'); return [{ locked: 1 }]; },
          build: {
            findUnique: async ({where}) => next.build.id === where.id && next.build.userId === where.userId ? next.build : null,
            update: async ({data}) => { Object.assign(next.build, data); calls.push('build.update'); return next.build; },
          },
          buildRevision: {
            findMany: async () => [], deleteMany: async()=>({count:0}),
            findFirst: async () => next.revisions.at(-1) || null,
            create: async ({data}) => {
              if (failRevision) throw Error('history write failed');
              const row = { ...data, id:`rev-${next.revisions.length}`, createdAt:new Date() };
              next.revisions.push(row); calls.push('revision.create'); return row;
            },
            update: async ({where, data}) => {
              const row = next.revisions.find(x=>x.id===where.id); Object.assign(row,data); calls.push('revision.update'); return row;
            },
          },
        };
        const result = await fn(tx);
        state.build = next.build;
        state.revisions = next.revisions;
        return result;
      },
    };
    const {loadSource} = require('./helpers/load-source.cjs');
    const history = loadSource('lib/build-history.ts', {'@/lib/prisma': {prisma}});
    return {state,history,calls,setFail: value=>{failRevision=value;}};
  }

  test('a baseline is created once, under the same lock as each mutation', async()=>{
    const {state,history,calls} = harness();
    await history.mutateBuildWithRevision('build-1','user-1','trip','Changed people', async tx=>{
      await tx.build.update({data:{people:2}});
    });
    assert.equal(state.build.people,2);
    assert.deepEqual(state.revisions.map(r=>r.action),['baseline','trip']);
    await history.mutateBuildWithRevision('build-1','user-1','trip','Changed people again', async tx=>{
      await tx.build.update({data:{people:3}});
    });
    assert.equal(state.revisions.filter(r=>r.action==='baseline').length,1);
    assert.equal(calls[0],'lock');
  });

  test('failed history recording rolls back its build mutation',async()=>{
    const {state,history,setFail} = harness();
    await history.mutateBuildWithRevision('build-1','user-1','settings','First', async tx=>{
      await tx.build.update({data:{people:2}});
    });
    setFail(true);
    await assert.rejects(history.mutateBuildWithRevision('build-1','user-1','import','Fail', async tx=>{
      await tx.build.update({data:{people:99}});
    }),/history write failed/);
    assert.equal(state.build.people,2);
    assert.equal(state.revisions.length,2);
  });
}

// builder ownership
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  process.env.AUTH_SECRET = 'ownership-test-secret-not-for-production';

  // Execute the actual TS helpers/actions, with Auth.js, Next and Prisma replaced
  // by deterministic boundary mocks. No network or database is needed.
  const {loadSource:load} = require('./helpers/load-source.cjs');
  const token = load('lib/guest-build-token.ts');
  function harness() {
    const state = { email: 'a@test', cookies: new Map(), writes: [], builds: [
      { id: 'a', userId: 'user-a', name: 'A', items: [], days: [] },
      { id: 'b', userId: 'user-b', name: 'B', items: [], days: [] },
      { id: 'guest', userId: null, name: 'Guest', items: [], days: [] },
    ] };
    const matches = (b, where) => b.id === where.id && (!('userId' in where) || b.userId === where.userId) && (!where.OR || where.OR.some(p => b.userId === p.userId));
    const cookieStore = { get: name => state.cookies.has(name) ? { value: state.cookies.get(name) } : undefined,
      set: (name, value, options) => { state.cookies.set(name, value); state.lastCookieOptions = options; },
      delete: name => state.cookies.delete(name) };
    const write = type => async args => { state.writes.push({ type, args }); return { id: 'copy', ...args.data }; };
    const prisma = {
      userSettings: { findUnique: async () => ({ defaultBuildPublic: false }) },
      user: { findUnique: async ({ where }) => where.email ? { id: `user-${where.email[0]}` } : null },
      build: { findFirst: async ({ where }) => state.builds.find(b => matches(b, where)) || null,
        findUnique: async ({ where }) => state.builds.find(b => matches(b, where)) || null,
        create: write('build.create'), update: write('build.update'),
        updateMany: async ({ where, data }) => { const b = state.builds.find(b => matches(b, where)); if (!b) return {count:0}; state.writes.push({type:'claim'}); Object.assign(b, data); return {count:1}; } },
      buildItem: { findUnique: async () => null, updateMany: async args => { state.writes.push({type:'item.updateMany',args}); return {count:1}; }, findFirst: async ({ where }) => {
        const buildId = where.id === 'item-a' ? 'a' : where.id === 'item-b' ? 'b' : null;
        return buildId === where.buildId ? { id: where.id, buildId, quantity: 2 } : null;
      }, update: write('item.update'), delete: write('item.delete'), create: write('item.create'), upsert: write('item.upsert') },
      tripDay: { findFirst: async ({ where }) => where.id === 'day-a' && where.buildId === 'a' ? { id: 'day-a', buildId: 'a' } : null,
        update: write('day.update'), createMany: write('day.createMany'), deleteMany: write('day.deleteMany') },
    };
    prisma.$transaction = async fn => fn(prisma);
    const navigation = { notFound: () => { throw new Error('404'); }, redirect: url => { throw new Error(`REDIRECT:${url}`); } };
    const access = load('lib/build-access.ts', { '@/auth': {auth: async () => state.email ? {user:{email:state.email}} : null},
      '@/lib/prisma': { prisma }, 'next/headers': {cookies:async()=>cookieStore}, 'next/navigation': navigation, '@/lib/guest-build-token': token });
    const planner = load('lib/trip-planner.ts', {'./route-shaping': load('lib/route-shaping.ts')});
    const history = { lockBuild: async()=>{}, mutateBuildWithRevision: async (buildId,userId,action,summary,mutate)=>mutate(prisma), ensureBuildRevisionBaseline: async () => {}, recordBuildRevision: async () => {}, getBuildSnapshot: async (buildId, userId) => {
      const b = state.builds.find(build => build.id === buildId && build.userId === userId);
      if (!b) throw new Error('Build not found.');
      return { name:b.name, destinationId:null, location:null, locationLat:null, locationLng:null, startDate:null, endDate:null, people:1, minTemperature:null, conditions:null, routeWaypoints:null, tripLogistics:null, items:b.items || [], days:b.days || [] };
    } };
    const validation = load('lib/build-validation.ts', {'./trip-planner': planner});
    const itinerary = { validatedRoute: () => null, remapRouteDays: () => ({ points:null, unassignedCount:0 }) };
    const plannerActions = load('lib/trip-planner-actions.ts', {'@/lib/build-edit-tokens':suiteRequire('./helpers/edit-boundary.cjs'), '@/lib/prisma':{prisma}, '@/lib/build-access':access, 'next/cache':{revalidatePath:()=>{}}, '@/lib/destinations':{getDestination:()=>null}, '@/lib/trip':{getDateRange:()=>[]}, '@/lib/trip-planner':planner, '@/lib/build-history':history, '@/lib/build-validation':validation, '@/lib/itinerary-links':itinerary, '@/lib/route-metrics':{computeRouteMetrics:()=>({dayMetrics:[]}),completeDaySummaries:()=>[],DEFAULT_HIKING_PACE_KMH:4} });
    const actions = load('app/build/actions.ts', {'@/lib/prisma':{prisma}, '@/lib/trip-planner-actions':plannerActions, '@/lib/trip-planner':planner, 'next/navigation': navigation,
      'next/headers':{cookies:async()=>cookieStore,headers:async()=>new Headers()}, '@/lib/request-budget':{anonymousCaller:()=> 'guest', enforceRequestBudget:async()=>{}}, 'next/cache':{revalidatePath:()=>{}}, '@/lib/trip':{getDateRange:()=>[]},
      '@/lib/build-access':access, '@/lib/guest-build-token':token, '@/lib/destinations':{getDestination:()=>null}, '@/lib/build-history':history, '@/lib/build-validation':validation, '@/lib/itinerary-links':itinerary, '@/app/generated/prisma/client':{Prisma:{DbNull:null}} });
    return { state, access, actions };
  }
  function form(values) { const f = new FormData(); for (const [key,value] of Object.entries(values)) f.set(key, String(value)); return f; }

  test('guest tokens are bound to build, expire, and reject tampering', () => {
    const t = token.createGuestBuildToken('guest', 1000000);
    assert.equal(token.verifyGuestBuildToken('guest', t, 1000000), true);
    assert.equal(token.verifyGuestBuildToken('other', t, 1000000), false);
    assert.equal(token.verifyGuestBuildToken('guest', t.slice(0,-1)+'!', 1000000), false);
    assert.equal(token.verifyGuestBuildToken('guest', t, 1000000 + token.GUEST_BUILD_MAX_AGE*1000), false);
    for (const invalid of [undefined, '', 'guest', 'x'.repeat(201), '1:x.y']) assert.equal(token.verifyGuestBuildToken('guest', invalid), false);
  });
  for (const email of ['a@test', null]) {
    test(`access matrix for ${email || 'anonymous'}`, async () => {
      const {state, access} = harness(); state.email=email;
      assert.equal((await access.findAccessibleBuild('a'))?.id, email ? 'a' : undefined);
      assert.equal(await access.findAccessibleBuild('b'), null);
      state.cookies.set('currentBuild','guest');
      assert.equal(await access.findAccessibleBuild('guest'), null);
      state.cookies.set(token.guestBuildCookieName('guest'), token.createGuestBuildToken('guest'));
      assert.equal((await access.findAccessibleBuild('guest')).id, 'guest');
      state.cookies.set(token.guestBuildCookieName('b'), token.createGuestBuildToken('b'));
      assert.equal(await access.findAccessibleBuild('b'), null); // capability cannot override account owner
      assert.equal(await access.findAccessibleBuild('missing'), null);
      await assert.rejects(access.requireBuildPageAccess('b'), /404/);
    });
  }
  for (const name of ['importBuildItems','duplicateBuild','addCustomItem','addGear','updateTripDetails','setItemCategory','updateQuantity','removeGear','updateTripDay']) {
    test(`${name} rejects another user's build before any write`, async () => {
      const {state,actions}=harness();
      await assert.rejects(actions[name](form({buildId:'b', itemId:'item-b', dayId:'day-b', payload:'invalid JSON', delta:1, gearId:'gear-one', category:'base'})), /Build not found/);
      assert.deepEqual(state.writes, []);
    });
  }
  for (const name of ['setItemCategory','updateQuantity','removeGear']) {
    test(`${name} rejects another build's item paired with owned build`, async () => {
      const {state,actions}=harness();
      await assert.rejects(actions[name](form({buildId:'a',itemId:'item-b',delta:1, category:'base'})), /Item not found/);
      assert.deepEqual(state.writes,[]);
    });
  }
  test('trip day must belong to the authorized build', async () => {
    const {state,actions}=harness();
    await assert.rejects(actions.updateTripDay(form({buildId:'a',dayId:'day-b'})),/Day not found/);
    assert.deepEqual(state.writes,[]);
    await actions.updateTripDay(form({buildId:'a',dayId:'day-a',notes:'Hello'}));
    assert.equal(state.writes[0].type,'day.update');
  });
  test('export is private', async () => {
    const {actions}=harness();
    assert.equal((await actions.getBuildExport('a')).name,'A');
    await assert.rejects(actions.getBuildExport('b'), /Build not found/);
  });
  test('claim ignores forged currentBuild cookie and accepts signed guest proof', async () => {
    const {state,actions,access}=harness(); state.cookies.set('currentBuild','guest');
    await actions.claimCurrentBuild(); assert.deepEqual(state.writes,[]);
    state.cookies.set(token.guestBuildCookieName('guest'),token.createGuestBuildToken('guest'));
    await actions.claimCurrentBuild();
    assert.equal(state.builds[2].userId,'user-a');
    assert.equal(state.cookies.has(token.guestBuildCookieName('guest')),false);
    state.email=null; assert.equal(await access.findAccessibleBuild('guest'),null);
  });
  test('guest proof cannot claim someone else\'s account build', async () => {
    const {state,actions}=harness(); state.cookies.set('currentBuild','b');
    state.cookies.set(token.guestBuildCookieName('b'),token.createGuestBuildToken('b'));
    await actions.claimCurrentBuild(); assert.deepEqual(state.writes,[]);
  });
  for (const email of ['a@test',null]) {
    test(`duplicate preserves ownership and navigation for ${email || 'guest'}`, async () => {
      const {state,actions}=harness();state.email=email;
      if (!email) state.cookies.set(token.guestBuildCookieName('guest'),token.createGuestBuildToken('guest'));
      await assert.rejects(actions.duplicateBuild(form({buildId:email?'a':'guest'})),/REDIRECT:\/build\/copy/);
      assert.equal(state.writes[0].args.data.userId,email?'user-a':null);
      assert.equal(state.cookies.get('currentBuild'),'copy');
      if (!email) assert.equal(token.verifyGuestBuildToken('copy',state.cookies.get(token.guestBuildCookieName('copy'))),true);
      assert.equal(state.lastCookieOptions.httpOnly,true);
      assert.equal(state.lastCookieOptions.sameSite,'lax');
    });
  }
  test('owner can mutate own item', async () => {
    const {state,actions}=harness(); await actions.updateQuantity(form({buildId:'a',itemId:'item-a',delta:1}));
    assert.deepEqual(state.writes[0].args.data.quantity,{increment:1});
  });
  for (const name of ['getBuildExport','importBuildItems','duplicateBuild','addCustomItem','addGear','updateTripDetails','setItemCategory','updateQuantity','removeGear','updateTripDay']) {
    test(`${name} rejects anonymous access to account build`, async () => {
      const {state,actions}=harness();state.email=null;state.cookies.set('currentBuild','a');
      const input = name === 'getBuildExport' ? 'a' : form({buildId:'a',itemId:'item-a',dayId:'day-a',payload:'{}',delta:1,gearId:'gear-one',category:'base'});
      await assert.rejects(actions[name](input), /Build not found/);
      assert.deepEqual(state.writes,[]);
    });
  }
  test('missing child IDs are rejected instead of becoming unfiltered Prisma queries',async()=>{
    const {access}=harness();
    await assert.rejects(access.requireBuildItemAccess('a',undefined),/Item not found/);
    await assert.rejects(access.requireTripDayAccess('a',undefined),/Day not found/);
  });
  for (const email of ['a@test',null]) {
    test(`new build ownership for ${email || 'guest'}`,async()=>{
      const {state,actions}=harness();state.email=email;
      await assert.rejects(actions.createBuild(form({name:'Trip'})),/REDIRECT:\/build\/copy/);
      assert.equal(state.writes[0].args.data.userId,email?'user-a':null);
      assert.equal(state.cookies.get('currentBuild'),'copy');
      assert.equal(state.cookies.has(token.guestBuildCookieName('copy')),!email);
    });
  }
  test('claim uses the submitted authorized build even when currentBuild points elsewhere',async()=>{
    const {state,actions}=harness();state.cookies.set('currentBuild','b');
    state.cookies.set(token.guestBuildCookieName('guest'),token.createGuestBuildToken('guest'));
    await actions.claimCurrentBuild(form({buildId:'guest'}));
    assert.equal(state.builds[2].userId,'user-a');
    assert.equal(state.builds[1].userId,'user-b');
  });
}

// typescript cleanup
{
  const require = suiteRequire;
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const ts = require('typescript');

  const root = path.resolve(testDirectory, '..');
  const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

  function loadPureTs(relative) {
    const js = ts.transpileModule(read(relative), {
      fileName: relative,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exports = {};
    const loadedModule = { exports };
    new Function('require', 'module', 'exports', js)(
      name => { throw new Error('Unexpected runtime dependency: ' + name); }, loadedModule, exports,
    );
    return loadedModule.exports;
  }

  test('persisted preferences are normalized instead of trusting raw database strings', () => {
    const { preferencesFromRow } = loadPureTs('lib/user-preferences.ts');
    assert.deepEqual(preferencesFromRow({ weightUnit: 'imperial', distanceUnit: 'imperial', temperatureUnit: 'f', defaultBuildPublic: true }),
      { weightUnit: 'imperial', distanceUnit: 'imperial', temperatureUnit: 'f', defaultBuildPublic: true });
    assert.deepEqual(preferencesFromRow({ weightUnit: 'wrong', distanceUnit: 'miles', temperatureUnit: 'kelvin', defaultBuildPublic: null }),
      { weightUnit: 'metric', distanceUnit: 'metric', temperatureUnit: 'c', defaultBuildPublic: false });
  });
}
