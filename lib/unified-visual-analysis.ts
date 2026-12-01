/** System 7 / v137: presentation-only projection of the existing v134–v136 reports.
 * This module never simulates a second ledger, applies a pickup, or infers clock order.
 * Known mass bars are subtotals when source weight/quantity is missing.
 */
import type {UnifiedMassReport,MassSnapshot,MassComponent} from './unified-consumables-mass';
import type {ExplainedForecast,ExplainedContribution,ForecastDiagnostic} from './unified-forecast-explain';
import type {UnifiedConsumablesTimeline,UnifiedCategory,UnifiedEvent} from './unified-consumables';

export const VISUAL_MASS_GROUPS=['builder','food','water','fuel','retained'] as const;
export type VisualMassGroup=typeof VISUAL_MASS_GROUPS[number];
export type VisualWaypoint={id:string;name?:string;dayId?:string|null};
export type VisualMassGroupItem={key:VisualMassGroup;grams:number};
export type VisualEvent={
  id:string;dayId:string;category:UnifiedCategory|'builder';kind:string;label:string;
  sourceId:string;sourceSystem:string;displayPosition:number;timing:string;
  clock?:string;waypointId?:string;afterWaypointId?:string;waypointName?:string;pickupId?:string;participantId?:string;
  deltaGrams:number;massIncomplete:boolean;inventoryDelta:number|null;unit:string;
  requested:number|null;fulfilled:number|null;balanceAfter:number|null|undefined;
  evidence:string;warnings:string[];calculation:string;isPickupMarker:boolean;
};
export type VisualDay={
  dayId:string;dayNumber:number;knownStartGrams:number;knownEndGrams:number;
  peakUpperKnownGrams:number|null;netKnownDeltaGrams:number;
  incomplete:boolean;partialOrder:boolean;unattributedKnownDeltaGrams:number;
  groups:VisualMassGroupItem[];events:VisualEvent[];diagnostics:ForecastDiagnostic[];
  pickupCount:number;eventCount:number;knownIncreaseGrams:number;knownDecreaseGrams:number;
  participantChanges:{participantId:string;grams:number;count:number}[];
};
export type VisualAnalysis={version:1;days:VisualDay[];events:VisualEvent[];maxKnownGrams:number;
  missingDayCount:number;ambiguousDayCount:number;pickupMarkerCount:number};
