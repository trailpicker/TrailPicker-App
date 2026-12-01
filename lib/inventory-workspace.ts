import type {FoodPlan,FoodForecast} from './food-plan';
import type {WaterPlan} from './water-system';
import type {FuelPlan} from './fuel-system';
import type {PackLine} from './pack-analysis';
import {archiveFoods,foodInventoryBalances,foodQuantityLabel} from './food-inventory';
import {countsFuelContents} from './fuel-system';
import {fuelGearKind} from './fuel-builder-links';

export type InventoryKind='food'|'container'|'treatment'|'filter'|'fuel'|'stove';
export type InventoryFilter='all'|'food'|'water'|'fuel'|'equipment';
export type InventoryTarget={kind:InventoryKind;id:string}|{kind:'food-add'|'food-library'|'food-batch-add'|'food-batch-edit'|'food-trash'|'food-import'};
export type InventoryRow={kind:InventoryKind;id:string;group:Exclude<InventoryFilter,'all'>;name:string;detail:string;quantity:string;weight:string;searchText:string;scheduled?:string;unassigned?:string;availability?:string;capacity?:string;attention:boolean;stepQuantity?:number;stepUnit?:string;decreaseDisabled?:boolean;increaseDisabled?:boolean;removeBlocked?:string;knownWeightGrams?:number;weightIncomplete?:boolean;sortQuantity?:number;quantityUnit?:string};
export type InventorySort='original'|'name'|'weight'|'quantity';
const liters=(n:number)=>`${Number(n.toFixed(3))} L`;
export function inventoryRows(plan:FoodPlan,gear:readonly PackLine[],dayIds:readonly string[],format:(n:number)=>string,forecast?:FoodForecast):InventoryRow[]{
 const rows:InventoryRow[]=[];
 const linked=(id?:string)=>id?gear.find(g=>g.id===id&&g.quantity>0&&g.weightClass!=='worn'):undefined;
 const linkLabel=(id?:string)=>linked(id)?' · Builder':id?' · Missing Builder gear':'';
 const balances=new Map(foodInventoryBalances(plan).map(b=>[b.foodId,b]));
 for(const f of plan.foods){const b=balances.get(f.id)!;const shortDay=forecast?.days.find(d=>d.shortfalls.some(x=>x.foodId===f.id))?.day;rows.push({kind:'food',id:f.id,group:'food',name:f.name,detail:[f.category,f.gramsPerUnit===null?'Weight unknown':undefined,shortDay!==undefined?`Short on day ${shortDay}`:undefined].filter(Boolean).join(' · '),quantity:foodQuantityLabel(f,f.startingUnits),stepQuantity:f.startingUnits,sortQuantity:f.startingUnits,quantityUnit:f.unitType==='custom'?(f.customUnit??'custom').trim().toLowerCase():f.unitType??'item',knownWeightGrams:b.knownWeightGrams,weightIncomplete:b.weightUnknown,stepUnit:f.unitType==='item'||!f.unitType?undefined:foodQuantityLabel(f,f.startingUnits).split(' ').slice(1).join(' '),decreaseDisabled:f.startingUnits<=(f.unitType==='g'?0:1),increaseDisabled:f.startingUnits>=10000,weight:b.weightUnknown&&!b.knownWeightGrams?'Unknown':`${format(b.knownWeightGrams)}${b.weightUnknown?' + ?':''}`,scheduled:foodQuantityLabel(f,b.scheduled),unassigned:b.shortfall>0?`Short ${foodQuantityLabel(f,b.shortfall)}`:foodQuantityLabel(f,b.unassigned),searchText:[f.notes,...(f.customFields??[]).map(x=>`${x.label} ${x.value}`)].filter(Boolean).join(' '),attention:b.weightUnknown||b.shortfall>0||!!b.supplyUncertain||shortDay!==undefined});}
 const water=plan.water;
 for(const c of water?.containers??[])rows.push({kind:'container',id:c.id,group:'water',name:c.name,detail:`${c.kind==='clean'?'Clean-water':'Untreated-water'} container · ${liters(c.capacityL)} capacity${linkLabel(c.linkedGearItemId)}`,quantity:liters(c.startingLiters),sortQuantity:c.startingLiters,quantityUnit:'L',knownWeightGrams:water?.countInPack?c.startingLiters*1000:0,capacity:liters(c.capacityL),weight:water?.countInPack?format(c.startingLiters*1000):'Excluded',searchText:c.notes??'',attention:!!c.linkedGearItemId&&!linked(c.linkedGearItemId)});
 for(const s of water?.treatmentSupplies??[])rows.push({kind:'treatment',id:s.id,group:'equipment',name:s.name,detail:`Water treatment${s.litersPerUnit==null?" · Coverage not set":""}${linkLabel(s.linkedGearItemId)}`,quantity:`${s.startingUnits} units`,sortQuantity:s.startingUnits,quantityUnit:'unit',weightIncomplete:!linked(s.linkedGearItemId),weight:linked(s.linkedGearItemId)?'In Builder':'Not recorded',searchText:s.notes??'',attention:s.litersPerUnit==null||!!s.linkedGearItemId&&!linked(s.linkedGearItemId)});
 for(const f of water?.filters??[])rows.push({kind:'filter',id:f.id,group:'equipment',name:f.name,detail:`Water filter${linkLabel(f.linkedGearItemId)}`,quantity:'1 item',sortQuantity:1,quantityUnit:'item',weightIncomplete:!linked(f.linkedGearItemId),weight:linked(f.linkedGearItemId)?'In Builder':'Not recorded',searchText:f.notes??'',attention:!!f.linkedGearItemId&&!linked(f.linkedGearItemId)});
 const fuel=plan.fuelPlan;
 if(fuel){for(const s of fuel.supplies){const g=linked(s.linkedGearItemId);const event=fuel.events?.find(e=>e.id===s.arrivalEventId);const day=event?.dayId??s.availableDayId;const availability=day?(dayIds.includes(day)?`Day ${dayIds.indexOf(day)+1}`:'Unassigned day'):s.arrivalEventId?'Scheduled arrival':'Start of trip';const contentsCounted=countsFuelContents(fuel,s);const tareCounted=s.countContainerInPack&&!g;const known=(contentsCounted?s.startingGrams??0:0)+(tareCounted?s.tareGrams??0:0);const unknown=(contentsCounted&&s.startingGrams===null)||(tareCounted&&s.tareGrams===null);rows.push({kind:'fuel',id:s.id,group:'fuel',name:g?.name??s.name,detail:`Fuel supply · ${availability}${linkLabel(s.linkedGearItemId)}`,quantity:s.startingGrams===null?'Unknown':format(s.startingGrams),availability,sortQuantity:s.startingGrams??undefined,quantityUnit:'g',knownWeightGrams:known,weightIncomplete:unknown,weight:!contentsCounted&&!tareCounted?(g?'In Builder':'Excluded'):unknown&&!known?'Unknown':`${format(known)}${unknown?' + ?':''}`,searchText:`${s.notes??''} ${s.fuelType} ${s.containerType}`,attention:s.startingGrams===null||unknown||!!s.linkedGearItemId&&!g||(s.startingGrams!==null&&s.capacityGrams!==null&&s.startingGrams>s.capacityGrams)});}
 for(const s of fuel.stoves??[])rows.push({kind:'stove',id:s.id,group:'equipment',name:linked(s.linkedGearItemId)?.name??s.name,detail:`Stove${linkLabel(s.linkedGearItemId)}`,sortQuantity:linked(s.linkedGearItemId)?.quantity??1,quantityUnit:'item',weightIncomplete:!linked(s.linkedGearItemId),quantity:`${linked(s.linkedGearItemId)?.quantity??1} item${(linked(s.linkedGearItemId)?.quantity??1)===1?'':'s'}`,weight:linked(s.linkedGearItemId)?'In Builder':'Not recorded',searchText:s.notes??'',attention:!!s.linkedGearItemId&&!linked(s.linkedGearItemId)});}
 return rows.map(row=>({...row,removeBlocked:inventoryRemovalBlock(plan,gear,row.kind,row.id)}));
}
export function filterInventoryRows(rows:readonly InventoryRow[],filter:InventoryFilter,query:string,attention:boolean,sort:InventorySort){
 const q=query.trim().toLowerCase();const result=rows.filter(r=>(filter==='all'||r.group===filter)&&( !attention||r.attention)&&(!q||`${r.name} ${r.detail} ${r.searchText}`.toLowerCase().includes(q)));
 if(sort==='name')return result.sort((a,b)=>a.name.localeCompare(b.name));
 if(sort==='weight')return result.sort((a,b)=>{
  const value=(r:InventoryRow)=>r.weightIncomplete||r.weight==='In Builder'||r.weight==='Excluded'? -Infinity : r.knownWeightGrams??-Infinity;
  const av=value(a),bv=value(b);return av===bv?0:bv>av?1:-1;
 });
 // Quantities are only compared within the same unit; grams are not packets.
 if(sort==='quantity')return result.sort((a,b)=>{
  const unit=(a.quantityUnit??'').localeCompare(b.quantityUnit??'');if(unit)return unit;
  const av=a.sortQuantity??-Infinity,bv=b.sortQuantity??-Infinity;return av===bv?0:bv>av?1:-1;
 });
 return result;
}
export function inventoryGroupWeight(rows:readonly InventoryRow[],format:(grams:number)=>string):string {
 const counted=rows.filter(r=>r.weight!== 'In Builder'&&r.weight!=='Excluded');
 if(!counted.length)return rows.length?'—':format(0);
 const known=counted.reduce((sum,r)=>sum+(r.knownWeightGrams??0),0);
 const incomplete=counted.some(r=>r.weightIncomplete||r.knownWeightGrams===undefined);
 return incomplete?(known?`${format(known)} + ?`:'Not set'):format(known);
}
/** Explicit edits retain the same 0–10000 draft bounds and precision as the food editor. */
export function setInventoryFoodQuantity(plan:FoodPlan,id:string,quantity:number):FoodPlan {
 if(!Number.isFinite(quantity)||quantity<0||quantity>10000)return plan;
 const value=Number(quantity.toFixed(3));
 return {...plan,foods:plan.foods.map(f=>f.id===id?{...f,startingUnits:value}:f)};
}

