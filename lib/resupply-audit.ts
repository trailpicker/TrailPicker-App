/** System 5 / Phase 6: one read-only, cross-system resupply integrity audit.
 * No inventory is credited here. Only the existing Food, Water and Fuel
 * ledgers decide whether arrivals are eligible and fulfilled.
 */
import type {FoodPlan} from './food-plan';
import type {ResupplyPlan,ResupplyEvent,ResupplyStop} from './resupply-plan';
import {resupplyPlanIssues} from './resupply-plan';
import {linkedFoodConflicts} from './resupply-food';
import {materializeResupplyLedgers,type ResupplyLedgerStop} from './resupply-ledger';

export type ResupplyAuditSeverity='error'|'warning'|'info';
export type ResupplyAuditFinding={
  id:string; severity:ResupplyAuditSeverity; code:string; eventId?:string;
  lineId?:string; message:string;
};
export type ResupplyAudit={findings:ResupplyAuditFinding[]; errors:number;warnings:number;infos:number;
  checkedPickups:number; linkedPickups:number; safelyRepairable:number};
const blocking=new Set(['missing-day','missing-waypoint','waypoint-day','missing-food','food-unlinked',
  'allocation-exceeds-planned','allocation-shortfall','water-container-missing','water-quality-missing',
  'water-order-missing','fuel-supply-missing','fuel-order-missing','water-limit']);
const inactive=(e:ResupplyEvent)=>['draft','missed','cancelled'].includes(e.status);

/** Data-integrity and forecast issues in one place, without modifying the plan. */
export function auditResupplyPlan(
  foodPlan:FoodPlan, dayIds:readonly string[],
  route:readonly (ResupplyLedgerStop&ResupplyStop)[],
  participantIds:readonly string[]=[],gearIds?:readonly string[]
):ResupplyAudit{
  const plan=foodPlan.resupplyPlan;
  if(!plan)return {findings:[],errors:0,warnings:0,infos:0,checkedPickups:0,linkedPickups:0,safelyRepairable:0};
  const findings:ResupplyAuditFinding[]=[];
  const seen=new Set<string>();
  const add=(severity:ResupplyAuditSeverity,code:string,message:string,eventId?:string,lineId?:string)=>{
    const key=[severity,code,eventId??'',lineId??'',message].join('\u0000');
    if(seen.has(key))return;
    seen.add(key);
    findings.push({id:`finding-${findings.length}`,severity,code,message,...(eventId?{eventId}:{}),...(lineId?{lineId}:{})});
  };
  for(const issue of resupplyPlanIssues(plan,dayIds,route,foodPlan.foods.map(f=>f.id),participantIds)){
    add(blocking.has(issue.code)?'error':'warning',issue.code,issue.message,issue.eventId);
  }
  for(const message of linkedFoodConflicts(plan,foodPlan.foods)){
    add('error','food-inventory-link',message);
  }
  const gear=gearIds?new Set(gearIds):null;
  for(const event of plan.events){
    if(!event.fuelInventoryLinked)continue;
    for(const line of event.lines.filter(l=>l.category==='fuel')){
      if(line.fuelLinkedGearItemId&&gear&&!gear.has(line.fuelLinkedGearItemId))
        add('warning','fuel-gear-removed',`${line.description}: linked container gear no longer exists in Builder.`,event.id,line.id);
      if(line.fuelLinkedGearItemId&&line.fuelCountContainerInPack)
        add('warning','fuel-tare-duplicate',`${line.description}: container mass is already represented by Builder gear and must not be counted again.`,event.id,line.id);
    }
  }
  const links=materializeResupplyLedgers(plan,foodPlan.water,foodPlan.fuelPlan,dayIds,route);
  for(const issue of links.issues){
    add(issue.code==='water-quantity-unknown'?'warning':'error',issue.code,issue.message,issue.eventId,issue.lineId);
  }
  for(const event of plan.events){
    if(inactive(event))continue;
    for(const category of ['food','water','fuel'] as const){
      const lines=event.lines.filter(line=>line.category===category);
      if(lines.length&&!event[`${category}InventoryLinked`]){
        add('info',`${category}-logistics-only`,`${category} contents are logistics-only and are not credited to inventory.`,event.id);
      }
    }
    if(['planned','arranged'].includes(event.status))
      add('warning','unconfirmed-pickup','Pickup is planned but not confirmed; its projected contents are not guaranteed.',event.id);
    if(['collected','partially-collected'].includes(event.status)){
      for(const line of event.lines){
        if(event[`${line.category}InventoryLinked`]&&line.receivedQuantity===undefined)
          add('warning','unrecorded-receipt',`${line.description}: collection status is not a recorded quantity.`,event.id,line.id);
      }
    }
  }
  const waypoints=new Set(route.map(s=>s.id));
  const people=new Set(participantIds);
  const templateIds=new Set(plan.templates?.map(t=>t.id)??[]);
  const validEvents=new Set(plan.events.map(e=>e.id));
  const safelyRepairable=plan.events.filter(e=>
    (e.waypointId&&!waypoints.has(e.waypointId))||
    (e.templateId&&!templateIds.has(e.templateId))||
    e.lines.some(line=>(line.assignedParticipantId&&!people.has(line.assignedParticipantId))||
      line.allocations?.some(a=>!people.has(a.participantId)))
  ).length+(plan.scenarios??[]).filter(s=>s.eventId&&!validEvents.has(s.eventId)).length;
  const rank={error:0,warning:1,info:2};
  findings.sort((a,b)=>rank[a.severity]-rank[b.severity]||
    dayIds.indexOf(plan.events.find(e=>e.id===a.eventId)?.dayId??'')-
    dayIds.indexOf(plan.events.find(e=>e.id===b.eventId)?.dayId??'')||a.code.localeCompare(b.code));
  return {findings,errors:findings.filter(f=>f.severity==='error').length,
    warnings:findings.filter(f=>f.severity==='warning').length,
    infos:findings.filter(f=>f.severity==='info').length,
    checkedPickups:plan.events.length,
    linkedPickups:plan.events.filter(e=>e.foodInventoryLinked||e.waterInventoryLinked||e.fuelInventoryLinked).length,
    safelyRepairable};
}
/** User-invoked only: detach references to deleted metadata. Never erase supply
 * lines, actual receipts, day assignments, or chronological ledger positions.
 */
export function repairResupplyMetadata(plan:ResupplyPlan,route:readonly ResupplyStop[],participantIds:readonly string[]):ResupplyPlan{
  const stops=new Set(route.map(s=>s.id)),people=new Set(participantIds),
    templateIds=new Set((plan.templates??[]).map(t=>t.id)),eventIds=new Set(plan.events.map(e=>e.id));
  return {...plan,events:plan.events.map(e=>({...e,
    ...(e.waypointId&&!stops.has(e.waypointId)?{waypointId:undefined}:{}),
    ...(e.templateId&&!templateIds.has(e.templateId)?{templateId:undefined}:{}),
    lines:e.lines.map(l=>({...l,
      ...(l.assignedParticipantId&&!people.has(l.assignedParticipantId)?{assignedParticipantId:undefined}:{}),
      ...(l.allocations?{allocations:l.allocations.filter(a=>people.has(a.participantId))}:{})
    }))})),
    ...(plan.scenarios?{scenarios:plan.scenarios.filter(s=>!s.eventId||eventIds.has(s.eventId))}:{})};
}

