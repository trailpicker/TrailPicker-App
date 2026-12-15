"use client";

import {createPortal} from "react-dom";
import {useWorkspace} from "./workspace/WorkspaceContext";
import { useCallback, useMemo, useState } from "react";
import {
  Check, Save,
  LockKeyhole,
} from "lucide-react";

import { type PlannerBuild } from "@/lib/trip-planner";
import { type PackAnalysis } from "@/lib/pack-analysis";
import {CONSUMABLE_MODE_REQUEST,type ResourceFilter} from "@/lib/itinerary-consumables";
import WaterSystemSection from "@/components/builder/WaterSystemSection";
import FuelPlanningSection from "@/components/builder/FuelPlanningSection";
import UnifiedCarriedWeight from "@/components/builder/UnifiedCarriedWeight";

import UnifiedInventory from "@/components/builder/UnifiedInventory";
import {inventoryRows,addInventoryRecord,stepInventoryFood,setInventoryFoodQuantity,removeInventoryRecord,type InventoryRow,type InventoryTarget,type InventoryKind} from "@/lib/inventory-workspace";
import type {WaterPlan} from "@/lib/water-system";
import {createConsumablesReport} from "@/lib/consumables-report";
import FoodInventorySection from "@/components/builder/FoodInventorySection";
import {useTripFoodDraft} from "@/components/builder/TripFoodDraft";
import { useDisplayPreferences } from "@/components/settings/DisplayPreferencesProvider";
import { weightText } from "@/lib/user-preferences";

import {
  type FoodPlan,
} from "@/lib/food-plan";

const defaultWater = { startingLiters:0, countInPack:true, reserveLiters:0, containers:[], events:[] };


