"use client";

import {useEffect,useRef,type ReactNode} from "react";
import {useMap} from "react-leaflet";

/** Keep normal page scrolling; only Ctrl + wheel zooms the map under the pointer. */
export default function CtrlWheelZoom({children}:{children:ReactNode}){
  const map=useMap();
  const accumulated=useRef(0);
  useEffect(()=>{
    const container=map.getContainer();
    const onWheel=(event:WheelEvent)=>{
      if(!event.ctrlKey){accumulated.current=0;return;}
      event.preventDefault();
      event.stopPropagation();
      const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?container.clientHeight:1);
      accumulated.current+=delta;
      if(Math.abs(accumulated.current)<60)return;
      const steps=Math.trunc(accumulated.current/100)||Math.sign(accumulated.current);
      accumulated.current-=steps*100;
      const zoom=Math.max(map.getMinZoom(),Math.min(map.getMaxZoom(),map.getZoom()-steps));
      if(zoom!==map.getZoom())map.setZoomAround(map.mouseEventToContainerPoint(event),zoom,{animate:false});
    };
    container.addEventListener("wheel",onWheel,{capture:true,passive:false});
    return ()=>container.removeEventListener("wheel",onWheel,true);
  },[map]);
  return <>{children}</>;
}
