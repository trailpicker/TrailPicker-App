import type {RouteDayMetrics} from './route-metrics';
/** Compact display; estimates and missing coverage stay distinguishable. */
export function compactDayRouteSummary(day:RouteDayMetrics):{text:string;title:string}{
 const n=(v:number)=>new Intl.NumberFormat('en-CA',{maximumFractionDigits:0}).format(v);
 const partialDistance=day.straightLineDistanceM>0||day.unresolvedLinks>0;
 const partialElevation=day.climbedSegments<day.segments;
 const estimated=day.sampleDerivedSegments>0;
 const parts=[`${partialDistance?'≥ ':''}${Number((day.distanceM/1000).toFixed(2))} km`];
 if(day.climbedSegments>0){const prefix=partialElevation?'known ':estimated?'~':'';parts.push(`↑ ${prefix}${n(day.knownAscentM)} m`,`↓ ${prefix}${n(day.knownDescentM)} m`);}
 else parts.push('Elevation unknown');
 if(day.estimatedMinutes!==null){const minutes=Math.round(day.estimatedMinutes);parts.push(`~${Math.floor(minutes/60)}h ${minutes%60}m`);}
 if(day.estimatedMinutes===null||partialDistance||partialElevation)parts.push('Partial data');
 return {text:parts.join(' · '),title:[partialDistance?'Distance includes incomplete route links.':'Mapped distance.',partialElevation?'Elevation totals cover known segments only.':estimated?'Elevation gain and loss estimated from samples.':'Recorded route elevation gain and loss.',day.estimatedMinutes===null?'Complete hiking time unavailable.':'Estimated moving time.',day.difficulty?`Difficulty: ${day.difficulty}.`:''].filter(Boolean).join(' ')};
}
