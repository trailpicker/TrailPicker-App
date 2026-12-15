"use client";

import Link from "next/link";
import { useState } from "react";
import { ChefHat, ChevronRight, Library, Plus, Search, ShoppingBasket, X } from "lucide-react";
import FormSelect from "@/components/ui/FormSelect";

const types = {
  "Gear template": [Library, "bg-green-50 text-green-800", "/discover"],
  Food: [ShoppingBasket, "bg-amber-50 text-amber-800", "/profile/templates/food?create=food"],
  "Food kit": [Library, "bg-blue-50 text-blue-800", "/profile/templates/food?create=kit"],
  Meal: [ChefHat, "bg-orange-50 text-orange-800", "/profile/templates/meals?create=meal"],
} as const;

export type Entry = {
  kind: keyof typeof types;
  name: string;
  detail: string;
  keywords: string;
  href: string;
};

const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const byName = new Intl.Collator("en-CA", { numeric: true, sensitivity: "base" });

export default function TemplateIndex({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("name");
  const words = normalize(query).trim().split(/\s+/);
  const results = entries.filter(row => {
    const text = normalize([row.kind, row.name, row.keywords, row.detail].join(" "));
    return words.every(word => text.includes(word));
  }).sort((a,b) => {
    const name = byName.compare(a.name,b.name);
    if (sort === "type") return byName.compare(a.kind,b.kind) || name;
    return sort === "reverse" ? -name : name;
  });

  return (
    <section aria-label="Templates">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 focus-within:ring-2 focus-within:ring-green-700 sm:min-w-52 sm:flex-1">
          <Search aria-hidden className="size-4 text-slate-500"/>
          <input aria-label="Search templates" type="search" value={query} onChange={e=>setQuery(e.target.value)}
            className="min-w-0 flex-1 text-sm outline-none [&::-webkit-search-cancel-button]:appearance-none" placeholder="Search templates"/>
          {query && <button type="button" aria-label="Clear search" onClick={()=>setQuery("")}><X className="size-4"/></button>}
        </label>
        <FormSelect aria-label="Sort templates" value={sort} onChange={e=>setSort(e.target.value)}
          className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm">
          <option value="name">Name A–Z</option><option value="reverse">Name Z–A</option><option value="type">By type</option>
        </FormSelect>
        <details className="relative ml-auto" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open=false;}}
          onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.currentTarget.querySelector("summary")?.focus();}}}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl bg-green-900 px-4 text-sm font-semibold text-white hover:bg-green-800">
            <Plus className="size-4"/>Create
          </summary>
          <div className="absolute right-0 z-20 mt-2 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
            {Object.entries(types).map(([label,[Icon,,href]])=><Link key={label} href={href} className="flex items-center gap-3 rounded-lg p-3 text-sm font-medium hover:bg-emerald-50"><Icon className="size-4 text-green-800"/>{label === "Gear template" ? "Explore gear packs" : label}</Link>)}
          </div>
        </details>
      </div>
      <p role="status" className="my-4 text-xs font-medium text-slate-500">{results.length} of {entries.length} saved</p>
      {results.length ? <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
        {results.map(row=>{
          const [Icon,color] = types[row.kind];
          return <li key={row.href}><Link href={row.href} prefetch={false} className="flex items-center gap-3 rounded-xl p-3 hover:bg-slate-50 focus-visible:outline-green-700 sm:gap-4 sm:p-4">
            <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${color}`}><Icon className="size-5" aria-hidden/></span>
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-semibold text-slate-950 sm:text-base">{row.name}</span>
              <span className="mt-1 block text-xs leading-5 text-slate-500">{row.detail}</span>
            </span>
            <span className="text-xs font-medium text-slate-600">{row.kind}</span>
            <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden/>
          </Link></li>;
        })}
      </ul> : <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
        <h3 className="font-semibold">{entries.length ? "No matching items" : "Your library is empty"}</h3>
        {entries.length ? <button className="mt-2 text-sm font-semibold text-green-800" onClick={()=>setQuery("")}>Clear search</button> :
        <p className="mt-2 text-sm text-slate-500">Explore gear packs or use Create to add food, kits and meals.</p>}
      </div>}
    </section>
  );
}
