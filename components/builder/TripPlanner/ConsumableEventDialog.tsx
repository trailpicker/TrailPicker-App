"use client";
import PlannerDialog from "@/components/ui/PlannerDialog";
import FormSelect from "@/components/ui/FormSelect";
import {useEffect,useId,useMemo,useRef,useState,type ReactNode} from 'react';
import {Check,Droplets,Flame,Trash2,Utensils,X,ChevronDown,CookingPot,Settings2,Plus,RefreshCw} from 'lucide-react';
import {useTripFoodDraft} from '@/components/builder/TripFoodDraft';
import {MEAL_SLOTS,MEAL_REQUIREMENTS,type FoodPlan,type MealEvent,type MealSlot,type PlannedMeal,type MealRequirement} from '@/lib/food-plan';
import type {PlannerDay,Waypoint} from '@/lib/trip-planner';
import {decodeAnchor} from '@/lib/itinerary-event-anchor';
import type {EventScope} from '@/lib/itinerary-consumables';
import {mealLocationChoices,assignMealLocation} from '@/lib/meal-itinerary';
import {addMealEvent,addMealIngredient,applyMealRecipe,configureMealRepeat,deleteMealEvent,detachRepeatedMeal,mealSlotTitle,syncMealRepeatRules,updateMealEvent,effectiveMealQuantity,mealBalances,removeMealRepeat,recipeFromEvent,validateMealLibrary,emptyMealLibrary,r3,type RepeatOptions,type MealRecipe} from '@/lib/meal-planning';
import {getRemoteMealLibrary,saveMyMeal} from '@/lib/meal-template-actions';
import {foodQuantityLabel,normalizeFoodName} from '@/lib/food-inventory';
import {mealWaterQuantity,mealFuelCoverage,detachRemovedMealFuel} from '@/lib/meal-resources';
import {FUEL_ACTIVITIES,type FuelActivity} from '@/lib/fuel-planning';
import {hasFuelConsumptionEvents,type FuelEvent} from '@/lib/fuel-system';
import type {WaterEvent,WaterEventBalance} from '@/lib/water-system';
import {createConsumablesSources} from '@/lib/consumables-sources';
import type {ConsumablesReport} from '@/lib/consumables-report';
import {editFuelEvent,editWaterEvent} from '@/lib/itinerary-event-edit';
import type {PackLine} from '@/lib/pack-analysis';
import type {AddCategory} from './EventAddMenu';

