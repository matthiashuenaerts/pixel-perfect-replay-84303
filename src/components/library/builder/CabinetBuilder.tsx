import { useMemo, useState } from "react";
import { ArrowDown, ArrowLeftRight, ArrowUp, Check, ChevronLeft, ChevronRight, Copy, DoorOpen, EyeOff, GripVertical, ListPlus, Lock, LockOpen, Plus, Redo2, Save, SplitSquareVertical, Trash2, TriangleAlert, Undo2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CabinetConfigurator } from "@/components/projects/CabinetConfigurator";
import { CabinetStudio } from "@/components/library/CabinetStudio";
import type { Item, Material } from "@/lib/library";
import { LIMITS, ROLES, ZONES, cabinetConfigSchema, hardwareList, nid, type Built, type CabinetConfig, type HardwareLine, type Mount, type Part, type Role, type Zone } from "@/lib/planner/cabinet";
import { flatParts, moverOf, removePart } from "@/lib/planner/cabinet-edit";
import {
  LAYOUTS, STEPS, STYLES, applyLayout, applyStyle, cabinetIssues, cutList, duplicateZone, equalZones, fitDrawers, lockZone, moveZone, partTarget, removeZone, setZoneKind, sizeVariants, splitZone, zoneHeights,
  type Seed, type StepKey,
} from "@/lib/planner/cabinet-layout";
import { linkLines, linkedTotal, type Article, type SetPart } from "@/lib/planner/hardware";
import type { Placed, Scene } from "@/lib/planner/model";
import { tr, tx } from "@/lib/i18n";
import { FrontLayout } from "./FrontLayout";

type Dims = { w: number; h: number; d: number };
export type BuilderProps = {
  name: string; config: CabinetConfig; dims: Dims; mount: Mount; built: Built; colors: Partial<Record<Role, string>>; editable: boolean;
  scene: Scene; placed: Placed; materials: Material[]; catalogue: Article[]; sets: SetPart[];
  /** Opened doors and drawers as "<item id>:<mover id>". */ open: string[]; onOpen: (next: string[]) => void;
  detail: boolean; onDetail: (on: boolean) => void;
  onConfig: (next: CabinetConfig) => void; onScene: (next: Scene) => void; onType: (key: string) => void; onDims: (patch: Partial<Dims>) => void; onName: (name: string) => void;
  onCreateArticles?: (rows: HardwareLine[]) => void; onHardwareToCosts?: () => void;
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  dirty: boolean; busy: boolean; onSave?: () => void;
  /** Formatted prices at the current size; null when the role may not see costs. */ price: { cost: string; sales: string } | null;
  /** Other library cabinets with a construction, to copy settings from. */ others: Item[];
  onCopy: (next: CabinetConfig, slots?: Record<string, string>) => void;
  onVariants?: (widths: number[]) => Promise<void>;
};

const STEP_HELP: Partial<Record<StepKey, string>> = {
  shape: "Set the cabinet type, name and overall dimensions.",
  layout: "Pick a starting layout, then select a zone to adjust it.",
  fronts: "Configure doors, drawers and front details for the selected zone.",
  inside: "Add shelves, dividers and internal fittings.",
  finish: "Choose materials, colors and visual style.",
  price: "Review hardware, cut list and pricing.",
};

function Size({ label, value, min, max, disabled, onChange }: { label: string; value: number; min: number; max: number; disabled: boolean; onChange: (v: number) => void }) {
  return <label className="block text-[11px] font-medium text-muted-foreground">{label}
    <Input type="number" aria-label={label} className="mt-1 h-10 px-3 text-sm text-foreground" key={value} defaultValue={value} disabled={disabled}
      onBlur={(e) => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v) && v !== value) onChange(Math.max(min, Math.min(max, v))); else e.target.value = String(value); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); e.stopPropagation(); }} /></label>;
}

