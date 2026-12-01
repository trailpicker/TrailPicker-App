// TrailPicker maintained domain suite. See tests/README.md for migration policy.
import * as dep1 from "node:test";
import * as dep2 from "node:assert/strict";
import * as dep3 from "node:fs";
import * as dep4 from "node:path";
import * as dep5 from "node:url";

import * as dep7 from "../../lib/discover-public-route.ts";

import * as dep10 from "../../lib/discover.ts";
import * as dep11 from "../../lib/discover-packs.ts";
import * as dep12 from "../../lib/discover-trips.ts";
import * as dep13 from "../../lib/discover-saved.ts";
import * as dep14 from "../../lib/discover-related.ts";
import {destinationHref} from "../../lib/destination-detail.ts";
const testBaseURL = new URL('../suite.mjs', import.meta.url).href;

// discover catalog expansion
{
  const test = dep1.default;
  const assert = dep2.default;
  const fs = dep3.default;
  const path = dep4.default;
  const { fileURLToPath } = dep5;

  const root = path.resolve(path.dirname(fileURLToPath(testBaseURL)), "..");
  const read = file => JSON.parse(fs.readFileSync(path.join(root,"data",file), "utf8"));
  const places = read("destinations.json");

  const facts = read("destination-verified-metrics.json");
  const byId = new Map(places.map(x => [x.id,x]));

  test("Parks Canada trail metrics distinguish round-trip distance and access rules", () => {
    for(const [id,km,ascent] of [["balu-pass",12.8,780],["avalanche-crest",10.2,795],["asulkan-trail",15.8,870],["hermit-meadows-glacier",6.4,820]]) {
      const record=byId.get(id),source=facts.sources[id];
      assert.equal(record.distanceKm,km,id);
      assert.equal(record.elevationGainM,ascent,id);
      assert.equal(record.distanceType,"round-trip",id);
      assert.ok(source?.source.includes("parks.canada.ca"),id);
    }
    assert.equal(byId.get("balu-pass").dogs,"not-allowed");
    assert.match(byId.get("cape-scott-lighthouse").caution,/private property/i);
    assert.equal(byId.get("cape-scott-lighthouse").latitude,null);
  });
}

// discover part1
{
  const test = dep1.default;
  const assert = dep2.default;

  
  const { publicRouteWaypoints } = dep7;

  

  test('public stops are safely whitelisted, keep day assignments, reject invalid points',()=>{
   const waypoints=[{id:'a',name:'Camp',lat:49,lng:-123,kind:'camp',elevationM:250,dayId:'day1',time:'14:10',note:'private note',reservation:'secret'},
    {id:'a',name:'Duplicate',lat:49,lng:-123,kind:'camp'}, {id:'bad',name:'Bad',lat:900,lng:0,kind:'waypoint'},
    {id:'b',name:'Lookout',lat:49.01,lng:-123.01,kind:'waypoint',dayId:'secret-day',note:'secret'}];
   const output=publicRouteWaypoints(waypoints,['day1']);
   assert.equal(output.length,2);assert.equal(output[0].dayId,'day1');assert.equal(output[0].time,'14:10');
   assert.equal(output[1].dayId,undefined);
   assert.ok(output.every(x=>!('note' in x)&&!('reservation' in x)));
   assert.deepEqual(publicRouteWaypoints(null),[]);
  });
}

// discover redesign
{
  const test = dep1.default;
  const assert = dep2.default;

  

  const { parseDiscoverSearch, discoverUrl } = dep10;
  const { packBrowseHref, parsePackFilters } = dep11;
  const { tripBrowseHref } = dep12;
  const { savedUrl } = dep13;

  

  test('new search, trip, pack and saved links use the dedicated routes',()=>{
    const d=discoverUrl({...parseDiscoverSearch({view:'destinations'}),q:'Garibaldi',page:2});
    assert.equal(new URL(d,'http://localhost').pathname,'/discover/search');
    assert.equal(new URL(d,'http://localhost').searchParams.get('page'),'2');
    assert.equal(new URL(tripBrowseHref({q:'lake',location:'',region:'',sort:'recent'},'all'),'http://localhost').pathname,'/discover/community');
    const p=packBrowseHref(parsePackFilters({packCategory:'Shelter'}));
    assert.equal(new URL(p,'http://localhost').searchParams.get('type'),'packs');
    assert.equal(savedUrl('packs'),'/discover/saved?savedType=packs');
  });
}

// discover related
{
  const test = dep1.default;
  const assert = dep2.default;

  

  const {relatedTripHref, relatedPackHref} = dep14;

  

  test('Cross-section hrefs encode IDs and use public Discover pages', () => {
    assert.equal(relatedTripHref('odd /id'), '/discover/trips/odd%20%2Fid');
    assert.equal(relatedPackHref('odd /id'), '/discover/packs/odd%20%2Fid');
    assert.equal(destinationHref('odd /id'), '/discover/destinations/odd%20%2Fid');
  });
}

