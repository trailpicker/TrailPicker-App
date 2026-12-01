/** System 4 / v119: fuel supply inventory and daily ledger.
 * Fuel CONTENTS are consumables. Empty container mass is never depleted.
 * No assumed fuel density, stove efficiency, or physical transfer between canisters.
 */
import {fuelActivityValid,fuelAmountBasis,type FuelActivity,type FuelAmountBasis} from "./fuel-planning";
export const FUEL_TYPES = ["isobutane-mix", "propane", "butane", "white-gas", "alcohol", "solid", "wood", "other"] as const;
export const FUEL_CONTAINER_TYPES = ["canister", "bottle", "cartridge", "bag", "other"] as const;
export type FuelType = typeof FUEL_TYPES[number];
/** Broad inventory categories do not certify a specific fuel or connection. */
export const FUEL_SUPPLY_TYPES = [...FUEL_TYPES, "canister-gas", "liquid-fuel", "solid-fuel"] as const;
export type FuelSupplyType = typeof FUEL_SUPPLY_TYPES[number];
export const FUEL_CATEGORY_OPTIONS = [
  {value:"canister-gas",label:"Canister gas"}, {value:"liquid-fuel",label:"Liquid fuel"},
  {value:"solid-fuel",label:"Solid fuel"}, {value:"other",label:"Other"},
] as const;
export type FuelCategory = typeof FUEL_CATEGORY_OPTIONS[number]["value"];
export function fuelCategory(type:FuelSupplyType):FuelCategory {
  if(type==="isobutane-mix"||type==="propane"||type==="butane"||type==="canister-gas")return "canister-gas";
  if(type==="white-gas"||type==="alcohol"||type==="liquid-fuel")return "liquid-fuel";
  if(type==="solid"||type==="wood"||type==="solid-fuel")return "solid-fuel";
  return "other";
}
export function isSpecificFuelType(type:FuelSupplyType):type is FuelType {
  return (FUEL_TYPES as readonly string[]).includes(type)&&type!=="other";
}
export type FuelContainerType = typeof FUEL_CONTAINER_TYPES[number];
export type FuelQuantityUnit = "g" | "kg" | "mL" | "L" | "fl-oz";
export type FuelSupply = {
  id: string; name: string; fuelType: FuelSupplyType; containerType: FuelContainerType;
  capacityGrams: number | null; startingGrams: number | null;
  /** The container still weighs this much after its fuel is gone. Null = unknown. */
  tareGrams: number | null;
  /** If linked to Builder, container mass should normally be counted there, not here. */
  countContainerInPack: boolean;
  /** Overrides legacy whole-plan contents accounting when explicitly recorded. */
  countContentsInPack?: boolean;
  linkedGearItemId?: string; notes?: string;
  /** When present, supply arrives at the START of this itinerary day. */
  availableDayId?: string;
  /** A planned resupply event activates this entire new supply at its ordered stop. */
  arrivalEventId?: string;
  /** Owner is a Meal Planning roster ID; omitted means shared. */
  participantId?: string;
};
/** Stove declarations are user-recorded, NOT a manufacturer compatibility database. */
export type FuelStove = {
  id:string; name:string; linkedGearItemId?:string;
  /** Empty array = unverified. Explicit lists only are used for warnings. */
  compatibleFuelTypes:FuelType[];
  /** Omitted or empty = container connection not verified. */
  compatibleContainerTypes?:FuelContainerType[];
  /** Optional observed / manufacturer-referenced assumption, never a guaranteed rate. */
  gramsPerLiter?:number|null;
  /** User-recorded additional fuel rate for simmering, in grams/minute. */
  gramsPerSimmerMinute?:number|null;
  /** Incremental fuel per litre melted from snow, IN ADDITION to heating liquid water. */
  extraGramsPerSnowMeltLiter?:number|null;
  notes?:string;
};
/** Advisory meal preparation demand. Not an inventory debit. */
export type FuelMealBudget = {
  mealEventId:string; stoveId?:string;
  /** Total litres heated for this whole meal session, not per-person. */
  heatedLiters?:number|null;
  /** Whole meal session, never multiplied by roster size again. */
  simmerMinutes?:number|null;
  /** Litres melted from snow; extra melting energy only, not heated-water volume. */
  snowMeltLiters?:number|null;
  /** Overrides calculated demand if entered, without changing the fuel ledger. */
  manualGrams?:number|null;
  notes?:string;
};
export type FuelDay = { dayId: string; gramsUsed: number | null; preferredSupplyId?: string };
export type FuelEventKind = "consume" | "resupply" | "handoff" | "discard";
/** Chronological records. Order is authoritative, time and waypoint are annotations. */
export type FuelEvent = {
  id: string; dayId: string; order: number; kind: FuelEventKind;
  /** Supply ID, or "auto" for a consumption event allocating across available supplies. */
  supplyId: string;
  preferredSupplyId?:string;
  /** Consumption mass; null means unknown. Resupply comes from supply.startingGrams. */
  grams?: number | null;
  activity?: FuelActivity;
  amountBasis?: FuelAmountBasis;
  /** Derived report-only ownership; never accepted by saved validator. */
  waterEventId?: string;
  /** A handoff changes owner of the same physical supply, not fuel transfer. */
  participantId?: string;
  waypointId?: string; afterWaypointId?: string;
  /** Optional cooking linkage. Only consumption events can reference a meal/stove. */
  mealEventId?: string; stoveId?: string;
  time?: string;
  notes?: string;
};
export type FuelEventResult = {
  eventId: string; dayId: string; kind: FuelEventKind; supplyId: string;
  requestedGrams: number|null; fulfilledGrams: number; shortfallGrams: number|null;
  countedContentsDeltaGrams?: number;
  remainingSupplyGrams: number|null; remainingTotalGrams: number|null;
  ownerId?: string; warnings:string[];
};
/** Optional environmental observations; no automatic physical performance model is implied. */
export type FuelForecastDaySetting = {
  dayId:string;
  /** Explicit user-provided adjustment to estimated stove-rate consumption. */
  environmentalAdjustmentPercent?:number;
  /** Optional per-day uncertainty override. Null means no confirmed error range. */
  uncertaintyPercent?:number|null;
  ambientC?:number|null; elevationMeters?:number|null;
  windExposure?:"unknown"|"sheltered"|"exposed";
  notes?:string;
};
export type FuelForecastSettings = {
  /** Unknown until supplied, never an implicit 0% confidence interval. */
  uncertaintyPercent:number|null;
  days:FuelForecastDaySetting[];
};
export type FuelPlan = {
  mode: "supplies"; version: 1; supplies: FuelSupply[]; days: FuelDay[];
  /** Contents only. Canister tare has its own per-supply flag. */
  countContentsInPack: boolean; reserveGrams: number;
  dailyPlanning?: boolean;
  /** Optional event ledger; daily totals remain valid on days without consumption events. */
  events?: FuelEvent[];
  stoves?: FuelStove[];
  mealBudgets?: FuelMealBudget[];
  forecastSettings?:FuelForecastSettings;
};
export type FuelSupplyBalance = { id:string; name:string; fuelType:FuelSupplyType; dayId:string|null;
  startingGrams:number|null; remainingGrams:number|null; usedGrams:number; capacityGrams:number|null;
  isAvailable:boolean; countContainerInPack:boolean; tareGrams:number|null; ownerId?:string };