function LayoutGlyph({ seeds }: { seeds: Seed[] }) {
  const fixed = seeds.reduce((n, s) => n + Math.min(60, ((s.height ?? 0) / 720) * 100), 0), autos = seeds.filter((s) => !s.height).length, share = autos ? Math.max(8, (100 - fixed) / autos) : 0;
  const total = seeds.reduce((n, s) => n + (s.height ? Math.min(60, (s.height / 720) * 100) : share), 0) || 1; let y = 2;
  return <svg viewBox="0 0 34 44" className="h-14 w-10 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden>
    {seeds.map((s, i) => { const h = ((s.height ? Math.min(60, (s.height / 720) * 100) : share) / total) * 40, y0 = y; y += h; const n = s.hinges?.length ?? 0; return <g key={i}>
      <rect x="2" y={y0} width="30" height={h} {...(s.kind === "open" ? { strokeDasharray: "2 2" } : {})} {...(s.kind === "appliance" ? { fill: "currentColor", fillOpacity: 0.18 } : {})} />
      {s.kind === "doors" && n > 1 && <line x1="17" y1={y0} x2="17" y2={y0 + h} />}
      {s.kind === "doors" && s.hinges?.[0] === "top" && <polyline points={`2,${y0 + h} 17,${y0} 32,${y0 + h}`} strokeDasharray="2 2" strokeWidth="0.8" />}
      {s.kind === "doors" && s.look === "glass" && <line x1="6" y1={y0 + h - 4} x2="13" y2={y0 + 4} strokeWidth="0.8" />}
      {s.kind === "drawer" && <line x1="13" y1={y0 + Math.min(4, h / 2)} x2="21" y2={y0 + Math.min(4, h / 2)} strokeWidth="1.8" />}
    </g>; })}
  </svg>;
}
const tsv = (rows: (string | number)[][]) => rows.map((r) => r.join("\t")).join("\n");
function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg border border-border bg-muted/30 px-3 py-2"><div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</div><div className="mt-0.5 text-sm font-semibold text-foreground">{value}</div></div>;
}

