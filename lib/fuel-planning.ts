/** Planning metadata only: no equipment performance or safety assumptions. */
export const FUEL_ACTIVITIES = [
 {value:'water-heating',label:'Heat water'},
 {value:'snow-melting',label:'Melt snow'},
 {value:'other',label:'Other fuel use'},
] as const;
export type FuelActivity = typeof FUEL_ACTIVITIES[number]['value'];
export type FuelAmountBasis = 'manual'|'estimate';
export function fuelActivityLabel(activity?:FuelActivity):string {
 return FUEL_ACTIVITIES.find(a=>a.value===activity)?.label??'Fuel use';
}
export function recordedFuelAmount(value:number|null|undefined):number|null {
 return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100000?value:null;
}
export function fuelAmountBasis(value:unknown):value is FuelAmountBasis{return value==='manual'||value==='estimate';}
export function fuelActivityValid(value:unknown):value is FuelActivity{return FUEL_ACTIVITIES.some(a=>a.value===value);}
