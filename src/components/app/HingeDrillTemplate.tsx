import { tr } from "@/lib/i18n";

type Props = { edgeOffset?: number; tab?: number; cupDia?: number; cupDepth?: number; screwSpacing?: number; plateHoleSpacing?: number; plateFrontOffset?: number; finish?: "onyx" | "nickel"; compact?: boolean; };

function DimH({ x1,x2,y,label,up=8 }: {x1:number;x2:number;y:number;label:string;up?:number}) {
  const dim="#0f766e"; const a=Math.min(x1,x2), b=Math.max(x1,x2);
  return <g><line x1={a} y1={y} x2={b} y2={y} stroke={dim} strokeWidth="0.8" markerStart="url(#arr2)" markerEnd="url(#arr)" /><line x1={a} y1={y-up} x2={a} y2={y+4} stroke={dim} strokeWidth="0.6" /><line x1={b} y1={y-up} x2={b} y2={y+4} stroke={dim} strokeWidth="0.6" /><text x={(a+b)/2} y={y-2} textAnchor="middle" fontSize="8.5" fill={dim} fontWeight="500">{label}</text></g>;
}
function DimV({ x,y1,y2,label,left=8 }: {x:number;y1:number;y2:number;label:string;left?:number}) {
  const dim="#0f766e"; const a=Math.min(y1,y2), b=Math.max(y1,y2);
  return <g><line x1={x} y1={a} x2={x} y2={b} stroke={dim} strokeWidth="0.8" markerStart="url(#arr2)" markerEnd="url(#arr)" /><line x1={x-left} y1={a} x2={x+4} y2={a} stroke={dim} strokeWidth="0.6" /><line x1={x-left} y1={b} x2={x+4} y2={b} stroke={dim} strokeWidth="0.6" /><text x={x-2} y={(a+b)/2+3} textAnchor="middle" fontSize="8.5" fill={dim} fontWeight="500" transform={`rotate(-90 ${x-2} ${(a+b)/2+3})`}>{label}</text></g>;
}

