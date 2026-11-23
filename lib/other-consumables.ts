/** Other Consumables (v132): per-supply chronological ledger and retained mass.
 * Tracked supplies contribute to the shared consumables forecast.
 */
export const OTHER_UNITS = ['piece', 'g', 'kg', 'mL', 'L', 'use', 'custom'] as const;
export type OtherUnit = (typeof OTHER_UNITS)[number];
export const OTHER_CATEGORIES = ['Hygiene', 'Sun protection', 'Insect protection', 'Cleaning', 'Personal care', 'Disposable supplies', 'Miscellaneous'] as const;
export type OtherConsumableSupply = {
  id: string;
  name: string;
  category: string;
  unit: OtherUnit;
  customUnit?: string;
  /** Contents mass of ONE unit, not including package. g and kg are fixed conversions. */
  gramsPerUnit: number | null;
  /** null means unknown, NOT zero. */
  startingQuantity: number | null;
  /** Optional full capacity; existing partial contents may be lower. */
  capacity?: number | null;
  /** Container/package mass, separate from changing contents. */
  tareGrams: number | null;
  countContentsInPack: boolean;
  /** Must be false when linked to Builder gear to avoid counting tare twice. */
  countTareInPack: boolean;
  linkedGearItemId?: string;
  participantId?: string;
  notes?: string;
  /** Used contents leave the pack by default. Retained items become carried waste. */
  usedMassFate?: 'leaves-pack'|'retained-waste';
};
export const OTHER_EVENT_KINDS = ['use','replenish','discard-packaging','discard-waste'] as const;
export type OtherConsumableEventKind = (typeof OTHER_EVENT_KINDS)[number];
export type OtherConsumableEvent = {
  id:string; supplyId:string; dayId:string; order:number;
  kind:OtherConsumableEventKind;
  /** use/replenish: supply units. discard-waste: grams. discard-packaging: 0. null = unknown. */
  quantity:number|null;
  waypointId?:string;
  /** Link to an existing unified pickup's schedule/status (not a second resupply item). */
  resupplyEventId?:string;
  time?:string;
  notes?:string;
  /** Source usage template for idempotent bulk application. */
  templateId?:string;
};
/** No equipment, owner, or inventory IDs are retained in a reusable definition. */
export type OtherSupplyDefinition = Omit<OtherConsumableSupply,'id'|'linkedGearItemId'|'participantId'>;
export type OtherSupplyTemplate = {id:string;name:string;definition:OtherSupplyDefinition};
export type OtherUsageTemplate = {id:string;name:string;unit:OtherUnit;customUnit?:string;quantity:number|null;notes?:string};
export type OtherConsumablesPlan = { version: 1; supplies: OtherConsumableSupply[]; events?:OtherConsumableEvent[];
  supplyTemplates?:OtherSupplyTemplate[]; usageTemplates?:OtherUsageTemplate[] };

