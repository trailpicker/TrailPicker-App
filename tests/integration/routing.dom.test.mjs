import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {exportGpx,importGpx} from '../../lib/gpx-route.ts';
import {computeRouteMetrics} from '../../lib/route-metrics.ts';
const dom=new JSDOM();const previous=Object.getOwnPropertyDescriptor(globalThis,'DOMParser');Object.defineProperty(globalThis,'DOMParser',{value:dom.window.DOMParser,writable:true,configurable:true});
after(()=>{dom.window.close();if(previous)Object.defineProperty(globalThis,'DOMParser',previous);else delete globalThis.DOMParser;});
test('GPX round trip preserves XML-escaped names, route geometry and elevation',()=>{
 const a={id:'a',name:'A&B <trailhead>',lat:49.2,lng:-123.2,kind:'trailhead',elevationM:100},b={id:'b',name:'End',lat:49.201,lng:-123.201,kind:'waypoint',elevationM:180};
 const track={toId:'b',source:'gpx',distanceM:2000,geometry:[[a.lat,a.lng],[49.2005,-123.2005],[b.lat,b.lng]],elevationsM:[100,140,180],ascentM:80,descentM:0};
 const imported=importGpx(exportGpx([{...a,trailToNext:track},b]),'day1');assert.equal(imported.points.length,2);assert.equal(imported.points[0].name,a.name);assert.equal(imported.points[1].name,b.name);assert.equal(imported.points[0].trailToNext.source,'gpx');assert.equal(computeRouteMetrics(imported.points,[{id:'day1'}]).ascentM,80);
});
test('malformed XML fails instead of returning an invented route',()=>{assert.throws(()=>importGpx('<gpx><trk></gpx>'));});
