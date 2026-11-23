/** Chronological, container-based water planning. */
export type WaterKind = "clean" | "untreated";
export type WaterContainer = {
  id: string; name: string; capacityL: number; startingLiters: number; kind: WaterKind;
  linkedGearItemId?: string; notes?: string;
};
export type WaterEventKind = "refill" | "consume" | "treat" | "transfer" | "discard";
export type WaterTreatmentMethod = "filter" | "chemical" | "boil" | "uv" | "other";
export type WaterDemandSettings = { campLPerPersonDay: number; cookingLPerPersonDay: number };
/** Explicitly entered treatment consumables. One unit treats at most litersPerUnit in this planning model.
 * Coverage is supplied by the user, not inferred from brands or assumed to be medically effective.
 */
export type WaterTreatmentSupply = {
  id: string; name: string; startingUnits: number; litersPerUnit: number;
  linkedGearItemId?: string; notes?: string;
};
/** Optional filter media lifetime. This is rated volume remaining, not a safety test. */
export type WaterFilter = { id: string; name: string; remainingCapacityLiters: number; linkedGearItemId?: string; notes?: string };
export type WaterFilterBalance = { id: string; name: string; startingLiters: number; usedLiters: number; remainingLiters: number };
export type WaterSupplyBalance = {
  id: string; name: string; startingUnits: number; usedUnits: number; remainingUnits: number;
};
export type WaterEventBalance = {
  id: string; dayId: string; kind: WaterEventKind; requestedLiters: number;
  fulfilledLiters: number; shortfallLiters: number; overflowLiters: number;
  cleanAfterLiters: number; untreatedAfterLiters: number; totalAfterLiters: number;
  warnings: string[]; treatmentSupplyId?: string; treatmentUnitsUsed?: number; treatmentUnitsRemaining?: number;
  filterId?: string; filterLitersUsed?: number; filterLitersRemaining?: number;
};
export type WaterPurpose = "drinking" | "cooking" | "hot-drink" | "cleaning" | "other";
export type WaterSourceQuality = "verified-potable" | "untreated" | "unknown";
export type WaterEvent = {
  id: string; dayId: string; position: number; kind: WaterEventKind; liters: number;
  containerId: string; targetContainerId?: string; waypointId?: string;
  purpose?: WaterPurpose; sourceQuality?: WaterSourceQuality; participantId?: string;
  note?: string;
  treatmentMethod?: WaterTreatmentMethod;
  treatmentGearItemId?: string;
  treatmentWaitMinutes?: number; treatmentSupplyId?: string; filterId?: string;
};
export type WaterPlan = {
  startingLiters: number; countInPack: boolean; reserveLiters: number; containers: WaterContainer[]; events: WaterEvent[]; demand?: WaterDemandSettings; treatmentSupplies?: WaterTreatmentSupply[]; filters?: WaterFilter[];
};
export type WaterProjectionDay = {
  dayId: string; startLiters: number; endLiters: number; cleanEndLiters: number;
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
  if (!isObject(value) || !only(value,["startingLiters","countInPack","reserveLiters","containers","events","demand","treatmentSupplies","filters"]) ||
      !isNumber(value.startingLiters,0,1000) || typeof value.countInPack !== "boolean" ||
      !isNumber(value.reserveLiters,0,100)) throw new Error("Invalid water plan.");
  const validDays = new Set(days);
  let demand:WaterDemandSettings|undefined;
  if (value.demand !== undefined) {
    if (!isObject(value.demand) || !only(value.demand,["campLPerPersonDay","cookingLPerPersonDay"]) ||
        !isNumber(value.demand.campLPerPersonDay,0,20) || !isNumber(value.demand.cookingLPerPersonDay,0,20))
      throw new Error("Invalid water demand assumptions.");
    demand={campLPerPersonDay:value.demand.campLPerPersonDay,cookingLPerPersonDay:value.demand.cookingLPerPersonDay};
  }
  const supplies = value.treatmentSupplies === undefined ? undefined : arr(value.treatmentSupplies,30,"water treatment supplies").map(row => {
    if (!only(row,["id","name","startingUnits","litersPerUnit","linkedGearItemId","notes"]) ||
        !string(row.id,100) || !row.id || !string(row.name,100) || !row.name.trim() ||
        !Number.isSafeInteger(row.startingUnits) || !isNumber(row.startingUnits,0,100000) ||
        !isNumber(row.litersPerUnit,0.05,100) ||
        (row.linkedGearItemId!==undefined && (!string(row.linkedGearItemId,200) || !row.linkedGearItemId)) ||
        (row.notes!==undefined && !string(row.notes,300))) throw new Error("Invalid water treatment supply.");
    return {id:row.id as string,name:(row.name as string).trim(),startingUnits:row.startingUnits as number,
      litersPerUnit:row.litersPerUnit as number,
      ...(row.linkedGearItemId===undefined?{}:{linkedGearItemId:row.linkedGearItemId as string}),
      ...(row.notes===undefined?{}:{notes:row.notes as string})};
  });
  if (supplies) unique(supplies,"water treatment supply");
  const filters=value.filters===undefined?undefined:arr(value.filters,24,"water filters").map(row=>{
    if(!only(row,["id","name","remainingCapacityLiters","linkedGearItemId","notes"]) ||
      !string(row.id,100)||!row.id||!string(row.name,100)||!row.name.trim()||
      !isNumber(row.remainingCapacityLiters,0,100000)||
      (row.linkedGearItemId!==undefined&&(!string(row.linkedGearItemId,200)||!row.linkedGearItemId))||
      (row.notes!==undefined&&!string(row.notes,300))) throw new Error("Invalid filter capacity or metadata.");
    return {id:row.id as string,name:(row.name as string).trim(),remainingCapacityLiters:row.remainingCapacityLiters as number,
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
    if (!only(row,["id","dayId","position","kind","liters","containerId","targetContainerId","waypointId","purpose","sourceQuality","participantId","note","treatmentMethod","treatmentGearItemId","treatmentWaitMinutes","treatmentSupplyId","filterId"]) ||
        !string(row.id,100) || !row.id || !string(row.dayId,200) || !validDays.has(row.dayId) ||
        !Number.isSafeInteger(row.position) || !isNumber(row.position,0,9999) ||
        !["refill","consume","treat","transfer","discard"].includes(String(row.kind)) ||
        !isNumber(row.liters,0.001,100) || !string(row.containerId,100) || !ids.has(row.containerId) ||
        (row.targetContainerId !== undefined && (!string(row.targetContainerId,100) || !ids.has(row.targetContainerId))) ||
        (row.waypointId !== undefined && (!string(row.waypointId,200) || !stops.has(row.waypointId))) ||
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
    const source=byId.get(row.containerId as string)!;
    const target=row.targetContainerId === undefined ? undefined : byId.get(row.targetContainerId as string);
    if ((kind==="transfer" || kind==="treat") !== !!target || (target && target.id===source.id) ||
        (kind==="transfer" && target?.kind!==source.kind) ||
        (kind==="treat" && (source.kind!=="untreated" || target?.kind!=="clean")) ||
        (kind==="consume" && source.kind!=="clean") ||
        (kind==="refill" && (!row.sourceQuality || (source.kind==="clean" && row.sourceQuality==="untreated") || (source.kind==="untreated" && row.sourceQuality==="verified-potable"))) ||
        (kind!=="refill" && row.sourceQuality!==undefined) ||
        (kind!=="consume" && (row.purpose!==undefined || row.participantId!==undefined)) ||
        (kind!=="treat" && (row.treatmentMethod!==undefined || row.treatmentGearItemId!==undefined || row.treatmentWaitMinutes!==undefined)) ||
        (kind==="treat" && row.treatmentGearItemId!==undefined && row.treatmentMethod===undefined) ||
        (row.treatmentSupplyId!==undefined && (kind!=="treat" || row.treatmentMethod!=="chemical")) ||
        (row.filterId!==undefined && (kind!=="treat" || row.treatmentMethod!=="filter")) ||
        (kind==="refill" && row.waypointId !== undefined && !["water","resupply"].includes(stops.get(row.waypointId as string)?.kind??"")) ||
        (row.waypointId !== undefined && stops.get(row.waypointId as string)?.dayId && stops.get(row.waypointId as string)?.dayId !== row.dayId)) throw new Error("Invalid water event transfer, source, or destination.");
    return {
      id:row.id as string,dayId:row.dayId as string,position:row.position as number,kind,liters:row.liters as number,
      containerId:row.containerId as string,
      ...(target ? {targetContainerId:target.id} : {}),
      ...(row.waypointId === undefined ? {} : {waypointId:row.waypointId as string}),
      ...(row.purpose === undefined ? {} : {purpose:row.purpose as WaterPurpose}),
      ...(row.sourceQuality === undefined ? {} : {sourceQuality:row.sourceQuality as WaterSourceQuality}),
      ...(row.participantId === undefined ? {} : {participantId:row.participantId as string}),
      ...(row.note === undefined ? {} : {note:row.note as string}),
      ...(row.treatmentMethod === undefined ? {} : {treatmentMethod:row.treatmentMethod as WaterTreatmentMethod}),
      ...(row.treatmentGearItemId === undefined ? {} : {treatmentGearItemId:row.treatmentGearItemId as string}),
      ...(row.treatmentWaitMinutes === undefined ? {} : {treatmentWaitMinutes:row.treatmentWaitMinutes as number}),
      ...(row.treatmentSupplyId === undefined ? {} : {treatmentSupplyId:row.treatmentSupplyId as string}),
      ...(row.filterId === undefined ? {} : {filterId:row.filterId as string}),
    };
  });
  unique(events,"water event");
  if (Math.abs(round(containers.reduce((n,c)=>n+c.startingLiters,0))-value.startingLiters)>0.001) throw new Error("Water starting quantity must match container contents.");
  return {startingLiters:value.startingLiters,countInPack:value.countInPack,
    reserveLiters:value.reserveLiters,containers,events,...(demand?{demand}:{}),
    ...(supplies?{treatmentSupplies:supplies}:{}),...(filters?{filters}:{})};
}
/** Non-throwing read of the current event model; invalid data is omitted. */
export function readWaterPlan(value: unknown): WaterPlan | undefined {
  if (!isObject(value) || !Array.isArray(value.events) || !Array.isArray(value.containers)) return undefined;
  try {
    const events=value.events.filter(isObject);
    const days=[...new Set(events.map(e=>e.dayId).filter((id):id is string=>typeof id==="string"))];
    const stops=events.flatMap(e=>typeof e.waypointId==="string"?[{id:e.waypointId,kind:e.kind==="refill"?"water":"waypoint",dayId:e.dayId as string}]:[]);
    const people=events.flatMap(e=>typeof e.participantId==="string"?[e.participantId]:[]);
    return validateWaterPlan(value,days,stops,people);
  } catch { return undefined; }
}
/** Deterministic capacity-aware simulation. Unknown/refill source reliability is never auto-confirmed. */
export function projectWaterPlan(plan: WaterPlan | undefined, dayIds: readonly string[], points: readonly {id:string; resource?:{refillConfirmed?:boolean;waterReliability?:string}}[] = []): WaterProjection {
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
    const start=total();let peak=start,used=0,added=0,treated=0,discarded=0,short=0,overflow=0;
    const entries=(plan.events??[]).filter(e=>e.dayId===dayId).sort((a,b)=>a.position-b.position || a.id.localeCompare(b.id));
    for (const event of entries){
      const previousShortfall=short, previousOverflow=overflow;
      const eventWarnings:string[]=[];
      let fulfilled=0;
      let treatmentUnitsUsed=0;
      let treatmentUnitsRemaining:number|undefined;
      let filterLitersUsed:number|undefined;
      let filterLitersRemaining:number|undefined;
      const source=byId.get(event.containerId);
      if (!source){dayWarnings.push(`Water event ${event.id} references a missing container.`);continue;}
      const from=stock.get(source.id)??0;
      const dest=event.targetContainerId?byId.get(event.targetContainerId):undefined;
      const space=dest?Math.max(0,dest.capacityL-(stock.get(dest.id)??0)):Math.max(0,source.capacityL-from);
      if(event.kind==="refill"){
        const amount=Math.min(event.liters,space);stock.set(source.id,round(from+amount));added+=amount;overflow+=event.liters-amount;
        fulfilled=amount;
        if(event.sourceQuality!=="verified-potable")eventWarnings.push(`Refill ${event.id}: verify source and treatment before drinking.`);
        if(!event.waypointId)eventWarnings.push(`Refill ${event.id} is not linked to a mapped source.`);
        else {
          const waypoint=points.find(point=>point.id===event.waypointId);
          if (waypoint?.resource?.waterReliability==="unavailable")eventWarnings.push(`Refill ${event.id}: mapped source is marked unavailable.`);
          else if (waypoint && (waypoint as {kind?:string}).kind!=="resupply" && !waypoint.resource?.refillConfirmed)eventWarnings.push(`Refill ${event.id}: mapped water stop is not confirmed for refill.`);
          if (waypoint?.resource?.waterReliability==="seasonal")eventWarnings.push(`Refill ${event.id}: seasonal water source may be dry.`);
        }
      }else if(event.kind==="consume" || event.kind==="discard"){
        const amount=Math.min(event.liters,from);stock.set(source.id,round(from-amount));
        fulfilled=amount;
        if(event.kind==="consume"){
          used+=amount;short+=event.liters-amount;
          if(event.participantId)attribution.set(event.participantId,round((attribution.get(event.participantId)??0)+amount));
          else unattributed=round(unattributed+amount);
        }else{discarded+=amount;short+=event.liters-amount;}
      }else if(dest && (event.kind==="transfer" || event.kind==="treat")){
        const linkedSupply=event.kind==="treat" && event.treatmentMethod==="chemical" && event.treatmentSupplyId
          ? supplyById.get(event.treatmentSupplyId) : undefined;
        const availableUnits=linkedSupply?(supplyStock.get(linkedSupply.id)??0):undefined;
        const supplyLimit=linkedSupply&&availableUnits!==undefined
          ? round(availableUnits*linkedSupply.litersPerUnit):Infinity;
        const linkedFilter=event.kind==="treat"&&event.treatmentMethod==="filter"&&event.filterId
          ?filterById.get(event.filterId):undefined;
        const filterLimit=linkedFilter?(filterStock.get(linkedFilter.id)??0):Infinity;
        const moved=round(Math.min(from,space,event.liters,supplyLimit,filterLimit));
        stock.set(source.id,round(from-moved));stock.set(dest.id,round((stock.get(dest.id)??0)+moved));
        fulfilled=moved;
        short+=event.liters-moved;
        if(event.kind==="treat"){
          treated+=moved;
          if(!event.treatmentMethod)eventWarnings.push("Treatment method not specified; clean-water status is an assumption.");
          else if(!event.treatmentGearItemId)eventWarnings.push("Treatment equipment is not linked to Builder gear.");
          if(event.treatmentMethod==="filter"){
            if(linkedFilter){
              filterLitersUsed=moved;
              filterLitersRemaining=round(Math.max(0,(filterStock.get(linkedFilter.id)??0)-moved));
              filterStock.set(linkedFilter.id,filterLitersRemaining);
              if(moved+1e-9<Math.min(from,space,event.liters))
                eventWarnings.push(`Filter ${linkedFilter.name} has insufficient user-entered remaining rated capacity.`);
              else if(filterLitersRemaining===0)eventWarnings.push(`Filter ${linkedFilter.name} reached its user-entered rated capacity.`);
            }else eventWarnings.push("Filter lifetime is untracked; link a filter to monitor capacity.");
          }
          if(event.treatmentMethod==="chemical"){
            if(linkedSupply&&availableUnits!==undefined){
              treatmentUnitsUsed=moved>0?Math.min(availableUnits,Math.ceil(moved/linkedSupply.litersPerUnit-1e-9)):0;
              treatmentUnitsRemaining=availableUnits-treatmentUnitsUsed;
              supplyStock.set(linkedSupply.id,treatmentUnitsRemaining);
              if(event.liters>moved+1e-9&&supplyLimit<Math.min(from,space,event.liters)-1e-9)
                eventWarnings.push(`Chemical treatment supply ${linkedSupply.name} is insufficient for this planned transfer.`);
            }else eventWarnings.push("Chemical-treatment supplies are untracked; add a linked supply to check depletion.");
          }
        }
      }else dayWarnings.push(`Water event ${event.id} has no valid destination.`);
      peak=Math.max(peak,total());
      if(short>previousShortfall+1e-9)eventWarnings.push(`Water event ${event.id} could not be fully completed.`);
      if(overflow>previousOverflow+1e-9)eventWarnings.push(`Water event ${event.id} exceeded container capacity.`);
      dayWarnings.push(...eventWarnings);
      const cleanNow=round(containers.filter(c=>c.kind==="clean").reduce((n,c)=>n+(stock.get(c.id)??0),0));
      eventBalances.push({id:event.id,dayId,kind:event.kind,requestedLiters:event.liters,
        fulfilledLiters:round(fulfilled),shortfallLiters:round(short-previousShortfall),
        overflowLiters:round(overflow-previousOverflow),cleanAfterLiters:cleanNow,
        untreatedAfterLiters:round(total()-cleanNow),totalAfterLiters:total(),warnings:eventWarnings,
        ...(event.kind==="treat" && event.treatmentMethod==="chemical" && event.treatmentSupplyId && supplyById.has(event.treatmentSupplyId)?{treatmentSupplyId:event.treatmentSupplyId,treatmentUnitsUsed,treatmentUnitsRemaining}: {}),
        ...(event.kind==="treat" && event.treatmentMethod==="filter" && event.filterId && filterById.has(event.filterId)?{filterId:event.filterId,filterLitersUsed,filterLitersRemaining}:{})});
    }
    const end=total();const cleanEnd=round(containers.filter(c=>c.kind==="clean").reduce((n,c)=>n+(stock.get(c.id)??0),0));
    const reserveGap=round(Math.max(0,reserve-cleanEnd));
    if(reserveGap>0)dayWarnings.push("Clean water below planned reserve.");
    days.push({dayId,startLiters:start,endLiters:end,cleanEndLiters:cleanEnd,untreatedEndLiters:round(end-cleanEnd),peakLiters:round(peak),usedLiters:round(used),refilledLiters:round(added),treatedLiters:round(treated),discardedLiters:round(discarded),shortfallLiters:round(short),overflowLiters:round(overflow),reserveGapLiters:reserveGap,warnings:[...new Set(dayWarnings)]});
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