export const emptyOtherConsumablesPlan = (): OtherConsumablesPlan => ({version:1,supplies:[]});
const object = (v: unknown): v is Record<string,unknown> => v!==null && typeof v==='object' && !Array.isArray(v);
const finite = (v: unknown, min: number, max: number): v is number => typeof v==='number' && Number.isFinite(v) && v>=min && v<=max;
const string = (v: unknown, max: number): v is string => typeof v==='string' && v.length<=max;
const hasOnly = (v:Record<string,unknown>,keys:readonly string[]) => Object.keys(v).every(k=>keys.includes(k));
const FIELDS = ['id','name','category','unit','customUnit','gramsPerUnit','startingQuantity','capacity','tareGrams','countContentsInPack','countTareInPack','linkedGearItemId','participantId','notes','usedMassFate'] as const;
function validateSupply(value:unknown, participants?:ReadonlySet<string>):OtherConsumableSupply {
  if (!object(value) || !hasOnly(value,FIELDS) ||
    !string(value.id,100) || !value.id.trim() ||
    !string(value.name,120) || !value.name.trim() ||
    !string(value.category,60) || !value.category.trim() ||
    !OTHER_UNITS.includes(value.unit as OtherUnit) ||
    !(value.startingQuantity===null || finite(value.startingQuantity,0,100000)) ||
    !(value.gramsPerUnit===null || finite(value.gramsPerUnit,0,100000)) ||
    !(value.tareGrams===null || finite(value.tareGrams,0,100000)) ||
    (value.capacity!==undefined && value.capacity!==null && !finite(value.capacity,0,100000)) ||
    (value.capacity!==undefined && value.capacity!==null && value.startingQuantity!==null && (value.startingQuantity as number)>value.capacity) ||
    typeof value.countContentsInPack!=='boolean' || typeof value.countTareInPack!=='boolean' ||
    (value.customUnit!==undefined && (!string(value.customUnit,32) || !value.customUnit.trim() || value.unit!=='custom')) ||
    (value.unit==='custom' && !value.customUnit) ||
    (value.linkedGearItemId!==undefined && (!string(value.linkedGearItemId,100) || !value.linkedGearItemId.trim() || value.countTareInPack)) ||
    (value.participantId!==undefined && (!string(value.participantId,100) || !value.participantId.trim() || (participants!==undefined && !participants.has(value.participantId)))) ||
    (value.notes!==undefined && !string(value.notes,500)) ||
    (value.usedMassFate!==undefined && !['leaves-pack','retained-waste'].includes(value.usedMassFate as string)) ||
    (value.unit==='g' && value.gramsPerUnit!==1) ||
    (value.unit==='kg' && value.gramsPerUnit!==1000) ||
    (['piece','use'].includes(value.unit as string) && value.startingQuantity!==null && !Number.isInteger(value.startingQuantity)) ||
    (['piece','use'].includes(value.unit as string) && value.capacity!==undefined && value.capacity!==null && !Number.isInteger(value.capacity))) {
    throw new Error('Invalid Other Consumables supply. Check quantities, units, mass, packaging and gear/participant links.');
  }
  return value as OtherConsumableSupply;
}