export function HingeDrillTemplate({ edgeOffset=90, tab=3, cupDia=35, cupDepth=12.5, screwSpacing=45, plateHoleSpacing=32, plateFrontOffset=37, finish="onyx", compact=false }: Props) {
  const stroke="#334155"; const dim="#0f766e"; const accent=finish==="nickel"?"#94a3b8":"#1f2937"; const wood="#f6efe3"; const wood2="#efe4d1";
  const s=2.2, doorW=150, doorH=230, doorX=55, doorY=30, doorRight=doorX+doorW;
  const cupR=(cupDia*s)/2; const cupCx=doorRight-(tab*s)-cupR; const cupCy=doorY+Math.max(cupR+18, Math.min(doorH-cupR-18, edgeOffset*1.2)); const screwDY=(screwSpacing*s)/2;
  const cs=2.0, cabX=50, cabY=30, cabW=170, cabH=210, cabRight=cabX+cabW; const plateCx=cabRight-(plateFrontOffset*cs); const plateCy=cabY+Math.max(30, Math.min(cabH-30, edgeOffset*1.2)); const holeDY=(plateHoleSpacing*cs)/2;
  const xs=3.0, doorTh=18*xs;
  return <div className="space-y-3">
    <div className={`grid gap-3 ${compact ? "grid-cols-1" : "xl:grid-cols-2"}`}>
      <div className="rounded-lg border bg-white p-3">
        <p className="mb-2 text-xs font-semibold text-slate-700">{tr("Door drilling (cup bore) — face + cross section")}</p>
        <svg viewBox="0 0 380 320" className="w-full h-auto" style={{maxHeight: compact ? 240 : undefined}}>
          <defs><marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill={dim} /></marker><marker id="arr2" markerWidth="6" markerHeight="6" refX="1" refY="3" orient="auto"><path d="M6,0 L0,3 L6,6 z" fill={dim} /></marker><pattern id="wood" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8 L8 0" stroke="#eadfcb" strokeWidth="0.6"/></pattern></defs>
          <rect x={doorX} y={doorY} width={doorW} height={doorH} fill={wood} stroke={stroke} strokeWidth="1.2" /><rect x={doorX} y={doorY} width={doorW} height={doorH} fill="url(#wood)" opacity="0.35" />
          <text x={doorX + doorW/2} y={18} textAnchor="middle" fontSize="9" fill="#475569">{tr("Door inside face")}</text>
          <circle cx={cupCx} cy={cupCy} r={cupR} fill="#eef2f7" stroke={accent} strokeWidth="1.8" />
          <circle cx={cupCx} cy={cupCy} r={Math.max(1,cupR-3)} fill="none" stroke="#94a3b8" strokeWidth="0.8" strokeDasharray="2 2" />
          <circle cx={cupCx} cy={cupCy} r="1.8" fill={accent} />
          <line x1={cupCx-cupR} y1={cupCy} x2={cupCx+cupR} y2={cupCy} stroke="#94a3b8" strokeDasharray="3 2" strokeWidth="0.7" />
          <line x1={cupCx} y1={cupCy-cupR} x2={cupCx} y2={cupCy+cupR} stroke="#94a3b8" strokeDasharray="3 2" strokeWidth="0.7" />
          {[-screwDY, screwDY].map((dy,i)=>(<g key={i}><circle cx={cupCx} cy={cupCy+dy} r="3.8" fill="#e5e7eb" stroke={stroke} strokeWidth="0.8"/><circle cx={cupCx} cy={cupCy+dy} r="1.1" fill={stroke}/></g>))}
          <text x={cupCx} y={cupCy+cupR+16} textAnchor="middle" fontSize="7.5" fill="#475569">2x Ø2mm {tr("pilot")}</text>
          <DimH x1={cupCx-cupR} x2={cupCx+cupR} y={doorY+doorH+24} label={`Ø ${cupDia} mm`} up={10} />
          <line x1={cupCx-cupR} y1={cupCy+cupR} x2={cupCx-cupR} y2={doorY+doorH+28} stroke={dim} strokeWidth="0.5" />
          <line x1={cupCx+cupR} y1={cupCy+cupR} x2={cupCx+cupR} y2={doorY+doorH+28} stroke={dim} strokeWidth="0.5" />
          <DimV x={doorX-14} y1={cupCy-screwDY} y2={cupCy+screwDY} label={`${screwSpacing} mm`} left={10} />
          <line x1={doorX-14} y1={cupCy-screwDY} x2={cupCx} y2={cupCy-screwDY} stroke={dim} strokeWidth="0.5" />
          <line x1={doorX-14} y1={cupCy+screwDY} x2={cupCx} y2={cupCy+screwDY} stroke={dim} strokeWidth="0.5" />
          <DimH x1={cupCx+cupR} x2={doorRight} y={cupCy-cupR-14} label={`K=${tab}`} up={6} />
          <line x1={cupCx+cupR} y1={cupCy-cupR-18} x2={cupCx+cupR} y2={cupCy-cupR} stroke={dim} strokeWidth="0.5" />
          <line x1={doorRight} y1={cupCy-cupR-18} x2={doorRight} y2={doorY} stroke={dim} strokeWidth="0.5" />
          <text x={doorRight+12} y={cupCy} fontSize="8" fill="#64748b" transform={`rotate(90 ${doorRight+12} ${cupCy})`}>{tr("Door edge")}</text>
          <DimV x={doorX-34} y1={doorY} y2={cupCy} label={`${edgeOffset} mm`} left={8} />
          <line x1={doorX-38} y1={cupCy} x2={cupCx} y2={cupCy} stroke={dim} strokeWidth="0.5" />
          <g transform="translate(245,55)">
            <text x={doorTh/2} y={-10} textAnchor="middle" fontSize="9" fill="#475569">{tr("Cross section")}</text>
            <rect x="0" y="20" width={doorTh} height="170" fill={wood2} stroke={stroke} strokeWidth="1" />
            <rect x="0" y="20" width={doorTh} height="170" fill="url(#wood)" opacity="0.25" />
            {(() => { const bore = Math.min(cupDepth*xs, doorTh-2); const boreH = cupDia*xs*0.9; const top=105-boreH/2; return <>
              <path d={`M 0 ${top} L ${bore} ${top} L ${bore} ${top+boreH} L 0 ${top+boreH} Z`} fill="#e8edf3" stroke={accent} strokeWidth="1.2" />
              <text x={bore/2} y={105+4} textAnchor="middle" fontSize="6.5" fill="#475569">Ø{cupDia}</text>
              <DimH x1={0} x2={bore} y={top+boreH+16} label={`${cupDepth}`} up={5} />
              <line x1={bore} y1={top+boreH} x2={bore} y2={top+boreH+20} stroke={dim} strokeWidth="0.5" />
              <line x1="0" y1={top+boreH} x2="0" y2={top+boreH+20} stroke={dim} strokeWidth="0.5" />
            </>; })()}
            <path d={`M -2 98 L -16 98 L -28 90 L -28 120 L -16 112 L -2 112 Z`} fill={finish === "nickel" ? "#c9ced3" : "#3a3f45"} stroke="#64748b" strokeWidth="0.6" />
            <rect x="-40" y="92" width="12" height="26" rx="1" fill={finish === "nickel" ? "#d7dbe0" : "#2f343a"} stroke="#64748b" strokeWidth="0.6" />
            <DimH x1={0} x2={doorTh} y={210} label="18" up={5} />
            <line x1={doorTh} y1={190} x2={doorTh} y2={214} stroke={dim} strokeWidth="0.5" />
            <text x={doorTh/2} y={224} textAnchor="middle" fontSize="7" fill="#64748b">{tr("door thickness")}</text>
          </g>
        </svg>
      </div>
      <div className="rounded-lg border bg-white p-3">
        <p className="mb-2 text-xs font-semibold text-slate-700">{tr("Cabinet side drilling (mounting plate) — face + cross section")}</p>
        <svg viewBox="0 0 380 320" className="w-full h-auto" style={{maxHeight: compact ? 240 : undefined}}>
          <defs><marker id="arr3" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill={dim} /></marker><marker id="arr4" markerWidth="6" markerHeight="6" refX="1" refY="3" orient="auto"><path d="M6,0 L0,3 L6,6 z" fill={dim} /></marker><pattern id="wood2" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8 L8 0" stroke="#eadfcb" strokeWidth="0.6"/></pattern></defs>
          <rect x={cabX} y={cabY} width={cabW} height={cabH} fill={wood} stroke={stroke} strokeWidth="1.2" /><rect x={cabX} y={cabY} width={cabW} height={cabH} fill="url(#wood2)" opacity="0.35" />
          <text x={cabX+cabW/2} y={18} textAnchor="middle" fontSize="9" fill="#475569">{tr("Cabinet side panel (inside)")}</text>
          <line x1={cabRight} y1={cabY} x2={cabRight} y2={cabY+cabH} stroke="#64748b" strokeWidth="1.5" />
          <text x={cabRight+12} y={cabY+cabH/2} fontSize="8" fill="#64748b" transform={`rotate(90 ${cabRight+12} ${cabY+cabH/2})`}>{tr("Front edge")}</text>
          <rect x={plateCx-22} y={plateCy-42} width="44" height="84" rx="2" fill="#f8fafc" stroke={accent} strokeWidth="1.5" />
          <rect x={plateCx-18} y={plateCy-38} width="36" height="76" rx="1.5" fill="none" stroke="#cbd5e1" strokeWidth="0.6" />
          {[-holeDY, holeDY].map((dy,i)=>(<g key={i}><rect x={plateCx-7} y={plateCy+dy-4} width="14" height="8" rx="3" fill="#e5e7eb" stroke={stroke} strokeWidth="0.7" /><circle cx={plateCx} cy={plateCy+dy} r="1.2" fill={stroke} /></g>))}
          <circle cx={plateCx+9} cy={plateCy} r="4.5" fill="#e5e7eb" stroke={stroke} strokeWidth="0.7" /><circle cx={plateCx+9} cy={plateCy} r="1.5" fill="#94a3b8" />
          <text x={plateCx} y={plateCy+58} textAnchor="middle" fontSize="7" fill="#475569">{tr("Horizontal mounting plate")}</text>
          <DimH x1={plateCx} x2={cabRight} y={plateCy-58} label={`${plateFrontOffset} mm`} up={6} />
          <line x1={plateCx} y1={plateCy-58} x2={plateCx} y2={plateCy-holeDY} stroke={dim} strokeWidth="0.5" />
          <DimV x={plateCx-38} y1={plateCy-holeDY} y2={plateCy+holeDY} label={`${plateHoleSpacing} mm`} left={10} />
          <line x1={plateCx-38} y1={plateCy-holeDY} x2={plateCx} y2={plateCy-holeDY} stroke={dim} strokeWidth="0.5" />
          <line x1={plateCx-38} y1={plateCy+holeDY} x2={plateCx} y2={plateCy+holeDY} stroke={dim} strokeWidth="0.5" />
          <DimV x={cabX-16} y1={cabY} y2={plateCy} label={`${edgeOffset} mm`} left={8} />
          <line x1={cabX-20} y1={plateCy} x2={plateCx} y2={plateCy} stroke={dim} strokeWidth="0.5" />
          <g transform="translate(270,55)">
            <text x="20" y="-10" textAnchor="middle" fontSize="9" fill="#475569">{tr("Cross section")}</text>
            <rect x="0" y="20" width="18" height="170" fill={wood2} stroke={stroke} strokeWidth="1" />
            <rect x="0" y="20" width="18" height="170" fill="url(#wood2)" opacity="0.25" />
            <rect x="18" y="75" width="4" height="70" fill={finish==="nickel"?"#c9ced3":"#3a3f45"} stroke="#64748b" strokeWidth="0.5" />
            <rect x="22" y="90" width="10" height="10" fill={finish==="nickel"?"#d7dbe0":"#2f343a"} stroke="#64748b" strokeWidth="0.5" />
            <DimH x1={0} x2={18} y={205} label="18" up={4} />
            <text x="9" y="220" textAnchor="middle" fontSize="7" fill="#64748b">{tr("side panel")}</text>
          </g>
        </svg>
      </div>
    </div>
    <div className={`grid gap-2 ${compact ? "grid-cols-1" : "md:grid-cols-2"}`}>
      <div className="rounded-md border bg-muted/20 p-3 text-[11px] text-muted-foreground space-y-1">
        <p className="font-medium text-foreground/80">{tr("Door / hinge cup specs")}</p>
        <p>• {tr("Cup bore")}: <span className="font-mono text-foreground/80">Ø{cupDia} mm</span> × {tr("depth")} <span className="font-mono text-foreground/80">{cupDepth} mm</span></p>
        <p>• {tr("Cup screw holes")}: <span className="font-mono text-foreground/80">2 × Ø2 mm</span> {tr("pilot")}, {tr("spacing")} <span className="font-mono text-foreground/80">{screwSpacing} mm</span></p>
        <p>• {tr("Tab (K) — door edge to cup edge")}: <span className="font-mono text-foreground/80">{tab} mm</span></p>
        <p>• {tr("Hinge edge offset (top/bottom to hinge center)")}: <span className="font-mono text-foreground/80">{edgeOffset} mm</span></p>
      </div>
      <div className="rounded-md border bg-muted/20 p-3 text-[11px] text-muted-foreground space-y-1">
        <p className="font-medium text-foreground/80">{tr("Cabinet / mounting plate specs")}</p>
        <p>• {tr("Mounting plate type")}: {tr("Horizontal mounting plate (screw-on)")}</p>
        <p>• {tr("Plate hole spacing (System 32)")}: <span className="font-mono text-foreground/80">{plateHoleSpacing} mm</span></p>
        <p>• {tr("Front edge to plate hole line")}: <span className="font-mono text-foreground/80">{plateFrontOffset} mm</span></p>
        <p>• {tr("Hinge system")}: Blum CLIP top 110° ({finish === "nickel" ? "Nickel" : "ONYX black"})</p>
      </div>
    </div>
    <div className="rounded-md bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">{tr("Measurements are editable in hinge settings. Template geometry scales to the entered values. Confirm against the official Blum specification before production drilling.")}</div>
  </div>;
}