/** The guided cabinet builder: clear steps, live 3D + front view, and contextual settings. */
export function CabinetBuilder(p: BuilderProps) {
  const { config, dims, mount, built, editable } = p;
  const [step, setStep] = useState<StepKey>("shape"), [expert, setExpert] = useState(false), [zone, setZone] = useState<string | null>(null), [part, setPart] = useState<string | null>(null);
  const [range, setRange] = useState({ from: 300, to: 1200, step: 100 }), [making, setMaking] = useState(false), [source, setSource] = useState("");
  const parts = useMemo(() => flatParts(built), [built]), issues = useMemo(() => cabinetIssues(config, dims, mount, built.warnings), [config, dims, mount, built.warnings]);
  const rows = zoneHeights(config, dims, mount), prefix = `${p.placed.id}:`, openIds = p.open.map((k) => k.slice(prefix.length));
  const lines = useMemo(() => hardwareList(config, dims, mount), [config, dims, mount]);
  const hardware = p.price ? linkedTotal(linkLines(lines, config.hardware.articles, p.catalogue, p.sets)) : null, cuts = useMemo(() => cutList(built), [built]);
  const toggle = (m: string) => { const key = prefix + m; p.onOpen(p.open.includes(key) ? p.open.filter((x) => x !== key) : [...p.open, key]); };
  const pickPart = (id: string | null) => {
    setPart(id);
    const found = id ? parts.find((x) => x.id === id) : undefined, t = found ? partTarget(config, found) : null;
    if (t) { setStep(t.step === "fronts" && step === "layout" ? "layout" : t.step); setZone(t.zone ?? null); }
  };
  const pickZone = (id: string) => {
    setZone(id);
    if (step === "shape" || step === "inside" || step === "finish" || step === "price") setStep("fronts");
    setPart(parts.find((x) => x.role === "front" && partTarget(config, x)?.zone === id)?.id ?? null);
  };
  const change = (next: CabinetConfig, select?: string) => { p.onConfig(next); if (select) setZone(select); };
  const selectedZone = zone ? config.zones.find((z) => z.id === zone) ?? null : null;
  const selectedZoneRow = zone ? rows.find((r) => r.id === zone) ?? null : null;
  const selectedPart = part ? parts.find((x) => x.id === part) ?? null : null;

  const bar = (sel: Part) => {
    const t = partTarget(config, sel), z = t?.zone ? config.zones.find((x) => x.id === t.zone) : undefined, door = z?.doors.find((d) => d.id === t?.door), mover = moverOf(built, sel.id);
    const B = ({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) => <button type="button" title={label} aria-label={label} onClick={onClick} className="inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-md px-2 text-[11px] font-medium hover:bg-muted [&_svg]:size-3.5">{children}</button>;
    const gone = (next: CabinetConfig) => { setPart(null); p.onConfig(next); };
    return <div className="flex items-center gap-0.5 whitespace-nowrap rounded-lg border border-border bg-background/95 p-1 text-foreground shadow-lg backdrop-blur">
      {mover && <B label={tr("Open / close")} onClick={() => toggle(mover)}><DoorOpen /></B>}
      {editable && z && door && (door.hinge === "left" || door.hinge === "right") && <B label={tr("Swap hinge side")} onClick={() => p.onConfig({ ...config, zones: config.zones.map((o) => (o.id === z.id ? { ...o, doors: o.doors.map((d) => (d.id === door.id ? { ...d, hinge: d.hinge === "left" ? "right" as const : "left" as const } : d)) } : o)) })}><ArrowLeftRight /></B>}
      {editable && z && <B label={z.kind === "doors" ? tr("Add door") : tr("Split")} onClick={() => p.onConfig(splitZone(config, z.id))}><SplitSquareVertical /></B>}
      {editable && z && <B label={tr("Duplicate zone")} onClick={() => p.onConfig(duplicateZone(config, z.id))}><Copy /></B>}
      {editable && z && ([ "doors", "drawer", "open"] as const).filter((kind) => kind !== z.kind).map((kind) => <B key={kind} label={tr(`Change to ${ZONES[kind]}`)} onClick={() => gone(setZoneKind(config, z.id, kind))}>{tx(ZONES[kind])}</B>)}
      {editable && z && <B label={door && z.doors.length > 1 ? tr("Remove door") : tr("Remove zone")} onClick={() => gone(door && z.doors.length > 1 ? { ...config, zones: config.zones.map((o) => (o.id === z.id ? { ...o, doors: o.doors.filter((d) => d.id !== door.id) } : o)) } : removeZone(config, z.id))}><Trash2 /></B>}
      {editable && !z && sel.id.startsWith("shelf-") && <B label={tr("Duplicate shelf")} onClick={() => { const s = config.interior.shelves.find((x) => `shelf-${x.id}` === sel.id); if (s && config.interior.shelves.length < 30) p.onConfig({ ...config, interior: { ...config.interior, shelves: [...config.interior.shelves, { ...s, id: nid(), y: s.y + 120 }] } }); }}><Copy /></B>}
      {editable && !z && <B label={sel.id.startsWith("shelf-") || sel.id.startsWith("div-") || sel.id.startsWith("own-") ? tr("Delete") : tr("Hide")} onClick={() => gone(removePart(config, sel.id))}>{sel.id.startsWith("shelf-") || sel.id.startsWith("div-") || sel.id.startsWith("own-") ? <Trash2 /> : <EyeOff />}</B>}
      <span className="px-2 text-[10px] text-muted-foreground">{tx(sel.name)}</span>
    </div>;
  };

  const configurator = (only: StepKey) => <CabinetConfigurator library only={only} expert={expert} focus={zone} onFocus={setZone} item={p.placed} scene={p.scene} materials={p.materials} selected={[p.placed.id]} readonly={!editable}
    onChange={p.onScene} open={p.open} onOpen={p.onOpen} onType={p.onType} catalogue={p.price ? p.catalogue : []} sets={p.sets} {...(p.onCreateArticles ? { onCreateArticles: p.onCreateArticles } : {})} />;

  const widths = sizeVariants(range.from, range.to, range.step, [dims.w]), other = p.others.find((o) => o.id === source), parsed = other ? cabinetConfigSchema.safeParse(other.config) : null, from = parsed?.success ? parsed.data : null;
  const copy = (what: "build" | "layout" | "hardware" | "finish") => {
    if (!from || !other) return;
    if (what === "build") p.onCopy({ ...config, construction: from.construction, joinery: from.joinery });
    else if (what === "layout") p.onCopy(fitDrawers({ ...config, zones: from.zones, interior: from.interior }, dims, mount));
    else if (what === "hardware") p.onCopy({ ...config, hardware: from.hardware });
    else p.onCopy({ ...config, finish: from.finish, colors: from.colors }, (other.material_slots ?? {}) as Record<string, string>);
    toast.success(tr(`Copied from ${other.name}`));
  };

  const zoneEditor = () => {
    if (!selectedZone || !selectedZoneRow) return <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4 text-sm text-muted-foreground">{tr("Select a zone in the front view to edit its type, height and front layout.")}</div>;
    const z = selectedZone, i = config.zones.findIndex((x) => x.id === z.id);
    return <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/[0.03] p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">{tr("Selected zone")}</p>
          <h3 className="mt-0.5 text-sm font-semibold">{tx(ZONES[z.kind])} · {Math.round(selectedZoneRow.h)} mm</h3>
        </div>
        <div className="flex items-center gap-1">
          <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Move up")} disabled={!editable || i === 0} onClick={() => p.onConfig(moveZone(config, i, i - 1))}><ArrowUp className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Move down")} disabled={!editable || i === config.zones.length - 1} onClick={() => p.onConfig(moveZone(config, i, i + 1))}><ArrowDown className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" className="size-8" title={tr("Duplicate zone")} disabled={!editable} onClick={() => p.onConfig(duplicateZone(config, z.id))}><Copy className="size-4" /></Button>
          <Button type="button" size="icon" variant="ghost" className="size-8 text-destructive hover:text-destructive" title={tr("Delete zone")} disabled={!editable} onClick={() => { setZone(null); p.onConfig(removeZone(config, z.id)); }}><Trash2 className="size-4" /></Button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[11px] font-medium text-muted-foreground">{tr("Zone type")}
          <select aria-label={tr("Zone type")} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={z.kind} disabled={!editable} onChange={(e) => p.onConfig(setZoneKind(config, z.id, e.target.value as Zone["kind"]))}>{Object.entries(ZONES).map(([k, text]) => <option key={k} value={k}>{tx(text)}</option>)}</select>
        </label>
        <label className="block text-[11px] font-medium text-muted-foreground">{tr("Height (mm)")}
          <div className="mt-1 flex gap-2">
            <Input type="number" aria-label={tr("Zone height")} title={z.height ? tr("Fixed height") : tr("Automatic height; enter a value to lock it")} className={`h-10 px-3 text-sm ${z.height ? "" : "text-muted-foreground"}`} key={`${z.id}-${Math.round(selectedZoneRow.h)}`} defaultValue={Math.round(selectedZoneRow.h)} disabled={!editable}
              onBlur={(e) => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v) && v > 0 && v !== Math.round(selectedZoneRow.h)) p.onConfig(fitDrawers({ ...config, zones: config.zones.map((o) => (o.id === z.id ? { ...o, height: Math.min(3000, v) } : o)) }, dims, mount)); else e.target.value = String(Math.round(selectedZoneRow.h)); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); e.stopPropagation(); }} />
            <Button type="button" size="icon" variant="outline" className="size-10 shrink-0" title={z.height ? tr("Unlock height (auto)") : tr("Lock height")} disabled={!editable} onClick={() => p.onConfig(lockZone(config, z.id, !z.height, dims, mount))}>{z.height ? <Lock className="size-4" /> : <LockOpen className="size-4" />}</Button>
          </div>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {z.kind === "doors" && <Button type="button" size="sm" variant="outline" disabled={!editable} onClick={() => p.onConfig(splitZone(config, z.id))}><SplitSquareVertical className="size-4" />{tr("Split / add door")}</Button>}
        {z.kind === "drawer" && <Button type="button" size="sm" variant="outline" disabled={!editable} onClick={() => p.onConfig(splitZone(config, z.id))}><SplitSquareVertical className="size-4" />{tr("Split drawer")}</Button>}
        <Button type="button" size="sm" variant="outline" disabled={!editable} onClick={() => p.onConfig(equalZones(config))}>{tr("Distribute evenly")}</Button>
        <Button type="button" size="sm" variant="outline" disabled={!editable} onClick={() => p.onConfig(fitDrawers(config, dims, mount, true))}>{tr("Fit drawer heights")}</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">{z.height ? tr("This zone has a fixed height. Unlock it to let it adapt when the cabinet size changes.") : tr("This zone height is automatic and will adapt with the cabinet size.")}</p>
    </div>;
  };

  const panel = () => {
    if (step === "layout") return <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold">{tr("Start with a layout")}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{tr("Choose a layout, then fine-tune zones in the front view or in the list below.")}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">{LAYOUTS.map((l) => <button key={l.key} type="button" disabled={!editable} title={l.name} onClick={() => { setZone(null); setPart(null); p.onConfig(applyLayout(config, l.key, dims, mount)); }}
          className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-background px-3 py-3 text-left text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted/30 hover:text-foreground disabled:opacity-50"><LayoutGlyph seeds={l.seeds} /><span className="min-w-0"><span className="block font-medium text-foreground">{tx(l.name)}</span><span className="mt-0.5 block text-[11px] text-muted-foreground">{l.seeds.length} {tr("zones")}</span></span></button>)}</div>
      </div>
      {zoneEditor()}
      <div className="space-y-2 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{tr("All zones")}</h3><span className="text-[11px] text-muted-foreground">{tr("Top to bottom")}</span></div>
        {rows.map((r, i) => <button key={r.id} type="button" onClick={() => pickZone(r.id)} className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${zone === r.id ? "border-primary bg-primary/5" : "border-border bg-background hover:bg-muted/30"}`}>
          <GripVertical className="size-4 shrink-0 text-muted-foreground/60" />
          <span className="w-5 shrink-0 text-[11px] font-medium text-muted-foreground">{i + 1}</span>
          <span className="min-w-0 flex-1 truncate font-medium">{tx(ZONES[r.zone.kind])}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{Math.round(r.h)} mm</span>
          {r.zone.height ? <Lock className="size-3.5 shrink-0 text-muted-foreground" /> : <span className="size-3.5 shrink-0" />}
        </button>)}
        {!rows.length && <div className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">{tr("No zones yet. Choose a layout above to start.")}</div>}
      </div>
    </div>;
    if (step === "fronts") return <div className="space-y-4">
      {zoneEditor()}
      <div className={selectedZone ? "border-t border-border pt-4" : ""}>
        <h3 className="text-sm font-semibold">{tr("Front details")}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{tr("Fine-tune doors, drawers, handles and front options for the selected zone.")}</p>
        <div className="mt-3">{configurator("fronts")}</div>
      </div>
    </div>;
    if (step === "inside") return <div className="space-y-4">
      <div className="rounded-xl border border-border bg-muted/20 p-3 text-sm text-muted-foreground">{tr("Use the front view in “Inside” mode to place shelves, dividers and inner drawers. Click a part in 3D to edit it.")}</div>
      {configurator("inside")}
    </div>;
    if (step === "finish") return <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold">{tr("Style presets")}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{tr("Apply a ready-made look, then fine-tune materials and details below.")}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">{STYLES.map((s) => <button key={s.key} type="button" disabled={!editable} onClick={() => { p.onConfig(applyStyle(config, s.key)); toast.success(tr(`Style "${s.name}" applied`)); }} className="rounded-xl border border-border bg-background p-3 text-left transition-colors hover:border-primary/50 hover:bg-muted/30 disabled:opacity-50"><span className="block text-sm font-medium">{tx(s.name)}</span><span className="mt-1 block text-[11px] leading-snug text-muted-foreground">{tx(s.note)}</span></button>)}</div>
      </div>
      <div className="border-t border-border pt-4">{configurator("finish")}</div>
    </div>;
    if (step === "price") return <div className="space-y-4">
      {p.price && <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3 text-sm">
        <div className="flex justify-between gap-3"><span className="text-muted-foreground">{tr("Hardware (linked articles)")}</span><span className="font-medium">€ {hardware?.toFixed(2)}</span></div>
        <div className="flex justify-between gap-3"><span className="text-muted-foreground">{tr("Cost price")}</span><span className="font-medium">{p.price.cost}</span></div>
        <div className="flex justify-between gap-3 border-t border-border pt-2 text-base font-semibold"><span>{tr("Sales price")}</span><span>{p.price.sales}</span></div>
        {p.onHardwareToCosts && <Button type="button" size="sm" variant="outline" className="mt-1 w-full" onClick={p.onHardwareToCosts}><ListPlus className="size-4" />{tr("Add hardware list to cost price")}</Button>}
        <p className="text-[11px] text-muted-foreground">{tr("Sales price uses your cost structure. Add the hardware list so each article is included.")}</p>
      </div>}
      {configurator("price")}
      <div className="border-t border-border pt-4">
        <div className="mb-2 flex items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">{tr("Cut list")}</h3><p className="text-[11px] text-muted-foreground">{cuts.reduce((n, c) => n + c.qty, 0)} {tr("panels")}</p></div>
          <Button type="button" size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(tsv([[tr("Part"), tr("Length"), tr("Width"), tr("Thickness"), tr("Qty"), tr("Edge band m")], ...cuts.map((c) => [c.name, c.length, c.width, c.thickness, c.qty, c.edge])])).then(() => toast.success(tr("Cut list copied (paste into Excel)."))); }}><Copy className="size-4" />{tr("Copy")}</Button></div>
        <div className="max-h-72 overflow-y-auto rounded-lg border border-border/70">{cuts.map((c) => <div key={`${c.name}${c.role}${c.length}${c.width}${c.thickness}`} className="grid grid-cols-[minmax(0,1fr)_auto_2rem] gap-2 border-b border-border/50 px-2 py-1.5 text-[11px] last:border-b-0"><span className="min-w-0 truncate">{tx(c.name)}</span><span className="font-mono text-muted-foreground">{c.length} × {c.width} × {c.thickness}</span><span className="text-right font-mono">{c.qty}×</span></div>)}</div>
        <p className="mt-2 text-[11px] text-muted-foreground">{tr("Board")} {cuts.reduce((n, c) => n + c.area, 0).toFixed(2)} m² · {tr("Edge band")} {cuts.reduce((n, c) => n + c.edge, 0).toFixed(1)} m</p>
      </div>
    </div>;
    return <div className="space-y-4">
      {configurator("shape")}
      {editable && <div className="space-y-4 border-t border-border pt-4">
        {p.others.length > 0 && <div className="space-y-2 rounded-xl border border-border p-3"><h3 className="text-sm font-semibold">{tr("Copy settings from another cabinet")}</h3>
          <p className="text-[11px] text-muted-foreground">{tr("Reuse construction, layout, hardware or finish from an existing cabinet.")}</p>
          <select aria-label={tr("Other cabinet")} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={source} onChange={(e) => setSource(e.target.value)}><option value="">{tr("Choose a cabinet…")}</option>{p.others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{([["build", tr("Construction")], ["layout", tr("Layout")], ["hardware", tr("Hardware")], ["finish", tr("Finish")]] as const).map(([k, text]) => <Button key={k} type="button" size="sm" variant="outline" disabled={!from} onClick={() => copy(k)}>{text}</Button>)}</div>
        </div>}
        {p.onVariants && <div className="space-y-2 rounded-xl border border-border p-3"><h3 className="text-sm font-semibold">{tr("Create size variants")}</h3>
          <p className="text-[11px] text-muted-foreground">{tr("Generate multiple width variants with the same construction.")}</p>
          <div className="grid grid-cols-3 gap-2">
            <Size label={tr("Width from")} value={range.from} min={100} max={3000} disabled={false} onChange={(v) => setRange((r) => ({ ...r, from: v }))} />
            <Size label={tr("to")} value={range.to} min={100} max={3000} disabled={false} onChange={(v) => setRange((r) => ({ ...r, to: v }))} />
            <Size label={tr("step")} value={range.step} min={10} max={1000} disabled={false} onChange={(v) => setRange((r) => ({ ...r, step: v }))} />
          </div>
          <p className="text-[11px] text-muted-foreground">{widths.length ? tr(`New widths: ${widths.join(", ")} mm`) : tr("No new widths in this range.")}{p.dirty ? ` ${tr("Save your changes first.")}` : ""}</p>
          <Button type="button" size="sm" variant="outline" className="w-full" disabled={!widths.length || p.dirty || making} onClick={() => { setMaking(true); void p.onVariants?.(widths).finally(() => setMaking(false)); }}><Plus className="size-4" />{making ? tr("Creating…") : tr(`Create ${widths.length} variants`)}</Button>
        </div>}
      </div>}
    </div>;
  };

  const stepIndex = Math.max(0, STEPS.findIndex((s) => s.key === step));
  const activeStep = STEPS[stepIndex] ?? STEPS[0]!;

  return <div className="min-w-0 space-y-4">
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{tr("Cabinet builder")}</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight">{p.name || tr("Untitled cabinet")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{tr("Build a cabinet step by step. Select zones in the front view or parts in 3D to edit them.")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          <Button type="button" size="icon" variant="outline" className="size-9" title={tr("Undo (Ctrl+Z)")} aria-label={tr("Undo")} disabled={!p.history.canUndo} onClick={p.history.undo}><Undo2 className="size-4" /></Button>
          <Button type="button" size="icon" variant="outline" className="size-9" title={tr("Redo (Ctrl+Y)")} aria-label={tr("Redo")} disabled={!p.history.canRedo} onClick={p.history.redo}><Redo2 className="size-4" /></Button>
          <div className="flex rounded-lg bg-muted p-1" role="group" aria-label={tr("Settings mode")}>
            {([[false, tr("Simple")], [true, tr("Expert")]] as const).map(([v, text]) => <button key={String(v)} type="button" aria-pressed={expert === v} className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${expert === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`} onClick={() => setExpert(v)}>{text}</button>)}
          </div>
          {p.onSave && <Button type="button" onClick={p.onSave} disabled={p.busy || !p.dirty} title={tr("Save (Ctrl+S)")} className="min-w-28">{p.dirty ? <Save className="size-4" /> : <Check className="size-4" />}{p.busy ? tr("Saving…") : p.dirty ? tr("Save") : tr("Saved")}</Button>}
        </div>
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="block text-[11px] font-medium text-muted-foreground sm:col-span-2 xl:col-span-1">{tr("Cabinet name")}
            <Input aria-label={tr("Cabinet name")} className="mt-1 h-10 px-3 text-sm text-foreground" value={p.name} disabled={!editable} onChange={(e) => p.onName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          </label>
          <Size label={tr("Width (mm)")} value={dims.w} min={LIMITS.w[0]} max={LIMITS.w[1]} disabled={!editable} onChange={(w) => p.onDims({ w })} />
          <Size label={tr("Height (mm)")} value={dims.h} min={LIMITS.h[0]} max={LIMITS.h[1]} disabled={!editable} onChange={(h) => p.onDims({ h })} />
          <Size label={tr("Depth (mm)")} value={dims.d} min={LIMITS.d[0]} max={LIMITS.d[1]} disabled={!editable} onChange={(d) => p.onDims({ d })} />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:w-[420px]">
          <Stat label={tr("Zones")} value={String(config.zones.length)} />
          <Stat label={tr("Parts")} value={String(parts.filter((x) => !x.id.startsWith("cx-")).length)} />
          <Stat label={tr("Hardware")} value={String(lines.length)} />
          <Stat label={tr("Sales price")} value={p.price?.sales ?? "—"} />
        </div>
      </div>
    </div>

    <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_400px]">
      <nav aria-label={tr("Steps")} className="rounded-xl border border-border bg-card p-3 shadow-sm xl:self-start">
        <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{tr("Builder steps")}</p>
        <div className="grid gap-1 sm:grid-cols-3 xl:grid-cols-1">
          {STEPS.map((s, i) => { const n = issues.filter((x) => x.step === s.key).length; const active = step === s.key; return (
            <button key={s.key} type="button" aria-current={active ? "step" : undefined} onClick={() => setStep(s.key)}
              className={`grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border px-2.5 py-2.5 text-left text-sm transition-colors ${active ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-transparent hover:border-border hover:bg-muted/50"}`}>
              <span className={`inline-flex size-6 items-center justify-center rounded-full text-[11px] font-semibold ${active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{i + 1}</span>
              <span className="min-w-0"><span className="block truncate font-medium">{tx(s.label)}</span><span className={`block truncate text-[10px] ${active ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{tr(STEP_HELP[s.key] ?? "")}</span></span>
              {n > 0 && <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-destructive/10 text-destructive"}`} title={tr(`${n} issues`)}><TriangleAlert className="size-3" />{n}</span>}
            </button>); })}
        </div>
      </nav>

      <div className="min-w-0 space-y-4">
        <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">{tr("Workspace")}</h2>
              <p className="text-[11px] text-muted-foreground">{tr("Use the 3D view to inspect and the front view to edit zones and inside layout.")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {selectedZone && <span className="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">{tr("Selected zone")}: {tx(ZONES[selectedZone.kind])}</span>}
              {selectedPart && <span className="rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground">{tr("Selected part")}: {tx(selectedPart.name)}</span>}
              {!selectedZone && !selectedPart && <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">{tr("Click a zone or part to select it")}</span>}
            </div>
          </div>
          <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <div className="min-w-0 rounded-lg border border-border bg-background p-2">
              <div className="mb-2 px-1"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr("3D preview")}</h3></div>
              <CabinetStudio config={config} dims={dims} mount={mount} built={built} colors={p.colors} editable={editable} detail={p.detail} onDetail={p.onDetail} onConfig={p.onConfig} expert={expert} hideWarnings
                selectedId={part} onSelectedId={pickPart} bar={bar} onDims={p.onDims} history={p.history}
                open={openIds} onOpenAll={(on) => p.onOpen(on ? built.movers.map((m) => prefix + m.id) : [])} onToggle={toggle} />
            </div>
            <div className="min-w-0 rounded-lg border border-border bg-background p-3">
              <div className="mb-2"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr("Front view")}</h3><p className="mt-1 text-[11px] text-muted-foreground">{tr("This is the fastest way to adjust layout. Click a zone to edit it.")}</p></div>
              <FrontLayout config={config} dims={dims} mount={mount} editable={editable} zone={zone} part={part} onZone={pickZone} onPart={(id) => { setPart(id); setStep("inside"); }} onConfig={change} onDims={p.onDims} />
            </div>
          </div>
        </div>
      </div>

      <aside className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm xl:max-h-[1240px] xl:overflow-y-auto xl:self-start" aria-label={tr("Settings")}>
        <div className="mb-4 border-b border-border pb-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{tr("Step")} {stepIndex + 1} / {STEPS.length}</p>
          <h2 className="mt-1 text-lg font-semibold">{tx(activeStep.label)}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{tr(STEP_HELP[step] ?? "")}</p>
        </div>
        {panel()}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" disabled={stepIndex === 0} onClick={() => setStep(STEPS[Math.max(0, stepIndex - 1)]?.key ?? "shape")}><ChevronLeft className="size-4" />{tr("Back")}</Button>
          <Button type="button" variant={stepIndex === STEPS.length - 1 ? "outline" : "default"} disabled={stepIndex === STEPS.length - 1} onClick={() => setStep(STEPS[Math.min(STEPS.length - 1, stepIndex + 1)]?.key ?? "price")}>{tr("Next")}<ChevronRight className="size-4" /></Button>
        </div>
      </aside>
    </div>

    <div className={`rounded-xl border p-3 ${issues.length ? "border-destructive/30 bg-destructive/[0.03]" : "border-border bg-card"}`} role="status">
      <div className="mb-2 flex items-center gap-2">
        {issues.length === 0 ? <Check className="size-4 text-green-600" /> : <TriangleAlert className="size-4 text-destructive" />}
        <h3 className="text-sm font-semibold">{issues.length === 0 ? tr("No issues found") : tr("Things to check")}</h3>
        {issues.length > 0 && <span className="text-xs text-muted-foreground">({issues.length})</span>}
      </div>
      {issues.length === 0 ? <p className="text-sm text-muted-foreground">{tr("This cabinet setup looks consistent.")}</p> : <div className="space-y-1">{issues.map((x, i) => <div key={`${i}${x.text}`} className="flex flex-wrap items-center gap-2 rounded-md px-1 py-1 hover:bg-muted/40">
        <button type="button" className="flex min-w-0 flex-1 items-start gap-2 text-left text-sm text-foreground hover:underline" onClick={() => { setStep(x.step); if (x.zone) pickZone(x.zone); }}><span className="min-w-0">{tx(x.text)}</span></button>
        {x.fix && editable && <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => { if (x.fix) p.onConfig(x.fix); toast.success(tr("Fixed")); }}><Wand2 className="size-3.5" />{tr("Fix")}</Button>}
      </div>)}</div>}
    </div>
  </div>;
}
