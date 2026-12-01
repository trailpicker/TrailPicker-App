/** Escape user-controlled data in export documents; neutralize spreadsheet formulas. */
import { tripNotesText, type Waypoint, type PlannerDay, type Logistics } from "./trip-planner";
import type { PackLine } from "./pack-analysis";
import { normalizeWaterReliability, isAssumedWaterReliability, type CampBooking } from "./trip-resources";
import type { FoodPlan } from "./food-plan";
import { inheritedOvernightForDay } from "./overnight-handoffs";
import type { TripArrangement } from "./trip-arrangements";
import { createConsumablesSources } from "./consumables-sources";
import { orderedFuelEvents, countsFuelContents } from "./fuel-system";
import {resupplyReceipt} from "./resupply-ledger";
import {orderedResupplyEvents} from "./resupply-plan";

export type TripExport = { name: string; days: PlannerDay[]; points: Waypoint[]; logistics: Logistics; bookings: CampBooking[]; arrangements?: TripArrangement[]; packLines: PackLine[]; foodPlan?: FoodPlan; people?: number; planningLogistics?: unknown };
export const TRIP_DOCUMENT_SECTIONS = ["itinerary", "resources", "logistics", "packing", "resupply"] as const;
export type TripDocumentSection = (typeof TRIP_DOCUMENT_SECTIONS)[number];
export type TripDocumentOptions = Partial<Record<TripDocumentSection, boolean>>;

