import test from 'node:test';
import assert from 'node:assert/strict';
import {validateFuelPlan,projectFuelPlan} from '../lib/fuel-system.ts';
import {projectFuelMeals,scheduleMealFuel} from '../lib/fuel-meals.ts';
import {projectFuelOutlook} from '../lib/fuel-forecast.ts';
import {pruneFuelPlanDays,remapFuelPlanDays} from '../lib/fuel-lifecycle.ts';
import {validateFoodPlan,emptyFoodPlan} from '../lib/food-plan.ts';

const days=['d1','d2'];
const stove=()=>({id:'st',name:'Test stove',compatibleFuelTypes:[],gramsPerLiter:10,
 gramsPerSimmerMinute:0.8,extraGramsPerSnowMeltLiter:3});
const supply=(starting=100)=>({id:'a',name:'Can',fuelType:'isobutane-mix',containerType:'canister',
 capacityGrams:230,startingGrams:starting,tareGrams:90,countContainerInPack:true});
const food=()=>{const p=emptyFoodPlan();p.mealEvents=[{id:'m',dayId:'d1',slot:'dinner',label:'Soup',notes:'',audience:'group',serves:2,
 heated:true,requirements:['stove'],scenarioId:'default'}];return p;};
const fuel=()=>({mode:'supplies',version:1,supplies:[supply()],days:[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0}],
 reserveGrams:0,countContentsInPack:true,stoves:[stove()],mealBudgets:[{mealEventId:'m',stoveId:'st',heatedLiters:1,simmerMinutes:5,snowMeltLiters:2}],
 events:[{id:'e',kind:'consume',dayId:'d1',order:10,supplyId:'a',grams:5,mealEventId:'m',stoveId:'st'}],
 forecastSettings:{uncertaintyPercent:20,days:[{dayId:'d1',environmentalAdjustmentPercent:25,ambientC:-10,elevationMeters:2200,windExposure:'exposed'}]}});
const row=(f=fuel())=>projectFuelMeals(food(),f,days).rows[0];

