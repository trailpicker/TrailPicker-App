/** A chronological anchor, not a coordinate or a new itinerary stop.
 * `afterWaypointId` means after this stop and before the next stop on that day.
 * The event follows its preceding stop when the route is reordered. */
export type EventAnchor={dayId:string;waypointId?:string;afterWaypointId?:string};
export type AnchorPoint={id:string;dayId?:string|null;kind?:string};
export function anchorId(event:EventAnchor):string|undefined{return event.waypointId??event.afterWaypointId;}
export function anchorRank(event:EventAnchor,points:readonly AnchorPoint[]):number|undefined{
 const id=anchorId(event);if(!id)return undefined;
 const index=points.filter(p=>p.dayId===event.dayId).findIndex(p=>p.id===id);
 return index<0?undefined:index*2+(event.afterWaypointId?1:0);
}
export function anchorValue(event:EventAnchor):string{return event.waypointId?`stop:${event.waypointId}`:event.afterWaypointId?`after:${event.afterWaypointId}`:'';}
export function decodeAnchor(value:string):{waypointId:string|undefined;afterWaypointId:string|undefined}{
 return {waypointId:value.startsWith('stop:')?value.slice(5):undefined,afterWaypointId:value.startsWith('after:')?value.slice(6):undefined};
}
/** IDs are validated against the saved route; readers may know only the IDs. */
export function validAfterAnchor(event:EventAnchor,points:readonly AnchorPoint[]):boolean{
 if(!event.afterWaypointId)return true;
 const p=points.find(p=>p.id===event.afterWaypointId&&p.dayId!==undefined)??points.find(p=>p.id===event.afterWaypointId);
 return !event.waypointId&&!!p&&(p.dayId===undefined||p.dayId===event.dayId);
}
