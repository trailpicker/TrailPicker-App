import raw from '../data/berg-lake-network.json';
import mapped from '../data/berg-lake-osm.json';
import elevation from '../data/berg-lake-elevation.json';
import { geographicLandmarks } from './berg-lake-guide';

export type Position = [number, number];
export type TrailNode = {id:string; name:string; kind:string; coordinates:Position|null; listedKm:number|null; provenance:unknown};
export type TrailSegment = {id:string; routeId:string; geometry:Position[]; osmWayIds:string[]; status:string; endOffsetM?:number};
export type TrailPin = {id:string; coordinate:Position; featureType:string; osmType:string; osmId:string; edited?:string; tags:Record<string,string>};
const baseNetwork = raw as unknown as {destinationId:string; nodes:TrailNode[]; segments:unknown[]; routes:{id:string;name:string;segmentIds:string[];kind:string;evidence:string;note:string}[]; guideSections:{id:string;name:string;fromId:string;toId:string;status:string}[];pointsOfInterest:string[]; sources:{url:string;note:string}[]};
export const mapData = mapped as unknown as {source:string;license:string;licenseUrl:string;retrieved:string;sourceUrl:string;method:string;pins:TrailPin[];segments:TrailSegment[]};
/** Join independently attributed mapping data in memory; do not overwrite the legacy catalog. */
export const allPins = [...mapData.pins, ...geographicLandmarks.map(p=>({id:p.id,coordinate:p.coordinate,featureType:'area-label',osmType:'',osmId:'',tags:{},sourceUrl:p.sourceUrl}))];
export const network = {...baseNetwork,segments:mapData.segments,nodes:baseNetwork.nodes.map(n=>{
 const p=mapData.pins.find(p=>p.id===n.id);
 const official=geographicLandmarks.find(p=>p.id===n.id);
 if(official)return {...n,coordinates:official.coordinate,provenance:{source:"BC Geographical Names Office",sourceUrl:official.sourceUrl,coordinateType:"area-label"}};
 return p?{...n,coordinates:p.coordinate,provenance:{source:mapData.source,license:mapData.license,osmId:p.osmId,osmType:p.osmType,coordinateType:p.featureType}}:n;
})};
export const elevationData = elevation as unknown as {source:string;sourceUrl:string;attribution:string;method:string;profiles:Record<string,[number,number][]>};
export const mainSections = network.guideSections;
export const nodeName=(id:string)=>network.nodes.find(n=>n.id===id)?.name??id;
export function distanceM(a:Position,b:Position):number {
 const r=Math.PI/180, dlat=(b[1]-a[1])*r, dlon=(b[0]-a[0])*r;
 const h=Math.sin(dlat/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(dlon/2)**2;
 return 6371008.8*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
export function segmentMetrics(s:TrailSegment){
 if(s.status!=='mapped'||s.geometry.length<2)return null;
 const distance=s.geometry.slice(1).reduce((sum,p,i)=>sum+distanceM(s.geometry[i],p),0);
 const e=elevationData.profiles[s.id]; let gain:number|null=null,loss:number|null=null;
 if(e?.length>1&&e.every(p=>Number.isFinite(p[1]))){gain=0;loss=0;for(let i=1;i<e.length;i++){const delta=e[i][1]-e[i-1][1];gain+=Math.max(0,delta);loss+=Math.max(0,-delta);}}
 return {distanceM:distance,gainM:gain,lossM:loss};
}
export const mainLines = mainSections.map(s=>mapData.segments.find(x=>x.id===s.id)!);
export const mainDistanceM=mainLines.reduce((sum,s)=>sum+(segmentMetrics(s)?.distanceM??0),0);
export function mainDistanceTo(id:string):number|null{
 if(id==='trailhead')return 0;
 let distance=0;
 for(const section of mainSections){
  distance+=segmentMetrics(mainLines.find(s=>s.id===section.id)!)!.distanceM;
  if(section.toId===id)return distance;
 }
 return null;
}
export function routeKm(id:string){return mapData.segments.filter(x=>x.routeId===id).reduce((sum,s)=>sum+(segmentMetrics(s)?.distanceM??0),0)/1000;}
export function profileFor(sectionId:string|null){
 if(sectionId)return elevationData.profiles[sectionId]??[];
 const result:[number,number][]=[];let offset=0;
 for(const line of mainLines){
  const p=elevationData.profiles[line.id];if(!p?.length)return [];
  for(const [i,[d,e]] of p.entries())if(!i&&result.length)continue;else result.push([offset+d,e]);
  offset+=p[p.length-1][0];
 }
 return result;
}
