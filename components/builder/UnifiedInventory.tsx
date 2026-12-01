"use client";

import PlannerDialog, { plannerDialogHeader, plannerDialogClose } from "@/components/ui/PlannerDialog";
import FormSelect from "@/components/ui/FormSelect";
import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle, Backpack, Package, Check, ChevronDown, ChevronRight, Droplets, Flame, Info, LayoutGrid, List, Pencil, Plus,
  Search, Utensils, X,
} from "lucide-react";
import type { InventoryRow, InventoryFilter, InventoryTarget, InventoryKind, InventorySort } from "@/lib/inventory-workspace";
import { filterInventoryRows, inventoryGroupWeight } from "@/lib/inventory-workspace";
import QuantityStepperControl from "@/components/builder/QuantityStepperControl";
import RemoveItemControl from "@/components/builder/RemoveItemControl";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700";
const quietButton = `inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-950 ${focus}`;
const iconButton = `inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-950 ${focus}`;
const categories = [
  { id: "food", name: "Food", icon: Utensils },
  { id: "water", name: "Water", icon: Droplets },
  { id: "fuel", name: "Fuel", icon: Flame },
  { id: "equipment", name: "Equipment", icon: Backpack },
] as const;
type Category = Exclude<InventoryFilter, "all">;
const actions = [
  { kind: "food-add", label: "Food", group: "food", icon: Utensils },
  { kind: "food-library", label: "My Foods", group: "food", icon: Utensils },
  { kind: "food-batch-add", label: "Batch add food", group: "food", icon: Utensils },
  { kind: "container", label: "Water container", group: "water", icon: Droplets },
  { kind: "fuel", label: "Fuel supply", group: "fuel", icon: Flame },
  { kind: "treatment", label: "Water treatment supply", group: "equipment", icon: Droplets },
  { kind: "filter", label: "Water filter", group: "equipment", icon: Droplets },
] as const;
type AddAction = (typeof actions)[number];
const editorTitles = {
  "food-add": "Add food", "food-library": "My Foods", "food-batch-add": "Batch add food",
  "food-batch-edit": "Batch edit food", "food-trash": "Recently removed food",
  "food-import": "Import food",
} as const;
// Row markup is adapted directly from BuildRow.tsx and app/build/[id]/page.tsx.
// Inventory quantities use the existing draft callbacks, not Builder server actions.
// One alignment grid for the column labels and every row; group headers are not rows.
const builderItemColumns = "grid-cols-[minmax(0,1fr)_minmax(126px,172px)_112px_80px]";
const allItemColumns = "grid-cols-[minmax(0,1fr)_112px_minmax(126px,172px)_112px_80px]";
const rowInset = "px-4 sm:px-5";
const sectionAction = `inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-green-800 hover:bg-green-50 hover:text-green-950 sm:gap-1.5 sm:px-2 sm:text-sm ${focus}`;
// Preserve shared controls; only the inventory wrapper defines density and touch targets.
const itemActions = "flex items-center justify-end gap-1.5 [&>button:last-child]:m-0 [&>button:last-child]:h-8 [&>button:last-child]:w-8 [&>button:last-child]:rounded-md [&>button:last-child]:leading-none [&>button:last-child]:hover:bg-red-50 max-md:[&>button:last-child]:min-h-9 max-md:[&>button:last-child]:min-w-9";
const itemColor = {food:"bg-green-50 text-green-800",water:"bg-sky-50 text-sky-700",fuel:"bg-orange-50 text-orange-700",equipment:"bg-slate-100 text-slate-600"} as const;
const itemNames: Record<InventoryKind,string> = {food:"food",container:"water container",treatment:"water treatment supply",filter:"water filter",fuel:"fuel supply",stove:"stove"};
type InventoryView = "row" | "grid";
const viewKey = "trailpicker.inventory.view";
const readable = (value: string) => value === "Unknown" ? "Not set" : value;
const addLabels: Record<Category, string> = {
  food: "Add food", water: "Add container", fuel: "Add fuel supply", equipment: "Add equipment",
};