/** Add a single record without touching other ledgers. Food retains its existing Quick Add flow. */
export function addInventoryRecord(plan:FoodPlan,kind:Exclude<InventoryKind,'food'>,id:string):FoodPlan|null {
 const water:WaterPlan=plan.water??{startingLiters:0,countInPack:true,reserveLiters:0,containers:[],events:[]};
 const fuel:FuelPlan=plan.fuelPlan??{mode:'supplies',version:1,supplies:[],days:[],countContentsInPack:true,reserveGrams:0};
 switch(kind){
  case 'container':
   if(water.containers.length>=24)return null;
   return {...plan,water:{...water,containers:[...water.containers,{id,name:`Container ${water.containers.length+1}`,capacityL:1,startingLiters:0,kind:'clean'}]}};
  case 'treatment': {
   const items=water.treatmentSupplies??[];if(items.length>=30)return null;
   return {...plan,water:{...water,treatmentSupplies:[...items,{id,name:`Treatment supply ${items.length+1}`,startingUnits:0,litersPerUnit:null}]}};
  }
  case 'filter': {
   const items=water.filters??[];if(items.length>=24)return null;
   return {...plan,water:{...water,filters:[...items,{id,name:`Water filter ${items.length+1}`,remainingCapacityLiters:0,capacityTrackingEnabled:false}]}};
  }
  case 'fuel':
   if(fuel.supplies.length>=50)return null;
   return {...plan,fuelPlan:{...fuel,supplies:[...fuel.supplies,{id,name:`Fuel supply ${fuel.supplies.length+1}`,fuelType:'canister-gas',containerType:'other',capacityGrams:null,startingGrams:null,tareGrams:null,countContainerInPack:false,countContentsInPack:true}]}};
  case 'stove': {
   const stoves=fuel.stoves??[];if(stoves.length>=30)return null;
   return {...plan,fuelPlan:{...fuel,stoves:[...stoves,{id,name:`Stove ${stoves.length+1}`,compatibleFuelTypes:[]}]}};
  }
 }
}
export function stepInventoryFood(plan:FoodPlan,id:string,direction:number):FoodPlan {
 return {...plan,foods:plan.foods.map(f=>f.id===id?{...f,startingUnits:direction<0&&f.unitType!=='g'&&f.startingUnits<=1?f.startingUnits:Math.max(f.unitType==='g'?0:Math.min(1,f.startingUnits),Math.min(10000,Number((f.startingUnits+(direction<0?-1:1)*(f.unitType==='g'?25:1)).toFixed(3))))}:f)};
}


