"use client";
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
export function WorkspaceSidebar({label,navLabel,children,footer,className=''}:{label:string;navLabel:string;children:ReactNode;footer:ReactNode;className?:string}) {
 return <aside aria-label={label} className={`rounded-xl border border-gray-200 bg-white p-3 ${className}`}><nav aria-label={navLabel} className="space-y-1">{children}</nav><div className="mx-2 mt-4 border-t border-gray-200 pt-4 pb-2">{footer}</div></aside>;
}
export function WorkspaceSidebarItem({label,icon:Icon,selected,count,summary,onClick,iconClassName}:{label:string;icon:LucideIcon;selected:boolean;count:number;summary?:ReactNode;iconClassName?:string;onClick:()=>void}) {
 return <button type="button" aria-label={label} aria-pressed={selected} onClick={onClick} className={`flex ${summary?'min-h-[54px]':'min-h-10'} w-full items-center gap-3 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 ${selected?'border-green-100 bg-green-50 text-green-900':'border-transparent text-gray-800 hover:bg-gray-50'}`}><Icon className={`h-[18px] w-[18px] shrink-0 ${iconClassName ?? (selected?'text-green-800':'text-gray-500')}`} aria-hidden="true"/><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{label}</span>{summary && <span className="mt-0.5 block break-words text-xs leading-4 text-gray-600">{summary}</span>}</span><span className={`${summary?'self-start pt-0.5':''} text-xs tabular-nums text-gray-500`}>{count}</span></button>;
}
