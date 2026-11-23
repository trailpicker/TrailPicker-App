/** Pure, deterministic inventory calculations and naming. No React, no browser APIs. */
import { scheduledMeals, type FoodItem, type FoodPlan, type FoodUnitType } from './food-plan';
import { linkedFoodArrivals } from './resupply-food';

export const FOOD_UNIT_LABELS: Record<FoodUnitType, string> = {
  item: 'item', bar: 'bar', packet: 'packet', pouch: 'pouch',
  serving: 'serving', piece: 'piece', bag: 'bag', custom: 'unit', g: 'g',
};
const PLURALS: Record<FoodUnitType, string> = {
  item: 'items', bar: 'bars', packet: 'packets', pouch: 'pouches',
  serving: 'servings', piece: 'pieces', bag: 'bags', custom: 'units', g: 'g',
};
export const FOOD_UNIT_OPTION_LABELS: Record<FoodUnitType, string> = {
  item: 'Items', bar: 'Bars', packet: 'Packets', pouch: 'Pouches',
  serving: 'Servings', piece: 'Pieces', bag: 'Bags', custom: 'Custom unit', g: 'Bulk (grams)',
};
export const FOOD_CATEGORY_LABELS = {
  breakfast:'Breakfast', lunch:'Lunch', dinner:'Dinner', snack:'Snacks',
  ingredient:'Ingredients', drink:'Drinks', other:'Other',
} as const;

export const rounded = (n:number): number => Number(n.toFixed(3));
export function normalizeFoodName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
}
export function foodQuantityLabel(food: Pick<FoodItem, 'unitType'|'customUnit'|'customUnitPlural'>, quantity: number): string {
  const unit = food.unitType ?? 'item';
  const clean = String(rounded(quantity));
  if (unit === 'g') return `${clean} g`;
  const singular = unit === 'custom' ? (food.customUnit?.trim() || 'unit') : FOOD_UNIT_LABELS[unit];
  const plural = unit === 'custom' ? (food.customUnitPlural?.trim() || `${food.customUnit?.trim() || 'unit'}s`) : PLURALS[unit];
  return `${clean} ${quantity === 1 ? singular : plural}`;
}
export function foodPackagingWeight(food: FoodItem, units: number): number {
  if (!food.countInPack || units <= 0) return 0;
  return (food.unitType === 'g' ? 1 : Math.ceil(units-1e-9)) * (food.packageGrams ?? 0);
}
export function foodPackedWeight(food: FoodItem): number {
  return (food.countInPack ? food.startingUnits * (food.gramsPerUnit ?? 0) : 0) + foodPackagingWeight(food,food.startingUnits);
}
export type FoodInventoryBalance = {
  foodId: string; packed: number; scheduled: number; restock: number;
  available: number; unassigned: number; shortfall: number;
  knownWeightGrams: number; packagingWeightGrams: number; weightUnknown: boolean;
  supplyUncertain?:boolean;
};
/** Trip-wide allocation. Resupply amounts are NOT necessarily available on earlier days. */
export function foodInventoryBalances(plan: Pick<FoodPlan, 'foods' | 'meals' | 'mealEvents' | 'activeMealScenarioId' | 'resupplyPlan'>): FoodInventoryBalance[] {
  const meals = new Map<string, number>();
  const resupply = new Map<string, number>();
  const uncertain=new Set(linkedFoodArrivals(plan.resupplyPlan).filter(a=>a.uncertain).map(a=>a.foodId));
  for (const m of scheduledMeals(plan)) meals.set(m.foodId, (meals.get(m.foodId) ?? 0) + m.units);
  for (const arrival of linkedFoodArrivals(plan.resupplyPlan)) if (arrival.quantity!==null && arrival.quantity>0)
    resupply.set(arrival.foodId, (resupply.get(arrival.foodId)??0)+arrival.quantity);
  return plan.foods.map(food => {
    const packed = food.startingUnits;
    const scheduled = meals.get(food.id) ?? 0;
    const restock = resupply.get(food.id) ?? 0;
    const available = packed + restock;
    return {
      foodId: food.id, packed, scheduled, restock, available,
      unassigned: Math.max(0, rounded(available - scheduled)),
      shortfall: Math.max(0, rounded(scheduled - available)),
      knownWeightGrams: foodPackedWeight(food),
      packagingWeightGrams: foodPackagingWeight(food,food.startingUnits),
      weightUnknown: food.countInPack && food.gramsPerUnit === null && packed > 0,
      ...(uncertain.has(food.id)?{supplyUncertain:true}:{}),
    };
  });
}

/** Batch changes are immutable; all linked meal/resupply IDs remain stable. */
export type FoodBatchEdit = {
  category?: FoodItem['category']; quantityMode?: 'add'|'set'; quantity?: number;
  gramsPerUnit?: number | null;
};
export function applyFoodBatch(foods: readonly FoodItem[], selected: ReadonlySet<string>, edit: FoodBatchEdit): FoodItem[] {
  return foods.map(food => {
    if (!selected.has(food.id)) return food;
    const next={...food};
    if (edit.category !== undefined) next.category=edit.category;
    if (edit.quantityMode && edit.quantity !== undefined) {
      if (!Number.isFinite(edit.quantity) || (edit.quantityMode === 'set' && edit.quantity < 0)) throw Error('Invalid batch quantity.');
      const n=edit.quantityMode === 'add' ? food.startingUnits + edit.quantity : edit.quantity;
      next.startingUnits=Math.max(0,Math.min(10000,rounded(n)));
    }
    if (edit.gramsPerUnit !== undefined && food.unitType !== 'g') {
      if (edit.gramsPerUnit !== null && (!Number.isFinite(edit.gramsPerUnit) || edit.gramsPerUnit < 0 || edit.gramsPerUnit > 100000)) throw Error('Invalid batch content weight.');
      next.gramsPerUnit=edit.gramsPerUnit;
    }
    return next;
  });
}

