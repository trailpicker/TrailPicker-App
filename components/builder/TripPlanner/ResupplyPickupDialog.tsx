"use client";
import PlannerDialog, { plannerDialogHeader, plannerDialogClose } from "@/components/ui/PlannerDialog";

import {useEffect,useId,useRef,useState} from 'react';
import {ArrowLeft,Droplets,Flame,Package,Pencil,Plus,Trash2,Utensils,X} from 'lucide-react';
import Select from '@/components/ui/Select';
import type {FoodItem,FoodPlan} from '@/lib/food-plan';
import {getRemoteFoodLibrary} from '@/lib/food-library-actions';
import {FOOD_LIBRARY_KEY,readFoodLibraryJSON,type FoodTemplate} from '@/lib/food-library';
import {fuelCategory,FUEL_CATEGORY_OPTIONS,type FuelCategory} from '@/lib/fuel-system';
import {emptyResupplyPlan,RESUPPLY_STATUSES,type ResupplyEvent,type ResupplyLine,type ResupplyStatus} from '@/lib/resupply-plan';
import {newPickup,newPickupFood,pickupsAt,prepareResupplySave,type PickupScope} from '@/lib/resupply-edit';
import type {ConsumablesReport} from '@/lib/consumables-report';
import type {PlannerDay,Waypoint} from '@/lib/trip-planner';
import type {ReactNode} from 'react';

const inputClass='w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-green-700 focus:ring-2 focus:ring-green-700/10 disabled:bg-gray-50';
const buttonClass='inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40';
const primary='inline-flex min-h-9 items-center justify-center rounded-lg bg-green-900 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-50';
const iconButton='inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-green-700 disabled:opacity-40';
const category={food:{name:'Food',Icon:Utensils,color:'text-green-800'},water:{name:'Water',Icon:Droplets,color:'text-sky-700'},fuel:{name:'Fuel',Icon:Flame,color:'text-orange-600'}} as const;
const statusOptions=RESUPPLY_STATUSES.map(value=>({value,label:value==='partially-collected'?'Partially collected':value[0].toUpperCase()+value.slice(1)}));
const qualityOptions=[{value:'verified-potable',label:'Verified potable'},{value:'untreated',label:'Untreated'},{value:'unknown',label:'Unknown'}];
const format=(n:number|null|undefined,unit='')=>n==null?'Unknown':`${Number(n.toFixed(3))}${unit?' '+unit:''}`;
const received=(e:ResupplyEvent)=>e.status==='collected'||e.status==='partially-collected';
const eq=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const id=()=>crypto.randomUUID();
function parseAmount(value:string,max:number){if(!value.trim())return null;const n=Number(value);if(!/^\d+(?:\.\d+)?$|^\.\d+$/.test(value.trim())||!Number.isFinite(n)||n<0||n>max)throw Error(`Enter a quantity between 0 and ${max}, or leave it blank.`);return n;}
function Field({label,children}:{label:string;children:ReactNode}){return <label className="block min-w-0 space-y-1.5 text-xs font-medium text-gray-700"><span>{label}</span>{children}</label>;}
function TextField({label,value,onChange,placeholder,max=120,numeric=false}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string;max?:number;numeric?:boolean}){return <Field label={label}><input className={inputClass} value={value} onChange={e=>onChange(e.target.value)} maxLength={max} placeholder={placeholder} inputMode={numeric?'decimal':undefined}/></Field>;}
function Options({label,value,options,onChange}:{label:string;value:string;options:readonly {value:string;label:string;detail?:string;disabled?:boolean}[];onChange:(v:string)=>void}){return <Select label={label} value={value} options={options} onChange={onChange} buttonClassName="min-h-9"/>;}
function initialNotes(e:ResupplyEvent){return [e.notes,e.logistics?.pickupInstructions,e.logistics?.contact].filter((v,i,a)=>v&&a.indexOf(v)===i&&!((i>0)&&e.notes.includes(v))).join('\n');}
function lineDetails(line:ResupplyLine,plan:FoodPlan){
 if(line.category==='water')return [line.waterAllocation==='full'?'Refill to full':format(line.quantity,'L'),line.waterAllocation&&!line.waterContainerId?'All clean-water containers':plan.water?.containers.find(c=>c.id===line.waterContainerId)?.name??'Choose container'].join(' · ');
 if(line.category==='fuel')return [format(line.quantity,'g')+' fuel',line.fuelType?FUEL_CATEGORY_OPTIONS.find(o=>o.value===fuelCategory(line.fuelType!))?.label:null].filter(Boolean).join(' · ');
 const food=plan.foods.find(f=>f.id===line.foodId);const mass=line.quantity!=null&&food?.gramsPerUnit!=null?line.quantity*(food.gramsPerUnit+(food.packageGrams??0)):null;
 return [format(line.quantity,line.unit==='g'?'g':food?.unitType??'items'),...(line.unit!=='g'&&mass!==null?[format(mass,'g')]:[])].join(' · ');
}