export type FuelDayForecast = {
  dayId:string; requestedGrams:number|null; fulfilledGrams:number; shortfallGrams:number|null;
  addedKnownGrams:number; knownStartGrams:number; knownEndGrams:number;
  startGrams:number|null; endGrams:number|null;
  countedStartGrams:number; countedEndGrams:number; countedUsedGrams:number;
  tareMassStartGrams:number; tareMassEndGrams:number;
  uncertain:boolean; reserveGapGrams:number|null; warnings:string[];
  peakCarriedFuelMassGrams?:number;
};
export type FuelForecast = {
  days:FuelDayForecast[]; supplies:FuelSupplyBalance[]; warnings:string[];
  initialKnownGrams:number; initialTareKnownGrams:number; countedInitialGrams:number; hasUnknownStartingFuel:boolean;
  totalSuppliedKnownGrams:number; totalRequestedKnownGrams:number;
  hasUnknownDemand:boolean; totalShortfallKnownGrams:number;
  countContentsInPack:boolean;
  eventResults?:FuelEventResult[];
};
const round=(value:number)=>Math.round((value+Number.EPSILON)*1000)/1000;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const number=(v:unknown,min:number,max:number):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
const string=(v:unknown,max:number):v is string=>typeof v==="string"&&v.length<=max&&v.trim().length>0;
const keys=(v:Record<string,unknown>,allowed:readonly string[])=>Object.keys(v).every(k=>allowed.includes(k));
const MAX_G=100000;
export const countsFuelContents=(plan:FuelPlan,supply:FuelSupply)=>supply.countContentsInPack??plan.countContentsInPack;
export const hasCountedFuelContents=(plan:FuelPlan)=>plan.supplies.some(s=>countsFuelContents(plan,s));
/** Quantity conversion is deliberately conservative. Volume requires user-supplied density. */
export function fuelQuantityToGrams(value:number,unit:FuelQuantityUnit,densityGPerMl?:number):number|null {
  if (!number(value,0,1000000)) return null;
  if (unit==="g") return round(value);
  if (unit==="kg") return round(value*1000);
  if (densityGPerMl===undefined||!number(densityGPerMl,0.01,20)) return null;
  const ml=unit==="mL"?value:unit==="L"?value*1000:unit==="fl-oz"?value*29.5735295625:NaN;
  return Number.isFinite(ml)?round(ml*densityGPerMl):null;
}
/** Strict structural and itinerary-ref checks; unknown mass is null, not zero. */
export function validateFuelPlan(value:unknown,dayIds?:readonly string[],waypointIds?:readonly string[],participantIds?:readonly string[],mealEventIds?:readonly string[]):FuelPlan {
  if(!object(value)||!keys(value,["mode","version","supplies","days","countContentsInPack","reserveGrams","events","stoves","mealBudgets","forecastSettings","dailyPlanning"])||
    (value.dailyPlanning!==undefined&&typeof value.dailyPlanning!=="boolean")||value.mode!=="supplies"||value.version!==1||typeof value.countContentsInPack!=="boolean"||
    !number(value.reserveGrams,0,MAX_G)||!Array.isArray(value.supplies)||value.supplies.length>50||
    !Array.isArray(value.days)||value.days.length>366)throw new Error("Invalid fuel plan.");
  const validDays=dayIds===undefined?null:new Set(dayIds);
  const validStops=waypointIds===undefined?null:new Set(waypointIds);
  const validPeople=participantIds===undefined?null:new Set(participantIds);
  const mealIds=mealEventIds===undefined?null:new Set(mealEventIds);
  let forecastSettings:FuelForecastSettings|undefined;
  if(value.forecastSettings!==undefined){
    const f=value.forecastSettings;
    if(!object(f)||!keys(f,["uncertaintyPercent","days"])||
      !(f.uncertaintyPercent===null||number(f.uncertaintyPercent,0,100))||
      !Array.isArray(f.days)||f.days.length>366)throw new Error("Invalid fuel estimation settings.");
    const forecastDays:FuelForecastDaySetting[]=f.days.map(raw=>{
      if(!object(raw)||!keys(raw,["dayId","environmentalAdjustmentPercent","uncertaintyPercent","ambientC","elevationMeters","windExposure","notes"])||
        !string(raw.dayId,200)||(validDays!==null&&!validDays.has(raw.dayId))||
        (raw.environmentalAdjustmentPercent!==undefined&&!number(raw.environmentalAdjustmentPercent,-90,300))||
        (raw.uncertaintyPercent!==undefined&&raw.uncertaintyPercent!==null&&!number(raw.uncertaintyPercent,0,100))||
        (raw.ambientC!==undefined&&raw.ambientC!==null&&!number(raw.ambientC,-80,60))||
        (raw.elevationMeters!==undefined&&raw.elevationMeters!==null&&!number(raw.elevationMeters,-500,9000))||
        (raw.windExposure!==undefined&&!['unknown','sheltered','exposed'].includes(raw.windExposure as string))||
        (raw.notes!==undefined&&(typeof raw.notes!=="string"||raw.notes.length>400)))
        throw new Error("Invalid daily fuel forecast assumptions.");
      return raw as FuelForecastDaySetting;
    });
    if(new Set(forecastDays.map(d=>d.dayId)).size!==forecastDays.length)
      throw new Error("Duplicate daily fuel forecast settings.");
    forecastSettings={uncertaintyPercent:f.uncertaintyPercent,days:forecastDays};
  }
  let stoves:FuelStove[]|undefined;
  if(value.stoves!==undefined){
    if(!Array.isArray(value.stoves)||value.stoves.length>30)throw new Error("Invalid fuel stove inventory.");
    stoves=value.stoves.map(raw=>{
      if(!object(raw)||!keys(raw,["id","name","linkedGearItemId","compatibleFuelTypes","compatibleContainerTypes","gramsPerLiter","gramsPerSimmerMinute","extraGramsPerSnowMeltLiter","notes"])||
        !string(raw.id,100)||!string(raw.name,120)||
        (raw.linkedGearItemId!==undefined&&!string(raw.linkedGearItemId,200))||
        !Array.isArray(raw.compatibleFuelTypes)||raw.compatibleFuelTypes.length>FUEL_TYPES.length||
        !raw.compatibleFuelTypes.every((f:unknown)=>FUEL_TYPES.includes(f as FuelType))||
        new Set(raw.compatibleFuelTypes).size!==raw.compatibleFuelTypes.length||
        (raw.compatibleContainerTypes!==undefined&&(!Array.isArray(raw.compatibleContainerTypes)||
          raw.compatibleContainerTypes.length>FUEL_CONTAINER_TYPES.length||
          !raw.compatibleContainerTypes.every((f:unknown)=>FUEL_CONTAINER_TYPES.includes(f as FuelContainerType))||
          new Set(raw.compatibleContainerTypes).size!==raw.compatibleContainerTypes.length))||
        (raw.gramsPerLiter!==undefined&&raw.gramsPerLiter!==null&& !number(raw.gramsPerLiter,0.001,10000))||
        (raw.gramsPerSimmerMinute!==undefined&&raw.gramsPerSimmerMinute!==null&&!number(raw.gramsPerSimmerMinute,0.001,1000))||
        (raw.extraGramsPerSnowMeltLiter!==undefined&&raw.extraGramsPerSnowMeltLiter!==null&&!number(raw.extraGramsPerSnowMeltLiter,0.001,10000))||
        (raw.notes!==undefined&&(typeof raw.notes!=="string"||raw.notes.length>400)))
        throw new Error("Invalid stove declaration or fuel compatibility.");
      return raw as FuelStove;
    });
    if(new Set(stoves.map(s=>s.id)).size!==stoves.length)throw new Error("Duplicate fuel stove ID.");
  }
  const stoveIds=new Set((stoves??[]).map(s=>s.id));
  let mealBudgets:FuelMealBudget[]|undefined;
  if(value.mealBudgets!==undefined){
    if(!Array.isArray(value.mealBudgets)||value.mealBudgets.length>1500)throw new Error("Invalid fuel meal budgets.");
    mealBudgets=value.mealBudgets.map(raw=>{
      if(!object(raw)||!keys(raw,["mealEventId","stoveId","heatedLiters","simmerMinutes","snowMeltLiters","manualGrams","notes"])||
        !string(raw.mealEventId,100)||(mealIds!==null&&!mealIds.has(raw.mealEventId))||
        (raw.stoveId!==undefined&&(!string(raw.stoveId,100)||!stoveIds.has(raw.stoveId)))||
        (raw.heatedLiters!==undefined&&raw.heatedLiters!==null&&!number(raw.heatedLiters,0,1000))||
        (raw.simmerMinutes!==undefined&&raw.simmerMinutes!==null&&!number(raw.simmerMinutes,0,5000))||
        (raw.snowMeltLiters!==undefined&&raw.snowMeltLiters!==null&&!number(raw.snowMeltLiters,0,1000))||
        (raw.manualGrams!==undefined&&raw.manualGrams!==null&&!number(raw.manualGrams,0,MAX_G))||
        (raw.notes!==undefined&&(typeof raw.notes!=="string"||raw.notes.length>400)))
        throw new Error("Invalid fuel meal budget or removed stove/meal.");
      return raw as FuelMealBudget;
    });
    if(new Set(mealBudgets.map(m=>m.mealEventId)).size!==mealBudgets.length)
      throw new Error("Duplicate fuel meal budget.");
  }
  const supplies:FuelSupply[]=value.supplies.map(raw=>{
    if(!object(raw)||!keys(raw,["id","name","fuelType","containerType","capacityGrams","startingGrams","tareGrams","countContainerInPack","linkedGearItemId","notes","availableDayId","arrivalEventId","participantId","countContentsInPack"])||
      !string(raw.id,100)||!string(raw.name,120)||!FUEL_SUPPLY_TYPES.includes(raw.fuelType as FuelSupplyType)||
      !FUEL_CONTAINER_TYPES.includes(raw.containerType as FuelContainerType)||
      !(raw.capacityGrams===null||number(raw.capacityGrams,0,MAX_G))||
      !(raw.startingGrams===null||number(raw.startingGrams,0,MAX_G))||
      !(raw.tareGrams===null||number(raw.tareGrams,0,10000))||
      (typeof raw.capacityGrams==="number"&&typeof raw.startingGrams==="number"&&raw.startingGrams>raw.capacityGrams)||
      typeof raw.countContainerInPack!=="boolean"||
      (raw.countContentsInPack!==undefined&&typeof raw.countContentsInPack!=="boolean")||
      (raw.linkedGearItemId!==undefined&&!string(raw.linkedGearItemId,200))||
      (raw.notes!==undefined&&(typeof raw.notes!=="string"||raw.notes.length>400))||
      (raw.availableDayId!==undefined&&(!string(raw.availableDayId,200)||!!validDays&&!validDays.has(raw.availableDayId)))||
      (raw.arrivalEventId!==undefined&&(!string(raw.arrivalEventId,100)||raw.availableDayId!==undefined))||
      (raw.participantId!==undefined&&(!string(raw.participantId,100)||(validPeople!==null&&!validPeople.has(raw.participantId)))))
      throw new Error("Invalid fuel supply or capacity.");
    return raw as FuelSupply;
  });
  if(new Set(supplies.map(s=>s.id)).size!==supplies.length)throw new Error("Duplicate fuel supply ID.");
  const ids=new Set(supplies.map(s=>s.id));
  const days:FuelDay[]=value.days.map(raw=>{
    if(!object(raw)||!keys(raw,["dayId","gramsUsed","preferredSupplyId"])||!string(raw.dayId,200)||
      (validDays!==null&&!validDays.has(raw.dayId))||
      !(raw.gramsUsed===null||number(raw.gramsUsed,0,MAX_G))||
      (raw.preferredSupplyId!==undefined&&(!string(raw.preferredSupplyId,100)||!ids.has(raw.preferredSupplyId))))
      throw new Error("Invalid fuel day or deleted supply.");
    return raw as FuelDay;
  });
  if(new Set(days.map(d=>d.dayId)).size!==days.length)throw new Error("Duplicate fuel day.");
  let events:FuelEvent[]|undefined;
  if(value.events!==undefined){
    if(!Array.isArray(value.events)||value.events.length>1000)throw new Error("Invalid fuel events.");
    events=value.events.map(raw=>{
      if(!object(raw)||!keys(raw,["id","dayId","order","kind","supplyId","preferredSupplyId","grams","participantId","waypointId","afterWaypointId","mealEventId","stoveId","time","notes","activity","amountBasis"])||
        !string(raw.id,100)||!string(raw.dayId,200)||(validDays!==null&&!validDays.has(raw.dayId))||
        !Number.isSafeInteger(raw.order)||!number(raw.order,0,9999)||
        !["consume","resupply","handoff","discard"].includes(raw.kind as string)||
        !string(raw.supplyId,100)||!(ids.has(raw.supplyId)||(raw.kind==="consume"&&raw.supplyId==="auto"))||
        (raw.preferredSupplyId!==undefined&&(!string(raw.preferredSupplyId,100)||!ids.has(raw.preferredSupplyId)||raw.kind!=="consume"||raw.supplyId!=="auto"))||
        (raw.grams!==undefined&&!(raw.grams===null||number(raw.grams,0,MAX_G)))||
        (raw.activity!==undefined&&(raw.kind!=="consume"||!fuelActivityValid(raw.activity)))||
        (raw.amountBasis!==undefined&&(raw.kind!=="consume"||!fuelAmountBasis(raw.amountBasis)))||
        (raw.participantId!==undefined&&(!string(raw.participantId,100)||(validPeople!==null&&!validPeople.has(raw.participantId))))||
        (raw.waypointId!==undefined&&(!string(raw.waypointId,200)||(validStops!==null&&!validStops.has(raw.waypointId))))||
        (raw.afterWaypointId!==undefined&&(!string(raw.afterWaypointId,200)||raw.waypointId!==undefined||(validStops!==null&&!validStops.has(raw.afterWaypointId))))||
        (raw.mealEventId!==undefined&&(!string(raw.mealEventId,100)||(mealIds!==null&&!mealIds.has(raw.mealEventId))))||
        (raw.stoveId!==undefined&&(!string(raw.stoveId,100)||!stoveIds.has(raw.stoveId)))||
        (raw.time!==undefined&&(typeof raw.time!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)))||
        (raw.notes!==undefined&&(typeof raw.notes!=="string"||raw.notes.length>400)))throw new Error("Invalid fuel event.");
      if(raw.kind==="consume" && raw.grams===undefined)throw new Error("Fuel consumption requires a known or explicitly unknown quantity.");
      if(raw.kind!=="consume"&&raw.grams!==undefined)throw new Error("Only fuel consumption events may specify grams.");
      if(raw.kind!=="consume"&&(raw.mealEventId!==undefined||raw.stoveId!==undefined))
        throw new Error("Only fuel consumption events may link to meals or stoves.");
      if(raw.kind!=="handoff"&&raw.participantId!==undefined)throw new Error("Only handoffs may change fuel ownership.");
      return raw as FuelEvent;
    });
    if(new Set(events.map(e=>e.id)).size!==events.length)throw new Error("Duplicate fuel event ID.");
    const eventIndex=new Map(events.map(e=>[e.id,e]));
    for(const supply of supplies){
      if(supply.arrivalEventId){
        const event=eventIndex.get(supply.arrivalEventId);
        if(!event||event.kind!=="resupply"||event.supplyId!==supply.id)throw new Error("Fuel resupply event does not match its supply.");
      }
    }
    for(const event of events){
      if(event.kind==="resupply"&&!supplies.some(s=>s.id===event.supplyId&&s.arrivalEventId===event.id))
        throw new Error("Fuel resupply must activate exactly one scheduled supply, not add duplicate contents.");
    }
    const eventUse=new Set(events.filter(e=>e.kind==="consume").map(e=>e.dayId));
    if(days.some(day=>eventUse.has(day.dayId)&&day.gramsUsed!==null))
      throw new Error("Daily fuel totals and consumption events cannot both debit the same day.");
  } else if(supplies.some(s=>s.arrivalEventId)) throw new Error("Scheduled fuel arrival needs its event ledger.");
  return {mode:"supplies",version:1,supplies,days,countContentsInPack:value.countContentsInPack,reserveGrams:value.reserveGrams,
    ...(value.dailyPlanning!==undefined?{dailyPlanning:value.dailyPlanning as boolean}:{}),
    ...(events!==undefined?{events}:{}),
    ...(stoves!==undefined?{stoves}:{}),...(mealBudgets!==undefined?{mealBudgets}:{}),
    ...(forecastSettings!==undefined?{forecastSettings}:{})};
}
/** Lenient read tolerates stale day references until an explicit edit/save. */
export function readFuelPlan(value:unknown):FuelPlan|undefined {
  if(value===undefined)return undefined;
  try{return validateFuelPlan(value);}catch{return undefined;}
}