/** Keep scheduled water references and automatic Builder equipment protected. */
export function inventoryRemovalBlock(plan:FoodPlan,gear:readonly PackLine[],kind:InventoryKind,id:string):string|undefined {
 const water=plan.water;const fuel=plan.fuelPlan;
 if(kind==='container'&&(water?.events.some(e=>e.containerId===id||e.targetContainerId===id||!!e.allocation&&water.containers.filter(c=>c.kind==='clean').length===1&&water.containers.some(c=>c.id===id&&c.kind==='clean'))||plan.resupplyPlan?.events.some(e=>e.lines.some(line=>line.waterContainerId===id||!!line.waterAllocation&&!line.waterContainerId&&water?.containers.filter(c=>c.kind==='clean').length===1&&water.containers.some(c=>c.id===id&&c.kind==='clean')))))return 'Remove linked water events or resupply references first.';
 if(kind==='treatment'&&water?.events.some(e=>e.treatmentSupplyId===id))return 'Remove linked treatment events first.';
 if(kind==='filter'&&water?.events.some(e=>e.filterId===id))return 'Remove linked filter events first.';
 if(kind==='fuel'&&fuel){const supply=fuel.supplies.find(s=>s.id===id);const line=gear.find(g=>g.id===supply?.linkedGearItemId&&fuelGearKind(g)==='fuel');if(line&&fuel.supplies.filter(s=>s.linkedGearItemId===line.id).length<=line.quantity)return 'This supply is linked to Builder. Change the gear quantity in Builder.';}
 if(kind==='stove'&&gear.some(g=>g.id===fuel?.stoves?.find(s=>s.id===id)?.linkedGearItemId&&fuelGearKind(g)==='stove'))return 'This stove is linked to Builder. Remove it in Builder.';
}
/** Draft removal mirrors the existing resource editor cleanup, without deleting Builder gear. */
export function removeInventoryRecord(plan:FoodPlan,gear:readonly PackLine[],kind:InventoryKind,id:string,deletedAt:string):FoodPlan {
 const blocked=inventoryRemovalBlock(plan,gear,kind,id);if(blocked)throw Error(blocked);
 if(kind==='food')return archiveFoods(plan,new Set([id]),deletedAt);
 const water=plan.water;const fuel=plan.fuelPlan;
 if(kind==='container'&&water){const containers=water.containers.filter(c=>c.id!==id);return {...plan,water:{...water,containers,startingLiters:Number(containers.reduce((n,c)=>n+c.startingLiters,0).toFixed(3))}};}
 if(kind==='treatment'&&water)return {...plan,water:{...water,treatmentSupplies:(water.treatmentSupplies??[]).filter(s=>s.id!==id)}};
 if(kind==='filter'&&water)return {...plan,water:{...water,filters:(water.filters??[]).filter(s=>s.id!==id)}};
 if(kind==='fuel'&&fuel)return {...plan,fuelPlan:{...fuel,supplies:fuel.supplies.filter(s=>s.id!==id),events:(fuel.events??[]).filter(e=>e.supplyId!==id).map(e=>e.preferredSupplyId===id?{...e,preferredSupplyId:undefined}:e),days:fuel.days.map(d=>d.preferredSupplyId===id?{dayId:d.dayId,gramsUsed:d.gramsUsed}:d)}};
 if(kind==='stove'&&fuel)return {...plan,fuelPlan:{...fuel,stoves:(fuel.stoves??[]).filter(s=>s.id!==id),mealBudgets:(fuel.mealBudgets??[]).map(b=>b.stoveId===id?{...b,stoveId:undefined}:b),events:(fuel.events??[]).map(e=>e.stoveId===id?{...e,stoveId:undefined}:e)}};
 return plan;
}