const TEMPLATE_FIELDS=['id','name','definition'];
const USAGE_FIELDS=['id','name','unit','customUnit','quantity','notes'];
function validateSupplyTemplate(value:unknown):OtherSupplyTemplate{
  if(!object(value)||!hasOnly(value,TEMPLATE_FIELDS)||!string(value.id,100)||!value.id.trim()||
    !string(value.name,120)||!value.name.trim()||!object(value.definition)||
    !hasOnly(value.definition,FIELDS.filter(key=>!['id','linkedGearItemId','participantId'].includes(key))))
    throw new Error('Invalid Other Consumables supply template.');
  // Reuse the exact supply validator, including capacity, density and custom-unit rules.
  validateSupply({id:'template-check',...value.definition});
  return value as OtherSupplyTemplate;
}
function validateUsageTemplate(value:unknown):OtherUsageTemplate{
  if(!object(value)||!hasOnly(value,USAGE_FIELDS)||!string(value.id,100)||!value.id.trim()||
    !string(value.name,120)||!value.name.trim()||!OTHER_UNITS.includes(value.unit as OtherUnit)||
    !(value.quantity===null||finite(value.quantity,0,100000))||
    (value.unit==='custom'&&(!string(value.customUnit,32)||!value.customUnit.trim()))||
    (value.unit!=='custom'&&value.customUnit!==undefined)||
    (value.notes!==undefined&&!string(value.notes,500))||
    (['piece','use'].includes(value.unit as string)&&value.quantity!==null&&!Number.isInteger(value.quantity)))
    throw new Error('Invalid Other Consumables usage template.');
  return value as OtherUsageTemplate;
}
function validTemplates<T extends {id:string}>(value:unknown,limit:number,validate:(row:unknown)=>T,kind:string):T[]|undefined{
  if(value===undefined)return undefined;
  if(!Array.isArray(value)||value.length>limit)throw new Error(`Invalid ${kind} templates.`);
  const rows=value.map(validate);
  if(new Set(rows.map(row=>row.id)).size!==rows.length)throw new Error(`Duplicate ${kind} template ID.`);
  return rows;
}
function supplyDefinition(supply:OtherConsumableSupply):OtherSupplyDefinition {
  const {id,linkedGearItemId,participantId,...definition}=supply;
  void id; void linkedGearItemId; void participantId;
  return {...definition};
}
export function saveOtherSupplyTemplate(plan:OtherConsumablesPlan,supplyId:string,id:string):OtherConsumablesPlan {
  const supply=plan.supplies.find(s=>s.id===supplyId);
  if(!supply)throw new Error('Supply not found.');
  const templates=plan.supplyTemplates??[];
  if(templates.length>=100||templates.some(t=>t.id===id))throw new Error('Supply template limit or duplicate ID.');
  const template=validateSupplyTemplate({id,name:supply.name,definition:supplyDefinition(supply)});
  return {...plan,supplyTemplates:[...templates,template]};
}
export function addOtherSupplyFromTemplate(plan:OtherConsumablesPlan,templateId:string,newId:string):OtherConsumablesPlan {
  const template=plan.supplyTemplates?.find(t=>t.id===templateId);
  if(!template)throw new Error('Supply template not found.');
  if(plan.supplies.length>=200||plan.supplies.some(s=>s.id===newId))throw new Error('Supply limit or duplicate ID.');
  return {...plan,supplies:[...plan.supplies,{id:newId,...template.definition}]};
}
export function saveOtherUsageTemplate(plan:OtherConsumablesPlan,supplyId:string,quantity:number|null,name:string,id:string):OtherConsumablesPlan {
  const supply=plan.supplies.find(s=>s.id===supplyId);
  if(!supply)throw new Error('Supply not found.');
  if((plan.usageTemplates?.length??0)>=100||(plan.usageTemplates??[]).some(t=>t.id===id))throw new Error('Usage template limit or duplicate ID.');
  const item=validateUsageTemplate({id,name,unit:supply.unit,...(supply.unit==='custom'?{customUnit:supply.customUnit}:{}),quantity});
  return {...plan,usageTemplates:[...(plan.usageTemplates??[]),item]};
}
/** Apply a daily-use preset once per supply, template and day. Existing arbitrary use events are not overwritten. */
export function applyOtherUsageTemplate(plan:OtherConsumablesPlan,templateId:string,supplyId:string,dayIds:readonly string[],idFactory:()=>string):OtherConsumablesPlan {
  const template=plan.usageTemplates?.find(t=>t.id===templateId);
  const supply=plan.supplies.find(s=>s.id===supplyId);
  if(!template||!supply)throw new Error('Usage template or supply not found.');
  if(template.unit!==supply.unit||(template.unit==='custom'&&template.customUnit!==supply.customUnit))
    throw new Error('Usage template unit does not match selected supply.');
  const uniqueDays=[...new Set(dayIds)];
  if(uniqueDays.some(d=>!d)||uniqueDays.length>365)throw new Error('Invalid template days.');
  const events=[...(plan.events??[])];
  for(const dayId of uniqueDays){
    if(events.some(e=>e.supplyId===supplyId&&e.dayId===dayId&&e.kind==='use'&&e.templateId===templateId))continue;
    if(events.length>=1000)throw new Error('Other Consumables event limit.');
    const id=idFactory();
    if(!id||events.some(e=>e.id===id))throw new Error('Duplicate or missing event ID.');
    const order=Math.max(-1,...events.filter(e=>e.dayId===dayId).map(e=>e.order))+1;
    if(order>9999)throw new Error('Other Consumables event positions exhausted.');
    events.push({id,supplyId,dayId,order,kind:'use',quantity:template.quantity,templateId,notes:template.notes});
  }
  return {...plan,events};
}
/** Portable user-initiated transfer; no inventory transactions, participants, gear IDs, or trip-day IDs. */
export function exportOtherTemplateLibrary(plan:OtherConsumablesPlan):string {
  return JSON.stringify({format:'trailpicker-other-templates',version:1,
    supplyTemplates:(plan.supplyTemplates??[]).map(t=>({name:t.name,definition:supplyDefinition({id:'sanitized',...t.definition})})),
    usageTemplates:(plan.usageTemplates??[]).map(t=>({name:t.name,unit:t.unit,customUnit:t.customUnit,quantity:t.quantity,notes:t.notes}))},null,2);
}
export function importOtherTemplateLibrary(plan:OtherConsumablesPlan,json:string,idFactory:()=>string):OtherConsumablesPlan {
  if(json.length>256000)throw new Error('Template file is too large.');
  let value:unknown;
  try{value=JSON.parse(json);}catch{throw new Error('Invalid template JSON.');}
  if(!object(value)||!hasOnly(value,['format','version','supplyTemplates','usageTemplates'])||
    value.format!=='trailpicker-other-templates'||value.version!==1||
    !Array.isArray(value.supplyTemplates)||!Array.isArray(value.usageTemplates)||
    value.supplyTemplates.length>100||value.usageTemplates.length>100)
    throw new Error('Invalid Other Consumables template library.');
  const supplies=[...(plan.supplyTemplates??[])],usages=[...(plan.usageTemplates??[])];
  for(const row of value.supplyTemplates){
    if(!object(row)||!hasOnly(row,['name','definition']))throw new Error('Invalid portable supply template.');
    const candidate=validateSupplyTemplate({id:idFactory(),...row});
    if(supplies.length>=100)throw new Error('Supply template limit.');
    if(supplies.some(t=>t.id===candidate.id))throw new Error('Duplicate template ID.');
    supplies.push(candidate);
  }
  for(const row of value.usageTemplates){
    if(!object(row)||!hasOnly(row,['name','unit','customUnit','quantity','notes']))throw new Error('Invalid portable usage template.');
    const candidate=validateUsageTemplate({id:idFactory(),...row});
    if(usages.length>=100)throw new Error('Usage template limit.');
    if(usages.some(t=>t.id===candidate.id))throw new Error('Duplicate template ID.');
    usages.push(candidate);
  }
  return {...plan,supplyTemplates:supplies,usageTemplates:usages};
}