export function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[\s\r\n]*[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export function csvTable(rows: (string | number | null | undefined)[][]): string {
  return "\ufeff" + rows.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
export function exportLogisticsCsv({ logistics, bookings, arrangements = [], name, points }: TripExport, includePrivate: boolean): string {
  const rows: (string | number)[][] = [["Trip", name],["Category", "Field", "Value"]];
  if (includePrivate) {
    const notes = tripNotesText(logistics);
    if (notes) rows.push(["Trip information", "Trip notes", notes]);
    for (const key of ["permits", "reservations"] as const) {
      if (logistics[key]) rows.push(["Trip information", key, logistics[key]]);
    }
  }
  rows.push(["Bookings", "Campground", "Status", "Arrival", "Departure", "Provider", "Confirmation", "Notes"]);
  for (const item of bookings) rows.push(["Booking", item.campground,item.status,item.arrival,item.departure,item.provider,includePrivate ? item.confirmation : "[private]",includePrivate ? item.notes : "[private]"]);
  if (includePrivate) {
    rows.push(["Permits and reservations", "Type", "Name", "Status", "Start", "End", "Provider", "Confirmation", "URL", "Notes", "Itinerary stop"]);
    for (const entry of arrangements) rows.push(["Arrangement", `${entry.kind}: ${entry.category}`, entry.name, entry.status, entry.startDate, entry.endDate, entry.provider, entry.confirmation, entry.bookingUrl, entry.notes, points.find(p=>p.id===entry.waypointId)?.name ?? "Trip-wide"]);
  }
  return csvTable(rows);
}
export function exportCampsitesCsv({ points, bookings, days, arrangements = [] }: TripExport, includePrivate: boolean): string {

  const byDay = new Map(days.map((day,index) => [day.id, `Day ${index+1}`]));
  const rows: (string | number)[][] = [["Campsite", "Day", "Latitude", "Longitude", "Access", "Notes", "Source", "Booking status", "Confirmation", "Arrival", "Departure"]];
  for (const point of points.filter(p => p.kind === "camp")) {
    const entries = [...arrangements.filter(a=>a.waypointId===point.id&&a.kind==="reservation"&&a.category==="campsite").map(a=>({...a,arrival:a.startDate,departure:a.endDate})), ...bookings.filter(b=>b.waypointId===point.id)];
    const base=[point.name,byDay.get(point.dayId || "") || "Unassigned",point.lat,point.lng,point.resource?.access || "",includePrivate ? point.resource?.detail || "" : "",point.resource?.sourceUrl || ""];
    if(!entries.length) rows.push([...base,"untracked",includePrivate?"":"[private]","",""]);
    for(const booking of entries) rows.push([...base,booking.status,includePrivate?booking.confirmation||"":"[private]",booking.arrival,booking.departure]);
  }
  return csvTable(rows);
}
/** Unified resupply CSV: non-private mode contains only day/category totals.
 * Pickup names, participants, waypoints, contacts, notes and receipt-line details
 * are omitted unless the owner explicitly selects private details.
 */
export function exportResupplyPlanCsv({foodPlan,days,points}:TripExport,includePrivate=false):string {
  const headings=["Record","Day","Category","Unit","Pickup count","Linked pickup count","Planned","Forecast available","Uncertain quantities","Notes"];
  const rows:(string|number|null)[][]=[headings];
  const plan=foodPlan?.resupplyPlan;
  if(!plan)return csvTable(rows);
  const dayIds=days.map(d=>d.id);
  const stopNames=new Map(points.map(p=>[p.id,p.name]));
  const categories=['food','water','fuel'] as const;
  const units=['units','g','L'] as const;
  for(const dayId of dayIds){
    const events=orderedResupplyEvents(plan,dayIds).filter(e=>e.dayId===dayId);
    for(const category of categories){
      for(const unit of units){
        const entries=events.flatMap(event=>event.lines.filter(l=>l.category===category&&l.unit===unit).map(line=>({event,line})));
        if(!entries.length)continue;
        const planned=entries.map(({line})=>line.quantity);
        const linked=entries.filter(({event})=>event[`${category}InventoryLinked`]);
        const projected=linked.map(({event,line})=>resupplyReceipt(event,line));
        const unknown=planned.some(x=>x===null)||projected.some(x=>x===null);
        rows.push(['Daily summary',`Day ${dayIds.indexOf(dayId)+1}`,category,unit,
          new Set(entries.map(x=>x.event.id)).size,new Set(linked.map(x=>x.event.id)).size,
          planned.some(x=>x===null)?'Unknown':planned.reduce<number>((sum,x)=>sum+(x??0),0),
          projected.some(x=>x===null)?'Unknown':projected.reduce<number>((sum,x)=>sum+(x??0),0),
          unknown?'Yes':'No','Planned and arranged pickups are forecasts, not collected supplies']);
      }
    }
  }
  if(includePrivate){
    rows.push([],['Private pickup details','Day','Status','Time','Waypoint','Contents','Receipt forecast','Unit','Participant','Notes']);
    for(const event of orderedResupplyEvents(plan,dayIds)){
      const day=dayIds.indexOf(event.dayId)+1;
      rows.push(['Pickup',day,event.status,event.time??'',stopNames.get(event.waypointId??'')??'',
        event.name,'','','',event.notes]);
      for(const line of event.lines){
        const receipt=event[`${line.category}InventoryLinked`]?resupplyReceipt(event,line):null;
        rows.push(['Line',day,line.category,line.description,line.quantity===null?'Unknown':line.quantity,
          event[`${line.category}InventoryLinked`]?'Linked to inventory':'Logistics-only',
          receipt===null?'Unknown':receipt,line.unit,line.assignedParticipantId??'',
          (line.allocations??[]).map(a=>`${a.participantId}: ${a.quantity??'unknown'}`).join('; ')]);
      }
      if(event.logistics)rows.push(['Logistics',day,'',event.logistics.pickupInstructions??'',
        event.logistics.contact??'',event.logistics.reference??'',event.logistics.deadline??'',
        '','',event.logistics.packageWeightGrams===undefined?'':`Shipping mass: ${event.logistics.packageWeightGrams??'unknown'} g`]);
      for(const item of event.checklist??[])rows.push(['Checklist',day,item.done?'Done':'Pending',item.label,'','','','','','']);
    }
  }
  return csvTable(rows);
}
/** Owner-initiated water export: aggregate by day unless explicitly including event details. */
export function exportWaterPlanCsv(data:TripExport,includePrivate=false):string {
  const {foodPlan,days,points}=data;
  const ordered=[...days].sort((a,b)=>+new Date(a.date)-+new Date(b.date));
  const sources=foodPlan?createConsumablesSources(foodPlan,ordered.map(d=>d.id),points,data.people===undefined?undefined:{days:ordered,logistics:data.planningLogistics,people:data.people}):undefined;
  const water=sources?.waterPlan;
  const rows:(string|number|null)[][]=[["Type","Day","Event / container","Purpose","Requested (L)","Fulfilled (L)","Clean remaining (L)","Untreated remaining (L)","Notes"]];
  if(!water||!sources)return csvTable(rows);
  const report=sources.water;
  const names=new Map(ordered.map((d,i)=>[d.id,`Day ${i+1}`]));
  for(const day of report.days){
    const uncertainty=sources.waterUncertainty.get(day.dayId);
    rows.push(["Daily balance",names.get(day.dayId)??"Removed","Water total","",day.startLiters,day.usedLiters,uncertainty?null:day.cleanEndLiters,uncertainty?null:day.untreatedEndLiters,[uncertainty?`Incomplete forecast: ${uncertainty.join(' ')}`:"",day.warnings.length?`${day.warnings.length} warning(s)`:""].filter(Boolean).join(" · ")]);
  }
  if(includePrivate){
    const balances=new Map((report.eventBalances??[]).map(b=>[b.id,b]));
    const containers=new Map((water.containers??[]).map(c=>[c.id,c.name]));
    const stops=new Map(points.map(p=>[p.id,p.name]));
    for(const event of [...(water.events??[])].sort((a,b)=>ordered.findIndex(d=>d.id===a.dayId)-ordered.findIndex(d=>d.id===b.dayId)||a.position-b.position||a.id.localeCompare(b.id))){
      const balance=balances.get(event.id);
      const uncertainty=sources.waterEventUncertain(event.dayId,event.id);
      rows.push(["Event",names.get(event.dayId)??"Removed",event.automatic?.label??`${event.kind}: ${event.allocation==='full'?'Refill to full':event.allocation?'Shared water':containers.get(event.containerId)??"Unknown"}`,event.purpose??"",balance?.requestedLiters??event.liters,balance?.fulfilledLiters??null,uncertainty?null:balance?.cleanAfterLiters??null,uncertainty?null:balance?.untreatedAfterLiters??null,`${uncertainty?"Incomplete forecast. ":""}${balance?.sourceAvailability==="unavailable"?"Source unavailable; no water credited. ":balance?.sourceAvailability==="conditional"?"Conditional on source availability. ":""}${event.waypointId?`Stop: ${stops.get(event.waypointId)??"Missing"}. `:event.afterWaypointId?`After: ${stops.get(event.afterWaypointId)??"Missing stop"}. `:""}${event.note??""}`]);
    }
  }
  return csvTable(rows);
}
/** Fuel planning CSV. Private detail requires explicit opt-in; no scenario is applied. */
export function exportFuelPlanCsv(data:TripExport,includePrivate=false):string {
  const {foodPlan,days,points}=data;
  const rows:(string|number|null)[][]=[[
    "Record","Day","Supply / event","Type","Requested (g)","Fulfilled (g)",
    "Resupply (g)","Starting (g)","Ending (g)","Reserve gap (g)","Peak carried fuel mass (g)","Notes"
  ]];
  const ordered=[...days].sort((a,b)=>+new Date(a.date)-+new Date(b.date));
  const dayNames=new Map(ordered.map((d,i)=>[d.id,`Day ${i+1}`]));
  const sources=foodPlan?createConsumablesSources(foodPlan,ordered.map(d=>d.id),points,data.people===undefined?undefined:{days:ordered,logistics:data.planningLogistics,people:data.people}):undefined;
  const fuel=sources?.fuelPlan,forecast=sources?.fuel;
  if(!fuel||!forecast)return csvTable(rows);
  for(const d of forecast.days)rows.push([
    "Daily balance",dayNames.get(d.dayId)??"Removed","Fuel total","",
    d.requestedGrams,d.fulfilledGrams,d.addedKnownGrams,d.startGrams,d.endGrams,
    d.reserveGapGrams,d.uncertain?null:(d.peakCarriedFuelMassGrams??null),
    d.uncertain?"Unquantified supply or consumption; totals uncertain":
      d.shortfallGrams!==null&&d.shortfallGrams>0?"Known fuel shortfall":"Recorded quantities only"
  ]);
  if(includePrivate){
    const supplies=new Map(fuel.supplies.map(s=>[s.id,s]));
    const balances=new Map((forecast.eventResults??[]).map(r=>[r.eventId,r]));
    const stops=new Map(points.map(p=>[p.id,p.name]));
    const people=new Map((foodPlan?.mealParticipants??[]).map(p=>[p.id,p.name]));
    for(const item of fuel.supplies)rows.push([
      "Supply",item.availableDayId?dayNames.get(item.availableDayId)??"Removed":item.arrivalEventId?"Scheduled arrival":"At departure",
      item.name,`${item.fuelType} / ${item.containerType}`,null,null,null,item.startingGrams,item.capacityGrams,null,
      item.countContainerInPack?item.tareGrams:null,
      `${item.participantId?`Owner: ${people.get(item.participantId)??"Removed participant"}. `:"Shared supply. "}${item.notes??""}`
    ]);
    for(const event of orderedFuelEvents(fuel.events??[],ordered.map(d=>d.id))){
      const balance=balances.get(event.id);
      const stop=event.waypointId?stops.get(event.waypointId)??"Deleted stop":event.afterWaypointId?`After ${stops.get(event.afterWaypointId)??"Deleted stop"}`:"";
      const name=event.supplyId==='auto'?"Auto allocation":supplies.get(event.supplyId)?.name??"Deleted supply";
      rows.push(["Event",dayNames.get(event.dayId)??"Removed",name,event.kind,
        event.kind==='consume'?event.grams??null:null,balance?.fulfilledGrams??null,
        event.kind==='resupply'?supplies.get(event.supplyId)?.startingGrams??null:null,
        null,balance?.remainingTotalGrams??null,null,null,
        `${stop?`Stop: ${stop}. `:""}${event.time?`Time: ${event.time}. `:""}${event.mealEventId?`Meal link: ${event.mealEventId}. `:""}${event.notes??""}`
      ]);
    }
  }
  return csvTable(rows);
}

/** Default export is aggregated to avoid exposing private supply names, ownership or notes. */
export function exportPackCsv({ packLines, foodPlan }: TripExport): string {
  const fuel=foodPlan?.fuelPlan;
  const plannedFuel:(string|number|null)[][]=[];
  if(fuel){
    for(const supply of fuel.supplies.filter(s=>!s.availableDayId&&!s.arrivalEventId)){
      if(countsFuelContents(fuel,supply))plannedFuel.push([
        `${supply.name} · fuel contents`,"Fuel contents",1,supply.startingGrams,supply.startingGrams,
        "consumable; separately tracked",""
      ]);
      // The Builder item is the equipment source of truth when a gear link exists.
      if(supply.countContainerInPack&&!supply.linkedGearItemId)plannedFuel.push([
        `${supply.name} · empty container`,"Fuel equipment",1,supply.tareGrams,supply.tareGrams,
        "base; container not linked in Builder",""
      ]);
    }
  }
  return csvTable([[
    "Item", "Category", "Quantity", "Weight per item (g)", "Total weight (g)",
    "Worn/consumable/base", "Packed?"
  ],
    ...packLines.map(line => [line.name,line.category,line.quantity,line.gramsEach,line.grams,line.weightClass,""]),
    ...(foodPlan?.foods.filter(f=>f.countInPack).map(f=>[f.name,"Planned food",f.startingUnits,f.gramsPerUnit,
      f.gramsPerUnit===null?null:f.startingUnits*f.gramsPerUnit,"consumable (Phase 7)",""] as (string|number|null)[]) || []),
    ...plannedFuel]);
}
export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, character => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[character]!));
}
const dateText = (value: Date | string) => new Date(value).toLocaleDateString("en-CA", { year:"numeric",month:"short",day:"numeric",timeZone:"UTC" });

