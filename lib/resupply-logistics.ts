/** System 5 / Phase 4: pickup logistics are metadata on ONE authoritative resupply.
 * Templates carry no transaction IDs, receipts, ledger positions or group ownership.
 * Participant allocation is advisory and must never mint Food/Water/Fuel transactions.
 */
import type { ResupplyChecklistItem, ResupplyEvent, ResupplyLine, ResupplyPlan } from './resupply-plan';

const round=(value:number)=>Math.round((value+Number.EPSILON)*1000)/1000;
const active=(event:ResupplyEvent)=>!['draft','missed','cancelled'].includes(event.status);
const received=(event:ResupplyEvent)=>['partially-collected','collected'].includes(event.status);
export function preparationChecklist(event:ResupplyEvent,makeId:()=>string):ResupplyChecklistItem[]{
  const labels=['Confirm pickup location and access','Prepare and label resupply package',
    ...event.lines.map(l=>`Pack ${l.description}`),'Confirm pickup arrangements'];
  return labels.slice(0,80).map(label=>({id:makeId(),label:label.slice(0,160),done:false}));
}
export type ResupplyReconciliationLine={
  id:string;description:string;category:ResupplyLine['category'];unit:ResupplyLine['unit'];
  planned:number|null;available:number|null;shortfall:number|null;surplus:number|null;
  assigned:number;unassigned:number|null;assignedCount:number;assignedUnknown:boolean;
  ownerId?:string;
};
export type ResupplyReconciliation={
  eventId:string;phase:'not-active'|'planned'|'received';lines:ResupplyReconciliationLine[];
  checklistTotal:number;checklistComplete:number;missingReceipts:number;
  issues:string[];
};
/** Status-aware comparison, with unknowns kept unknown. Does not add inventory. */
export function reconcileResupplyEvent(event:ResupplyEvent,participants:readonly {id:string;name:string}[]=[]):ResupplyReconciliation{
  const phase= !active(event)?'not-active':received(event)?'received':'planned';
  const known=new Set(participants.map(p=>p.id));
  const issues:string[]=[];
  const lines=event.lines.map(line=>{
    const available=phase==='not-active'?0:phase==='planned'?line.quantity:(line.receivedQuantity??null);
    const assigned=round((line.allocations??[]).reduce((total,a)=>total+(a.quantity??0),0));
    const assignedUnknown=(line.allocations??[]).some(a=>a.quantity===null);
    if(phase==='received'&&line.receivedQuantity===undefined)issues.push(`${line.description}: actual receipt has not been entered.`);
    if(phase==='received'&&line.receivedQuantity===null)issues.push(`${line.description}: received quantity is unknown.`);
    if(available!==null&&assigned>available+1e-7)issues.push(`${line.description}: participant allocations exceed available quantity.`);
    if(line.assignedParticipantId&&!known.has(line.assignedParticipantId))issues.push(`${line.description}: assigned fuel owner is no longer in the participant roster.`);
    for(const a of line.allocations??[])if(!known.has(a.participantId))issues.push(`${line.description}: allocated participant is no longer in the roster.`);
    if(line.allocations?.some(a=>a.quantity===null))issues.push(`${line.description}: participant allocation is unknown.`);
    return {
      id:line.id,description:line.description,category:line.category,unit:line.unit,
      planned:line.quantity,available,
      shortfall:line.quantity===null||phase!=='received'||available===null?null:round(Math.max(0,line.quantity-available)),
      surplus:line.quantity===null||phase!=='received'||available===null?null:round(Math.max(0,available-line.quantity)),
      assigned,unassigned:available===null||assignedUnknown?null:round(available-assigned),
      assignedCount:(line.allocations??[]).length,assignedUnknown,
      ...(line.assignedParticipantId?{ownerId:line.assignedParticipantId}:{})
    };
  });
  const checklist=event.checklist??[];
  if(checklist.some(item=>!item.done)&&['arranged','confirmed','partially-collected','collected'].includes(event.status))
    issues.push('Pickup preparation checklist is incomplete.');
  return {eventId:event.id,phase,lines,checklistTotal:checklist.length,
    checklistComplete:checklist.filter(item=>item.done).length,
    missingReceipts:phase==='received'?lines.filter(l=>l.available===null).length:0,issues};
}
/** Recipient display only. No additional inventory transaction or item duplication. */
export function participantResupplyBreakdown(event:ResupplyEvent,people:readonly {id:string;name:string}[]){
  return people.map(person=>({id:person.id,name:person.name,
    assignments:event.lines.flatMap(line=>[
      ...(line.category==='fuel'&&line.assignedParticipantId===person.id
        ?[{lineId:line.id,label:line.description,quantity:line.receivedQuantity??line.quantity,unit:line.unit,kind:'intact-fuel-supply' as const}]:[]),
      ...(line.allocations??[]).filter(a=>a.participantId===person.id).map(a=>({lineId:line.id,label:line.description,quantity:a.quantity,unit:line.unit,kind:'allocation' as const}))
    ])}));
}
/** Participant deletion removes only metadata; total received quantities stay untouched. */
export function pruneResupplyParticipants(plan:ResupplyPlan,validIds:ReadonlySet<string>):ResupplyPlan{
  return {...plan,events:plan.events.map(e=>({...e,lines:e.lines.map(line=>({
    ...line,
    ...(line.assignedParticipantId&&!validIds.has(line.assignedParticipantId)?{assignedParticipantId:undefined}:{}),
    ...(line.allocations?{allocations:line.allocations.filter(a=>validIds.has(a.participantId))}:{})
  }))}))};
}