type ItemEdit={pickupId:string;line:ResupplyLine;existing:boolean};
function ItemForm({edit,plan,pickup,onApply,onCancel,library}:{edit:ItemEdit;plan:FoodPlan;pickup:ResupplyEvent;onApply:(line:ResupplyLine,food?:FoodItem)=>void;onCancel:()=>void;library:FoodTemplate[]}){
 const [line,setLine]=useState(edit.line);
 const [mode,setMode]=useState<'existing'|'library'|'new'>(edit.line.foodId?'existing':edit.existing?'new':plan.foods.length?'existing':library.length?'library':'new');
 const [foodId,setFoodId]=useState(edit.line.foodId??'');
 const [libraryId,setLibraryId]=useState('');
 const [name,setName]=useState(edit.existing?edit.line.description:'');
 const [unit,setUnit]=useState<'units'|'g'>(edit.line.category==='food'&&edit.line.unit==='g'?'g':'units');
 const [weight,setWeight]=useState('');
 const [qty,setQty]=useState(edit.line.quantity==null?'':String(edit.line.quantity));
 const [actual,setActual]=useState(edit.line.receivedQuantity==null?'':String(edit.line.receivedQuantity));
 const [tare,setTare]=useState(edit.line.fuelTareGrams==null?'':String(edit.line.fuelTareGrams));
 const pooled=!!line.waterAllocation&&!line.waterContainerId;
 const full=line.waterAllocation==='full';
 const [error,setError]=useState('');
 const {Icon,color,name:kind}=category[line.category];
 const selected=plan.foods.find(f=>f.id===foodId);
 const template=libraryId===''?undefined:library[Number(libraryId)];
 const container=plan.water?.containers.find(c=>c.id===line.waterContainerId);
 const patch=(p:Partial<ResupplyLine>)=>{setLine(l=>({...l,...p}));setError('');};
 const effectiveUnit=line.category==='food'?(mode==='existing'?(selected?.unitType==='g'?'g':'units'):mode==='library'?(template?.unitType==='g'?'g':'units'):unit):line.unit;
 const displayUnit=line.category==='food'&&effectiveUnit==='units'?(mode==='existing'?selected?.unitType:mode==='library'?template?.unitType:'items')??'items':effectiveUnit;
 function apply(){try{
  const max=line.category==='water'?100:100000;
  let next:ResupplyLine={...line,quantity:full?null:parseAmount(qty,max),...(received(pickup)?{receivedQuantity:parseAmount(actual,max)}:{})};
  let food:FoodItem|undefined;
  if(line.category==='food'){
   let item:FoodItem|undefined;
   if(mode==='existing'){item=selected;if(!item)throw Error('Select a food item.');}
   else if(mode==='library'){
    if(!template)throw Error('Select a saved food.');
    const match=plan.foods.find(f=>f.name.trim().toLowerCase()===template.name.trim().toLowerCase()&&f.unitType===template.unitType&&f.gramsPerUnit===template.gramsPerUnit&&(f.packageGrams??0)===(template.packageGrams??0));
    item=match??newPickupFood(id(),template.name,template.gramsPerUnit,template.unitType==='g'?'g':'units',template);if(!match)food=item;
   }else{
    if(!name.trim())throw Error('Enter a food name.');
    item=newPickupFood(id(),name,unit==='g'?1:parseAmount(weight,100000),unit);food=item;
   }
   if(pickup.lines.some(l=>l.id!==line.id&&l.category==='food'&&l.foodId===item!.id))throw Error('This food is already in the pickup. Edit its quantity instead.');
   next={...next,description:item.name,foodId:item.id,unit:item.unitType==='g'?'g':'units'};
  }else if(line.category==='water'){
   if(pooled?!plan.water?.containers.some(c=>c.kind==='clean'):!container)throw Error('Choose an existing water container. Add a container in Inventory first if needed.');
   if(!line.waterSourceQuality)throw Error('Choose a water classification.');
   if((pooled||container?.kind==='clean')&&line.waterSourceQuality!=='verified-potable'||container?.kind==='untreated'&&line.waterSourceQuality==='verified-potable')throw Error('Choose a container that matches the water classification.');
   if(pickup.lines.some(l=>l.id!==line.id&&l.category==='water'&&(pooled?(!!l.waterAllocation&&!l.waterContainerId||plan.water?.containers.some(c=>c.id===l.waterContainerId&&c.kind==='clean')):(l.waterContainerId===container?.id||!!l.waterAllocation&&!l.waterContainerId&&container?.kind==='clean'))))throw Error('This container already has a refill in this pickup. Edit that amount instead.');
   next={...next,description:'Water',unit:'L'};
  }else{
   if(!name.trim())throw Error('Enter a supply name.');
   const type=line.fuelType?fuelCategory(line.fuelType):'canister-gas';
   const mass=parseAmount(tare,10000);
   next={...next,description:name.trim(),unit:'g',fuelType:type,fuelContainerType:'other',fuelTareGrams:mass,fuelCapacityGrams:null,fuelCountContainerInPack:!line.fuelLinkedGearItemId};
  }
  onApply(next,food);
 }catch(cause){setError(cause instanceof Error?cause.message:'Could not add item.');}}
 return <div className="space-y-4">
  <div className="flex items-center gap-2"><button type="button" className={iconButton} aria-label="Back to package contents" onClick={onCancel}><ArrowLeft className="h-4 w-4"/></button><Icon className={`h-4 w-4 ${color}`}/><h4 className="text-sm font-semibold text-gray-950">{edit.existing?'Edit':'Add'} {kind.toLowerCase()}</h4></div>
  {line.category==='food'?<>
    <div role="group" aria-label="Food source" className="grid grid-cols-3 gap-1 rounded-lg bg-gray-100 p-1">{([['existing','Trip food'],['library','My Foods'],['new','New food']] as const).map(([key,label])=><button key={key} type="button" onClick={()=>{setMode(key);setError('');}} aria-pressed={mode===key} className={`rounded-md px-2 py-2 text-xs font-semibold ${mode===key?'bg-white text-green-900 shadow-sm':'text-gray-600'}`}>{label}</button>)}</div>
    {mode==='existing'?<Options label="Food item" value={foodId} options={[{value:'',label:'Select food'},...plan.foods.map(f=>({value:f.id,label:f.name,detail:f.gramsPerUnit==null?'Weight unknown':`${f.gramsPerUnit} g per ${f.unitType??'item'}`}))]} onChange={setFoodId}/>:mode==='library'?<><Options label="Saved food" value={libraryId} options={[{value:'',label:'Select saved food'},...library.map((f,i)=>({value:String(i),label:f.name}))]} onChange={setLibraryId}/>{!library.length&&<p className="text-xs text-gray-500">No saved foods available.</p>}</>:<><TextField label="Name" value={name} onChange={setName} placeholder="Food name"/><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Options label="Measure" value={unit} options={[{value:'units',label:'Items / packages'},{value:'g',label:'Grams'}]} onChange={v=>setUnit(v as typeof unit)}/>{unit==='units'&&<TextField label="Weight per item (g)" value={weight} onChange={setWeight} numeric placeholder="Unknown"/>}</div></>}
   </>:line.category==='water'?<>
    <Options label="Container" value={pooled?'all':line.waterContainerId??''} options={[{value:'',label:'Select container'},...(plan.water?.containers.some(c=>c.kind==='clean')?[{value:'all',label:'All clean-water containers'}]:[]),...(plan.water?.containers??[]).map(c=>({value:c.id,label:c.name,detail:c.kind==='clean'?'Clean water':'Untreated water'}))]} onChange={v=>patch({waterContainerId:v==='all'?undefined:v||undefined,waterAllocation:v?'full':undefined,waterSourceQuality:undefined})}/>
    <Options label="Water type" value={line.waterSourceQuality??''} options={[{value:'',label:'Select classification'},...qualityOptions.filter(o=>pooled||container?.kind==='clean'?o.value==='verified-potable':container?.kind==='untreated'?o.value!=='verified-potable':true)]} onChange={v=>patch({waterSourceQuality:(v||undefined) as ResupplyLine['waterSourceQuality']})}/>
    {(pooled||container)&&<Options label="Amount" value={full?'full':'amount'} options={[{value:'full',label:'Refill to full'},{value:'amount',label:'Specify amount'}]} onChange={v=>patch({waterAllocation:v==='full'?'full':pooled?'amount':undefined})}/>}
    {!plan.water?.containers.length&&<p className="text-xs text-amber-800">Add a water container in Inventory before planning a refill.</p>}
   </>:<>
    <TextField label="Supply name" value={name} onChange={setName} placeholder="Fuel supply"/>
    <Options label="Fuel type" value={line.fuelType?fuelCategory(line.fuelType):'canister-gas'} options={FUEL_CATEGORY_OPTIONS} onChange={v=>patch({fuelType:v as FuelCategory})}/>
   </>}
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{!full&&<TextField label={line.category==='fuel'?'Fuel quantity (g)':line.category==='water'?'Amount (L)':`Quantity (${displayUnit})`} value={qty} onChange={setQty} numeric placeholder="Unknown"/>}{line.category==='fuel'&&<TextField label="Empty container weight (g, optional)" value={tare} onChange={setTare} numeric placeholder="Unknown"/>}{received(pickup)&&<TextField label={`Received (${displayUnit})`} value={actual} onChange={setActual} numeric placeholder="Unknown"/>}</div>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  <div className="flex justify-end gap-2 border-t border-gray-100 pt-3"><button type="button" onClick={onCancel} className={buttonClass}>Cancel</button><button type="button" onClick={apply} className={primary}>{edit.existing?'Save item':`Add ${kind.toLowerCase()}`}</button></div>
 </div>;
}