/** A self-contained, print-ready document. Works with selected sections, and
 * retains the old two-argument form for callers expecting the full itinerary.
 * All user-authored content is escaped before insertion into the document.
 */
export function printableTripHtml(data: TripExport, includePrivate = false, sections: TripDocumentOptions = {}): string {
  const h = escapeHtml;
  const show: Record<TripDocumentSection, boolean> = {
    itinerary: sections.itinerary !== false,
    resources: sections.resources !== false,
    logistics: sections.logistics !== false,
    packing: sections.packing !== false,
    resupply: sections.resupply !== false,
  };
  const byDay = !show.itinerary ? "" : (data.days.length ? data.days.map((day,index) => {
    const waypoints = data.points.filter(p => p.dayId === day.id);
    const info = [
      day.startLocation && `Start: ${day.startLocation}`,
      day.endLocation && `Finish: ${day.endLocation}`,
      day.distanceKm != null && `Distance: ${day.distanceKm} km`,
      day.elevationGainM != null && `Gain: ${day.elevationGainM} m`,
      day.elevationLossM != null && `Descent: ${day.elevationLossM} m`,
      day.durationMinutes != null && `Moving time: ${Math.round(day.durationMinutes / 60 * 10)/10} h`,
      day.campsite && `Camp: ${day.campsite}`,
      day.waterSource && `Water: ${day.waterSource}`,
    ].filter(Boolean).map(v => `<li>${h(v)}</li>`).join("");
    const inherited = inheritedOvernightForDay(data.points,data.days,day.id)?.point;
    const departure = inherited ? `<li>${h(inherited.name)} (overnight departure)${inherited.nextDayDepartureTime ? ` · ${h(inherited.nextDayDepartureTime)}` : ""}${includePrivate&&inherited.nextDayDepartureNote ? `: ${h(inherited.nextDayDepartureNote)}` : ""}</li>` : "";
    const stops = waypoints.length || inherited ? `<h3>Route stops</h3><ol>${departure}${waypoints.map(point => `<li>${h(point.name)} (${h(point.kind)})${includePrivate&&point.note ? `: ${h(point.note)}` : ""}</li>`).join("")}</ol>` : "";
    return `<section><h2>Day ${index+1} · ${h(dateText(day.date))}</h2><ul>${info}</ul>${stops}${includePrivate&&day.notes ? `<p class="notes">${h(day.notes)}</p>` : ""}</section>`;
  }).join("") : `<section><h2>Day-by-day itinerary</h2><p>No itinerary days planned yet.</p></section>`);

  const resourceStops = data.points.filter(point => ["camp", "water", "resupply"].includes(point.kind));
  const byDayLabel = new Map(data.days.map((day,index) => [day.id, `Day ${index+1}`]));
  const resourcesHtml = !show.resources ? "" : `<section><h2>Campsites &amp; water sources</h2>${resourceStops.length ? `<ul>${resourceStops.map(point => {
    const meta = [
      byDayLabel.get(point.dayId || "") || "Unassigned day",
      point.kind,
      point.resource?.access,
      point.resource?.waterReliability && `Water reliability: ${normalizeWaterReliability(point.resource.waterReliability)}${isAssumedWaterReliability(point.resource)?" (OSM default assumption; availability unverified)":""}`,
      includePrivate ? point.resource?.detail : undefined,
      point.resource?.sourceName && `Source: ${point.resource.sourceName}`,
    ].filter(Boolean).map(h).join(" · ");
    return `<li><strong>${h(point.name)}</strong><small> ${meta}</small></li>`;
  }).join("")}</ul>` : `<p>No campsite or water stops recorded.</p>`}</section>`;

  const sources=includePrivate&&data.foodPlan?createConsumablesSources(data.foodPlan,data.days.map(d=>d.id),data.points,data.people===undefined?undefined:{days:data.days,logistics:data.planningLogistics,people:data.people}):undefined;
  const ownerWater=sources?.waterPlan;
  const waterHtml=show.resources&&includePrivate&&ownerWater&&sources ? (()=>{
    const report=sources.water;
    const nameById=new Map(data.points.map(p=>[p.id,p.name]));
    const containerById=new Map((ownerWater.containers??[]).map(c=>[c.id,c.name]));
    const eventBalances=new Map((report.eventBalances??[]).map(b=>[b.id,b]));
    const summaries=report.days.map((d,i)=>{const uncertainty=sources.waterUncertainty.get(d.dayId);return `<li>Day ${i+1}: ${uncertainty?`Remaining water unknown · ${h(uncertainty.join(' '))}`:`${h(d.cleanEndLiters)} L clean, ${h(d.untreatedEndLiters)} L untreated remaining`}; ${h(d.usedLiters)} L known consumption${d.shortfallLiters?` · ${h(d.shortfallLiters)} L shortfall`:""}</li>`;}).join("");
    const events=[...ownerWater.events].sort((a,b)=>data.days.findIndex(d=>d.id===a.dayId)-data.days.findIndex(d=>d.id===b.dayId)||a.position-b.position||a.id.localeCompare(b.id)).map(e=>{
      const i=data.days.findIndex(d=>d.id===e.dayId);const point=e.waypointId?nameById.get(e.waypointId):e.afterWaypointId?`After ${nameById.get(e.afterWaypointId)??"Deleted stop"}`:undefined;
      return `<li>Day ${h(i+1)} · ${h(e.automatic?.label??e.kind)} · ${h(eventBalances.get(e.id)?.requestedLiters??e.liters)} L${e.automatic?"":` · ${h(e.allocation==='full'?'Refill to full':e.allocation?'Shared water':containerById.get(e.containerId)??"Unknown container")}`}${point?` · ${h(point)}`:""}${e.note?` · ${h(e.note)}`:""}</li>`;
    }).join("");
    return `<section><h2>Personal water plan</h2><p>Planned inventory and refill assumptions; source availability and treatment safety are not verified.</p><ul>${summaries}</ul>${events?`<h3>Ordered water events</h3><ol>${events}</ol>`:""}</section>`;
  })() : "";
  const ownerFuel=sources?.fuelPlan;
  const fuelHtml=show.packing&&includePrivate&&ownerFuel ? (()=>{
    const dayIds=data.days.map(d=>d.id);
    const forecast=sources!.fuel!;
    const supplyNames=new Map(ownerFuel.supplies.map(s=>[s.id,s.name]));
    const stopNames=new Map(data.points.map(s=>[s.id,s.name]));
    const balances=new Map((forecast.eventResults??[]).map(e=>[e.eventId,e]));
    const summary=forecast.days.map((d,i)=>`<li>Day ${i+1}: ${d.startGrams===null?"unknown":`${h(d.startGrams)} g`} starting, ${d.endGrams===null?"unknown":`${h(d.endGrams)} g`} remaining; ${d.requestedGrams===null?"unknown":`${h(d.requestedGrams)} g`} requested${d.shortfallGrams?` · ${h(d.shortfallGrams)} g confirmed shortfall`:""}${d.reserveGapGrams?` · ${h(d.reserveGapGrams)} g below reserve`:""}</li>`).join("");
    const supplies=ownerFuel.supplies.map(s=>`<li>${h(s.name)} · ${h(s.fuelType)} · ${s.startingGrams===null?"unknown":`${h(s.startingGrams)} g`} starting${s.availableDayId?` · arrives later`:s.arrivalEventId?` · scheduled resupply`:""}${s.notes?` · ${h(s.notes)}`:""}</li>`).join("");
    const events=orderedFuelEvents(ownerFuel.events??[],dayIds).map(e=>{
      const day=dayIds.indexOf(e.dayId);const balance=balances.get(e.id);
      return `<li>Day ${h(day+1)} · ${h(e.kind)} · ${h(e.supplyId==='auto'?"Auto allocation":supplyNames.get(e.supplyId)??"Deleted supply")}${e.kind==='consume'?` · ${e.grams===null?"unknown":`${h(e.grams)} g`} requested; ${balance?`${h(balance.fulfilledGrams)} g fulfilled`:"fulfillment unknown"}`:""}${e.waypointId?` · ${h(stopNames.get(e.waypointId)??"Deleted stop")}`:e.afterWaypointId?` · After ${h(stopNames.get(e.afterWaypointId)??"Deleted stop")}`:""}${e.notes?` · ${h(e.notes)}`:""}</li>`;
    }).join("");
    return `<section><h2>Personal fuel plan</h2><p>Recorded balances and estimates; not proof of sufficient fuel or equipment compatibility.</p><ul>${summary}</ul><h3>Fuel supplies</h3><ul>${supplies}</ul>${events?`<h3>Ordered fuel events</h3><ol>${events}</ol>`:""}</section>`;
  })() : "";
  const resupplyHtml=show.resupply&&includePrivate&&data.foodPlan?.resupplyPlan?.events.length ? (()=>{
    const plan=data.foodPlan!.resupplyPlan!;
    const stops=new Map(data.points.map(p=>[p.id,p.name]));
    const days=data.days.map(d=>d.id);
    const pickups=orderedResupplyEvents(plan,days).map(event=>{
      const day=days.indexOf(event.dayId)+1;
      const pickup=[`Day ${day>0?day:'unknown'}`,event.time,event.status,
        event.waypointId?(stops.get(event.waypointId)??'Removed itinerary stop'):undefined].filter(Boolean).map(h).join(' · ');
      const lines=event.lines.map(line=>{
        const active=event[`${line.category}InventoryLinked`];
        const forecast=active?resupplyReceipt(event,line):null;
        const amount=line.quantity===null?'unknown':`${line.quantity} ${line.unit}`;
        const receipt=active?` · forecast receipt: ${forecast===null?'unknown':`${forecast} ${line.unit}`}`:' · logistics-only';
        return `<li>${h(line.category)} · ${h(line.description)} · planned ${h(amount)}${h(receipt)}</li>`;
      }).join('');
      const logistics=event.logistics?[event.logistics.pickupInstructions,event.logistics.contact,
        event.logistics.reference,event.logistics.deadline].filter(Boolean).map(value=>`<li>${h(value)}</li>`).join(''):'';
      const checklist=(event.checklist??[]).map(item=>`<li>${item.done?'☑':'☐'} ${h(item.label)}</li>`).join('');
      return `<h3>${h(event.name)} · ${pickup}</h3>${event.notes?`<p class="notes">${h(event.notes)}</p>`:''}<ul>${lines}${logistics}${checklist}</ul>`;
    }).join('');
    return `<section><h2>Private resupply plan</h2><p>Planned pickups and expected receipts are forecasts. Collected quantities are recorded separately.</p>${pickups}</section>`;
  })() : '';
  const bookingHtml = show.resources && data.bookings.length ? `<section><h2>Campsite reservations</h2><ul>${data.bookings.map(b =>
    `<li>${h(b.campground)} · ${h(b.status)}${b.arrival ? ` · ${h(b.arrival)}` : ""}${includePrivate ? ` · ${h(b.confirmation)} ${h(b.notes)}` : ""}</li>`
  ).join("")}</ul></section>` : "";
  const arrangementsHtml = show.logistics && includePrivate && data.arrangements?.length
    ? `<section><h2>Permits and reservations</h2><ul>${data.arrangements.map(a => `<li><strong>${h(a.name)}</strong> · ${h(a.kind)} · ${h(a.status)}${a.waypointId ? ` · ${h(data.points.find(p=>p.id===a.waypointId)?.name ?? "Unassigned stop")}` : " · Trip-wide"}${a.startDate ? ` · ${h(a.startDate)}` : ""}${a.endDate ? ` to ${h(a.endDate)}` : ""}${a.provider ? ` · ${h(a.provider)}` : ""}${a.confirmation ? ` · Confirmation: ${h(a.confirmation)}` : ""}${a.notes ? ` · ${h(a.notes)}` : ""}</li>`).join("")}</ul></section>` : "";
  const notes = includePrivate ? tripNotesText(data.logistics) : "";
  const otherTripInfo = includePrivate ? ["permits", "reservations"].flatMap(key => {
    const value = data.logistics[key as keyof Logistics];
    return value ? [`<li><strong>${h(key)}:</strong> ${h(value)}</li>`] : [];
  }).join("") : "";
  const logisticsHtml = show.logistics && (notes || otherTripInfo) ? `<section><h2>Trip information</h2>${notes ? `<p class="notes">${h(notes)}</p>` : ""}${otherTripInfo ? `<ul>${otherTripInfo}</ul>` : ""}</section>` : "";


  const packHtml = data.packLines.map(line => `<li><span class="check">☐</span> ${h(line.quantity)} × ${h(line.name)} ${line.grams != null ? `(${h(line.grams)} g)` : "(weight unknown)"}</li>`).join("");
  const foodHtml = data.foodPlan?.foods.filter(food=>food.countInPack).map(food =>
    `<li><span class="check">☐</span> ${h(food.startingUnits)} × ${h(food.name)} ${food.gramsPerUnit == null ? "(unknown mass)" : `(${h(food.startingUnits*food.gramsPerUnit)} g)`}</li>`
  ).join("") || "";
  const mealHtml = data.foodPlan?.meals.map(meal => {
    const day = data.days.findIndex(d=>d.id===meal.dayId);
    const food = data.foodPlan?.foods.find(f=>f.id===meal.foodId);
    return `<li>Day ${h(day+1)} · ${h(meal.slot)}: ${h(meal.units)} × ${h(food?.name||"Unknown")}</li>`;
  }).join("") || "";
  const fuelPackingHtml=show.packing&&includePrivate&&data.foodPlan?.fuelPlan ?
    data.foodPlan.fuelPlan.supplies.filter(s=>!s.availableDayId&&!s.arrivalEventId).map(s=>{
      const contents=countsFuelContents(data.foodPlan!.fuelPlan!,s) ?
        `<li><span class="check">☐</span> ${h(s.name)} contents (${s.startingGrams===null?"unknown mass":`${h(s.startingGrams)} g`})</li>`:"";
      const tare=s.countContainerInPack&&!s.linkedGearItemId?
        `<li><span class="check">☐</span> ${h(s.name)} container (${s.tareGrams===null?"unknown mass":`${h(s.tareGrams)} g`})</li>`:"";
      return contents+tare;
    }).join("") : "";
  const packingHtml = !show.packing ? "" : `<section><h2>Packing checklist</h2><ul>${packHtml}${foodHtml}${fuelPackingHtml}</ul></section>${mealHtml ? `<section><h2>Food &amp; meals</h2><ul>${mealHtml}</ul></section>` : ""}`;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(data.name)} · TrailPicker trip plan</title><style>body{font:14px/1.6 system-ui,sans-serif;max-width:800px;margin:36px auto;color:#172018;padding:0 18px}h1{font-size:26px;margin-bottom:4px}h2{font-size:18px;border-bottom:1px solid #ddd;margin-top:24px}h3{font-size:14px}section{break-inside:avoid;padding:3px 0}ul,ol{padding-left:24px}.check{font-size:19px}small{color:#555}.notes{white-space:pre-wrap}@page{margin:17mm}@media print{body{margin:0;max-width:none}a{color:inherit}}</style></head><body><h1>${h(data.name)}</h1>${data.people ? `<p>${h(data.people)} participant${data.people===1?"":"s"}</p>` : ""}<small>TrailPicker trip document · Verify routes, water availability and campsite rules before departure.</small>${byDay}${resourcesHtml}${waterHtml}${fuelHtml}${resupplyHtml}${bookingHtml}${logisticsHtml}${arrangementsHtml}${packingHtml}</body></html>`;
}