/** No mutation. FIFO draws are deterministic; uncertainty propagates rather than inventing usage. */
export function projectFuelPlan(plan:FuelPlan,dayIds:readonly string[]):FuelForecast {
  if(plan.events?.length) return projectFuelEvents(plan,dayIds);
  const unknownWarnings:string[]=[];
  const orders=new Map(dayIds.map((id,i)=>[id,i]));
  const supplyState=plan.supplies.map(s=>({...s,remaining:s.startingGrams,used:0,available:s.availableDayId===undefined}));
  const schedule=new Map(plan.days.map(d=>[d.dayId,d]));
  const warnings:string[]=[];
  let uncertainPastUsage=false;
  const byDay:FuelDayForecast[]=[];
  const initial=supplyState.filter(s=>s.available);
  const initialKnownGrams=round(initial.reduce((n,s)=>n+(s.remaining??0),0));
  const countedInitialGrams=round(initial.filter(s=>countsFuelContents(plan,s)).reduce((n,s)=>n+(s.remaining??0),0));
  const initialTareKnownGrams=round(initial.reduce((n,s)=>n+(s.countContainerInPack?s.tareGrams??0:0),0));
  const hasUnknownStartingFuel=initial.some(s=>s.startingGrams===null);
  const totalSuppliedKnownGrams=round(supplyState.reduce((n,s)=>n+(s.startingGrams??0),0));
  const totalRequestedKnownGrams=round(plan.days.reduce((n,d)=>n+(d.gramsUsed??0),0));
  const orphaned=plan.supplies.filter(s=>s.availableDayId&&!orders.has(s.availableDayId));
  if(orphaned.length)warnings.push(`${orphaned.length} fuel supplies refer to deleted or unassigned days.`);
  if(plan.days.some(d=>!orders.has(d.dayId)))warnings.push("Fuel usage references deleted itinerary days.");
  const mass=()=>round(supplyState.filter(s=>s.available).reduce((n,s)=>n+(s.remaining??0),0));
  const countedMass=()=>round(supplyState.filter(s=>s.available&&countsFuelContents(plan,s)).reduce((n,s)=>n+(s.remaining??0),0));
  const tare=()=>round(supplyState.filter(s=>s.available&&s.countContainerInPack).reduce((n,s)=>n+(s.tareGrams??0),0));
  const uncertain=()=>uncertainPastUsage||supplyState.some(s=>s.available&&s.remaining===null);
  const snapshot=()=>uncertain()?null:mass();
  let totalShortfallKnownGrams=0;
  for(const dayId of dayIds){
    let addedKnownGrams=0;
    for(const supply of supplyState){
      if(supply.availableDayId!==dayId||supply.available)continue;
      supply.available=true;addedKnownGrams+=supply.remaining??0;
    }
    const startGrams=snapshot(), knownStartGrams=uncertainPastUsage?0:mass(),tareMassStartGrams=tare();
    const countedStartGrams=uncertainPastUsage?0:countedMass();
    const day=schedule.get(dayId);
    const requested=day?.gramsUsed??null;
    let fulfilledGrams=0,shortfallGrams:number|null=null;
    const dayWarnings:string[]=[];
    if(requested===null){
      uncertainPastUsage=true;
      dayWarnings.push("Daily use is unknown; subsequent fuel totals are not exact.");
    }else if(uncertainPastUsage){
      // Consumption could have depleted any previously carried supply. Do not
      // report a second-day usage amount as definitely fulfilled or debit a
      // guessed balance after an unknown earlier day.
      dayWarnings.push("Earlier unknown fuel use prevents confirming this day's consumption or remaining contents.");
      shortfallGrams=null;
    }else {
      let left=requested;
      const preferred=day?.preferredSupplyId;
      const eligible=supplyState.filter(s=>s.available);
      eligible.sort((a,b)=>Number(b.id===preferred)-Number(a.id===preferred));
      for(const supply of eligible){
        if(left<=1e-9)break;
        if(supply.remaining===null)continue;
        const drawn=Math.min(supply.remaining,left);
        supply.remaining=round(Math.max(0,supply.remaining-drawn));
        supply.used=round(supply.used+drawn);left=round(Math.max(0,left-drawn));fulfilledGrams=round(fulfilledGrams+drawn);
      }
      // Unknown supply may cover the remainder. Never claim a shortage is certain.
      if(supplyState.some(s=>s.available&&s.remaining===null)||uncertainPastUsage){
        if(left>0)dayWarnings.push("Available unknown fuel or earlier unplanned use prevents confirming this day's shortage.");
        shortfallGrams=null;
      }else {
        shortfallGrams=round(left);
        if(left>0){dayWarnings.push(`Planned fuel shortfall: ${round(left)} g.`);totalShortfallKnownGrams=round(totalShortfallKnownGrams+left);}
      }
      if(preferred&&!supplyState.some(s=>s.id===preferred&&s.available))dayWarnings.push("Preferred supply is not yet available; another supply was used.");
    }
    const endGrams=snapshot(),knownEndGrams=uncertainPastUsage?0:mass(),tareMassEndGrams=tare();
    const countedEndGrams=uncertainPastUsage?0:countedMass();
    const countedUsedGrams=requested===null||uncertainPastUsage?0:round(Math.max(0,countedStartGrams-countedEndGrams));
    const reserveGapGrams=endGrams===null?null:round(Math.max(0,plan.reserveGrams-endGrams));
    if(reserveGapGrams!==null&&reserveGapGrams>0)dayWarnings.push("Remaining fuel is below the selected reserve.");
    byDay.push({dayId,requestedGrams:requested,fulfilledGrams,shortfallGrams,addedKnownGrams:round(addedKnownGrams),
      knownStartGrams,knownEndGrams,startGrams,endGrams,countedStartGrams,countedEndGrams,countedUsedGrams,tareMassStartGrams,tareMassEndGrams,uncertain:endGrams===null,
      reserveGapGrams,warnings:dayWarnings,
      ...(startGrams!==null?{peakCarriedFuelMassGrams:round(countedStartGrams+tareMassStartGrams)}:{})});
  }
  if(hasUnknownStartingFuel)unknownWarnings.push("One or more supplies have an unknown starting quantity.");
  if(plan.supplies.some(s=>s.countContainerInPack&&s.tareGrams===null))unknownWarnings.push("Some fuel container weights are unknown.");
  if(plan.days.some(d=>d.gramsUsed===null)||dayIds.some(id=>!schedule.has(id)))unknownWarnings.push("One or more itinerary days have unknown fuel usage.");
  warnings.push(...unknownWarnings);
  const balances:FuelSupplyBalance[]=supplyState.map(s=>({id:s.id,name:s.name,fuelType:s.fuelType,dayId:s.availableDayId??null,
    startingGrams:s.startingGrams,remainingGrams:uncertainPastUsage&&s.available?null:s.remaining,usedGrams:s.used,
    capacityGrams:s.capacityGrams,isAvailable:s.available,countContainerInPack:s.countContainerInPack,tareGrams:s.tareGrams,
    ...(s.participantId?{ownerId:s.participantId}:{})}));
  return {days:byDay,supplies:balances,warnings,initialKnownGrams,initialTareKnownGrams,countedInitialGrams,hasUnknownStartingFuel,
    totalSuppliedKnownGrams,totalRequestedKnownGrams,hasUnknownDemand:plan.days.some(d=>d.gramsUsed===null)||dayIds.some(id=>!schedule.has(id)),
    totalShortfallKnownGrams,countContentsInPack:plan.countContentsInPack};
}


