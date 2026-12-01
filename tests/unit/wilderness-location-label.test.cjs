const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {wildernessLocationLabel: label}=loadSource('lib/wilderness-location-label.ts');
const legacy='Kees and Claire Hut, Russet Lake Trail, Area C (Pemberton Valley/Mount Currie/D\'Arcy), Squamish-Lillooet Regional District, British Columbia, Canada';
test('legacy wilderness address retains feature and province',()=>assert.equal(label(legacy),'Kees and Claire Hut, British Columbia'));
test('park is preferred when actually present in the original address',()=>assert.equal(label('Russet Lake, Garibaldi Provincial Park, Squamish-Lillooet Regional District, British Columbia, Canada'),'Russet Lake, Garibaldi Provincial Park'));
test('catalog destinations bypass formatting',()=>{assert.equal(label(legacy,'catalog-id'),legacy);assert.equal(label('Berg Lake Campground, Mount Robson Park'),'Berg Lake Campground, Mount Robson Park');});
test('short and ambiguous manual names are preserved',()=>{for(const s of ['', 'My wilderness camp','Camp, north ridge','Camp, ridge, near lake','Pinned location'])assert.equal(label(s),s);});
test('administrative-only pin uses neutral label rather than invented feature',()=>assert.equal(label('Area C, Squamish-Lillooet Regional District, British Columbia, Canada'),'Pinned location, British Columbia'));
test('province fallback and duplicate park prevention',()=>{assert.equal(label('Jasper National Park, Alberta, Canada'),'Jasper National Park, Alberta');assert.equal(label('Garibaldi Provincial Park, Garibaldi Provincial Park, British Columbia, Canada'),'Garibaldi Provincial Park');});
test('international administrative address keeps named feature and country',()=>assert.equal(label('Example Hut, Example County, United States'),'Example Hut, United States'));
test('presentation integration keeps raw picker values and catalog identity',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const read=f=>fs.readFileSync(path.resolve(__dirname,'../..',f),'utf8');
  const picker=read('components/build/LocationPicker.tsx');
  assert.match(picker,/setPlaceName\(s\.display_name\)/);
  assert.match(picker,/setPlaceName\(data\.display_name\)/);
  assert.match(picker,/name=\{nameField\} value=\{placeName\}/);
  assert.match(picker,/setQuery\(wildernessLocationLabel\(s\.display_name\)\)/);
  for(const f of ['components/build/CreateTripDetails.tsx','components/builder/TripPlanner/TripEditForm.tsx']){
    const source=read(f);assert.match(source,/wildernessLocationLabel\(destination\.name, destination\.id\)/);assert.match(source,/name="location"\s+value=\{destination\.name\}/);
  }
  assert.match(read('components/builder/TripPlanner/TripSummaryCard.tsx'),/wildernessLocationLabel\(build\.location, build\.destinationId\)/);
});
