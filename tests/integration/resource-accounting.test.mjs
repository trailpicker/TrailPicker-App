import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyFoodPlan, readFoodPlan, validateFoodPlan, projectFoodPlan } from '../../lib/food-plan.ts';
import { createConsumablesReport } from '../../lib/consumables-report.ts';

const days = ['d1', 'd2'];
const pack = { baseGrams: 1000, consumableGrams: 0, lines: [] };
const event = (id, dayId, position, kind, liters, extra = {}) => ({ id, dayId, position, kind, liters, containerId: 'bottle', ...extra });
const makePlan = () => ({
  ...emptyFoodPlan(),
  foods: [{ id: 'rice', name: 'Rice', gramsPerUnit: 100, startingUnits: 4, countInPack: true }],
  mealEvents: [{ id: 'meal', dayId: 'd1', slot: 'dinner', label: 'Dinner', notes: '', audience: 'group', serves: 1, heated: true, requirements: ['stove'], scenarioId: 'default' }],
  meals: [{ id: 'ingredient', eventId: 'meal', dayId: 'd1', slot: 'dinner', foodId: 'rice', units: 2 }],
  water: {
    startingLiters: 2, countInPack: true, reserveLiters: 0,
    containers: [{ id: 'bottle', name: 'Bottle', kind: 'clean', capacityL: 3, startingLiters: 2 }],
    events: [event('use1', 'd1', 1, 'consume', 1, { purpose: 'drinking' }), event('refill', 'd2', 1, 'refill', 1.5, { sourceQuality: 'verified-potable' }), event('use2', 'd2', 2, 'consume', 2, { purpose: 'drinking' })],
  },
  fuelPlan: { version: 1, mode: 'supplies', countContentsInPack: true, reserveGrams: 0,
    supplies: [{ id: 'fuel', name: 'Fuel', fuelType: 'other', containerType: 'other', startingGrams: 50, capacityGrams: 100, tareGrams: 0, countContainerInPack: false }],
    days: [{ dayId: 'd1', gramsUsed: 10 }, { dayId: 'd2', gramsUsed: 15 }],
  },
});
const project = plan => projectFoodPlan(plan, days, [], pack.baseGrams, 0);

test('current grouped food, water events, and fuel supplies round-trip in private logistics', () => {
  const plan = makePlan();
  const validated = validateFoodPlan(plan, days, []);
  assert.deepEqual(readFoodPlan({ phase7: validated }), validated);
  assert.deepEqual(validateFoodPlan(validated, days, []), validated);
});
test('one current consumables plan reconciles food, water and fuel without mutating the input', () => {
  const plan = makePlan(); const before = structuredClone(plan);
  const result = project(plan);
  assert.equal(result.initialCarriedKnownGrams, 3450);
  assert.equal(result.days[0].packEndKnownGrams, 2240);
  assert.equal(result.days[1].packEndKnownGrams, 1725);
  assert.equal(result.days[1].waterEndLiters, 0.5);
  assert.equal(result.fuelNeededGrams, 25);
  assert.deepEqual(plan, before);
  const report = createConsumablesReport(plan, days, [], pack);
  assert.equal(report.sources.water.days[1].endLiters, 0.5);
});
test('explicit zero fuel consumption is not replaced by a heated-meal estimate', () => {
  const plan = makePlan(); plan.fuelPlan.days[0].gramsUsed = 0;
  assert.equal(project(plan).days[0].fuelConsumedGrams, 0);
});
test('pack inclusion flags exclude duplicate water and fuel mass, not their ledger balances', () => {
  const plan = makePlan(); plan.water.countInPack = false; plan.fuelPlan.countContentsInPack = false;
  const result = project(plan);
  assert.equal(result.initialCarriedKnownGrams, 1400);
  assert.equal(result.days[1].waterEndLiters, 0.5);
  assert.equal(result.fuelNeededGrams, 25);
});
test('resource shortfalls never create negative stock', () => {
  const plan = makePlan(); plan.water.startingLiters = 0; plan.water.containers[0].startingLiters = 0;
  plan.fuelPlan.supplies[0].startingGrams = 2;
  const result = project(plan);
  assert.equal(result.days[0].waterShortfallLiters, 1);
  assert.equal(result.days[0].waterEndLiters, 0);
  assert.equal(result.days[0].fuelShortfallGrams, 8);
  assert.equal(result.days[1].fuelShortfallGrams, 15);
});
test('strict validation rejects extra water fields, duplicate events and invalid fuel days', () => {
  const changed = mutate => { const plan = makePlan(); mutate(plan); return plan; };
  for (const plan of [
    changed(p => { p.water.extra = 'invalid'; }),
    changed(p => { p.water.events.push({ ...p.water.events[0] }); }),
    changed(p => { p.fuelPlan.days[0].dayId = 'removed'; }),
    changed(p => { p.fuelPlan.days[0].gramsUsed = 100001; }),
  ]) assert.throws(() => validateFoodPlan(plan, days, []));
});
test('retired root-level fuel and daily water inputs are rejected, not reintroduced as a second ledger', () => {
  for (const extra of [{ fuelDays: [] }, { settings: { startingFuelGrams: 50 } }, { water: { startingLiters: 2, countInPack: true, days: [] } }]) {
    assert.throws(() => validateFoodPlan({ ...emptyFoodPlan(), ...extra }, days, []));
  }
});

