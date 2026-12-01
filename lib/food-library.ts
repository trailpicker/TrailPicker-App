/** Versioned browser-local library and safe inventory interchange. Pure functions. */
import { emptyFoodPlan, validateFoodPlan, type FoodItem } from './food-plan';
import { normalizeFoodName } from './food-inventory';

export const FOOD_LIBRARY_KEY = 'trailpicker:food-library:v110';
export const INVENTORY_EXPORT_VERSION = 1;
export type FoodTemplate = Omit<FoodItem,'id'>;
export type FoodBundle = { id: string; name: string; items: FoodTemplate[] };
export type FoodLibrary = { version: 1; foods: FoodTemplate[]; bundles: FoodBundle[] };
export const emptyFoodLibrary = (): FoodLibrary => ({version:1,foods:[],bundles:[]});
const MAX_INVENTORY_BYTES=250000;
const MAX_LIBRARY_BYTES=5000000;
function cleanTemplates(raw: unknown, max: number): FoodTemplate[] {
  if (!Array.isArray(raw) || raw.length>max) throw Error(`Too many foods (maximum ${max}).`);
  const uniqueIds=raw.map((_: unknown,i: number) => `import-${i}`);
  const plan={...emptyFoodPlan(),foods:raw.map((entry: unknown,i: number) => ({...(typeof entry === 'object' && entry!==null && !Array.isArray(entry) ? entry : {}),id:uniqueIds[i]}))};
  return validateFoodPlan(plan,[],[]).foods.map(({id,...item}) => {void id;return item;});
}
export function readFoodLibraryJSON(json: string): FoodLibrary {
  if (json.length>MAX_LIBRARY_BYTES) throw Error('Food library file is too large (5 MB maximum).');
  const raw: unknown=JSON.parse(json);
  if (!raw || typeof raw!=='object' || Array.isArray(raw)) throw Error('Not a food library.');
  const obj=raw as Record<string,unknown>;
  if (obj.version!==1 || !Array.isArray(obj.foods) || !Array.isArray(obj.bundles) || obj.bundles.length>60) throw Error('Unsupported food library format.');
  const foods=cleanTemplates(obj.foods,150);
  const bundles:FoodBundle[]=obj.bundles.map((entry:unknown) => {
    if (!entry || typeof entry!=='object' || Array.isArray(entry)) throw Error('Invalid food bundle.');
    const b=entry as Record<string,unknown>;
    if (typeof b.id!=='string' || !b.id || b.id.length>100 || typeof b.name!=='string' || !b.name.trim() || b.name.length>80) throw Error('Invalid food bundle.');
    return {id:b.id,name:b.name.trim(),items:cleanTemplates(b.items,40)};
  });
  if (new Set(bundles.map(b=>b.id)).size !== bundles.length) throw Error('Duplicate bundle ID.');
  return {version:1,foods,bundles};
}
/** Restore a snapshot with a fresh ID; never carry stale meal/resupply references. */
export function foodFromTemplate(entry: FoodTemplate, id: string): FoodItem {
  return {...entry,id,customFields:entry.customFields?.map(f=>({...f}))};
}
/** Intentional inventory-only transfer. Excludes meals, resupplies and other consumables. */
export function exportFoodInventoryJSON(foods: readonly FoodItem[]): string {
  return JSON.stringify({type:'trailpicker-food-inventory',version:INVENTORY_EXPORT_VERSION,foods:foods.map(({id,...food})=>{void id;return food;})},null,2);
}
export function readFoodInventoryJSON(json: string): FoodTemplate[] {
  if (json.length>MAX_INVENTORY_BYTES) throw Error('Inventory file exceeds the 250 KB limit.');
  const raw: unknown=JSON.parse(json);
  if (!raw || typeof raw!=='object' || Array.isArray(raw)) throw Error('Not a food inventory export.');
  const obj=raw as Record<string,unknown>;
  if (obj.type!=='trailpicker-food-inventory' || obj.version!==INVENTORY_EXPORT_VERSION) throw Error('Unsupported inventory format.');
  return cleanTemplates(obj.foods,150);
}
export function mergeFoodTemplates(current: readonly FoodItem[], templates: readonly FoodTemplate[], id: ()=>string): {foods:FoodItem[]; added:number; skipped:number} {
  const merged=[...current];
  let added=0,skipped=0;
  const existing=new Set(merged.map(f=>`${normalizeFoodName(f.name)}\u0000${f.unitType??'item'}\u0000${f.customUnit??''}`));
  for (const template of templates) {
    const key=`${normalizeFoodName(template.name)}\u0000${template.unitType??'item'}\u0000${template.customUnit??''}`;
    if (merged.length>=150 || existing.has(key)) {skipped++;continue;}
    merged.push(foodFromTemplate(template,id()));
    existing.add(key); added++;
  }
  return {foods:merged,added,skipped};
}
export function exportFoodInventoryCSV(foods: readonly FoodItem[]): string {
  const quote=(x:unknown)=>`"${String(x??'').replace(/"/g,'""')}"`;
  return [
    ['Name','Category','Unit','Custom unit','Starting quantity','Content grams per unit','Packaging grams','Notes'].map(quote).join(','),
    ...foods.map(f=>[f.name,f.category??'',f.unitType??'item',f.customUnit??'',f.startingUnits,f.gramsPerUnit??'',f.packageGrams??'',f.notes??''].map(quote).join(',')),
  ].join('\r\n');
}
/** Multiline batch add accepts one name per line, or Name | Quantity | Unit | Weight. */
export function parseBulkFoodLines(text: string): FoodTemplate[] {
  const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if (lines.length>150) throw Error('Maximum 150 food entries per batch.');
  return cleanTemplates(lines.map(line=>{
    const parts=line.split('|').map(s=>s.trim());
    if (parts.length>4) throw Error('Use Name | Quantity | Unit | Content weight (g).');
    const [name,qty,unit,mass]=parts;
    const unitType=unit?.toLowerCase() || 'item';
    const validUnits=['item','bar','packet','pouch','serving','piece','bag','g'];
    const quantity=qty ? Number(qty) : 1;
    const weight=unitType==='g' ? 1 : (mass ? Number(mass) : null);
    if (!validUnits.includes(unitType) || !name || !Number.isFinite(quantity) || quantity<0 || !Number.isFinite(weight??0)) throw Error(`Invalid food: ${line.slice(0,60)}`);
    return {name,startingUnits:quantity,gramsPerUnit:weight,countInPack:true,unitType};
  }),150);
}