type State = FuelSupply & {
  remaining:number|null; used:number; available:boolean; discarded:boolean; ownerId?:string;
};
/** Explicit event order beats optional clock times; stable tie-breaks use ID. */
export function orderedFuelEvents(events:readonly FuelEvent[], days:readonly string[]):FuelEvent[] {
  const byDay=new Map(days.map((id,i)=>[id,i]));
  return [...events].sort((a,b)=>(byDay.get(a.dayId)??Number.MAX_SAFE_INTEGER)-(byDay.get(b.dayId)??Number.MAX_SAFE_INTEGER)||a.order-b.order||a.id.localeCompare(b.id));
}
/** Reorder events for one itinerary day, leaving all other day records untouched. */
export function moveFuelEvent(events:readonly FuelEvent[], eventId:string, direction:-1|1, days:readonly string[]):FuelEvent[] {
  const selected=events.find(e=>e.id===eventId);
  if(!selected)return [...events];
  const siblings=orderedFuelEvents(events.filter(e=>e.dayId===selected.dayId),days);
  const index=siblings.findIndex(e=>e.id===eventId),target=index+direction;
  if(target<0||target>=siblings.length)return [...events];
  [siblings[index],siblings[target]]=[siblings[target],siblings[index]];
  const order=new Map(siblings.map((e,i)=>[e.id,(i+1)*10]));
  return events.map(e=>order.has(e.id)?{...e,order:order.get(e.id)!}:e);
}