/** Strict validation for a private server-side save. No silent coercion. */
export function validateOtherConsumables(value:unknown, participantIds:readonly string[]=[], dayIds?:readonly string[], waypointIds?:readonly string[]):OtherConsumablesPlan {
  if (!object(value) || !hasOnly(value,['version','supplies','events','supplyTemplates','usageTemplates']) || value.version!==1 ||
      !Array.isArray(value.supplies) || value.supplies.length>200)
    throw new Error('Invalid Other Consumables plan.');
  const participants = new Set(participantIds);
  const supplies = value.supplies.map(s=>validateSupply(s,participants));
  if(new Set(supplies.map(s=>s.id)).size!==supplies.length)throw new Error('Duplicate Other Consumables supply ID.');
  const supplyTemplates=validTemplates(value.supplyTemplates,100,validateSupplyTemplate,'supply');
  const usageTemplates=validTemplates(value.usageTemplates,100,validateUsageTemplate,'usage');
  const ids=new Set(supplies.map(s=>s.id));
  const days=dayIds===undefined?null:new Set(dayIds);
  const points=waypointIds===undefined?null:new Set(waypointIds);
  if(value.events!==undefined && (!Array.isArray(value.events)||value.events.length>1000))
    throw new Error('Invalid Other Consumables event collection.');
  const events=(value.events as unknown[]|undefined)?.map(row=>validateOtherEvent(row,ids,days,points));
  if(events){
    if(new Set(events.map(e=>e.id)).size!==events.length)throw new Error('Duplicate Other Consumables event ID.');
    for(const e of events){
      const supply=supplies.find(s=>s.id===e.supplyId)!;
      if((supply.unit==='piece'||supply.unit==='use')&&e.kind!=='discard-waste'&&e.quantity!==null&&!Number.isInteger(e.quantity))
        throw new Error('Other Consumables countable item events require whole units.');
    }
    const pickupKeys=events.filter(e=>e.kind==='replenish'&&e.resupplyEventId)
      .map(e=>`${e.resupplyEventId}\0${e.supplyId}`);
    if(new Set(pickupKeys).size!==pickupKeys.length)
      throw new Error('Duplicate Other Consumables replenishment for the same supply and pickup.');
    if(new Set(events.map(e=>`${e.dayId}\0${e.order}`)).size!==events.length)
      throw new Error('Duplicate Other Consumables event position on the same day.');
  }
  return {version:1,supplies,...(events===undefined?{}:{events}),
    ...(supplyTemplates===undefined?{}:{supplyTemplates}),...(usageTemplates===undefined?{}:{usageTemplates})};
}
const EVENT_FIELDS=['id','supplyId','dayId','order','kind','quantity','waypointId','resupplyEventId','time','notes','templateId'];
function validateOtherEvent(row:unknown,ids:ReadonlySet<string>,days:ReadonlySet<string>|null,points:ReadonlySet<string>|null):OtherConsumableEvent{
  if(!object(row)||!hasOnly(row,EVENT_FIELDS)||!string(row.id,100)||!row.id.trim()||
    !string(row.supplyId,100)||!ids.has(row.supplyId)||
    !string(row.dayId,200)||!row.dayId.trim()||(days!==null&&!days.has(row.dayId))||
    !Number.isSafeInteger(row.order)||!finite(row.order,0,9999)||
    !OTHER_EVENT_KINDS.includes(row.kind as OtherConsumableEventKind)||
    !(row.quantity===null||finite(row.quantity,0,100000))||
    (row.kind==='discard-packaging'&&row.quantity!==0)||
    (row.resupplyEventId!==undefined && (row.kind!=='replenish'||!string(row.resupplyEventId,100)||!row.resupplyEventId.trim()))||
    (row.waypointId!==undefined&&(!string(row.waypointId,200)||!row.waypointId.trim()||(points!==null&&!points.has(row.waypointId))))||
    (row.time!==undefined&&(!string(row.time,5)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time)))||
    (row.notes!==undefined&&!string(row.notes,500))||
    (row.templateId!==undefined&&(row.kind!=='use'||!string(row.templateId,100)||!row.templateId.trim())))throw new Error('Invalid Other Consumables event.');
  return row as OtherConsumableEvent;
}
/** Read persisted data defensively, without requiring itinerary or roster presence. */
export function readOtherConsumables(value:unknown):OtherConsumablesPlan|undefined {
  if(value===undefined)return undefined;
  if(!object(value)||value.version!==1||!Array.isArray(value.supplies))return undefined;
  const seen=new Set<string>();
  const supplies:OtherConsumableSupply[]=[];
  for(const row of value.supplies.slice(0,200)){
    try{
      const item=validateSupply(row);
      if(!seen.has(item.id)){supplies.push(item);seen.add(item.id);}
    }catch{/* Ignore corrupt items rather than trusting them in the client. */}
  }
  const ids=new Set(supplies.map(s=>s.id));
  const events:OtherConsumableEvent[]=[];
  const seenEvents=new Set<string>(),usedOrder=new Set<string>();
  for(const row of (Array.isArray(value.events)?value.events:[]).slice(0,1000)){
    try{
      const event=validateOtherEvent(row,ids,null,null);
      const key=`${event.dayId}\0${event.order}`;
      if(!seenEvents.has(event.id)&&!usedOrder.has(key)){events.push(event);seenEvents.add(event.id);usedOrder.add(key);}
    }catch{/* Preserve valid records even when other rows are corrupt. */}
  }
  const supplyTemplates:OtherSupplyTemplate[]=[],usageTemplates:OtherUsageTemplate[]=[];
  for(const row of (Array.isArray(value.supplyTemplates)?value.supplyTemplates:[]).slice(0,100)){
    try{const template=validateSupplyTemplate(row);if(!supplyTemplates.some(t=>t.id===template.id))supplyTemplates.push(template);}catch{/* Ignore invalid template. */}
  }
  for(const row of (Array.isArray(value.usageTemplates)?value.usageTemplates:[]).slice(0,100)){
    try{const template=validateUsageTemplate(row);if(!usageTemplates.some(t=>t.id===template.id))usageTemplates.push(template);}catch{/* Ignore invalid template. */}
  }
  return {version:1,supplies,...(value.events===undefined?{}:{events}),
    ...(value.supplyTemplates===undefined?{}:{supplyTemplates}),...(value.usageTemplates===undefined?{}:{usageTemplates})};
}
export type OtherSupplyMass = {
  supplyId:string; knownContentsGrams:number; knownTareGrams:number;
  hasUnknownContents:boolean; hasUnknownTare:boolean; totalKnownGrams:number;
};
export type OtherInventoryMass = {
  knownGrams:number; contentsKnownGrams:number; tareKnownGrams:number;
  hasUnknownMass:boolean; supplies:OtherSupplyMass[];
};
/** Partial known grams must never be presented as a complete total if a contributor is unknown. */
export function projectOtherStartingMass(plan:OtherConsumablesPlan|undefined):OtherInventoryMass {
  const supplies=(plan?.supplies??[]).map(s=>{
    const hasUnknownContents=s.countContentsInPack && (s.startingQuantity===null || (s.startingQuantity>0 && s.gramsPerUnit===null));
    const knownContentsGrams=s.countContentsInPack && s.startingQuantity!==null && s.gramsPerUnit!==null
      ? s.startingQuantity*s.gramsPerUnit : 0;
    const hasUnknownTare=s.countTareInPack && s.tareGrams===null;
    const knownTareGrams=s.countTareInPack ? s.tareGrams??0 : 0;
    return {supplyId:s.id,knownContentsGrams,knownTareGrams,hasUnknownContents,hasUnknownTare,totalKnownGrams:knownContentsGrams+knownTareGrams};
  });
  return {knownGrams:supplies.reduce((n,s)=>n+s.totalKnownGrams,0),
    contentsKnownGrams:supplies.reduce((n,s)=>n+s.knownContentsGrams,0),
    tareKnownGrams:supplies.reduce((n,s)=>n+s.knownTareGrams,0),
    hasUnknownMass:supplies.some(s=>s.hasUnknownContents||s.hasUnknownTare),supplies};
}
/** Participant deletion clears ownership only, never removes supplies or quantities. */
export function pruneOtherParticipants(plan:OtherConsumablesPlan|undefined, ids:ReadonlySet<string>):OtherConsumablesPlan|undefined {
  if(!plan)return undefined;
  return {...plan,supplies:plan.supplies.map(s=>s.participantId&&!ids.has(s.participantId)?{...s,participantId:undefined}:s)};
}
/** Imported/duplicated builds have new Builder item IDs: detach external references. */
export function detachOtherGearLinks(plan:OtherConsumablesPlan|undefined):OtherConsumablesPlan|undefined {
  if(!plan)return undefined;
  return {...plan,supplies:plan.supplies.map(s=>s.linkedGearItemId?{...s,linkedGearItemId:undefined,countTareInPack:false}:s)};
}


