const {test}=require('node:test');
const assert=require('node:assert/strict');


const {loadSource}=require('../helpers/load-source.cjs');
const {getDaysUntil,formatDateRange}=loadSource('lib/trip.ts');
const start=new Date('2026-11-28T00:00:00Z');
const end=new Date('2026-11-29T00:00:00Z');
test('countdown follows the browser calendar date across local midnight',()=>{
  assert.equal(getDaysUntil(start,new Date(2026,10,27,23,59)),1);
  assert.equal(getDaysUntil(start,new Date(2026,10,28,0,0)),0);
  assert.equal(getDaysUntil(start,new Date(2026,10,29,0,0)),-1);
  assert.equal(getDaysUntil(null,new Date()),null);
});
test('date heading is deterministic and preserves UTC trip dates',()=>{
  assert.equal(formatDateRange(start,end),'Nov 28 – Nov 29, 2026');
  assert.equal(formatDateRange(new Date('2026-12-31T00:00:00Z'),new Date('2027-01-01T00:00:00Z')),'Dec 31, 2026 – Jan 1, 2027');
});
test('overview uses the same initial snapshot for SSR and hydration, then reads local date',()=>{
  let useClient=false;
  let serverSnapshotCalls=0;
  let clientSnapshotCalls=0;
  const jsx=(type,props)=>({type,props});
  const card=loadSource('components/builder/TripPlanner/TripSummaryCard.tsx',{
    react:{useSyncExternalStore:(_subscribe,client,server)=>{if(useClient){clientSnapshotCalls++;return client();}serverSnapshotCalls++;return server();}},
    'react/jsx-runtime':{jsx,jsxs:jsx},
    'lucide-react':Object.fromEntries(['AlertTriangle','CalendarDays','CloudRain','CloudSnow','CloudSun','MapPin','Pencil','Thermometer','Route'].map(n=>[n,n])),
    '@/components/settings/DisplayPreferencesProvider':{useDisplayPreferences:()=>({temperatureUnit:'celsius',distanceUnit:'km'})},
    '@/lib/trip':{formatDateRange,getNights:()=>1,getDaysUntil:()=>0},
  }).default;
  const props={build:{id:'a',destinationId:null,location:'Example Hut',locationLat:null,locationLng:null,startDate:start,endDate:end,people:2,minTemperature:null,conditions:null},issues:[]};
  const server=card(props),hydration=card(props);
  assert.deepEqual(server,hydration);
  assert.equal(serverSnapshotCalls,2);
  assert.doesNotMatch(JSON.stringify(server),/Starts today|Tomorrow/);
  useClient=true;
  assert.match(JSON.stringify(card(props)),/Starts today/);
  assert.equal(clientSnapshotCalls,1);
});