function InventoryRowItem({ row, filter, selected, view, showCategory, onEdit, onFoodQuantity, onSetFoodQuantity, onRemove }: {
  row: InventoryRow; filter: InventoryFilter; selected: boolean; view: InventoryView; showCategory: boolean;
  onEdit: () => void; onSetFoodQuantity?: (id:string,value:number)=>void; onRemove: () => void; onFoodQuantity: (id: string, delta: number) => void;
}) {
  const description = row.detail.replace(/ · Builder(?=$| · )/g, " · Linked from Builder").replace(/Weight unknown/g, "Weight not set");
  const detailFields = filter === "food" ? [
    { label: "Scheduled", value: row.scheduled }, { label: "Unassigned", value: row.unassigned },
  ] : filter === "water" ? [{ label: "Capacity", value: row.capacity }]
    : filter === "fuel" ? [{ label: "Available", value: row.availability }] : [];
  const subtitle = filter === "water" ? description.replace(/ · [^·]+ capacity(?= · |$)/, "")
    : filter === "fuel" && row.availability ? description.replace(` · ${row.availability}`, "") : description;
  const qtyUnknown = row.quantity === "Unknown";
  const weightUnknown = row.weight === "Unknown" || row.weight === "Not recorded";
  const grid = view === "grid";
  const quantity = row.kind === "food" ? <div className="flex min-w-0 max-w-full items-center gap-1.5 max-sm:[&_.builder-quantity-stepper_input]:w-12">
    <QuantityStepperControl quantityLabel={row.stepQuantity ?? row.quantity.split(" ")[0]} onChange={delta => onFoodQuantity(row.id, delta)}
      onSetQuantity={onSetFoodQuantity ? value=>onSetFoodQuantity(row.id,value) : undefined} quantityInputLabel={`Quantity for ${row.name}`}
      decreaseDisabled={row.decreaseDisabled} increaseDisabled={row.increaseDisabled} decreaseLabel={`Decrease ${row.name}`} increaseLabel={`Increase ${row.name}`}
      wide={String(row.stepQuantity ?? row.quantity.split(" ")[0]).length > 3} />
    {row.stepUnit && <span title={row.stepUnit} className="min-w-0 max-w-[4.5rem] truncate text-xs text-gray-500 max-sm:max-w-12">{row.stepUnit}</span>}
  </div> : <span className={`shrink-0 text-sm tabular-nums ${qtyUnknown ? "text-gray-500" : "text-gray-700"}`}>{readable(row.quantity)}</span>;
  const name = <button type="button" onClick={onEdit} aria-haspopup="dialog" aria-expanded={selected} aria-controls="unified-inventory-editor"
    className={`block max-w-full break-words text-left text-sm font-semibold leading-5 text-gray-950 hover:underline hover:text-green-800 [overflow-wrap:anywhere] ${focus}`}>{row.name}</button>;
  const details = <>{subtitle && <p className="mt-0.5 break-words text-xs leading-4 text-gray-500">{subtitle}</p>}
    {detailFields.length > 0 && <dl className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs leading-5">
      {detailFields.map(field => field.value !== undefined && <div key={field.label} className="flex flex-wrap items-baseline gap-1">
        <dt className="text-gray-500">{field.label}:</dt><dd className="font-medium text-gray-700">{field.value}</dd>
      </div>)}
    </dl>}</>;
  const weight = <span className={`tabular-nums ${weightUnknown || row.weight === "In Builder" || row.weight === "Excluded" ? "text-gray-500" : "text-gray-950"}`}>{readable(row.weight)}</span>;
  const edit = <button type="button" aria-label={`${selected ? "Close editor for" : "Edit"} ${row.name}`} title={selected ? "Close editor" : "Edit item"}
    aria-haspopup="dialog" aria-expanded={selected} aria-controls="unified-inventory-editor" onClick={onEdit}
    className={`inline-flex h-8 w-8 max-md:h-9 max-md:w-9 shrink-0 items-center justify-center rounded-md border border-gray-200 text-gray-500 hover:text-green-800 hover:bg-green-50 hover:border-green-200 ${focus} ${selected ? "bg-green-50 text-green-800" : ""}`}>
    {selected ? <X className="h-4 w-4" aria-hidden="true" /> : <Pencil className="h-4 w-4" aria-hidden="true" />}
  </button>;
  const remove = <RemoveItemControl label={`Remove ${row.name}`} title={row.removeBlocked ?? "Remove item"} disabled={!!row.removeBlocked} onClick={onRemove} />;
  const category = categories.find(c => c.id === row.group)!;
  const categoryLabel = <span className="text-xs font-medium text-gray-500">{category.name}</span>;
  const ItemIcon=row.kind==='filter'||row.kind==='treatment'?Droplets:category.icon;
  const categoryIcon=<span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${itemColor[row.group]}`} title={category.name}><ItemIcon className="h-[18px] w-[18px]" aria-hidden="true"/><span className="sr-only">{category.name}</span></span>;
  if (grid) return <li className={`flex min-w-0 flex-col rounded-lg border border-gray-200 bg-white p-4 transition-colors ${selected ? "border-green-600 ring-1 ring-green-600" : "hover:border-gray-300"}`}>
    <div className="flex items-start justify-between gap-2">{categoryIcon}<div className="min-w-0 flex-1">{name}{details}{showCategory && <div className="mt-1">{categoryLabel}</div>}</div><div className={itemActions}>{edit}{remove}</div></div>
    <div className="mt-auto pt-3"><div className="flex flex-wrap items-end justify-between gap-2 border-t border-gray-100 pt-3 text-sm">
      <div className="space-y-1"><p className="text-xs text-gray-500">{row.kind === "container" ? "Starting volume" : "Quantity"}</p>{quantity}</div>
      <div className="space-y-1 text-right"><p className="text-xs text-gray-500">Weight</p>{weight}</div>
    </div></div>
  </li>;
  return <li className={`grid ${showCategory ? allItemColumns : builderItemColumns} ${rowInset} max-md:grid-cols-[minmax(0,1fr)_auto_auto] max-md:gap-x-2 max-md:gap-y-2 items-center min-h-[62px] py-3 transition-colors ${selected ? "bg-green-50/60" : "hover:bg-gray-50/70"}`}>
    <div className="min-w-0 max-md:col-span-2 max-md:row-start-1 pr-2">
      <div className="flex min-w-0 items-center gap-3">
        {categoryIcon}
        <div className="min-w-0 flex-1">{name}{details}</div>
      </div>
    </div>
    {showCategory && <div className="min-w-0 max-md:hidden">{categoryLabel}</div>}
    <div className="flex min-w-0 items-center justify-start max-md:col-start-1 max-md:row-start-2">{quantity}</div>
    <div className="text-right pr-3 max-md:col-start-2 max-md:col-span-2 max-md:row-start-2 max-md:pr-0 text-sm">
      <span className="hidden text-xs text-gray-500 max-md:block">Weight</span>{weight}
    </div>
    <div className={`${itemActions} max-md:col-start-3 max-md:row-start-1`}>{edit}{remove}</div>
  </li>;
}

export default function UnifiedInventory({ rows, target, onTarget, onAdd, summary, children, archiveCount = 0, onFoodQuantity, onSetFoodQuantity, formatWeight = n=>`${n} g`, onRemove, active = true, notice, editorNew, onApplyEditor, editorError }: {
  rows: InventoryRow[]; target: InventoryTarget | null; onTarget: (t: InventoryTarget | null) => void;
  onAdd: (kind: InventoryKind) => void; summary: { label: string; value: string; detail?: string }[];
  children: ReactNode; onRemove: (row: InventoryRow) => void; archiveCount?: number; formatWeight?: (grams:number)=>string; onSetFoodQuantity?: (id:string,value:number)=>void; onFoodQuantity: (id: string, delta: number) => void; active?: boolean; notice?: string; editorNew?: boolean; onApplyEditor?:()=>void; editorError?:string;
}) {
  const [view, setView] = useState<InventoryView>("row");
  useEffect(() => {
    let active=true;
    const restore=()=>{
      if(!active)return;
      try {
        const saved=window.localStorage.getItem(viewKey);
        if(saved==="row"||saved==="grid")setView(saved);
      } catch { /* Storage can be unavailable in private/restricted contexts. */ }
    };
    const onStorage=(event:StorageEvent)=>{if(event.key===viewKey||event.key===null)restore();};
    queueMicrotask(restore);
    window.addEventListener("storage",onStorage);
    return()=>{active=false;window.removeEventListener("storage",onStorage);};
  }, []);
  const changeView = (next: InventoryView) => {
    setView(next);
    try { window.localStorage.setItem(viewKey, next); } catch { /* Still switch in memory. */ }
  };
  const [filter, setFilter] = useState<InventoryFilter>("all");
  const [search, setSearch] = useState("");
  const [attention, setAttention] = useState(false);
  const [sort, setSort] = useState<InventorySort | "grouped">("original");
  const [collapsed, setCollapsed] = useState<Partial<Record<Category,boolean>>>({});
  const [addMenu, setAddMenu] = useState<"global" | "equipment" | null>(null);
  const needsDetails = (r: InventoryRow) => r.attention || !!r.weightIncomplete || r.weight === "Unknown" || r.quantity === "Unknown";
  const visible = filterInventoryRows(rows, filter, search, false, sort === "grouped" ? "original" : sort).filter(r => !attention || needsDetails(r));
  const counts = { all: rows.length, food: 0, water: 0, fuel: 0, equipment: 0 };
  for (const row of rows) counts[row.group]++;
  const filtering = !!search.trim() || attention;
  const expandCategory = (category:Category) => setCollapsed(current=>({...current,[category]:false}));
  const selectCategory = (next:InventoryFilter) => {
    setFilter(next);if(next!=="all") { expandCategory(next); if(sort === "grouped") setSort("original"); } choose(null);
  };
  const choose = (next: InventoryTarget | null) => {
    setAddMenu(null);
    onTarget(next);
  };
  const addItem = (action: AddAction) => {
    setAddMenu(null); setSearch(""); setAttention(false);
    expandCategory(action.group);
    if (filter !== "all") setFilter(action.group);
    if (action.kind === "food-add" || action.kind === "food-library" || action.kind === "food-batch-add") choose({ kind: action.kind });
    else onAdd(action.kind);
  };
  const renderAddMenu = (scope: "global" | "equipment") => addMenu === scope && <>
    <button type="button" tabIndex={-1} aria-label="Close add menu" className="fixed inset-0 z-[25] cursor-default" onClick={() => setAddMenu(null)} />
    <div className={`absolute right-0 top-full z-30 mt-1.5 w-56 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg`} onKeyDown={e => { if (e.key === "Escape") setAddMenu(null); }}>
      {actions.filter(a => scope === "global" || a.group === "equipment").map(action => <button type="button" key={action.kind}
        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-100 ${focus}`} onClick={() => addItem(action)}>
        <action.icon className="h-4 w-4 text-gray-500" aria-hidden="true" />{action.label}
      </button>)}
    </div>
  </>;
  const groupAdd = (category: Category) => {
    if (category === "equipment") setAddMenu(value => value === "equipment" ? null : "equipment");
    else { const action = actions.find(a => a.group === category); if (action) addItem(action); }
  };
  const editorTitle = target ? ("id" in target ? `${editorNew?"Add":"Edit"} ${itemNames[target.kind]}` : editorTitles[target.kind]) : "";
  const editorSubtitle = target && "id" in target && !editorNew ? rows.find(r => r.kind === target.kind && r.id === target.id)?.name : undefined;
  const editorGroup = target?.kind === "container" ? "water" : target?.kind === "fuel" ? "fuel" : target?.kind === "filter" || target?.kind === "treatment" || target?.kind === "stove" ? "equipment" : "food";
  const EditorIcon = target?.kind === "filter" || target?.kind === "treatment" ? Droplets : categories.find(c=>c.id===editorGroup)!.icon;

  const grouped = filter === "all" && sort === "grouped";
  const showCategory = filter === "all" && !grouped;
  const currentRows = filter === "all" ? rows : rows.filter(r => r.group === filter);
  const missing = currentRows.filter(needsDetails).length;
  const allMissing = rows.filter(needsDetails).length;
  const countedRows = rows.filter(r => r.weight !== "In Builder" && r.weight !== "Excluded");
  const knownWeight = countedRows.reduce((sum,r) => sum + (r.knownWeightGrams ?? 0), 0);
  const incompleteWeight = countedRows.some(r => r.weightIncomplete || r.knownWeightGrams === undefined);
  const knownLabel = incompleteWeight && !knownWeight ? "—" : formatWeight(knownWeight);
  const navCategories = [{ id: "all", name: "All items", icon: Package }, ...categories] as const;
  const categoryName = navCategories.find(c => c.id === filter)!.name;
  const categorySummary = (id: InventoryFilter) => {
    if (id === "all") return "All packed supplies";
    if (id === "equipment") {
      const items = rows.filter(r => r.group === "equipment");
      return items.length && items.every(r => r.weight === "In Builder") ? "Weight in Builder" : items.length ? "Gear and treatment supplies" : "No equipment";
    }
    const stat = summary.find(x => x.label.toLowerCase() === id);
    if (!stat) return "—";
    return `${readable(stat.value)}${id === "water" && stat.detail ? ` · ${stat.detail}` : ""}`;
  };
  const countLabel = (id: InventoryFilter, count: number) => `${count} ${id === "water" ? (count === 1 ? "container" : "containers") : id === "fuel" ? (count === 1 ? "supply" : "supplies") : (count === 1 ? "item" : "items")}`;
  const primary = `inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-green-900 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-800 ${focus}`;
  const secondary = `inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 ${focus}`;
  const reset = () => {setSearch("");setAttention(false);setSort("original");};
  const renderRows = (items: InventoryRow[], label: string, categoryColumn = false) => <ul aria-label={label} className={view === "row" ? "divide-y divide-gray-100" : "grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3"}>
    {items.map(row => {
      const selected = !!target && "id" in target && target.kind === row.kind && target.id === row.id;
      return <InventoryRowItem key={`${row.kind}:${row.id}`} row={row} filter={filter} showCategory={categoryColumn} view={view} selected={selected} onEdit={() => choose(selected ? null : {kind:row.kind,id:row.id})} onFoodQuantity={onFoodQuantity} onSetFoodQuantity={onSetFoodQuantity} onRemove={() => onRemove(row)} />;
    })}
  </ul>;
  const categoryAddButton = (category: Category, prominent = false) => <div className="relative inline-flex" onKeyDown={e => { if(e.key === "Escape") setAddMenu(null); }}>
    <button type="button" aria-label={`Add ${category}`} aria-expanded={category === "equipment" ? addMenu === "equipment" : undefined}
      className={prominent ? primary : sectionAction} onClick={() => groupAdd(category)}><Plus className="h-4 w-4" aria-hidden="true" />{addLabels[category]}</button>
    {category === "equipment" && renderAddMenu("equipment")}
  </div>;
  const anyExpanded = !grouped || categories.some(c => visible.some(r => r.group === c.id) && (filtering || !collapsed[c.id]));
  const CategoryIcon = navCategories.find(c => c.id === filter)!.icon;

  return <section aria-label={active ? "Unified inventory" : undefined} className={active ? "grid w-full min-w-0 items-start gap-4 lg:grid-cols-[232px_minmax(0,1fr)] xl:grid-cols-[244px_minmax(0,1fr)]" : "min-w-0"}>
    {active && <aside aria-label="Inventory categories" className="hidden rounded-xl border border-gray-200 bg-white p-3 lg:block">
      <nav className="space-y-1" aria-label="Inventory category navigation">
        {navCategories.map(category => <button key={category.id} type="button" aria-label={category.name} aria-pressed={filter === category.id} onClick={() => selectCategory(category.id)}
          className={`flex min-h-[54px] w-full items-center gap-3 rounded-lg border px-2.5 py-2 text-left transition-colors ${focus} ${filter === category.id ? "border-green-100 bg-green-50 text-green-900" : "border-transparent text-gray-800 hover:bg-gray-50"}`}>
          <category.icon className={`h-[18px] w-[18px] shrink-0 ${filter === category.id ? "text-green-800" : "text-gray-500"}`} aria-hidden="true" />
          <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{category.name}</span><span className="mt-0.5 block break-words text-xs leading-4 text-gray-600">{categorySummary(category.id)}</span></span>
          <span className="self-start pt-0.5 text-xs tabular-nums text-gray-500">{counts[category.id]}</span>
        </button>)}
      </nav>
      <div className="mx-2 mt-4 border-t border-gray-200 pt-4 pb-2">
        <p className="text-xs font-medium text-gray-600">Known inventory weight</p>
        <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-gray-950">{knownLabel}{incompleteWeight && knownWeight > 0 && <span className="ml-1 text-sm font-medium text-gray-500">+ ?</span>}</p>
        <p className="mt-1 text-xs leading-5 text-gray-500">Excludes Builder-counted weight</p>
        {(incompleteWeight || allMissing > 0) && <p className="mt-1 flex items-start gap-1.5 text-xs leading-5 text-amber-800" title={incompleteWeight ? "Weight total incomplete" : undefined}><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{allMissing > 0 ? `${allMissing} ${allMissing === 1 ? "item needs" : "items need"} details` : "Weight total incomplete"}</p>}
      </div>
    </aside>}
    {active && <div className="flex min-w-0 items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 lg:hidden">
      <FormSelect aria-label="Inventory category" value={filter} onChange={e => selectCategory(e.target.value as InventoryFilter)} className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm font-medium text-gray-900">
        {navCategories.map(c => <option key={c.id} value={c.id}>{c.name} ({counts[c.id]})</option>)}
      </FormSelect>
      <div className="shrink-0 text-right text-xs text-gray-500">Known weight<p className="mt-0.5 font-semibold tabular-nums text-gray-900">{knownLabel}{incompleteWeight && knownWeight > 0 ? " + ?" : ""}</p></div>
    </div>}
    <div id="inventory-list-start" className={active ? "min-w-0 scroll-mt-20 rounded-xl border border-gray-200 bg-white" : "min-w-0 space-y-3"}>
      {active && <div className="relative z-20 rounded-t-xl border-b border-gray-200 bg-white" aria-label="Inventory navigation">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 sm:px-5 sm:pt-5">
          <div className="min-w-0 flex-1"><h4 className="text-xl font-semibold tracking-tight text-gray-950">{categoryName}</h4>
            <p className="mt-1 text-xs leading-5 text-gray-600 sm:text-sm">{countLabel(filter, counts[filter])}{filter !== "all" && <> · {categorySummary(filter)}</>}{filtering && <> · {visible.length} shown</>}{missing > 0 && <span className="text-amber-800"> · {missing} {missing === 1 ? "item needs" : "items need"} details</span>}</p>
          </div>
          <div className="relative" onKeyDown={e => { if(e.key === "Escape") setAddMenu(null); }}>
            <button type="button" aria-label="Add item" aria-expanded={addMenu === "global"} className={primary} onClick={() => setAddMenu(v=>v === "global" ? null : "global")}><Plus className="h-4 w-4" aria-hidden="true"/> Add item <ChevronDown className="h-3.5 w-3.5" aria-hidden="true"/></button>
            {renderAddMenu("global")}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5 sm:pb-4">
          <div className="relative min-w-[8rem] flex-1 basis-40 max-[360px]:basis-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input aria-label="Search all inventory" placeholder="Search inventory…" value={search} onChange={e=>setSearch(e.target.value)} className="h-10 w-full rounded-lg border border-gray-300 bg-white pl-9 pr-9 text-sm text-gray-900 placeholder:text-gray-400 focus:border-green-700 focus:outline-none focus:ring-1 focus:ring-green-700" />
            {search && <button type="button" aria-label="Clear search" onClick={()=>setSearch("")} className={`absolute right-1 top-1/2 -translate-y-1/2 ${iconButton}`}><X className="h-4 w-4" aria-hidden="true"/></button>}
          </div>
          <FormSelect aria-label="Sort inventory" value={sort} onChange={e=>setSort(e.target.value as typeof sort)} className="h-10 min-w-0 max-w-full rounded-lg border border-gray-300 bg-white px-2.5 text-sm text-gray-800 max-[360px]:max-w-[9rem]">
            <option value="original">Original order</option><option value="name">Name A–Z</option><option value="weight">Heaviest first</option><option value="quantity">Quantity (by unit)</option>{filter === "all" && <option value="grouped">Group by category</option>}
          </FormSelect>
          <label className="inline-flex min-h-10 shrink-0 items-center gap-2 px-1 text-xs text-gray-600 sm:text-sm"><input type="checkbox" className="h-4 w-4 accent-green-800" checked={attention} onChange={e=>setAttention(e.target.checked)} /> Needs details</label>
          <div role="group" aria-label="Inventory view" className="ml-auto inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-gray-300 bg-white p-1">
            {([{id:"row",label:"Row view",icon:List},{id:"grid",label:"Grid view",icon:LayoutGrid}] as const).map(option=><button key={option.id} type="button" aria-label={option.label} title={option.label} aria-pressed={view===option.id} onClick={()=>changeView(option.id)} className={`inline-flex h-8 w-8 items-center justify-center rounded-md ${focus} ${view===option.id?"bg-green-50 text-green-900":"text-gray-500 hover:bg-gray-50"}`}><option.icon className="h-4 w-4" aria-hidden="true"/></button>)}
          </div>
          {filter === "food" && <button type="button" className={secondary} onClick={()=>choose({kind:"food-batch-edit"})}>Batch edit food</button>}
          {filter === "food" && archiveCount > 0 && <button type="button" className={quietButton} aria-label={`Recently removed (${archiveCount})`} onClick={()=>choose({kind:"food-trash"})}>Recently removed ({archiveCount})</button>}
        </div>
      </div>}
      {active && notice && <p role="status" className="mx-4 my-3 rounded-lg bg-amber-50 px-3 py-2 text-sm leading-5 text-amber-900">{notice}</p>}
      {/* Keep food import/export listeners mounted even when the native dialog is closed. */}
      <PlannerDialog id="unified-inventory-editor" open={active&&!!target} labelledBy="inventory-editor-title" size={target?.kind==='food-batch-edit'?'wide':target?.kind==='food-import'||target?.kind==='food'?'xl':'md'} scroll="body" onDismiss={()=>choose(null)}>
        <div className="flex max-h-[85dvh] min-h-0 flex-col">
          <header className={plannerDialogHeader}>
            <div className="min-w-0"><h3 id="inventory-editor-title" className="flex items-center gap-2 text-base font-semibold text-gray-950"><EditorIcon className={`h-4 w-4 shrink-0 ${editorGroup==='fuel'?'text-orange-600':editorGroup==='water'||target?.kind==='filter'||target?.kind==='treatment'?'text-sky-700':'text-green-800'}`}/>{editorTitle}</h3>{editorSubtitle&&<p className="mt-1 break-words text-xs text-gray-500">{editorSubtitle}</p>}</div>
            <button type="button" aria-label="Close inventory editor" className={plannerDialogClose} onClick={()=>choose(null)}><X className="h-4 w-4" aria-hidden="true"/></button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>
          {onApplyEditor&&<footer className="shrink-0 space-y-2 border-t border-gray-100 px-5 py-4">
            {editorError&&<p role="alert" className="text-sm text-red-700">{editorError}</p>}
            <div className="flex items-center justify-end gap-2"><button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100" onClick={()=>choose(null)}>Cancel</button><button type="button" className={primary} onClick={onApplyEditor}><Check className="h-4 w-4" aria-hidden="true"/>{editorNew?'Add item':'Apply changes'}</button></div>
          </footer>}
        </div>
      </PlannerDialog>
      {active && <div data-inventory-view={view} className="min-w-0">
        {view === "row" && visible.length > 0 && anyExpanded && <div data-inventory-columns={true} className={`grid max-md:hidden ${showCategory ? allItemColumns : builderItemColumns} ${rowInset} border-b border-gray-200 bg-gray-50 py-2.5 text-xs font-medium text-gray-600`} aria-hidden="true"><div>Item</div>{showCategory && <div>Category</div>}<div>Quantity</div><div className="pr-3 text-right">Weight</div><div/></div>}
        {visible.length === 0 && filtering ? <div className="px-5 py-14 text-center"><Search className="mx-auto mb-3 h-6 w-6 text-gray-400" aria-hidden="true"/><p className="font-semibold text-gray-950">No matching items</p><p className="mt-1 text-sm text-gray-500">Try another search or clear the filters.</p><button type="button" className={`${secondary} mt-4`} onClick={reset}>Clear filters</button></div>
        : grouped && rows.length > 0 ? categories.map(category => {
          const items=visible.filter(r=>r.group===category.id); if (!items.length && filtering) return null;
          const open=filtering || !collapsed[category.id];
          return <section key={category.id} aria-labelledby={`inventory-group-${category.id}`} className="border-b border-gray-200 last:border-b-0">
            <div data-inventory-group-header={true} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-gray-50 px-4 py-3 sm:px-5">
              <h5 id={`inventory-group-${category.id}`} className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-gray-950"><button type="button" aria-label={`${open?"Collapse":"Expand"} ${category.name}`} aria-expanded={open} aria-controls={`inventory-items-${category.id}`} disabled={filtering} className={`flex items-center gap-2 ${focus}`} onClick={()=>setCollapsed(current=>({...current,[category.id]:open}))}>{open?<ChevronDown className="h-4 w-4 text-gray-500" aria-hidden="true"/>:<ChevronRight className="h-4 w-4 text-gray-500" aria-hidden="true"/>}{category.name}</button><span className="text-xs font-normal text-gray-500">{countLabel(category.id,items.length)}</span><span className="text-xs font-normal text-gray-600">{inventoryGroupWeight(items,formatWeight)}</span></h5>
              {category.id === "food" && items.length > 0 && <button type="button" className={sectionAction} onClick={()=>choose({kind:"food-batch-edit"})}>Batch edit food</button>}{categoryAddButton(category.id)}
            </div>
            <div id={`inventory-items-${category.id}`} hidden={!open}>{open && items.length > 0 && renderRows(items,`${category.name} inventory`)}</div>
          </section>;
        }) : visible.length > 0 ? renderRows(visible,`${categoryName} inventory`,showCategory)
        : <div className="flex flex-col items-center gap-2 px-5 py-12 text-center sm:py-16"><div className="mb-1 flex h-12 w-12 items-center justify-center rounded-xl bg-green-50 text-green-800"><CategoryIcon className="h-6 w-6" aria-hidden="true"/></div><h5 className="text-base font-semibold text-gray-950">{filter === "all" ? "Your inventory is empty" : `No ${filter === "water" ? "water containers" : filter === "fuel" ? "fuel supplies" : filter === "food" ? "food items" : "equipment"} yet`}</h5><p className="max-w-sm text-sm leading-6 text-gray-500">{filter === "all" ? "Add food, water containers, fuel or equipment to start preparing supplies for your trip." : `Add your first item to start building your ${categoryName.toLowerCase()} inventory.`}</p><div className="mt-3 flex flex-wrap justify-center gap-2">{filter === "all" ? categories.map(c=><div key={c.id}>{categoryAddButton(c.id)}</div>) : categoryAddButton(filter,true)}</div></div>}
        {rows.some(r=>r.weight === "In Builder") && <div className="flex items-start gap-2 border-t border-gray-200 px-4 py-3 text-xs leading-5 text-gray-500 sm:px-5"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true"/>Linked equipment is counted in Builder, not again in inventory weight.</div>}
      </div>}
    </div>
  </section>;
}