/** Convert measurement systems without corrupting references in planned meals or resupplies. */
export function convertFoodMeasurement(plan: FoodPlan, id:string, unitType:FoodUnitType): FoodPlan {
  const item=plan.foods.find(f=>f.id===id);
  if(!item || (item.unitType??'item')===unitType) return plan;
  const old=item.unitType??'item';
  if((old==='g')!==(unitType==='g') &&
    (plan.meals.some(m=>m.foodId===id) || plan.resupplyPlan?.events.some(e=>e.foodInventoryLinked&&e.lines.some(l=>l.foodId===id)))) {
    throw Error('Remove or reassign scheduled meals and resupplies before converting to or from bulk grams.');
  }
  const foods=plan.foods.map(f=>{
    if(f.id!==id) return f;
    const {customUnit:_custom,customUnitPlural:_plural,...rest}=f;void _custom;void _plural;
    if(unitType==='g') return {...rest,unitType,startingUnits:f.gramsPerUnit===null?0:Math.min(10000,rounded(f.startingUnits*f.gramsPerUnit)),gramsPerUnit:1};
    if(old==='g') return {...rest,unitType,startingUnits:1,gramsPerUnit:null,...(unitType==='custom'?{customUnit:'portion'}:{})};
    return {...rest,unitType,...(unitType==='custom'?{customUnit:'portion'}:{})};
  });
  return {...plan,foods};
}

/** Removing a food detaches its meal and current Resupply references. */
export function removeFoodsAndReferences(plan:FoodPlan, ids:ReadonlySet<string>):FoodPlan {
  return {
    ...plan,
    foods:plan.foods.filter(f=>!ids.has(f.id)),
    meals:plan.meals.filter(m=>!ids.has(m.foodId)),
    resupplyPlan:plan.resupplyPlan?{...plan.resupplyPlan,events:plan.resupplyPlan.events.map(e=>({
      ...e,lines:e.lines.filter(line=>!line.foodId||!ids.has(line.foodId))
    }))}:undefined,
    packagingDisposals:plan.packagingDisposals?.filter(d=>!ids.has(d.foodId)),
  };
}

/** Archive is persistent and contains only meal and packaging references. */
export function archiveFoods(plan:FoodPlan, ids:ReadonlySet<string>,deletedAt:string):FoodPlan {
  const toArchive=plan.foods.filter(f=>ids.has(f.id));
  if(!toArchive.length) return plan;
  const trash=(plan.foodTrash??[]).filter(t=>!ids.has(t.id));
  const entries=toArchive.map(food=>({
    id:food.id,deletedAt,food:{...food,...(food.customFields?{customFields:food.customFields.map(f=>({...f}))}:{})},
    meals:plan.meals.filter(m=>m.foodId===food.id).map(m=>({...m})),
    packagingDisposals:(plan.packagingDisposals??[]).filter(d=>d.foodId===food.id).map(d=>({...d})),
  }));
  const nextTrash=[...trash,...entries];
  if(nextTrash.length>30) throw Error('Trip trash is full (30 archived foods). Permanently remove an old archive before continuing.');
  if(JSON.stringify(nextTrash).length>200000) throw Error('Archived food data exceeds the safety limit. Clear old archives or reduce linked entries first.');
  const removed=removeFoodsAndReferences(plan,ids);
  const {packagingDisposals,...remaining}=removed;
  return {...remaining,...(packagingDisposals?{packagingDisposals}:{}),foodTrash:nextTrash};
}
export function restoreArchivedFood(
  plan:FoodPlan,id:string,dayIds:ReadonlySet<string>,
  newId:()=>string,
):{plan:FoodPlan;restoredMeals:number;skippedMeals:number}{
  const archive=plan.foodTrash?.find(t=>t.id===id);
  if(!archive) throw Error('Archived food was not found.');
  if(plan.foods.length>=150 || plan.foods.some(f=>f.id===id)) throw Error('Cannot restore food: inventory is full or its ID is in use.');
  const events=new Map((plan.mealEvents??[]).map(x=>[x.id,x]));
  const linkedMeals=archive.meals.filter(m=>dayIds.has(m.dayId)&&events.get(m.eventId)?.dayId===m.dayId&&events.get(m.eventId)?.slot===m.slot).slice(0,Math.max(0,3000-plan.meals.length));
  const linkedDisposals=archive.packagingDisposals.filter(d=>dayIds.has(d.dayId)).slice(0,Math.max(0,1000-(plan.packagingDisposals?.length??0)));
  const usedIds=new Set([...plan.meals,...(plan.packagingDisposals??[])].map(x=>x.id));
  const unique=(value:string)=>{if(!usedIds.has(value)){usedIds.add(value);return value;}const id=newId();usedIds.add(id);return id;};
  return {
    plan:{...plan,foods:[...plan.foods,archive.food],
      meals:[...plan.meals,...linkedMeals.map(m=>({...m,id:unique(m.id)}))],
      packagingDisposals:[...(plan.packagingDisposals??[]),...linkedDisposals.map(d=>({...d,id:unique(d.id)}))],
      foodTrash:plan.foodTrash?.filter(t=>t.id!==id)},
    restoredMeals:linkedMeals.length,skippedMeals:archive.meals.length-linkedMeals.length,
  };
}