test('schema preserves v121 plans and optional forecast settings stay absent',()=>{
 const f=fuel();delete f.forecastSettings;delete f.stoves[0].gramsPerSimmerMinute;delete f.stoves[0].extraGramsPerSnowMeltLiter;
 delete f.mealBudgets[0].simmerMinutes;delete f.mealBudgets[0].snowMeltLiters;
 assert.deepEqual(validateFuelPlan(f,days),f);
});
test('new forecast settings and activity rates survive Food Plan validation',()=>{
 const f=food();f.fuelPlan=fuel();assert.deepEqual(validateFoodPlan(f,days,[]).fuelPlan,f.fuelPlan);
});
test('heated, simmer and snow-melt components sum before the manual day adjustment',()=>{
 const r=row();assert.equal(r.baseEstimatedGrams,20);assert.equal(r.estimatedGrams,25);
 assert.equal(r.estimatedMinGrams,20);assert.equal(r.estimatedMaxGrams,30);
 assert.equal(r.scheduledGrams,5);assert.equal(r.missingGrams,20);
});
test('unknown simmer rate prevents a partial misleading estimate',()=>{
 const f=fuel();f.stoves[0].gramsPerSimmerMinute=null;
 const r=row(f);assert.equal(r.estimatedGrams,null);assert.match(r.warnings.join(' '),/Simmering requires/);
});
test('unknown incremental snow-melting rate does not silently become zero',()=>{
 const f=fuel();delete f.stoves[0].extraGramsPerSnowMeltLiter;
 assert.equal(row(f).estimatedGrams,null);
 assert.match(row(f).warnings.join(' '),/Snow melting requires/);
});
test('manual estimate overrides both stove rates and environmental adjustment',()=>{
 const f=fuel();f.mealBudgets[0].manualGrams=12;
 const r=row(f);assert.equal(r.baseEstimatedGrams,12);assert.equal(r.estimatedGrams,12);
 assert.equal(r.estimatedMinGrams,9.6);assert.equal(r.estimatedMaxGrams,14.4);
 assert.match(r.warnings.join(' '),/Manual fuel estimate overrides/);
});
test('environmental observations alone never change stove performance',()=>{
 const f=fuel();delete f.forecastSettings.days[0].environmentalAdjustmentPercent;
 assert.equal(row(f).estimatedGrams,20);
 f.forecastSettings.days[0].ambientC=-30;f.forecastSettings.days[0].elevationMeters=5000;
 assert.equal(row(f).estimatedGrams,20);
});
test('unset uncertainty never yields fake zero-width confidence interval',()=>{
 const f=fuel();f.forecastSettings.uncertaintyPercent=null;
 assert.equal(row(f).estimatedGrams,25);assert.equal(row(f).estimatedMinGrams,null);assert.equal(row(f).estimatedMaxGrams,null);
 assert.equal(projectFuelOutlook(food(),f,days).days[0].projectedEndWorstCaseGrams,null);
});
test('daily uncertainty override applies to its day, global default remains unchanged',()=>{
 const f=fuel();f.forecastSettings.days[0].uncertaintyPercent=50;
 assert.equal(row(f).estimatedMinGrams,12.5);assert.equal(row(f).estimatedMaxGrams,37.5);
 assert.equal(f.forecastSettings.uncertaintyPercent,20);
});
test('forecast replay has bounded totals and does not change authoritative ledger',()=>{
 const f=fuel(),snapshot=structuredClone(f);
 const output=projectFuelOutlook(food(),f,days);
 assert.deepEqual(f,snapshot);
 assert.equal(output.days[0].endGrams,95);
 assert.equal(output.days[0].unallocatedGrams,20);
 assert.equal(output.days[0].projectedEndBestCaseGrams,80); // 95 minus (20 - 5)
 assert.equal(output.days[0].projectedEndWorstCaseGrams,70); // 95 minus (30 - 5)
 assert.equal(output.days[1].projectedEndWorstCaseGrams,70);
 assert.equal(projectFuelPlan(f,days).days[1].endGrams,95);
});
test('forecast recognizes reserves and shortages under high demand',()=>{
 const f=fuel();f.supplies=[supply(22)];f.reserveGrams=12;
 const output=projectFuelOutlook(food(),f,days).days[0];
 assert.equal(output.endGrams,17);assert.equal(output.projectedEndWorstCaseGrams,0);
 assert.equal(output.projectedReserveGapWorstCaseGrams,12);
 assert.equal(output.projectedShortfallWorstCaseGrams,8);
 assert.match(output.warnings.join(' '),/cannot be fully met/);
});
test('forecast never double-counts a day with a manual daily total',()=>{
 const f=fuel();f.events=[];f.days=[{dayId:'d1',gramsUsed:5},{dayId:'d2',gramsUsed:0}];
 const result=projectFuelOutlook(food(),f,days);
 assert.equal(result.days[0].endGrams,95);
 assert.equal(result.days[0].projectedEndWorstCaseGrams,null);
 assert.match(result.days[0].warnings.join(' '),/may already include/);
});
test('unknown manual daily consumption blocks all subsequent bounded forecasts',()=>{
 const f=fuel();f.events=[];f.days=[{dayId:'d1',gramsUsed:null},{dayId:'d2',gramsUsed:0}];
 const result=projectFuelOutlook(food(),f,days);
 assert.equal(result.days[0].projectedEndBestCaseGrams,null);
 assert.equal(result.days[1].projectedEndBestCaseGrams,null);
});
test('unknown event amount prevents a confidently exact remainder',()=>{
 const f=fuel();f.events[0].grams=null;
 const result=projectFuelOutlook(food(),f,days);
 assert.equal(result.days[0].endGrams,null);
 assert.equal(result.days[0].projectedEndWorstCaseGrams,null);
});
test('missing container tare makes carried-mass result unknown, not zero',()=>{
 const f=fuel();f.supplies[0].tareGrams=null;
 const result=projectFuelOutlook(food(),f,days);
 assert.equal(result.days[0].fuelCarriedEndGrams,null);
 assert.equal(result.days[0].peakFuelCarriedGrams,null);
 assert.equal(result.days[0].endGrams,95);
});
test('daily-use only known plan reports a useful peak after morning resupply',()=>{
 const f=fuel();f.events=[];f.mealBudgets=[];f.days=[{dayId:'d1',gramsUsed:15},{dayId:'d2',gramsUsed:0}];
 const original=projectFuelPlan(f,days);
 assert.equal(original.days[0].peakCarriedFuelMassGrams,190);
 assert.equal(projectFuelOutlook(food(),f,days).days[0].peakFuelCarriedGrams,190);
});
test('forecast settings are pruned and remapped when trip days change',()=>{
 const f=fuel();f.forecastSettings.days.push({dayId:'d2',environmentalAdjustmentPercent:10});
 const pruned=pruneFuelPlanDays(f,new Set(['d1']),new Set());
 assert.deepEqual(pruned.forecastSettings.days.map(d=>d.dayId),['d2']);
 const remapped=remapFuelPlanDays(pruned,new Map([['d2','new-day']]));
 assert.deepEqual(remapped.forecastSettings.days.map(d=>d.dayId),['new-day']);
 assert.equal(remapped.forecastSettings.uncertaintyPercent,20);
});
test('strict input validation rejects unsafe ranges and duplicate/day-stale records',()=>{
 const f=fuel();const wrong=[
  {...f,forecastSettings:{...f.forecastSettings,uncertaintyPercent:101}},
  {...f,forecastSettings:{...f.forecastSettings,uncertaintyPercent:-1}},
  {...f,forecastSettings:{...f.forecastSettings,days:[{dayId:'d1',environmentalAdjustmentPercent:301}]}},
  {...f,forecastSettings:{...f.forecastSettings,days:[{dayId:'d1',ambientC:-100}]}},
  {...f,forecastSettings:{...f.forecastSettings,days:[{dayId:'d1'},{dayId:'d1'}]}},
  {...f,forecastSettings:{...f.forecastSettings,days:[{dayId:'missing'}]}},
  {...f,stoves:[{...stove(),gramsPerSimmerMinute:-1}]},
  {...f,stoves:[{...stove(),extraGramsPerSnowMeltLiter:10001}]},
  {...f,mealBudgets:[{...f.mealBudgets[0],simmerMinutes:Infinity}]},
  {...f,mealBudgets:[{...f.mealBudgets[0],snowMeltLiters:-1}]},
 ];
 for(const bad of wrong)assert.throws(()=>validateFuelPlan(bad,days),/Invalid|Duplicate/);
});
test('zero uncertainty and zero activity are valid explicit values',()=>{
 const f=fuel();f.forecastSettings.uncertaintyPercent=0;
 f.mealBudgets[0]={mealEventId:'m',stoveId:'st',heatedLiters:0,simmerMinutes:0,snowMeltLiters:0};
 const r=row(f);assert.equal(r.estimatedGrams,0);assert.equal(r.estimatedMinGrams,0);
 assert.equal(r.missingGrams,0);
});

test('mid-day arrival of unknown fuel never reports an exact peak carried mass',()=>{
 const f=fuel();f.supplies.push({id:'later',name:'Mystery canister',fuelType:'other',containerType:'canister',capacityGrams:null,startingGrams:null,tareGrams:80,countContainerInPack:true,arrivalEventId:'r'});
 f.events.push({id:'r',kind:'resupply',dayId:'d1',order:20,supplyId:'later'});
 const summary=projectFuelOutlook(food(),f,days);
 assert.equal(summary.days[0].peakFuelCarriedGrams,null);
 assert.equal(summary.days[0].endGrams,null);
});

