"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { InventoryUnit } from "@/types/inventory";

function Room({ x, y, w, h, label, size, balcony = false }: { x:number;y:number;w:number;h:number;label:string;size:string;balcony?:boolean }) {
  return <g><rect x={x} y={y} width={w} height={h} className={balcony ? "bp-balcony" : "bp-room"}/><path d={`M${x+10} ${y+20}h${w-20} M${x+10} ${y+26}h${w-20}`} className="bp-detail"/><text x={x+w/2} y={y+h/2-4} className="bp-label" textAnchor="middle">{label}</text><text x={x+w/2} y={y+h/2+15} className="bp-dimension" textAnchor="middle">{size} approx.</text></g>;
}

function Plan({ unit, bhk }: { unit: InventoryUnit; bhk:number }) {
  type R={x:number;y:number;w:number;h:number;label:string;balcony?:boolean};
  const hash=[...`${unit.id}${unit.code}`].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,7);
  const variant=hash%3, areaScale=Math.max(.88,Math.min(1.22,Math.sqrt(unit.areaSqFt/(bhk*430))));
  const configs:Record<number,R[][]>={
    1:[[{x:45,y:45,w:175,h:145,label:"BEDROOM"},{x:220,y:45,w:100,h:85,label:"BATH"},{x:220,y:130,w:100,h:75,label:"KITCHEN"},{x:45,y:190,w:275,h:150,label:"LIVING + DINING"},{x:45,y:340,w:275,h:42,label:"BALCONY",balcony:true}],
       [{x:45,y:45,w:175,h:150,label:"BEDROOM"},{x:220,y:45,w:105,h:80,label:"KITCHEN"},{x:220,y:125,w:105,h:80,label:"BATH"},{x:45,y:195,w:280,h:145,label:"LIVING + DINING"},{x:45,y:340,w:155,h:42,label:"BALCONY",balcony:true}],
       [{x:45,y:45,w:170,h:145,label:"BEDROOM"},{x:215,y:45,w:110,h:85,label:"BATH"},{x:215,y:130,w:110,h:75,label:"KITCHEN"},{x:45,y:190,w:170,h:150,label:"LIVING"},{x:215,y:205,w:110,h:135,label:"DINING"},{x:215,y:340,w:110,h:42,label:"BALCONY",balcony:true}]],
    2:[[{x:45,y:45,w:145,h:155,label:"BEDROOM 01"},{x:190,y:45,w:145,h:155,label:"BEDROOM 02"},{x:335,y:45,w:95,h:75,label:"BATH 01"},{x:335,y:120,w:95,h:80,label:"KITCHEN"},{x:45,y:200,w:240,h:140,label:"LIVING + DINING"},{x:285,y:200,w:75,h:65,label:"BATH 02"},{x:45,y:340,w:240,h:42,label:"BALCONY",balcony:true}],
       [{x:45,y:45,w:145,h:155,label:"BEDROOM 01"},{x:190,y:45,w:145,h:155,label:"BEDROOM 02"},{x:335,y:45,w:95,h:75,label:"KITCHEN"},{x:335,y:120,w:95,h:80,label:"BATH 01"},{x:45,y:200,w:200,h:140,label:"LIVING"},{x:245,y:200,w:185,h:100,label:"DINING"},{x:335,y:200,w:95,h:75,label:"BATH 02"},{x:45,y:340,w:200,h:42,label:"BALCONY",balcony:true}],
       [{x:45,y:45,w:180,h:145,label:"BEDROOM 01"},{x:225,y:45,w:125,h:145,label:"BEDROOM 02"},{x:350,y:45,w:90,h:75,label:"BATH 01"},{x:350,y:120,w:90,h:80,label:"BATH 02"},{x:45,y:190,w:220,h:150,label:"LIVING + DINING"},{x:265,y:200,w:85,h:95,label:"KITCHEN"},{x:265,y:295,w:175,h:45,label:"BALCONY",balcony:true}]],
    3:[[{x:45,y:45,w:130,h:160,label:"BEDROOM 01"},{x:175,y:45,w:130,h:160,label:"BEDROOM 02"},{x:305,y:45,w:130,h:160,label:"BEDROOM 03"},{x:435,y:45,w:80,h:75,label:"BATH 01"},{x:435,y:120,w:80,h:85,label:"KITCHEN"},{x:45,y:205,w:260,h:135,label:"LIVING + DINING"},{x:305,y:205,w:100,h:75,label:"BATH 02"},{x:45,y:340,w:260,h:42,label:"BALCONY",balcony:true}],
       [{x:45,y:45,w:145,h:150,label:"BEDROOM 01"},{x:190,y:45,w:145,h:150,label:"BEDROOM 02"},{x:335,y:45,w:145,h:150,label:"BEDROOM 03"},{x:45,y:195,w:180,h:145,label:"LIVING"},{x:225,y:195,w:160,h:95,label:"DINING"},{x:385,y:195,w:95,h:75,label:"KITCHEN"},{x:385,y:270,w:95,h:70,label:"BATH 01"},{x:45,y:340,w:180,h:42,label:"BALCONY",balcony:true}],
       [{x:45,y:45,w:145,h:155,label:"BEDROOM 01"},{x:190,y:45,w:145,h:155,label:"BEDROOM 02"},{x:335,y:45,w:145,h:155,label:"BEDROOM 03"},{x:45,y:200,w:220,h:140,label:"LIVING + DINING"},{x:265,y:200,w:100,h:80,label:"KITCHEN"},{x:365,y:200,w:115,h:70,label:"BATH 01"},{x:365,y:270,w:115,h:70,label:"BATH 02"},{x:45,y:340,w:220,h:42,label:"BALCONY",balcony:true}]]
  };
  const rooms=configs[bhk][variant], width=bhk===1?370:bhk===2?475:550, flip=["West","North-West","North-West"].includes(unit.facing);
  return <svg className="blueprint-plan" viewBox={`0 0 ${width} 430`} role="img" aria-label={`Illustrative ${bhk} BHK apartment plan variation ${variant+1}`}>
    <defs><pattern id="bp-grid" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M12 0H0V12" className="bp-gridline"/></pattern></defs>
    <rect x="0" y="0" width={width} height="430" fill="url(#bp-grid)"/>
    <g transform={flip?`translate(${width},0) scale(-1,1)`:undefined}><rect x="32" y="32" width={width-64} height="366" rx="2" className="bp-outline"/>
    {rooms.map((r)=><Room key={`${r.label}-${r.x}`} {...r} x={32+(r.x-45)*areaScale} y={32+(r.y-45)*areaScale} w={r.w*areaScale} h={r.h*areaScale} size={`${(r.w*areaScale/50).toFixed(1)} × ${(r.h*areaScale/50).toFixed(1)} m`}/>)}</g>
    <path d={`M32 415h${width-64} M32 410v10 M${width-32} 410v10`} className="bp-dimension-line"/><text x={width/2} y="428" textAnchor="middle" className="bp-dimension">VARIATION {variant+1} · {unit.facing.toUpperCase()} FACING</text>
  </svg>;
}

