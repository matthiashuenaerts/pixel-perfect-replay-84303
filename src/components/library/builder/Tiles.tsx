import { useState } from "react";
import { Input } from "@/components/ui/input";
import { isImageUrl, type Material } from "@/lib/library";

/** Small line drawings for the choices of the cabinet builder; a choice without a drawing shows as text only. */
const front = <rect x="7" y="4" width="26" height="32" rx="1" />;
const arrow = (x1: number, y1: number, x2: number, y2: number) => { const a = Math.atan2(y2 - y1, x2 - x1), h = (d: number) => `${x2 - 6 * Math.cos(a + d)},${y2 - 6 * Math.sin(a + d)}`; return <><line x1={x1} y1={y1} x2={x2} y2={y2} /><polyline points={`${h(0.5)} ${x2},${y2} ${h(-0.5)}`} /></>; };
const corner = <><rect x="6" y="6" width="6" height="28" /><rect x="12" y="28" width="22" height="6" /></>;
const GLYPHS: Record<string, Record<string, React.ReactNode>> = {
  handle: {
    model: <>{front}<text x="20" y="24" textAnchor="middle" fontSize="10" stroke="none" fill="currentColor">M</text></>,
    bar: <>{front}<line x1="28" y1="10" x2="28" y2="22" strokeWidth="2.5" /></>, knob: <>{front}<circle cx="27" cy="14" r="2.2" fill="currentColor" /></>,
    grip: <>{front}<line x1="7" y1="7" x2="33" y2="7" strokeWidth="3" /></>, edge: <>{front}<line x1="15" y1="4" x2="25" y2="4" strokeWidth="3.5" /></>,
    none: <>{front}<line x1="14" y1="14" x2="26" y2="26" strokeDasharray="2 2" /><line x1="26" y1="14" x2="14" y2="26" strokeDasharray="2 2" /></>,
  },
  position: {
    auto: <>{front}<text x="20" y="24" textAnchor="middle" fontSize="10" stroke="none" fill="currentColor">A</text></>,
    top: <>{front}<line x1="14" y1="9" x2="26" y2="9" strokeWidth="2.5" /></>, middle: <>{front}<line x1="14" y1="20" x2="26" y2="20" strokeWidth="2.5" /></>, bottom: <>{front}<line x1="14" y1="31" x2="26" y2="31" strokeWidth="2.5" /></>,
  },
  zone: {
    doors: <>{front}<line x1="20" y1="4" x2="20" y2="36" /><line x1="17" y1="17" x2="17" y2="23" strokeWidth="2" /><line x1="23" y1="17" x2="23" y2="23" strokeWidth="2" /></>,
    drawer: <>{front}<line x1="7" y1="15" x2="33" y2="15" /><line x1="7" y1="26" x2="33" y2="26" /><line x1="16" y1="9.5" x2="24" y2="9.5" strokeWidth="2" /><line x1="16" y1="20.5" x2="24" y2="20.5" strokeWidth="2" /><line x1="16" y1="31" x2="24" y2="31" strokeWidth="2" /></>,
    open: <><rect x="7" y="4" width="26" height="32" rx="1" strokeDasharray="3 2" /><line x1="7" y1="20" x2="33" y2="20" /></>,
    fixed: <rect x="7" y="4" width="26" height="32" rx="1" fill="currentColor" fillOpacity="0.25" />,
    appliance: <>{front}<rect x="11" y="13" width="18" height="18" /><circle cx="13" cy="8.5" r="1.5" /><circle cx="19" cy="8.5" r="1.5" /></>,
  },
  look: {
    panel: front, frame: <>{front}<rect x="12" y="9" width="16" height="22" /></>,
    glass: <>{front}<rect x="12" y="9" width="16" height="22" /><line x1="15" y1="22" x2="22" y2="12" /><line x1="19" y1="27" x2="26" y2="17" /></>,
    appliance: <>{front}<line x1="7" y1="11" x2="33" y2="11" /><circle cx="12" cy="7.5" r="1.3" /></>,
  },
  hinge: {
    left: <>{front}<polyline points="33,4 7,20 33,36" strokeDasharray="3 2" /></>, right: <>{front}<polyline points="7,4 33,20 7,36" strokeDasharray="3 2" /></>,
    top: <>{front}<polyline points="7,36 20,4 33,36" strokeDasharray="3 2" /></>, bottom: <>{front}<polyline points="7,4 20,36 33,4" strokeDasharray="3 2" /></>,
    lift: <>{front}{arrow(20, 30, 20, 10)}</>, fold: <>{front}<line x1="7" y1="20" x2="33" y2="20" />{arrow(20, 34, 20, 24)}</>,
    bifold_left: <>{front}<line x1="20" y1="4" x2="20" y2="36" />{arrow(30, 20, 11, 20)}</>, bifold_right: <>{front}<line x1="20" y1="4" x2="20" y2="36" />{arrow(10, 20, 29, 20)}</>,
    slide_left: <>{front}{arrow(29, 20, 11, 20)}</>, slide_right: <>{front}{arrow(11, 20, 29, 20)}</>,
    pocket_left: <>{front}<line x1="10" y1="8" x2="10" y2="32" strokeWidth="2.5" />{arrow(29, 20, 14, 20)}</>, pocket_right: <>{front}<line x1="30" y1="8" x2="30" y2="32" strokeWidth="2.5" />{arrow(11, 20, 26, 20)}</>,
  },
  joint: {
    dowel_cam: <>{corner}<circle cx="18" cy="31" r="3" /><rect x="7" y="29.5" width="8" height="3" fill="currentColor" /></>, dowel: <>{corner}<rect x="7" y="29.5" width="10" height="3" rx="1.5" fill="currentColor" /></>,
    lamello: <>{corner}<ellipse cx="12" cy="31" rx="6" ry="2.2" fill="currentColor" /></>, clamex: <>{corner}<ellipse cx="12" cy="31" rx="6" ry="2.6" /><circle cx="12" cy="31" r="1" fill="currentColor" /></>,
    domino: <>{corner}<rect x="6.5" y="29" width="11" height="4" rx="2" fill="currentColor" /></>, confirmat: <>{corner}<line x1="3" y1="31" x2="20" y2="31" strokeWidth="2.5" /><line x1="3" y1="28" x2="3" y2="34" strokeWidth="2" /></>,
    screw: <>{corner}<line x1="3" y1="31" x2="17" y2="31" strokeWidth="1.5" /><line x1="3" y1="28.5" x2="3" y2="33.5" strokeWidth="2" /></>, pocket: <>{corner}<line x1="20" y1="23" x2="8" y2="31" strokeWidth="2" /></>,
  },
  legs: {
    adjustable: <><rect x="7" y="6" width="26" height="22" /><line x1="12" y1="28" x2="12" y2="35" strokeWidth="2.5" /><line x1="28" y1="28" x2="28" y2="35" strokeWidth="2.5" /></>,
    fixed: <><rect x="7" y="6" width="26" height="22" /><rect x="9" y="28" width="22" height="7" fill="currentColor" fillOpacity="0.3" /></>, none: <rect x="7" y="9" width="26" height="24" />,
  },
};

