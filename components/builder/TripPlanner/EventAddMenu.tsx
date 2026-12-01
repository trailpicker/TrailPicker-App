"use client";
import {useEffect,useId,useRef,useState} from 'react';
import {Plus,Utensils,Droplets,Flame} from 'lucide-react';
export type AddCategory='food'|'water'|'fuel';
const items={food:{Icon:Utensils,label:'Meal',color:'text-green-800'},water:{Icon:Droplets,label:'Water',color:'text-sky-700'},fuel:{Icon:Flame,label:'Fuel',color:'text-orange-600'}};
export default function EventAddMenu({categories,disabled,onChoose,label,className}:{categories:readonly AddCategory[];disabled:boolean;onChoose:(category:AddCategory)=>void;label?:string;className:string}){
 const id=useId(),trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState(false);
 function close(focus=false){const el=menu.current;if(el?.matches(':popover-open'))el.hidePopover();if(focus)trigger.current?.focus();}
 function position(){const el=menu.current,r=trigger.current?.getBoundingClientRect();if(!el||!r)return;const h=el.offsetHeight,w=el.offsetWidth;el.style.left=`${Math.max(8,Math.min(r.left,window.innerWidth-w-8))}px`;el.style.top=`${Math.max(8,Math.min(window.innerHeight-h-8,r.bottom+h+8<=window.innerHeight?r.bottom+5:r.top-h-5))}px`;}
 useEffect(()=>{const el=menu.current;if(!el)return;const toggle=()=>{const visible=el.matches(':popover-open');setOpen(visible);if(visible){position();el.querySelector('button')?.focus({preventScroll:true});}};el.addEventListener('toggle',toggle);return()=>el.removeEventListener('toggle',toggle);},[]);
 useEffect(()=>{if(disabled)close();},[disabled]);
 useEffect(()=>{if(!open)return;const dismiss=()=>close();window.addEventListener('resize',dismiss);window.addEventListener('scroll',dismiss,true);return()=>{window.removeEventListener('resize',dismiss);window.removeEventListener('scroll',dismiss,true);};},[open]);
 return <><button ref={trigger} type="button" className={className} disabled={disabled} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={id} popoverTarget={id} popoverTargetAction="toggle"><Plus className="h-3.5 w-3.5"/> Add event</button>
 <div ref={menu} id={id} popover="auto" role="menu" aria-label="Add event" className="fixed inset-auto m-0 w-40 max-w-[calc(100vw-16px)] rounded-xl border border-gray-200 bg-white p-1.5 text-left shadow-lg" onKeyDown={e=>{const nodes=Array.from(menu.current?.querySelectorAll('button')??[]);const at=nodes.indexOf(document.activeElement as HTMLButtonElement);if(e.key==='Escape'){e.preventDefault();close(true);}else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();nodes[e.key==='Home'?0:e.key==='End'?nodes.length-1:(at+(e.key==='ArrowDown'?1:-1)+nodes.length)%nodes.length]?.focus();}}}>
 {categories.map(category=>{const {Icon,label:caption,color}=items[category];return <button key={category} type="button" role="menuitem" className="flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-100 focus-visible:bg-gray-100 focus-visible:outline-none" onClick={()=>{close(true);if(!disabled)onChoose(category);}}><Icon className={`h-4 w-4 ${color}`}/>{caption}</button>;})}</div></>;
}