/** CSV interchange accepts RFC 4180 quoted values, embedded newlines, BOMs and CRLF.
 * Parse to an explicit preview before editing a trip. No network or browser APIs.
 */
export function parseFoodInventoryCSV(csv: string): FoodTemplate[] {
  if (csv.length > 250000) throw Error('CSV exceeds the 250 KB import limit.');
  const input = csv.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [], value = '', quoted = false, afterQuote = false;
  for (let i=0; i<input.length; i++) {
    const c=input[i];
    if (quoted) {
      if (c==='"' && input[i+1]==='"') { value+='"';i++; }
      else if (c==='"') { quoted=false;afterQuote=true; }
      else { value+=c; }
    } else if (c==='"' && !value && !afterQuote) quoted=true;
    else if (c===',' || c==='\n' || c==='\r') {
      row.push(value);value='';afterQuote=false;
      if (c!==',') {
        if (c==='\r' && input[i+1]==='\n') i++;
        if (row.some(cell=>cell.trim()!=='')) rows.push(row);
        row=[];
      }
    } else if (afterQuote) {
      if(c===' '||c==='\t')continue;
      throw Error(`Unexpected character following a quoted CSV field (row ${rows.length+1}).`);
    }
    else if (c==='"') throw Error(`Unexpected quote in CSV row ${rows.length+1}.`);
    else value+=c;
    if (value.length>5000 || row.length>24 || rows.length>151) throw Error('CSV contains too many or oversized fields.');
  }
  if (quoted) throw Error('Unclosed quoted CSV field.');
  if (value || row.length) {row.push(value);if(row.some(x=>x.trim()!==''))rows.push(row);}
  if (rows.length<2) throw Error('CSV needs a header and at least one food.');
  const normalized=(v:string)=>v.trim().toLowerCase().replace(/[\s_()/\-]+/g,'');
  const heads=rows[0].map(normalized);
  if (new Set(heads).size!==heads.length) throw Error('Duplicate CSV headings.');
  const index=(...names:string[])=>heads.findIndex(h=>names.includes(h));
  const ni=index('name','foodname');
  const qi=index('startingquantity','quantity','packedquantity');
  const ui=index('unit','unittype');
  const wi=index('contentgramsperunit','gramsperunit','unitweightg','weightperunitg');
  const pi=index('packaginggrams','packagegrams','packagingweightg');
  const ci=index('category');const ti=index('notes');const cu=index('customunit');
  const cpl=index('customunitplural');const counted=index('countinpack');
  if(ni<0) throw Error('CSV needs a Name column.');
  const read=(cells:string[],i:number)=>i<0?'':(cells[i]??'').trim();
  const txt=(cells:string[],i:number)=>{
    const v=read(cells,i);
    // Undo the apostrophe added by our Excel-formula-safe exporter.
    return v.startsWith("'") && (/^[\s]*[=+\-@]/.test(v.slice(1)) || /^[\t\r]/.test(v.slice(1))) ? v.slice(1):v;
  };
  const numeric=(raw:string,defaultValue:number|null,label:string,line:number):number|null=>{
    if(!raw) return defaultValue;
    const n=Number(raw);
    if (!Number.isFinite(n) || n<0) throw Error(`Invalid ${label} on CSV row ${line}.`);
    return n;
  };
  const payload=rows.slice(1).map((cells,i)=>{
    const line=i+2;
    const name=txt(cells,ni);
    if(!name) throw Error(`Missing food name on CSV row ${line}.`);
    const rawUnit=read(cells,ui).toLowerCase()||'item';
    if(!['item','bar','packet','pouch','serving','piece','bag','custom','g'].includes(rawUnit)) throw Error(`Invalid unit on CSV row ${line}.`);
    const unitType=rawUnit as FoodItem['unitType'];
    const countFlag=read(cells,counted).toLowerCase();
    if(countFlag && !['true','false','yes','no','1','0'].includes(countFlag)) throw Error(`Invalid count-in-pack on CSV row ${line}.`);
    const category=read(cells,ci).toLowerCase();
    return {
      name,unitType,startingUnits:numeric(read(cells,qi),1,'quantity',line),
      gramsPerUnit:unitType==='g'?1:numeric(read(cells,wi),null,'unit weight',line),
      countInPack:countFlag ? ['true','yes','1'].includes(countFlag):true,
      ...(category?{category}:{}),...(txt(cells,ti)?{notes:txt(cells,ti)}:{}),
      ...(unitType==='custom'?{customUnit:txt(cells,cu),...(txt(cells,cpl)?{customUnitPlural:txt(cells,cpl)}:{})}:{}),
      ...(read(cells,pi)?{packageGrams:numeric(read(cells,pi),0,'packaging',line)}:{}),
    };
  });
  return cleanTemplates(payload,150);
}

