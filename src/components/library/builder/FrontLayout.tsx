import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ACCESSORIES, LEGRABOX, ZONES, drawerSchema, nid, plinthOf, type CabinetConfig, type Mount, type Zone } from "@/lib/planner/cabinet";
import { addDivider, addShelf, interiorBase } from "@/lib/planner/cabinet-edit";
import { equalShelves, insertZone, moveZone, resizeBoundary, zoneHeights } from "@/lib/planner/cabinet-layout";
import { tr, tx } from "@/lib/i18n";

type Dims = { w: number; h: number; d: number };
type Drag =
  | { type: "edge"; i: number; y: number }
  | { type: "zone"; id: string; y: number; from: number; moved: boolean } | { type: "shelf"; id: string; y: number; from: number; moved: boolean }
  | { type: "inner"; id: string; y: number; from: number; moved: boolean } | { type: "acc"; id: string; y: number; from: number; moved: boolean }
  | { type: "div"; id: string; x: number; from: number; moved: boolean }
  | { type: "w"; v: number } | { type: "h"; v: number } | { type: "plinth"; v: number };
const FILL: Record<Zone["kind"], string> = { doors: "fill-card", drawer: "fill-secondary", open: "fill-muted", fixed: "fill-accent", appliance: "fill-muted-foreground/40" };
const ns = { vectorEffect: "non-scaling-stroke" as const };
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n)), r5 = (n: number) => Math.round(n / 5) * 5;

