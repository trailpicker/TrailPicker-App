"use client";

// This is the original Analysis tab FindingCard, extracted for reuse rather
// than replaced by a second card design. The only addition is Ignore/Restore.
import { useState } from 'react';
import { WorkspaceSidebar, WorkspaceSidebarItem } from "./WorkspaceSidebar";
import Link from 'next/link';
import { WorkspaceTableRow, WorkspaceTableRows } from './WorkspaceTable';
import { AlertTriangle, CheckCircle2, ChevronDown, HelpCircle, Info, ShieldAlert, Sparkles, Backpack, Tent, CloudSun, Droplets, Flame, Utensils, Package, Map as MapIcon, List, EyeOff, Search } from 'lucide-react';
import type { Finding, FindingLevel } from '@/lib/pack-intelligence';

const tags:Record<FindingLevel,{text:string;icon:typeof Info;style:string}> = {
  critical:{text:'Official alert',icon:ShieldAlert,style:'bg-red-50 text-red-900 border-red-200'},
  review:{text:'Needs review',icon:AlertTriangle,style:'bg-amber-50 text-amber-950 border-amber-200'},
  opportunity:{text:'Improvement',icon:Sparkles,style:'bg-blue-50 text-blue-950 border-blue-200'},
  unknown:{text:'Missing information',icon:HelpCircle,style:'bg-gray-50 text-gray-800 border-gray-200'},
};

function FindingCard({f,buildId,ignored=false,onToggleIgnore,compact=false,diagnostic=false}:{f:Finding;buildId?:string;ignored?:boolean;onToggleIgnore?:(f:Finding)=>void;compact?:boolean;diagnostic?:boolean}) {
  const [expanded,setExpanded]=useState(false);
  const t=tags[f.level];const Icon=t.icon;
  const label=f.level==='critical'&&f.section!=='weather'?'Issue detected':t.text;
  const details = (expanded && <div className="border-t border-gray-100 bg-gray-50 px-4 py-3 text-sm sm:px-5"><p className="font-semibold text-green-900">Next step</p><p className="mt-1 text-gray-800">{f.action}</p>{buildId&&f.destination&&<Link href={`/build/${encodeURIComponent(buildId)}?tab=trip#${f.destination}`} className="mt-2 inline-block text-xs font-semibold text-green-800 underline">{f.destination==='route'?'Review route & itinerary':'Review consumables'}</Link>}<p className="mt-2 text-xs text-gray-500">Evidence: {f.basis}</p>{onToggleIgnore&&<div className="mt-3 flex items-center justify-between gap-3"><p className="text-xs text-gray-500">Acknowledged findings still affect calculations.</p><button type="button" onClick={()=>onToggleIgnore(f)} className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100">{ignored?'Restore':'Ignore'}</button></div>}</div>);
  if (compact) return <article className={ignored?'opacity-65':''}>
    <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)} className="block w-full text-left transition-colors hover:bg-gray-50">
      <WorkspaceTableRow className="grid-cols-[minmax(0,1fr)_20px] gap-3 px-4 py-3">
        <span className="min-w-0"><span className="flex items-center gap-2 text-sm font-medium text-gray-950">{diagnostic && <span title={label} aria-label={label} className={`shrink-0 ${groupColors[f.level]}`}><Icon className="h-4 w-4" aria-hidden="true"/></span>}{ignored ? "Ignored · " : ""}{diagnostic ? f.title.startsWith(subject(f)+" · ") ? f.title.slice(subject(f).length+3) : f.title : f.title}</span><span className="block text-xs leading-relaxed text-gray-600">{!diagnostic || expanded ? f.detail : null}</span></span>
        <ChevronDown className={`h-4 w-4 text-gray-500 ${expanded?'rotate-180':''}`}/>
      </WorkspaceTableRow>
    </button>
    {details}
  </article>;
  return <article className={`overflow-hidden rounded-xl border bg-white ${f.level==='critical'?'border-red-300':'border-gray-200'} ${ignored?'opacity-65':''}`}>
    <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)} className="flex w-full items-start gap-3 p-3 text-left sm:p-4">
      <span className={`rounded-lg border p-2 ${t.style}`}><Icon className="h-5 w-5"/></span>
      <span className="min-w-0 flex-1"><span className="text-xs font-semibold text-gray-500">{ignored?'Ignored · ':''}{label}</span><span className="mt-0.5 block text-sm font-semibold text-gray-950">{f.title}</span><span className="mt-0.5 block text-xs leading-relaxed text-gray-600">{f.detail}</span></span>
      <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-gray-500 transition ${expanded?'rotate-180':''}`}/>
    </button>
    {details}

  </article>;
}
const groupOrder: FindingLevel[] = ['critical', 'review', 'unknown', 'opportunity'];
const groupLabels: Record<FindingLevel, string> = {critical:'Issues & official alerts', review:'Needs review', unknown:'Missing information', opportunity:'Improvement'};
const groupColors: Record<FindingLevel, string> = {critical:'text-red-700', review:'text-amber-700', unknown:'text-gray-600', opportunity:'text-blue-700'};

export function FindingSummary({findings}:{findings:Finding[]}) {
  return <div className="flex flex-wrap gap-x-10 gap-y-3 border-b border-[#dce2de] pb-4">
    {groupOrder.filter(level => level !== 'critical' || findings.some(f => f.level === level)).map(level => {
      const Icon = tags[level].icon;
      return <div key={level} className="min-w-[140px]">
        <div className={`flex items-center gap-2 ${groupColors[level]}`}><Icon className="h-5 w-5"/><span className="text-2xl font-semibold tabular-nums">{findings.filter(f => f.level === level).length}</span></div>
        <p className="mt-1 text-xs text-gray-600">{groupLabels[level]}</p>
      </div>;
    })}
  </div>;
}

export function FindingList({findings,empty,ignoredIds,onToggleIgnore,buildId,compact=false}:{findings:Finding[];buildId?:string;empty:string;ignoredIds?:ReadonlySet<string>;onToggleIgnore?:(f:Finding)=>void;compact?:boolean}) {
  if (!findings.length) return <div className="flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-5"><CheckCircle2 className="h-5 w-5 shrink-0 text-green-700"/><p className="text-sm text-gray-700">{empty} This is not a certification of safety or completeness.</p></div>;
  if (!compact) return <div className="space-y-3">{findings.map(f=><FindingCard key={f.id} f={f} buildId={buildId} ignored={ignoredIds?.has(f.id)} onToggleIgnore={onToggleIgnore}/>)}</div>;
  return <div className="min-w-0 space-y-3">{groupOrder.map(level => {
    const group = findings.filter(f => f.level === level);
    if (!group.length) return null;
    const Icon = tags[level].icon;
    return <section key={level} className={`overflow-hidden rounded-lg border ${level === 'critical' ? 'border-red-200 bg-red-50/40' : level === 'review' ? 'border-amber-200 bg-amber-50/40' : 'border-[#dce2de] bg-white'}`}>
      <h3 className={`flex items-center gap-2 border-b border-[#dce2de] px-4 py-2.5 text-sm font-semibold ${groupColors[level]}`}><Icon className="h-4 w-4"/>{groupLabels[level]} <span className="font-normal tabular-nums">({group.length})</span></h3>
      <WorkspaceTableRows className="divide-[#dce2de]">{group.map(f=><FindingCard key={f.id} f={f} buildId={buildId} ignored={ignoredIds?.has(f.id)} onToggleIgnore={onToggleIgnore} compact/>)}</WorkspaceTableRows>
    </section>;
  })}</div>;
}