/** Formula-safe CSV export (any user-editable text may be interpreted as a formula in spreadsheets). */
export function exportFoodInventoryCSVSafe(foods: readonly FoodItem[]): string {
  const textCell=(raw:unknown)=>{
    const value=String(raw??'');
    const safe=/^[\s]*[=+\-@]/.test(value) || /^[\t\r]/.test(value) ? `'${value}`:value;
    return `"${safe.replace(/"/g,'""')}"`;
  };
  const columns=['Name','Category','Unit','Custom unit','Custom unit plural','Starting quantity','Content grams per unit','Packaging grams','Notes','Count in pack'];
  return [columns.map(textCell).join(','),...foods.map(f=>[
    f.name,f.category??'',f.unitType??'item',f.customUnit??'',f.customUnitPlural??'',
    f.startingUnits,f.gramsPerUnit??'',f.packageGrams??'',f.notes??'',f.countInPack,
  ].map(textCell).join(','))].join('\r\n');
}

export type ImportConflictStrategy = 'skip'|'replace'|'add-quantity'|'keep-both';
export type FoodImportResult = {foods:FoodItem[];added:number;updated:number;skipped:number;warnings:string[]};
/** Conflict choices are explicit; imported IDs are never retained and linked meal IDs never change. */
export function applyFoodImport(
  current:readonly FoodItem[],incoming:readonly FoodTemplate[],selected:ReadonlySet<number>,
  strategy:ImportConflictStrategy,newId:()=>string,
):FoodImportResult {
  if(incoming.length>150) throw Error('Too many imported foods.');
  const foods:FoodItem[]=current.map(f=>({...f,customFields:f.customFields?.map(x=>({...x}))}));
  const warnings:string[]=[];
  let added=0,updated=0,skipped=0;
  const equalKey=(a:FoodTemplate,b:FoodTemplate)=>templateKeyForImport(a)===templateKeyForImport(b);
  for(let i=0;i<incoming.length;i++) {
    if(!selected.has(i)) {skipped++;continue;}
    const candidate=incoming[i];
    const existing=foods.findIndex(f=>equalKey(f,candidate));
    if(existing>=0 && strategy==='skip'){skipped++;continue;}
    if(existing>=0 && strategy==='replace'){
      const previous=foods[existing];
      // Same name + exact unit is required; linked meal quantities retain their meaning.
      foods[existing]={...foodFromTemplate(candidate,previous.id)};
      updated++;
      warnings.push(`Replaced details for ${candidate.name}. Review existing meal allocations against its new starting quantity.`);
      continue;
    }
    if(existing>=0 && strategy==='add-quantity'){
      const target=foods[existing];
      const quantity=target.startingUnits+candidate.startingUnits;
      if(quantity>10000) throw Error(`Combined starting quantity exceeds 10,000 for ${target.name}.`);
      if(target.gramsPerUnit!==candidate.gramsPerUnit || target.packageGrams!==candidate.packageGrams)
        warnings.push(`${target.name}: kept existing weight/packaging data when combining quantities.`);
      foods[existing]={...target,startingUnits:Number(quantity.toFixed(3))};updated++;continue;
    }
    if(foods.length>=150) throw Error('Not enough room for the selected import. Deselect items or remove food first.');
    const copy=foodFromTemplate(candidate,newId());
    if(existing>=0){
      let k=2,rename=`${candidate.name} (imported)`;
      const taken=(s:string)=>foods.some(f=>normalizeFoodName(f.name)===normalizeFoodName(s));
      while(taken(rename)) rename=`${candidate.name.slice(0,95)} (import ${k++})`;
      copy.name=rename.slice(0,120);
    }
    foods.push(copy);added++;
  }
  return {foods,added,updated,skipped,warnings};
}
export function templateKeyForImport(f:FoodTemplate):string {
  return `${normalizeFoodName(f.name)}\u0000${f.unitType??'item'}\u0000${normalizeFoodName(f.customUnit??'')}`;
}

/** Merge reusable snapshots without touching trip IDs or existing kits. */
export function mergeReusableFoods(current:FoodLibrary,incoming:FoodLibrary,replace=false):FoodLibrary {
  const foods=[...current.foods];
  for(const food of incoming.foods){
    const index=foods.findIndex(f=>templateKeyForImport(f)===templateKeyForImport(food));
    if(index>=0){if(replace)foods[index]=food;continue;}
    if(foods.length>=150)throw Error('My Foods is full (150 foods).');
    foods.push(food);
  }
  const bundles=[...current.bundles];
  for(const bundle of incoming.bundles){
    if(bundles.some(b=>b.id===bundle.id||normalizeFoodName(b.name)===normalizeFoodName(bundle.name))) {
      if(replace)throw Error('A kit with that name already exists in My Foods.');
      continue;
    }
    if(bundles.length>=60)throw Error('My Foods is full (60 kits).');
    bundles.push(bundle);
  }
  return readFoodLibraryJSON(JSON.stringify({version:1,foods,bundles}));
}
