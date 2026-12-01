import type {PackLine} from './pack-analysis';
import type {FoodPlan} from './food-plan';
import type {FuelPlan,FuelSupply,FuelStove} from './fuel-system';

export function fuelGearKind(line:PackLine):'fuel'|'stove'|undefined {
 if(line.quantity<=0 || line.weightClass==='worn')return;
 const sub=line.subcategorySlug?.toLowerCase();
 if(sub==='fuel'||sub==='stove')return sub;
 // Custom gear lacks catalog metadata. Only explicit cooking-item names qualify.
 if(sub||line.category.toLowerCase()!=='cooking')return;
 const name=line.name.toLowerCase();
 if(/\bstove\b/.test(name))return 'stove';
 if(/\bfuel (canister|container|cartridge|bottle)\b|\b(gas|propane|butane|isobutane) (canister|cartridge)\b/.test(name))return 'fuel';
}
function stableId(kind:string,gearId:string,index:number){
 // Builder IDs are normally CUIDs. Hash exceptionally long IDs to stay within the ledger limit.
 let hash=2166136261;for(const ch of gearId)hash=Math.imul(hash^ch.charCodeAt(0),16777619);
 return `builder-${kind}-${gearId.length<=65?gearId:(hash>>>0).toString(36)}-${index}`;
}
const autoSupply=(s:FuelSupply)=>s.id.startsWith('builder-fuel-');
const autoStove=(s:FuelStove)=>s.id.startsWith('builder-stove-');
export const isUnusedAutoFuelSupply=(s:FuelSupply,p:FuelPlan)=>autoSupply(s)&&s.startingGrams===null&&s.capacityGrams===null&&s.tareGrams===null&&s.countContentsInPack===undefined&&!s.notes&&!s.availableDayId&&!s.arrivalEventId&&s.fuelType==='other'&&s.containerType==='other'&&!s.countContainerInPack&&!p.events?.some(e=>e.supplyId===s.id||e.preferredSupplyId===s.id)&&!p.days.some(d=>d.preferredSupplyId===s.id);
const blankStove=(s:FuelStove,p:FuelPlan)=>!s.notes&&!s.compatibleFuelTypes.length&&!s.compatibleContainerTypes?.length&&s.gramsPerLiter==null&&s.gramsPerSimmerMinute==null&&s.extraGramsPerSnowMeltLiter==null&&!p.mealBudgets?.some(b=>b.stoveId===s.id)&&!p.events?.some(e=>e.stoveId===s.id);
/** Reconcile the editable shared draft, not the catalog. Never infer fuel contents,
 * tare, rates or compatibility from a product name or its total listed weight. */
export function reconcileFuelBuilder(plan:FoodPlan,gear:readonly PackLine[]):FoodPlan {
 const candidates=gear.filter(g=>fuelGearKind(g));
 if(!plan.fuelPlan&&!candidates.length)return plan;
 const p:FuelPlan=plan.fuelPlan??{mode:'supplies',version:1,supplies:[],days:[],reserveGrams:0,countContentsInPack:true,dailyPlanning:true};
 const byId=new Map(gear.filter(g=>g.quantity>0&&g.weightClass!=='worn').map(g=>[g.id,g]));
 // Remove only untouched automatic placeholders. Recorded supplies and all references survive.
 let supplies=p.supplies.filter(s=>!s.linkedGearItemId||byId.has(s.linkedGearItemId)||!isUnusedAutoFuelSupply(s,p)).map(s=>{
  const line=s.linkedGearItemId?byId.get(s.linkedGearItemId):undefined;
  return {...s,participantId:undefined,...(line?{countContainerInPack:false,...(autoSupply(s)?{name:line.name.slice(0,120)}:{})}:{})};
 });
 const stoves=(p.stoves??[]).filter(s=>!s.linkedGearItemId||byId.has(s.linkedGearItemId)||!autoStove(s)||!blankStove(s,p)).map(s=>{
  const line=s.linkedGearItemId?byId.get(s.linkedGearItemId):undefined;
  return line&&autoStove(s)?{...s,name:line.name.slice(0,120)}:s;
 });
 for(const line of candidates){
  if(fuelGearKind(line)==='fuel'){
   const linked=supplies.filter(s=>s.linkedGearItemId===line.id);
   let excess=Math.max(0,linked.length-line.quantity);
   const drop=new Set<string>();
   for(const s of [...linked].reverse())if(excess&&isUnusedAutoFuelSupply(s,p)){drop.add(s.id);excess--;}
   supplies=supplies.filter(s=>!drop.has(s.id));
   let remaining=line.quantity-supplies.filter(s=>s.linkedGearItemId===line.id).length;
   for(let i=1;remaining>0&&supplies.length<50;i++){
    const id=stableId('fuel',line.id,i);if(supplies.some(s=>s.id===id))continue;
    supplies.push({id,name:line.name.slice(0,120),fuelType:'other',containerType:'other',startingGrams:null,capacityGrams:null,tareGrams:null,countContainerInPack:false,linkedGearItemId:line.id,participantId:undefined});remaining--;
   }
  }else if(!stoves.some(s=>s.linkedGearItemId===line.id)&&stoves.length<30){
   let i=1;while(stoves.some(s=>s.id===stableId('stove',line.id,i)))i++;
   stoves.push({id:stableId('stove',line.id,i),name:line.name.slice(0,120),linkedGearItemId:line.id,compatibleFuelTypes:[]});
  }
 }
 const next={...p,supplies,...(p.stoves||stoves.length?{stoves}:{}),...(p.events?{events:p.events.filter(e=>e.kind!=='handoff').map(e=>({...e,participantId:undefined}))}:{})};
 return JSON.stringify(next)===JSON.stringify(plan.fuelPlan)?plan:{...plan,fuelPlan:next};
}

