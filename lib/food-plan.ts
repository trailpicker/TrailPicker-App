/** Meal and consumables mass planner. Pure calculations, no nutritional or safety advice.
 * Phase 7 data stays in private Build.tripLogistics.phase7 and is never added to public route JSON.
 */
import { readOtherConsumables, validateOtherConsumables, projectOtherStartingMass, projectOtherConsumables, type OtherConsumablesPlan } from "./other-consumables";
import { COOKING_STYLES, DEFAULT_QUICK_FOOD, FOOD_STYLES, type QuickFoodPreferences } from "./food-planning-estimate";
import { readWaterPlan, validateWaterPlan, projectWaterPlan } from "./water-system";
import { readFuelPlan, validateFuelPlan, projectFuelPlan } from "./fuel-system";
import { readResupplyPlan, validateResupplyPlan, type ResupplyPlan } from "./resupply-plan";
import { assertResupplyLedgerLinks, materializeResupplyLedgers } from "./resupply-ledger";
import { linkedFoodArrivals, linkedFoodConflicts, foodPositionIndex, type FoodArrival } from "./resupply-food";
import type { FuelPlan } from "./fuel-system";
import type { WaterPlan } from "./water-system";
type FoodStop = { id: string; kind: string; dayId?: string | null; resource?: {refillConfirmed?: boolean; waterReliability?: string} };
export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;
export type MealSlot = typeof MEAL_SLOTS[number];
/** Countable packages or bulk food measured in grams; bulk foods have gramsPerUnit = 1. */
export const FOOD_UNIT_TYPES = ['item', 'bar', 'packet', 'pouch', 'serving', 'piece', 'bag', 'custom', 'g'] as const;
export const FOOD_CATEGORIES = ['breakfast', 'lunch', 'dinner', 'snack', 'ingredient', 'drink', 'other'] as const;
export type FoodCategory = typeof FOOD_CATEGORIES[number];
export type FoodCustomField = { label: string; value: string };
export type FoodUnitType = typeof FOOD_UNIT_TYPES[number];
/** gramsPerUnit is content mass; packageGrams is additional carried packaging. */
export type FoodItem = {
  id: string; name: string; gramsPerUnit: number | null; startingUnits: number;
  countInPack: boolean; unitType?: FoodUnitType; notes?: string;
  category?: FoodCategory; customUnit?: string; customUnitPlural?: string; packageGrams?: number;
  customFields?: FoodCustomField[];
};
export type FoodTrashRecord = {
  id: string; deletedAt: string; food: FoodItem; meals: PlannedMeal[];
  packagingDisposals: FoodPackagingDisposal[];
};
export type FoodPackagingDisposal = { id: string; dayId: string; foodId: string; grams: number };
export type PlannedMeal = { id: string; eventId: string; dayId: string; slot: MealSlot; foodId: string; units: number };
export const MEAL_REQUIREMENTS = ['stove','pot','water','cold-soak','no-cook'] as const;
export type MealRequirement = typeof MEAL_REQUIREMENTS[number];
/** Each meal event contains multiple ingredient allocations linked to the shared food inventory. */
export type MealEvent = {
  id: string; dayId: string; slot: MealSlot; label: string; notes: string;
  audience: 'group'|'person'; personName?: string; serves: number;
  heated: boolean; requirements: MealRequirement[]; scenarioId: string;
  /** Explicit litres per meal, or per person when portionMode is per-person. Advisory until scheduled as a water-use event. */
  waterLiters?: number;
  repeatKey?: string;
  /** A detached repeat instance prevents regeneration on that date. */
  overrideKey?: string;
  /** Ingredient units are either totals or per-hiker portions, never silently scaled. */
  portionMode?: 'total'|'per-person';
  personId?: string;
  /** For group meals, selected participant IDs; empty/absent means the entire roster. */
  participantIds?: string[];
};
export type MealScenario = { id: string; name: string };
export type MealParticipant = { id: string; name: string };
export type MealRepeatRule = { id: string; sourceEventId: string; firstDayId: string; lastDayId: string; weekdays: number[]; skipDayIds: string[]; followTripEnd?: boolean };
export type MealDayWindow = { dayId: string; firstSlot: MealSlot; lastSlot: MealSlot; overnight: boolean };
export const DEFAULT_MEAL_SCENARIO = 'default';
export const mealScenarioId = (plan:Pick<FoodPlan,'activeMealScenarioId'>) => plan.activeMealScenarioId ?? DEFAULT_MEAL_SCENARIO;
export function scheduledMeals(plan:Pick<FoodPlan,'meals'|'mealEvents'|'activeMealScenarioId'|'mealParticipants'>, scenario=mealScenarioId(plan)):PlannedMeal[] {
  const events=new Map((plan.mealEvents??[]).map(x=>[x.id,x]));
  const participants=plan.mealParticipants??[];
  return plan.meals.filter(m=>events.get(m.eventId)?.scenarioId===scenario).map(m=>{
    const event=events.get(m.eventId)!;
    const count=event.audience==='person'?1:
      participants.length ? (event.participantIds?.length ? event.participantIds.length : participants.length) : event.serves;
    return {...m,units:event.portionMode==='per-person'?Math.round(m.units*count*1000)/1000:m.units};
  });
}

/** Trip-specific inventory and schedule. Replenishment belongs exclusively to resupplyPlan.
 * Water and fuel have a single event-based model; there are no alternative daily ledgers.
 */