import { createRequire } from 'node:module';
const { loadSource } = createRequire(import.meta.url)('../helpers/load-source.cjs');
function persistenceHarness(plan) {
  const writes = [], createdDays = [], deletedDays = [];
  const tx = {
    build: { findUnique: async () => ({ routeWaypoints: null, tripLogistics: { phase7: plan } }), update: async ({ data }) => { writes.push(data); } },
    buildItem: { deleteMany: async () => {} },
    tripDay: {
      findMany: async () => days.map((id, i) => ({ id, date: new Date(`2026-07-0${i + 1}T00:00:00Z`) })),
      createMany: async ({ data }) => { createdDays.push(...data); },
      deleteMany: async ({ where }) => { deletedDays.push(where); },
    },
  };
  const mocks = {
    '@/lib/build-access': { requireBuildAccess: async () => ({ id: 'build', userId: 'owner' }) },
    '@/lib/build-history': { mutateBuildWithRevision: async (_id, _owner, _kind, _title, fn) => fn(tx) },
    '@/lib/destinations': { getDestination: () => null },
    'next/cache': { revalidatePath: () => {} },
  };
  return { writes, createdDays, deletedDays, mocks };
}
const form = fields => { const data = new FormData(); for (const [key, value] of Object.entries(fields)) data.set(key, value); return data; };

test('confirmed date shortening removes obsolete water and fuel records but preserves surviving meal allocations', async () => {
  const plan = makePlan(); const original = structuredClone(plan);
  const { mocks, writes, deletedDays } = persistenceHarness(plan);
  const { saveTripDetails } = loadSource('lib/trip-planner-actions.ts', {...mocks,'@/lib/build-edit-tokens':createRequire(import.meta.url)('../helpers/edit-boundary.cjs')});
  const fields = { buildId: 'build', startDate: '2026-07-01', endDate: '2026-07-01' };
  await assert.rejects(saveTripDetails(form(fields)), /confirmation/);
  assert.equal(writes.length, 0);
  const {planTripDateChange}=loadSource('lib/trip-date-change.ts');
  const snapshot={routeWaypoints:null,tripLogistics:{phase7:plan},days:days.map((id,i)=>({id,date:new Date(`2026-07-0${i+1}T00:00:00Z`)}))};
  const impact=planTripDateChange(snapshot,[new Date('2026-07-01')]).impact;
  await saveTripDetails(form({...fields,dateChangeConfirmation:impact.token}));
  const saved = writes.find(w => w.tripLogistics).tripLogistics.phase7;
  assert.deepEqual(saved.water.events.map(e => e.id), ['use1']);
  assert.deepEqual(saved.fuelPlan.days.map(d => d.dayId), ['d1']);
  assert.deepEqual(saved.meals.map(m => m.id), ['ingredient']);
  assert.equal(deletedDays.length, 1);
  assert.doesNotThrow(() => validateFoodPlan(saved, ['d1'], []));
  assert.deepEqual(plan, original);
});

test('replacement import remaps meal, water and fuel records to freshly created itinerary days', async () => {
  const plan = makePlan(); const { mocks, writes, createdDays } = persistenceHarness(plan);
  const { importBuildItems } = loadSource('app/build/actions.ts', {
    ...mocks, '@/lib/request-budget':{}, '@/lib/trip-planner-actions': {}, '@/lib/prisma': { prisma: {} },
    'next/navigation': {}, 'next/headers': {}, '@/lib/discover-trip': {},
    '@/app/generated/prisma/client': { Prisma: { DbNull: null } },
  });
  const result = await importBuildItems(form({ buildId: 'build', mode: 'replace', payload: JSON.stringify({
    format: 'trailpicker-build', items: [], name: 'Imported', startDate: '2026-07-01', endDate: '2026-07-02',
    days: days.map((id, i) => ({ id, date: `2026-07-0${i + 1}` })), tripLogistics: { phase7: plan },
  }) }));
  assert.equal(result.dayCount, 2);
  const [a, b] = createdDays.map(d => d.id);
  assert.ok(a && b && a !== b && !days.includes(a) && !days.includes(b));
  const saved = writes[0].tripLogistics.phase7;
  assert.deepEqual(saved.meals.map(m => m.dayId), [a]);
  assert.deepEqual(saved.mealEvents.map(m => m.dayId), [a]);
  assert.deepEqual(saved.water.events.map(e => e.dayId), [a, b, b]);
  assert.deepEqual(saved.fuelPlan.days.map(d => d.dayId), [a, b]);
  assert.doesNotThrow(() => validateFoodPlan(saved, [a, b], []));
});

// Food and fuel share meal servings. Water use requires explicit events.
import { scheduledMeals, mealServingCount } from '../../lib/food-plan.ts';
import { deriveAutomaticWater } from '../../lib/automatic-water.ts';
import { projectFuelMeals } from '../../lib/fuel-meals.ts';
test('food and fuel agree on meal servings; cooking water is manual',()=>{
  for(const [roster,overrides,expected] of [
    [[],{serves:3},3],
    [[{id:'a'},{id:'b'},{id:'c'}],{serves:3},3],
    [[{id:'a'},{id:'b'},{id:'c'}],{serves:2,participantIds:['a','c']},2],
    [[{id:'a'},{id:'b'}],{audience:'person',personId:'a'},1],
  ]){
    const plan=makePlan();plan.mealParticipants=roster;
    const meal=Object.assign(plan.mealEvents[0],{waterLiters:0.5,portionMode:'per-person'},overrides);
    assert.equal(mealServingCount(plan,meal),expected);
    for(const mode of ['per-person','total']){
      meal.portionMode=mode;const factor=mode==='total'?1:expected;
      assert.equal(scheduledMeals(plan)[0].units,2*factor);
      assert.equal(deriveAutomaticWater(plan,days,[],{days:days.map((id,i)=>({id,date:new Date(2026,0,i+1),durationMinutes:0})),logistics:{},people:3}).days[0].cookingLiters,0);
      const row=projectFuelMeals(plan,plan.fuelPlan,days).rows[0];
      assert.equal(row.serves,expected);assert.equal(row.waterPrepLiters,0.5*factor);
    }
  }
});


