/** Canonical reporting facade. One evaluation per immutable plan, saved route,
 * day order and Builder snapshot. Derived values are lazy and reused across views.
 * No projection is persisted, and scenario reports never mutate the baseline.
 */
import type {WaterPlanningContext} from './automatic-water';
import {projectFoodPlan,type FoodPlan,type FoodTransactionTrace} from './food-plan';
import {createConsumablesSources} from './consumables-sources';
import {normalizeConsumablesTimeline} from './unified-consumables';
import {projectUnifiedCarriedMass} from './unified-consumables-mass';
import {explainUnifiedForecast} from './unified-forecast-explain';
import {createUnifiedVisualAnalysis} from './unified-visual-analysis';
import {projectConsumableLoad} from './consumables-model';
import type {PackAnalysis} from './pack-analysis';
import type {ResupplyLedgerStop} from './resupply-ledger';
import {type StopAnchor} from './itinerary-consumables';
import {mergeItineraryLedger} from './itinerary-ledger-view';
export type ReportPack=Pick<PackAnalysis,'baseGrams'|'consumableGrams'|'lines'>;
export type ReportBalance={recorded:number|null;complete:boolean};
export type ReportDayBalances={dayId:string;start:{food:ReportBalance;water:ReportBalance;fuel:ReportBalance};end:{food:ReportBalance;water:ReportBalance;fuel:ReportBalance}};
export type ReportStop=ResupplyLedgerStop & {name?:string};
function once<T>(calculate:()=>T):()=>T {let ready=false;let value:T;return ()=>{if(!ready){value=calculate();ready=true;}return value;};}
export function createConsumablesReport<T extends ReportStop>(plan:FoodPlan,dayIds:readonly string[],route:readonly T[],pack:ReportPack,waterContext?:WaterPlanningContext){
  const sources=once(()=>createConsumablesSources(plan,dayIds,route,waterContext));
  const foodEvaluation=once(()=>{const trace:FoodTransactionTrace={entries:[],issues:[]};const food=projectFoodPlan(plan,dayIds,route,pack.baseGrams,pack.consumableGrams,sources(),trace);return {food,trace};});
  const timeline=once(()=>normalizeConsumablesTimeline(plan,dayIds,route,sources(),foodEvaluation().trace));
  const mass=once(()=>projectUnifiedCarriedMass(plan,dayIds,route,pack,sources(),{food:foodEvaluation().food,timeline:timeline()}));
  const explained=once(()=>explainUnifiedForecast(plan,mass(),timeline()));
  const visual=once(()=>createUnifiedVisualAnalysis(mass(),explained(),timeline(),route));
  const balances=once(()=>{
    const unknown=new Set<string>();
    const waterConfigured=!!plan.water;
    const byDay=new Map(timeline().days.map(d=>[d.dayId,d]));
    const fuelByDay=new Map(sources().fuel?.days.map(d=>[d.dayId,d])??[]);
    const value=(recorded:number|null,complete:boolean):ReportBalance=>({recorded,complete:recorded!==null&&complete});
    const rows:ReportDayBalances[]=foodEvaluation().food.days.map(d=>{
      const f=fuelByDay.get(d.dayId);
      const start={food:value(d.foodStartGrams,!unknown.has('food')),water:value(waterConfigured?d.waterStartLiters:null,!unknown.has('water')),fuel:value(f?.startGrams??null,!unknown.has('fuel'))};
      for(const e of byDay.get(d.dayId)?.events??[])if(e.delta===null)unknown.add(e.category);
      if(sources().waterUncertainty.has(d.dayId))unknown.add('water');
      const end={food:value(d.foodEndGrams,!unknown.has('food')&&!d.foodResupplyUncertain),water:value(waterConfigured?d.waterEndLiters:null,!unknown.has('water')),fuel:value(f?.endGrams??null,!unknown.has('fuel'))};
      return {dayId:d.dayId,start,end};
    });
    return new Map(rows.map(row=>[row.dayId,row]));
  });
  return {plan,dayIds,route,pack,waterContext,
    get sources(){return sources();},get food(){return foodEvaluation().food;},get timeline(){return timeline();},get mass(){return mass();},get explained(){return explained();},get visual(){return visual();},
    /** Recorded ledger amounts, not adequacy or confirmed water availability. */
    dayBalances(dayId:string){return balances().get(dayId);},
    /** Editable planned rows keep native IDs; calculated outcomes are read-only metadata. */
    itineraryEvents(points:readonly StopAnchor[],inherited:ReadonlyMap<string,string>){
      return mergeItineraryLedger(plan,timeline(),points,inherited);
    },
    /** Public builds intentionally omit private logistics. Explicit mass-only what-if, NOT the recorded ledger. */
    previewBuilderMass(days:number,useGrams:number,arrivalDay:number|null,arrivalGrams:number){return projectConsumableLoad(pack.consumableGrams,days,useGrams,arrivalDay,arrivalGrams);}
  };
}
export type ConsumablesReport<T extends ReportStop=ReportStop>=ReturnType<typeof createConsumablesReport<T>>;