export type FoodPlan = { foods: FoodItem[]; meals: PlannedMeal[]; quick?: QuickFoodPreferences; water?: WaterPlan; fuelPlan?: FuelPlan; resupplyPlan?: ResupplyPlan; otherConsumables?: OtherConsumablesPlan; packagingDisposals?: FoodPackagingDisposal[]; foodTrash?: FoodTrashRecord[]; mealEvents?: MealEvent[]; mealScenarios?: MealScenario[]; activeMealScenarioId?: string; mealDayWindows?: MealDayWindow[]; mealParticipants?: MealParticipant[]; mealRepeats?: MealRepeatRule[] };
export const emptyFoodPlan = (): FoodPlan => ({ foods: [], meals: [] });
const obj = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const finite = (x: unknown, lo: number, hi: number, integer = false): x is number => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi && (!integer || Number.isSafeInteger(x));
const str = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;
const fields = (x: Record<string, unknown>, allowed: readonly string[]) => Object.keys(x).every(key => allowed.includes(key));
const fail = (message: string): never => { throw new Error(message); };
function validateQuickFood(value: unknown): QuickFoodPreferences {
  const valueObject = obj(value);
  if (!valueObject || !fields(valueObject, ["foodStyle", "cookingStyle", "hotServingsPerPerson"]) ||
      !FOOD_STYLES.includes(valueObject.foodStyle as QuickFoodPreferences["foodStyle"]) ||
      !COOKING_STYLES.includes(valueObject.cookingStyle as QuickFoodPreferences["cookingStyle"]) ||
      !finite(valueObject.hotServingsPerPerson, 0, 6, true)) {
    fail("Invalid quick food preferences.");
  }
  return valueObject as QuickFoodPreferences;
}
const requireArray = (x: unknown, max: number, label: string): Record<string,unknown>[] => {
  if (!Array.isArray(x) || x.length > max || !x.every(v => obj(v))) fail(`Invalid ${label} (maximum ${max}).`);
  return x as Record<string,unknown>[];
};
const unique = (list: { id: string }[], label: string) => {
  if (new Set(list.map(x => x.id)).size !== list.length) fail(`Duplicate ${label} identifier.`);
};
/** Preserve deleted foods across saves without leaking deleted references into the active forecast.
 * Archived day/waypoint references may legitimately no longer exist; validate shape
 * with their own reference set, and filter unavailable references on restore.
 */
