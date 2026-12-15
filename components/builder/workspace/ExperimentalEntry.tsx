"use client";
import {getSaveStatus} from "@/lib/build-save-status";
export default function ExperimentalEntry({buildId,tab}:{buildId:string;tab:"gear"|"trip"}) {
  return <button type="button" onClick={()=>{
    if((getSaveStatus(buildId).state!=="saved"||document.querySelector('[data-route-unsaved="true"]'))&&!window.confirm("Switch layout? Unsaved changes may be lost."))return;
    window.location.assign(`/build/${encodeURIComponent(buildId)}?workspace=experimental&view=${tab==="trip"?"route":"gear"}`);
  }} className="rounded-md border border-green-200 bg-white px-3 py-2 text-xs font-semibold text-green-800 hover:bg-green-50">Try experimental workspace</button>;
}
