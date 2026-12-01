import type { ResourceFilter } from './itinerary-consumables';
export type RouteMode = 'itinerary' | 'consumables';
export type RouteModeTarget = {mode: RouteMode; filter?: ResourceFilter; scroll?: boolean; waterWaypointId?: string};
/** One policy for toolbar clicks and external navigation requests. */
export function routeModeDecision(state: {mode: RouteMode; dirty: boolean; saving: boolean}, target: RouteMode): 'blocked' | 'confirm' | 'switch' {
  if (state.saving) return 'blocked';
  if (target === 'consumables' && state.mode === 'itinerary' && state.dirty) return 'confirm';
  return 'switch';
}
