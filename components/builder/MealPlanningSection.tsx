'use client';

import {useEffect,useMemo,useRef,useState,type DragEvent} from 'react';
import {AlertTriangle,ChevronDown,Copy,Flame,Plus,Save,Trash2,RefreshCw,GripVertical,Library,CheckCircle2,ArrowRightLeft,UtensilsCrossed} from 'lucide-react';
import {
 DEFAULT_MEAL_SCENARIO,MEAL_REQUIREMENTS,MEAL_SLOTS,mealScenarioId,scheduledMeals,
 type FoodPlan,type MealEvent,type MealSlot,type PlannedMeal,type MealRequirement,
} from '@/lib/food-plan';
import {
 addMealEvent,addMealIngredient,applyMealRecipe,copyMealEvents,deleteMealEvent,duplicateScenario,
 emptyMealLibrary,mealBalances,mealShortages,mealSlotTitle,moveMealEvent,prepWarnings,recipeFromEvent,
 addMealParticipant,renameMealParticipant,removeMealParticipant,mealServingCount,effectiveMealQuantity,
 configureMealRepeat,removeMealRepeat,detachRepeatedMeal,syncMealRepeatRules,suggestMealWindow,compareMealScenarios,
 removeScenario,repeatMealEveryDay,r3,updateMealEvent,validateMealLibrary,
 type MealLibrary,type MealRecipe,type RepeatOptions,
} from '@/lib/meal-planning';
import {foodQuantityLabel} from '@/lib/food-inventory';
import {getRemoteMealLibrary,putRemoteMealLibrary} from '@/lib/meal-template-actions';
import {MEAL_TEMPLATE_IMPORT,MEAL_TEMPLATE_EXPORT_REQUEST,MEAL_TEMPLATE_PENDING_PREFIX,type MealTemplateImportRequest,type MealTemplateExportRequest} from '@/lib/meal-template-toolbar-events';
import type {PackLine} from '@/lib/pack-analysis';

const input='w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none hover:border-gray-300 focus:border-green-700 focus:ring-2 focus:ring-green-700/10';
const btn='inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 transition-colors hover:border-green-300 hover:bg-green-50 hover:text-green-900 disabled:cursor-not-allowed disabled:opacity-40';
const tiny='inline-flex items-center gap-1.5 text-xs font-semibold text-green-800 hover:text-green-950 disabled:opacity-40';
const newId=()=>crypto.randomUUID();
const count=(raw:string,minimum=0.01,maximum=10000)=>{
 const v=Number(raw);return !raw.trim()||!Number.isFinite(v)?minimum:r3(Math.max(minimum,Math.min(maximum,v)));
};
const LOCAL_KEY='trailpicker:meal-templates:v112';
const labelDate=(date:Date)=>{const d=new Date(date);return Number.isFinite(+d)?d.toLocaleDateString('en-CA',{month:'short',day:'numeric',timeZone:'UTC'}):'';};

