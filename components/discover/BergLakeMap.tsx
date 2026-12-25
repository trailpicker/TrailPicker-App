"use client";
import dynamic from "next/dynamic";
const MapInner=dynamic(()=>import("./BergLakeMapInner"),{ssr:false,loading:()=><div className="grid h-[480px] place-items-center bg-slate-100 text-sm text-slate-500">Loading map…</div>});
export type MapProps={selection:string|null;mode:"all"|"main"|"camps"|"side";onSelect:(id:string)=>void};
export default function BergLakeMap(props:MapProps){return <MapInner {...props}/>;}
