import {fuelAmountBasis,type FuelAmountBasis} from './fuel-planning';
/** Chronological, container-based water planning. */
import {forecastWaterReliability,isAssumedWaterReliability} from "./trip-resources";
import {validAfterAnchor} from "./itinerary-event-anchor";
export type WaterKind = "clean" | "untreated";
export type WaterContainer = {
  id: string; name: string; capacityL: number; startingLiters: number; kind: WaterKind;
  linkedGearItemId?: string; notes?: string;
};
export type WaterEventKind = "refill" | "consume" | "treat" | "transfer" | "discard";
export type WaterTreatmentMethod = "filter" | "chemical" | "boil" | "uv" | "other";
/** Explicitly entered treatment consumables. One unit treats at most litersPerUnit in this planning model.
 * Coverage is supplied by the user, not inferred from brands or assumed to be medically effective.
 */
export type WaterTreatmentSupply = {
  id: string; name: string; startingUnits: number; litersPerUnit: number|null;
  linkedGearItemId?: string; notes?: string;
};
/** Optional filter media lifetime. This is rated volume remaining, not a safety test. */
export type WaterFilter = { id: string; name: string; remainingCapacityLiters: number; capacityTrackingEnabled?: boolean; linkedGearItemId?: string; notes?: string };
/** Explicit inventory setting wins; legacy positive records remain tracked. */
export function isFilterCapacityTracked(filter:WaterFilter,event?:WaterEvent):boolean {
  return filter.capacityTrackingEnabled ?? (filter.remainingCapacityLiters>0 && !event?.filterCapacityUntracked);
}
export type WaterFilterBalance = { id: string; name: string; startingLiters: number; usedLiters: number; remainingLiters: number };
export type WaterSupplyBalance = {
  id: string; name: string; startingUnits: number; usedUnits: number; remainingUnits: number;
};
export type WaterEventBalance = {
  id: string; dayId: string; kind: WaterEventKind; requestedLiters: number;
  fulfilledLiters: number; shortfallLiters: number; overflowLiters: number;
  cleanBeforeLiters?: number;
  cleanAfterLiters: number; untreatedAfterLiters: number; totalAfterLiters: number;
  warnings: string[]; sourceAvailability?: "conditional" | "unavailable"; treatmentSupplyId?: string; treatmentUnitsUsed?: number; treatmentUnitsRemaining?: number;
  filterId?: string; filterLitersUsed?: number; filterLitersRemaining?: number;
};
export type WaterPurpose = "drinking" | "cooking" | "hot-drink" | "cleaning" | "other";
export type WaterSourceQuality = "verified-potable" | "untreated" | "unknown";
export type WaterEvent = {
  id: string; dayId: string; position: number; kind: WaterEventKind; liters: number;
  /** Pooled clean-water operations use an empty container ID. Full refills may also target a specific container; zero is an instruction, not a quantity. */
  allocation?: "full" | "amount";
  containerId: string; targetContainerId?: string; waypointId?: string; afterWaypointId?: string;
  purpose?: WaterPurpose; sourceQuality?: WaterSourceQuality; participantId?: string;
  note?: string;
  /** Projection-only pooled consumption; rejected by the saved-plan validator. */
  automatic?: {kind:"drinking"|"meal";label:string;destinationId?:string;mealEventId?:string};
  treatmentMethod?: WaterTreatmentMethod;
  /** Explicit fuel planning amount for an existing treatment event; null = unspecified. */
  treatmentFuelGrams?: number|null;
  treatmentFuelAmountBasis?: FuelAmountBasis;
  treatmentGearItemId?: string;
  treatmentWaitMinutes?: number; treatmentSupplyId?: string; filterId?: string;
  /** Explicit opt-out of rated lifetime accounting for a planned refill. */
  filterCapacityUntracked?: true;
};
/** Treatment planning is independent of a source's expected flow or availability.
 * A manual potable-source record is not an independent safety certification. */