export default function MealPlanningSection({buildId,plan,onChange,days,route,gear,people}: {
 buildId:string;plan:FoodPlan;onChange:(next:FoodPlan)=>void;days:{id:string;date:Date}[]; people:number;
 route:{id:string;kind:string;dayId?:string|null;time?:string|null}[];gear:PackLine[];
}){
 const scenario=mealScenarioId(plan);
 const [openDay,setOpenDay]=useState('');
 const [expanded,setExpanded]=useState<string[]>([]);
 const [notice,setNotice]=useState('');
 const [foodNames,setFoodNames]=useState<Record<string,string>>({});
 const [recipeName,setRecipeName]=useState<Record<string,string>>({});
 const [newScenarioName,setNewScenarioName]=useState('Alternative menu');
 const [scenarioRename,setScenarioRename]=useState('');
 const [showAlternatives,setShowAlternatives]=useState(false);
 const [showLibrary,setShowLibrary]=useState(false);
 const [mealLibrary,setMealLibrary]=useState<MealLibrary>(emptyMealLibrary);
 const [libraryMode,setLibraryMode]=useState<'loading'|'guest'|'account'|'offline'>('loading');
 const [libraryRevision,setLibraryRevision]=useState(0);
 const [cloudDirty,setCloudDirty]=useState(false);
 const [cloudBusy,setCloudBusy]=useState(false);
 const [recipeEdit,setRecipeEdit]=useState<string|null>(null);
 const [recipeDraftNames,setRecipeDraftNames]=useState<Record<string,string>>({});
 const [showWindow,setShowWindow]=useState(false);
 const [showPeople,setShowPeople]=useState(false);
 const [personName,setPersonName]=useState('');
 const [personDrafts,setPersonDrafts]=useState<Record<string,string>>({});
 const [repeatEditor,setRepeatEditor]=useState<string|null>(null);
 const [repeatDraft,setRepeatDraft]=useState<RepeatOptions|null>(null);
 const pendingImport=useRef<MealTemplateImportRequest|null>(null);
 const mutations=useRef(0);
 const sorted=useMemo(()=>[...days].sort((a,b)=>+new Date(a.date)-+new Date(b.date)),[days]);
 const selected=useMemo(()=>scheduledMeals(plan,scenario),[plan,scenario]);
 const activeEvents=useMemo(()=>(plan.mealEvents??[]).filter(e=>e.scenarioId===scenario),[plan.mealEvents,scenario]);
 const problems=useMemo(()=>mealShortages(plan,sorted.map(d=>d.id),route,scenario),[plan,sorted,route,scenario]);
 const balance=useMemo(()=>mealBalances(plan,scenario),[plan,scenario]);
 const comparisons=useMemo(()=>compareMealScenarios(plan,sorted.map(d=>d.id),route,gear),[plan,sorted,route,gear]);
 const roster=plan.mealParticipants??[];
 const totalShortfall=balance.reduce((a,b)=>a+b.shortfall,0);
 const daysById=new Map(sorted.map((d,i)=>[d.id,i]));
 const firstDay=openDay&&daysById.has(openDay)?openDay:sorted[0]?.id;
 const activeTotal=selected.length;
 const foodMap=new Map(plan.foods.map(f=>[f.id,f]));
 const requirements:Record<MealRequirement,string>={stove:'Stove',pot:'Pot / cookware',water:'Water storage', 'cold-soak':'Cold-soak container', 'no-cook':'No cooking'};
 const slots=MEAL_SLOTS;

 useEffect(()=>{
  let alive=true;let local=emptyMealLibrary();
  try{const json=localStorage.getItem(LOCAL_KEY);if(json)local=validateMealLibrary(JSON.parse(json));}
  catch{if(alive)setNotice('Could not read browser meal templates. Import a JSON backup if you have one.');}
  void getRemoteMealLibrary().then(remote=>{
   if(!alive)return;
   if(remote){setMealLibrary(remote.library);setLibraryRevision(remote.revision);setLibraryMode('account');}
   else{setMealLibrary(local);setLibraryMode('guest');}
  }).catch(()=>{
   if(!alive)return;setMealLibrary(local);setLibraryMode('offline');
   setNotice('Account meal templates are unavailable. Browser-only templates are not synced.');
  });
  return()=>{alive=false;};
 },[]);
 useEffect(()=>{
  if(libraryMode==='loading'||libraryMode==='account')return;
  try{localStorage.setItem(LOCAL_KEY,JSON.stringify(mealLibrary));}
  catch{setNotice('Could not save templates in this browser. Export a backup.');}
 },[mealLibrary,libraryMode]);
 const commit=(next:FoodPlan,message?:string)=>{onChange(syncMealRepeatRules(next,sorted,newId));if(message)setNotice(message);else setNotice('');};
 // New trip days are included automatically by repeat patterns marked "through trip end".
 useEffect(()=>{
  if(!plan.mealRepeats?.length)return;
  try{const updated=syncMealRepeatRules(plan,sorted,newId);
   if(JSON.stringify(updated.mealEvents)!==JSON.stringify(plan.mealEvents)||JSON.stringify(updated.meals)!==JSON.stringify(plan.meals))onChange(updated);
  }catch(e){setNotice(e instanceof Error?e.message:'Unable to synchronize repeating meals.');}
 },[plan,sorted,onChange]);
 const handle=(fn:()=>void)=>{try{fn();}catch(e){setNotice(e instanceof Error?e.message:'Could not update meal plan.');}};
 const changeLibrary=(next:MealLibrary)=>handle(()=>{
  const valid=validateMealLibrary(next);setMealLibrary(valid);mutations.current++;
  if(libraryMode==='account')setCloudDirty(true);
 });
 const saveLibrary=async()=>{
  if(libraryMode!=='account'||!cloudDirty||cloudBusy)return;
  setCloudBusy(true);const rev=mutations.current;
  try{const remote=await putRemoteMealLibrary(JSON.stringify(mealLibrary),libraryRevision);
   setLibraryRevision(remote.revision);if(rev===mutations.current)setCloudDirty(false);setNotice('Meal templates synced to your account.');}
  catch(e){setNotice(e instanceof Error?e.message:'Cloud save failed. Export a backup.');}
  finally{setCloudBusy(false);}
 };
 const mergeCloud=async()=>{
  try{const remote=await getRemoteMealLibrary();if(!remote)return;
   const merged=[...remote.library.recipes];const names=new Set(merged.map(r=>r.id));
   for(const recipe of mealLibrary.recipes)if(!names.has(recipe.id)&&merged.length<80){merged.push(recipe);names.add(recipe.id);}
   setLibraryRevision(remote.revision);changeLibrary({version:1,recipes:merged});
   setNotice('Latest cloud recipes merged by ID. Same-ID conflicts retain the cloud version. Review before saving.');
  }catch(e){setNotice(e instanceof Error?e.message:'Could not merge templates.');}
 };
 const ingredients=(id:string)=>plan.meals.filter(m=>m.eventId===id);
 const toggle=(id:string)=>setExpanded(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);
 const onNewEvent=(dayId:string,slot:MealSlot)=>handle(()=>{
  const next=addMealEvent(plan,dayId,slot,newId,scenario,Math.max(1,Math.min(100,people||1)));const id=next.mealEvents![next.mealEvents!.length-1].id;
  commit(next);setExpanded(p=>[...p,id]);
 });
 const setEvent=(id:string,patch:Partial<MealEvent>)=>handle(()=>commit(updateMealEvent(plan,id,patch)));
 const setIngredient=(id:string,patch:Partial<PlannedMeal>)=>handle(()=>{
  const meal=plan.meals.find(m=>m.id===id),event=plan.mealEvents?.find(e=>e.id===meal?.eventId);
  if(!meal||!event)throw Error('Meal ingredient no longer exists.');
  const updated={...meal,...patch};
  if(effectiveMealQuantity(plan,event,updated.units)>10000)throw Error('Group quantity exceeds 10,000 units. Lower the per-person portion.');
  commit({...plan,meals:plan.meals.map(m=>m.id===id?updated:m)});
 });
 const addFood=(event:MealEvent)=>handle(()=>{
  const name=(foodNames[event.id]??'').trim();if(!name)return;
  const already=plan.foods.find(f=>f.name.toLocaleLowerCase()===name.toLocaleLowerCase());
  if(already){commit(addMealIngredient(plan,event.id,already.id,already.unitType==='g'?50:1,newId));}
  else{
   if(plan.foods.length>=150)throw Error('Food Inventory is full. Choose an existing food.');
   const id=newId();const next={...plan,foods:[...plan.foods,{id,name,startingUnits:1,gramsPerUnit:null,countInPack:true,unitType:'item' as const}]};
   commit(addMealIngredient(next,event.id,id,1,newId),`Added ${name} to the shared inventory and scheduled it.`);
  }
  setFoodNames(p=>({...p,[event.id]:''}));
 });
 const addIngredient=(event:MealEvent)=>handle(()=>{
  if(!plan.foods.length){setNotice('Add a food below, or use Food Inventory above.');return;}
  const food=plan.foods[0];commit(addMealIngredient(plan,event.id,food.id,food.unitType==='g'?50:1,newId));
 });
 const saveRecipe=(event:MealEvent)=>handle(()=>{
  if(libraryMode==='loading')throw Error('Templates are still loading.');
  const recipe=recipeFromEvent(plan,event.id,newId);
  recipe.name=(recipeName[event.id]??event.label).trim().slice(0,100)||'Saved meal';
  if(mealLibrary.recipes.length>=80)throw Error('Meal template library is full (80).');
  changeLibrary({version:1,recipes:[...mealLibrary.recipes,recipe]});
  setShowLibrary(true);setNotice(libraryMode==='account'?'Meal saved as a template. Click Save templates to sync.':'Meal saved as a reusable browser template.');
 });
 const addFromTemplate=(r:MealRecipe,dayId:string)=>handle(()=>{
  const {plan:next,createdFoods}=applyMealRecipe(plan,r,dayId,newId);
  commit(next,createdFoods.length?`Meal added. New inventory foods (${createdFoods.join(', ')}) have zero packed stock. Set their quantities before your trip.`:'Meal template added with your existing inventory foods.');
  const newEvent=next.mealEvents?.[next.mealEvents.length-1];if(newEvent)setExpanded(p=>[...p,newEvent.id]);
 });
 const importRecipes=(request:MealTemplateImportRequest)=>{
  try{
   if(request.text.length>300000)throw Error('File exceeds 300 KB.');
   const imported=validateMealLibrary(JSON.parse(request.text));
   const known=new Set(mealLibrary.recipes.map(r=>r.id));const merged=[...mealLibrary.recipes];
   let added=0;
   for(const r of imported.recipes)if(!known.has(r.id)&&merged.length<80){merged.push(r);known.add(r.id);added++;}
   changeLibrary({version:1,recipes:merged});
   setShowLibrary(true);
   setNotice(`${added} meal ${added===1?'template':'templates'} imported. Existing matching IDs were preserved.${libraryMode==='account'?' Save templates to sync your account library.':''}`);
  }catch(e){setNotice(e instanceof Error?e.message:'Meal template import failed.');}
 };
 useEffect(()=>{
  const receiveImport=(event:Event)=>{
   const request=(event as CustomEvent<MealTemplateImportRequest>).detail;
   if(!request||typeof request.text!=='string'||typeof request.fileName!=='string')return;
   if(libraryMode==='loading'){pendingImport.current=request;return;}
   importRecipes(request);
  };
  const receiveExport=(event:Event)=>{
   const request=(event as CustomEvent<MealTemplateExportRequest>).detail;
   if(libraryMode!=='loading'&&request&&typeof request.respond==='function')request.respond(mealLibrary);
  };
  window.addEventListener(MEAL_TEMPLATE_IMPORT,receiveImport);
  window.addEventListener(MEAL_TEMPLATE_EXPORT_REQUEST,receiveExport);
  return()=>{window.removeEventListener(MEAL_TEMPLATE_IMPORT,receiveImport);window.removeEventListener(MEAL_TEMPLATE_EXPORT_REQUEST,receiveExport);};
 },[libraryMode,mealLibrary]);
 useEffect(()=>{
  if(libraryMode==='loading')return;
  const key=`${MEAL_TEMPLATE_PENDING_PREFIX}${buildId}`;
  const pending=pendingImport.current;
  if(pending){pendingImport.current=null;importRecipes(pending);return;}
  const raw=sessionStorage.getItem(key);
  if(!raw)return;
  sessionStorage.removeItem(key);
  try{
   const request=JSON.parse(raw) as MealTemplateImportRequest;
   if(!request||typeof request.text!=='string'||typeof request.fileName!=='string')throw Error('Invalid pending meal templates.');
   importRecipes(request);
  }catch(e){setNotice(e instanceof Error?e.message:'Could not import meal templates.');}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[libraryMode,buildId]);
 const mealWindow=(dayId:string)=>plan.mealDayWindows?.find(w=>w.dayId===dayId)??{dayId,firstSlot:'breakfast' as MealSlot,lastSlot:'snacks' as MealSlot,overnight:false};
 const setWindow=(dayId:string,patch:Partial<ReturnType<typeof mealWindow>>)=>{
  const current=mealWindow(dayId);const next={...current,...patch};
  if(MEAL_SLOTS.indexOf(next.firstSlot)>MEAL_SLOTS.indexOf(next.lastSlot)){
   if(patch.firstSlot)next.lastSlot=next.firstSlot;else next.firstSlot=next.lastSlot;
  }
  commit({...plan,mealDayWindows:[...(plan.mealDayWindows??[]).filter(w=>w.dayId!==dayId),next]});
 };
 const move=(id:string,dayId:string)=>handle(()=>{
  const event=plan.mealEvents?.find(e=>e.id===id);
  const copy=event?.repeatKey&&!plan.mealRepeats?.some(r=>r.sourceEventId===id);
  const next=copy?detachRepeatedMeal(plan,id):plan;
  commit(moveMealEvent(next,id,dayId),copy?'Moved independently. Its repeating source continues on the original day.':undefined);
 });
 const openRepeat=(event:MealEvent)=>{
  const rule=plan.mealRepeats?.find(r=>r.sourceEventId===event.id);
  setRepeatEditor(v=>v===event.id?null:event.id);
  setRepeatDraft({firstDayId:rule?.firstDayId??sorted[0]?.id??event.dayId,
    lastDayId:rule?.followTripEnd?sorted[sorted.length-1]?.id??event.dayId:rule?.lastDayId??sorted[sorted.length-1]?.id??event.dayId,
    weekdays:rule?.weekdays??[0,1,2,3,4,5,6],skipDayIds:rule?.skipDayIds??[],followTripEnd:rule?.followTripEnd??true});
 };
 const deleteOrSkip=(event:MealEvent)=>handle(()=>{
  const rule=plan.mealRepeats?.find(r=>r.id===(event.repeatKey??event.overrideKey)&&r.sourceEventId!==event.id);
  if(rule){
   commit(configureMealRepeat(plan,rule.sourceEventId,sorted,{...rule,skipDayIds:[...new Set([...rule.skipDayIds,event.dayId])]},newId),'Skipped this day in the repeat pattern.');
  }else commit(deleteMealEvent(plan,event.id));
 });
 const drop=(event:DragEvent<HTMLButtonElement>,target:string)=>{
  event.preventDefault();const id=event.dataTransfer.getData('text/trailpicker-meal');
  if(id&&activeEvents.some(e=>e.id===id))move(id,target);
 };
 const totalsFor=(s:string)=>{
  const rows=mealBalances(plan,s),sch=rows.reduce((a,b)=>a+b.scheduled,0),short=rows.reduce((a,b)=>a+b.shortfall,0);
  return {scheduled:r3(sch),short:r3(short),ingredients:scheduledMeals(plan,s).length};
 };

 return <section id="meal-planning" className="min-w-0 space-y-3" aria-labelledby="manual-meals-heading">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><h3 id="manual-meals-heading" className="text-base font-bold text-gray-950">Meal planning</h3>
    <p className="mt-1 text-sm text-gray-500">Build meals from the shared food inventory. Unscheduled supplies stay available.</p></div>
   <span className="text-xs font-medium text-gray-500">{activeTotal} ingredients · {activeEvents.length} meals</span>
  </div>
  {!!totalShortfall && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-3 text-sm text-red-900">
   <div className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4"/> Meal plan exceeds available inventory</div>
   <div className="mt-2 space-y-1">{balance.filter(b=>b.shortfall>0).map(b=><p key={b.foodId}>{foodMap.get(b.foodId)?.name}: scheduled {foodQuantityLabel(foodMap.get(b.foodId)!,b.scheduled)} but only {foodQuantityLabel(foodMap.get(b.foodId)!,b.available)} available. Short by {foodQuantityLabel(foodMap.get(b.foodId)!,b.shortfall)}.</p>)}</div>
  </div>}
  {problems.some(p=>p.cause==='before-resupply')&&<div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-950">
   <strong>Food arrives too late:</strong> {problems.filter(p=>p.cause==='before-resupply').map(p=>`Day ${p.dayIndex+1} ${foodMap.get(p.foodId)?.name??'food'}: ${p.missing} missing`).join(' · ')}. Resupplies are counted at the start of their mapped day.
  </div>}
  <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 space-y-3">
   <div className="flex items-center justify-between gap-2"><div><h4 className="text-sm font-semibold">Trip participants</h4><p className="mt-1 text-xs text-gray-500">Optional named hikers. Meals reference stable participant IDs, not duplicated food lists.</p></div>
    <button type="button" className={btn} onClick={()=>setShowPeople(v=>!v)}>{roster.length} named <ChevronDown className="h-3.5 w-3.5"/></button></div>
   {showPeople&&<div className="space-y-3 border-t border-gray-100 pt-3">
    {!roster.length&&<p className="text-xs text-gray-600">Without a roster, a shared meal uses its entered number of servings. Your trip currently lists {people||1} hiker(s).</p>}
    <div className="flex flex-wrap gap-2"><input className={`${input} !w-52`} value={personName} maxLength={80} onChange={e=>setPersonName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();handle(()=>{commit(addMealParticipant(plan,personName,newId));setPersonName('');});}}} placeholder="Participant name" aria-label="New meal participant"/>
     <button className={btn} disabled={!personName.trim()||roster.length>=100} type="button" onClick={()=>handle(()=>{commit(addMealParticipant(plan,personName,newId));setPersonName('');})}><Plus className="h-3.5 w-3.5"/> Add person</button>
     {!roster.length&&people>1&&people<=100&&<button className={btn} type="button" onClick={()=>handle(()=>{let next=plan;for(let i=1;i<=people;i++)next=addMealParticipant(next,`Hiker ${i}`,newId);commit(next,`Created ${people} editable participant labels.`);})}>Create {people} trip hikers</button>}
    </div>
    {roster.map(p=><div key={p.id} className="flex items-center gap-2"><input className={`${input} !w-64`} value={personDrafts[p.id]??p.name} aria-label={`Participant ${p.name}`} maxLength={80} onChange={e=>setPersonDrafts(old=>({...old,[p.id]:e.target.value}))} onBlur={()=>{const draft=personDrafts[p.id];if(draft!==undefined&&draft.trim()!==p.name)handle(()=>commit(renameMealParticipant(plan,p.id,draft)));setPersonDrafts(old=>{const next={...old};delete next[p.id];return next;});}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/>
     <button className={btn} aria-label={`Remove participant ${p.name}`} type="button" onClick={()=>handle(()=>commit(removeMealParticipant(plan,p.id)))}><Trash2 className="h-3.5 w-3.5"/></button></div>)}
    <p className="text-xs text-gray-500">Adding people changes quantities only for meals explicitly set to per-person portions. Existing total-quantity meals stay unchanged.</p>
   </div>}
  </div>
  <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 space-y-3">
   <div className="flex flex-wrap items-center justify-between gap-2">
    <div className="flex items-center gap-2"><ArrowRightLeft className="h-4 w-4 text-green-800"/><span className="text-sm font-semibold">Meal plan version</span></div>
    <button className={btn} type="button" onClick={()=>setShowAlternatives(v=>!v)}>{showAlternatives?'Hide comparison':'Compare alternatives'} <ChevronDown className="h-3.5 w-3.5"/></button>
   </div>
   <div className="flex flex-wrap gap-2">{[{id:DEFAULT_MEAL_SCENARIO,name:'Original menu'},...(plan.mealScenarios??[])].map(option=><button key={option.id} type="button" className={`${btn} ${scenario===option.id?'!border-green-700 !bg-green-50 !text-green-900':''}`} onClick={()=>commit({...plan,activeMealScenarioId:option.id})}>{option.name}</button>)}</div>
   {showAlternatives&&<div className="space-y-3 border-t border-gray-100 pt-3">
    <div className="overflow-x-auto"><table className="min-w-full text-left text-xs"><thead className="bg-gray-50"><tr><th className="p-2">Menu</th><th className="p-2">Meals / ingredients</th><th className="p-2">Known edible weight</th><th className="p-2">Peak consumable pack mass*</th><th className="p-2">Shortage events</th><th className="p-2">Heating sessions</th><th className="p-2">Gear warnings</th></tr></thead><tbody>{comparisons.map(t=><tr key={t.id} className={`border-t ${scenario===t.id?'bg-green-50/50':''}`}><td className="p-2 font-semibold">{t.id===DEFAULT_MEAL_SCENARIO?'Original menu':plan.mealScenarios?.find(s=>s.id===t.id)?.name}</td><td className="p-2">{t.mealCount} / {t.ingredientCount}</td><td className="p-2 tabular-nums">{Math.round(t.knownFoodGrams)} g{t.unknownWeightFoods.length?<span className="block text-amber-800">Incomplete: {t.unknownWeightFoods.join(', ')}</span>:null}</td><td className="p-2 tabular-nums">{Math.round(t.peakKnownPackGrams)} g</td><td className={`p-2 ${t.shortageEvents?'font-semibold text-red-700':''}`}>{t.shortageEvents||'None'}{Object.entries(t.totalShortageUnitsByFood).map(([id,quantity])=><span key={id} className="block">{foodMap.get(id)?.name}: {foodMap.get(id)?foodQuantityLabel(foodMap.get(id)!,quantity):quantity}</span>)}</td><td className="p-2">{t.fuelSessions}</td><td className={`p-2 ${t.preparationWarnings?'text-amber-800':''}`}>{t.preparationWarnings}</td></tr>)}</tbody></table></div>
    <p className="text-xs text-gray-500">*Peak consumable pack mass includes available food, packaging, planned water and fuel, but excludes Builder gear. Edible ingredient mass is shown separately. Unknown weights are flagged. Food prices are not tracked, so costs are never guessed. Only the selected menu changes Inventory and pack forecasts.</p>
    <div className="overflow-x-auto"><table className="min-w-full text-left text-xs"><thead className="bg-gray-50"><tr><th className="p-2">Day</th>{comparisons.map(c=><th className="p-2" key={c.id}>{c.id===DEFAULT_MEAL_SCENARIO?'Original':plan.mealScenarios?.find(s=>s.id===c.id)?.name}</th>)}</tr></thead><tbody>{sorted.map((d,i)=><tr key={d.id} className="border-t"><td className="p-2 font-medium">Day {i+1}</td>{comparisons.map(c=><td key={c.id} className="p-2 tabular-nums">{Math.round(c.dayFoodGrams[d.id]??0)} g known</td>)}</tr>)}</tbody></table></div>
    {scenario!==DEFAULT_MEAL_SCENARIO&&<label className="flex max-w-md flex-wrap items-center gap-2 text-xs font-semibold">Rename selected alternative<input className={`${input} !w-48`} maxLength={80} placeholder={plan.mealScenarios?.find(s=>s.id===scenario)?.name??'Alternative menu'} value={scenarioRename} onChange={e=>setScenarioRename(e.target.value)}/><button type="button" className={btn} disabled={!scenarioRename.trim()} onClick={()=>{const name=scenarioRename.trim();commit({...plan,mealScenarios:plan.mealScenarios?.map(s=>s.id===scenario?{...s,name}:s)});setScenarioRename('');}}>Rename</button></label>}
    <div className="flex flex-wrap gap-2"><input className={`${input} !w-44`} maxLength={80} aria-label="New alternative name" value={newScenarioName} onChange={e=>setNewScenarioName(e.target.value)}/><button className={btn} type="button" onClick={()=>handle(()=>commit(duplicateScenario(plan,newScenarioName,newId),'Created an independent alternative menu.'))}><Copy className="h-3.5 w-3.5"/> Duplicate selected menu</button>
     {scenario!==DEFAULT_MEAL_SCENARIO&&<button className={btn} type="button" onClick={()=>{if(window.confirm('Permanently delete this alternative menu and its meal assignments?'))handle(()=>commit(removeScenario(plan,scenario)));}}><Trash2 className="h-3.5 w-3.5"/> Delete alternative</button>}
    </div>
   </div>}
  </div>
  {notice&&<p role="status" className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">{notice}</p>}
  {!sorted.length ? <p className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-5 text-sm">Set trip dates in Overview to schedule meals.</p> : <>
   <div className="flex gap-2 overflow-x-auto pb-2" aria-label="Select meal planning day">
    {sorted.map((day,i)=>{
     const eventCount=activeEvents.filter(e=>e.dayId===day.id).length;
     const warningCount=problems.filter(p=>p.dayId===day.id).length;
     return <button type="button" key={day.id} aria-expanded={firstDay===day.id} onClick={()=>setOpenDay(day.id)}
      onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,day.id)}
      className={`min-w-[142px] flex-1 rounded-xl border px-3 py-3 text-left transition-colors ${firstDay===day.id?'border-green-700 bg-green-50/60':'border-gray-200 bg-white hover:bg-gray-50'}`}>
      <span className="block text-sm font-semibold">Day {i+1}</span><span className="mt-0.5 block text-xs text-gray-500">{labelDate(day.date)}</span>
      <span className="mt-2 block text-lg font-semibold">{eventCount} <span className="text-xs font-normal text-gray-500">meals</span></span>
      {warningCount>0&&<span className="text-xs font-semibold text-red-700">{warningCount} supply warnings</span>}
     </button>;
    })}
   </div>
   {sorted.filter(day=>day.id===firstDay).map(day=>{
    const i=daysById.get(day.id)??0;
    const events=activeEvents.filter(e=>e.dayId===day.id);
    const windowPlan=mealWindow(day.id);
    return <div key={day.id} className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 space-y-5" id={`meal-day-${day.id}`}>
     <div className="flex flex-wrap items-center justify-between gap-3"><div>
      <h4 className="text-sm font-bold">Day {i+1} · {labelDate(day.date)}</h4>
      <p className="mt-1 text-xs text-gray-500">Drag a meal to another day, or use its Move menu. Meal times are optional.</p></div>
      <div className="flex flex-wrap items-center gap-2">
       <button type="button" className={btn} onClick={()=>setShowWindow(v=>!v)}>Day availability <ChevronDown className="h-3.5 w-3.5"/></button>
       {i>0&&<button type="button" className={btn} onClick={()=>handle(()=>commit(copyMealEvents(plan,sorted[i-1].id,[day.id],newId),'Copied previous-day meals without replacing existing meals.'))}><Copy className="h-3.5 w-3.5"/> Copy previous day</button>}
       <button className={btn} type="button" onClick={()=>{setShowLibrary(true);}}><Library className="h-3.5 w-3.5"/> Meal templates</button>
      </div>
     </div>
     {showWindow&&<div className="grid gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 sm:grid-cols-3">
      <label className="text-xs font-semibold">First available meal slot<select className={`${input} mt-1`} value={windowPlan.firstSlot} onChange={e=>setWindow(day.id,{firstSlot:e.target.value as MealSlot})}>{slots.map(s=><option key={s} value={s}>{mealSlotTitle[s]}</option>)}</select></label>
      <label className="text-xs font-semibold">Last available meal slot<select className={`${input} mt-1`} value={windowPlan.lastSlot} onChange={e=>setWindow(day.id,{lastSlot:e.target.value as MealSlot})}>{slots.map(s=><option key={s} value={s}>{mealSlotTitle[s]}</option>)}</select></label>
      <label className="flex items-center gap-2 self-center text-xs"><input className="accent-green-800" type="checkbox" checked={windowPlan.overnight} onChange={e=>setWindow(day.id,{overnight:e.target.checked})}/> Overnight stay after this day</label>
      {suggestMealWindow(day.id,route)&&<div className="sm:col-span-3 flex flex-wrap items-center gap-2"><button type="button" className={btn} onClick={()=>{const hint=suggestMealWindow(day.id,route)!;setWindow(day.id,{firstSlot:hint.firstSlot,lastSlot:hint.lastSlot,overnight:hint.overnight});}}>Use route-based suggestion</button><span className="text-xs text-gray-500">{suggestMealWindow(day.id,route)?.reasons.join(' · ')}. Check arrival/departure assumptions.</span></div>}
      <p className="text-xs text-gray-500 sm:col-span-3">Meal availability is optional and never deletes meals. Partial days can start after lunch; camp stops can suggest an overnight. Itinerary times are suggestions, not automatic meal times.</p>
     </div>}
     {slots.map(slot=>{
      const group=events.filter(e=>e.slot===slot);
      const out=MEAL_SLOTS.indexOf(slot)<MEAL_SLOTS.indexOf(windowPlan.firstSlot)||MEAL_SLOTS.indexOf(slot)>MEAL_SLOTS.indexOf(windowPlan.lastSlot);
      return <div key={slot} className="space-y-3 border-t border-gray-100 pt-4 first:border-t-0 first:pt-0">
       <div className="flex flex-wrap items-center justify-between gap-2"><div><h5 className="text-sm font-semibold text-gray-950">{mealSlotTitle[slot]} <span className="font-normal text-gray-500">({group.length})</span></h5>{out&&<p className="text-xs text-amber-800">Outside this day’s available meal window</p>}</div>
        <button className={tiny} type="button" onClick={()=>onNewEvent(day.id,slot)}><Plus className="h-3.5 w-3.5"/> Add {mealSlotTitle[slot].toLowerCase()} meal</button></div>
       {group.map(event=>{
        const rows=ingredients(event.id);
        const warning=prepWarnings([...new Set([...event.requirements,...(event.heated?['stove' as const]:[])])],gear);
        const open=expanded.includes(event.id);
        const repeatRule=plan.mealRepeats?.find(r=>r.sourceEventId===event.id);
        const generated=!!event.repeatKey&&!repeatRule&&!!plan.mealRepeats?.some(r=>r.id===event.repeatKey);
        const dayWarning=problems.filter(p=>p.dayId===day.id&&rows.some(m=>m.foodId===p.foodId));
        return <div key={event.id} draggable onDragStart={e=>e.dataTransfer.setData('text/trailpicker-meal',event.id)}
         className={`rounded-lg border ${dayWarning.length?'border-red-200':'border-gray-200'} bg-white`}>
         <div className="flex flex-wrap items-center gap-2 p-3"><GripVertical className="h-4 w-4 cursor-grab text-gray-400" aria-hidden="true"/>
          <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={open} onClick={()=>toggle(event.id)}>
           <span className="text-sm font-semibold">{event.label||mealSlotTitle[event.slot]}</span>
           <span className="ml-2 text-xs text-gray-500">{rows.length} {rows.length===1?'ingredient':'ingredients'} · {event.audience==='group'?`Shared · ${mealServingCount(plan,event)} ${mealServingCount(plan,event)===1?'person':'people'}`:roster.find(p=>p.id===event.personId)?.name??event.personName}</span>
           {event.repeatKey&&<span className="ml-2 text-xs text-green-800">Repeating</span>}{event.overrideKey&&<span className="ml-2 text-xs text-amber-800">Edited exception</span>}
           {warning.length>0&&<span className="ml-2 text-xs font-semibold text-amber-800">{warning.length} gear warning(s)</span>}
           {dayWarning.length>0&&<span className="ml-2 text-xs font-semibold text-red-700">Check food supply</span>}
          </button>
          <select className={`${input} !w-27 !py-1.5`} aria-label={`Move ${event.label} to day`} value={event.dayId} onChange={e=>move(event.id,e.target.value)}>{sorted.map((d,j)=><option key={d.id} value={d.id}>Day {j+1}</option>)}</select>
          <button type="button" className={btn} onClick={()=>toggle(event.id)}>{open?'Close':'Edit'}<ChevronDown className={`h-3.5 w-3.5 ${open?'rotate-180':''}`}/></button>
          <button type="button" className={btn} aria-label={`Delete ${event.label}`} onClick={()=>deleteOrSkip(event)}><Trash2 className="h-3.5 w-3.5"/></button>
         </div>
         {open&&generated?<div className="space-y-2 border-t border-gray-100 p-3 text-xs text-gray-700">This meal is synchronized from its repeat source. Edit the source to update every copy, or make this day independent.
          <button type="button" className={btn} onClick={()=>handle(()=>commit(detachRepeatedMeal(plan,event.id),'This day is now an independent meal.'))}>Edit only this day</button>
         </div>:null}
         {open&&!generated&&<div className="space-y-4 border-t border-gray-100 p-3 sm:p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
           <label className="text-xs font-semibold">Meal title / flexible slot<input className={`${input} mt-1`} maxLength={80} value={event.label} onChange={e=>setEvent(event.id,{label:e.target.value})} placeholder="Second breakfast, late dinner"/></label>
           <label className="text-xs font-semibold">Meal type<select className={`${input} mt-1`} value={event.slot} onChange={e=>setEvent(event.id,{slot:e.target.value as MealSlot})}>{slots.map(s=><option key={s} value={s}>{mealSlotTitle[s]}</option>)}</select></label>
           <label className="text-xs font-semibold">Allocation<select className={`${input} mt-1`} value={event.audience} onChange={e=>setEvent(event.id,{audience:e.target.value as 'group'|'person',...(e.target.value==='person'?{personName:event.personName||roster[0]?.name||'Hiker 1',personId:roster[0]?.id,participantIds:undefined}:{personName:undefined,personId:undefined,participantIds:undefined})})}><option value="group">Shared group meal</option><option value="person">Personal meal</option></select></label>
           {event.audience==='person'?<label className="text-xs font-semibold">Person{roster.length?<select className={`${input} mt-1`} value={event.personId??''} onChange={e=>{const p=roster.find(p=>p.id===e.target.value);setEvent(event.id,{personId:p?.id,personName:p?.name??event.personName});}}><option value="">Unassigned name</option>{roster.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>:<input className={`${input} mt-1`} maxLength={80} value={event.personName??''} onChange={e=>setEvent(event.id,{personName:e.target.value})}/>}</label>
           :roster.length?<div className="text-xs"><p className="font-semibold">Hikers served: {mealServingCount(plan,event)}</p><div className="mt-1 max-h-28 overflow-auto space-y-1 rounded-lg border border-gray-200 p-2">{roster.map(p=><label key={p.id} className="flex items-center gap-2"><input type="checkbox" className="accent-green-800" checked={!event.participantIds?.length||event.participantIds.includes(p.id)} onChange={e=>{const old=event.participantIds?.length?event.participantIds:roster.map(x=>x.id);const next=e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id);if(!next.length){setNotice('A shared meal needs at least one participant.');return;}setEvent(event.id,{participantIds:next.length===roster.length?undefined:[...new Set(next)]});}}/>{p.name}</label>)}</div></div>
           :<label className="text-xs font-semibold">People served<input type="number" className={`${input} mt-1`} min="1" max="100" value={event.serves} onChange={e=>setEvent(event.id,{serves:Math.max(1,Math.round(count(e.target.value,1,100)))})}/></label>}
           <label className="text-xs font-semibold">Ingredient quantities<select className={`${input} mt-1`} value={event.portionMode??'total'} onChange={e=>setEvent(event.id,{portionMode:e.target.value as 'total'|'per-person'})}><option value="per-person">Per hiker · multiply by people served</option><option value="total">Total for this meal · no multiplication</option></select></label>
           <label className="text-xs font-semibold">Meal preparation water (L) <input className={`${input} mt-1`} type="number" min="0" max="100" step="0.05" placeholder="Not specified" value={event.waterLiters??''} onChange={e=>setEvent(event.id,{waterLiters:e.target.value.trim()?count(e.target.value,0,100):undefined})}/><span className="mt-1 block text-gray-500">{event.portionMode==='per-person'?'Per hiker; multiplied by people served':'Total water for this meal'}. Entered water is not automatically consumed.</span></label>
           <label className="inline-flex items-center gap-2 self-end pb-2 text-xs"><input className="accent-green-800" type="checkbox" checked={event.heated} onChange={e=>setEvent(event.id,{heated:e.target.checked})}/> Heating session <Flame className="h-3.5 w-3.5 text-orange-600"/></label>
          </div>
          <div className="space-y-2"><h6 className="text-xs font-semibold">Ingredients from Food Inventory</h6>
           {rows.map(m=>{const food=foodMap.get(m.foodId);const b=balance.find(x=>x.foodId===m.foodId);return <div key={m.id} className="flex flex-wrap items-center gap-2">
            <select className={`${input} min-w-[10rem] flex-[2_1_12rem]`} value={m.foodId} aria-label="Assigned food" onChange={e=>setIngredient(m.id,{foodId:e.target.value,units:foodMap.get(e.target.value)?.unitType==='g'?50:1})}>{plan.foods.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
            <input className={`${input} !w-25`} type="number" min="0.01" max="10000" step="any" value={m.units} aria-label={`${food?.name??'Food'} meal quantity`} onChange={e=>setIngredient(m.id,{units:count(e.target.value)})}/>
            <span className="text-xs text-gray-500">{food?.unitType==='g'?'g':food?foodQuantityLabel(food,1).replace(/^1 /,''):''}</span>
            <span className={`text-xs ${b&&b.shortfall>0?'text-red-700':'text-gray-500'}`}>{event.portionMode==='per-person'&&event.audience==='group'?`× ${mealServingCount(plan,event)} = ${food?foodQuantityLabel(food,effectiveMealQuantity(plan,event,m.units)):''} total · `:''}{b&&food?`${foodQuantityLabel(food,b.unassigned)} unassigned`:''}</span>
            <button type="button" className={btn} aria-label="Remove ingredient" onClick={()=>commit({...plan,meals:plan.meals.filter(x=>x.id!==m.id)})}><Trash2 className="h-3.5 w-3.5"/></button>
           </div>;})}
           <div className="flex flex-wrap gap-2"><button className={btn} type="button" disabled={!plan.foods.length} onClick={()=>addIngredient(event)}><Plus className="h-3.5 w-3.5"/> Select food</button>
            <input className={`${input} !w-48`} maxLength={120} placeholder="Quick add missing food" aria-label="Quick add food within meal" value={foodNames[event.id]??''} onChange={e=>setFoodNames(p=>({...p,[event.id]:e.target.value}))} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addFood(event);}}}/>
            <button className={btn} type="button" disabled={!(foodNames[event.id]??'').trim()} onClick={()=>addFood(event)}><Plus className="h-3.5 w-3.5"/> Add to inventory + meal</button>
           </div>
          </div>
          <label className="block text-xs font-semibold">Preparation, storage, or serving notes<textarea className={`${input} mt-1`} rows={2} maxLength={600} value={event.notes} onChange={e=>setEvent(event.id,{notes:e.target.value})} placeholder="Rehydrate 10 minutes, keep sealed..."/></label>
          <div><h6 className="mb-2 text-xs font-semibold">Preparation requirements</h6><div className="flex flex-wrap gap-3">{MEAL_REQUIREMENTS.map(req=><label key={req} className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" className="accent-green-800" checked={event.requirements.includes(req)} onChange={e=>setEvent(event.id,{requirements:e.target.checked?[...event.requirements,req]:event.requirements.filter(x=>x!==req)})}/>{requirements[req]}</label>)}</div>
           {warning.length>0&&<p className="mt-2 text-xs text-amber-800"><AlertTriangle className="mr-1 inline h-3.5 w-3.5"/>{warning.join(' · ')}. Builder matching is advisory; check gear manually.</p>}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-3">
           <button className={btn} type="button" onClick={()=>openRepeat(event)}><RefreshCw className="h-3.5 w-3.5"/> {repeatRule?'Edit repeat pattern':'Set repeat pattern'}</button>
           {repeatRule&&<button className={btn} type="button" onClick={()=>handle(()=>commit(removeMealRepeat(plan,event.id),'Repeating stopped; generated copies removed.'))}>Stop repeating</button>}
           <button className={btn} type="button" onClick={()=>handle(()=>commit(copyMealEvents(plan,event.dayId,sorted.filter(d=>d.id!==event.dayId).map(d=>d.id),newId),'Copied all meals on this day to the other days.'))}><Copy className="h-3.5 w-3.5"/> Copy day to other days</button>
           <input className={`${input} !w-40`} maxLength={100} placeholder="Template name" value={recipeName[event.id]??event.label} aria-label="Meal template name" onChange={e=>setRecipeName(p=>({...p,[event.id]:e.target.value}))}/>
           <button className={btn} type="button" disabled={libraryMode==='loading'||rows.length===0} onClick={()=>saveRecipe(event)}><Save className="h-3.5 w-3.5"/> Save as template</button>
          </div>
          {repeatEditor===event.id&&repeatDraft&&<div className="space-y-3 rounded-lg border border-green-200 bg-green-50/30 p-3 text-xs">
           <p className="font-semibold">Repeat this meal · selected days</p>
           <div className="grid gap-2 sm:grid-cols-2"><label>From day<select className={`${input} mt-1`} value={repeatDraft.firstDayId} onChange={e=>setRepeatDraft(p=>p?{...p,firstDayId:e.target.value}:p)}>{sorted.map((d,i)=><option key={d.id} value={d.id}>Day {i+1}</option>)}</select></label><label>Through day<select className={`${input} mt-1`} value={repeatDraft.lastDayId} onChange={e=>setRepeatDraft(p=>p?{...p,lastDayId:e.target.value}:p)}>{sorted.map((d,i)=><option key={d.id} value={d.id}>Day {i+1}</option>)}</select></label></div>
           <div className="flex flex-wrap gap-2">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((w,i)=><label key={w} className="flex items-center gap-1 rounded-md border bg-white px-2 py-1"><input className="accent-green-800" type="checkbox" checked={repeatDraft.weekdays.includes(i)} onChange={e=>setRepeatDraft(p=>p?{...p,weekdays:e.target.checked?[...p.weekdays,i]:p.weekdays.filter(x=>x!==i)}:p)}/>{w}</label>)}</div>
           <label className="inline-flex items-center gap-2"><input type="checkbox" className="accent-green-800" checked={repeatDraft.followTripEnd??false} onChange={e=>setRepeatDraft(p=>p?{...p,followTripEnd:e.target.checked}:p)}/> Extend repeats when the trip gains more days</label>
           <p className="font-medium">Skip specific days (exceptions)</p><div className="flex flex-wrap gap-2">{sorted.filter(d=>d.id!==event.dayId).map((d,i)=><label key={d.id} className="flex items-center gap-1 rounded-md border bg-white px-2 py-1"><input className="accent-green-800" type="checkbox" checked={repeatDraft.skipDayIds.includes(d.id)} onChange={e=>setRepeatDraft(p=>p?{...p,skipDayIds:e.target.checked?[...p.skipDayIds,d.id]:p.skipDayIds.filter(x=>x!==d.id)}:p)}/>Day {(daysById.get(d.id)??i)+1}</label>)}</div>
           <div className="flex gap-2"><button type="button" className={btn} onClick={()=>handle(()=>{commit(configureMealRepeat(plan,event.id,sorted,repeatDraft,newId),'Repeat pattern saved. Source edits refresh its generated copies.');setRepeatEditor(null);})}>Apply repeat rule</button><button type="button" className={btn} onClick={()=>setRepeatEditor(null)}>Cancel</button></div>
          </div>}
         </div>}
        </div>;
       })}
      </div>;
     })}
    </div>;
   })}
  </>}
  <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 space-y-3">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="text-sm font-semibold">Reusable meal templates</h4><p className="mt-1 text-xs text-gray-500">Recipes reference food names and units; applying one reuses matching inventory entries.</p></div>
    <button className={btn} type="button" onClick={()=>setShowLibrary(v=>!v)}><Library className="h-3.5 w-3.5"/> {mealLibrary.recipes.length} templates <ChevronDown className="h-3.5 w-3.5"/></button></div>
   {showLibrary&&<div className="space-y-3 border-t border-gray-100 pt-3">
    <div className="flex flex-wrap gap-2">
     {libraryMode==='account'&&<><button className={btn} type="button" disabled={!cloudDirty||cloudBusy} onClick={()=>void saveLibrary()}><Save className="h-3.5 w-3.5"/>{cloudBusy?'Syncing...':'Save templates to account'}{cloudDirty?' · Unsaved':''}</button>
      <button className={btn} type="button" onClick={()=>void mergeCloud()}>Merge latest cloud</button></>}
     <span className="self-center text-xs text-gray-500">{libraryMode==='account'?'Account library':libraryMode==='loading'?'Loading...':libraryMode==='guest'?'Browser library':'Offline browser library'}</span>
    </div>
    {!mealLibrary.recipes.length&&<p className="text-xs text-gray-500">Edit a meal and click Save as template, then reuse it on another day or trip.</p>}
    {mealLibrary.recipes.map(recipe=><div key={recipe.id} className="space-y-2 rounded-lg border border-gray-200 p-3">
     <div className="flex flex-wrap items-center gap-2"><div className="flex-1"><p className="text-sm font-semibold">{recipe.name}</p><p className="text-xs text-gray-500">{mealSlotTitle[recipe.slot]} · {recipe.ingredients.map(i=>`${i.foodName} (${i.units}${i.unitType==='g'?' g':''})`).join(', ')}</p></div>
      <button className={btn} type="button" disabled={!firstDay} onClick={()=>addFromTemplate(recipe,firstDay)}>Add to Day {(daysById.get(firstDay)??0)+1}</button>
      <button className={btn} type="button" onClick={()=>setRecipeEdit(v=>v===recipe.id?null:recipe.id)}>Edit</button>
      <button className={btn} type="button" aria-label={`Delete template ${recipe.name}`} onClick={()=>changeLibrary({version:1,recipes:mealLibrary.recipes.filter(r=>r.id!==recipe.id)})}><Trash2 className="h-3.5 w-3.5"/></button>
     </div>
     {recipeEdit===recipe.id&&<div className="space-y-2 border-t border-gray-100 pt-3">
      <label className="block text-xs">Recipe name<input className={`${input} mt-1`} value={recipeDraftNames[recipe.id]??recipe.name} maxLength={100} onChange={e=>setRecipeDraftNames(p=>({...p,[recipe.id]:e.target.value}))} onBlur={()=>{const draft=recipeDraftNames[recipe.id];if(draft?.trim())changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,name:draft.trim()}:r)});setRecipeDraftNames(p=>{const next={...p};delete next[recipe.id];return next;});}}/></label>
      <div className="grid gap-2 sm:grid-cols-3"><label className="text-xs">Audience<select className={`${input} mt-1`} value={recipe.audience} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,audience:e.target.value as 'group'|'person',personName:e.target.value==='person'?(r.personName??roster[0]?.name??'Hiker 1'):undefined}:r)})}><option value="group">Shared meal</option><option value="person">Personal meal</option></select></label>
      {recipe.audience==='person'&&<label className="text-xs">For whom<select className={`${input} mt-1`} value={recipe.personName??''} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,personName:e.target.value}:r)})}><option value={recipe.personName??''}>{recipe.personName??'Hiker 1'}</option>{roster.filter(p=>p.name!==recipe.personName).map(p=><option key={p.id} value={p.name}>{p.name}</option>)}</select></label>}
      </div><div className="grid gap-2 sm:grid-cols-3"><label className="text-xs">Slot<select className={`${input} mt-1`} value={recipe.slot} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,slot:e.target.value as MealSlot}:r)})}>{MEAL_SLOTS.map(slot=><option key={slot} value={slot}>{mealSlotTitle[slot]}</option>)}</select></label>
      <label className="text-xs">Servings<input className={`${input} mt-1`} type="number" min="1" max="100" value={recipe.serves} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,serves:Math.max(1,Math.round(count(e.target.value,1,100)))}:r)})}/></label>
      <label className="text-xs">Quantities<select className={`${input} mt-1`} value={recipe.portionMode??'total'} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,portionMode:e.target.value as 'total'|'per-person'}:r)})}><option value="total">Meal total</option><option value="per-person">Per person</option></select></label></div>
      <label className="block text-xs">Meal title<input className={`${input} mt-1`} maxLength={80} value={recipe.label} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,label:e.target.value}:r)})}/></label>
      <label className="block text-xs">Preparation water (L, per portion mode)<input type="number" min="0" max="100" step="0.05" placeholder="Not specified" className={`${input} mt-1`} value={recipe.waterLiters??''} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,waterLiters:e.target.value.trim()?count(e.target.value,0,100):undefined}:r)})}/></label>
      <label className="block text-xs">Preparation notes<textarea className={`${input} mt-1`} maxLength={600} rows={2} value={recipe.notes} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,notes:e.target.value}:r)})}/></label>
      <div className="flex flex-wrap gap-3 text-xs"><label className="inline-flex items-center gap-1.5"><input className="accent-green-800" type="checkbox" checked={recipe.heated} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,heated:e.target.checked}:r)})}/>Heated meal</label>
      {MEAL_REQUIREMENTS.map(req=><label key={req} className="inline-flex items-center gap-1.5"><input className="accent-green-800" type="checkbox" checked={recipe.requirements.includes(req)} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,requirements:e.target.checked?[...r.requirements,req]:r.requirements.filter(x=>x!==req)}:r)})}/>{requirements[req]}</label>)}</div>
      {recipe.ingredients.map((ingredient,i)=><div key={i} className="flex flex-wrap items-center gap-2 text-xs">
       <select aria-label={`Template ingredient ${i+1}`} className={`${input} min-w-[9rem] flex-1`} value={ingredient.foodName} onChange={e=>{const selected=plan.foods.find(f=>f.name===e.target.value);if(!selected)return;changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,ingredients:r.ingredients.map((x,j)=>i===j?{...x,foodName:selected.name,unitType:selected.unitType??'item',customUnit:selected.customUnit,gramsPerUnit:selected.gramsPerUnit,packageGrams:selected.packageGrams}:x)}:r)})}}><option value={ingredient.foodName}>{ingredient.foodName}</option>{plan.foods.filter(f=>f.name!==ingredient.foodName).map(f=><option key={f.id} value={f.name}>{f.name}</option>)}</select><input aria-label={`Recipe ${ingredient.foodName} quantity`} className={`${input} !w-24`} type="number" min="0.01" step="any" value={ingredient.units} onChange={e=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,ingredients:r.ingredients.map((x,j)=>i===j?{...x,units:count(e.target.value)}:x)}:r)})}/><span>{ingredient.unitType==='g'?'g':ingredient.unitType}</span>
       <button className={btn} type="button" disabled={recipe.ingredients.length<=1} onClick={()=>changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,ingredients:r.ingredients.filter((_,j)=>j!==i)}:r)})}><Trash2 className="h-3.5 w-3.5"/></button>
      </div>)}
      <button className={btn} type="button" disabled={!plan.foods.length||recipe.ingredients.length>=40} onClick={()=>{const food=plan.foods[0];if(!food)return;changeLibrary({version:1,recipes:mealLibrary.recipes.map(r=>r.id===recipe.id?{...r,ingredients:[...r.ingredients,{foodName:food.name,unitType:food.unitType??'item',customUnit:food.customUnit,units:food.unitType==='g'?50:1,gramsPerUnit:food.gramsPerUnit,packageGrams:food.packageGrams}]}:r)})}}><Plus className="h-3.5 w-3.5"/> Add ingredient from inventory</button>
     </div>}
    </div>)}
   </div>}
  </div>
  <p className="text-xs text-gray-500">Shared meals can use total or per-person quantities. Only the selected menu allocates Food Inventory and affects carried weight. Resupplies are available from the beginning of their assigned day, not at an exact stop time.</p>
 </section>;
}