/** One choice out of a few, shown as picture tiles instead of a dropdown. */
export function Tiles<K extends string>({ label, value, options, onChange, disabled, group, cols = 3 }: {
  label: string; value: K; options: Record<K, string>; onChange: (v: K) => void; disabled: boolean; group: keyof typeof GLYPHS | string; cols?: 2 | 3 | 4 | 5;
}) {
  const grid = cols === 2 ? "grid-cols-2" : cols === 4 ? "grid-cols-4" : cols === 5 ? "grid-cols-5" : "grid-cols-3";
  return <div className="min-w-0" role="radiogroup" aria-label={label}>
    <p className="pb-1 text-[11px] text-muted-foreground">{label}</p>
    <div className={`grid gap-1 ${grid}`}>
      {(Object.entries(options) as [K, string][]).map(([k, text]) => { const glyph = GLYPHS[group]?.[k]; return (
        <button key={k} type="button" role="radio" aria-checked={value === k} disabled={disabled} title={text} onClick={() => onChange(k)}
          className={`flex min-w-0 flex-col items-center gap-0.5 rounded-md border px-1 py-1.5 text-center text-[10px] leading-tight disabled:opacity-50 ${value === k ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border text-muted-foreground hover:bg-muted"}`}>
          {glyph && <svg viewBox="0 0 40 40" className="size-8 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{glyph}</svg>}
          <span className="line-clamp-2 w-full break-words">{text.split(" (")[0]}</span>
        </button>); })}
    </div>
  </div>;
}

/** Materials as colour or texture swatches with a search field. */
export function Swatches({ materials, value, onPick, disabled }: { materials: Material[]; value: string; onPick: (id: string) => void; disabled: boolean }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase(), found = materials.filter((m) => !needle || m.name.toLowerCase().includes(needle) || (m.code ?? "").toLowerCase().includes(needle));
  const shown = found.slice(0, 60), current = materials.find((m) => m.id === value);
  return <div className="space-y-1.5">
    {materials.length > 12 && <Input aria-label="Materiaal zoeken" placeholder="Materiaal zoeken op naam of code" className="h-8 px-2 text-xs" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />}
    <div className="grid max-h-44 grid-cols-8 gap-1 overflow-y-auto p-0.5">
      <button type="button" title="Standaard (volgt het artikel)" aria-label="Standaard" aria-pressed={!value} disabled={disabled} onClick={() => onPick("")}
        className={`aspect-square rounded-md border text-[9px] text-muted-foreground ${!value ? "border-primary ring-2 ring-primary/40" : "border-border"}`}>std</button>
      {shown.map((m) => <button key={m.id} type="button" title={m.name} aria-label={m.name} aria-pressed={m.id === value} disabled={disabled} onClick={() => onPick(m.id)}
        className={`aspect-square rounded-md border bg-cover bg-center ${m.id === value ? "border-primary ring-2 ring-primary/40" : "border-border"}`}
        style={{ backgroundColor: m.color, ...(isImageUrl(m.albedo_path) ? { backgroundImage: `url("${encodeURI(m.albedo_path ?? "")}")` } : {}) }} />)}
    </div>
    <p className="truncate text-[11px] text-muted-foreground">{current ? current.name : "Standaard"}{found.length > shown.length ? ` · ${found.length - shown.length} meer, verfijn de zoekterm` : ""}</p>
  </div>;
}