function validateFoodTrash(raw:unknown):FoodTrashRecord[]{
  return requireArray(raw,30,'food trash').map(record=>{
    if(!fields(record,['id','deletedAt','food','meals','packagingDisposals']) ||
       !str(record.id,100) || !record.id || !str(record.deletedAt,40) ||
       !Number.isFinite(Date.parse(record.deletedAt)) ||
       !Array.isArray(record.meals) || record.meals.length>3000 ||
       !Array.isArray(record.packagingDisposals) || record.packagingDisposals.length>1000)
      fail('Invalid archived food.');
    const meals=record.meals as unknown[];
    const disposals=record.packagingDisposals as unknown[];
    const dayIds=[...new Set([...meals,...disposals].map(r=>obj(r)?.dayId).filter((v):v is string=>str(v,200)&&!!v))];
    const archivedEvents=new Map<string,MealEvent>();
    for(const rawMeal of meals){
      const m=obj(rawMeal);
      if(!m) throw Error('Invalid archived meal event.');
      if(!str(m.eventId,100) || !m.eventId || !str(m.dayId,200) || !MEAL_SLOTS.includes(m.slot as MealSlot)) throw Error('Invalid archived meal event.');
      const eventId=m.eventId as string;
      if(!archivedEvents.has(eventId)) archivedEvents.set(eventId,{id:eventId,dayId:m.dayId as string,slot:m.slot as MealSlot,label:'Archived meal',notes:'',audience:'group',serves:1,heated:false,requirements:[],scenarioId:DEFAULT_MEAL_SCENARIO});
    }
    const archive=validateFoodPlan({foods:[record.food],meals,mealEvents:[...archivedEvents.values()],packagingDisposals:disposals},dayIds,[]);
    const archivedMeals=archive.meals;
    if(archive.foods.length!==1 || archive.foods[0].id!==record.id) fail('Invalid archived food ID.');
    return {id:record.id as string,deletedAt:record.deletedAt as string,food:archive.foods[0],
      meals:archivedMeals,packagingDisposals:archive.packagingDisposals??[]};
  });
}
/** Parse strictly on save/import. Cross references may be absent after an itinerary edit; caller supplies current IDs. */
export function validateFoodPlan(value: unknown, days: readonly string[], points: readonly Pick<FoodStop, 'id' | 'kind'>[]): FoodPlan {
  const root = obj(value);
  if (!root || !fields(root, ['foods','meals','quick','water','fuelPlan','resupplyPlan','otherConsumables','packagingDisposals','foodTrash','mealEvents','mealScenarios','activeMealScenarioId','mealDayWindows','mealParticipants','mealRepeats'])) throw new Error('Invalid food plan.');
  const foods = requireArray(root.foods, 150, 'food inventory').map(row => {
    if (!fields(row,['id','name','gramsPerUnit','startingUnits','countInPack','unitType','notes','category','customUnit','customUnitPlural','packageGrams','customFields']) || !str(row.id,100) || !row.id ||
        !str(row.name,120) || !row.name.trim() || !(row.gramsPerUnit === null || finite(row.gramsPerUnit,0,100000)) ||
        !finite(row.startingUnits,0,10000) || typeof row.countInPack !== 'boolean' ||
        (row.unitType !== undefined && !FOOD_UNIT_TYPES.includes(row.unitType as FoodUnitType)) ||
        (row.unitType === 'g' && row.gramsPerUnit !== 1) ||
        (row.notes !== undefined && !str(row.notes,300)) ||
        (row.category !== undefined && !FOOD_CATEGORIES.includes(row.category as FoodCategory)) ||
        (row.customUnit !== undefined && (!str(row.customUnit,32) || !row.customUnit.trim())) ||
        (row.unitType === 'custom' && !row.customUnit) ||
        (row.customUnitPlural !== undefined && (!str(row.customUnitPlural,32) || !row.customUnitPlural.trim() || row.unitType !== 'custom')) ||
        (row.customUnit !== undefined && row.unitType !== 'custom') ||
        (row.packageGrams !== undefined && !finite(row.packageGrams,0,10000)) ||
        (row.customFields !== undefined && (!Array.isArray(row.customFields) || row.customFields.length > 8 ||
          !row.customFields.every((field: unknown) => { const v = obj(field); return !!v && fields(v,['label','value']) && str(v.label,40) && !!v.label.trim() && str(v.value,120); }) ||
          new Set(row.customFields.map((field: FoodCustomField) => field.label.toLowerCase().trim())).size !== row.customFields.length))) fail('Invalid food item.');
    return { id: row.id as string, name: (row.name as string).trim(), gramsPerUnit: row.gramsPerUnit as number | null,
      startingUnits: row.startingUnits as number, countInPack: row.countInPack as boolean,
      ...(row.unitType === undefined ? {} : {unitType: row.unitType as FoodUnitType}),
      ...(row.notes === undefined ? {} : {notes: row.notes as string}),
      ...(row.category === undefined ? {} : {category: row.category as FoodCategory}),
      ...(row.customUnit === undefined ? {} : {customUnit: (row.customUnit as string).trim()}),
      ...(row.customUnitPlural === undefined ? {} : {customUnitPlural: (row.customUnitPlural as string).trim()}),
      ...(row.packageGrams === undefined ? {} : {packageGrams: row.packageGrams as number}),
      ...(row.customFields === undefined ? {} : {customFields: (row.customFields as FoodCustomField[]).map(f => ({label:f.label.trim(),value:f.value}))}) };
  });
  unique(foods, 'food');
  const foodIds = new Set(foods.map(item => item.id));
  const dayIds = new Set(days);
  const meals = requireArray(root.meals, 3000, 'meal schedule').map(row => {
    if (!fields(row,['id','dayId','slot','foodId','units','eventId']) || !str(row.id,100) || !row.id ||
      !str(row.dayId,200) || !dayIds.has(row.dayId) || !MEAL_SLOTS.includes(row.slot as MealSlot) ||
      !str(row.foodId,100) || !foodIds.has(row.foodId) || !finite(row.units,0.01,10000) || !str(row.eventId,100) || !row.eventId) fail('Invalid meal or removed itinerary day.');
    return row as unknown as PlannedMeal;
  });
  unique(meals, 'meal');
  // Meal events are required for all active ingredient assignments.
  let mealParticipants:MealParticipant[]|undefined;
  if(root.mealParticipants!==undefined){
    mealParticipants=requireArray(root.mealParticipants,100,'meal participants').map(row=>{
      if(!fields(row,['id','name'])||!str(row.id,100)||!row.id||!str(row.name,80)||!row.name.trim())fail('Invalid meal participant.');
      return {id:row.id as string,name:(row.name as string).trim()};
    });
    unique(mealParticipants,'meal participant');
    if(new Set(mealParticipants.map(p=>p.name.toLowerCase())).size!==mealParticipants.length)fail('Duplicate meal participant name.');
  }
  const participantIds=new Set((mealParticipants??[]).map(p=>p.id));
  let mealScenarios:MealScenario[]|undefined;
  if(root.mealScenarios!==undefined){
    mealScenarios=requireArray(root.mealScenarios,12,'meal scenarios').map(row=>{
      if(!fields(row,['id','name']) || !str(row.id,100) || !row.id || row.id===DEFAULT_MEAL_SCENARIO ||
        !str(row.name,80) || !row.name.trim()) fail('Invalid alternative meal plan.');
      return {id:row.id as string,name:(row.name as string).trim()};
    });
    unique(mealScenarios,'meal scenario');
  }
  const scenarioIds=new Set([DEFAULT_MEAL_SCENARIO,...(mealScenarios??[]).map(x=>x.id)]);
  if(root.activeMealScenarioId!==undefined && (!str(root.activeMealScenarioId,100) || !scenarioIds.has(root.activeMealScenarioId))) fail('Unknown selected meal plan.');
  let mealEvents:MealEvent[]|undefined;
  if(root.mealEvents!==undefined){
    mealEvents=requireArray(root.mealEvents,1500,'meal events').map(row=>{
      if(!fields(row,['id','dayId','slot','label','notes','audience','personName','serves','heated','requirements','scenarioId','repeatKey','overrideKey','portionMode','personId','participantIds','waterLiters']) ||
        !str(row.id,100)||!row.id||!str(row.dayId,200)||!dayIds.has(row.dayId)||
        !MEAL_SLOTS.includes(row.slot as MealSlot)||!str(row.label,80)||!str(row.notes,600)||
        !['group','person'].includes(row.audience as string)||
        (row.personName!==undefined && (!str(row.personName,80)||!row.personName.trim())) ||
        (row.audience==='person' && !row.personName) ||
        !finite(row.serves,1,100,true)||typeof row.heated!=='boolean'||
        (row.waterLiters!==undefined&&!finite(row.waterLiters,0,100))||
        !Array.isArray(row.requirements)||row.requirements.length>5||
        !row.requirements.every((v:unknown)=>MEAL_REQUIREMENTS.includes(v as MealRequirement))||
        new Set(row.requirements).size!==row.requirements.length||
        !str(row.scenarioId,100)||!scenarioIds.has(row.scenarioId)||
        (row.repeatKey!==undefined && (!str(row.repeatKey,100)||!row.repeatKey)) ||
        (row.overrideKey!==undefined && (!str(row.overrideKey,100)||!row.overrideKey||row.repeatKey!==undefined)) ||
        (row.portionMode!==undefined && !['total','per-person'].includes(row.portionMode as string)) ||
        (row.personId!==undefined && (!str(row.personId,100)||!participantIds.has(row.personId))) ||
        (row.personId!==undefined && row.audience!=='person') ||
        (row.participantIds!==undefined && (!Array.isArray(row.participantIds)||row.participantIds.length>100||
          new Set(row.participantIds).size!==row.participantIds.length||
          !row.participantIds.every((id:unknown)=>typeof id==='string'&&participantIds.has(id))||row.audience!=='group')))  fail('Invalid meal event.');
      return row as unknown as MealEvent;
    });
    unique(mealEvents,'meal event');
  }
  const mealEventById=new Map((mealEvents??[]).map(m=>[m.id,m]));
  for(const m of meals){
    const e=mealEventById.get(m.eventId);
    if(!e) throw Error('Meal ingredient references a removed meal.');
    if(e.dayId!==m.dayId || e.slot!==m.slot) fail('Meal ingredient has a mismatched day or slot.');
  }
  // Effective allocations are validated, not only the per-person input quantities.
  for(const chosen of scenarioIds) for(const meal of scheduledMeals({meals,mealEvents,mealParticipants},chosen))
    if(!finite(meal.units,0.01,10000))fail('Group ingredient quantity exceeds the 10,000-unit limit.');
  let mealRepeats:MealRepeatRule[]|undefined;
  if(root.mealRepeats!==undefined){
    mealRepeats=requireArray(root.mealRepeats,250,'meal repeat patterns').map(row=>{
      if(!fields(row,['id','sourceEventId','firstDayId','lastDayId','weekdays','skipDayIds','followTripEnd'])||
         !str(row.id,100)||!row.id||!str(row.sourceEventId,100)||!mealEventById.has(row.sourceEventId)||
         !str(row.firstDayId,200)||!dayIds.has(row.firstDayId)||!str(row.lastDayId,200)||!dayIds.has(row.lastDayId)||
         days.indexOf(row.firstDayId as string)>days.indexOf(row.lastDayId as string)||
         !Array.isArray(row.weekdays)||row.weekdays.length>7||!row.weekdays.length||
         !row.weekdays.every((w:unknown)=>finite(w,0,6,true))||new Set(row.weekdays).size!==row.weekdays.length||
         !Array.isArray(row.skipDayIds)||row.skipDayIds.length>366||
         !row.skipDayIds.every((d:unknown)=>typeof d==='string'&&dayIds.has(d))||new Set(row.skipDayIds).size!==row.skipDayIds.length||
         mealEventById.get(row.sourceEventId)?.repeatKey!==row.id||
         (row.followTripEnd!==undefined&&typeof row.followTripEnd!=='boolean'))fail('Invalid meal repeat pattern.');
      return row as unknown as MealRepeatRule;
    });
    unique(mealRepeats,'meal repeat');
    if(new Set(mealRepeats.map(r=>r.sourceEventId)).size!==mealRepeats.length)fail('Duplicate repeat source.');
  }
  let mealDayWindows:MealDayWindow[]|undefined;
  if(root.mealDayWindows!==undefined){
    mealDayWindows=requireArray(root.mealDayWindows,366,'meal day windows').map(row=>{
      if(!fields(row,['dayId','firstSlot','lastSlot','overnight']) || !str(row.dayId,200)||!dayIds.has(row.dayId)||
         !MEAL_SLOTS.includes(row.firstSlot as MealSlot)||!MEAL_SLOTS.includes(row.lastSlot as MealSlot)||
         MEAL_SLOTS.indexOf(row.firstSlot as MealSlot)>MEAL_SLOTS.indexOf(row.lastSlot as MealSlot)||
         typeof row.overnight!=='boolean') fail('Invalid day meal availability.');
      return row as unknown as MealDayWindow;
    });
    if(new Set(mealDayWindows.map(x=>x.dayId)).size!==mealDayWindows.length) fail('Duplicate day meal availability.');
  }

  const water: WaterPlan | undefined = root.water === undefined ? undefined : validateWaterPlan(root.water,days,points,mealParticipants?.map(p=>p.id)??[]);
  const fuelPlan = root.fuelPlan === undefined ? undefined : validateFuelPlan(root.fuelPlan, days, points.map(p=>p.id), mealParticipants?.map(p=>p.id), mealEvents?.map(e=>e.id)??[]);
  const resupplyPlan = root.resupplyPlan === undefined ? undefined : validateResupplyPlan(root.resupplyPlan, days, points, foods.map(f=>f.id), (mealParticipants??[]).map(p=>p.id));
  const otherConsumables = root.otherConsumables===undefined ? undefined : validateOtherConsumables(root.otherConsumables, (mealParticipants??[]).map(p=>p.id),days,points.map(p=>p.id));
  const unifiedFoodIssues=linkedFoodConflicts(resupplyPlan,foods);
  assertResupplyLedgerLinks(resupplyPlan,water,fuelPlan,days,points);
  if(unifiedFoodIssues.length)fail(unifiedFoodIssues[0]);
  let packagingDisposals: FoodPackagingDisposal[] | undefined;
  if (root.packagingDisposals !== undefined) {
    packagingDisposals = requireArray(root.packagingDisposals,1000,'packaging disposals').map(row => {
      if (!fields(row,['id','dayId','foodId','grams']) || !str(row.id,100) || !row.id ||
          !str(row.dayId,200) || !dayIds.has(row.dayId) || !str(row.foodId,100) || !foodIds.has(row.foodId) ||
          !finite(row.grams,0.01,100000)) fail('Invalid packaging disposal.');
      return row as unknown as FoodPackagingDisposal;
    });
    unique(packagingDisposals,'packaging disposal');
  }
  const foodTrash=root.foodTrash===undefined?undefined:validateFoodTrash(root.foodTrash);
  if(foodTrash && (new Set(foodTrash.map(r=>r.id)).size!==foodTrash.length || foodTrash.some(r=>foodIds.has(r.id)))) fail('Conflicting archived food ID.');
  return { foods, meals,
    ...(root.quick === undefined ? {} : {quick: validateQuickFood(root.quick)}),
    ...(water ? {water} : {}), ...(fuelPlan ? {fuelPlan} : {}), ...(resupplyPlan ? {resupplyPlan} : {}), ...(otherConsumables ? {otherConsumables} : {}), ...(packagingDisposals ? {packagingDisposals} : {}), ...(foodTrash ? {foodTrash} : {}), ...(mealEvents ? {mealEvents} : {}), ...(mealScenarios ? {mealScenarios} : {}), ...(root.activeMealScenarioId!==undefined ? {activeMealScenarioId:root.activeMealScenarioId as string} : {}), ...(mealDayWindows ? {mealDayWindows} : {}), ...(mealParticipants ? {mealParticipants} : {}), ...(mealRepeats ? {mealRepeats} : {}) };
}
/** Non-throwing read for current saved builds. Unsupported fields are not retained. */
export function readFoodPlan(logistics: unknown): FoodPlan {
  const root = obj(logistics);
  const raw = root ? obj(root.phase7) : null;
  if (!raw) return emptyFoodPlan();
  // Read without day/route validation; model reports references that have become stale.
  // The saving server action performs strict validation against DB day/waypoint IDs.
  const foods = Array.isArray(raw.foods) ? raw.foods.slice(0,150).filter(obj).flatMap(x => {
    if (!str(x.id,100) || !x.id || !str(x.name,120) || !x.name.trim() ||
        !(x.gramsPerUnit === null || finite(x.gramsPerUnit,0,100000)) || !finite(x.startingUnits,0,10000) || typeof x.countInPack !== 'boolean' ||
        (x.unitType !== undefined && !FOOD_UNIT_TYPES.includes(x.unitType as FoodUnitType)) ||
        (x.unitType === 'g' && x.gramsPerUnit !== 1) ||
        (x.notes !== undefined && !str(x.notes,300)) ||
        (x.category !== undefined && !FOOD_CATEGORIES.includes(x.category as FoodCategory)) ||
        (x.customUnit !== undefined && (!str(x.customUnit,32) || !x.customUnit.trim())) ||
        (x.unitType === 'custom' && !x.customUnit) ||
        (x.customUnitPlural !== undefined && (!str(x.customUnitPlural,32) || !x.customUnitPlural.trim() || x.unitType !== 'custom')) ||
        (x.customUnit !== undefined && x.unitType !== 'custom') ||
        (x.packageGrams !== undefined && !finite(x.packageGrams,0,10000)) ||
        (x.customFields !== undefined && (!Array.isArray(x.customFields) || x.customFields.length > 8 ||
          !x.customFields.every((field: unknown) => { const v=obj(field); return !!v && fields(v,['label','value']) && str(v.label,40) && !!v.label.trim() && str(v.value,120); }) ||
          new Set(x.customFields.map((field: FoodCustomField) => field.label.toLowerCase().trim())).size !== x.customFields.length))) return [];
    return [{id:x.id, name:x.name, gramsPerUnit:x.gramsPerUnit, startingUnits:x.startingUnits,
      countInPack:x.countInPack, ...(x.unitType===undefined?{}:{unitType:x.unitType}),
      ...(x.notes===undefined?{}:{notes:x.notes}),
      ...(x.category===undefined?{}:{category:x.category}),
      ...(x.customUnit===undefined?{}:{customUnit:x.customUnit}),
      ...(x.customUnitPlural===undefined?{}:{customUnitPlural:x.customUnitPlural}),
      ...(x.packageGrams===undefined?{}:{packageGrams:x.packageGrams}),
      ...(x.customFields===undefined?{}:{customFields:x.customFields})} as FoodItem];
  }) : [];
  const validFoods = new Set(foods.map(f=>f.id));
  const meals = Array.isArray(raw.meals) ? raw.meals.slice(0,3000).filter(obj).flatMap(x =>
    str(x.id,100) && x.id && str(x.eventId,100) && x.eventId && str(x.dayId,200) && str(x.foodId,100) && validFoods.has(x.foodId) && MEAL_SLOTS.includes(x.slot as MealSlot) && finite(x.units,0.01,10000) ? [{id:x.id,eventId:x.eventId,dayId:x.dayId,slot:x.slot,foodId:x.foodId,units:x.units} as PlannedMeal] : []) : [];
  // Only grouped meals are supported. Orphaned or old-format rows are ignored on read.
  const mealScenarios=Array.isArray(raw.mealScenarios) ? raw.mealScenarios.slice(0,12).filter(obj).flatMap(x=>
    str(x.id,100)&&x.id && x.id!==DEFAULT_MEAL_SCENARIO && str(x.name,80)&&x.name.trim() ? [{id:x.id,name:x.name.trim()} as MealScenario]:[]):undefined;
  const scenarioIds=new Set([DEFAULT_MEAL_SCENARIO,...(mealScenarios??[]).map(m=>m.id)]);
  const activeMealScenarioId=str(raw.activeMealScenarioId,100)&&scenarioIds.has(raw.activeMealScenarioId) ? raw.activeMealScenarioId : DEFAULT_MEAL_SCENARIO;
  const mealEvents=Array.isArray(raw.mealEvents) ? raw.mealEvents.slice(0,1500).filter(obj).flatMap(x=>{
    if(!str(x.id,100)||!x.id||!str(x.dayId,200)||!MEAL_SLOTS.includes(x.slot as MealSlot)||
       !str(x.label,80)||!str(x.notes,600)||!['group','person'].includes(x.audience as string)||
       (x.audience==='person' && (!str(x.personName,80)||!x.personName.trim()))||
       !finite(x.serves,1,100,true)||typeof x.heated!=='boolean'||
       (x.waterLiters!==undefined&&!finite(x.waterLiters,0,100))||
       !Array.isArray(x.requirements)||x.requirements.length>5||
       !x.requirements.every((r:unknown)=>MEAL_REQUIREMENTS.includes(r as MealRequirement))||
       !str(x.scenarioId,100)||!scenarioIds.has(x.scenarioId)||
       (x.portionMode!==undefined && !['total','per-person'].includes(x.portionMode as string))||
       (x.overrideKey!==undefined && !str(x.overrideKey,100))||
       (x.personId!==undefined && !str(x.personId,100))||
       (x.participantIds!==undefined && (!Array.isArray(x.participantIds)||x.participantIds.some((p:unknown)=>!str(p,100))))) return [];
    return [x as unknown as MealEvent];
  }):undefined;
  const mealParticipants=Array.isArray(raw.mealParticipants) ? raw.mealParticipants.slice(0,100).filter(obj).flatMap(x=>
    str(x.id,100)&&x.id&&str(x.name,80)&&x.name.trim()?[{id:x.id,name:x.name.trim()} as MealParticipant]:[]):undefined;
  const validParticipants=new Set((mealParticipants??[]).map(p=>p.id));
  const cleanEvents=(mealEvents??[]).filter(e=>(!e.personId||validParticipants.has(e.personId))&&
     (!e.participantIds||e.participantIds.every(id=>validParticipants.has(id))));
  const eventById=new Map(cleanEvents.map(e=>[e.id,e]));
  const validMeals=meals.filter(m=>eventById.has(m.eventId) && eventById.get(m.eventId)?.dayId===m.dayId && eventById.get(m.eventId)?.slot===m.slot);
  const mealRepeats=Array.isArray(raw.mealRepeats) ? raw.mealRepeats.slice(0,250).filter(obj).flatMap(x=>
    str(x.id,100)&&x.id&&str(x.sourceEventId,100)&&eventById.get(x.sourceEventId)?.repeatKey===x.id&&
    str(x.firstDayId,200)&&str(x.lastDayId,200)&&Array.isArray(x.weekdays)&&x.weekdays.length>0&&
    x.weekdays.every((w:unknown)=>finite(w,0,6,true))&&Array.isArray(x.skipDayIds)&&
    x.skipDayIds.every((d:unknown)=>str(d,200))?[x as unknown as MealRepeatRule]:[]):undefined;
  const mealDayWindows=Array.isArray(raw.mealDayWindows) ? raw.mealDayWindows.slice(0,366).filter(obj).flatMap(x=>
    str(x.dayId,200)&&MEAL_SLOTS.includes(x.firstSlot as MealSlot)&&MEAL_SLOTS.includes(x.lastSlot as MealSlot)&&
    MEAL_SLOTS.indexOf(x.firstSlot as MealSlot)<=MEAL_SLOTS.indexOf(x.lastSlot as MealSlot)&&typeof x.overnight==='boolean'
      ? [x as unknown as MealDayWindow]:[]):undefined;
  let quick: QuickFoodPreferences | undefined;
  try { if (raw.quick !== undefined) quick = validateQuickFood(raw.quick); } catch { quick = { ...DEFAULT_QUICK_FOOD }; }
  const water = readWaterPlan(raw.water);
  const fuelPlan = readFuelPlan(raw.fuelPlan);
  const resupplyPlan = readResupplyPlan(raw.resupplyPlan);
  const otherConsumables = readOtherConsumables(raw.otherConsumables);
  const packagingDisposals = Array.isArray(raw.packagingDisposals) ? raw.packagingDisposals.slice(0,1000).filter(obj).flatMap(x =>
    str(x.id,100) && x.id && str(x.dayId,200) && str(x.foodId,100) && validFoods.has(x.foodId) && finite(x.grams,0.01,100000)
      ? [x as unknown as FoodPackagingDisposal] : []) : undefined;
  let foodTrash:FoodTrashRecord[]|undefined;
  if (Array.isArray(raw.foodTrash)) {
    const retained:FoodTrashRecord[]=[];
    for(const entry of raw.foodTrash.slice(0,30)) {
      try {const cleaned=validateFoodTrash([entry])[0];if(!validFoods.has(cleaned.id) && !retained.some(r=>r.id===cleaned.id))retained.push(cleaned);}catch{/* ignore corrupt archived entries */}
    }
    foodTrash=retained;
  }
  return {foods,meals:validMeals,...(quick ? {quick} : {}),...(water ? {water} : {}),...(fuelPlan ? {fuelPlan} : {}),...(resupplyPlan ? {resupplyPlan} : {}),...(otherConsumables ? {otherConsumables} : {}),...(packagingDisposals ? {packagingDisposals} : {}),...(foodTrash ? {foodTrash} : {}),...(mealEvents ? {mealEvents:cleanEvents} : {}),...(mealScenarios ? {mealScenarios} : {}),...(mealParticipants ? {mealParticipants} : {}),...(mealRepeats ? {mealRepeats} : {}),...(raw.activeMealScenarioId !== undefined && str(raw.activeMealScenarioId,100) && scenarioIds.has(raw.activeMealScenarioId) ? {activeMealScenarioId} : {}),...(mealDayWindows ? {mealDayWindows} : {})};
}