export const refillTreatmentNotices = {
  missing: {title:"No treatment planned",detail:"Water safety is unverified. Plan appropriate treatment before drinking."},
} as const;
export function refillTreatmentNotice(event:Pick<WaterEvent,"kind"|"sourceQuality"|"treatmentMethod">) {
  if(event.kind!=="refill"||event.sourceQuality==="verified-potable"||event.treatmentMethod)return null;
  return refillTreatmentNotices.missing;
}
export type WaterPlan = {
  startingLiters: number; countInPack: boolean; reserveLiters: number; containers: WaterContainer[]; events: WaterEvent[]; treatmentSupplies?: WaterTreatmentSupply[]; filters?: WaterFilter[];
};
export type WaterProjectionDay = {
  dayId: string; startLiters: number; cleanStartLiters?: number; endLiters: number; cleanEndLiters: number;
  untreatedEndLiters: number; peakLiters?: number; usedLiters: number; refilledLiters: number;
  treatedLiters: number; discardedLiters: number; shortfallLiters: number;
  overflowLiters: number; reserveGapLiters: number; warnings: string[];
};
export type WaterProjection = {
  days: WaterProjectionDay[]; initialLiters: number; capacityLiters: number | null;
  totalShortfallLiters: number; totalOverflowLiters: number; warnings: string[];
  eventBalances?: WaterEventBalance[];
  consumedByParticipant?: { participantId: string; liters: number }[];
  unattributedConsumptionLiters?: number; treatmentSupplyBalances?: WaterSupplyBalance[]; filterBalances?: WaterFilterBalance[];
};
const round = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const isNumber = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const string = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const only = (object: Record<string, unknown>, allowed: string[]) => Object.keys(object).every(key => allowed.includes(key));
function arr(value: unknown, maximum: number, label: string): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > maximum || !value.every(isObject)) throw new Error(`Invalid ${label} (limit ${maximum}).`);
  return value;
}
function unique(list: { id: string }[], label: string) {
  if (new Set(list.map(x => x.id)).size !== list.length) throw new Error(`Duplicate ${label} identifier.`);
}
/** Validate the single container-and-event water model. */
export function validateWaterPlan(value: unknown, days: readonly string[], points: readonly {id: string; kind: string; dayId?: string | null}[] = [], participantIds: readonly string[] = []): WaterPlan {
  if (!isObject(value) || !only(value,["startingLiters","countInPack","reserveLiters","containers","events","treatmentSupplies","filters"]) ||
      !isNumber(value.startingLiters,0,1000) || typeof value.countInPack !== "boolean" ||
      !isNumber(value.reserveLiters,0,100)) throw new Error("Invalid water plan.");
  const validDays = new Set(days);
  const supplies = value.treatmentSupplies === undefined ? undefined : arr(value.treatmentSupplies,30,"water treatment supplies").map(row => {
    if (!only(row,["id","name","startingUnits","litersPerUnit","linkedGearItemId","notes"]) ||
        !string(row.id,100) || !row.id || !string(row.name,100) || !row.name.trim() ||
        !Number.isSafeInteger(row.startingUnits) || !isNumber(row.startingUnits,0,100000) ||
        (row.litersPerUnit!==null&&!isNumber(row.litersPerUnit,0.05,100)) ||
        (row.linkedGearItemId!==undefined && (!string(row.linkedGearItemId,200) || !row.linkedGearItemId)) ||
        (row.notes!==undefined && !string(row.notes,300))) throw new Error("Invalid water treatment supply.");
    return {id:row.id as string,name:(row.name as string).trim(),startingUnits:row.startingUnits as number,
      litersPerUnit:row.litersPerUnit as number|null,
      ...(row.linkedGearItemId===undefined?{}:{linkedGearItemId:row.linkedGearItemId as string}),
      ...(row.notes===undefined?{}:{notes:row.notes as string})};
  });
  if (supplies) unique(supplies,"water treatment supply");
  const filters=value.filters===undefined?undefined:arr(value.filters,24,"water filters").map(row=>{
    if(!only(row,["id","name","remainingCapacityLiters","capacityTrackingEnabled","linkedGearItemId","notes"]) ||
      !string(row.id,100)||!row.id||!string(row.name,100)||!row.name.trim()||
      !isNumber(row.remainingCapacityLiters,0,100000)||
      (row.capacityTrackingEnabled!==undefined&&typeof row.capacityTrackingEnabled!=="boolean")||
      (row.linkedGearItemId!==undefined&&(!string(row.linkedGearItemId,200)||!row.linkedGearItemId))||
      (row.notes!==undefined&&!string(row.notes,300))) throw new Error("Invalid filter capacity or metadata.");
    return {id:row.id as string,name:(row.name as string).trim(),remainingCapacityLiters:row.remainingCapacityLiters as number,
      ...(row.capacityTrackingEnabled===undefined?{}:{capacityTrackingEnabled:row.capacityTrackingEnabled as boolean}),
      ...(row.linkedGearItemId===undefined?{}:{linkedGearItemId:row.linkedGearItemId as string}),
      ...(row.notes===undefined?{}:{notes:row.notes as string})};
  });
  if(filters)unique(filters,"water filter");
  const filterIds=new Set((filters??[]).map(f=>f.id));
  const supplyIds=new Set((supplies??[]).map(s=>s.id));
  const containers = arr(value.containers,24,"water containers").map(row => {
    if (!only(row,["id","name","capacityL","startingLiters","kind","linkedGearItemId","notes"]) ||
        !string(row.id,100) || !row.id || !string(row.name,100) || !row.name.trim() ||
        !isNumber(row.capacityL,0.05,100) || !isNumber(row.startingLiters,0,100) || row.startingLiters > row.capacityL ||
        !["clean","untreated"].includes(String(row.kind)) ||
        (row.linkedGearItemId !== undefined && (!string(row.linkedGearItemId,200) || !row.linkedGearItemId)) ||
        (row.notes !== undefined && !string(row.notes,300))) throw new Error("Invalid water container or capacity.");
    return { id:row.id, name:row.name.trim(), capacityL:row.capacityL, startingLiters:row.startingLiters,
      kind:row.kind as WaterKind, ...(row.linkedGearItemId === undefined ? {} : {linkedGearItemId:row.linkedGearItemId as string}),
      ...(row.notes === undefined ? {} : {notes:row.notes as string}) };
  });
  unique(containers,"water container");
  const ids = new Set(containers.map(c=>c.id));
  const byId = new Map(containers.map(c=>[c.id,c]));
  const stops = new Map(points.map(p=>[p.id,p]));
  const people = new Set(participantIds);
  const events = arr(value.events,2000,"water events").map(row => {
    if (!only(row,["id","dayId","position","kind","liters","allocation","containerId","targetContainerId","waypointId","afterWaypointId","purpose","sourceQuality","participantId","note","treatmentMethod","treatmentGearItemId","treatmentWaitMinutes","treatmentSupplyId","filterId","filterCapacityUntracked","treatmentFuelGrams","treatmentFuelAmountBasis"]) ||
        !string(row.id,100) || !row.id || !string(row.dayId,200) || !validDays.has(row.dayId) ||
        !Number.isSafeInteger(row.position) || !isNumber(row.position,0,9999) ||
        !["refill","consume","treat","transfer","discard"].includes(String(row.kind)) ||
        !isNumber(row.liters,row.allocation==="full"?0:0.001,row.allocation==="amount"?2400:100) || !string(row.containerId,100) ||
        (row.allocation===undefined?!ids.has(row.containerId):!["full","amount"].includes(String(row.allocation))||(row.containerId!==""&&(row.allocation!=="full"||!ids.has(row.containerId)))) ||
        (row.targetContainerId !== undefined && (!string(row.targetContainerId,100) || !ids.has(row.targetContainerId))) ||
        (row.waypointId !== undefined && (!string(row.waypointId,200) || !stops.has(row.waypointId))) ||
        (row.afterWaypointId !== undefined && (!string(row.afterWaypointId,200) || !row.afterWaypointId || row.waypointId!==undefined || row.kind==="refill" || !validAfterAnchor({dayId:String(row.dayId),afterWaypointId:row.afterWaypointId},points))) ||
        (row.purpose !== undefined && !["drinking","cooking","hot-drink","cleaning","other"].includes(String(row.purpose))) ||
        (row.sourceQuality !== undefined && !["verified-potable","untreated","unknown"].includes(String(row.sourceQuality))) ||
        (row.participantId !== undefined && (!string(row.participantId,100) || !people.has(row.participantId))) ||
        (row.note !== undefined && !string(row.note,400)) ||
        (row.treatmentMethod !== undefined && !["filter","chemical","boil","uv","other"].includes(String(row.treatmentMethod))) ||
        (row.treatmentGearItemId !== undefined && (!string(row.treatmentGearItemId,200) || !row.treatmentGearItemId)) ||
        (row.treatmentWaitMinutes !== undefined && (!Number.isSafeInteger(row.treatmentWaitMinutes) || !isNumber(row.treatmentWaitMinutes,0,1440))) ||
        (row.treatmentSupplyId !== undefined && (!string(row.treatmentSupplyId,100) || !supplyIds.has(row.treatmentSupplyId))) ||
        (row.filterId !== undefined && (!string(row.filterId,100) || !filterIds.has(row.filterId))))
        throw new Error("Invalid water event or removed day, stop, or participant.");
    const kind=row.kind as WaterEventKind;
    const source=byId.get(row.containerId as string);
    const pooled=row.allocation!==undefined&&row.containerId==="";
    if((row.allocation==="full"&&(kind!=="refill"||row.liters!==0))||(pooled&&(kind!=="refill"&&kind!=="consume"||!containers.some(c=>c.kind==="clean")))) throw new Error("Invalid shared water allocation.");
    const target=row.targetContainerId === undefined ? undefined : byId.get(row.targetContainerId as string);
    if ((kind==="transfer" || kind==="treat") !== !!target || (target && target.id===source?.id) ||
        (kind==="transfer" && target?.kind!==source?.kind) ||
        (kind==="treat" && (source?.kind!=="untreated" || target?.kind!=="clean")) ||
        (kind==="consume" && !pooled && source?.kind!=="clean") ||
        (kind==="refill" && (!row.sourceQuality || ((pooled||source?.kind==="clean") && row.sourceQuality==="untreated") || (source?.kind==="untreated" && row.sourceQuality==="verified-potable"))) ||
        (kind!=="refill" && row.sourceQuality!==undefined) ||
        (kind!=="consume" && (row.purpose!==undefined || row.participantId!==undefined)) ||
        (!["treat","refill"].includes(kind) && (row.treatmentMethod!==undefined || row.treatmentGearItemId!==undefined || row.treatmentWaitMinutes!==undefined)) ||
        (kind==="refill" && (row.treatmentMethod!==undefined && (!(pooled||source?.kind==="clean") || !["filter","chemical"].includes(String(row.treatmentMethod)) || (row.treatmentMethod==="filter"&&!row.filterId) || (row.treatmentMethod==="chemical"&&!row.treatmentSupplyId)) || row.treatmentWaitMinutes!==undefined || row.treatmentGearItemId!==undefined)) ||
        (row.filterCapacityUntracked!==undefined && (row.filterCapacityUntracked!==true || kind!=="refill" || row.treatmentMethod!=="filter" || !row.filterId)) ||
        (row.treatmentFuelAmountBasis!==undefined&&(row.treatmentFuelGrams===undefined||!fuelAmountBasis(row.treatmentFuelAmountBasis))) ||
        (row.treatmentFuelGrams!==undefined && (kind!=="treat" || row.treatmentMethod!=="boil" || !(row.treatmentFuelGrams===null||isNumber(row.treatmentFuelGrams,0,100000)))) ||
        (kind==="treat" && row.treatmentGearItemId!==undefined && row.treatmentMethod===undefined) ||
        (row.treatmentSupplyId!==undefined && (!["treat","refill"].includes(kind) || row.treatmentMethod!=="chemical")) ||
        (row.filterId!==undefined && (!["treat","refill"].includes(kind) || row.treatmentMethod!=="filter")) ||
        (kind==="refill" && row.waypointId !== undefined && !["water","resupply"].includes(stops.get(row.waypointId as string)?.kind??"")) ||
        (row.waypointId !== undefined && stops.get(row.waypointId as string)?.dayId && stops.get(row.waypointId as string)?.dayId !== row.dayId)) throw new Error("Invalid water event transfer, source, or destination.");
    return {
      id:row.id as string,dayId:row.dayId as string,position:row.position as number,kind,liters:row.liters as number,
      containerId:row.containerId as string,
      ...(row.allocation!==undefined?{allocation:row.allocation as "full"|"amount"}:{}),
      ...(target ? {targetContainerId:target.id} : {}),
      ...(row.waypointId === undefined ? {} : {waypointId:row.waypointId as string}),
      ...(row.afterWaypointId === undefined ? {} : {afterWaypointId:row.afterWaypointId as string}),
      ...(row.purpose === undefined ? {} : {purpose:row.purpose as WaterPurpose}),
      ...(row.sourceQuality === undefined ? {} : {sourceQuality:row.sourceQuality as WaterSourceQuality}),
      ...(row.participantId === undefined ? {} : {participantId:row.participantId as string}),
      ...(row.note === undefined ? {} : {note:row.note as string}),
      ...(row.treatmentMethod === undefined ? {} : {treatmentMethod:row.treatmentMethod as WaterTreatmentMethod}),
      ...(row.treatmentGearItemId === undefined ? {} : {treatmentGearItemId:row.treatmentGearItemId as string}),
      ...(row.treatmentWaitMinutes === undefined ? {} : {treatmentWaitMinutes:row.treatmentWaitMinutes as number}),
      ...(row.treatmentSupplyId === undefined ? {} : {treatmentSupplyId:row.treatmentSupplyId as string}),
      ...(row.filterId === undefined ? {} : {filterId:row.filterId as string}),
      ...(row.treatmentFuelGrams===undefined?{}:{treatmentFuelGrams:row.treatmentFuelGrams as number|null}),
      ...(row.treatmentFuelAmountBasis===undefined?{}:{treatmentFuelAmountBasis:row.treatmentFuelAmountBasis as FuelAmountBasis}),
      ...(row.filterCapacityUntracked === true ? {filterCapacityUntracked:true as const} : {}),
    };
  });
  unique(events,"water event");
  if (Math.abs(round(containers.reduce((n,c)=>n+c.startingLiters,0))-value.startingLiters)>0.001) throw new Error("Water starting quantity must match container contents.");
  return {startingLiters:value.startingLiters,countInPack:value.countInPack,
    reserveLiters:value.reserveLiters,containers,events,
    ...(supplies?{treatmentSupplies:supplies}:{}),...(filters?{filters}:{})};
}
/** Non-throwing read of the current event model; invalid data is omitted. */
export function readWaterPlan(value: unknown): WaterPlan | undefined {
  if (!isObject(value) || !Array.isArray(value.events) || !Array.isArray(value.containers)) return undefined;
  try {
    const events=value.events.filter(isObject);
    const days=[...new Set(events.map(e=>e.dayId).filter((id):id is string=>typeof id==="string"))];
    // Reading has no authoritative route. Do not fabricate a day assignment or
    // let a second event at the same stop overwrite its refill-compatible kind.
    const anchors=new Map<string,{id:string;kind:string}>();
    for(const event of events)if(typeof event.waypointId==="string"){
      const id=event.waypointId;
      if(!anchors.has(id)||event.kind==="refill")anchors.set(id,{id,kind:event.kind==="refill"?"water":"waypoint"});
    }
    for(const event of events)if(typeof event.afterWaypointId==="string"&&!anchors.has(event.afterWaypointId))anchors.set(event.afterWaypointId,{id:event.afterWaypointId,kind:"waypoint"});
    const stops=[...anchors.values()];
    const people=events.flatMap(e=>typeof e.participantId==="string"?[e.participantId]:[]);
    return validateWaterPlan(value,days,stops,people);
  } catch { return undefined; }
}
/** Deterministic capacity-aware simulation. Unknown/refill source reliability is never auto-confirmed. */
export function projectWaterPlan(plan: WaterPlan | undefined, dayIds: readonly string[], points: readonly {id:string; resource?:{refillConfirmed?:boolean;waterReliability?:string;reliabilityOrigin?:string;osmSource?:{basis?:string}}}[] = []): WaterProjection {
  const days:WaterProjectionDay[]=[];
  const initial=plan?.startingLiters??0;
  if (!plan) return {days:dayIds.map(dayId=>({dayId,startLiters:0,endLiters:0,cleanEndLiters:0,untreatedEndLiters:0,usedLiters:0,refilledLiters:0,treatedLiters:0,discardedLiters:0,shortfallLiters:0,overflowLiters:0,reserveGapLiters:0,warnings:[]})),initialLiters:0,capacityLiters:null,totalShortfallLiters:0,totalOverflowLiters:0,warnings:[]};
  const containers=plan.containers;
  const stock=new Map(containers.map(c=>[c.id,c.startingLiters]));
  const byId=new Map(containers.map(c=>[c.id,c]));
  const total=()=>round([...stock.values()].reduce((a,b)=>a+b,0));
  const reserve=plan.reserveLiters??0;
  const warnings:string[]=[];
  const eventBalances:WaterEventBalance[]=[];
  const attribution=new Map<string,number>();
  const supplyStock=new Map((plan.treatmentSupplies??[]).map(s=>[s.id,s.startingUnits]));
  const supplyById=new Map((plan.treatmentSupplies??[]).map(s=>[s.id,s]));
  const filterStock=new Map((plan.filters??[]).map(f=>[f.id,f.remainingCapacityLiters]));
  const filterById=new Map((plan.filters??[]).map(f=>[f.id,f]));
  let unattributed=0;
  for(const dayId of dayIds){
    const dayWarnings:string[]=[];
    const start=total();const cleanStart=round(containers.filter(c=>c.kind==="clean").reduce((n,c)=>n+(stock.get(c.id)??0),0));let peak=start,used=0,added=0,treated=0,discarded=0,short=0,overflow=0;
    const entries=(plan.events??[]).filter(e=>e.dayId===dayId).sort((a,b)=>a.position-b.position || a.id.localeCompare(b.id));
    for (const event of entries){
      const previousShortfall=short, previousOverflow=overflow;
      const eventWarnings:string[]=[];
      let sourceAvailability:WaterEventBalance["sourceAvailability"];
      let fulfilled=0;
      let treatmentUnitsUsed=0;
      let treatmentUnitsRemaining:number|undefined;
      let filterLitersUsed:number|undefined;
      let filterLitersRemaining:number|undefined;
      const source=byId.get(event.containerId);
      const cleanContainers=containers.filter(c=>c.kind==="clean");
      const cleanBefore=round(cleanContainers.reduce((n,c)=>n+(stock.get(c.id)??0),0));
      const pooled=event.allocation!==undefined&&event.containerId==="";
      const freeClean=round(cleanContainers.reduce((n,c)=>n+Math.max(0,c.capacityL-(stock.get(c.id)??0)),0));
      if (!source&&!event.automatic&&!pooled){dayWarnings.push(`Water event ${event.id} references a missing container.`);continue;}
      const from=source?stock.get(source.id)??0:0;
      const dest=event.targetContainerId?byId.get(event.targetContainerId):undefined;
      const space=dest?Math.max(0,dest.capacityL-(stock.get(dest.id)??0)):Math.max(0,(source?.capacityL??0)-from);
      const requested=event.allocation==="full"?(pooled?freeClean:space):event.liters;
      if((event.automatic||pooled)&&event.kind==="consume"){
        let remaining=event.liters;
        for(const container of containers.filter(c=>c.kind==="clean")){
          const available=stock.get(container.id)??0;
          const take=round(Math.min(remaining,available));
          stock.set(container.id,round(available-take));remaining=round(remaining-take);
          if(remaining<=0)break;
        }
        fulfilled=round(event.liters-remaining);used+=fulfilled;short+=remaining;
        unattributed=round(unattributed+fulfilled);
        if(remaining>0)eventWarnings.push(event.automatic?.kind==="drinking"?"Estimated water may run out before the next stop.":"Additional water use exceeds available clean water.");
      }else if((source||pooled)&&event.kind==="refill"){
        const waypoint=event.waypointId?points.find(point=>point.id===event.waypointId):undefined;
        const reliability=forecastWaterReliability(waypoint?.resource);
        const unavailable=reliability==="unavailable";
        if(unavailable){
          sourceAvailability="unavailable";
          eventWarnings.push(`Refill ${event.id}: mapped source is marked unavailable. No water credited.`);
        }else {
          // Refill and treatment are one receipt, never two additions to water stock.
          const availableSpace=pooled?freeClean:space;
          const fitting=round(Math.min(requested,availableSpace));
          const filter=event.treatmentMethod==="filter"&&event.filterId?filterById.get(event.filterId):undefined;
          const supply=event.treatmentMethod==="chemical"&&event.treatmentSupplyId?supplyById.get(event.treatmentSupplyId):undefined;
          const filterLimit=filter&&isFilterCapacityTracked(filter,event)?(filterStock.get(filter.id)??0):Infinity;
          const units=supply?(supplyStock.get(supply.id)??0):0;
          const supplyLimit=supply?round(units*(supply.litersPerUnit??0)):Infinity;
          const missingTreatment=!!event.treatmentMethod&&(!filter&&!supply);
          const allowed=round(Math.min(fitting,missingTreatment?0:Infinity,filterLimit,supplyLimit));
          let remaining=allowed;
          if(pooled){
            for(const container of cleanContainers){
              const now=stock.get(container.id)??0;
              const amount=round(Math.min(remaining,Math.max(0,container.capacityL-now)));
              stock.set(container.id,round(now+amount));remaining=round(remaining-amount);
              if(remaining<=0)break;
            }
            if(!cleanContainers.length)eventWarnings.push("No clean-water containers available for shared refill.");
          }else if(source){stock.set(source.id,round(from+allowed));remaining=0;}
          fulfilled=round(allowed-remaining);added+=fulfilled;
          overflow+=round(requested-fitting);short+=round(fitting-fulfilled);
          if(missingTreatment)eventWarnings.push("Linked refill treatment is missing; no water credited.");
          if(filter&&isFilterCapacityTracked(filter,event)){
            filterLitersUsed=fulfilled;
            filterLitersRemaining=round(Math.max(0,filterLimit-fulfilled));
            filterStock.set(filter.id,filterLitersRemaining);
            if(fulfilled+1e-9<fitting)eventWarnings.push(`Filter ${filter.name} has insufficient user-entered remaining rated capacity.`);
          }
          if(supply){
            treatmentUnitsUsed=fulfilled>0&&supply.litersPerUnit!==null?Math.min(units,Math.ceil(fulfilled/supply.litersPerUnit-1e-9)):0;
            treatmentUnitsRemaining=units-treatmentUnitsUsed;
            supplyStock.set(supply.id,treatmentUnitsRemaining);
            if(fulfilled+1e-9<fitting)eventWarnings.push(supply.litersPerUnit===null?`Chemical treatment supply ${supply.name} has no recorded rated coverage; no treated water credited.`:`Chemical treatment supply ${supply.name} is insufficient for this planned refill.`);
          }
          if(filter||supply)treated+=fulfilled;
        }
        if(!unavailable){
          if(!event.waypointId)eventWarnings.push(`Refill ${event.id} is not linked to a mapped source.`);
          else if(waypoint && (waypoint as {kind?:string}).kind!=="resupply" && reliability!=="reliable"){
            if(reliability==="seasonal")eventWarnings.push(`Refill ${event.id}: seasonal water source may be dry.`);
            else if(isAssumedWaterReliability(waypoint.resource))eventWarnings.push(`Refill ${event.id}: mapped water stop has no reported availability. OSM default flow assumption; verify availability.`);
            else eventWarnings.push(`Refill ${event.id}: mapped water stop has no reported availability. Verify availability.`);
            if(fulfilled>0)sourceAvailability="conditional";
          }
          const treatmentNotice=refillTreatmentNotice(event);
          if(treatmentNotice)eventWarnings.push(`Refill ${event.id}: ${treatmentNotice.title}. ${treatmentNotice.detail}`);
        }
      }else if(source&&(event.kind==="consume" || event.kind==="discard")){
        const amount=Math.min(event.liters,from);stock.set(source.id,round(from-amount));
        fulfilled=amount;
        if(event.kind==="consume"){
          used+=amount;short+=event.liters-amount;
          if(event.participantId)attribution.set(event.participantId,round((attribution.get(event.participantId)??0)+amount));
          else unattributed=round(unattributed+amount);
        }else{discarded+=amount;short+=event.liters-amount;}
      }else if(source&&dest && (event.kind==="transfer" || event.kind==="treat")){
        const linkedSupply=event.kind==="treat" && event.treatmentMethod==="chemical" && event.treatmentSupplyId
          ? supplyById.get(event.treatmentSupplyId) : undefined;
        const availableUnits=linkedSupply?(supplyStock.get(linkedSupply.id)??0):undefined;
        const supplyLimit=linkedSupply&&availableUnits!==undefined
          ? round(availableUnits*(linkedSupply.litersPerUnit??0)):Infinity;
        const linkedFilter=event.kind==="treat"&&event.treatmentMethod==="filter"&&event.filterId
          ?filterById.get(event.filterId):undefined;
        const filterLimit=linkedFilter&&isFilterCapacityTracked(linkedFilter,event)?(filterStock.get(linkedFilter.id)??0):Infinity;
        const moved=round(Math.min(from,space,event.liters,supplyLimit,filterLimit));
        stock.set(source.id,round(from-moved));stock.set(dest.id,round((stock.get(dest.id)??0)+moved));
        fulfilled=moved;
        short+=event.liters-moved;
        if(event.kind==="treat"){
          treated+=moved;
          if(!event.treatmentMethod)eventWarnings.push("Treatment method not specified; clean-water status is an assumption.");
          else if(!event.treatmentGearItemId)eventWarnings.push("Treatment equipment is not linked to Builder gear.");
          if(event.treatmentMethod==="filter"){
            if(linkedFilter&&isFilterCapacityTracked(linkedFilter,event)){
              filterLitersUsed=moved;
              filterLitersRemaining=round(Math.max(0,(filterStock.get(linkedFilter.id)??0)-moved));
              filterStock.set(linkedFilter.id,filterLitersRemaining);
              if(moved+1e-9<Math.min(from,space,event.liters))
                eventWarnings.push(`Filter ${linkedFilter.name} has insufficient user-entered remaining rated capacity.`);
            }else if(!linkedFilter)eventWarnings.push("Filter lifetime is untracked; link a filter to monitor capacity.");
          }
          if(event.treatmentMethod==="chemical"){
            if(linkedSupply&&availableUnits!==undefined){
              treatmentUnitsUsed=moved>0&&linkedSupply.litersPerUnit!==null?Math.min(availableUnits,Math.ceil(moved/linkedSupply.litersPerUnit-1e-9)):0;
              treatmentUnitsRemaining=availableUnits-treatmentUnitsUsed;
              supplyStock.set(linkedSupply.id,treatmentUnitsRemaining);
              if(event.liters>moved+1e-9&&supplyLimit<Math.min(from,space,event.liters)-1e-9)
                eventWarnings.push(linkedSupply.litersPerUnit===null?`Chemical treatment supply ${linkedSupply.name} has no recorded rated coverage; no treated water credited.`:`Chemical treatment supply ${linkedSupply.name} is insufficient for this planned transfer.`);
            }else eventWarnings.push("Chemical-treatment supplies are untracked; add a linked supply to check depletion.");
          }
        }
      }else dayWarnings.push(`Water event ${event.id} has no valid destination.`);
      peak=Math.max(peak,total());
      if(short>previousShortfall+1e-9)eventWarnings.push(`Water event ${event.id} could not be fully completed.`);
      if(overflow>previousOverflow+1e-9)eventWarnings.push(`Water event ${event.id} exceeded container capacity.`);
      const cleanNow=round(containers.filter(c=>c.kind==="clean").reduce((n,c)=>n+(stock.get(c.id)??0),0));
      if(event.automatic&&cleanNow<reserve-0.0005)eventWarnings.push("Estimated clean water below planned reserve.");
      dayWarnings.push(...eventWarnings);
      eventBalances.push({id:event.id,dayId,kind:event.kind,requestedLiters:requested,cleanBeforeLiters:cleanBefore,
        fulfilledLiters:round(fulfilled),shortfallLiters:round(short-previousShortfall),
        overflowLiters:round(overflow-previousOverflow),cleanAfterLiters:cleanNow,
        untreatedAfterLiters:round(total()-cleanNow),totalAfterLiters:total(),warnings:eventWarnings,
        ...(sourceAvailability?{sourceAvailability}:{}),
        ...(["treat","refill"].includes(event.kind) && event.treatmentMethod==="chemical" && event.treatmentSupplyId && treatmentUnitsRemaining!==undefined && supplyById.has(event.treatmentSupplyId)?{treatmentSupplyId:event.treatmentSupplyId,treatmentUnitsUsed,treatmentUnitsRemaining}: {}),
        ...(["treat","refill"].includes(event.kind) && event.treatmentMethod==="filter" && event.filterId && filterLitersRemaining!==undefined && filterById.has(event.filterId)?{filterId:event.filterId,filterLitersUsed,filterLitersRemaining}:{})});
    }
    const end=total();const cleanEnd=round(containers.filter(c=>c.kind==="clean").reduce((n,c)=>n+(stock.get(c.id)??0),0));
    const reserveGap=round(Math.max(0,reserve-cleanEnd));
    if(reserveGap>0)dayWarnings.push("Clean water below planned reserve.");
    days.push({dayId,startLiters:start,cleanStartLiters:cleanStart,endLiters:end,cleanEndLiters:cleanEnd,untreatedEndLiters:round(end-cleanEnd),peakLiters:round(peak),usedLiters:round(used),refilledLiters:round(added),treatedLiters:round(treated),discardedLiters:round(discarded),shortfallLiters:round(short),overflowLiters:round(overflow),reserveGapLiters:reserveGap,warnings:[...new Set(dayWarnings)]});
  }
  if ((plan.events??[]).some(e=>!dayIds.includes(e.dayId)))warnings.push("Some water events reference removed trip days.");
  return {days,initialLiters:initial,capacityLiters:round(containers.reduce((n,c)=>n+c.capacityL,0)),totalShortfallLiters:round(days.reduce((n,d)=>n+d.shortfallLiters,0)),totalOverflowLiters:round(days.reduce((n,d)=>n+d.overflowLiters,0)),warnings,
    eventBalances,consumedByParticipant:[...attribution].map(([participantId,liters])=>({participantId,liters})),unattributedConsumptionLiters:unattributed,
    treatmentSupplyBalances:(plan.treatmentSupplies??[]).map(s=>({id:s.id,name:s.name,
      startingUnits:s.startingUnits,remainingUnits:supplyStock.get(s.id)??s.startingUnits,
      usedUnits:s.startingUnits-(supplyStock.get(s.id)??s.startingUnits)})),
    filterBalances:(plan.filters??[]).map(f=>({id:f.id,name:f.name,startingLiters:f.remainingCapacityLiters,
      remainingLiters:filterStock.get(f.id)??f.remainingCapacityLiters,
      usedLiters:round(f.remainingCapacityLiters-(filterStock.get(f.id)??f.remainingCapacityLiters))}))};
}