/** Explicit chronological ledger, with no mutation of saved supplies or pickup records. */
export type OtherEventIssue = {eventId:string;code:string;message:string};
export type OtherEventTrace = {eventId:string;supplyId:string;dayId:string;kind:OtherConsumableEventKind;
  requested:number|null;fulfilled:number|null;before:number|null;after:number|null;
  knownMassDeltaGrams:number|null;uncertain:boolean;note?:string};
export type OtherDayForecast = {dayId:string;knownStartGrams:number;knownEndGrams:number;peakKnownGrams:number;
  unknownStart:boolean;unknownEnd:boolean;unknownDuringDay:boolean;
  /** Read-only mass components for System 7. Contents, retained waste and tare sum to known mass. */
  startContentsKnownGrams?:number;endContentsKnownGrams?:number;
  startWasteKnownGrams?:number;endWasteKnownGrams?:number;
  startTareKnownGrams?:number;endTareKnownGrams?:number;
  consumedKnownGrams:number;replenishedKnownGrams:number;discardedKnownGrams:number;eventIds:string[]};
export type OtherConsumablesForecast = {days:OtherDayForecast[];trace:OtherEventTrace[];issues:OtherEventIssue[];
  endingSupplies:{supplyId:string;quantity:number|null;wasteKnownGrams:number;packagingPresent:boolean;unknownWaste:boolean}[]};