const field='w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-700/10 disabled:bg-gray-50 disabled:text-gray-500';
const hint='text-xs leading-5 text-gray-500';
const notice='rounded-lg bg-gray-50 px-3 py-2 text-xs leading-5 text-gray-600';
const row='grid grid-cols-1 gap-3 sm:grid-cols-2';
const actions='inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-40';
const newId=()=>crypto.randomUUID();
type Choice={value:string;label:string};
const choices=(values:readonly string[]):Choice[]=>values.map(value=>({value,label:value[0].toUpperCase()+value.slice(1).replaceAll('-',' ')}));
function Select({label,value,options,onChange,disabled=false}:{label:string;value:string;options:readonly Choice[];onChange:(value:string)=>void;disabled?:boolean}){return <label className="block min-w-0 space-y-1.5 text-xs font-semibold text-gray-700"><span>{label}</span><FormSelect className={field} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>{!options.some(o=>o.value===value)&&<option value={value} disabled>{value?'Unavailable':'Select…'}</option>}{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</FormSelect></label>;}
function Input({label,value,onChange,unit,placeholder,max=400,number=false}:{label:string;value:string;onChange:(value:string)=>void;unit?:string;placeholder?:string;max?:number;number?:boolean}){return <label className="block min-w-0 space-y-1.5 text-xs font-semibold text-gray-700"><span>{label}</span><span className="relative block"><input className={`${field} ${unit?'pr-9':''}`} value={value} onChange={e=>onChange(e.target.value)} inputMode={number?'decimal':undefined} maxLength={max} placeholder={placeholder}/>{unit&&<span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-normal text-gray-500">{unit}</span>}</span></label>;}
function Tabs({label,value,options,onChange}:{label:string;value:string;options:Choice[];onChange:(value:string)=>void}){return <div role="group" aria-label={label} className="flex gap-1 rounded-lg bg-gray-100 p-1">{options.map(o=><button key={o.value} type="button" aria-pressed={value===o.value} onClick={()=>onChange(o.value)} className={`min-w-0 flex-1 rounded-md px-1.5 py-2 text-xs font-semibold ${value===o.value?'bg-white text-green-900 shadow-sm':'text-gray-600 hover:bg-white/70'}`}>{o.label}</button>)}</div>;}
function More({children}:{children:ReactNode}){return <details className="group border-t border-gray-100 pt-2"><summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-gray-600 hover:text-green-900 [&::-webkit-details-marker]:hidden">More options<ChevronDown className="h-4 w-4 group-open:rotate-180"/></summary><div className="mt-3 space-y-3">{children}</div></details>;}
function Notes({value,onChange}:{value:string;onChange:(v:string)=>void}){return <label className="block space-y-1.5 text-xs font-semibold text-gray-700">Notes (optional)<textarea rows={2} maxLength={400} className={`${field} resize-y`} value={value} placeholder="Add a note…" onChange={e=>onChange(e.target.value)}/></label>;}
const amount=(s:string,min:number,max:number,nullable=false)=>{if(!s.trim()&&nullable)return null;if(!/^\d+(?:\.\d+)?$|^\.\d+$/.test(s.trim())||!Number.isFinite(Number(s))||Number(s)<min||Number(s)>max)throw Error(`Enter an amount from ${min} to ${max}.`);return Number(s);};
const noChoice=(label:string)=>({value:'',label});
const LOCAL_MEALS_KEY='trailpicker:meal-templates:v112';
function browserMealLibrary(){const raw=localStorage.getItem(LOCAL_MEALS_KEY);return raw?validateMealLibrary(JSON.parse(raw)):emptyMealLibrary();}
const eq=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const optionsFor=(items:readonly {id:string;name:string}[])=>items.map(i=>({value:i.id,label:i.name}));
type Props={category:AddCategory;scope:EventScope;days:PlannerDay[];points:Waypoint[];people:number;packLines:PackLine[];disabled:boolean;initialRefill?:boolean;report?:ConsumablesReport<Waypoint>;onClose:()=>void};
export default function ConsumableEventDialog({category,scope,days,points,people,packLines,disabled,initialRefill,report,onClose}:Props){
 const {plan,commitEventPlan,dirty,saving,save,status}=useTripFoodDraft();
 const [priorWater]=useState(()=>category==='water'?plan.water?.events.find(e=>e.id===scope.eventId):undefined);
 const [priorFuel]=useState(()=>category==='fuel'?plan.fuelPlan?.events?.find(e=>e.id===scope.eventId):undefined);
 const [priorMeal]=useState(()=>category==='food'?plan.mealEvents?.find(e=>e.id===scope.eventId):undefined);
 const [id]=useState(()=>scope.eventId??newId());
 const editing=!!scope.eventId;
 const [day,setDay]=useState(scope.dayId);
 const [anchor,setAnchor]=useState(scope.stopId?`${scope.after?'after':'stop'}:${scope.stopId}`:'');
 const [water,setWater]=useState<WaterEvent>(()=>priorWater??{id,dayId:scope.dayId,position:0,kind:initialRefill?'refill':'consume',liters:0,containerId:'',allocation:initialRefill?'full':'amount',...(initialRefill?{sourceQuality:'unknown'}:{purpose:'other'})});
 const [fuel,setFuel]=useState<FuelEvent>(()=>priorFuel??{id,dayId:scope.dayId,order:0,kind:'consume',supplyId:'auto',grams:null,activity:'other'});
 const [treatmentFuelText,setTreatmentFuelText]=useState(()=>priorWater?.treatmentFuelGrams==null?'':String(priorWater.treatmentFuelGrams));
 const [waterOther,setWaterOther]=useState(false);
 const [treatmentOpen,setTreatmentOpen]=useState(()=>!!priorWater?.treatmentMethod);
 const [quantity,setQuantity]=useState(()=>category==='water'?(priorWater?String(priorWater.liters):''):(priorFuel?.grams==null?'':String(priorFuel.grams)));
 const [mealSource,setMealSource]=useState<'trip'|'saved'|'new'>(()=>priorMeal||plan.mealEvents?.some(e=>e.dayId===scope.dayId)?'trip':'new');
 const [mealId,setMealId]=useState(()=>priorMeal?.id??plan.mealEvents?.find(e=>e.dayId===scope.dayId)?.id??'');
 const [slot,setSlot]=useState<MealSlot>(priorMeal?.slot??'lunch');const [name,setName]=useState(priorMeal?.label??'');
 // All edits (including new inventory foods, repeat rules and fuel budgets) stay
 // local until the existing explicit, token-protected event transaction succeeds.
 const [mealBase]=useState(()=>plan);
 const [mealDraft,setMealDraft]=useState<FoodPlan>(()=>category==='food'&&!editing&&(plan.mealEvents?.length??0)<1500?updateMealEvent(addMealEvent(plan,scope.dayId,'lunch',()=>id,people),id,{stopId:scope.stopId??undefined,waterFromMeal:!plan.water?.events.some(e=>e.dayId===scope.dayId&&e.kind==='consume'&&e.purpose==='cooking'),fuelFromMeal:true}):plan);
 const [newFoodOpen,setNewFoodOpen]=useState(false),[newFoodName,setNewFoodName]=useState('');
 const [saveRecipe,setSaveRecipe]=useState(false);
 const [repeatDraft,setRepeatDraft]=useState<RepeatOptions|null>(null);
 const [fuelInputOpen,setFuelInputOpen]=useState(()=>priorMeal?.fuelGrams!==undefined&&priorMeal.fuelGrams!==0);
 const draftMeal=mealDraft.mealEvents?.find(m=>m.id===id);
 const draftIngredients=mealDraft.meals.filter(m=>m.eventId===id);
 const draftWaterTotal=draftMeal?mealWaterQuantity(mealDraft,draftMeal):null;
 const draftFuelCoverage=draftMeal?mealFuelCoverage(mealDraft,{...draftMeal,fuelFromMeal:true}):'meal';
 const mealFuelMode=draftMeal?.fuelGrams===0&&!fuelInputOpen?'none':fuelInputOpen||draftMeal?.fuelGrams!==undefined?'manual':'unknown';
 const hasManualCooking=!!plan.water?.events.some(e=>e.dayId===day&&e.kind==='consume'&&e.purpose==='cooking');
 const dayMealFuelOwned=!!plan.mealEvents?.some(m=>m.dayId===day&&m.fuelFromMeal&&m.fuelGrams!==0);
 const dayTreatmentFuelOwned=!!plan.water?.events.some(w=>w.dayId===day&&w.treatmentFuelGrams!==undefined&&w.treatmentFuelGrams!==0);
 const draftBalances=useMemo(()=>category==='food'?mealBalances(mealDraft):[],[category,mealDraft]);
 const draftRule=mealDraft.mealRepeats?.find(r=>r.sourceEventId===id);
 const generatedMeal=!!draftMeal?.repeatKey&&!draftRule&&!!mealDraft.mealRepeats?.some(r=>r.id===draftMeal.repeatKey);
 const sortedMealDays=[...days].sort((a,b)=>+new Date(a.date)-+new Date(b.date));
 const [recipeSlot,setRecipeSlot]=useState<MealSlot|undefined>(undefined);
 const [recipes,setRecipes]=useState<MealRecipe[]>([]),[recipeId,setRecipeId]=useState(''),[loading,setLoading]=useState(category==='food'&&!editing),[recipeError,setRecipeError]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[savedNotice,setSavedNotice]=useState(''),[convert,setConvert]=useState(false),[removeConfirm,setRemoveConfirm]=useState(false),[direction,setDirection]=useState<-1|1|undefined>();
 const lock=useRef(false),titleId=useId();
 useEffect(()=>{if(category!=='food'||editing)return;let active=true;void getRemoteMealLibrary().then(result=>{if(active){const list=(result?.library??browserMealLibrary()).recipes;setRecipes(list);setRecipeId(list[0]?.id??'');}}).catch(()=>{if(active)setRecipeError('Could not load My Meals.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[category,editing]);
 const context={days:days.map(d=>d.id),points};
 const pointId=anchor?anchor.slice(anchor.indexOf(':')+1):null;
 const point=points.find(p=>p.id===pointId);
 const isAfter=anchor.startsWith('after:');
 const refillAllowed=!isAfter&&(!pointId||point?.kind==='water'||point?.kind==='resupply');
 const location=point?`${isAfter?'After':'At'} ${point.name}`:'Unplaced daily event';
 const title=category==='food'?(editing?'Edit meal':'Assign meal'):category==='water'&&(initialRefill||priorWater?.kind==='refill')?(editing?'Edit refill':'Plan refill'):`${editing?'Edit':'Add'} ${category} event`;
 const Icon=category==='food'?Utensils:category==='water'?Droplets:Flame;
 const iconColor=category==='food'?'text-green-800':category==='water'?'text-sky-700':'text-orange-600';
 const containers=plan.water?.containers??[];
 const waterSources=containers.filter(c=>water.kind==='consume'?c.kind==='clean':water.kind==='treat'?c.kind==='untreated':true);
 const source=containers.find(c=>c.id===water.containerId);
 const cleanContainers=containers.filter(c=>c.kind==='clean');
 const pooled=water.allocation!==undefined;
 const simpleWater=water.kind==='refill'||water.kind==='consume';
 const refillTreatmentAllowed=water.kind==='refill'&&(pooled||source?.kind==='clean');
 const filters=plan.water?.filters??[], treatmentSupplies=plan.water?.treatmentSupplies??[];
 const selectedTreatment=water.filterId?`filter:${water.filterId}`:water.treatmentSupplyId?`chemical:${water.treatmentSupplyId}`:'';
 const clearTreatment={treatmentMethod:undefined,filterId:undefined,treatmentSupplyId:undefined,filterCapacityUntracked:undefined,treatmentGearItemId:undefined,treatmentWaitMinutes:undefined} as const;
 const waterQuantity=water.allocation==='full'?0:Number(quantity);
 const canUseWater=containers.length>0&&(!pooled||cleanContainers.length>0);
 const targets=containers.filter(c=>c.id!==source?.id&&(water.kind==='treat'?c.kind==='clean':c.kind===source?.kind));
 const fuelSupplies=plan.fuelPlan?.supplies??[];
 const hasPickupFuel=!!plan.resupplyPlan?.events.some(e=>e.fuelInventoryLinked&&!['draft','missed','cancelled'].includes(e.status)&&e.lines.some(l=>l.category==='fuel'&&(['collected','partially-collected'].includes(e.status)?l.receivedQuantity:l.quantity)!==0));
 const canUseFuel=fuelSupplies.length>0||fuel.kind==='consume'&&hasPickupFuel;
 const manual=category==='fuel'&&fuel.kind==='consume'&&plan.fuelPlan&&!hasFuelConsumptionEvents(plan.fuelPlan,day)?plan.fuelPlan.days.find(d=>d.dayId===day&&d.gramsUsed!==null):undefined;
 const tripMeals=(plan.mealEvents??[]).filter(m=>m.dayId===day);
 const chosenMeal=tripMeals.find(m=>m.id===mealId);
 const blocked=disabled||saving||dirty||busy;
 // Preview the candidate using the exact same canonical ledger as the saved report.
 // No transactions are persisted until submit succeeds.
 let waterPreview:WaterEventBalance|undefined;
 let previewUncertain=false;
 let previewAfterStatus:"estimated"|"conditional"|"unknown"="estimated";
 let previewBeforeStatus:"estimated"|"conditional"|"unknown"="estimated";
 if(category==='water'&&water.kind==='refill'&&report&&canUseWater&&refillAllowed&&(water.allocation==='full'||Number.isFinite(waterQuantity)&&waterQuantity>0)){
  try{
   const candidate=editWaterEvent(plan,context,priorWater,{...water,...decodeAnchor(anchor),dayId:day,liters:waterQuantity},direction);
   const preview=createConsumablesSources(candidate,report.dayIds,report.route,report.waterContext);
   waterPreview=preview.water.eventBalances?.find(b=>b.id===id);
   previewBeforeStatus=preview.waterEventBalanceStatus(day,id,true);
   previewAfterStatus=preview.waterEventBalanceStatus(day,id);
   previewUncertain=previewBeforeStatus==="unknown";
  }catch{/* Incomplete editor input has no reliable preview. */}
 }
 const stale=editing&&!priorWater&&!priorFuel&&!priorMeal;
 function patchWater(patch:Partial<WaterEvent>){setWater(v=>({...v,...patch}));setError('');}
 function patchFuel(patch:Partial<FuelEvent>){setFuel(v=>({...v,...patch}));setError('');}
 function changeWaterKind(kind:WaterEvent['kind']){setTreatmentOpen(false);const src=containers.find(c=>kind==='consume'?c.kind==='clean':kind==='treat'?c.kind==='untreated':true);setWater({id,dayId:day,position:priorWater?.position??0,kind,liters:0,containerId:kind==='consume'||kind==='refill'?'':src?.id??'',...(kind==='consume'||kind==='refill'?{allocation:kind==='refill'?'full' as const:'amount' as const}:{}),note:water.note,...(kind==='consume'?{purpose:'other'}:kind==='refill'?{sourceQuality:'unknown'}:kind==='treat'?{treatmentMethod:'filter'}:{})});setError('');}
 function changeFuelKind(kind:'consume'|'discard'){setFuel({id,dayId:day,order:priorFuel?.order??0,kind,supplyId:kind==='consume'?'auto':fuelSupplies.find(s=>s.id===fuel.supplyId)?.id??fuelSupplies[0]?.id??'',notes:fuel.notes,...(kind==='consume'?{grams:null,activity:'other' as const}:{})});setConvert(false);setError('');}
 function locations(nextDay:string):Choice[]{const list=category==='food'?mealLocationChoices(points,days,nextDay):points.filter(p=>p.dayId===nextDay);return [noChoice('Unplaced daily event'),...list.flatMap(p=>[...(category==='water'&&water.kind==='refill'&&!['water','resupply'].includes(p.kind)?[]:[{value:`stop:${p.id}`,label:`At ${p.name}`}]),...(category!=='food'&&!(category==='water'&&water.kind==='refill')?[{value:`after:${p.id}`,label:`After ${p.name}`}]:[])])];}
 function moveDay(v:string){setDay(v);setAnchor('');setDirection(undefined);setConvert(false);setError('');}
 function assertMeal(current:FoodPlan,meal:MealEvent|undefined){if(meal&&!eq(current.mealEvents?.find(e=>e.id===meal.id),meal))throw Error('This meal changed while the editor was open. Cancel and reopen it.');}
 function changeMealDraft(change:(draft:FoodPlan)=>FoodPlan,detach=true){
  try{let next=mealDraft;if(detach&&generatedMeal)next=detachRepeatedMeal(next,id);next=change(next);setMealDraft(next);setError('');return true;}catch(cause){setError(cause instanceof Error?cause.message:'Could not update meal.');return false;}
 }
 function patchMeal(patch:Partial<MealEvent>){changeMealDraft(p=>updateMealEvent(p,id,patch));}
 function changeMealName(v:string){setName(v);patchMeal({label:v});}
 function changeMealSlot(v:MealSlot){setSlot(v);patchMeal({slot:v});}
 function changeMealLocation(v:string){setAnchor(v);changeMealDraft(p=>updateMealEvent(p,id,{stopId:v?v.slice(v.indexOf(':')+1):undefined}),false);}
 function addIngredient(foodId:string){const food=mealDraft.foods.find(f=>f.id===foodId);return food?changeMealDraft(p=>addMealIngredient(p,id,foodId,food.unitType==='g'?50:1,newId)):false;}
 function patchIngredient(ingredientId:string,patch:Partial<PlannedMeal>){changeMealDraft(p=>({...p,meals:p.meals.map(m=>m.id===ingredientId?{...m,...patch}:m)}));}
 function addNewFood(){const label=newFoodName.trim();if(!label)return;try{
  const existing=mealDraft.foods.find(f=>normalizeFoodName(f.name)===normalizeFoodName(label));
  if(existing){if(!addIngredient(existing.id))return;}
  else{if(mealDraft.foods.length>=150)throw Error('Food Inventory is full. Choose an existing food.');const foodId=newId();if(!changeMealDraft(p=>addMealIngredient({...p,foods:[...p.foods,{id:foodId,name:label,startingUnits:0,gramsPerUnit:null,countInPack:true,unitType:'item'}]},id,foodId,1,newId)))return;}
  setNewFoodName('');setNewFoodOpen(false);
 }catch(cause){setError(cause instanceof Error?cause.message:'Could not add food.');}}
 function openRepeat(){setRepeatDraft(repeatDraft?null:{firstDayId:draftRule?.firstDayId??day,lastDayId:draftRule?.followTripEnd?sortedMealDays.at(-1)?.id??day:draftRule?.lastDayId??sortedMealDays.at(-1)?.id??day,weekdays:draftRule?.weekdays??[0,1,2,3,4,5,6],skipDayIds:draftRule?.skipDayIds??[],followTripEnd:draftRule?.followTripEnd??true});}
 async function saveMealRecipe(recipe:MealRecipe){
  const remote=await getRemoteMealLibrary();if(remote){await saveMyMeal(recipe);return;}
  const library=browserMealLibrary();
  if(library.recipes.length>=80)throw Error('My Meals is full (80 recipes).');
  localStorage.setItem(LOCAL_MEALS_KEY,JSON.stringify(validateMealLibrary({version:1,recipes:[...library.recipes,recipe]})));
 }
 function requestClose(){if(!lock.current)onClose();}
 async function submit(remove=false){if(lock.current||blocked||stale||savedNotice)return;lock.current=true;setBusy(true);setError('');let missing:string[]=[];let recipeToSave:MealRecipe|undefined;
  try{
  let savedRecipe:MealRecipe|undefined;
  if(category==='food'&&!editing&&mealSource==='saved'){
    const remote=await getRemoteMealLibrary();savedRecipe=(remote?.library??browserMealLibrary()).recipes.find(r=>r.id===recipeId);
    if(!savedRecipe||!eq(savedRecipe,recipes.find(r=>r.id===recipeId)))throw Error('This saved recipe changed. Cancel and reopen the editor.');
  }
  await commitEventPlan(current=>{
   if(category==='water'){
    if(remove)return editWaterEvent(current,context,priorWater,null);
    if(waterOther&&['consume','refill'].includes(water.kind))throw Error('Choose a water action.');
    if(water.kind==='refill'&&!refillAllowed)throw Error('Choose a mapped water or resupply stop, or leave the refill unplaced.');
    const liters=water.allocation==='full'?0:amount(quantity,.001,pooled?2400:100)!;
    const associated=water.kind==='treat'&&water.treatmentMethod==='boil'&&water.treatmentFuelGrams!==undefined;
    if(associated&&water.treatmentFuelAmountBasis==='estimate'&&priorWater&&liters!==priorWater.liters)throw Error('Treatment quantity changed. Update or clear the fuel amount.');
    const next:WaterEvent={...water,...decodeAnchor(anchor),dayId:day,liters,treatmentFuelGrams:associated?amount(treatmentFuelText,0,100000,true):undefined,treatmentFuelAmountBasis:associated?water.treatmentFuelAmountBasis:undefined};
    return editWaterEvent(current,context,priorWater,next,direction);
   }
   if(category==='fuel'){
    if(remove)return editFuelEvent(current,context,priorFuel,null,false);
    const next:FuelEvent={...fuel,...decodeAnchor(anchor),dayId:day,mealEventId:undefined,time:undefined,...(fuel.kind==='consume'?{grams:manual&&convert?manual.gramsUsed:amount(quantity,0,100000,true),...(manual&&convert?{activity:undefined,amountBasis:undefined}:{})}:{})};
    return editFuelEvent(current,context,priorFuel,next,convert,direction);
   }
   if(!context.days.includes(day)||pointId&&!mealLocationChoices(points,days,day).some(p=>p.id===pointId))throw Error('Choose a valid meal location.');
   let next=current;
   if(editing&&priorMeal&&remove){assertMeal(current,priorMeal);const repeat=current.mealRepeats?.find(r=>r.id===(priorMeal.repeatKey??priorMeal.overrideKey)&&r.sourceEventId!==priorMeal.id);if(repeat){const removed=deleteMealEvent(current,priorMeal.id);return detachRemovedMealFuel(configureMealRepeat(removed,repeat.sourceEventId,days,{...repeat,skipDayIds:[...new Set([...repeat.skipDayIds,priorMeal.dayId])]},newId));}return detachRemovedMealFuel(deleteMealEvent(current,priorMeal.id));}
   if(editing||mealSource==='new'){
    if(!draftMeal)throw Error('Meal event limit reached (1,500).');
    if(!eq(current,mealBase))throw Error('The trip supplies changed while this editor was open. Cancel and reopen it.');
    if(editing&&!name.trim())throw Error('Enter a meal name.');
    next=updateMealEvent(mealDraft,id,{label:name.trim()||mealSlotTitle[slot],slot,stopId:pointId??undefined,fuelFromMeal:true});
    if(repeatDraft)next=configureMealRepeat(next,id,days,repeatDraft,newId);
    const event=next.mealEvents!.find(e=>e.id===id)!;
    if(next.meals.filter(m=>m.eventId===id).some(m=>!Number.isFinite(m.units)||m.units<.01||effectiveMealQuantity(next,event,m.units)>10000))throw Error('Enter valid ingredient quantities; total group quantity cannot exceed 10,000 units.');
    missing=next.foods.filter(f=>!current.foods.some(old=>old.id===f.id)).map(f=>f.name);
    if(saveRecipe){if(!draftIngredients.length)throw Error('Add ingredients before saving to My Meals.');recipeToSave=recipeFromEvent(next,id,newId);}
   }
   else if(mealSource==='trip'){if(!chosenMeal)throw Error('Choose a trip meal.');assertMeal(current,chosenMeal);next=assignMealLocation(current,{dayId:day,stopId:pointId,mealEventId:mealId,people},newId).plan;}
   else if(mealSource==='saved'){const recipe=savedRecipe;if(!recipe)throw Error('Choose a saved recipe.');const applied=applyMealRecipe(current,recipe,day,newId);missing=applied.createdFoods;const meal=applied.plan.mealEvents!.at(-1)!;next=updateMealEvent(applied.plan,meal.id,{slot:recipeSlot??recipe.slot,stopId:pointId??undefined,waterFromMeal:!current.water?.events.some(e=>e.dayId===day&&e.kind==='consume'&&e.purpose==='cooking'),fuelFromMeal:true});}
   return detachRemovedMealFuel(syncMealRepeatRules(next,days,newId));
  });const messages:string[]=[];if(missing.length)messages.push(`Meal saved. Add packed quantities for ${missing.join(', ')} in Inventory; new ingredients have zero stock.`);if(recipeToSave){try{await saveMealRecipe(recipeToSave);messages.push('Saved to My Meals.');}catch(cause){messages.push(`Meal saved to trip, but not to My Meals: ${cause instanceof Error?cause.message:'Could not save recipe.'}`);}}if(messages.length)setSavedNotice(messages.join(' '));else onClose();
  }catch(cause){setError(cause instanceof Error?cause.message:'Could not save this event. Try again.');}finally{lock.current=false;setBusy(false);}}
 return <PlannerDialog labelledBy={titleId} size={category==='food'?'xl':'md'} onDismiss={()=>{if(!lock.current)onClose();}}>
 <form className="space-y-4 p-4 sm:p-5" onSubmit={e=>{e.preventDefault();void submit();}}>
 <div className="flex items-start justify-between gap-2"><div><h3 id={titleId} className="flex items-center gap-2 text-base font-semibold text-gray-900"><Icon className={`h-4 w-4 ${iconColor}`}/>{title}</h3><p className="mt-1 text-xs text-gray-500">{location}</p></div><button type="button" aria-label="Close event editor" disabled={busy} onClick={requestClose} className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100"><X className="h-4 w-4"/></button></div>
 {savedNotice?<p role="status" className={notice}>{savedNotice}</p>:<fieldset disabled={busy||disabled||stale} className="min-w-0 space-y-4">
 {category==='water'&&<>
  <Tabs label="Water action" value={waterOther||!['consume','refill'].includes(water.kind)?'other':water.kind} options={[{value:'consume',label:'Use water'},...(refillAllowed?[{value:'refill',label:'Refill'}]:[]),{value:'other',label:'Other'}]} onChange={v=>{setWaterOther(v==='other');if(v==='other'){if(['consume','refill'].includes(water.kind))changeWaterKind('transfer');}else if(v!==water.kind)changeWaterKind(v as WaterEvent['kind']);}}/>
  {!['consume','refill'].includes(water.kind)&&<Select label="Action" value={water.kind} options={[{value:'transfer',label:'Transfer between containers'},{value:'treat',label:'Treat water'},{value:'discard',label:'Discard water'}]} onChange={v=>changeWaterKind(v as WaterEvent['kind'])}/>}
  {!containers.length?<p className={notice}>Add a water container in Inventory first.</p>:<>
  {water.kind==='refill'&&<>
   <div className="space-y-2"><p className="text-xs font-medium text-gray-700">Refill amount</p><div role="group" aria-label="Refill amount" className="grid grid-cols-2 gap-2">
    {[{value:'full',label:'Fill all containers',detail:'Automatically fill clean-water capacity'},{value:'amount',label:'Custom amount',detail:'Enter how much to add'}].map(o=>{const selected=(water.allocation==='full'?'full':'amount')===o.value;return <button key={o.value} type="button" aria-label={o.label} aria-pressed={selected} onClick={()=>patchWater({allocation:o.value==='full'?'full':pooled?'amount':undefined,...(o.value==='full'?{containerId:'',sourceQuality:water.sourceQuality==='untreated'?'unknown':water.sourceQuality}: {})})} className={`flex min-h-[76px] flex-col items-start justify-center gap-1 rounded-[10px] border px-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-green-800 ${selected?'border-green-300 bg-green-50 text-green-800':'border-gray-200 bg-white text-gray-800 hover:bg-gray-50'}`}><span className="text-sm font-semibold">{o.label}</span><span className="text-[11px] font-normal leading-4 text-gray-500">{o.detail}</span></button>;})}
   </div></div>

  </>}
  {water.allocation!=='full'&&<Input label="Amount" value={quantity} onChange={setQuantity} unit="L" number placeholder="0.00"/>}
  {!simpleWater&&<Select label="Container" value={water.containerId} options={waterSources.map(c=>({value:c.id,label:`${c.name} (${c.kind})`}))} onChange={v=>patchWater({containerId:v,targetContainerId:undefined})}/>}
  {refillTreatmentAllowed&&<section className="space-y-2 border-t border-gray-100 pt-3">
    <div className="flex items-center justify-between gap-2"><div className="flex items-baseline gap-2"><h4 className="text-sm font-semibold text-gray-900">Treatment</h4><span className="text-xs text-gray-500">Optional</span></div>{treatmentOpen?<button type="button" aria-label="Remove planned treatment" onClick={()=>{setTreatmentOpen(false);patchWater(clearTreatment);}} className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100"><X className="h-4 w-4"/></button>:<button type="button" className="rounded-md px-2 py-1 text-xs font-semibold text-green-800 hover:bg-green-50" onClick={()=>setTreatmentOpen(true)}>+ Add treatment</button>}</div>
    {treatmentOpen&&<><FormSelect aria-label="Treatment equipment" className={field} value={selectedTreatment} onChange={e=>{const value=e.target.value;const filter=filters.find(f=>`filter:${f.id}`===value);const supply=treatmentSupplies.find(t=>`chemical:${t.id}`===value);patchWater({...clearTreatment,...(filter?{treatmentMethod:'filter',filterId:filter.id,filterCapacityUntracked:water.filterId===filter.id?water.filterCapacityUntracked:undefined}:supply?{treatmentMethod:'chemical',treatmentSupplyId:supply.id}:{})});}}><option value="">Select treatment equipment</option>{filters.map(f=><option key={`filter:${f.id}`} value={`filter:${f.id}`}>{f.name} · Filter</option>)}{treatmentSupplies.map(t=><option key={`chemical:${t.id}`} value={`chemical:${t.id}`}>{t.name} · Chemical treatment</option>)}</FormSelect>
      {!filters.length&&!treatmentSupplies.length?<p className={hint}>Add treatment equipment or supplies in Inventory.</p>:selectedTreatment&&<p className={hint}>{waterPreview&&previewAfterStatus!=='unknown'?`Planned treatment for ${Number(waterPreview.fulfilledLiters.toFixed(2))} L of refill water.`:'Treatment applies to the projected refill amount.'}</p>}
      {selectedTreatment&&<p className={hint}>Planned treatment is not a water safety verification. Check equipment suitability and source quality.</p>}
    </>}
  </section>}
  {water.kind==='refill'&&<div className="space-y-3 rounded-[10px] border border-gray-100 bg-gray-50 px-3.5 py-3 text-sm">
    <div className="grid grid-cols-2 gap-3"><div><p className="text-xs text-gray-500">Before refill</p><p className="mt-1 text-xl font-semibold tabular-nums text-gray-900">{previewUncertain||waterPreview?.cleanBeforeLiters==null?'Unknown':`${Number(waterPreview.cleanBeforeLiters.toFixed(2))} L`}</p>{previewBeforeStatus==='conditional'&&<p className={hint}>Conditional</p>}</div><div><p className="text-xs text-gray-500">Clean-water capacity</p><p className="mt-1 text-xl font-semibold tabular-nums text-gray-900">{Number(cleanContainers.reduce((n,c)=>n+c.capacityL,0).toFixed(2))} L</p></div></div>
    {waterPreview&&<div className="space-y-2 border-t border-gray-200 pt-3"><div className="flex justify-between gap-2"><span className="text-xs text-gray-600">Projected refill</span><strong>{waterPreview.sourceAvailability==='unavailable'?'+0 L':previewAfterStatus==='unknown'?'Unknown':`+${Number(waterPreview.fulfilledLiters.toFixed(2))} L`}</strong></div><div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-gray-600">Estimated water after refill</span><strong className="text-xl tabular-nums text-green-800">{previewAfterStatus==='unknown'?'Unknown':`${Number(waterPreview.cleanAfterLiters.toFixed(2))} L`}</strong></div>
    {waterPreview.overflowLiters>0&&<p className="text-xs text-amber-800">Requested refill exceeds available capacity by {waterPreview.overflowLiters} L.</p>}
    {waterPreview.shortfallLiters>0&&water.treatmentMethod&&<p className="text-xs text-amber-800">Recorded treatment capacity cannot cover the full refill ({waterPreview.shortfallLiters} L short).</p>}
    {waterPreview.sourceAvailability==='unavailable'?<p className="text-xs text-amber-800">Source unavailable. No water is credited.</p>:previewAfterStatus==='unknown'?<p className="text-xs text-amber-800">An earlier water event or route segment is uncertain.</p>:<p className={hint}>{previewAfterStatus==='conditional'?'Conditional estimate. ':''}Check current availability and appropriate treatment before relying on this refill.</p>}
    </div>}
    {!waterPreview&&<p className={hint}>Check current availability and appropriate treatment before relying on this refill.</p>}
  </div>}

  {pooled&&!cleanContainers.length&&<p className={notice}>Add a clean-water container, or choose an individual container in More options.</p>}
  {water.kind==='consume'&&<Select label="Water use" value={water.purpose??'other'} options={[{value:'drinking',label:report?.sources.automation?.automaticDrinking!==false?'Extra drinking':'Drinking'},{value:'cooking',label:'Cooking'},...choices(['hot-drink','cleaning','other'])]} onChange={v=>patchWater({purpose:v as WaterEvent['purpose']})}/>}
  {water.kind==='consume'&&water.purpose==='drinking'&&report?.sources.automation?.automaticDrinking!==false&&<p className={hint}>This is added to your automatic drinking estimate. Turn automatic drinking off in Settings to plan all drinking manually.</p>}
  {water.kind==='consume'&&water.purpose==='cooking'&&plan.mealEvents?.some(m=>m.dayId===water.dayId&&m.waterFromMeal&&m.waterLiters!==0)&&<p className={hint}>Meal preparation water is already included for some meals on this day. Only add separate cooking water for use not covered by those meals.</p>}
  {(water.kind==='transfer'||water.kind==='treat')&&<Select label="Destination container" value={water.targetContainerId??''} options={[noChoice('Choose destination'),...optionsFor(targets)]} onChange={v=>patchWater({targetContainerId:v||undefined})}/>}
  {water.kind==='treat'&&<Select label="Treatment method" value={water.treatmentMethod??''} options={[noChoice('Unspecified'),...choices(['filter','chemical','boil','uv','other'])]} onChange={v=>patchWater({treatmentMethod:v as WaterEvent['treatmentMethod']||undefined,treatmentSupplyId:undefined,filterId:undefined,treatmentGearItemId:undefined,treatmentFuelGrams:v==='boil'?water.treatmentFuelGrams:undefined,treatmentFuelAmountBasis:v==='boil'?water.treatmentFuelAmountBasis:undefined})}/>}
  {water.kind==='treat'&&water.treatmentMethod==='boil'&&<section className="space-y-2 border-t border-gray-100 pt-3"><label className="flex items-center gap-2 text-xs font-semibold text-gray-700"><input type="checkbox" checked={water.treatmentFuelGrams!==undefined} onChange={e=>{setTreatmentFuelText('');patchWater({treatmentFuelGrams:e.target.checked?null:undefined,treatmentFuelAmountBasis:undefined});}}/> Include associated fuel in plan</label>{water.treatmentFuelGrams!==undefined&&<><Input label="Fuel amount" unit="g" number placeholder="Unknown" value={treatmentFuelText} onChange={v=>{setTreatmentFuelText(v);patchWater({treatmentFuelAmountBasis:'manual'});}}/>{water.treatmentFuelAmountBasis==='estimate'&&<p className={hint}>Saved estimate. Update or clear the amount if treatment quantity changes.</p>}<p className={hint}>Planning amount only; does not verify treatment effectiveness. {plan.fuelPlan?.days.some(d=>d.dayId===day&&d.gramsUsed!=null)?'Existing daily fuel total takes precedence.':'Do not also record this amount as a separate fuel event.'}</p></>}</section>}
  <More>{simpleWater&&<><Select label="Container allocation" value={pooled?'shared':water.containerId} options={[{value:'shared',label:'Automatically allocate clean water'},...waterSources.map(c=>({value:c.id,label:`${c.name} (${c.kind})`}))]} onChange={v=>{if(v==='shared')patchWater({containerId:'',allocation:water.allocation==='full'?'full':'amount',...(water.kind==='refill'?{sourceQuality:water.sourceQuality==='untreated'?'unknown':water.sourceQuality}: {})});else {const untreated=containers.find(c=>c.id===v)?.kind==='untreated';if(water.kind==='refill'&&untreated)setTreatmentOpen(false);patchWater({containerId:v,allocation:undefined,...(water.kind==='refill'?{sourceQuality:untreated?'untreated':'unknown',...(untreated?clearTreatment:{})}:{})});}}}/>{water.kind==='refill'&&<Select label="Source quality" value={water.sourceQuality??'unknown'} options={[{value:'unknown',label:'Unknown / unverified'},...(pooled||source?.kind==='clean'?[{value:'verified-potable',label:'Confirmed potable (manual)'}]:[{value:'untreated',label:'Untreated'}])]} onChange={v=>patchWater({sourceQuality:v as WaterEvent['sourceQuality']})}/>}</>}{water.kind==='treat'&&<><Select label="Treatment gear" disabled={!water.treatmentMethod} value={water.treatmentGearItemId??''} options={[noChoice('Not linked'),...packLines.map(p=>({value:p.id,label:p.name}))]} onChange={v=>patchWater({treatmentGearItemId:v||undefined})}/><Input label="Planned wait (minutes)" number value={String(water.treatmentWaitMinutes??0)} onChange={v=>patchWater({treatmentWaitMinutes:v.trim()?Number(v):undefined})}/>{water.treatmentMethod==='filter'&&<Select label="Filter lifetime record" value={water.filterId??''} options={[noChoice('Not tracked'),...optionsFor(plan.water?.filters??[])]} onChange={v=>patchWater({filterId:v||undefined})}/ >}{water.treatmentMethod==='chemical'&&<Select label="Treatment supply" value={water.treatmentSupplyId??''} options={[noChoice('Not tracked'),...optionsFor(plan.water?.treatmentSupplies??[])]} onChange={v=>patchWater({treatmentSupplyId:v||undefined})}/>}</>}<Notes value={water.note??''} onChange={v=>patchWater({note:v||undefined})}/>{editing&&(water.kind==='refill'?<div className="space-y-3 border-t border-gray-100 pt-3"><p className="text-xs font-semibold text-gray-700">Placement</p>{renderPlacement()}</div>:renderPlacement())}</More></>}
 </>}
 {category==='fuel'&&<>{fuel.kind==='resupply'?<p className={notice}>Existing supply arrival. Its supply cannot be changed here.</p>:<Select label="Activity" value={fuel.kind==='discard'?'discard':fuel.activity??'other'} options={[...FUEL_ACTIVITIES,{value:'discard',label:'Discard empty container'}]} onChange={v=>{if(v==='discard'){if(fuel.kind!=='discard')changeFuelKind('discard');}else if(fuel.kind!=='consume'){changeFuelKind('consume');patchFuel({activity:v as FuelActivity});}else patchFuel({activity:v as FuelActivity});}}/>}
 {!canUseFuel?<p className={notice}>{hasPickupFuel?'Resupply fuel is available for automatic allocation.':'Add a fuel supply in Inventory first.'}</p>:<>{fuel.kind!=='consume'&&<Select label="Fuel supply" value={fuel.supplyId} disabled={fuel.kind==='resupply'} options={optionsFor(fuelSupplies)} onChange={v=>patchFuel({supplyId:v,preferredSupplyId:undefined})}/>}
 {fuel.kind==='consume'&&<>{manual?<label className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900"><input type="checkbox" checked={convert} onChange={e=>setConvert(e.target.checked)}/>Convert the existing {manual.gramsUsed} g daily total to this event, without changing the amount.{dayMealFuelOwned&&<span className="block">Resolve the overlapping meal fuel and daily total before converting this total.</span>}{dayTreatmentFuelOwned&&<span className="block">Clear associated treatment fuel first so the total is not counted twice.</span>}</label>:<><Input label="Fuel consumption" unit="g" number placeholder="Unknown" value={quantity} onChange={v=>{setQuantity(v);patchFuel({amountBasis:'manual'});}}/>{fuel.amountBasis==='estimate'&&<p className={hint}>Saved estimate. Edit the amount to override it.</p>}<p className={hint}>Blank = unknown. This is additional use; meal-owned fuel is already included.</p></>}</>}
 {fuel.kind==='discard'&&<p className={notice}>Only for an empty container. This records a planned discard.</p>}
 <More>{fuel.kind==='consume'&&<><Select label="Fuel supply" value={manual&&convert?'auto':fuel.supplyId} disabled={!!manual&&convert} options={[{value:'auto',label:'Automatically allocate'},...optionsFor(fuelSupplies)]} onChange={v=>patchFuel({supplyId:v,preferredSupplyId:undefined})}/>{fuel.supplyId==='auto'&&(fuelSupplies.length>1||fuel.preferredSupplyId)&&<Select label="Preferred supply" value={fuel.preferredSupplyId??''} options={[noChoice('Any available supply'),...optionsFor(fuelSupplies)]} onChange={v=>patchFuel({preferredSupplyId:v||undefined})}/>} </>}<Notes value={fuel.notes??''} onChange={v=>patchFuel({notes:v||undefined})}/>{editing&&renderPlacement()}</More></>}
 </>}
 {category==='food'&&<>
  {!editing&&<><Tabs label="Meal source" value={mealSource} options={[{value:'trip',label:'Trip meals'},{value:'saved',label:'My Meals'},{value:'new',label:'New meal'}]} onChange={v=>setMealSource(v as typeof mealSource)}/>{mealSource==='trip'?(tripMeals.length?<><Select label="Trip meal" value={mealId} options={tripMeals.map(m=>({value:m.id,label:`${m.label} · ${mealSlotTitle[m.slot]}`}))} onChange={setMealId}/>{chosenMeal?.stopId&&chosenMeal.stopId!==pointId&&<p className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">Currently assigned to {points.find(p=>p.id===chosenMeal.stopId)?.name??'another stop'}. Assigning will move it.</p>}</>:<p className={notice}>No trip meals on this day. Create a new meal.</p>):mealSource==='saved'?<>{recipes.length?<Select label="Saved recipe" value={recipeId} options={recipes.map(r=>({value:r.id,label:`${r.name} · ${mealSlotTitle[r.slot]}`}))} onChange={v=>{setRecipeId(v);setRecipeSlot(undefined);}}/>:<p className={notice}>{loading?'Loading saved recipes…':recipeError||'No saved recipes. Create one in Profile → My Meals.'}</p>}{recipes.length>0&&<Select label="Meal type" value={recipeSlot??recipes.find(r=>r.id===recipeId)?.slot??'lunch'} options={MEAL_SLOTS.map(v=>({value:v,label:mealSlotTitle[v]}))} onChange={v=>setRecipeSlot(v as MealSlot)}/>}<p className={hint}>Saved preparation water is imported. {hasManualCooking?'Existing cooking-water events remain separate.':'Water is included in the meal.'} Fuel remains unspecified until edited, unless already covered by a daily total.</p><a href="/profile/meals" className="text-xs font-semibold text-green-900 hover:underline">Manage My Meals</a></>:null}</>}
  {(editing||mealSource==='new')&&<>
   {!draftMeal?<p className={notice}>Meal event limit reached (1,500).</p>:<>
   <div className={row}><Select label="Type" value={slot} options={MEAL_SLOTS.map(v=>({value:v,label:mealSlotTitle[v]}))} onChange={v=>changeMealSlot(v as MealSlot)}/><Input label={editing?'Name':'Name (optional)'} value={name} onChange={changeMealName} max={80} placeholder="e.g. Wraps"/>
   {draftMeal.audience==='person'?<div className={hint}>Servings · 1 person</div>:<label className="block space-y-1.5 text-xs font-semibold text-gray-700">Servings<input className={field} type="number" min="1" max="100" value={draftMeal.serves} onChange={e=>patchMeal({serves:Math.max(1,Math.min(100,Math.round(Number(e.target.value)||1)))})}/></label>}
   <Select label="Ingredient quantities" value={draftMeal.portionMode??'total'} options={[{value:'per-person',label:'Per person'},{value:'total',label:'Total for meal'}]} onChange={v=>patchMeal({portionMode:v as 'total'|'per-person'})}/></div>
   {editing&&<Select label="Itinerary placement" value={anchor} options={locations(day)} onChange={changeMealLocation}/>}
   {generatedMeal&&<p className={notice}>This meal repeats from another day. Changing its details will make this day an independent exception.</p>}
   <section className="space-y-3 border-t border-gray-100 pt-3"><h4 className="text-sm font-semibold text-gray-900">Ingredients</h4>
   {!draftIngredients.length&&<p className="rounded-lg border border-dashed border-gray-200 py-3 text-center text-xs text-gray-500">No ingredients added</p>}
   {draftIngredients.map(m=>{const food=mealDraft.foods.find(f=>f.id===m.foodId);const b=draftBalances.find(b=>b.foodId===m.foodId);return <div key={m.id} className="space-y-1.5"><div className="flex items-end gap-2"><div className="min-w-0 flex-1"><Select label="Food" value={m.foodId} options={optionsFor(mealDraft.foods)} onChange={v=>patchIngredient(m.id,{foodId:v,units:mealDraft.foods.find(f=>f.id===v)?.unitType==='g'?50:1})}/></div><label className="block w-24 space-y-1.5 text-xs font-semibold text-gray-700">Quantity<input aria-label={`${food?.name??'Food'} meal quantity`} className={field} type="number" min="0.01" max="10000" step="any" value={m.units} onChange={e=>patchIngredient(m.id,{units:r3(Math.max(.01,Math.min(10000,Number(e.target.value)||.01)))})}/></label><span className="pb-3 text-xs text-gray-500">{food?.unitType==='g'?'g':food?foodQuantityLabel(food,1).replace(/^1 /,''):''}</span><button type="button" aria-label="Remove ingredient" className={`${actions} border border-gray-200 text-gray-500`} onClick={()=>{changeMealDraft(p=>({...p,meals:p.meals.filter(i=>i.id!==m.id)}));if(draftIngredients.length===1)setSaveRecipe(false);}}><Trash2 className="h-4 w-4"/></button></div>
   {food&&<p className={`text-xs ${b&&b.shortfall>0?'text-amber-800':'text-gray-500'}`}>{foodQuantityLabel(food,effectiveMealQuantity(mealDraft,draftMeal,m.units))} total{b?` · ${foodQuantityLabel(food,b.unassigned)} unassigned`:''}</p>}</div>;})}
   <div className="flex flex-wrap items-end gap-2"><div className="min-w-[10rem] flex-1"><Select label="Select food" value="" options={[noChoice('Select food'),...optionsFor(mealDraft.foods)]} onChange={addIngredient}/></div><button type="button" className={`${actions} border border-gray-200 text-gray-700`} aria-expanded={newFoodOpen} onClick={()=>setNewFoodOpen(v=>!v)}><Plus className="h-4 w-4"/> Add new food</button></div>
   {newFoodOpen&&<div className="space-y-2"><Input label="Food name" value={newFoodName} onChange={setNewFoodName} max={120} placeholder="e.g. Tortillas"/><p className={hint}>New foods are added when the meal is saved, with zero packed stock. Set packed quantities in Inventory.</p><button type="button" className={`${actions} border border-gray-200 text-green-900`} disabled={!newFoodName.trim()} onClick={addNewFood}>Add to inventory + meal</button></div>}
   </section>
   <section className="space-y-2.5 border-t border-gray-100 pt-3" aria-label="Meal water">
    <div className="flex items-center gap-2"><Droplets className="h-4 w-4 text-sky-600"/><h4 className="flex-1 text-sm font-semibold text-gray-900">Water</h4>{draftMeal.waterFromMeal&&<span className="text-xs font-medium tabular-nums text-sky-800">{draftWaterTotal===null?'Not specified':`${draftWaterTotal} L total`}</span>}</div>
    <Select label="Water accounting" value={draftMeal.waterFromMeal?'meal':'separate'} options={[{value:'meal',label:'Include in meal'},{value:'separate',label:'Planned separately'}]} onChange={v=>patchMeal({waterFromMeal:v==='meal'})}/>
    <div className="flex items-end gap-2"><label className="block min-w-0 flex-1 space-y-1.5 text-xs font-semibold text-gray-700">Preparation water (L)<input className={field} type="number" min="0" max="100" step="any" placeholder="Not specified" value={draftMeal.waterLiters??''} onChange={e=>patchMeal({waterLiters:e.target.value===''?undefined:r3(Math.max(0,Math.min(100,Number(e.target.value)||0)))})}/></label><button type="button" className={`${actions} border border-gray-200 text-gray-700`} onClick={()=>patchMeal({waterFromMeal:true,waterLiters:0})}>No water</button></div>
    <p className={hint}>{draftMeal.portionMode==='per-person'?'Per person, multiplied by servings.':'Total for the meal.'} {draftMeal.waterFromMeal?'Included in planned water use. Blank = unknown; zero = none.':'Reference only; use existing water events.'}</p>
    {draftMeal.waterFromMeal&&hasManualCooking&&draftWaterTotal!==0&&<p className="text-xs text-amber-800">This day already has cooking-water events. If one covers this meal, choose Planned separately to avoid double counting.</p>}
    {draftMeal.waterFromMeal&&draftWaterTotal!==0&&!mealDraft.water?.containers.some(c=>c.kind==='clean')&&<p className={hint}>No clean-water containers configured in Inventory.</p>}
   </section>
   <section className="space-y-2.5 border-t border-gray-100 pt-3" aria-label="Meal fuel">
    <div className="flex items-center gap-2"><Flame className="h-4 w-4 text-orange-600"/><h4 className="flex-1 text-sm font-semibold text-gray-900">Fuel</h4>{draftFuelCoverage==='meal'&&<span className="text-xs font-medium tabular-nums text-orange-800">{draftMeal.fuelGrams===undefined?'Not specified':`${draftMeal.fuelGrams} g total${draftMeal.fuelAmountBasis==='estimate'?' (est.)':''}`}</span>}</div>
    <Select label="Fuel requirement" value={mealFuelMode} options={[{value:'none',label:'No fuel required'},{value:'manual',label:'Specify consumption'},{value:'unknown',label:'Not specified'}]} onChange={v=>{setFuelInputOpen(v==='manual');if(v==='none')patchMeal({fuelFromMeal:true,fuelGrams:0,fuelAmountBasis:'manual'});else if(v==='unknown')patchMeal({fuelFromMeal:true,fuelGrams:undefined,fuelAmountBasis:undefined});else patchMeal({fuelFromMeal:true,...(draftMeal.fuelGrams===0?{fuelGrams:undefined,fuelAmountBasis:undefined}:{})});}}/>
    {mealFuelMode==='manual'&&<><label className="block space-y-1.5 text-xs font-semibold text-gray-700">Fuel required (g)<input className={field} type="number" min="0" max="100000" step="any" placeholder="Unknown" value={draftMeal.fuelGrams??''} onChange={e=>patchMeal({fuelGrams:e.target.value===''?undefined:r3(Math.max(0,Math.min(100000,Number(e.target.value)||0))),fuelAmountBasis:'manual'})}/></label><p className={hint}>Total for the meal, not per person. Leave blank if unknown.</p>{draftMeal.fuelAmountBasis==='estimate'&&<p className={hint}>Saved estimate. Update the amount if requirements change.</p>}</>}
    {draftFuelCoverage==='linked'?<p className={notice}>Existing linked fuel events cover this meal. No duplicate fuel is added.</p>:draftFuelCoverage==='daily'?<p className={notice}>The existing daily fuel total includes all meal use. This amount is not deducted again.</p>:draftFuelCoverage==='meal'&&draftMeal.fuelGrams!==0&&!mealDraft.fuelPlan?.supplies.length?<p className={hint}>Add fuel supplies in Inventory to assess the planned use.</p>:null}
   </section>
   <details className="group border-t border-gray-100 pt-3"><summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-gray-900 [&::-webkit-details-marker]:hidden"><CookingPot className="h-4 w-4 text-gray-500"/> Preparation <ChevronDown className="ml-auto h-4 w-4 text-gray-500 group-open:rotate-180"/></summary><div className="mt-3 space-y-3">
    <label className="flex items-center gap-2 text-xs text-gray-700"><input type="checkbox" className="accent-green-800" checked={draftMeal.heated} onChange={e=>patchMeal({heated:e.target.checked})}/> Requires heating</label>
    <fieldset className="space-y-2"><legend className="text-xs font-semibold text-gray-700">Preparation requirements</legend><div className="flex flex-wrap gap-3">{MEAL_REQUIREMENTS.map(req=><label key={req} className="flex items-center gap-1.5 text-xs text-gray-700"><input type="checkbox" className="accent-green-800" checked={draftMeal.requirements.includes(req)} onChange={e=>patchMeal({requirements:e.target.checked?[...draftMeal.requirements,req]:draftMeal.requirements.filter(x=>x!==req)})}/>{({stove:'Stove',pot:'Pot / cookware',water:'Water storage','cold-soak':'Cold-soak container','no-cook':'No cooking'} satisfies Record<MealRequirement,string>)[req]}</label>)}</div></fieldset>
    <label className="block space-y-1.5 text-xs font-semibold text-gray-700">Preparation notes<textarea className={field} rows={2} maxLength={600} value={draftMeal.notes} onChange={e=>patchMeal({notes:e.target.value})}/></label>
   </div></details>

   <details className="group border-t border-gray-100 pt-3"><summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-gray-900 [&::-webkit-details-marker]:hidden"><Settings2 className="h-4 w-4 text-gray-500"/> Advanced settings <ChevronDown className="ml-auto h-4 w-4 text-gray-500 group-open:rotate-180"/></summary><div className="mt-3 space-y-3">
    <Select label="Allocation" value={draftMeal.audience} options={[{value:'group',label:'Shared group meal'},{value:'person',label:'Personal meal'}]} onChange={v=>patchMeal({audience:v as 'group'|'person',personName:v==='person'?draftMeal.personName||'Hiker 1':undefined})}/>
    {draftMeal.audience==='person'&&<Input label="Person" value={draftMeal.personName??''} onChange={v=>patchMeal({personName:v})} max={80}/>}
    {!generatedMeal&&!draftMeal.overrideKey&&<div className="flex flex-wrap gap-2"><button type="button" className={`${actions} border border-gray-200 text-gray-700`} onClick={openRepeat}><RefreshCw className="h-4 w-4"/> {draftRule?'Edit repeat pattern':'Set repeat pattern'}</button>{draftRule&&<button type="button" className={`${actions} border border-gray-200 text-gray-700`} onClick={()=>{changeMealDraft(p=>removeMealRepeat(p,id));setRepeatDraft(null);}}>Stop repeating</button>}</div>}
    {draftMeal.overrideKey&&<p className={hint}>This meal is an independent exception to a repeat pattern.</p>}
    {repeatDraft&&<div className="space-y-3 rounded-lg border border-gray-200 p-3"><div className="flex flex-wrap gap-2"><button type="button" className={`${actions} border border-gray-200 text-gray-700`} onClick={()=>setRepeatDraft(p=>p?{...p,firstDayId:day,lastDayId:sortedMealDays.at(-1)?.id??day,weekdays:[0,1,2,3,4,5,6],skipDayIds:[],followTripEnd:true}:p)}>Every remaining day</button><button type="button" className={`${actions} border border-gray-200 text-gray-700`} onClick={()=>setRepeatDraft(p=>p?{...p,firstDayId:sortedMealDays[0]?.id??day,lastDayId:sortedMealDays.at(-1)?.id??day,weekdays:[0,1,2,3,4,5,6],skipDayIds:[],followTripEnd:true}:p)}>Every trip day</button></div><div className={row}><Select label="From day" value={repeatDraft.firstDayId} options={sortedMealDays.map((d,i)=>({value:d.id,label:`Day ${i+1}`}))} onChange={v=>setRepeatDraft(p=>p?{...p,firstDayId:v}:p)}/><Select label="Through day" value={repeatDraft.lastDayId} options={sortedMealDays.map((d,i)=>({value:d.id,label:`Day ${i+1}`}))} onChange={v=>setRepeatDraft(p=>p?{...p,lastDayId:v}:p)}/></div><div className="flex flex-wrap gap-2">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((w,i)=><label key={w} className="flex items-center gap-1 text-xs"><input type="checkbox" className="accent-green-800" checked={repeatDraft.weekdays.includes(i)} onChange={e=>setRepeatDraft(p=>p?{...p,weekdays:e.target.checked?[...p.weekdays,i]:p.weekdays.filter(x=>x!==i)}:p)}/>{w}</label>)}</div><label className="flex items-center gap-2 text-xs"><input type="checkbox" className="accent-green-800" checked={!!repeatDraft.followTripEnd} onChange={e=>setRepeatDraft(p=>p?{...p,followTripEnd:e.target.checked}:p)}/> Extend repeats when the trip gains more days</label><p className="text-xs font-semibold">Skip days</p><div className="flex flex-wrap gap-2">{sortedMealDays.map((d,i)=>d.id!==day&&<label key={d.id} className="flex items-center gap-1 text-xs"><input type="checkbox" className="accent-green-800" checked={repeatDraft.skipDayIds.includes(d.id)} onChange={e=>setRepeatDraft(p=>p?{...p,skipDayIds:e.target.checked?[...p.skipDayIds,d.id]:p.skipDayIds.filter(x=>x!==d.id)}:p)}/>Day {i+1}</label>)}</div><p className={hint}>Repeat changes are applied when you save the meal.</p><button type="button" className={`${actions} text-gray-600`} onClick={()=>setRepeatDraft(null)}>Cancel repeat changes</button></div>}
    <label className="flex items-center gap-2 text-xs text-gray-700"><input type="checkbox" className="accent-green-800" checked={saveRecipe} disabled={!draftIngredients.length} onChange={e=>setSaveRecipe(e.target.checked)}/> Save to My Meals</label>
   </div></details>
   </>}
  </>}
 </>}
 </fieldset>}
 {dirty&&!savedNotice&&<div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900"><span role="status">{status||'Save pending supply changes before saving this event.'}</span><button type="button" disabled={saving||busy||disabled} onClick={()=>void save()} className="font-semibold underline disabled:opacity-40">{saving?'Saving…':'Save pending changes'}</button></div>}{stale&&<p role="alert" className="text-xs text-red-700">This event no longer exists. Close the editor.</p>}{error&&<p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-800">{error}</p>}
 {removeConfirm&&<div className="space-y-2 rounded-lg border border-red-200 p-3 text-xs text-red-800"><p>{priorMeal?'Remove this meal, its ingredients and meal-owned water and fuel? Separate events are kept. Removing a repeating source also removes generated copies; removing a repeated copy skips that day.':priorFuel?.kind==='resupply'?'Remove this arrival? The supply will become available at the start of its recorded day.':'Remove this event from your plan?'}</p><div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={()=>setRemoveConfirm(false)} className={actions}>Keep event</button><button type="button" disabled={blocked} className={`${actions} bg-red-700 text-white`} onClick={()=>void submit(true)}>Confirm remove</button></div></div>}
 <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 pt-3">{editing&&!savedNotice&&<button type="button" disabled={blocked||stale} className={`${actions} mr-auto text-red-700 hover:bg-red-50`} onClick={()=>setRemoveConfirm(true)}><Trash2 className="h-4 w-4"/> Remove</button>}<button type="button" className={`${actions} text-gray-600 hover:bg-gray-100`} disabled={busy} onClick={requestClose}>{savedNotice?'Done':'Cancel'}</button>{!savedNotice&&<button type="submit" className={`${actions} bg-green-900 text-white hover:bg-green-800`} disabled={blocked||stale||removeConfirm||(category==='water'&&!canUseWater)||(category==='fuel'&&(!canUseFuel||!!manual&&(!convert||dayMealFuelOwned||dayTreatmentFuelOwned)))||(category==='food'&&!editing&&(mealSource==='trip'&&!chosenMeal||mealSource==='saved'&&!recipeId||mealSource==='new'&&!draftMeal))}><Check className="h-4 w-4"/>{busy?'Saving…':editing?'Save changes':category==='food'?'Assign meal':'Add event'}</button>}</div>
 </form></PlannerDialog>;
 function renderPlacement(){return <><Select label="Move to day" value={day} options={days.map((d,i)=>({value:d.id,label:`Day ${i+1}`}))} onChange={moveDay}/><Select label="Itinerary placement" value={anchor} options={locations(day)} onChange={v=>{setAnchor(v);setDirection(undefined);}}/>{day===scope.dayId&&anchor===(scope.stopId?`${scope.after?'after':'stop'}:${scope.stopId}`:'')&&<Select label="Order at this location" value={direction===-1?'earlier':direction===1?'later':''} options={[noChoice('Keep current order'),{value:'earlier',label:'Move one earlier'},{value:'later',label:'Move one later'}]} onChange={v=>setDirection(v==='earlier'?-1:v==='later'?1:undefined)}/>}</>;}
}


