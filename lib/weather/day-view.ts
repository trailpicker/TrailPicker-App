/** Read-only forecast display helpers. No new weather estimates are calculated here. */
import { dateKey } from './core';
import { wildernessLocationLabel } from '../wilderness-location-label';
import type { ModelDay, ModelHour } from './model-forecast';

export function forecastDays(days: readonly ModelDay[]): ModelDay[] {
  return [...days].sort((a,b)=>a.date.localeCompare(b.date));
}
export function defaultForecastDate(days: readonly ModelDay[], tripStart?: string, tripEnd?: string): string {
  return (days.find(d=>d.samples>0 && tripStart && d.date>=tripStart && d.date<=(tripEnd||tripStart))
    ?? days.find(d=>d.samples>0) ?? days[0])?.date ?? '';
}
export function selectedForecastDate(days: readonly ModelDay[], choice: string, tripStart?: string, tripEnd?: string): string {
  return days.some(d=>d.date===choice) ? choice : defaultForecastDate(days,tripStart,tripEnd);
}
export type ForecastSlot = {time:string; sample:ModelHour|null; localTime?:string};
export function forecastSlots(date:string,zone:string,hours:readonly ModelHour[],expected:readonly string[],includeExpected:boolean,localTimes?:Readonly<Record<string,string>>):ForecastSlot[] {
  const byTime=new Map(hours.map(h=>[h.time,h]));
  const times=new Set(hours.map(h=>h.time));
  if(includeExpected) for(const time of expected) times.add(time);
  return [...times].filter(time=>(localTimes?.[time]?.slice(0,10) ?? dateKey(time,zone))===date).sort((a,b)=>Date.parse(a)-Date.parse(b)).map(time=>({time,sample:byTime.get(time)??null,...(localTimes?.[time]?{localTime:localTimes[time]}:{})}));
}
export function temperatureSegments(slots:readonly ForecastSlot[],convert:(v:number)=>number|null, hourly:boolean) {
  const segments:{time:string;value:number}[][]=[];
  let segment:{time:string;value:number}[]=[];
  let prior:number|null=null;
  for(const slot of slots){
    const raw=slot.sample?.temperature;
    const value=raw==null?null:convert(raw);
    const stamp=Date.parse(slot.time);
    if(value==null || !Number.isFinite(value) || (hourly && prior!==null && stamp-prior!==3600000)){
      if(segment.length) segments.push(segment);
      segment=[];
    }
    if(value!=null && Number.isFinite(value)) segment.push({time:slot.time,value});
    prior=stamp;
  }
  if(segment.length) segments.push(segment);
  return segments;
}
export function dayCoverage(day:ModelDay,engine:boolean):'unavailable'|'partial'|'available' {
  if(!day.samples) return 'unavailable';
  const c=day.temperatureCoverage;
  if((engine && day.complete!==true) || (c && (c.received<c.expected || c.remainingDay))) return 'partial';
  return 'available';
}

/** Missing amounts remain null; a dry hour is distinct from unavailable data. */
export function precipitationBars(slots:readonly ForecastSlot[]) {
  return slots.map(slot=>{
    const raw=slot.sample?.precipMm;
    return {time:slot.time,value:typeof raw==='number'&&Number.isFinite(raw)&&raw>=0?raw:null};
  });
}

/** Evenly spaced real sample labels, retaining both endpoints. */
export function chartLabelSlots(slots:readonly ForecastSlot[],count:number):ForecastSlot[] {
  if(!slots.length||count<1)return [];
  if(count===1)return [slots[0]];
  if(slots.length<=count)return [...slots];
  return Array.from({length:count},(_,i)=>slots[Math.round(i*(slots.length-1)/(count-1))]);
}

/** Hide only a genuinely complete, dry day; preserve partial and wet charts. */
export function precipitationChartState(bars:readonly {value:number|null}[],completeDay:boolean) {
  const maxPrecip=Math.max(0,...bars.map(bar=>bar.value??0));
  const hasPrecip=bars.some(bar=>bar.value!=null);
  const dryComplete=completeDay && bars.length>0 && bars.every(bar=>bar.value===0);
  return {maxPrecip,hasPrecip,showPrecip:hasPrecip&&!dryComplete};
}

/** Shared graph/strip label; preserve minutes in fractional-offset zones. */
export function formatForecastHour(time:string,zone:string,localTime?:string):string {
  if(localTime) { const h=Number(localTime.slice(11,13)), m=localTime.slice(14,16); return `${h%12||12}${m==='00'?'':`:${m}`} ${h<12?'AM':'PM'}`; }
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit',hour12:true}).formatToParts(new Date(time));
  const part=(type:string)=>parts.find(p=>p.type===type)?.value??'';
  return `${part('hour')}${part('minute')==='00'?'':`:${part('minute')}`} ${part('dayPeriod')}`;
}


/** Shared linear scale for the loaded forecast, not the selected day. */
export function precipitationScaleMax(hours: readonly {precipMm?: number | null}[]): number {
  const peak = hours.reduce((max, hour) => {
    const value = hour.precipMm;
    return typeof value === 'number' && Number.isFinite(value) && value > max ? value : max;
  }, 0);
  return Math.max(1, Math.ceil(peak));
}

/** Positive trace amounts use a fixed two-pixel marker, independent of scale. */
export function precipitationBarHeight(value: number, scaleMax: number, plotHeight: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 0.1) return Math.min(2, plotHeight);
  return value / scaleMax * plotHeight;
}

/** Use the Overview formatter. Disambiguate repeated labels without expanding addresses. */
export function forecastLocationLabels(points: readonly {id: string; name: string; destinationId?: string | null}[]): Map<string, string> {
  const entries = points.map(point => ({
    id: point.id,
    label: wildernessLocationLabel(point.name.trim() || 'Trip location', point.destinationId),
  }));
  const reserved = new Set(entries.map(entry => entry.label.toLowerCase()));
  const used = new Set<string>();
  const labels = new Map<string, string>();
  // Keep the trip location's label identical to Overview, even when a waypoint shares it.
  const trip = entries.find(entry => entry.id === 'trip-location');
  for (const entry of trip ? [trip, ...entries.filter(entry => entry !== trip)] : entries) {
    let label = entry.label;
    if (used.has(label.toLowerCase())) {
      let ordinal = 2;
      do { label = `${entry.label} (${ordinal++})`; }
      while (reserved.has(label.toLowerCase()) || used.has(label.toLowerCase()));
    }
    labels.set(entry.id, label);
    used.add(label.toLowerCase());
  }
  return labels;
}

