const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadSource } = require('../helpers/load-source.cjs');
const { spiderfyOffsets, visibleInsertionIndices, STOP_MARKER_CLEARANCE, INSERT_MARKER_MIN_ZOOM, displayStops, clusterProjectedStops } = loadSource('lib/route-marker-clustering.ts');
const read = name => fs.readFileSync(path.join(__dirname, '../..', name), 'utf8');
const map = read('components/builder/TripPlanner/RouteMapInner.tsx');
const route = read('components/builder/TripPlanner/TripRoute.tsx');

test('two expanded stops appear on opposite sides with badge clearance', () => {
  const [a,b] = spiderfyOffsets(2);
  assert.ok(a[0] > 0 && b[0] < 0);
  assert.equal(a[1],0); assert.equal(Math.abs(b[1]),0);
  assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1]) >= STOP_MARKER_CLEARANCE);
});

test('all expanded markers have badge clearance for small and large clusters', () => {
  for (const n of [1,2,3,4,5,6,7,8,9,12,16,32,64,200]) {
    const offsets = spiderfyOffsets(n);
    assert.equal(offsets.length,n);
    assert.deepEqual(offsets,spiderfyOffsets(n));
    for (let i=0;i<n;i++) for(let j=0;j<i;j++) {
      assert.ok(Math.hypot(offsets[i][0]-offsets[j][0],offsets[i][1]-offsets[j][1]) >= STOP_MARKER_CLEARANCE, `${n}: ${i}, ${j}`);
    }
  }
});

test('expanded layout avoids neighboring saved markers', () => {
  const obstacles=[{x:58,y:0},{x:-58,y:0},{x:0,y:-58},{x:0,y:58},{x:0,y:0}];
  const offsets=spiderfyOffsets(12,obstacles);
  for(const [x,y] of offsets) for(const o of obstacles) assert.ok(Math.hypot(x-o.x,y-o.y)>=STOP_MARKER_CLEARANCE);
  assert.deepEqual(spiderfyOffsets(0),[]);
});

test('zoomed out: no insertion handles, including long empty legs', () => {
  assert.deepEqual(visibleInsertionIndices([{x:1000,y:1000}],[],INSERT_MARKER_MIN_ZOOM-1),[]);
});

test('zoomed in: saved, selected, expanded and shaping markers win over insertion handles', () => {
  const candidates=[{x:15,y:0},{x:100,y:0},{x:120,y:0},{x:300,y:20},{x:700,y:0},{x:1000,y:0}];
  const occupied=[{x:0,y:0},{x:300,y:0},{x:700,y:10}];
  assert.deepEqual(visibleInsertionIndices(candidates,occupied,INSERT_MARKER_MIN_ZOOM),[1,5]);
});

test('filtered insertion indices remain associated with the original route segment', () => {
  assert.match(map,/insertionIndices\.map\(index =>/);
  assert.match(map,/\{ point, next, position, afterIndex, viaIndex \} = insertions\[index\]/);
  assert.match(map,/onInsert\?\.\(afterIndex, viaIndex, position\[0\], position\[1\]\)/);
  assert.match(map,/onInsert\(i, shapingInsertIndex\(path, via, clicked\), clicked\[0\], clicked\[1\]\)/);
  assert.match(map,/zIndexOffset=\{-10000\}/);
});

test('cluster expansion uses real connector origins, preserves marker type and avoids dragging displaced pins', () => {
  assert.match(map,/spiderfyOffsets\(expanded.keys.length,/);
  assert.match(map,/positions=\{\[\[stop.lat, stop.lng\], position\]\}/);
  assert.match(map,/<StopMarker stop=\{stop\} position=\{position\} spiderfied/);
  assert.match(map,/onMove=\{undefined\} waterRefills/);
  assert.match(map,/click\(\) \{ setSpiderfied\(null\); \}/);
  assert.match(map,/expandedOffsets.map\(\(\[x, y\]\) =>/);
});

test('profile toggles refit after rendering the measured dock, without refitting on unrelated point changes', () => {
  assert.match(route,/profileOpen=\{elevationOpen\}/);
  assert.match(map,/previousProfileOpen.current === profileOpen/);
  assert.match(map,/frame = requestAnimationFrame\(\(\) => \{[\s\S]*?latestFit.current\(\)/);
  assert.match(map,/return \(\) => cancelAnimationFrame\(frame\);\s*\}, \[map, profileOpen\]\)/);
  assert.match(map,/routeFitPadding\(coveredBottom\)/);
  assert.match(map,/coords.push\(\.\.\.\(usableTrailSegment\(point, next\)\?\.geometry \?\? point.viaToNext \?\? \[\]\)\)/);
  assert.match(map,/onClick=\{fit\}/);
});

test('routing menu has matched labels, no decorative route icon, and a selection check', () => {
  const menu=route.slice(route.indexOf('id="route-editing-more-menu"'),route.indexOf('{followTrails && routingMessage'));
  assert.match(menu,/<span>Follow trails<\/span>/);
  assert.match(menu,/<span>Straight lines<\/span>/);
  assert.doesNotMatch(menu,/<Route\b/);
  assert.equal((menu.match(/text-sm font-medium/g)||[]).length,2);
  assert.equal((menu.match(/<Check\b/g)||[]).length,2);
});

test('overnight handoff and resource distinctions survive visual clustering', () => {
  const point=(id,dayId,kind)=>({id,dayId,kind,name:'Shared Camp',lat:49,lng:-123,elevationM:null});
  assert.equal(displayStops([point('a','1','camp'),point('b','2','camp')]).length,1);
  assert.equal(displayStops([point('a','1','camp'),point('b','2','water')]).length,2);
  assert.deepEqual(clusterProjectedStops([{key:'a',x:0,y:0},{key:'b',x:35,y:0}],48)[0].keys,['a','b']);
});