export default function ResupplyPickupDialog({scope,days,report,plan,commitEventPlan,dirty,saving,save,onClose}:{scope:PickupScope;days:PlannerDay[];report:ConsumablesReport<Waypoint>;plan:FoodPlan;commitEventPlan:(change:(current:FoodPlan)=>FoodPlan)=>Promise<void>;dirty:boolean;saving:boolean;save:()=>Promise<void>;onClose:()=>void}){
 const context={days:days.map(d=>d.id),points:report.route};
 const [initial]=useState(()=>plan);
 const [draft,setDraft]=useState<FoodPlan>(()=>{
  const resupplyPlan=plan.resupplyPlan??emptyResupplyPlan();
  if(pickupsAt(resupplyPlan,scope).length||scope.eventId)return {...plan,resupplyPlan};
  try{return {...plan,resupplyPlan:{...resupplyPlan,events:[...resupplyPlan.events,newPickup(resupplyPlan,scope,context,id())]}};}catch{return {...plan,resupplyPlan};}
 });
 const [activeId,setActiveId]=useState(()=>pickupsAt(draft.resupplyPlan!,scope)[0]?.id??'');
 const [itemEdit,setItemEdit]=useState<ItemEdit|null>(null);
 const [library,setLibrary]=useState<FoodTemplate[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[remove,setRemove]=useState(false);
 const lock=useRef(false),titleId=useId();
 const pickup=draft.resupplyPlan!.events.find(e=>e.id===activeId);
 const point=report.route.find(p=>p.id===(pickup?.waypointId??scope.stopId));
 const day=days.find(d=>d.id===(pickup?.dayId??scope.dayId));
 const changed=!eq(draft.resupplyPlan,initial.resupplyPlan??emptyResupplyPlan())||!eq(draft.foods,initial.foods);
 // Read external browser storage after mount, before the remote library replaces it.
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useEffect(()=>{let active=true;try{const raw=localStorage.getItem(FOOD_LIBRARY_KEY);if(raw)setLibrary(readFoodLibraryJSON(raw).foods);}catch{/* local library is optional */}void getRemoteFoodLibrary().then(r=>{if(active&&r)setLibrary(r.library.foods);}).catch(()=>{});return()=>{active=false;};},[]);
 function change(fn:(p:FoodPlan)=>FoodPlan){setDraft(fn);setError('');}
 function patch(p:Partial<ResupplyEvent>){change(d=>({...d,resupplyPlan:{...d.resupplyPlan!,events:d.resupplyPlan!.events.map(e=>e.id===activeId?{...e,...p}:e)}}));}
 function deletePickup(){change(d=>({...d,resupplyPlan:{...d.resupplyPlan!,events:d.resupplyPlan!.events.filter(e=>e.id!==activeId)}}));setActiveId('');setRemove(false);}
 function startItem(kind:ResupplyLine['category']){if(!pickup)return;setItemEdit({pickupId:pickup.id,existing:false,line:{id:id(),category:kind,description:category[kind].name,unit:kind==='food'?'units':kind==='water'?'L':'g',quantity:null,...(kind==='fuel'?{fuelType:'canister-gas' as const}:kind==='water'&&draft.water?.containers.some(c=>c.kind==='clean')?{waterAllocation:'full' as const}:{})}});setError('');}
 function applyItem(line:ResupplyLine,food?:FoodItem){if(!itemEdit)return;const target=itemEdit.pickupId;change(d=>({...d,foods:food?[...d.foods,food]:d.foods,resupplyPlan:{...d.resupplyPlan!,events:d.resupplyPlan!.events.map(e=>e.id===target?{...e,lines:e.lines.some(l=>l.id===line.id)?e.lines.map(l=>l.id===line.id?line:l):[...e.lines,line]}:e)}}));setItemEdit(null);}
 function close(){if(!lock.current)onClose();}
 async function apply(){if(lock.current||dirty||saving||!changed||itemEdit)return;
  lock.current=true;setBusy(true);setError('');
  try{
   await commitEventPlan(current=>{
    if(!eq(current.resupplyPlan??emptyResupplyPlan(),initial.resupplyPlan??emptyResupplyPlan())||!eq(current.foods,initial.foods))throw Error('Supplies changed while this editor was open. Close and reopen it before saving.');
    return prepareResupplySave(current,{...current,foods:draft.foods,resupplyPlan:draft.resupplyPlan},context);
   });onClose();
  }catch(cause){setError(cause instanceof Error?cause.message:'Could not save resupply.');}
  finally{lock.current=false;setBusy(false);}
 }
 const editorPickup=itemEdit&&draft.resupplyPlan!.events.find(e=>e.id===itemEdit.pickupId);
 return <PlannerDialog labelledBy={titleId} size="lg" scroll="body" dismissOnBackdrop={false} onDismiss={()=>{if(lock.current)return;if(itemEdit)setItemEdit(null);else close();}}>
  <div className="flex max-h-[85dvh] min-h-0 flex-col">
   <header className={plannerDialogHeader}><div className="min-w-0"><h3 id={titleId} className="flex items-center gap-2 text-base font-semibold text-gray-950"><Package className="h-4 w-4 shrink-0 text-green-800"/>{scope.eventId||pickupsAt(initial.resupplyPlan??emptyResupplyPlan(),scope).length?'Edit resupply':'Plan resupply'}</h3><p className="mt-1 break-words text-xs text-gray-500">{point?.name??pickup?.name??'Unplaced pickup'}{day?` · ${new Date(day.date).toLocaleDateString('en-CA',{month:'short',day:'numeric',timeZone:'UTC'})}`:''}</p></div><button type="button" disabled={busy} onClick={close} aria-label="Close resupply editor" className={plannerDialogClose}><X className="h-4 w-4"/></button></header>
   <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
    {itemEdit&&editorPickup?<ItemForm key={itemEdit.line.id} edit={itemEdit} pickup={editorPickup} plan={draft} library={library} onApply={applyItem} onCancel={()=>setItemEdit(null)}/>:<fieldset disabled={busy} className="min-w-0 space-y-4">
     {pickup?<>
      <Options label="Status" value={pickup.status} options={statusOptions} onChange={v=>patch({status:v as ResupplyStatus})}/>
      <section className="space-y-3 border-t border-gray-100 pt-4"><div className="flex items-center justify-between gap-2"><h4 className="text-sm font-semibold text-gray-950">Package contents</h4><span className="text-xs text-gray-500">{pickup.lines.length} {pickup.lines.length===1?'item':'items'}</span></div>
       {!pickup.lines.length&&<p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-sm text-gray-500">No supplies added yet.</p>}
       {pickup.lines.length>0&&<div className="divide-y divide-gray-100">{pickup.lines.map(l=>{const {Icon,color}=category[l.category];return <div key={l.id} className="flex min-w-0 items-center gap-2.5 py-2.5"><Icon className={`h-4 w-4 shrink-0 ${color}`}/><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium text-gray-900">{l.description}</p><p className="break-words text-xs text-gray-500">{lineDetails(l,draft)}</p>{received(pickup)&&<p className="text-xs text-gray-500">Received: {format(l.receivedQuantity,l.unit)}</p>}</div><button type="button" className={iconButton} aria-label={`Edit ${l.description}`} onClick={()=>setItemEdit({pickupId:pickup.id,line:l,existing:true})}><Pencil className="h-4 w-4"/></button><button type="button" className={`${iconButton} hover:text-red-700`} aria-label={`Remove ${l.description}`} onClick={()=>patch({lines:pickup.lines.filter(x=>x.id!==l.id)})}><Trash2 className="h-4 w-4"/></button></div>;})}</div>}
       <div className="flex flex-wrap gap-2">{(['food','water','fuel'] as const).map(k=>{const {Icon,name,color}=category[k];return <button type="button" key={k} className={buttonClass} disabled={pickup.lines.length>=80} onClick={()=>startItem(k)}><Plus className="h-3.5 w-3.5"/><Icon className={`h-3.5 w-3.5 ${color}`}/>{name}</button>;})}</div>
      </section>
      <details className="border-t border-gray-100 pt-4"><summary className="cursor-pointer text-sm font-semibold text-gray-950">Pickup details</summary><div className="mt-3 space-y-3"><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><TextField label="Package reference" value={pickup.logistics?.reference??''} onChange={v=>patch({logistics:{...pickup.logistics,reference:v}})} placeholder="Optional" max={100}/><TextField label="Collection window" value={pickup.logistics?.deadline??''} onChange={v=>patch({logistics:{...pickup.logistics,deadline:v}})} placeholder="Optional" max={100}/></div><Field label="Notes (optional)"><textarea rows={3} className={`${inputClass} resize-y`} value={initialNotes(pickup)} onChange={e=>patch({notes:e.target.value,logistics:{...pickup.logistics,pickupInstructions:undefined,contact:undefined}})} maxLength={Math.max(1000,initialNotes(pickup).length)} placeholder="Pickup instructions, contact details…"/></Field></div></details>

     </>:<div className="space-y-3"><p className="text-sm text-gray-600">{changed?'Pickup removed. Save to apply changes.':'No pickup at this location.'}</p></div>}
    </fieldset>}
   </div>
   {!itemEdit&&<footer className="shrink-0 space-y-2 border-t border-gray-100 px-5 py-4">{remove&&<div className="rounded-lg border border-red-200 p-3 text-sm"><p>Remove this pickup and its supplies?</p><div className="mt-2 flex justify-end gap-2"><button type="button" className={buttonClass} onClick={()=>setRemove(false)}>Keep pickup</button><button type="button" className="rounded-lg bg-red-700 px-3 py-2 text-sm font-medium text-white" onClick={deletePickup}>Remove</button></div></div>}{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}{dirty&&!busy&&<div className="flex flex-wrap items-center gap-2 text-xs text-gray-600"><span>Save pending supply changes first.</span><button type="button" className="font-semibold text-green-800 underline disabled:opacity-40" disabled={saving} onClick={()=>void save()}>{saving?'Saving…':'Save pending changes'}</button></div>}<div className="flex flex-wrap items-center justify-end gap-2">{pickup&&initial.resupplyPlan?.events.some(e=>e.id===pickup.id)&&<button type="button" disabled={busy} onClick={()=>setRemove(true)} className="mr-auto inline-flex items-center gap-1.5 text-sm font-medium text-red-700"><Trash2 className="h-4 w-4"/> Remove</button>}<button type="button" disabled={busy} onClick={close} className="rounded-lg px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-40">Cancel</button><button type="button" onClick={()=>void apply()} disabled={!changed||busy||dirty||saving||remove} className={primary}>{busy?'Saving…':'Save resupply'}</button></div></footer>}
  </div>
 </PlannerDialog>;
}