const subjects = {
  Gear: Backpack, 'Shelter & sleep': Tent, Weather: CloudSun, Water: Droplets,
  Fuel: Flame, Food: Utensils, Resupply: Package, Route: MapIcon, Supplies: Package,
  'Other findings': Info,
};
function subject(f: Finding): keyof typeof subjects {
  const id = f.id.replace(/^gear-/, '');
  if (/^(sleep-|shelter-|pad-|missing-(sleep|shelter)|multiple-shelter)/.test(id)) return 'Shelter & sleep';
  if (f.section === 'weather' || /^(trip-low|trip-conditions|rain-layer)/.test(id)) return 'Weather';
  if (/^(water-|missing-water)/.test(id)) return 'Water';
  if (/^(fuel-|cooking-plan)/.test(id)) return 'Fuel';
  if (id.startsWith('food-')) return 'Food';
  if (id.startsWith('resupply-')) return 'Resupply';
  if (id.startsWith('consumables-')) return 'Supplies';
  if (f.section === 'optimization' || f.section === 'compatibility' || /^(unknown-weight|weight-)/.test(id)) return 'Gear';
  if (f.section === 'planning') return 'Route';
  return 'Other findings';
}
type Filter = 'all' | 'ignored' | FindingLevel;
export function FindingDiagnostics({findings,ignoredIds,onToggleIgnore,buildId,storageError}:{findings:Finding[];ignoredIds:ReadonlySet<string>;onToggleIgnore?:(f:Finding)=>void;buildId?:string;storageError?:boolean}) {
  const [filter,setFilter] = useState<Filter>('all');
  const [query,setQuery] = useState('');
  const [collapsed,setCollapsed] = useState<Partial<Record<keyof typeof subjects,boolean>>>({});
  const filters: {id:Filter;label:string;icon:typeof Info}[] = [
    {id:'all',label:'All findings',icon:List},
    ...groupOrder.map(id=>({id,label:groupLabels[id],icon:tags[id].icon})),
    {id:'ignored',label:'Ignored',icon:EyeOff},
  ];
  const matches = (f:Finding,k:Filter) => k==='ignored' ? ignoredIds.has(f.id) : !ignoredIds.has(f.id) && (k==='all'||f.level===k);
  const filtered = findings.filter(f=>matches(f,filter));
  const q = query.trim().toLowerCase();
  const shown = filtered.filter(f=>[f.title,f.detail,subject(f)].join(' ').toLowerCase().includes(q));
  const groups = new Map<keyof typeof subjects,Finding[]>();
  for(const level of groupOrder) for(const f of shown.filter(f=>f.level===level)) {
    const key=subject(f); groups.set(key,[...(groups.get(key)??[]),f]);
  }
  return <div className="grid min-w-0 items-start gap-5 md:grid-cols-[245px_minmax(0,1fr)]">
    <WorkspaceSidebar label="Finding filters" navLabel="Finding severity" footer={<p className="text-xs leading-5 text-gray-500">Compatibility checks identify potential issues and missing details. They do not guarantee trip readiness.</p>}>
      {filters.filter(v=>v.id!=='critical'||findings.some(f=>f.level==='critical')||filter==='critical').map(v=><WorkspaceSidebarItem key={v.id} label={v.label} icon={v.icon} iconClassName={v.id === 'all' || v.id === 'ignored' ? undefined : groupColors[v.id]} selected={filter===v.id} count={findings.filter(f=>matches(f,v.id)).length} onClick={()=>setFilter(v.id)}/>)}
    </WorkspaceSidebar>
    <div className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 id="compatibility-title" className="text-xl font-semibold">{filters.find(v=>v.id===filter)?.label}</h2><p className="mt-1 text-sm text-gray-600">{shown.length} {shown.length===1?"finding":"findings"}</p></div><label className="flex w-60 max-w-full items-center gap-2 rounded-lg border border-[#c5cdc8] bg-white px-3 py-2.5"><Search className="h-4 w-4 text-gray-500"/><input aria-label="Search findings" placeholder="Search findings…" value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm outline-none"/></label></div>
      {storageError && <p role="alert" className="mb-3 text-sm text-amber-800">Could not save ignored findings in this browser.</p>}
      <div className="min-w-0 columns-1 gap-3 xl:columns-2">{Array.from(groups,([name,entries])=>{const Icon=subjects[name];const closed=Boolean(collapsed[name]);const palette=name==='Fuel'?'bg-orange-50 text-orange-700':name==='Water'?'bg-sky-50 text-sky-700':name==='Weather'||name==='Shelter & sleep'?'bg-slate-100 text-slate-600':'bg-green-50 text-green-800';const summary=groupOrder.map(level=>{const n=entries.filter(f=>f.level===level).length;return n?`${n} ${level==='critical'?'critical':level==='review'?'to review':level==='unknown'?(n===1?'missing detail':'missing details'):(n===1?'improvement':'improvements')}`:null}).filter(Boolean).join(' · ');return <section key={name} className="mb-3 inline-block w-full break-inside-avoid overflow-hidden rounded-lg border border-[#dce2de] bg-white align-top"><h3><button type="button" aria-expanded={!closed} onClick={()=>setCollapsed(prev=>({...prev,[name]:!closed}))} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-50"><span className={`rounded-md p-2 ${palette}`}><Icon className="h-4 w-4"/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{name}</span><span className="block text-xs text-gray-500">{summary}</span></span><ChevronDown className={`h-4 w-4 text-gray-500 ${closed?'':'rotate-180'}`}/></button></h3>{!closed&&<WorkspaceTableRows className="border-t border-[#dce2de] divide-[#dce2de]">{entries.map(f=><FindingCard key={f.id} f={f} buildId={buildId} ignored={ignoredIds.has(f.id)} onToggleIgnore={onToggleIgnore} compact diagnostic/>)}</WorkspaceTableRows>}</section>})}</div>
      {!shown.length && <p className="py-8 text-sm text-gray-600">{q?'No matching findings.':'No findings in this category.'}</p>}
    </div>
  </div>;
}