const r=(value:number)=>Math.round((value+Number.EPSILON)*1000)/1000;
/** Shared presentation grouping for start and end snapshots. No inventory math. */
export const VISUAL_GROUP_COMPONENTS:Record<VisualMassGroup,readonly MassComponent[]>={
  builder:['builder-base','builder-consumables'],
  food:['food-contents'],
  water:['water-contents'],
  fuel:['fuel-contents'],
  retained:['food-packaging','fuel-containers'],
};
export const massGroups=(snapshot:MassSnapshot):VisualMassGroupItem[]=>VISUAL_MASS_GROUPS.map(key=>({
  key,grams:r(VISUAL_GROUP_COMPONENTS[key].reduce((sum,component)=>sum+snapshot.components[component],0)),
}));
/** Read-only visual model. Event order is for navigation only, not a global time sequence. */
export function createUnifiedVisualAnalysis(mass:UnifiedMassReport,explanation:ExplainedForecast,
 timeline:UnifiedConsumablesTimeline,route:readonly VisualWaypoint[]=[]):VisualAnalysis {
  const byDay=new Map(explanation.days.map(d=>[d.dayId,d]));
  const eventById=new Map(timeline.events.map(e=>[e.id,e]));
  const waypoints=new Map(route.map(w=>[w.id,w]));
  const days=mass.days.map((source,index):VisualDay=>{
    const explain=byDay.get(source.dayId);
    const normalized=timeline.days.find(d=>d.dayId===source.dayId);
    const contributions=new Map((explain?.contributions??[]).map(c=>[c.id,c]));
    const make=(sourceEvent:UnifiedEvent|undefined,contribution:ExplainedContribution|undefined,displayPosition:number):VisualEvent=>{
      const waypointId=sourceEvent?.waypointId??contribution?.waypointId;
      const afterWaypointId=sourceEvent?.afterWaypointId??contribution?.afterWaypointId;
      const isPickupMarker=sourceEvent?.category==='resupply' || contribution?.sourceSystem==='pickup-marker';
      return {
        id:sourceEvent?.id??contribution!.id,dayId:source.dayId,
        category:sourceEvent?.category??'builder',kind:sourceEvent?.kind??'adjustment',
        label:contribution?.itemName??sourceEvent?.label??contribution?.label??'Adjustment',
        sourceId:contribution?.sourceId??sourceEvent?.sourceId??'',
        sourceSystem:contribution?.sourceSystem??sourceEvent?.origin??'mass-projection',
        displayPosition,timing:sourceEvent?.timing??'unresolved',
        ...(sourceEvent?.clock?{clock:sourceEvent.clock}:{}),
        ...(waypointId?{waypointId,waypointName:waypoints.get(waypointId)?.name}:{}),
        ...(afterWaypointId?{afterWaypointId,waypointName:waypoints.get(afterWaypointId)?.name}:{}),
        ...((sourceEvent?.pickupId??contribution?.pickupId)?{pickupId:sourceEvent?.pickupId??contribution?.pickupId}:{}),
        ...((sourceEvent?.participantId??contribution?.participantId)?{participantId:sourceEvent?.participantId??contribution?.participantId}:{}),
        deltaGrams:isPickupMarker?0:r(contribution?.knownDeltaGrams??0),
        massIncomplete:contribution?.incomplete??false,
        inventoryDelta:sourceEvent?.delta??null,unit:sourceEvent?.unit??'',
        requested:sourceEvent?.requested??null,fulfilled:sourceEvent?.fulfilled??null,
        balanceAfter:sourceEvent?.balanceAfter,evidence:sourceEvent?.evidence??'not exposed',
        warnings:[...(sourceEvent?.warnings??[]),...(contribution?.warnings??[])].filter((v,i,a)=>a.indexOf(v)===i),
        calculation:contribution?.calculation??(isPickupMarker?'Pickup marker only. Additions are recorded in their source inventory.':'No mass contribution is available from this source event.'),
        isPickupMarker
      };
    };
    // Main event order is the normalized source display order. No mixed-system time assertion.
    const events=(normalized?.events??[]).map(e=>make(e,contributions.get(e.id),e.displayOrder));
    // Mass-only adjustments must remain visible to explain totals.
    for(const c of explain?.contributions??[])if(!eventById.has(c.id))
      events.push(make(undefined,c,Number.MAX_SAFE_INTEGER));
    const ownership=new Map<string,{grams:number;count:number}>();
    for(const e of events){if(!e.participantId||e.isPickupMarker)continue;
      const p=ownership.get(e.participantId)??{grams:0,count:0};
      p.grams=r(p.grams+e.deltaGrams);p.count++;ownership.set(e.participantId,p);
    }
    const knownIncreaseGrams=r(events.reduce((sum,e)=>sum+(e.deltaGrams>0?e.deltaGrams:0),0));
    const knownDecreaseGrams=r(events.reduce((sum,e)=>sum+(e.deltaGrams<0?-e.deltaGrams:0),0));
    return {dayId:source.dayId,dayNumber:index+1,knownStartGrams:source.start.knownGrams,
      knownEndGrams:source.end.knownGrams,peakUpperKnownGrams:source.peakUpperKnownGrams,
      netKnownDeltaGrams:source.netKnownChangeGrams,
      incomplete:source.start.incomplete||source.end.incomplete||!explain?.complete,
      partialOrder:!source.crossSystemOrderKnown||!!explain?.partialOrder,
      unattributedKnownDeltaGrams:source.unattributedKnownDeltaGrams,
      groups:massGroups(source.end),events,diagnostics:[...(explain?.diagnostics??[])],
      pickupCount:events.filter(e=>e.isPickupMarker).length,eventCount:events.length,
      knownIncreaseGrams,knownDecreaseGrams,
      participantChanges:[...ownership].map(([participantId,v])=>({participantId,...v})).sort((a,b)=>a.participantId.localeCompare(b.participantId))};
  });
  const all=days.flatMap(d=>d.events);
  return {version:1,days,events:all,
    maxKnownGrams:Math.max(1,...days.map(d=>Math.max(d.knownStartGrams,d.knownEndGrams,d.peakUpperKnownGrams??0))),
    missingDayCount:days.filter(d=>d.incomplete).length,
    ambiguousDayCount:days.filter(d=>d.partialOrder).length,
    pickupMarkerCount:all.filter(e=>e.isPickupMarker).length};
}