export type OtherLinkedPickup = {id:string;dayId:string;status:string;order?:number};
const round=(value:number)=>Math.round((value+Number.EPSILON)*100000)/100000;
/** A linked pickup sets availability/status, not a second stock credit. Planned
 * pickups use the entered quantity for planning. Collected pickups likewise
 * require an explicit quantity in the Other event; status alone never invents stock.
 */
export function projectOtherConsumables(plan:OtherConsumablesPlan|undefined,dayIds:readonly string[],pickups:readonly OtherLinkedPickup[]=[]):OtherConsumablesForecast{
  const supplies=plan?.supplies??[];
  type Stock={item:OtherConsumableSupply;quantity:number|null;packagingPresent:boolean;
    waste:number;wasteUnknown:boolean};
  const stocks=new Map(supplies.map(item=>[item.id,{item,quantity:item.startingQuantity,packagingPresent:true,waste:0,wasteUnknown:false} as Stock]));
  const index=new Map(dayIds.map((id,i)=>[id,i]));
  const pickupMap=new Map(pickups.map(x=>[x.id,x]));
  const issues:OtherEventIssue[]=[],trace:OtherEventTrace[]=[],days:OtherDayForecast[]=[];
  const error=(e:OtherConsumableEvent,code:string,message:string)=>issues.push({eventId:e.id,code,message});
  const mass=()=>{
    let known=0,unknown=false,contents=0,tare=0,wasteKnown=0;
    for(const stock of stocks.values()){
      const {item,quantity,packagingPresent,waste,wasteUnknown}=stock;
      if(item.countContentsInPack){
        if(quantity===null||(quantity>0&&item.gramsPerUnit===null))unknown=true;
        else {const g=(quantity??0)*(item.gramsPerUnit??0);known+=g;contents+=g;}
      }
      if(item.countTareInPack&&packagingPresent){if(item.tareGrams===null)unknown=true;else{known+=item.tareGrams;tare+=item.tareGrams;}}
      if(item.countContentsInPack){known+=waste;wasteKnown+=waste;if(wasteUnknown)unknown=true;}
    }
    return {known:round(known),unknown,contents:round(contents),tare:round(tare),waste:round(wasteKnown)};
  };
  const eventDays=new Map<string,OtherConsumableEvent[]>();
  for(const e of plan?.events??[]){
    const pickup=e.resupplyEventId?pickupMap.get(e.resupplyEventId):undefined;
    if(e.resupplyEventId&&!pickup){error(e,'missing-pickup','Linked resupply pickup was deleted; replenishment is not counted.');continue;}
    if(pickup && ['draft','cancelled','missed'].includes(pickup.status)){
      const available=stocks.get(e.supplyId)?.quantity??null;
      trace.push({eventId:e.id,supplyId:e.supplyId,dayId:pickup.dayId,kind:e.kind,requested:e.quantity,fulfilled:0,before:available,after:available,knownMassDeltaGrams:0,uncertain:available===null,note:'Inactive resupply pickup.'});
      continue;
    }
    if(pickup && pickup.dayId!==e.dayId)error(e,'pickup-day-moved','Pickup day differs from the recorded event day; the current pickup day is used.');
    const day=pickup?.dayId??e.dayId;
    if(!index.has(day)){error(e,'missing-day','Event day is not in the current trip; event has no inventory effect.');continue;}
    if(!stocks.has(e.supplyId)){error(e,'missing-supply','Event references a deleted supply.');continue;}
    eventDays.set(day,[...(eventDays.get(day)??[]),e]);
  }
  for(const dayId of dayIds){
    const seenOrders=new Set<number>();
    for(const e of eventDays.get(dayId)??[]){
      if(seenOrders.has(e.order))error(e,'order-collision','Two events share an ordering position after a linked pickup moved; reorder the events.');
      seenOrders.add(e.order);
    }
    const start=mass();let peak=start.known,unknownDuringDay=start.unknown;
    let consumed=0,replenished=0,discarded=0;
    const ids:string[]=[];
    for(const e of (eventDays.get(dayId)??[]).sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id))){
      const stock=stocks.get(e.supplyId)!;
      const before=stock.quantity,prior=mass();let fulfilled:number|null=0;
      const {item}=stock;
      if(e.kind==='use'){
        if(before===null||e.quantity===null){stock.quantity=null;fulfilled=null;if(item.usedMassFate==='retained-waste')stock.wasteUnknown=true;error(e,'unknown-use','Consumption or available quantity unknown; subsequent balance is uncertain.');}
        else{fulfilled=Math.min(before,e.quantity);stock.quantity=round(before-fulfilled);
          if(fulfilled<e.quantity)error(e,'usage-shortfall',`Only ${fulfilled} ${item.unit} available of ${e.quantity} requested.`);
          const grams=item.gramsPerUnit===null?null:round(fulfilled*item.gramsPerUnit);
          if(item.usedMassFate==='retained-waste'){
            if(grams===null&&fulfilled>0)stock.wasteUnknown=true;
            else stock.waste+=grams??0;
          } else if(grams!==null&&item.countContentsInPack)consumed+=grams;
        }
      }else if(e.kind==='replenish'){
        if(!stock.packagingPresent){
          error(e,'container-discarded','Container was discarded; add a new supply rather than refilling it.');fulfilled=0;
        }else if(before===null||e.quantity===null){stock.quantity=null;fulfilled=null;error(e,'unknown-refill','Received quantity or existing stock unknown.');}
        else{const room=item.capacity===undefined||item.capacity===null?e.quantity:Math.max(0,item.capacity-before);
          fulfilled=Math.min(e.quantity,room);stock.quantity=round(before+fulfilled);
          if(fulfilled<e.quantity)error(e,'capacity-overflow','Only available capacity was credited; remainder was not added.');
          if(item.countContentsInPack&&item.gramsPerUnit!==null)replenished+=round(fulfilled*item.gramsPerUnit);
        }
      }else if(e.kind==='discard-packaging'){
        if(item.linkedGearItemId){error(e,'builder-owned-container','Linked Builder equipment cannot be discarded here; edit Builder.');fulfilled=0;}
        else if(before===null){error(e,'unknown-packaging','Cannot confirm container is empty; discard was not applied.');fulfilled=null;}
        else if(before>0){error(e,'container-not-empty','Packaging cannot be removed while it still contains supplies.');fulfilled=0;}
        else if(stock.packagingPresent){stock.packagingPresent=false;fulfilled=0;
          if(item.countTareInPack&&item.tareGrams!==null)discarded+=item.tareGrams;
        }
      }else{
        if(e.quantity===null||stock.wasteUnknown){error(e,'unknown-waste','Waste quantity is unknown; cannot confirm disposal.');fulfilled=null;}
        else{fulfilled=Math.min(stock.waste,e.quantity);stock.waste=round(stock.waste-fulfilled);
          if(fulfilled<e.quantity)error(e,'waste-shortfall','Only accumulated waste can be discarded.');
          if(item.countContentsInPack)discarded+=fulfilled;
        }
      }
      const after=mass();
      peak=Math.max(peak,after.known);unknownDuringDay ||= after.unknown;
      ids.push(e.id);
      trace.push({eventId:e.id,supplyId:e.supplyId,dayId,kind:e.kind,requested:e.quantity,
        fulfilled,before,after:stock.quantity,knownMassDeltaGrams:prior.unknown||after.unknown?null:round(after.known-prior.known),
        uncertain:prior.unknown||after.unknown||fulfilled===null,
        ...(e.notes?{note:e.notes}:{})});
    }
    const end=mass();
    days.push({dayId,knownStartGrams:start.known,knownEndGrams:end.known,peakKnownGrams:peak,
      unknownStart:start.unknown,unknownEnd:end.unknown,unknownDuringDay,
      startContentsKnownGrams:start.contents,endContentsKnownGrams:end.contents,
      startWasteKnownGrams:start.waste,endWasteKnownGrams:end.waste,
      startTareKnownGrams:start.tare,endTareKnownGrams:end.tare,
      consumedKnownGrams:round(consumed),replenishedKnownGrams:round(replenished),discardedKnownGrams:round(discarded),eventIds:ids});
  }
  return {days,trace,issues,endingSupplies:[...stocks.values()].map(s=>({supplyId:s.item.id,quantity:s.quantity,
    wasteKnownGrams:round(s.waste),packagingPresent:s.packagingPresent,unknownWaste:s.wasteUnknown}))};
}
/** Removing trip days removes their usage/disposal transactions but does not alter stocks. */
export function pruneOtherConsumableDays(plan:OtherConsumablesPlan|undefined,removed:ReadonlySet<string>):OtherConsumablesPlan|undefined{
  if(!plan)return undefined;
  return {...plan,...(plan.events?{events:plan.events.filter(e=>!removed.has(e.dayId))}:{})};
}
/** Copy/import with new trip IDs; preserve exact ordering and stable event IDs. */
export function remapOtherConsumableDays(plan:OtherConsumablesPlan|undefined,ids:ReadonlyMap<string,string>):OtherConsumablesPlan|undefined{
  if(!plan)return undefined;
  return {...plan,...(plan.events?{events:plan.events.map(e=>({...e,dayId:ids.get(e.dayId)??e.dayId}))}:{})};
}


