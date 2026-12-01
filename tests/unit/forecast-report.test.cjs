const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadSource}=require('../helpers/load-source.cjs');
const {createConsumablesReport}=loadSource('lib/consumables-report.ts');
const pack={baseGrams:1000,consumableGrams:0,lines:[]};
const days=['d1','d2'];
function fixture(){return {foods:[{id:'f',name:'Food',unitType:'item',startingUnits:2,gramsPerUnit:100,countInPack:true}],mealEvents:[],meals:[],water:{startingLiters:1,countInPack:true,reserveLiters:0,containers:[{id:'b',name:'Bottle',kind:'clean',capacityL:2,startingLiters:1}],events:[{id:'drink',dayId:'d1',position:1,kind:'consume',containerId:'b',liters:.25}]}};}
test('independent saved plan snapshots do not share computed balances or mutate records',()=>{
 const a=fixture(),before=structuredClone(a),b=structuredClone(a);b.water.events[0].liters=.5;
 const first=createConsumablesReport(a,days,[],pack),second=createConsumablesReport(b,days,[],pack);
 assert.equal(first.sources.water.days[0].endLiters,.75);assert.equal(second.sources.water.days[0].endLiters,.5);
 assert.notStrictEqual(first.sources,second.sources);assert.strictEqual(first.sources,first.sources);assert.deepEqual(a,before);
});
test('report day order and opening balances follow the supplied itinerary',()=>{
 const report=createConsumablesReport(fixture(),days,[],pack);
 assert.equal(report.dayBalances('d1').end.water.recorded,.75);assert.equal(report.dayBalances('d2').start.water.recorded,.75);
 assert.deepEqual(report.food.days.map(d=>d.dayId),days);assert.strictEqual(report.timeline,report.timeline);
});