/** Front view of the cabinet that is edited directly: drag lines, zones, shelves and the outer size. */
export function FrontLayout({ config, dims, mount, editable, zone, part, onZone, onPart, onConfig, onDims }: {
  config: CabinetConfig; dims: Dims; mount: Mount; editable: boolean;
  /** Selected zone and selected part. */ zone: string | null; part: string | null;
  onZone: (id: string) => void; onPart: (id: string) => void;
  onConfig: (next: CabinetConfig, zone?: string) => void; onDims: (patch: { w?: number; h?: number }) => void;
}) {
  const ref = useRef<SVGSVGElement>(null), [mode, setMode] = useState<"front" | "inside">("front"), [drag, setDrag] = useState<Drag | null>(null), [tool, setTool] = useState<"shelf" | "divider" | "inner">("shelf");
  const W = dims.w, H = dims.h, k = config.construction, pl = Math.min(plinthOf(config, mount), H / 3), rows = zoneHeights(config, dims, mount), base = interiorBase(config, dims, mount);
  const pad = Math.max(W, H) * 0.16, fs = Math.max(W, H) / 28, Y = (y: number) => H - y, iw = base.x1 - base.x0, ih = base.topY - base.bottomY;
  const point = (e: React.PointerEvent) => { const m = ref.current?.getScreenCTM(); if (!m) return { x: 0, y: 0 }; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return { x: p.x, y: H - p.y }; };
  const start = (e: React.PointerEvent, d: Drag) => {
    e.stopPropagation();
    if (!editable) { if (d.type === "zone") onZone(d.id); else if (d.type === "shelf") onPart(`shelf-${d.id}`); else if (d.type === "div") onPart(`div-${d.id}`); return; }
    ref.current?.setPointerCapture(e.pointerId); setDrag(d);
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = point(e), far = Math.max(W, H) * 0.02;
    if (drag.type === "edge") setDrag({ ...drag, y: p.y });
    else if (drag.type === "div") setDrag({ ...drag, x: p.x, moved: drag.moved || Math.abs(p.x - drag.from) > far });
    else if (drag.type === "w") setDrag({ ...drag, v: clamp(r5(p.x), 100, 3000) });
    else if (drag.type === "h") setDrag({ ...drag, v: clamp(r5(p.y), 100, 3000) });
    else if (drag.type === "plinth") setDrag({ ...drag, v: clamp(r5(p.y), 0, Math.min(300, Math.floor(H / 3))) });
    else setDrag({ ...drag, y: p.y, moved: drag.moved || Math.abs(p.y - drag.from) > far });
  };
  const others = drag?.type === "zone" ? rows.filter((r) => r.id !== drag.id) : [], dropAt = drag?.type === "zone" ? others.filter((r) => (r.y0 + r.y1) / 2 > drag.y).length : 0;
  const end = (e: React.PointerEvent) => {
    const d = drag; if (!d) return;
    ref.current?.releasePointerCapture(e.pointerId); setDrag(null);
    const inner = config.interior;
    if (d.type === "edge") onConfig(resizeBoundary(config, d.i, d.y, dims, mount));
    else if (d.type === "zone") { if (!d.moved) onZone(d.id); else onConfig(moveZone(config, rows.findIndex((r) => r.id === d.id), dropAt), d.id); }
    else if (d.type === "w") { if (d.v !== W) onDims({ w: d.v }); }
    else if (d.type === "h") { if (d.v !== H) onDims({ h: d.v }); }
    else if (d.type === "plinth") onConfig({ ...config, construction: { ...k, plinthHeight: d.v } });
    else if (d.type === "shelf") { if (!d.moved) onPart(`shelf-${d.id}`); else onConfig({ ...config, interior: { ...inner, shelves: inner.shelves.map((s) => (s.id === d.id ? { ...s, y: clamp(Math.round(d.y - base.bottomY - k.shelf / 2), 0, Math.round(ih)) } : s)) } }); }
    else if (d.type === "div") { if (!d.moved) onPart(`div-${d.id}`); else onConfig({ ...config, interior: { ...inner, dividers: inner.dividers.map((v) => (v.id === d.id ? { ...v, x: clamp(Math.round(d.x - base.x0), 20, Math.round(iw - 20)) } : v)) } }); }
    else if (d.type === "inner") { if (d.moved) onConfig({ ...config, interior: { ...inner, inner: inner.inner.map((v) => (v.id === d.id ? { ...v, y: clamp(Math.round(d.y - base.bottomY - 50), 0, Math.round(ih)) } : v)) } }); }
    else if (d.moved) onConfig({ ...config, interior: { ...inner, accessories: inner.accessories.map((v) => (v.id === d.id ? { ...v, y: clamp(Math.round(d.y - base.bottomY - 40), 0, Math.round(ih)) } : v)) } });
  };
  const place = (e: React.PointerEvent) => {
    if (!editable) return;
    const p = point(e);
    if (tool === "shelf") { const next = addShelf(config, p.y, dims, mount); if (next) onConfig(next); }
    else if (tool === "divider") { const next = addDivider(config, p.x, dims, mount); if (next) onConfig(next); }
    else if (config.interior.inner.length < 12) onConfig({ ...config, interior: { ...config.interior, inner: [...config.interior.inner, { id: nid(), y: clamp(Math.round(p.y - base.bottomY - 50), 0, Math.round(ih)), drawer: drawerSchema.parse({ side: "M" }), front: "panel" }] } });
  };
  const hs = fs * 0.8, shown = (id: string, at: number) => (drag && (drag.type === "shelf" || drag.type === "inner" || drag.type === "acc") && drag.id === id && drag.moved ? drag.y : at);
  const sizeText = drag?.type === "w" ? tr(`Width ${drag.v} mm`) : drag?.type === "h" ? tr(`Height ${drag.v} mm`) : drag?.type === "plinth" ? tr(`Plinth ${drag.v} mm`) : null;

  return <div className="min-w-0 space-y-2">
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="flex rounded-md bg-muted p-1" role="tablist" aria-label={tr("View")}>
        {([["front", tr("Fronts")], ["inside", tr("Inside")]] as const).map(([v, text]) => <button key={v} type="button" role="tab" aria-selected={mode === v} className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${mode === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`} onClick={() => setMode(v)}>{text}</button>)}
      </div>
      {mode === "inside" && editable && <>
        <span className="text-xs text-muted-foreground">{tr("Click inside the cabinet to place:")}</span>
        {([["shelf", tr("Shelf")], ["divider", tr("Divider")], ["inner", tr("Inner drawer")]] as const).map(([v, text]) => <button key={v} type="button" aria-pressed={tool === v} className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${tool === v ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted"}`} onClick={() => setTool(v)}>{text}</button>)}
        <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={!config.interior.shelves.length} onClick={() => onConfig(equalShelves(config, dims, mount))}>{tr("Distribute shelves evenly")}</Button>
        <select aria-label={tr("Add accessory")} className="h-8 rounded-md border border-input bg-background px-2 text-xs" value="" disabled={config.interior.accessories.length >= 20}
          onChange={(e) => { const kind = e.target.value as keyof typeof ACCESSORIES; if (kind) onConfig({ ...config, interior: { ...config.interior, accessories: [...config.interior.accessories, { id: nid(), kind, y: 0 }] } }); }}>
          <option value="">{tr("+ Add accessory…")}</option>{Object.entries(ACCESSORIES).map(([key, text]) => <option key={key} value={key}>{tx(text)}</option>)}
        </select>
      </>}
      <p className="ml-auto text-[11px] text-muted-foreground">{sizeText ?? (mode === "front" ? tr("Click a zone to select it. Drag a dividing line to resize, or drag a zone to reorder.") : tr("Click to place the selected item. Drag shelves, dividers and drawers to position them."))}</p>
    </div>
    <svg ref={ref} viewBox={`${-pad} ${-pad * 0.6} ${W + 2 * pad} ${H + 1.4 * pad}`} className="h-[360px] w-full touch-none select-none rounded-lg border border-border bg-background" onPointerMove={move} onPointerUp={end} onPointerCancel={end} role="img" aria-label={tr("Cabinet front view")}>
      <rect x={0} y={0} width={W} height={H} className="fill-muted/40 stroke-foreground" strokeWidth={1.5} {...ns} />
      {pl > 0 && <rect x={0} y={Y(pl)} width={W} height={pl} className="fill-muted-foreground/30 stroke-foreground" strokeWidth={1} {...ns} />}

      {mode === "front" ? <>
        {rows.map((r) => { const z = r.zone, sel = z.id === zone, moving = drag?.type === "zone" && drag.id === z.id && drag.moved, total = z.doors.reduce((n, d) => n + d.share, 0) || 1; let x = 0; return (
          <g key={z.id} opacity={moving ? 0.45 : 1} className={editable ? "cursor-grab" : "cursor-pointer"} onPointerDown={(e) => start(e, { type: "zone", id: z.id, y: (r.y0 + r.y1) / 2, from: point(e).y, moved: false })}>
            <rect x={0} y={Y(r.y1)} width={W} height={r.h} className={`${FILL[z.kind]} ${sel ? "stroke-primary" : "stroke-foreground"}`} strokeWidth={sel ? 3 : 1.2} {...ns} />
            {z.kind === "doors" && z.doors.map((d) => { const dw = (W * d.share) / total, x0 = x, x1 = x + dw; x = x1; const t = Y(r.y1), b = Y(r.y0), m = (t + b) / 2, c = (x0 + x1) / 2;
              const pts = d.hinge === "left" || d.hinge.endsWith("_left") ? `${x1},${t} ${x0},${m} ${x1},${b}` : d.hinge === "right" || d.hinge.endsWith("_right") ? `${x0},${t} ${x1},${m} ${x0},${b}` : d.hinge === "bottom" ? `${x0},${t} ${c},${b} ${x1},${t}` : `${x0},${b} ${c},${t} ${x1},${b}`;
              return <g key={d.id}>{x0 > 0 && <line x1={x0} y1={t} x2={x0} y2={b} className="stroke-foreground" strokeWidth={1.2} {...ns} />}<polyline points={pts} fill="none" className="stroke-muted-foreground" strokeWidth={1} strokeDasharray="5 4" {...ns} /></g>; })}
            {z.kind === "drawer" && Array.from({ length: z.columns }, (_, i) => <g key={i}>{i > 0 && <line x1={(W * i) / z.columns} y1={Y(r.y1)} x2={(W * i) / z.columns} y2={Y(r.y0)} className="stroke-foreground" strokeWidth={1.2} {...ns} />}<line x1={(W * (i + 0.5)) / z.columns - W * 0.08} x2={(W * (i + 0.5)) / z.columns + W * 0.08} y1={Y(r.y1) + Math.min(r.h * 0.25, fs)} y2={Y(r.y1) + Math.min(r.h * 0.25, fs)} className="stroke-foreground" strokeWidth={2.5} {...ns} /></g>)}
            {r.h > fs * 1.3 && <text x={W / 2} y={Y((r.y0 + r.y1) / 2) + fs * 0.35} textAnchor="middle" fontSize={fs} className="pointer-events-none fill-foreground">{tx(ZONES[z.kind])} · {Math.round(r.h)}{z.height ? ` · ${tr("fixed")}` : ""}</text>}
          </g>); })}
        {editable && rows.slice(0, -1).map((r, i) => <g key={r.id} className="cursor-ns-resize" onPointerDown={(e) => start(e, { type: "edge", i, y: r.y0 })}>
          <rect x={0} y={Y(r.y0) - fs * 0.5} width={W} height={fs} fill="transparent" />
          <line x1={W / 2 - W * 0.07} x2={W / 2 + W * 0.07} y1={Y(r.y0)} y2={Y(r.y0)} className="stroke-primary" strokeWidth={5} strokeLinecap="round" {...ns} />
        </g>)}
        {editable && config.zones.length < 16 && Array.from({ length: rows.length + 1 }, (_, i) => { const y = i === 0 ? H : rows[i - 1]?.y0 ?? pl; return (
          <g key={i} className="cursor-pointer" role="button" aria-label={tr("Add zone")} onPointerDown={(e) => e.stopPropagation()} onClick={() => { const res = insertZone(config, i); if (res) onConfig(res.config, res.id); }}>
            <circle cx={W + pad * 0.55} cy={Y(y)} r={fs * 0.75} className="fill-background stroke-primary" strokeWidth={1.5} {...ns} />
            <text x={W + pad * 0.55} y={Y(y) + fs * 0.36} textAnchor="middle" fontSize={fs * 1.1} className="pointer-events-none fill-primary">+</text>
          </g>); })}
        {drag?.type === "edge" && (() => { const a = rows[drag.i], b = rows[drag.i + 1]; if (!a || !b) return null; const y = clamp(drag.y, b.y0 + 60, a.y1 - 60); return <>
          <line x1={-pad * 0.3} x2={W + pad * 0.3} y1={Y(y)} y2={Y(y)} className="stroke-primary" strokeWidth={2} strokeDasharray="6 4" {...ns} />
          <text x={-pad * 0.1} y={Y(y) - fs * 0.4} textAnchor="end" fontSize={fs} className="fill-primary">{Math.round(a.y1 - y)}</text>
          <text x={-pad * 0.1} y={Y(y) + fs * 1.2} textAnchor="end" fontSize={fs} className="fill-primary">{Math.round(y - b.y0)}</text></>; })()}
        {drag?.type === "zone" && drag.moved && (() => { const y = dropAt === 0 ? H : others[dropAt - 1]?.y0 ?? pl; return <line x1={-pad * 0.3} x2={W + pad * 0.3} y1={Y(y)} y2={Y(y)} className="stroke-primary" strokeWidth={4} {...ns} />; })()}
      </> : <>
        <rect x={base.x0} y={Y(base.topY)} width={iw} height={ih} className={`fill-card stroke-foreground ${editable ? "cursor-crosshair" : ""}`} strokeWidth={1} {...ns} onPointerDown={place} />
        {config.interior.dividers.map((v) => { const x = drag?.type === "div" && drag.id === v.id && drag.moved ? drag.x : base.x0 + v.x; return (
          <rect key={v.id} x={x - k.side / 2} y={Y(base.topY)} width={k.side} height={ih} className={`cursor-ew-resize ${part === `div-${v.id}` ? "fill-primary" : "fill-muted-foreground/60"}`} onPointerDown={(e) => start(e, { type: "div", id: v.id, x: base.x0 + v.x, from: point(e).x, moved: false })} />); })}
        {config.interior.shelves.map((s) => { const y = shown(s.id, base.bottomY + s.y + k.shelf / 2), t = Math.max(k.shelf, fs * 0.45); return (
          <g key={s.id} className="cursor-ns-resize" onPointerDown={(e) => start(e, { type: "shelf", id: s.id, y, from: point(e).y, moved: false })}>
            <rect x={base.x0} y={Y(y) - fs * 0.5} width={iw} height={fs} fill="transparent" />
            <rect x={base.x0} y={Y(y) - t / 2} width={iw} height={t} className={part === `shelf-${s.id}` ? "fill-primary" : s.glass ? "fill-primary/30" : "fill-muted-foreground/70"} />
            <text x={base.x1 - fs * 0.3} y={Y(y) - fs * 0.5} textAnchor="end" fontSize={fs * 0.8} className="pointer-events-none fill-muted-foreground">{Math.round(y - base.bottomY - k.shelf / 2)}</text>
          </g>); })}
        {config.interior.inner.map((v) => { const y = shown(v.id, base.bottomY + v.y + 50), hgt = LEGRABOX.sides[v.drawer.side].height; return (
          <g key={v.id} className="cursor-ns-resize" onPointerDown={(e) => start(e, { type: "inner", id: v.id, y, from: point(e).y, moved: false })}>
            <rect x={base.x0 + 6} y={Y(y + hgt - 42)} width={iw - 12} height={hgt} className="fill-secondary stroke-foreground" strokeWidth={1} {...ns} />
            <text x={W / 2} y={Y(y - 42 + hgt / 2) + fs * 0.3} textAnchor="middle" fontSize={fs * 0.8} className="pointer-events-none fill-foreground">{tr("Inner drawer")} {v.drawer.side}</text>
          </g>); })}
        {config.interior.accessories.map((a) => { const y = shown(a.id, base.bottomY + a.y + 40); return (
          <g key={a.id} className="cursor-ns-resize" onPointerDown={(e) => start(e, { type: "acc", id: a.id, y, from: point(e).y, moved: false })}>
            <rect x={base.x0 + 12} y={Y(y + 40)} width={iw - 24} height={80} fill="transparent" className="stroke-primary" strokeWidth={1.2} strokeDasharray="5 4" {...ns} />
            <text x={W / 2} y={Y(y) + fs * 0.3} textAnchor="middle" fontSize={fs * 0.8} className="pointer-events-none fill-primary">{tx(ACCESSORIES[a.kind])}</text>
          </g>); })}
      </>}

      {(drag?.type === "w" || drag?.type === "h") && <rect x={0} y={Y(drag.type === "h" ? drag.v : H)} width={drag.type === "w" ? drag.v : W} height={drag.type === "h" ? drag.v : H} fill="none" className="stroke-primary" strokeWidth={2} strokeDasharray="6 4" {...ns} />}
      {drag?.type === "plinth" && <line x1={-pad * 0.3} x2={W + pad * 0.3} y1={Y(drag.v)} y2={Y(drag.v)} className="stroke-primary" strokeWidth={2} strokeDasharray="6 4" {...ns} />}
      {editable && <>
        <rect x={(drag?.type === "w" ? drag.v : W) - hs / 2} y={Y(H / 2) - hs * 1.6} width={hs} height={hs * 3.2} rx={hs / 3} className="cursor-ew-resize fill-primary" onPointerDown={(e) => start(e, { type: "w", v: W })}><title>{tr("Drag width")}</title></rect>
        <rect x={W / 2 - hs * 1.6} y={Y(drag?.type === "h" ? drag.v : H) - hs / 2} width={hs * 3.2} height={hs} rx={hs / 3} className="cursor-ns-resize fill-primary" onPointerDown={(e) => start(e, { type: "h", v: H })}><title>{tr("Drag height")}</title></rect>
        {mount !== "wall" && <rect x={-hs * 1.4} y={Y(drag?.type === "plinth" ? drag.v : pl) - hs / 2} width={hs * 1.4} height={hs} rx={hs / 3} className="cursor-ns-resize fill-primary" onPointerDown={(e) => start(e, { type: "plinth", v: pl })}><title>{tr("Drag plinth height")}</title></rect>}
      </>}
      <text x={W / 2} y={H + fs * 1.5} textAnchor="middle" fontSize={fs} className="fill-muted-foreground">{Math.round(drag?.type === "w" ? drag.v : W)} mm</text>
      <text x={-pad * 0.55} y={Y(H / 2)} textAnchor="middle" fontSize={fs} className="fill-muted-foreground" transform={`rotate(-90 ${-pad * 0.55} ${Y(H / 2)})`}>{Math.round(drag?.type === "h" ? drag.v : H)} mm</text>
    </svg>
  </div>;
}