/** True if event-linked consumption supersedes that day's simple total. */
export function hasFuelConsumptionEvents(plan:FuelPlan,dayId:string):boolean {
  return !!plan.events?.some(e=>e.dayId===dayId&&e.kind==='consume');
}

/** A blank daily record is unknown, not zero. Detailed events own their day. */
export function setDailyFuelUse(plan:FuelPlan,dayId:string,gramsUsed:number|null):FuelPlan {
  if(hasFuelConsumptionEvents(plan,dayId))throw Error('Edit the fuel events for this day instead.');
  if(gramsUsed!==null&&(!Number.isFinite(gramsUsed)||gramsUsed<0||gramsUsed>100000))throw Error('Invalid daily fuel quantity.');
  const previous=plan.days.find(day=>day.dayId===dayId);
  return {...plan,days:[...plan.days.filter(day=>day.dayId!==dayId),{...previous,dayId,gramsUsed}]};
}

export function projectFuelEvents(plan:FuelPlan,dayIds:readonly string[]):FuelForecast {
  const dayIndex=new Set(dayIds);
  const state:State[]=plan.supplies.map(s=>({...s,remaining:s.startingGrams,used:0,
    available:s.availableDayId===undefined&&s.arrivalEventId===undefined,
    discarded:false,ownerId:s.participantId}));
  const index=new Map(state.map(s=>[s.id,s]));
  const schedule=new Map(plan.days.map(d=>[d.dayId,d]));
  const events=orderedFuelEvents(plan.events??[],dayIds);
  const perDay=new Map(dayIds.map(id=>[id,events.filter(e=>e.dayId===id)]));
  const warnings:string[]=[];
  const result:FuelEventResult[]=[];
  const byDay:FuelDayForecast[]=[];
  const totalSuppliedKnownGrams=round(state.reduce((n,s)=>n+(s.startingGrams??0),0));
  const first=state.filter(s=>s.available);
  const initialKnownGrams=round(first.reduce((n,s)=>n+(s.remaining??0),0));
  const countedInitialGrams=round(first.filter(s=>countsFuelContents(plan,s)).reduce((n,s)=>n+(s.remaining??0),0));
  const initialTareKnownGrams=round(first.reduce((n,s)=>n+(s.countContainerInPack?s.tareGrams??0:0),0));
  const hasUnknownStartingFuel=state.some(s=>s.startingGrams===null);
  let unknownPastUse=false;
  let hasUnknownDemand=false;
  let totalRequestedKnownGrams=0,totalShortfallKnownGrams=0;
  const mass=()=>round(state.reduce((n,s)=>n+(s.available?(s.remaining??0):0),0));
  const countedMass=()=>round(state.reduce((n,s)=>n+(s.available&&countsFuelContents(plan,s)?s.remaining??0:0),0));
  const tare=()=>round(state.reduce((n,s)=>n+(s.available&&s.countContainerInPack?(s.tareGrams??0):0),0));
  const unquantified=()=>unknownPastUse||state.some(s=>s.available&&s.remaining===null);
  const exact=()=>unquantified()?null:mass();
  const carried=()=>round(countedMass()+tare());
  const take=(supplyId:string,grams:number|null):{fulfilled:number;shortfall:number|null;warnings:string[]}=>{
    if(grams===null){unknownPastUse=true;hasUnknownDemand=true;
      return {fulfilled:0,shortfall:null,warnings:['Fuel use is unknown; subsequent balances cannot be confirmed.']};}
    totalRequestedKnownGrams=round(totalRequestedKnownGrams+grams);
    if(unknownPastUse)return {fulfilled:0,shortfall:null,warnings:['Earlier unknown consumption prevents confirming this quantity.']};
    const chosen=index.get(supplyId);
    if(!chosen||!chosen.available||chosen.discarded)
      return {fulfilled:0,shortfall:grams,warnings:['Selected fuel supply is unavailable at this point in the itinerary.']};
    if(chosen.remaining===null)
      return {fulfilled:0,shortfall:null,warnings:['Selected fuel quantity is unknown; cannot confirm the debit.']};
    const fulfilled=round(Math.min(chosen.remaining,grams));
    chosen.remaining=round(Math.max(0,chosen.remaining-fulfilled));
    chosen.used=round(chosen.used+fulfilled);
    const rest=round(Math.max(0,grams-fulfilled));
    return {fulfilled,shortfall:rest,warnings:rest>0?[`Selected fuel supply cannot fulfill ${rest} g of this consumption.`]:[]};
  };
  const takeDaily=(grams:number|null,preferredId?:string):{fulfilled:number;shortfall:number|null;warnings:string[]}=>{
    if(grams===null){unknownPastUse=true;hasUnknownDemand=true;
      return {fulfilled:0,shortfall:null,warnings:['Daily fuel usage is unknown; later balances are not exact.']};}
    totalRequestedKnownGrams=round(totalRequestedKnownGrams+grams);
    if(unknownPastUse)return {fulfilled:0,shortfall:null,warnings:['Earlier unknown consumption prevents confirming this day’s fuel use.']};
    const candidates=state.filter(s=>s.available&&!s.discarded)
      .sort((a,b)=>Number(b.id===preferredId)-Number(a.id===preferredId));
    let remaining=grams,fulfilled=0;
    for(const s of candidates){
      if(remaining<=0)break;
      if(s.remaining===null)continue;
      const take=Math.min(s.remaining,remaining);
      s.remaining=round(s.remaining-take);s.used=round(s.used+take);
      remaining=round(remaining-take);fulfilled=round(fulfilled+take);
    }
    const w:string[]=[];
    if(preferredId&&!candidates.some(s=>s.id===preferredId))w.push('Preferred supply was not available; other supplies were used.');
    if(remaining>0&&candidates.some(s=>s.remaining===null))return {fulfilled,shortfall:null,warnings:[...w,'Unmeasured fuel supply may cover the remaining daily demand.']};
    return {fulfilled,shortfall:remaining,warnings:[...w,...(remaining>0?[`Daily fuel shortage: ${remaining} g.`]:[])]};
  };
  for(const dayId of dayIds){
    let addedKnownGrams=0;
    for(const s of state){
      if(s.availableDayId===dayId&&!s.available&&!s.discarded){s.available=true;addedKnownGrams=round(addedKnownGrams+(s.remaining??0));}
    }
    let peak=carried();
    const startGrams=exact(),knownStartGrams=mass(),tareMassStartGrams=tare(),countedStartGrams=countedMass();
    let countedUsedGrams=0;
    const dayWarnings:string[]=[];
    let requestedGrams:number|null=0,fulfilledGrams=0,shortfallGrams:number|null=0;
    const dayEvents=perDay.get(dayId)??[];
    const consumptionEvents=dayEvents.some(e=>e.kind==='consume');
    const consumeResults:FuelEventResult[]=[];
    let previousClock:string|undefined;
    for(const event of dayEvents){
      const countedBefore=countedMass();
      const s=index.get(event.supplyId);
      let requested:number|null=null,fulfilled=0,shortfall:number|null=0;
      const warningsForEvent:string[]=[];
      if(event.time){
        if(previousClock&&event.time<previousClock)warningsForEvent.push('Clock time is earlier than a preceding event; order, not time, controls the ledger.');
        previousClock=event.time;
      }
      if(event.kind==='resupply'){
        if(!s||s.arrivalEventId!==event.id)warningsForEvent.push('Resupply event is not linked to this supply.');
        else if(s.available||s.discarded)warningsForEvent.push('Supply was already available or discarded; arrival was not counted again.');
        else {s.available=true;addedKnownGrams=round(addedKnownGrams+(s.remaining??0));}
      } else if(event.kind==='consume'){
        requested=event.grams??null;
        const t=event.supplyId==='auto' ? takeDaily(requested,event.preferredSupplyId) : take(event.supplyId,requested);
        fulfilled=t.fulfilled;shortfall=t.shortfall;warningsForEvent.push(...t.warnings);
      } else if(event.kind==='handoff'){
        if(!s||!s.available||s.discarded)warningsForEvent.push('Cannot hand off a supply not currently carried.');
        else s.ownerId=event.participantId;
      } else if(event.kind==='discard'){
        if(!s||!s.available||s.discarded)warningsForEvent.push('Supply is unavailable for removal.');
        else if(s.remaining===null||unknownPastUse)warningsForEvent.push('Cannot confirm the container is empty; removal was not applied.');
        else if(s.remaining>0)warningsForEvent.push('Cannot remove this supply as empty while it still contains fuel.');
        else {s.available=false;s.discarded=true;
          if(s.linkedGearItemId)warningsForEvent.push('Builder gear weight is unchanged. Remove the container from Builder if appropriate.');}
      }
      if(shortfall!==null&&shortfall>0)totalShortfallKnownGrams=round(totalShortfallKnownGrams+shortfall);
      const countedContentsDeltaGrams=round(countedMass()-countedBefore);
      if(event.kind==='consume')countedUsedGrams=round(countedUsedGrams-countedContentsDeltaGrams);
      const eventResult:FuelEventResult={eventId:event.id,dayId,kind:event.kind,supplyId:event.supplyId,
        requestedGrams:requested,fulfilledGrams:fulfilled,shortfallGrams:shortfall,countedContentsDeltaGrams,
        remainingSupplyGrams:s?(unknownPastUse&&s.available?null:s.remaining):null,
        remainingTotalGrams:exact(),...(s?.ownerId?{ownerId:s.ownerId}:{}),warnings:warningsForEvent};
      if(event.kind==='consume')consumeResults.push(eventResult);
      result.push(eventResult);
      dayWarnings.push(...warningsForEvent);
      peak=Math.max(peak,carried());
    }
    if(consumptionEvents){
      // Validator rejects simultaneous non-null day totals, so event amounts are authoritative.
      requestedGrams=consumeResults.some(r=>r.requestedGrams===null)?null:
        round(consumeResults.reduce((n,r)=>n+(r.requestedGrams??0),0));
      fulfilledGrams=round(consumeResults.reduce((n,r)=>n+r.fulfilledGrams,0));
      shortfallGrams=consumeResults.some(r=>r.shortfallGrams===null)?null:
        round(consumeResults.reduce((n,r)=>n+(r.shortfallGrams??0),0));
    } else {
      const day=schedule.get(dayId);
      requestedGrams=day?.gramsUsed??null;
      const before=countedMass();
      const t=takeDaily(requestedGrams,day?.preferredSupplyId);
      countedUsedGrams=round(before-countedMass());
      if(plan.dailyPlanning&&dayEvents.some(e=>e.kind==='resupply')&&requestedGrams!==0)dayWarnings.push('Daily total includes this day’s pickups; availability before pickup is not verified.');
      fulfilledGrams=t.fulfilled;shortfallGrams=t.shortfall;
      dayWarnings.push(...t.warnings);
      if(t.shortfall!==null&&t.shortfall>0)totalShortfallKnownGrams=round(totalShortfallKnownGrams+t.shortfall);
    }
    const endGrams=exact(),knownEndGrams=mass(),tareMassEndGrams=tare(),countedEndGrams=countedMass();
    const reserveGapGrams=endGrams===null?null:round(Math.max(0,plan.reserveGrams-endGrams));
    if(reserveGapGrams!==null&&reserveGapGrams>0)dayWarnings.push('Remaining fuel is below your selected reserve.');
    byDay.push({dayId,requestedGrams,fulfilledGrams,shortfallGrams,addedKnownGrams,
      knownStartGrams,knownEndGrams,startGrams,endGrams,countedStartGrams,countedEndGrams,countedUsedGrams,tareMassStartGrams,tareMassEndGrams,
      uncertain:endGrams===null,reserveGapGrams,warnings:dayWarnings,peakCarriedFuelMassGrams:peak});
  }
  if(hasUnknownStartingFuel)warnings.push('One or more fuel supplies have an unknown starting quantity.');
  if(state.some(s=>s.countContainerInPack&&s.tareGrams===null))warnings.push('Some fuel container tare weights are unknown.');
  if(hasUnknownDemand)warnings.push('Unspecified fuel consumption makes some balances uncertain.');
  if(plan.days.some(d=>!dayIndex.has(d.dayId))||events.some(e=>!dayIndex.has(e.dayId)))
    warnings.push('Some fuel entries refer to itinerary days no longer present.');
  if(state.some(s=>s.availableDayId&&!dayIndex.has(s.availableDayId)))warnings.push('A fuel supply arrival day no longer exists.');
  return {days:byDay,eventResults:result,warnings,initialKnownGrams,initialTareKnownGrams,countedInitialGrams,
    hasUnknownStartingFuel,totalSuppliedKnownGrams,totalRequestedKnownGrams,hasUnknownDemand,
    totalShortfallKnownGrams,countContentsInPack:plan.countContentsInPack,
    supplies:state.map(s=>({id:s.id,name:s.name,fuelType:s.fuelType,dayId:s.availableDayId??null,
      startingGrams:s.startingGrams,remainingGrams:unknownPastUse&&s.available?null:s.remaining,
      usedGrams:s.used,capacityGrams:s.capacityGrams,isAvailable:s.available,
      countContainerInPack:s.countContainerInPack,tareGrams:s.tareGrams,
      ...(s.ownerId?{ownerId:s.ownerId}:{})}))};
}