// discover saved
{
  const test = dep1.default;
  const assert = dep2.default;

  const { parseSavedSearch, filterSavedEntries, matchesSavedType, savedHref, savedUrl } = dep13;

  const entries = [
    {id:'lake/1',kind:'destination',name:'Garibaldi Lake',subtitle:'Sea to Sky',savedAt:'2026-10-01T00:00:00.000Z',available:true},
    {id:'trip-1',kind:'trip',name:'Pinecone Burke Traverse',subtitle:'Coquitlam',savedAt:'2026-10-03T00:00:00.000Z',available:true,hasDays:true,hasItems:true},
    {id:'pack-1',kind:'pack',name:'Ultralight setup',subtitle:'Fraser Valley',savedAt:'2026-10-02T00:00:00.000Z',available:true,hasDays:false,hasItems:true},
    {id:'unavailable',kind:'pack',name:'Unavailable public plan',subtitle:'No longer public',savedAt:'2026-10-04T00:00:00.000Z',available:false,hasDays:false,hasItems:false},
  ];

  test('saved URL parser normalizes malformed filters and pagination',()=>{
    assert.deepEqual(parseSavedSearch({savedType:'something',q:'  alpine  ',page:'-1'}),{type:'all',q:'alpine',page:1});
    assert.deepEqual(parseSavedSearch({savedType:['trips'],page:'5'}).type,'trips');
    assert.equal(parseSavedSearch({page:'not-a-number'}).page,1);
  });
  test('all saved items are unique and newest first',()=>{
    const result = filterSavedEntries(entries,{type:'all',q:'',page:1});
    assert.deepEqual(result.map(e=>e.id),['unavailable','trip-1','pack-1','lake/1']);
  });
  test('a public build with days AND gear appears in both filters without duplicates in all',()=>{
    assert.deepEqual(filterSavedEntries(entries,{type:'trips',q:'',page:1}).map(x=>x.id),['trip-1']);
    assert.deepEqual(filterSavedEntries(entries,{type:'packs',q:'',page:1}).map(x=>x.id),['trip-1','pack-1']);
    assert.equal(entries.filter(e=>e.id==='trip-1').length,1);
  });
  test('destination filter and case-insensitive search work together',()=>{
    assert.deepEqual(filterSavedEntries(entries,{type:'destinations',q:'SEA to SKY',page:1}).map(x=>x.id),['lake/1']);
    assert.equal(matchesSavedType(entries[2],'destinations'),false);
  });
  test('saved links point to correct pages and URL-encode IDs',()=>{
    assert.equal(savedHref(entries[0]),'/discover/destinations/lake%2F1');
    assert.equal(savedHref(entries[1]),'/discover/trips/trip-1');
    assert.equal(savedHref(entries[1],'packs'),'/discover/packs/trip-1');
    assert.equal(savedHref(entries[2]),'/discover/packs/pack-1');
  });
  test('unpublished bookmarks cannot link to private builds',()=>{
    assert.equal(savedHref(entries[3]),null);
  });
  test('saved filter URLs encode query strings and preserve page',()=>{
    assert.equal(savedUrl('trips','Burke & lake',2),'/discover/saved?savedType=trips&q=Burke+%26+lake&page=2');
  });
}

// discover trips
{
  const test = dep1.default;
  const assert = dep2.default;

  const {publicTripAuthor, publicTripDay} = dep12;

  

  test('public day whitelist excludes notes, reservations and private logistics',()=>{
    const day={date:'2026-01-01',startLocation:null,endLocation:null,distanceKm:0,elevationGainM:null,campsite:null,activities:'Walk',notes:'Secret',reservation:'123456',tripLogistics:'Private'};
    assert.equal(publicTripDay(day).distanceKm,0);
    for(const key of ['notes','reservation','tripLogistics']) assert.equal(Object.hasOwn(publicTripDay(day),key),false);
    assert.equal(publicTripAuthor({name:'Private Name',username:'secret',isProfilePublic:false}),'Community member');
    assert.equal(publicTripAuthor({name:'Public Name',username:'hiker',isProfilePublic:true}),'hiker');
  });
}

import sourceLoader from '../helpers/load-source.cjs';
dep1.default('shared map wheel handler preserves normal scrolling, zooms with Ctrl and cleans up',()=>{
  const assert=dep2.default;
  let wheel,cleanup,zoom=10,removed=false,calls=0;
  const container={clientHeight:400,addEventListener(type,handler,options){assert.equal(type,'wheel');assert.deepEqual(options,{capture:true,passive:false});wheel=handler;},removeEventListener(type,handler,capture){assert.equal(type,'wheel');assert.equal(handler,wheel);assert.equal(capture,true);removed=true;}};
  const map={getContainer:()=>container,getMinZoom:()=>9,getMaxZoom:()=>11,getZoom:()=>zoom,mouseEventToContainerPoint:()=>({x:2,y:3}),setZoomAround(point,next,options){assert.deepEqual(point,{x:2,y:3});assert.deepEqual(options,{animate:false});zoom=next;calls++;}};
  const {default:Zoom}=sourceLoader.loadSource('components/discover/CtrlWheelZoom.tsx',{
    react:{useRef:value=>({current:value}),useEffect:fn=>{cleanup=fn();}},'react-leaflet':{useMap:()=>map},'react/jsx-runtime':{jsx:(type,props)=>({type,props}),Fragment:'fragment'},
  });
  Zoom({children:'hint'});
  const event=(ctrlKey,deltaY)=>{let prevented=false,stopped=false;wheel({ctrlKey,deltaY,deltaMode:0,preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});return [prevented,stopped];};
  assert.deepEqual(event(false,100),[false,false]);assert.equal(calls,0);
  assert.deepEqual(event(true,100),[true,true]);assert.equal(zoom,9);
  event(true,100);assert.equal(calls,1);
  event(false,0);event(true,-200);assert.equal(zoom,11);
  cleanup();assert.equal(removed,true);
});
