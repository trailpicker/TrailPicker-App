/** System 5 / Phase 1: private resupply scheduling, without inventory mutations.
 * Planned contents do not change Food/Water/Fuel ledgers until later integration phases.
 */
export const RESUPPLY_STATUSES = ['draft','planned','arranged','confirmed','partially-collected','collected','missed','cancelled'] as const;
export type ResupplyStatus = typeof RESUPPLY_STATUSES[number];
export type ResupplyCategory = 'food'|'water'|'fuel';
export type ResupplyAllocation = { participantId:string; quantity:number|null };
export type ResupplyChecklistItem = { id:string; label:string; done:boolean };
export type ResupplyLogistics = { pickupInstructions?:string; contact?:string; reference?:string; deadline?:string; packageWeightGrams?:number|null };
export type ResupplyLine = {
  id: string; category: ResupplyCategory; description: string;
  /** null represents unknown rather than zero. */
  quantity: number|null; unit: 'units'|'g'|'L';
  /** Optional connection to an existing Food Inventory item; not a stock transaction. */
  foodId?: string;
  /** Actual received quantity. Undefined = not recorded, null = explicitly unknown. */
  receivedQuantity?: number|null;
  /** Water: existing container and declared source classification. */
  waterContainerId?: string;
  waterSourceQuality?: 'verified-potable'|'untreated'|'unknown';
  /** Explicit order within the existing Water/Fuel event ledger, not the pickup list. */
  waterPosition?: number;
  fuelOrder?: number;
  /** Fuel pickup means a NEW intact supply, not refilling a disposable canister. */
  fuelType?: 'isobutane-mix'|'propane'|'butane'|'white-gas'|'alcohol'|'solid'|'wood'|'other';
  fuelContainerType?: 'canister'|'bottle'|'cartridge'|'bag'|'other';
  fuelCapacityGrams?: number|null;
  fuelTareGrams?: number|null;
  fuelCountContainerInPack?: boolean;
  fuelLinkedGearItemId?:string;
  /** Advisory owner for an intact new fuel container; does not transfer fuel between supplies. */
  assignedParticipantId?:string;
  /** Advisory division of food/water, never additional inventory transactions. */
  allocations?:ResupplyAllocation[];
};
export type ResupplyEvent = {
  id: string; dayId: string; name: string; status: ResupplyStatus;
  /** Manual chronological sequence within day. It is authoritative until cross-ledger integration. */
  order: number; waypointId?: string; time?: string; notes: string;
  /** Explicit opt-in to affecting Food Inventory; older pickup records remain inert. */
  foodInventoryLinked?: boolean;
  waterInventoryLinked?: boolean;
  fuelInventoryLinked?: boolean;
  /** Availability relative to meal slots; absent means after dinner (conservative). */
  foodPosition?: 'before-breakfast'|'after-breakfast'|'after-lunch'|'after-dinner';
  templateId?:string;
  logistics?:ResupplyLogistics;
  checklist?:ResupplyChecklistItem[];
  lines: ResupplyLine[];
};
export type ResupplyPackageTemplate = {id:string;name:string;notes:string;lines:ResupplyLine[]};
/** Read-only what-if configuration. A scenario never changes actual receipts or saved ledger events. */
export type ResupplyScenario = {
  id:string;name:string;kind:'missed'|'delay'|'partial'|'upfront-food';
  /** Not needed for the food-only all-upfront comparison. */
  eventId?:string;
  /** Number of itinerary days after the original pickup; only for delay scenarios. */
  delayDays?:number;
  /** Percentage of status-aware expected/recorded contents; only for partial scenarios. */
  receiptPercent?:number;
};
export type ResupplyPlan = {version: 1; events: ResupplyEvent[]; templates?:ResupplyPackageTemplate[]; scenarios?:ResupplyScenario[]};
export type ResupplyStop = {id:string; dayId?:string|null; name?:string; time?:string|null};
export type ResupplyIssue = {code:string; eventId:string; message:string};
export const emptyResupplyPlan = ():ResupplyPlan => ({version:1,events:[]});
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const str=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max;
const keys=(v:Record<string,unknown>,allowed:readonly string[])=>Object.keys(v).every(k=>allowed.includes(k));
const uint=(v:unknown,max:number)=>Number.isSafeInteger(v)&&typeof v==='number'&&v>=0&&v<=max;
const quantity=(v:unknown,max:number)=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max);
const timeOK=(v:unknown)=>str(v,5)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v as string);
const allowedCategory=['food','water','fuel'] as const;
const unitFor=(category:ResupplyCategory,unit:unknown)=>category==='food'?(unit==='units'||unit==='g'):category==='water'?unit==='L':unit==='g';
const maxFor=(category:ResupplyCategory)=>category==='water'?1000:100000;
/** Reject untrusted input rather than silently changing it during save/import. */
export function validateResupplyPlan(raw:unknown,dayIds:readonly string[],stops:readonly ResupplyStop[]=[],foodIds:readonly string[]=[],participantIds?:readonly string[]):ResupplyPlan {
  if(!object(raw)||!keys(raw,['version','events','templates','scenarios'])||raw.version!==1||!Array.isArray(raw.events)||raw.events.length>250)throw Error('Invalid resupply plan.');
  const days=new Set(dayIds),waypoints=new Set(stops.map(p=>p.id)),foods=new Set(foodIds),people=participantIds?new Set(participantIds):null;
  const eventIds=new Set<string>();const lineIds=new Set<string>();
  const events:ResupplyEvent[]=raw.events.map((entry:unknown)=>{
    if(!object(entry)||!keys(entry,['id','dayId','name','status','order','waypointId','time','notes','lines','foodInventoryLinked','foodPosition','waterInventoryLinked','fuelInventoryLinked','templateId','logistics','checklist'])||
      !str(entry.id,100)||!entry.id||eventIds.has(entry.id as string)||
      !str(entry.dayId,200)||!days.has(entry.dayId as string)||
      !str(entry.name,100)||!(entry.name as string).trim()||
      !RESUPPLY_STATUSES.includes(entry.status as ResupplyStatus)||
      !uint(entry.order,10000)||!str(entry.notes,1000)||
      (entry.foodInventoryLinked!==undefined&&typeof entry.foodInventoryLinked!=='boolean')||
      (entry.waterInventoryLinked!==undefined&&typeof entry.waterInventoryLinked!=='boolean')||
      (entry.fuelInventoryLinked!==undefined&&typeof entry.fuelInventoryLinked!=='boolean')||
      (entry.foodPosition!==undefined&&!['before-breakfast','after-breakfast','after-lunch','after-dinner'].includes(entry.foodPosition as string))||
      (entry.waypointId!==undefined&&(!str(entry.waypointId,200)||!waypoints.has(entry.waypointId as string)))||
      (entry.time!==undefined&&!timeOK(entry.time))||
      (entry.templateId!==undefined&&(!str(entry.templateId,100)||!entry.templateId))||
      (entry.logistics!==undefined&&(!object(entry.logistics)||!keys(entry.logistics,['pickupInstructions','contact','reference','deadline','packageWeightGrams'])||
        (entry.logistics.pickupInstructions!==undefined&&!str(entry.logistics.pickupInstructions,500))||
        (entry.logistics.contact!==undefined&&!str(entry.logistics.contact,120))||
        (entry.logistics.reference!==undefined&&!str(entry.logistics.reference,100))||
        (entry.logistics.deadline!==undefined&&!str(entry.logistics.deadline,100))||
        (entry.logistics.packageWeightGrams!==undefined&&!quantity(entry.logistics.packageWeightGrams,1000000))))||
      (entry.checklist!==undefined&&(!Array.isArray(entry.checklist)||entry.checklist.length>80||
        !entry.checklist.every((x:unknown)=>object(x)&&keys(x,['id','label','done'])&&str(x.id,100)&&!!x.id&&str(x.label,160)&&!!(x.label as string).trim()&&typeof x.done==='boolean')||
        new Set((entry.checklist as ResupplyChecklistItem[]).map(x=>x.id)).size!==(entry.checklist as ResupplyChecklistItem[]).length))||
      !Array.isArray(entry.lines)||entry.lines.length>80)throw Error('Invalid resupply event or itinerary link.');
    eventIds.add(entry.id as string);
    const lines:ResupplyLine[]=entry.lines.map((rawLine:unknown)=>{
      if(!object(rawLine)||!keys(rawLine,['id','category','description','quantity','unit','foodId','receivedQuantity','waterContainerId','waterSourceQuality','waterPosition','fuelOrder','fuelType','fuelContainerType','fuelCapacityGrams','fuelTareGrams','fuelCountContainerInPack','fuelLinkedGearItemId','assignedParticipantId','allocations'])||
        !str(rawLine.id,100)||!rawLine.id||lineIds.has(rawLine.id as string)||
        !allowedCategory.includes(rawLine.category as ResupplyCategory)||
        !str(rawLine.description,120)||!(rawLine.description as string).trim()||
        !unitFor(rawLine.category as ResupplyCategory,rawLine.unit)||
        !quantity(rawLine.quantity,maxFor(rawLine.category as ResupplyCategory))||
        (rawLine.receivedQuantity!==undefined&&!quantity(rawLine.receivedQuantity,maxFor(rawLine.category as ResupplyCategory)))||
        (rawLine.waterContainerId!==undefined&&(rawLine.category!=='water'||!str(rawLine.waterContainerId,100)||!rawLine.waterContainerId))||
        (rawLine.waterSourceQuality!==undefined&&(rawLine.category!=='water'||!['verified-potable','untreated','unknown'].includes(rawLine.waterSourceQuality as string)))||
        (rawLine.waterPosition!==undefined&&(rawLine.category!=='water'||!uint(rawLine.waterPosition,9999)))||
        (rawLine.fuelOrder!==undefined&&(rawLine.category!=='fuel'||!uint(rawLine.fuelOrder,9999)))||
        (rawLine.fuelType!==undefined&&(rawLine.category!=='fuel'||!['isobutane-mix','propane','butane','white-gas','alcohol','solid','wood','other'].includes(rawLine.fuelType as string)))||
        (rawLine.fuelContainerType!==undefined&&(rawLine.category!=='fuel'||!['canister','bottle','cartridge','bag','other'].includes(rawLine.fuelContainerType as string)))||
        (rawLine.fuelCapacityGrams!==undefined&&(rawLine.category!=='fuel'||!quantity(rawLine.fuelCapacityGrams,100000)))||
        (rawLine.fuelTareGrams!==undefined&&(rawLine.category!=='fuel'||!quantity(rawLine.fuelTareGrams,10000)))||
        (rawLine.fuelCountContainerInPack!==undefined&&(rawLine.category!=='fuel'||typeof rawLine.fuelCountContainerInPack!=='boolean'))||
        (rawLine.fuelLinkedGearItemId!==undefined&&(rawLine.category!=='fuel'||!str(rawLine.fuelLinkedGearItemId,200)||!rawLine.fuelLinkedGearItemId))||
        (rawLine.assignedParticipantId!==undefined&&(rawLine.category!=='fuel'||!str(rawLine.assignedParticipantId,100)||!rawLine.assignedParticipantId||(people!==null&&!people.has(rawLine.assignedParticipantId as string))))||
        (rawLine.allocations!==undefined&&(rawLine.category==='fuel'||!Array.isArray(rawLine.allocations)||rawLine.allocations.length>100||
          !rawLine.allocations.every((a:unknown)=>object(a)&&keys(a,['participantId','quantity'])&&str(a.participantId,100)&&!!a.participantId&&
            (people===null||people.has(a.participantId as string))&&quantity(a.quantity,maxFor(rawLine.category as ResupplyCategory)))||
          new Set((rawLine.allocations as ResupplyAllocation[]).map(a=>a.participantId)).size!==(rawLine.allocations as ResupplyAllocation[]).length||
          (typeof rawLine.quantity==='number'&&(rawLine.allocations as ResupplyAllocation[]).reduce((total,a)=>total+(a.quantity??0),0)>rawLine.quantity+1e-7)))||
        (rawLine.category==='fuel'&&typeof rawLine.fuelCapacityGrams==='number'&&typeof rawLine.quantity==='number'&&rawLine.quantity>rawLine.fuelCapacityGrams)||
        (rawLine.foodId!==undefined&&(
          rawLine.category!=='food'||!str(rawLine.foodId,100)||!foods.has(rawLine.foodId as string))))
        throw Error('Invalid resupply contents or food reference.');
      lineIds.add(rawLine.id as string);
      return {id:rawLine.id as string,category:rawLine.category as ResupplyCategory,
        description:(rawLine.description as string).trim(),quantity:rawLine.quantity as number|null,
        unit:rawLine.unit as ResupplyLine['unit'],
        ...(rawLine.foodId===undefined?{}:{foodId:rawLine.foodId as string}),
        ...(rawLine.receivedQuantity===undefined?{}:{receivedQuantity:rawLine.receivedQuantity as number|null}),
        ...Object.fromEntries(['waterContainerId','waterSourceQuality','waterPosition','fuelOrder','fuelType','fuelContainerType','fuelCapacityGrams','fuelTareGrams','fuelCountContainerInPack','fuelLinkedGearItemId','assignedParticipantId'].filter(k=>rawLine[k]!==undefined).map(k=>[k,rawLine[k]])),
        ...(rawLine.allocations===undefined?{}:{allocations:(rawLine.allocations as ResupplyAllocation[]).map(a=>({...a}))})};
    });
    return {id:entry.id as string,dayId:entry.dayId as string,name:(entry.name as string).trim(),
      status:entry.status as ResupplyStatus,order:entry.order as number,
      ...(entry.waypointId===undefined?{}:{waypointId:entry.waypointId as string}),
      ...(entry.time===undefined?{}:{time:entry.time as string}),
      ...(entry.foodInventoryLinked===undefined?{}:{foodInventoryLinked:entry.foodInventoryLinked as boolean}),
      ...(entry.waterInventoryLinked===undefined?{}:{waterInventoryLinked:entry.waterInventoryLinked as boolean}),
      ...(entry.fuelInventoryLinked===undefined?{}:{fuelInventoryLinked:entry.fuelInventoryLinked as boolean}),
      ...(entry.templateId===undefined?{}:{templateId:entry.templateId as string}),
      ...(entry.logistics===undefined?{}:{logistics:{...(entry.logistics as ResupplyLogistics)}}),
      ...(entry.checklist===undefined?{}:{checklist:(entry.checklist as ResupplyChecklistItem[]).map(x=>({...x,label:x.label.trim()}))}),
      ...(entry.foodPosition===undefined?{}:{foodPosition:entry.foodPosition as ResupplyEvent['foodPosition']}),
      notes:entry.notes as string,lines};
  });
  const slots=new Set<string>();
  for(const e of events){const key=`${e.dayId}\u0000${e.order}`;if(slots.has(key))throw Error('Duplicate resupply order on one day.');slots.add(key);}
  let templates:ResupplyPackageTemplate[]|undefined;
  if(raw.templates!==undefined){
    if(!Array.isArray(raw.templates)||raw.templates.length>60)throw Error('Invalid resupply package templates.');
    const templateIds=new Set<string>();
    templates=raw.templates.map((v:unknown)=>{
      if(!object(v)||!keys(v,['id','name','notes','lines'])||!str(v.id,100)||!v.id||templateIds.has(v.id as string)||
        !str(v.name,100)||!(v.name as string).trim()||!str(v.notes,500)||!Array.isArray(v.lines)||v.lines.length>80)
        throw Error('Invalid resupply package template.');
      templateIds.add(v.id as string);
      const templateLines=(v.lines as unknown[]).map((rawLine:unknown)=>{
        if(!object(rawLine)||!keys(rawLine,['id','category','description','quantity','unit','foodId','waterSourceQuality','fuelType','fuelContainerType','fuelCapacityGrams','fuelTareGrams'])||
          !str(rawLine.id,100)||!rawLine.id||!allowedCategory.includes(rawLine.category as ResupplyCategory)||
          !str(rawLine.description,120)||!(rawLine.description as string).trim()||
          !unitFor(rawLine.category as ResupplyCategory,rawLine.unit)||
          !quantity(rawLine.quantity,maxFor(rawLine.category as ResupplyCategory))||
          (rawLine.foodId!==undefined&&(rawLine.category!=='food'||!str(rawLine.foodId,100)||!rawLine.foodId))||
          (rawLine.waterSourceQuality!==undefined&&(rawLine.category!=='water'||!['verified-potable','untreated','unknown'].includes(rawLine.waterSourceQuality as string)))||
          (rawLine.fuelType!==undefined&&(rawLine.category!=='fuel'||!['isobutane-mix','propane','butane','white-gas','alcohol','solid','wood','other'].includes(rawLine.fuelType as string)))||
          (rawLine.fuelContainerType!==undefined&&(rawLine.category!=='fuel'||!['canister','bottle','cartridge','bag','other'].includes(rawLine.fuelContainerType as string)))||
          (rawLine.fuelCapacityGrams!==undefined&&(rawLine.category!=='fuel'||!quantity(rawLine.fuelCapacityGrams,100000)))||
          (rawLine.fuelTareGrams!==undefined&&(rawLine.category!=='fuel'||!quantity(rawLine.fuelTareGrams,10000)))||
          (rawLine.category==='fuel'&&typeof rawLine.quantity==='number'&&typeof rawLine.fuelCapacityGrams==='number'&&rawLine.quantity>rawLine.fuelCapacityGrams))
          throw Error('Invalid resupply package contents.');
        return {...rawLine} as ResupplyLine;
      });
      if(new Set(templateLines.map(l=>l.id)).size!==templateLines.length)throw Error('Duplicate template line IDs.');
      return {id:v.id as string,name:(v.name as string).trim(),notes:v.notes as string,lines:templateLines};
    });
  }
  let scenarios:ResupplyScenario[]|undefined;
  if(raw.scenarios!==undefined){
    if(!Array.isArray(raw.scenarios)||raw.scenarios.length>12)throw Error('Invalid resupply scenario collection.');
    const scenarioIds=new Set<string>();
    scenarios=raw.scenarios.map((entry:unknown)=>{
      if(!object(entry)||!keys(entry,['id','name','kind','eventId','delayDays','receiptPercent'])||
        !str(entry.id,100)||!entry.id||scenarioIds.has(entry.id as string)||
        !str(entry.name,100)||!(entry.name as string).trim()||
        !['missed','delay','partial','upfront-food'].includes(entry.kind as string))
        throw Error('Invalid resupply scenario.');
      scenarioIds.add(entry.id as string);
      const kind=entry.kind as ResupplyScenario['kind'];
      if(kind==='upfront-food'){
        if(entry.eventId!==undefined||entry.delayDays!==undefined||entry.receiptPercent!==undefined)
          throw Error('Unexpected upfront-food scenario options.');
      } else if(!str(entry.eventId,100)||!entry.eventId||
        (kind==='delay'?(!uint(entry.delayDays,7)||entry.delayDays===0||entry.receiptPercent!==undefined):entry.delayDays!==undefined)||
        (kind==='partial'?(!uint(entry.receiptPercent,100)):entry.receiptPercent!==undefined))
        throw Error('Invalid resupply scenario options.');
      return {id:entry.id as string,name:(entry.name as string).trim(),kind,
        ...(kind==='upfront-food'?{}:{eventId:entry.eventId as string}),
        ...(kind==='delay'?{delayDays:entry.delayDays as number}:{}),
        ...(kind==='partial'?{receiptPercent:entry.receiptPercent as number}:{})};
    });
  }
  return {version:1,events,...(templates===undefined?{}:{templates}),...(scenarios===undefined?{}:{scenarios})};
}
/** Nonthrowing read; stale day and waypoint references are retained for the audit and editor. */
export function readResupplyPlan(raw:unknown):ResupplyPlan|undefined {
  if(!object(raw)||!Array.isArray(raw.events)||raw.version!==1)return undefined;
  // Structurally validate while considering saved references known, so trip edits can be repaired.
  const days=[...new Set(raw.events.filter(object).map(e=>e.dayId).filter((v):v is string=>str(v,200)&&!!v))];
  const points=[...new Set(raw.events.filter(object).map(e=>e.waypointId).filter((v):v is string=>str(v,200)&&!!v))].map(id=>({id}));
  const foods=[...new Set(raw.events.filter(object).flatMap(e=>Array.isArray(e.lines)?e.lines.filter(object).map(l=>l.foodId):[]).filter((v):v is string=>str(v,100)&&!!v))];
  try{return validateResupplyPlan(raw,days,points,foods);}catch{return undefined;}
}
/** Explicit order is always authoritative; time/waypoint conflicts are reported by the audit. */
export function orderedResupplyEvents(plan:ResupplyPlan,dayIds:readonly string[]):ResupplyEvent[]{
  const index=new Map(dayIds.map((id,i)=>[id,i]));
  return [...plan.events].sort((a,b)=>(index.get(a.dayId)??Number.MAX_SAFE_INTEGER)-(index.get(b.dayId)??Number.MAX_SAFE_INTEGER)||a.order-b.order||a.id.localeCompare(b.id));
}
/** Moves an event up/down only within its day and normalizes event ordering without mutation. */
export function moveResupplyEvent(plan:ResupplyPlan,eventId:string,direction:-1|1):ResupplyPlan{
  const selected=plan.events.find(e=>e.id===eventId);
  if(!selected)return plan;
  const dayEvents=orderedResupplyEvents(plan,[selected.dayId]).filter(e=>e.dayId===selected.dayId);
  const at=dayEvents.findIndex(e=>e.id===eventId),to=at+direction;
  if(to<0||to>=dayEvents.length)return plan;
  [dayEvents[at],dayEvents[to]]=[dayEvents[to],dayEvents[at]];
  const order=new Map(dayEvents.map((e,i)=>[e.id,i]));
  return {...plan,events:plan.events.map(e=>order.has(e.id)?{...e,order:order.get(e.id)!}:e)};
}
/** Moving an event to another day assigns the next vacant order. */
export function setResupplyDay(plan:ResupplyPlan,eventId:string,dayId:string):ResupplyPlan{
  const max=Math.max(-1,...plan.events.filter(e=>e.dayId===dayId&&e.id!==eventId).map(e=>e.order));
  return {...plan,events:plan.events.map(e=>e.id===eventId?{...e,dayId,order:max+1,waypointId:undefined,time:undefined}:e)};
}
export function resupplyPlanIssues(plan:ResupplyPlan,dayIds:readonly string[],stops:readonly ResupplyStop[],foodIds:readonly string[]=[],participantIds?:readonly string[]):ResupplyIssue[]{
  const issues:ResupplyIssue[]=[];const days=new Set(dayIds),food=new Set(foodIds),people=participantIds?new Set(participantIds):null,stop=new Map(stops.map((p,i)=>[p.id,{...p,index:i}]));
  for(const e of plan.events){
    const warn=(code:string,message:string)=>issues.push({code,eventId:e.id,message});
    if(!days.has(e.dayId))warn('missing-day','Assigned itinerary day no longer exists.');
    if(e.waypointId){const point=stop.get(e.waypointId);
      if(!point)warn('missing-waypoint','Linked itinerary stop was removed.');
      else if(point.dayId&&point.dayId!==e.dayId)warn('waypoint-day','Stop belongs to another itinerary day.');
    }
    if(e.lines.length===0&&!['draft','missed','cancelled'].includes(e.status))warn('empty-package','No planned contents have been entered.');
    if(e.templateId&&!(plan.templates??[]).some(t=>t.id===e.templateId))warn('missing-template','The package template used for this pickup was removed. Snapshot contents are preserved.');
    if(['arranged','confirmed','partially-collected','collected'].includes(e.status)&&e.checklist?.some(item=>!item.done))warn('checklist-incomplete','Pickup preparation checklist has unfinished items.');
    if(['confirmed','partially-collected','collected'].includes(e.status)&&!e.waypointId&&!e.logistics?.pickupInstructions)warn('pickup-location-unclear','Confirm a waypoint or provide pickup instructions.');
    if(e.foodInventoryLinked && !e.foodPosition) warn('food-order-uncertain','Food is conservatively available after dinner. Select a meal anchor to use it earlier.');
    for(const line of e.lines){
      if(line.assignedParticipantId&&people&&!people.has(line.assignedParticipantId))warn('missing-participant',`Fuel owner for ${line.description} is no longer in the group.`);
      for(const allocation of line.allocations??[]) if(people&&!people.has(allocation.participantId))warn('missing-participant',`A recipient of ${line.description} was removed from the group.`);
      if(line.allocations?.length){
        const total=line.allocations.reduce((n,a)=>n+(a.quantity??0),0);
        if(typeof line.quantity==='number'&&total>line.quantity+1e-7)warn('allocation-exceeds-planned',`Assigned ${total} ${line.unit} of ${line.description}, above the planned ${line.quantity} ${line.unit}.`);
        const available=['collected','partially-collected'].includes(e.status)?line.receivedQuantity:line.quantity;
        if(available===undefined||available===null)warn('allocation-uncertain',`Received quantity for ${line.description} is unknown; group split cannot be verified.`);
        else if(total>available+1e-7)warn('allocation-shortfall',`Assigned ${total} ${line.unit} of ${line.description} but only ${available} ${line.unit} is available.`);
        if(line.allocations.some(a=>a.quantity===null))warn('allocation-unknown',`A recipient quantity for ${line.description} is unknown.`);
      }
      if(line.foodId&&!food.has(line.foodId))warn('missing-food',`Food item for ${line.description} was removed.`);
      if(line.quantity===null)warn('unknown-quantity',`Quantity for ${line.description} is unknown.`);
      if(e.waterInventoryLinked&&line.category==='water'){
        if(!line.waterContainerId)warn('water-container-missing',`Choose a destination container for ${line.description}.`);
        if(!line.waterSourceQuality)warn('water-quality-missing',`Declare the recorded water source classification for ${line.description}.`);
        if(line.waterPosition===undefined)warn('water-order-missing',`Set its water-ledger position to preserve event ordering.`);
        if(line.quantity!==null&&line.quantity>100)warn('water-limit',`Split ${line.description} into refill entries of at most 100 L.`);
        if(['collected','partially-collected'].includes(e.status)&&line.receivedQuantity===undefined)warn('water-receipt-unrecorded',`Record received litres; pickup status alone does not prove collection.`);
      }
      if(e.fuelInventoryLinked&&line.category==='fuel'){
        if(!line.fuelType||!line.fuelContainerType)warn('fuel-supply-missing',`Declare fuel and container types for ${line.description}.`);
        if(line.fuelOrder===undefined)warn('fuel-order-missing',`Set its fuel-ledger position to preserve event ordering.`);
        if(['collected','partially-collected'].includes(e.status)&&line.receivedQuantity===undefined)warn('fuel-receipt-unrecorded',`Record received fuel grams; collected status alone does not prove collection.`);
      }
      if(e.foodInventoryLinked && line.category==='food'){
        if(!line.foodId) warn('food-unlinked',`Link ${line.description} to an existing Food Inventory item to count it.`);
        if(line.foodId && line.unit!=='g' && line.unit!=='units') warn('food-unit',`Unsupported food quantity unit for ${line.description}.`);
        if(['collected','partially-collected'].includes(e.status)&&line.receivedQuantity===undefined) warn('receipt-unrecorded',`Record the received quantity for ${line.description}; collected status alone does not add stock.`);
        if(line.receivedQuantity!==undefined&&line.receivedQuantity!==null&&line.quantity!==null&&line.receivedQuantity>line.quantity) warn('over-delivery',`Received more ${line.description} than originally planned.`);
      }
    }
  }
  const ordered=orderedResupplyEvents(plan,dayIds);
  for(let i=1;i<ordered.length;i++){
    const previous=ordered[i-1],current=ordered[i];if(previous.dayId!==current.dayId)continue;
    const a=previous.time,b=current.time;
    if(a&&b&&a>b)issues.push({code:'time-order',eventId:current.id,message:`Scheduled ${b} pickup follows a ${a} pickup in the manual sequence.`});
    if(previous.waypointId&&current.waypointId){
      const first=stop.get(previous.waypointId),second=stop.get(current.waypointId);
      if(first&&second&&first.index>second.index)issues.push({code:'waypoint-order',eventId:current.id,message:'Manual pickup order conflicts with the route stop order.'});
    }
    if((!a||!b)&&(!previous.waypointId||!current.waypointId))issues.push({code:'time-uncertain',eventId:current.id,message:'Exact order relative to itinerary activities is not confirmed.'});
  }
  for(const scenario of plan.scenarios??[]){
    if(scenario.eventId&&!plan.events.some(e=>e.id===scenario.eventId))
      issues.push({code:'scenario-missing-pickup',eventId:scenario.eventId,message:`Scenario ${scenario.name} targets a removed pickup.`});
  }
  return issues;
}
export function remapResupplyPlanDays(plan:ResupplyPlan,mapping:ReadonlyMap<string,string>):ResupplyPlan{
  return {...plan,events:plan.events.map(e=>({...e,dayId:mapping.get(e.dayId)??e.dayId}))};
}
export function pruneResupplyPlanDays(plan:ResupplyPlan,deleted:ReadonlySet<string>):ResupplyPlan{
  const events=plan.events.filter(e=>!deleted.has(e.dayId));
  const remaining=new Set(events.map(e=>e.id));
  return {...plan,events,...(plan.scenarios?{scenarios:plan.scenarios.filter(s=>!s.eventId||remaining.has(s.eventId))}:{})};
}
