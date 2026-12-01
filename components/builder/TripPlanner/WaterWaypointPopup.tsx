import {Droplet,Plus,Pencil} from 'lucide-react';
import type {Waypoint} from '@/lib/trip-planner';
import {forecastWaterReliability} from '@/lib/trip-resources';
import {waterAvailabilityLabel} from '@/lib/water-itinerary';

/** Water-specific presentation; the map owns selection and editor navigation. */
export default function WaterWaypointPopup({point,refillLiters,onEdit}:{point:Waypoint;refillLiters?:number|'full';onEdit?:()=>void}){
 const planned=refillLiters!==undefined;
 const availability=waterAvailabilityLabel(point.resource);
 const unavailable=point.resource?.waterReliability==='unavailable';
 const reliable=forecastWaterReliability(point.resource)==='reliable';
 return <div className="min-w-0 space-y-3 text-gray-900">
  <div className="flex min-w-0 items-center gap-2.5 pr-4">
   <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-700"><Droplet className="h-5 w-5" aria-hidden="true"/></span>
   <div className="min-w-0 flex-1"><h3 className="break-words [overflow-wrap:anywhere] text-sm font-semibold leading-tight text-gray-950">{point.name}</h3><span className="text-xs text-gray-500">Water source{point.elevationM!=null?` · ${point.elevationM} m`:''}</span></div>
  </div>
  <div className="space-y-2 border-t border-gray-100 pt-2.5">
   <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><span className="text-xs text-gray-600">Planned refill</span><span className={planned?'text-base font-semibold tabular-nums text-sky-800':'text-xs font-medium text-gray-500'}>{planned?refillLiters==='full'?'Refill to full':`${refillLiters} L`:'Not planned'}</span></div>
   <div className={`flex items-start gap-1.5 text-[11px] leading-4 ${unavailable?'text-red-700':reliable?'text-gray-600':'text-amber-800'}`}><span aria-hidden="true" className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${unavailable?'bg-red-500':reliable?'bg-gray-400':'bg-amber-500'}`}/><span>{availability}</span></div>
  </div>
  {point.dayId&&onEdit&&<button type="button" className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-green-900 px-3 py-2 text-xs font-semibold text-white hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700" onClick={onEdit}>{planned?<Pencil className="h-3.5 w-3.5" aria-hidden="true"/>:<Plus className="h-3.5 w-3.5" aria-hidden="true"/>}{planned?'Edit refill':'Plan refill'}</button>}
  {!point.dayId&&<span className="block text-xs text-gray-500">Assign this stop to a day to plan a refill.</span>}
 </div>;
}

