/** Owner-only planning findings. Source ledgers remain authoritative; do not
 * promote derived mass/ordering explanations into separate warnings. */
import type { Finding, FindingLevel } from './pack-intelligence';
import type { ConsumablesReport } from './consumables-report';
import type { Waypoint } from './trip-planner';
import { auditFuelPlan } from './fuel-audit';
import { auditResupplyPlan } from './resupply-audit';
import { reconcileResupplyEvent } from './resupply-logistics';
import { foodQuantityLabel, normalizeFoodName } from './food-inventory';
import { reviewTreatmentGear } from './water-advisory';
import { refillTreatmentNotice } from './water-system';
import { hasFuelConsumptionEvents } from './fuel-system';
import { prepWarnings } from './meal-planning';
import { projectFuelOutlook } from './fuel-forecast';
import { projectFuelMeals, assessStoveSupply } from './fuel-meals';

const hash=(s:string)=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(36);};
const clean=(s:string,ids:readonly string[])=>ids.reduce((value,id)=>id.length>=8?value.split(id).join('record'):value,s).replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,'record');
const titleCase=(s:string)=>s.replaceAll('-',' ').replace(/^./,c=>c.toUpperCase());
const names=(values:readonly string[])=>{const unique=[...new Set(values)];return unique.slice(0,4).join(', ')+(unique.length>4?` + ${unique.length-4} more`:'');};
const qty=(n:number)=>Number(n.toFixed(3));
export function consumablesFindings(report:ConsumablesReport<Waypoint>):Finding[]{
  const {plan,dayIds,route,pack,sources,food}=report;
  const findings=new Map<string,Finding>();
  const ids=[...dayIds,...route.map(p=>p.id),...plan.foods.map(f=>f.id),...plan.meals.map(m=>m.id),...(plan.mealEvents??[]).map(m=>m.id),...(plan.fuelPlan?.events??[]).map(e=>e.id),...(plan.fuelPlan?.supplies??[]).map(s=>s.id),...(plan.water?.events??[]).map(e=>e.id),...(plan.resupplyPlan?.events??[]).flatMap(e=>[e.id,...e.lines.map(l=>l.id)])];
  const dayLabel=(id:string|undefined)=>id&&dayIds.includes(id)?`Day ${dayIds.indexOf(id)+1}`:'Unassigned day';
  const daysLabel=(days:readonly string[])=>names(dayIds.filter(id=>days.includes(id)).map(dayLabel));
  const add=(domain:string,code:string,identity:string,level:FindingLevel,title:string,detail:string,action:string,destination:'route'|'consumables'='consumables',itemIds:string[]=[])=>{
    const id=`${domain}-${code}-${hash(identity)}`;
    const existing=findings.get(id);
    const message=clean(detail,ids);
    if(existing){if(!existing.detail.includes(message))existing.detail+=' '+message;return;}
    findings.set(id,{id,section:'compatibility',level,title:`${titleCase(domain)} · ${title}`,detail:message,action,basis:'Recorded inventory and planned events; estimates are not a guarantee of supply.',itemIds,destination});
  };
  const unknownFood=plan.foods.filter(f=>f.countInPack&&f.gramsPerUnit===null&&(f.startingUnits>0||report.timeline.events.some(e=>e.category==='food'&&e.itemId===f.id&&e.kind==='add'&&(e.requested===null||e.requested>0))));
  for(const f of unknownFood)add('food','weight',f.id,'unknown','Weight missing',`${f.name}: contents weight is missing, so carried weight is incomplete.`,'Enter the weight per unit in Inventory.');
  for(const f of plan.foods){
    const gaps=food.days.flatMap(d=>d.shortfalls.filter(s=>s.foodId===f.id).map(s=>({dayId:d.dayId,amount:s.missingUnits})));
    if(gaps.length)add('food','shortfall',f.id,'review','Not enough food recorded',`${f.name}: ${gaps.map(g=>`${dayLabel(g.dayId)} (${foodQuantityLabel(f,g.amount)} short)`).join('; ')}.`,'Review inventory quantities and meal assignments.','route');
  }
  if(food.orphanedMeals)add('food','removed-day','meals','review','Meals need a trip day',`${food.orphanedMeals} ingredient entries reference removed days.`,'Review meal assignments.','route');
  const disposal=food.days.filter(d=>d.packagingDisposalShortfallGrams>0);
  if(disposal.length)add('food','packaging','trip','review','Packaging disposal exceeds recorded waste',`${daysLabel(disposal.map(d=>d.dayId))}: more packaging is scheduled for disposal than is available.`,'Review packaging disposal entries.');
  const overlap=pack.lines.filter(l=>l.quantity>0&&l.weightClass==='consumable'&&plan.foods.some(f=>f.countInPack&&(normalizeFoodName(f.name)===normalizeFoodName(l.name)||/^(food|snack|meal|nutrition|consumable food)$/i.test(l.category.trim()))));
  if(overlap.length)add('food','duplicate-builder','trip','review','Possible double-counted food',`${names(overlap.map(l=>l.name))} may overlap with food inventory.`,'Check which inventory should count the weight.','consumables',overlap.map(l=>l.id));
  const preparation=new Map<string,typeof plan.mealEvents>();
  for(const meal of plan.mealEvents??[]){
    for(const warning of prepWarnings([...new Set([...meal.requirements,...(meal.heated?['stove' as const]:[])])],pack.lines)){
      preparation.set(warning,[...(preparation.get(warning)??[]),meal]);
    }
  }
  for(const [warning,meals] of preparation)add('food','preparation',warning,'review','Meal preparation needs review',`${warning}. ${names((meals??[]).map(m=>`${dayLabel(m.dayId)} ${m.label||m.slot}`))}.`,'Review meal requirements and Builder gear.','route');
  const fuel=sources.fuelPlan;
  if(fuel&&(fuel.supplies.length||fuel.days.length||fuel.events?.length||fuel.mealBudgets?.length||fuel.stoves?.length)){
    const projection=sources.fuel;
    const missingDays=projection?.days.filter(d=>d.requestedGrams===null&&!hasFuelConsumptionEvents(fuel,d.dayId)).map(d=>d.dayId)??[];
    if(missingDays.length&&(fuel.supplies.length||fuel.dailyPlanning||fuel.days.length||fuel.events?.length||fuel.mealBudgets?.length))add('fuel','usage-missing','trip','unknown','Fuel usage missing',`${daysLabel(missingDays)}: consumption is unspecified, so remaining fuel cannot be calculated.`,'Review meal fuel and scheduled fuel events.','route');
    const audit=auditFuelPlan(fuel,{dayIds,waypoints:route,gear:pack.lines,projection:sources.fuel??undefined,participants:plan.mealParticipants??[],meals:plan.mealEvents});
    const rawFuel=plan.fuelPlan;
    const virtualIds=new Set(fuel.supplies.filter(s=>!rawFuel?.supplies.some(r=>r.id===s.id)).map(s=>s.id));
    for(const issue of audit.issues){
      // Unknown balance is a consequence of missing usage/starting stock or receipts.
      if(issue.code==='unknown-balance')continue;
      if(issue.supplyId&&virtualIds.has(issue.supplyId)&&['unknown-supply','unknown-tare','duplicate-tare','missing-container-gear'].includes(issue.code))continue;
      const supply=fuel.supplies.find(s=>s.id===issue.supplyId);
      const labels:Record<string,string>={'unknown-supply':'Starting fuel unknown','unknown-tare':'Container weight missing','known-shortfall':'Not enough fuel recorded','reserve-gap':'Fuel below reserve','duplicate-tare':'Possible double-counted container','fuel-incompatible':'Fuel compatibility needs review','connector-incompatible':'Container compatibility needs review'};
      const identity=issue.eventId??issue.supplyId??issue.dayId??issue.message;
      const day=issue.dayId?`${dayLabel(issue.dayId)}: `:'';
      add('fuel',issue.code,identity,issue.severity==='error'?'critical':issue.code.startsWith('unknown-')||issue.severity==='info'?'unknown':'review',labels[issue.code]??titleCase(issue.code),day+issue.message,'Review the affected fuel supply or event.',issue.eventId||issue.dayId?'route':'consumables',supply?.linkedGearItemId?[supply.linkedGearItemId]:[]);
    }
    for(const supply of fuel.supplies){
      if(supply.startingGrams!==null&&supply.capacityGrams!==null&&supply.startingGrams>supply.capacityGrams)add('fuel','capacity',supply.id,'review','Fuel exceeds container capacity',`${supply.name}: starting amount exceeds recorded capacity.`,'Review supply capacity and starting quantity.');
    }
    for(const e of fuel.events??[]){
      if(e.kind!=='consume'||!e.stoveId)continue;
      const stove=fuel.stoves?.find(s=>s.id===e.stoveId);
      if(audit.issues.some(i=>i.eventId===e.id&&['fuel-incompatible','connector-incompatible','missing-event-stove'].includes(i.code)))continue;
      const notices=e.supplyId==='auto'?['Automatic allocation does not verify a single stove and supply pairing.']:assessStoveSupply(stove,fuel.supplies.find(s=>s.id===e.supplyId));
      if(notices.length)add('fuel','pairing',e.id,'unknown','Stove pairing not verified',`${dayLabel(e.dayId)}: ${notices.join(' ')}`,'Review the recorded stove and fuel compatibility.','route');
    }
    if(fuel.days.some(d=>!dayIds.includes(d.dayId)))add('fuel','removed-usage-day','trip','review','Fuel usage references a removed day','A daily usage entry no longer has a trip day.','Review daily fuel usage.','route');
    for(const e of report.timeline.events.filter(e=>e.category==='fuel' &&!e.pickupId&&e.origin!=='fuel-day')){
      if(e.requested===null)add('fuel','event-quantity',e.sourceId,'unknown','Fuel event quantity unknown',`${dayLabel(e.dayId)}: ${e.label}.`,'Review the fuel event.','route');
      if(e.warnings.length&&!audit.issues.some(i=>i.eventId===e.sourceId)&&e.delta!==null&&!(e.kind==='consume'&&e.requested!==null&&e.fulfilled!==null&&e.fulfilled<e.requested))add('fuel','event-review',e.sourceId,'review','Fuel event needs review',`${dayLabel(e.dayId)}: ${e.label}. ${e.warnings.join(' ')}`,'Review the fuel event.','route');
    }
    if(fuel.mealBudgets?.length||plan.mealEvents?.some(m=>m.heated||m.requirements.includes('stove'))){
      const meals=projectFuelMeals(plan,fuel,dayIds,pack.lines,projection??undefined);
      for(const row of meals.rows.filter(r=>r.warnings.length)){
        const meal=plan.mealEvents?.find(m=>m.id===row.mealEventId);
        if(!meal||(!meal.heated&&!meal.requirements.includes('stove')&&!fuel.mealBudgets?.some(b=>b.mealEventId===meal.id)))continue;
        add('fuel','meal-budget',row.mealEventId,'unknown','Cooking estimate needs information',`${dayLabel(row.dayId)}: ${meal.label||meal.slot}. ${row.warnings.join(' ')}`,'Review the meal fuel estimate.','route');
      }
      const outlook=projectFuelOutlook(plan,fuel,dayIds,projection??undefined);
      const highDemand=outlook.days.filter(d=>(d.projectedShortfallWorstCaseGrams??0)>0);
      if(highDemand.length)add('fuel','forecast-shortfall','trip','review','Estimated cooking fuel may run short',`${daysLabel(highDemand.map(d=>d.dayId))}: the recorded high-demand estimate exceeds available fuel.`,'Review meal estimates and fuel supply.');
      const reserve=outlook.days.filter(d=>(d.projectedReserveGapWorstCaseGrams??0)>0&&!highDemand.includes(d));
      if(reserve.length)add('fuel','forecast-reserve','trip','review','Estimated cooking fuel may fall below reserve',`${daysLabel(reserve.map(d=>d.dayId))}: the high-demand estimate leaves less than the recorded reserve.`,'Review meal estimates and reserve.');
    }
  }
  const water=sources.waterPlan;
  if(water){
    const results=new Map((sources.water.eventBalances??[]).map(b=>[b.id,b]));
    for(const e of water.events??[]){
      const b=results.get(e.id),container=water.containers.find(c=>c.id===e.containerId),label=`${dayLabel(e.dayId)}: ${e.allocation?'Shared water':container?.name??'Water container'}`;
      if(!b){add('water','missing-result',e.id,'review','Water event needs a valid reference',`${label}. Check the linked day and containers.`,'Review the water event.','route');continue;}
      const mapped=e.waypointId&&route.some(p=>p.id===e.waypointId&&p.dayId===e.dayId&&['water','resupply'].includes(p.kind));
      if(e.kind==='refill'&&!mapped){
        const notice=refillTreatmentNotice(e);
        if(b.sourceAvailability!=='unavailable'&&notice)add('water','refill-treatment',e.id,'review',notice.title,`${label}: ${notice.detail}`,'Review source quality and treatment information.','route');
        if(b.overflowLiters>0)add('water','refill-overflow',e.id,'review','Refill exceeds available capacity',`${label}: ${qty(b.overflowLiters)} L cannot fit.`,'Review the scheduled refill.','route');
      }
      if(e.kind==='treat'||e.kind==='refill'&&e.treatmentMethod){
        const warnings=b.warnings.filter(w=>!w.includes('could not be fully completed')&&!w.includes('exceeded container capacity')&&(e.kind==='treat'||/filter|chemical treatment supply|linked refill treatment/i.test(w)));
        const limitations=warnings.filter(w=>w!=='Filter lifetime is untracked; rated capacity is not checked.');
        if(limitations.length)add('water','treatment',e.id,'review','Treatment needs review',`${label}. ${limitations.join(' ')}`,'Review treatment supplies and linked equipment.','route');
      }
    }
    for(const issue of reviewTreatmentGear(water,pack.lines))add('water','treatment',issue.eventId,'review','Treatment needs review',issue.message,'Review treatment supplies and linked equipment.','route');
  }
  if(plan.resupplyPlan?.events.length){
    const audit=auditResupplyPlan(plan,dayIds,route,(plan.mealParticipants??[]).map(p=>p.id),pack.lines.map(l=>l.id),sources.linked);
    for(const issue of audit.findings){
      if(issue.severity==='info'||issue.code==='water-quantity-unknown')continue;
      const event=plan.resupplyPlan.events.find(e=>e.id===issue.eventId);
      const line=event?.lines.find(l=>l.id===issue.lineId);
      // Water receipt uncertainty is already represented by the water adapter.
      if(issue.code==='unrecorded-receipt'&&line?.category==='water')continue;
      const labels:Record<string,string>={'unconfirmed-pickup':'Pickup not confirmed','unrecorded-receipt':'Received quantity missing','food-inventory-link':'Food inventory link needs review'};
      add('resupply',issue.code,issue.lineId??issue.eventId??issue.message,issue.severity==='error'?'critical':issue.code==='unrecorded-receipt'?'unknown':'review',labels[issue.code]??titleCase(issue.code),`${event?`${event.name} · ${dayLabel(event.dayId)}: `:''}${issue.message}`,'Review the pickup and its inventory links.');
    }
    for(const event of plan.resupplyPlan.events){
      const reconciliation=reconcileResupplyEvent(event,plan.mealParticipants??[]);
      for(const line of reconciliation.lines){
        if(line.available!==null&&line.assigned>line.available+1e-7)add('resupply','allocation-exceeds-available',line.id,'review','Pickup allocations exceed available quantity',`${event.name}: ${line.description}.`,'Review pickup allocations.');
        if(line.assignedUnknown)add('resupply','allocation-unknown',line.id,'unknown','Pickup allocation quantity missing',`${event.name}: ${line.description}.`,'Review pickup allocations.');
      }
      if(reconciliation.issues.includes('Pickup preparation checklist is incomplete.'))add('resupply','checklist',event.id,'review','Pickup checklist incomplete',`${event.name} · ${dayLabel(event.dayId)}.`,'Review the pickup checklist.');
    }
    for(const e of report.timeline.events.filter(e=>e.pickupId&&e.category!=='water'&&e.category!=='resupply'&&e.requested===null)){
      const pickup=plan.resupplyPlan.events.find(p=>p.id===e.pickupId);
      if(audit.findings.some(i=>i.eventId===e.pickupId&&i.lineId&&e.id.endsWith(i.lineId)&&i.code==='unrecorded-receipt'))continue;
      add('resupply','receipt-unknown',e.sourceId,'unknown','Received quantity missing',`${pickup?.name??'Pickup'} · ${dayLabel(e.dayId)}: ${e.label}.`,'Review pickup quantities.');
    }
  }
  for(const issue of report.timeline.issues){
    if(issue.code.startsWith('resupply-')||issue.code==='unknown-water-receipt'||issue.code==='orphaned-meal')continue;
    add('consumables',issue.code,issue.eventId??issue.dayId??issue.code,'review',issue.code==='missing-food'?'Meal ingredient missing':issue.code==='duplicate-source'?'Duplicate transaction':titleCase(issue.code),`${issue.dayId?`${dayLabel(issue.dayId)}: `:''}${issue.message}`,'Review the affected inventory or itinerary entry.','route');
  }
  // Reconciliation errors are distinct from uncertainty; report once per kind.
  for(const issue of report.mass.issues){
    if(issue.code==='unmatched-builder-link'||issue.code==='builder-covered-unknown-tare'||issue.code==='duplicate-builder-gear-capacity'){
      add('weight',issue.code,issue.itemId??issue.code,'review',titleCase(issue.code),issue.message,'Review Builder and linked container weights.');
    }else if(issue.code==='verify-full-canister-builder-weight')add('weight',issue.code,issue.itemId??issue.code,'review','Check linked fuel container weight',issue.message,'Review Builder and linked container weights.');
    else add('weight',issue.code,issue.code,'review','Weight calculation needs review','Recorded mass totals do not reconcile completely.','Review inventory and event quantities.');
  }
  return [...findings.values()];
}