export type FoodForecastDay = {
  dayId: string; day: number; foodAddedGrams: number; fuelAddedGrams: number;
  foodConsumedGrams: number; fuelConsumedGrams: number; foodStartGrams: number | null;
  foodEndGrams: number | null; fuelStartGrams: number; fuelEndGrams: number;
  packStartKnownGrams: number; packEndKnownGrams: number; unknownFoodWeights: boolean;
  shortfalls: { foodId: string; missingUnits: number }[]; fuelShortfallGrams: number; fuelUncertain?: boolean;
  meals: number; heated: number; packagingStartGrams: number; packagingEndGrams: number; packagingDisposedGrams: number; packagingDisposalShortfallGrams: number; packagingWasteEndGrams: number;
  foodResupplyUncertain?: boolean; unifiedFoodAddedGrams?: number; foodPeakKnownGrams?: number;
  otherStartKnownGrams?:number; otherEndKnownGrams?:number; otherPeakKnownGrams?:number; otherUnknown?:boolean; otherUsedKnownGrams?:number; otherReplenishedKnownGrams?:number; otherDiscardedKnownGrams?:number;
  waterStartLiters: number; waterEndLiters: number; waterRefilledLiters: number;
  waterUsedLiters: number; waterShortfallLiters: number; waterPeakLiters?: number; packPeakKnownGrams?: number;
};
export type FoodPickupTrace = {eventId:string;lineId:string;dayId:string;foodId:string;quantity:number|null;before:number;after:number;uncertain:boolean};
export type FoodForecast = {
  days: FoodForecastDay[]; startingFoodKnownGrams: number; missingFoodWeights: boolean;
  initialCarriedKnownGrams: number; fuelNeededGrams: number; fuelTargetWithReserveGrams: number;
  totalFuelSuppliedGrams: number; fuelUncertain?: boolean; orphanedMeals: number; startingPackagingGrams: number;
  foodPickupTrace?: FoodPickupTrace[]; otherStartingKnownGrams?:number; otherHasUnknownMass?:boolean;
};
/** All quantities are user-provided planning assumptions. Never imply adequate diet or fuel availability. */
export function projectFoodPlan(plan: FoodPlan, dayIds: readonly string[], route: readonly FoodStop[], baseGrams: number, builderConsumablesGrams: number): FoodForecast {
  const otherMass=projectOtherStartingMass(plan.otherConsumables);
  const otherForecast=projectOtherConsumables(plan.otherConsumables,dayIds,plan.resupplyPlan?.events??[]);
  const quantities = new Map(plan.foods.map(f=>[f.id,f.startingUnits]));
  // Each pickup is a separate package lot. A finished Day 1 rice bag must not
  // make a still-full Day 3 resupply bag eligible for disposal.
  type FoodLot = { initial:number; remaining:number; consumed:number; packaging:number; discarded:number; bulk:boolean; unitGrams:number };
  const lots = new Map<string,FoodLot[]>();
  const packageMassFor = (food:FoodItem,qty:number):number =>
    !food.countInPack || qty<=0 ? 0 :
      (food.unitType==='g' ? 1 : Math.ceil(qty-1e-9))*(food.packageGrams??0);
  const addLot=(food:FoodItem,qty:number) => {
    if(qty<=0||!food.countInPack) return;
    const lot:FoodLot={initial:qty,remaining:qty,consumed:0,packaging:packageMassFor(food,qty),
      discarded:0,bulk:food.unitType==='g',unitGrams:food.packageGrams??0};
    lots.set(food.id,[...(lots.get(food.id)??[]),lot]);
  };
  for(const food of plan.foods) addLot(food,food.startingUnits);
  const packagingMass=()=>[...lots.values()].flat().reduce((sum,l)=>sum+l.packaging-l.discarded,0);
  const eligibleWaste=(lot:FoodLot)=>Math.max(0,
    Math.min(lot.packaging,lot.bulk ? (lot.remaining<=1e-9?lot.packaging:0) :
      (lot.remaining<=1e-9 ? lot.packaging : Math.floor(lot.consumed+1e-9)*lot.unitGrams)) - lot.discarded);
  const wasteMass=()=>[...lots.values()].flat().reduce((sum,l)=>sum+eligibleWaste(l),0);
  const consumeLots=(foodId:string,requested:number)=>{
    let left=requested;
    for(const lot of lots.get(foodId)??[]) {
      if(left<=1e-9) break;
      const eaten=Math.min(lot.remaining,left);
      lot.remaining=Math.max(0,lot.remaining-eaten);
      lot.consumed+=eaten;
      left-=eaten;
    }
  };
  const discardWaste=(foodId:string,requested:number)=>{
    let left=requested;
    for(const lot of lots.get(foodId)??[]) {
      if(left<=1e-9) break;
      const discarded=Math.min(left,eligibleWaste(lot));
      lot.discarded+=discarded;left-=discarded;
    }
    return requested-left;
  };
  const startingPackagingGrams=packagingMass();
  const items = new Map(plan.foods.map(f=>[f.id,f]));
  const index = new Map(dayIds.map((id,i)=>[id,i]));
  const mealsByDay = new Map<number,PlannedMeal[]>();
  let orphanedMeals=0;
  for (const meal of scheduledMeals(plan)) {
    const day=index.get(meal.dayId);
    if (day===undefined) {orphanedMeals++;continue;}
    mealsByDay.set(day,[...(mealsByDay.get(day)||[]),meal]);
  }
  const included = plan.foods.filter(f=>f.countInPack);
  const arrivals=linkedFoodArrivals(plan.resupplyPlan);
  const activeArrivals=arrivals.filter(a=>a.quantity===null||a.quantity>0);
  const arrivalByDay=new Map<string,FoodArrival[]>();
  for(const arrival of activeArrivals) arrivalByDay.set(arrival.dayId,[...(arrivalByDay.get(arrival.dayId)??[]),arrival]);
  const foodPickupTrace:FoodPickupTrace[]=[];
  const missingFoodWeights = included.some(f=>f.gramsPerUnit===null && f.startingUnits>0) || activeArrivals.some(a=>items.get(a.foodId)?.countInPack && items.get(a.foodId)?.gramsPerUnit===null);
  const foodMass = (): number => included.reduce((sum,f)=>sum+(quantities.get(f.id)||0)*(f.gramsPerUnit??0),0) + packagingMass();
  const startingFoodKnownGrams = foodMass();
  const integrated=materializeResupplyLedgers(plan.resupplyPlan,plan.water,plan.fuelPlan,dayIds,route);
  const detailedFuel=integrated.fuel ? projectFuelPlan(integrated.fuel, dayIds) : null;
  let fuel=0;
  let water=plan.water?.startingLiters ?? 0;
  const advancedWater=integrated.water?projectWaterPlan(integrated.water,dayIds,route):null;
  const fuelNeededGrams=detailedFuel?.totalRequestedKnownGrams??0;
  const totalFuelSuppliedGrams=detailedFuel?.totalSuppliedKnownGrams??0;
  const other=builderConsumablesGrams;
  const fuelWeight = (day:number, phase:'start'|'end') => {
    const row=detailedFuel?.days[day];
    if(!row) return 0;
    return (detailedFuel?.countContentsInPack ? (phase==='start'?row.knownStartGrams:row.knownEndGrams) : 0)
      + (phase==='start'?row.tareMassStartGrams:row.tareMassEndGrams);
  };
  const days:FoodForecastDay[]=[];
  let foodInventoryUncertain=false;
  for (let i=0;i<dayIds.length;i++) {
    let foodAddedGrams=0,fuelAddedGrams=0;
    const waterRefilledLiters=advancedWater?.days[i]?.refilledLiters??0;
    water=advancedWater?.days[i]?.startLiters??water;
    const waterStartLiters=water;
    const fuelRow=detailedFuel?.days[i];
    if(fuelRow)fuelAddedGrams=fuelRow.addedKnownGrams;
    const foodStart=foodMass(),fuelStart=fuelRow?.knownStartGrams??fuel,packagingStartGrams=packagingMass();
    const otherDay=otherForecast.days[i];
    const otherStartKnown=otherDay?.knownStartGrams??otherMass.knownGrams;
    const otherEndKnown=otherDay?.knownEndGrams??otherStartKnown;
    const waterMass=() => plan.water?.countInPack ? water*1000 : 0;
    const packStartKnownGrams=baseGrams+other+otherStartKnown+foodStart+fuelWeight(i,"start")+waterMass();
    let foodConsumedGrams=0,fuelConsumedGrams=0,fuelShortfallGrams=0,unifiedFoodAddedGrams=0;
    let foodResupplyUncertain:boolean=foodInventoryUncertain;
    let foodPeakKnownGrams=foodStart;
    const shortfalls:{foodId:string;missingUnits:number}[]=[];
    const meals = mealsByDay.get(i)||[];
    const heatedEvents=new Set<string>();
    // Snacks lack a guaranteed meal time; conservatively place them before all pickups.
    // Named breakfast/lunch/dinner meals are separated by explicit pickup anchors.
    const applyArrival=(arrival:FoodArrival)=>{
      const before=quantities.get(arrival.foodId)??0;
      if(arrival.uncertain)foodResupplyUncertain=true;
      const item=items.get(arrival.foodId);
      const credited=arrival.quantity??0;
      if(credited>0&&item){
        quantities.set(arrival.foodId,before+credited);
        addLot(item,credited);
        if(item.countInPack){
          const added=credited*(item.gramsPerUnit??0)+packageMassFor(item,credited);
          foodAddedGrams+=added;unifiedFoodAddedGrams+=added;
          foodPeakKnownGrams=Math.max(foodPeakKnownGrams,foodMass());
        }
      }
      foodPickupTrace.push({eventId:arrival.eventId,lineId:arrival.lineId,dayId:dayIds[i],foodId:arrival.foodId,
        quantity:arrival.quantity,before,after:quantities.get(arrival.foodId)??before,uncertain:arrival.uncertain});
    };
    const arrivalsForDay=arrivalByDay.get(dayIds[i])??[];
    const processPhase=(phase:number)=>{
      for(const arrival of arrivalsForDay)if(foodPositionIndex(arrival.position)===phase)applyArrival(arrival);
    };
    const mealSlotOrder:{[key in MealSlot]:number}={snacks:-1,breakfast:1,lunch:3,dinner:5};
    const orderedMeals=[...meals].sort((a,b)=>mealSlotOrder[a.slot]-mealSlotOrder[b.slot]);
    let currentPhase=-1;
    for(const meal of orderedMeals) {
      const phase=mealSlotOrder[meal.slot];
      for(let p=currentPhase+1;p<phase;p++) if(p>=0&&p%2===0)processPhase(p);
      currentPhase=phase;
      const available=quantities.get(meal.foodId)||0;
      const eaten=Math.min(available,meal.units);
      const remaining=Math.max(0,available-eaten);
      quantities.set(meal.foodId,remaining);
      const item=items.get(meal.foodId);
      if (item?.countInPack && eaten>0) consumeLots(item.id,eaten);
      if (eaten<meal.units) shortfalls.push({foodId:meal.foodId,missingUnits:Number((meal.units-eaten).toFixed(2))});
      if (item?.countInPack) foodConsumedGrams+=eaten*(item.gramsPerUnit??0);
      const heated=!!plan.mealEvents?.find(e=>e.id===meal.eventId)?.heated;
      if (heated && !heatedEvents.has(meal.eventId)) {
        heatedEvents.add(meal.eventId);
      }
    }
    // Apply any pickup positions after the final meal (including a day with no meals).
    for(let p=currentPhase+1;p<=6;p++)if(p>=0&&p%2===0)processPhase(p);
    if(fuelRow){
      fuel=fuelRow.knownEndGrams;
      fuelConsumedGrams=fuelRow.fulfilledGrams;
      fuelShortfallGrams=fuelRow.shortfallGrams??0;
    }
    const waterUsedLiters=advancedWater?.days[i]?.usedLiters??0;
    const waterShortfallLiters=advancedWater?.days[i]?.shortfallLiters??0;
    water=advancedWater?.days[i]?.endLiters??water;
    let packagingDisposedGrams=0,packagingDisposalShortfallGrams=0;
    for (const disposal of plan.packagingDisposals?.filter(p=>p.dayId===dayIds[i])??[]) {
      const used=discardWaste(disposal.foodId,disposal.grams);
      packagingDisposedGrams+=used;
      packagingDisposalShortfallGrams+=Math.max(0,disposal.grams-used);
    }
    foodInventoryUncertain=foodResupplyUncertain;
    days.push({dayId:dayIds[i],day:i+1,otherStartKnownGrams:otherStartKnown,otherEndKnownGrams:otherEndKnown,otherPeakKnownGrams:otherDay?.peakKnownGrams??otherStartKnown,otherUnknown:otherDay?.unknownDuringDay??otherMass.hasUnknownMass,otherUsedKnownGrams:otherDay?.consumedKnownGrams??0,otherReplenishedKnownGrams:otherDay?.replenishedKnownGrams??0,otherDiscardedKnownGrams:otherDay?.discardedKnownGrams??0,foodAddedGrams,fuelAddedGrams,foodConsumedGrams,fuelConsumedGrams,
      foodStartGrams:missingFoodWeights?null:foodStart,foodEndGrams:missingFoodWeights?null:foodMass(),
      fuelStartGrams:fuelStart,fuelEndGrams:fuel,packStartKnownGrams,
      ...(fuelRow ? {fuelUncertain:fuelRow.uncertain} : {}),
      packEndKnownGrams:baseGrams+other+otherEndKnown+foodMass()+fuelWeight(i,"end")+waterMass(),
      unknownFoodWeights:missingFoodWeights,shortfalls,fuelShortfallGrams,
      ...(arrivalByDay.has(dayIds[i])||foodResupplyUncertain ? {
        ...(foodResupplyUncertain?{foodResupplyUncertain:true}:{}),
        ...(arrivalByDay.has(dayIds[i])?{unifiedFoodAddedGrams,foodPeakKnownGrams}:{})
      }:{}),meals:new Set(meals.map(m=>m.eventId??m.id)).size,heated:heatedEvents.size,
      packagingStartGrams,packagingEndGrams:packagingMass(),packagingDisposedGrams,packagingDisposalShortfallGrams,
      packagingWasteEndGrams:wasteMass(),
      waterStartLiters,waterEndLiters:water,waterRefilledLiters,waterUsedLiters,waterShortfallLiters,
      ...((advancedWater || fuelRow?.peakCarriedFuelMassGrams !== undefined || arrivalByDay.has(dayIds[i]) || !!plan.otherConsumables?.events?.length) ? {
        ...(advancedWater ? {waterPeakLiters:advancedWater.days[i]?.peakLiters??waterStartLiters}:{}),
        // Conservative upper bound: water and fuel peaks could occur at different moments.
        packPeakKnownGrams:packStartKnownGrams+
          Math.max(0,foodPeakKnownGrams-foodStart)+
          Math.max(0,(otherDay?.peakKnownGrams??otherStartKnown)-otherStartKnown)+
          Math.max(0,((advancedWater?.days[i]?.peakLiters??waterStartLiters)-waterStartLiters))*1000*(plan.water?.countInPack?1:0)+
          Math.max(0,(fuelRow?.peakCarriedFuelMassGrams??fuelWeight(i,'start'))-fuelWeight(i,'start'))
      } : {})});
  }
  return { days, startingFoodKnownGrams, missingFoodWeights, initialCarriedKnownGrams:baseGrams+builderConsumablesGrams+otherMass.knownGrams+startingFoodKnownGrams+
      (detailedFuel ? ((detailedFuel.countContentsInPack?detailedFuel.initialKnownGrams:0)+detailedFuel.initialTareKnownGrams) : 0)+
      (plan.water?.countInPack?(plan.water.containers??[]).reduce((n,c)=>n+c.startingLiters,0)*1000:0),
    fuelNeededGrams,fuelTargetWithReserveGrams:fuelNeededGrams+(plan.fuelPlan?.reserveGrams??0),totalFuelSuppliedGrams,
    ...(detailedFuel ? {fuelUncertain:detailedFuel.hasUnknownStartingFuel||detailedFuel.hasUnknownDemand} : {}),orphanedMeals,startingPackagingGrams,otherStartingKnownGrams:otherMass.knownGrams,otherHasUnknownMass:otherMass.hasUnknownMass||otherForecast.days.some(d=>d.unknownDuringDay),
    ...(foodPickupTrace.length?{foodPickupTrace}:{} ) };
}