export default function FoodConsumablesPlanner({ pack, trip }: { pack: PackAnalysis; trip: PlannerBuild }) {
  const workspace=useWorkspace();
  const { weightUnit } = useDisplayPreferences();
  const format = (grams: number) => weightText(Math.max(0, grams), weightUnit);
  const {plan,report,dirty,saving,status,updatePlan,save}=useTripFoodDraft();
  const [inventoryTarget,setInventoryTarget]=useState<InventoryTarget|null>(null);
  const [inventoryNotice,setInventoryNotice]=useState("");
  const [editorDraft,setEditorDraft]=useState<{base:FoodPlan; value:FoodPlan; isNew:boolean}|null>(null);
  const [editorError,setEditorError]=useState("");
  const openChronology=(filter:ResourceFilter)=>window.dispatchEvent(new CustomEvent(CONSUMABLE_MODE_REQUEST,{detail:{buildId:trip.id,filter}}));

  const days = useMemo(() => [...trip.days].sort((a, b) => +new Date(a.date) - +new Date(b.date)), [trip.days]);
  const dayIds = report.dayIds;
  const route = report.route;
  const {fuel:fuelReport}=report.sources;
  const forecast=report.food;
  const water:WaterPlan = plan.water ?? defaultWater;
  const rows=inventoryRows(plan,pack.lines,dayIds,format,forecast).filter(row=>row.kind!=='stove');
  const foodCount = plan.foods.length;
  const fuelCount = plan.fuelPlan?.supplies.length ?? 0;
  const inventorySummary = [
    {label:'Food',value:forecast.missingFoodWeights&&!forecast.startingFoodKnownGrams?'Unknown':format(forecast.startingFoodKnownGrams)+(forecast.missingFoodWeights?' + ?':''),detail:`${foodCount} ${foodCount===1?'item':'items'}${forecast.missingFoodWeights?' · Weight missing':''}`},
    {label:'Water',value:`${Number(water.startingLiters.toFixed(3))} L`,detail:`${Number(water.containers.reduce((sum,c)=>sum+c.capacityL,0).toFixed(3))} L capacity`},
    {label:'Fuel',value:fuelReport?.hasUnknownStartingFuel&&!fuelReport.initialKnownGrams?'Unknown':format(fuelReport?.initialKnownGrams??0)+(fuelReport?.hasUnknownStartingFuel?' + ?':''),detail:`${fuelCount} ${fuelCount===1?'supply':'supplies'}${fuelReport?.hasUnknownStartingFuel?' · Amount missing':''}`},
  ];
  // The food editor stays mounted inside the closed dialog for global import/export.
  const revealImport=useCallback(()=>{setEditorDraft(null);setEditorError('');setInventoryTarget({kind:'food-import'});},[]);
  const editTarget=(target:InventoryTarget|null)=>{
    setInventoryNotice('');setEditorError('');setInventoryTarget(target);
    setEditorDraft(target&&'id' in target?{base:plan,value:plan,isNew:false}:null);
  };
  const editorPlan=editorDraft?.value??plan;
  const changeEditorPlan=(next:FoodPlan)=>{
    if(editorDraft){setEditorDraft(current=>current?{...current,value:next}:current);setEditorError('');}
    else updatePlan(next);
  };
  const applyEditor=()=>{
    if(!editorDraft)return;
    if(JSON.stringify(plan)!==JSON.stringify(editorDraft.base)){
      setEditorError('The trip plan changed while this editor was open. Close and reopen it before applying changes.');return;
    }
    try{if(JSON.stringify(editorDraft.value)!==JSON.stringify(editorDraft.base))updatePlan(editorDraft.value);editTarget(null);}
    catch(error){setEditorError(error instanceof Error?error.message:'Unable to apply changes.');}
  };
  const addInventoryItem=(kind:InventoryKind)=>{
    if(kind==='food'){editTarget({kind:'food-add'});return;}
    const id=crypto.randomUUID();
    const next=addInventoryRecord(plan,kind,id);
    if(!next){setInventoryNotice('This inventory has reached its item limit.');return;}
    setInventoryNotice('');setEditorError('');
    setEditorDraft({base:plan,value:next,isNew:true});setInventoryTarget({kind,id});
  };
  const changeFoodQuantity=(id:string,direction:number)=>updatePlan(stepInventoryFood(plan,id,direction));
  const removeItem=(row:InventoryRow)=>{
    if(row.removeBlocked){setInventoryNotice(row.removeBlocked);return;}
    if(!window.confirm(row.kind==='food'?`Archive ${row.name}? Linked meal assignments and packaging records move to Recently removed; linked resupply lines are removed.`:`Remove ${row.name} from Inventory? Any directly linked fuel planning references will be cleared. Builder gear is unchanged.`))return;
    try{updatePlan(removeInventoryRecord(plan,pack.lines,row.kind,row.id,new Date().toISOString()));
      if(inventoryTarget&&'id' in inventoryTarget&&inventoryTarget.id===row.id&&inventoryTarget.kind===row.kind)editTarget(null);
      setInventoryNotice(row.kind==='food'?'Food archived. Restore from Food → Recently removed.':'Item removed.');
    }catch(error){setInventoryNotice(error instanceof Error?error.message:'Unable to remove item.');}
  };
  const foodTarget=inventoryTarget?.kind.startsWith('food')??false;
  const waterTarget=inventoryTarget?.kind==='container'||inventoryTarget?.kind==='treatment'||inventoryTarget?.kind==='filter';
  const fuelTarget=inventoryTarget?.kind==='fuel';
  const updateWater = (next: NonNullable<FoodPlan['water']>) => changeEditorPlan({...editorPlan,water:next});
  // Use the normal report pipeline for draft previews, including automatic and meal water.
  const editorReport=useMemo(()=>editorDraft?createConsumablesReport(editorDraft.value,dayIds,route,pack,report.waterContext):report,[editorDraft,pack,dayIds,route,report]);

  const carriedWeight = <div className="mt-8 space-y-5">
        <section id="carried-weight" className="min-w-0 space-y-4" aria-labelledby="consumable-analysis-heading">
          <h3 id="consumable-analysis-heading" className="text-lg font-bold text-gray-950">Carried weight</h3>

          <UnifiedCarriedWeight report={report} onInspectEvents={()=>openChronology("all")} />


        </section>
      </div>;

  return (
    <section aria-labelledby="food-consumables-heading" className="min-w-0 scroll-mt-20 border-b border-gray-200 pb-6 text-gray-800">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="food-consumables-heading" className="text-xl font-bold text-gray-950">Food & consumables</h2>
          <p className="mt-1 text-sm text-gray-500">Prepare supplies and meals; see how they change across the trip.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-gray-500">
          {dirty ? (
            <button type="button" onClick={save} disabled={saving}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-green-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:opacity-50">
              <Save className="h-3.5 w-3.5" aria-hidden="true" /> {saving ? "Saving…" : "Save changes"}
            </button>
          ) : <span className="inline-flex items-center gap-1.5"><Check aria-hidden="true" className="h-3.5 w-3.5 text-green-700" /> Saved</span>}
          <span className="inline-flex items-center gap-1.5"><LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" /> Private when sharing</span>
        </div>
      </header>
      {status && <p role="status" className="mb-4 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">{status}</p>}

      <section aria-label="Inventory" className="min-w-0">
              <UnifiedInventory active={true} rows={rows} target={inventoryTarget} onTarget={editTarget} onAdd={addInventoryItem} summary={inventorySummary} archiveCount={plan.foodTrash?.length??0} onFoodQuantity={changeFoodQuantity} onSetFoodQuantity={(id,value)=>updatePlan(setInventoryFoodQuantity(plan,id,value))} formatWeight={format} onRemove={removeItem} notice={inventoryNotice} editorNew={editorDraft?.isNew} onApplyEditor={editorDraft?applyEditor:undefined} editorError={editorError}>
              {/* The food editor remains mounted for global import/export and archive recovery. */}
              <div hidden={!foodTarget} className="min-w-0 space-y-5">
                <FoodInventorySection buildId={trip.id} plan={editorPlan} exportFoods={plan.foods} onChange={changeEditorPlan} forecast={editorReport.food} days={days} format={format} inventoryTarget={inventoryTarget} onClose={()=>editTarget(null)} onRevealImport={revealImport} onFocusFood={editorDraft?id=>setInventoryTarget({kind:"food",id}):undefined}/>
              </div>
              <div hidden={!waterTarget} className="min-w-0 space-y-3">
                <WaterSystemSection projection={editorReport.sources.water} inventoryTarget={inventoryTarget} water={editorPlan.water??defaultWater} onChange={updateWater} days={days} points={route} gear={pack.lines}/>
              </div>
              <div hidden={!fuelTarget} className="min-w-0 space-y-3">
                {editorPlan.fuelPlan&&<FuelPlanningSection inventoryTarget={inventoryTarget} fuel={editorPlan.fuelPlan} projectedFuel={editorReport.sources.linked.fuel} days={days} gear={pack.lines} onChange={fuelPlan=>changeEditorPlan({...editorPlan,fuelPlan})}/>}
              </div>
              </UnifiedInventory>
      </section>

      {!workspace ? carriedWeight : workspace.analysisHost ? createPortal(carriedWeight,workspace.analysisHost) : null}
    </section>
  );
}





