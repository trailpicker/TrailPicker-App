const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {loadSource}=require('../helpers/load-source.cjs');
const {tripNotesText}=loadSource('lib/trip-planner.ts');
const {exportLogisticsCsv,printableTripHtml}=loadSource('lib/trip-resources-export.ts');
test('trip notes omit empty prompts and retain existing access details',()=>{
 assert.equal(tripNotesText({}), '');
 assert.equal(tripNotesText({notes:'  Plain note  ',parking:' ',transportation:''}),'  Plain note  ');
 assert.equal(tripNotesText({notes:'Plain note',emergencyContact:'Contact',emergencyPlan:'Plan',transportation:'Bus',parking:'Lot'}),'Plain note\n\nContact\n\nPlan\n\nTransportation: Bus\n\nParking & trailhead access: Lot');
});
test('access notes are private in every export, even before the first notes save',()=>{
 const data={name:'Test',days:[],points:[],logistics:{notes:'PRIVATE-NOTES',transportation:'PRIVATE-BUS',parking:'PRIVATE-LOT',emergencyPlan:'PRIVATE-PLAN'},bookings:[],packLines:[]};
 for(const output of [exportLogisticsCsv(data,false),printableTripHtml(data,false)])assert.doesNotMatch(output,/PRIVATE-(NOTES|BUS|LOT|PLAN)/);
 for(const output of [exportLogisticsCsv(data,true),printableTripHtml(data,true)])for(const text of ['PRIVATE-NOTES','PRIVATE-BUS','PRIVATE-LOT','PRIVATE-PLAN'])assert.ok(output.includes(text));
 assert.match(printableTripHtml(data,true),/<h2>Trip information<\/h2>/);
});
test('main planner has no standalone logistics section or navigation link',()=>{
 const source=fs.readFileSync('components/builder/TripPlanner/TripPlanner.tsx','utf8');assert.doesNotMatch(source,/TripLogistics|Getting there|"logistics"/);assert.match(source,/tripLogistics=\{build.tripLogistics\}/);assert.ok(source.indexOf('<TripSummaryCard')<source.indexOf('<TripPlanningWorkspace'));
 const info=fs.readFileSync('components/builder/TripPlanner/TripInformation.tsx','utf8');assert.match(info,/tripNotesText\(value\)/);assert.match(info,/<BookingList\/>/);
});

