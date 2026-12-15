"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Route, Backpack, Package, ChartColumn, Info, ChevronDown, FlaskConical } from "lucide-react";
import { getSaveStatus } from "@/lib/build-save-status";
import { CONSUMABLE_MODE_REQUEST } from "@/lib/itinerary-consumables";
import { FOOD_INVENTORY_IMPORT } from "@/lib/food-inventory-toolbar-events";
import { MEAL_TEMPLATE_IMPORT } from "@/lib/meal-template-toolbar-events";
import { GPX_TOOLBAR_IMPORT } from "@/lib/gpx-toolbar-events";
import { WATER_REFILL_EDIT_REQUEST } from "@/lib/route-water-events";
import { WorkspaceContext } from "./WorkspaceContext";
import { initialWorkspace, workspaceForAnchor, type Workspace, type WorkspaceTarget, type RoutePanel } from "./workspace-navigation";
import "./workspace.css";

const navigation = [
  {id:"route",label:"Route",Icon:Route},
  {id:"gear",label:"Gear",Icon:Backpack},
  {id:"supplies",label:"Supplies",Icon:Package},
  {id:"analysis",label:"Analysis",Icon:ChartColumn},
  {id:"info",label:"Trip info",Icon:Info},
] as const;

/** Navigation never unmounts the live route or food draft provider. */
export default function ExperimentalWorkspace({buildId,name,description,initialView,compatibility,toolbar,gear,trip,claim}: {
  buildId:string; name:string; description:string; initialView:Workspace;
  compatibility:ReactNode; toolbar:ReactNode; gear:ReactNode; trip:ReactNode; claim?:ReactNode;
}) {
  const [active,setActive]=useState(initialView);
  const [routePanel,setRoutePanel]=useState<RoutePanel>("itinerary");
  const [expanded,setExpanded]=useState(false);
  const [infoHost,setInfoHost]=useState<HTMLDivElement|null>(null);
  const [analysisHost,setAnalysisHost]=useState<HTMLDivElement|null>(null);
  const [toolsOpen,setToolsOpen]=useState(false);
  const navigate=useCallback((target:WorkspaceTarget)=>{
    setActive(target.workspace);
    if(target.panel){setRoutePanel(target.panel);setExpanded(false);}
    const url=new URL(window.location.href);
    url.searchParams.set("workspace","experimental");
    url.searchParams.set("view",target.workspace);
    url.hash=target.anchor??"";
    // Replace rather than push: existing Next router state remains valid and
    // local editor navigation does not create a stack of stale route drafts.
    window.history.replaceState(window.history.state,"",url);
    if(target.anchor) window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>document.getElementById(target.anchor!)?.scrollIntoView({block:"nearest"})));
  },[]);
  useEffect(()=>{
    const restore=()=>{
      const target=workspaceForAnchor(window.location.hash);
      if(target) navigate(target);
      else {const params=new URLSearchParams(window.location.search);setActive(initialWorkspace(params.get("tab")??undefined,params.get("view")??undefined));}
    };
    restore();
    window.addEventListener("hashchange",restore);window.addEventListener("popstate",restore);
    // Existing toolbar and analysis actions keep their own validation and draft handling.
    const route=(event:Event)=>{const detail=(event as CustomEvent<{buildId?:string}>).detail;if(detail?.buildId===buildId) navigate({workspace:"route",panel:"itinerary"});};
    const supplies=(event:Event)=>{if((event as CustomEvent<{buildId?:string}>).detail?.buildId===buildId)navigate({workspace:"supplies"});};
    const meal=()=>navigate({workspace:"route",panel:"itinerary"});
    const routeEvents=[CONSUMABLE_MODE_REQUEST,GPX_TOOLBAR_IMPORT,WATER_REFILL_EDIT_REQUEST];
    routeEvents.forEach(event=>window.addEventListener(event,route));
    window.addEventListener(FOOD_INVENTORY_IMPORT,supplies);window.addEventListener(MEAL_TEMPLATE_IMPORT,meal);
    return ()=>{window.removeEventListener("hashchange",restore);window.removeEventListener("popstate",restore);routeEvents.forEach(event=>window.removeEventListener(event,route));window.removeEventListener(FOOD_INVENTORY_IMPORT,supplies);window.removeEventListener(MEAL_TEMPLATE_IMPORT,meal);};
  },[buildId,navigate]);
  function classic(){
    const status=getSaveStatus(buildId);
    if(status.state!=="saved"||document.querySelector('[data-route-unsaved="true"]')) {
      if(!window.confirm("Leave the experimental workspace? Unsaved changes may be lost."))return;
    }
    window.location.assign(`/build/${encodeURIComponent(buildId)}${active==="gear"?"":"?tab=trip"}`);
  }
  return <WorkspaceContext.Provider value={{active,routePanel,expanded,setExpanded,navigate,infoHost,setInfoHost,analysisHost,setAnalysisHost}}>
    <div className="tp-workspace" data-workspace={active}>
      <header className="tp-workspace-header">
        <div className="min-w-0"><h1 className="truncate text-base font-bold text-gray-950 sm:text-lg">{name}</h1><p className="truncate text-xs text-gray-500">{description}</p></div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <span className="hidden items-center gap-1 text-[11px] font-medium text-gray-500 sm:inline-flex"><FlaskConical className="h-3.5 w-3.5"/> Experimental</span>
          <button type="button" className="tp-control" onClick={()=>setToolsOpen(v=>!v)} aria-expanded={toolsOpen} aria-controls="tp-management">Build tools <ChevronDown className="h-4 w-4"/></button>
          <button type="button" className="tp-control" onClick={classic}>Classic layout</button>
        </div>
      </header>
      <div className="tp-compatibility">{compatibility}</div>
      <div id="tp-management" className="tp-management" data-expanded={toolsOpen}>
        {toolbar}
      </div>
      {claim}
      <div className="tp-workspace-body">
        <nav aria-label="Trip workspaces" className="tp-workspace-nav">
          {navigation.map(({id,label,Icon})=><button key={id} type="button" className="tp-workspace-nav-item" aria-current={active===id?"page":undefined} onClick={()=>navigate({workspace:id})}><Icon aria-hidden="true" className="h-5 w-5"/><span>{label}</span></button>)}
        </nav>
        <div role="region" className="tp-workspace-content" aria-label={`${navigation.find(v=>v.id===active)?.label} workspace`}>
          <div className="tp-full-workspace" hidden={active!=="gear"}>{gear}</div>
          {trip}
        </div>
      </div>
    </div>
  </WorkspaceContext.Provider>;
}
