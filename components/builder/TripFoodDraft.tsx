"use client";
import {createContext,useContext,useEffect,useMemo,useState,useCallback,useRef,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {saveTripFoodPlan} from '@/lib/tracked-build-actions';
import {markBuildDirty,clearBuildDirty,failBuildSave,isBuildReplacement} from '@/lib/build-save-status';
import {readFoodPlan,type FoodPlan} from '@/lib/food-plan';
import {pruneResupplyParticipants} from '@/lib/resupply-logistics';
import {reconcileFuelBuilder} from '@/lib/fuel-builder-links';
import type {PackLine} from '@/lib/pack-analysis';
import {readWaypoints,type PlannerBuild,type Waypoint} from '@/lib/trip-planner';
import {createConsumablesReport,type ConsumablesReport,type ReportPack} from '@/lib/consumables-report';
import type {WaterPlan} from '@/lib/water-system';
import {reconcileResupplyRoute} from '@/lib/resupply-edit';
import {reconcileWaterRoute} from '@/lib/water-itinerary';
type RouteCommit={water?:WaterPlan;resupplyReconciled?:true;resupplyPlan?:FoodPlan['resupplyPlan'];fuelPlan?:FoodPlan['fuelPlan'];points:Waypoint[];dayIds:string[];redirects:Record<string,string>;editToken?:string;foodEditToken?:string};
const Context=createContext<{plan:FoodPlan;report:ConsumablesReport<Waypoint>;dirty:boolean;saving:boolean;status:string;updatePlan:(next:FoodPlan|((current:FoodPlan)=>FoodPlan),autosave?:boolean)=>void;save:()=>Promise<void>;commitEventPlan:(change:(current:FoodPlan)=>FoodPlan)=>Promise<void>;runRouteSave:(commit:(foodToken?:string)=>Promise<RouteCommit>,detachIds:readonly string[])=>Promise<RouteCommit>}|null>(null);
export function useTripFoodDraft(){const value=useContext(Context);if(!value)throw Error('Missing trip food draft');return value;}
export function TripFoodDraftProvider({trip,children,gear,pack}:{trip:PlannerBuild;children:ReactNode;gear?:readonly PackLine[];pack:ReportPack}){
 const router=useRouter();
 const signature=JSON.stringify(trip.tripLogistics??null);
 // Saved route is the analytical input. Unsaved route drags are presentation only.
 const routeSignature=JSON.stringify(trip.routeWaypoints??null);
 const serverRoute=useMemo(()=>readWaypoints(trip.routeWaypoints),[trip.routeWaypoints]);
 const dayIds=useMemo(()=>[...trip.days].sort((a,b)=>+new Date(a.date)-+new Date(b.date)).map(d=>d.id),[trip.days]);
 const daySignature=JSON.stringify(dayIds);
 const [routeOverride,setRouteOverride]=useState<{base:string;days:string;points:Waypoint[]}|null>(null);
 const reportRoute=routeOverride?.base===routeSignature&&routeOverride.days===daySignature?routeOverride.points:serverRoute;
 if(routeOverride&&(routeOverride.base!==routeSignature||routeOverride.days!==daySignature))setRouteOverride(null);
 const [plan,setPlanState]=useState(()=>readFoodPlan(trip.tripLogistics));
 const [dirty,setDirty]=useState(false),[saving,setSaving]=useState(false),[status,setStatus]=useState('');
 const revision=useRef(0), savingRef=useRef(false), routeSavingRef=useRef(false), eventSavingRef=useRef(false);
 const latestPlan=useRef(plan), dirtyRef=useRef(false), autoRequested=useRef(false);
 const foodEditToken=useRef(trip.editTokens?.food), replaced=useRef(false);
 const generation=useRef(0), timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const saveStatusKey="logistics:food";
 const clearTimer=useCallback(()=>{if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}},[]);
 useEffect(()=>{
   if(!replaced.current&&!dirtyRef.current&&!savingRef.current&&!routeSavingRef.current){const next=readFoodPlan(JSON.parse(signature));foodEditToken.current=trip.editTokens?.food;latestPlan.current=next;setPlanState(next);}
 },[signature,trip.editTokens?.food]);
 useEffect(()=>{const replace=(event:Event)=>{
   if(!isBuildReplacement(event,trip.id,trip.draftEpoch))return;
   clearTimer();generation.current++;replaced.current=true;autoRequested.current=false;dirtyRef.current=false;setRouteOverride(null);
   setDirty(false);setStatus('');clearBuildDirty(trip.id,saveStatusKey);
 };window.addEventListener('trailpicker:build-replaced',replace);return()=>window.removeEventListener('trailpicker:build-replaced',replace);},[trip.id,trip.draftEpoch,clearTimer]);
 const save=useCallback(async function saveLatest(){
   if(replaced.current||!dirtyRef.current||savingRef.current||routeSavingRef.current)return;
   clearTimer();savingRef.current=true;setSaving(true);setStatus('');
   let refresh=false;
   try {
     // One serialized writer for manual consumables saves and itinerary autosaves.
     // A newer meal edit during a request must not be lost or marked saved early.
     do {
       autoRequested.current=false;
       const savedRevision=revision.current, savedGeneration=generation.current;
       const snapshot=latestPlan.current;
       const form=new FormData();
       form.set("buildId",trip.id);form.set("foodPlan",JSON.stringify(snapshot));
       if(foodEditToken.current)form.set("expectedEditToken",foodEditToken.current);
       try {
         const result=await saveTripFoodPlan(form);
         if(generation.current!==savedGeneration)break;
         if(result?.editToken)foodEditToken.current=result.editToken;
         if(result?.plan&&revision.current===savedRevision){latestPlan.current=result.plan;setPlanState(result.plan);}
       } catch(error) {
         if(generation.current!==savedGeneration)break;
         autoRequested.current=false; // Never automatically rebase/retry a conflicting full-plan save.
         const message=error instanceof Error?error.message:"Could not save your plan. Unsaved changes are still here.";
         setStatus(message);failBuildSave(trip.id,saveStatusKey,message);break;
       }
       if(generation.current!==savedGeneration)break;
       refresh=true;
       if(revision.current===savedRevision){
         dirtyRef.current=false;setDirty(false);clearBuildDirty(trip.id,saveStatusKey);setStatus('');
       }else{
         markBuildDirty(trip.id,saveStatusKey,"Changes waiting to save…");
       }
     }while(autoRequested.current&&dirtyRef.current);
   }finally{
     savingRef.current=false;setSaving(false);
     if(refresh&&!replaced.current)router.refresh();
     if(!replaced.current&&autoRequested.current&&dirtyRef.current){
       clearTimer();timer.current=setTimeout(()=>{timer.current=null;void saveLatest();},450);
     }
   }
 },[trip.id,router,clearTimer]);
 // The provider stays mounted when the meal dialog closes. Flush pending
 // itinerary edits if the entire planner is navigated away from instead.
 const flushRef=useRef(save);
 useEffect(()=>{flushRef.current=save;},[save]);
 useEffect(()=>()=>{
   clearTimer();if(autoRequested.current&&dirtyRef.current)void flushRef.current();
 },[clearTimer]);
 const normalizePlan=useCallback((incoming:FoodPlan)=>{
    // Participant removal must not strand water allocations on deleted roster IDs.
    let next = gear ? reconcileFuelBuilder(incoming,gear) : incoming;
    if (next.water?.events) {
      const people = new Set((next.mealParticipants ?? []).map(p => p.id));
      next = {...next, water: {...next.water, events: next.water.events.map(event => {
        if (!event.participantId || people.has(event.participantId)) return event;
        const { participantId: _removed, ...shared } = event;
        void _removed;
        return shared;
      })}};
    }
    if(next.fuelPlan){
      const people=new Set((next.mealParticipants??[]).map(p=>p.id));
      const mealIds=new Set((next.mealEvents??[]).map(m=>m.id));
      next={...next,fuelPlan:{...next.fuelPlan,
        ...(next.fuelPlan.mealBudgets?{mealBudgets:next.fuelPlan.mealBudgets.filter(b=>mealIds.has(b.mealEventId))}:{}),
        supplies:next.fuelPlan.supplies.map(s=>s.participantId&&!people.has(s.participantId)?{...s,participantId:undefined}:s),
        ...(next.fuelPlan.events?{events:next.fuelPlan.events.map(e=>{
          let updated=e.participantId&&!people.has(e.participantId)?{...e,participantId:undefined}:e;
          if(updated.mealEventId&&!mealIds.has(updated.mealEventId))updated={...updated,mealEventId:undefined};
          return updated;
        })}:{})}};
    }
    if(next.resupplyPlan){
      const valid=new Set((next.mealParticipants??[]).map(p=>p.id));
      next={...next,resupplyPlan:pruneResupplyParticipants(next.resupplyPlan,valid)};
    }
    return next;
 },[gear]);
 const updatePlan = useCallback((change: FoodPlan|((current:FoodPlan)=>FoodPlan), autosave=false) => {
    if(replaced.current)return;
    if(eventSavingRef.current)throw Error('Wait for the event save to finish.');
    const next=normalizePlan(typeof change==='function'?change(latestPlan.current):change);
    revision.current++;latestPlan.current=next;dirtyRef.current=true;
    setPlanState(next);setDirty(true);setStatus("");
    markBuildDirty(trip.id,saveStatusKey,"Changes waiting to save…");
    if(autosave){
      autoRequested.current=true;clearTimer();
      if(!savingRef.current&&!routeSavingRef.current)timer.current=setTimeout(()=>{timer.current=null;void save();},450);
    }
  }, [trip.id,clearTimer,save,normalizePlan]);
 // Explicit event dialogs commit once, without adding placeholder events to the live draft.
 // The same writer lock and edit token protect autosaves and route saves.
 const commitEventPlan=useCallback(async(change:(current:FoodPlan)=>FoodPlan)=>{
   if(replaced.current)throw Error('The build was replaced. Reload before editing.');
   if(savingRef.current||routeSavingRef.current)throw Error('Wait for the current save to finish.');
   if(dirtyRef.current)throw Error('Save pending supply changes first, then retry this event.');
   const snapshot=normalizePlan(change(latestPlan.current));
   const savedGeneration=generation.current;
   clearTimer();eventSavingRef.current=true;savingRef.current=true;setSaving(true);
   try{
     const form=new FormData();form.set('buildId',trip.id);form.set('foodPlan',JSON.stringify(snapshot));
     if(foodEditToken.current)form.set('expectedEditToken',foodEditToken.current);
     const result=await saveTripFoodPlan(form);
     if(generation.current!==savedGeneration)throw Error('The build was replaced. Reload before editing.');
     if(result?.editToken)foodEditToken.current=result.editToken;
     const saved=result?.plan??snapshot;latestPlan.current=saved;setPlanState(saved);revision.current++;
     setStatus('');clearBuildDirty(trip.id,saveStatusKey);router.refresh();
   }finally{eventSavingRef.current=false;savingRef.current=false;setSaving(false);}
 },[normalizePlan,clearTimer,trip.id,router]);
 // Route saves use the same in-page writer barrier as consumables saves. A
 // separate dirty draft must be saved explicitly first; never overwrite it with
 // the water section returned by the route transaction.
 const runRouteSave=useCallback(async (commit:(foodToken?:string)=>Promise<RouteCommit>,detachIds:readonly string[])=>{
   if(replaced.current)throw Error('The build was replaced. Reload before editing.');
   if(savingRef.current||routeSavingRef.current)throw Error('Wait for the current save to finish, then save the route.');
   if(dirtyRef.current)throw Error('Save your changes in Consumables before saving the route.');
   routeSavingRef.current=true;clearTimer();
   const beforeWater=JSON.stringify(latestPlan.current.water??null);
   const beforePickupResources=JSON.stringify([latestPlan.current.resupplyPlan,latestPlan.current.fuelPlan]);
   const beforeGeneration=generation.current;
   try{
     const result=await commit(foodEditToken.current);
     if(generation.current!==beforeGeneration)throw Error('The build was replaced. Reload before editing.');
     if(result.foodEditToken)foodEditToken.current=result.foodEditToken;
     setRouteOverride({base:routeSignature,days:daySignature,points:result.points});
     const current=latestPlan.current;
     let nextWater=result.water;
     if(dirtyRef.current&&JSON.stringify(current.water??null)!==beforeWater){
       try{
         nextWater=current.water?reconcileWaterRoute(current.water,result.dayIds,result.points,detachIds,result.redirects):undefined;
       }catch(error){
         // The route is already committed. Keep the newer draft, never silently
         // detach a newly introduced event, and do not retry it automatically.
         autoRequested.current=false;
         const message=error instanceof Error?error.message:'Review the water draft after the route changed.';
         setStatus(message);failBuildSave(trip.id,saveStatusKey,message);
         return result;
       }
     }
     let next:FoodPlan={...current,water:nextWater};
     if(result.resupplyReconciled){
       if(dirtyRef.current&&(JSON.stringify([current.resupplyPlan,current.fuelPlan])!==beforePickupResources||JSON.stringify(current.water??null)!==beforeWater)){
         try{next=reconcileResupplyRoute(next,result.dayIds,reportRoute,result.points);}catch(error){autoRequested.current=false;const message=error instanceof Error?error.message:'Review resupply after the route changed.';setStatus(message);failBuildSave(trip.id,saveStatusKey,message);return result;}
       }else next={...next,resupplyPlan:result.resupplyPlan,fuelPlan:result.fuelPlan};
     }
     latestPlan.current=next;setPlanState(next);
     return result;
   }finally{
     routeSavingRef.current=false;
     if(!replaced.current&&autoRequested.current&&dirtyRef.current){clearTimer();timer.current=setTimeout(()=>{timer.current=null;void save();},450);}
   }
 },[clearTimer,save,trip.id,routeSignature,daySignature,reportRoute]);
 const effectivePlan=useMemo(()=>gear?reconcileFuelBuilder(plan,gear):plan,[plan,gear]);
 const report=useMemo(()=>createConsumablesReport(effectivePlan,dayIds,reportRoute,pack,{days:trip.days,logistics:trip.tripLogistics,people:trip.people}),[effectivePlan,dayIds,reportRoute,pack,trip.days,trip.tripLogistics,trip.people]);
 // Feed the existing build-wide Compatibility bar, without changing draft saving.
 // No private broadcast from a read-only/public planner.
 useEffect(()=>{
   if(!gear)return;
   window.dispatchEvent(new CustomEvent('trailpicker:food-draft',{detail:{buildId:trip.id,plan:effectivePlan,report}}));
 },[trip.id,gear,effectivePlan,report]);
 useEffect(()=>{
   if(!gear)return;
   return()=>{window.dispatchEvent(new CustomEvent('trailpicker:food-draft',{detail:{buildId:trip.id,plan:null}}));};
 },[trip.id,gear]);
 return <Context.Provider value={{plan:effectivePlan,report,dirty,saving,status,updatePlan,save,commitEventPlan,runRouteSave}}>{children}</Context.Provider>;
}