export function UnitBlueprint({ unit }: { unit: InventoryUnit }) {
  const [open,setOpen]=useState(false);
  useEffect(()=>{if(!open)return;const key=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(false)};document.addEventListener("keydown",key);document.body.style.overflow="hidden";return()=>{document.removeEventListener("keydown",key);document.body.style.overflow=""}},[open]);
  const bhk=Number.parseInt(unit.configuration,10)||1;
  return <><button type="button" className="blueprint-trigger" onClick={()=>setOpen(true)}>View Blueprint</button>{open&&typeof document!=="undefined"&&createPortal(<div className="blueprint-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false)}}><section className="blueprint-modal" role="dialog" aria-modal="true" aria-labelledby="blueprint-title"><button className="blueprint-close" onClick={()=>setOpen(false)} aria-label="Close blueprint">×</button><p className="blueprint-kicker">AURUM · RESIDENCE SERIES</p><h2 id="blueprint-title">Illustrative Apartment Blueprint</h2><p className="blueprint-meta">{unit.code} · {unit.towerName} Tower · Floor {unit.floor} · {unit.configuration} · {unit.areaSqFt.toLocaleString("en-IN")} sq ft carpet area</p><Plan unit={unit} bhk={Math.min(3,Math.max(1,bhk))}/><p className="blueprint-disclaimer">Illustrative layout – not for construction</p></section></div>,document.body)}</>;
}
