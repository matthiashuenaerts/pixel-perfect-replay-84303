import { useMemo, useState } from "react";
import { ArrowDown, ArrowLeftRight, ArrowUp, Check, Copy, DoorOpen, EyeOff, ListPlus, Lock, LockOpen, Plus, Redo2, Save, SplitSquareVertical, Trash2, TriangleAlert, Undo2, Wand2 } from "lucide-react";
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

function Size({ label, value, min, max, disabled, onChange }: { label: string; value: number; min: number; max: number; disabled: boolean; onChange: (v: number) => void }) {
  return <label className="text-[11px] text-muted-foreground">{label}
    <Input type="number" aria-label={label} className="h-8 w-20 px-2 text-xs text-foreground" key={value} defaultValue={value} disabled={disabled}
      onBlur={(e) => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v) && v !== value) onChange(Math.max(min, Math.min(max, v))); else e.target.value = String(value); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); e.stopPropagation(); }} /></label>;
}
function LayoutGlyph({ seeds }: { seeds: Seed[] }) {
  const fixed = seeds.reduce((n, s) => n + Math.min(60, ((s.height ?? 0) / 720) * 100), 0), autos = seeds.filter((s) => !s.height).length, share = autos ? Math.max(8, (100 - fixed) / autos) : 0;
  const total = seeds.reduce((n, s) => n + (s.height ? Math.min(60, (s.height / 720) * 100) : share), 0) || 1; let y = 2;
  return <svg viewBox="0 0 34 44" className="h-11 w-9 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden>
    {seeds.map((s, i) => { const h = ((s.height ? Math.min(60, (s.height / 720) * 100) : share) / total) * 40, y0 = y; y += h; const n = s.hinges?.length ?? 0; return <g key={i}>
      <rect x="2" y={y0} width="30" height={h} {...(s.kind === "open" ? { strokeDasharray: "2 2" } : {})} {...(s.kind === "appliance" ? { fill: "currentColor", fillOpacity: 0.25 } : {})} />
      {s.kind === "doors" && n > 1 && <line x1="17" y1={y0} x2="17" y2={y0 + h} />}
      {s.kind === "doors" && s.hinges?.[0] === "top" && <polyline points={`2,${y0 + h} 17,${y0} 32,${y0 + h}`} strokeDasharray="2 2" strokeWidth="0.8" />}
      {s.kind === "doors" && s.look === "glass" && <line x1="6" y1={y0 + h - 4} x2="13" y2={y0 + 4} strokeWidth="0.8" />}
      {s.kind === "drawer" && <line x1="13" y1={y0 + Math.min(4, h / 2)} x2="21" y2={y0 + Math.min(4, h / 2)} strokeWidth="1.8" />}
    </g>; })}
  </svg>;
}
const tsv = (rows: (string | number)[][]) => rows.map((r) => r.join("\t")).join("\n");

/** The guided cabinet builder: steps, the 3D cabinet, a front view that is edited directly, and the settings of what is clicked. */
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
    setZone(id); if (step !== "layout") setStep("fronts");
    setPart(parts.find((x) => x.role === "front" && partTarget(config, x)?.zone === id)?.id ?? null);
  };
  const change = (next: CabinetConfig, select?: string) => { p.onConfig(next); if (select) setZone(select); };

  const bar = (sel: Part) => {
    const t = partTarget(config, sel), z = t?.zone ? config.zones.find((x) => x.id === t.zone) : undefined, door = z?.doors.find((d) => d.id === t?.door), mover = moverOf(built, sel.id);
    const B = ({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) => <button type="button" title={label} aria-label={label} onClick={onClick} className="inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded px-1.5 text-[11px] font-medium hover:bg-muted [&_svg]:size-3.5">{children}</button>;
    const gone = (next: CabinetConfig) => { setPart(null); p.onConfig(next); };
    return <div className="flex items-center gap-0.5 whitespace-nowrap rounded-md border border-border bg-background p-0.5 text-foreground shadow-md">
      {mover && <B label="Openen of sluiten" onClick={() => toggle(mover)}><DoorOpen /></B>}
      {editable && z && door && (door.hinge === "left" || door.hinge === "right") && <B label="Draairichting wisselen" onClick={() => p.onConfig({ ...config, zones: config.zones.map((o) => (o.id === z.id ? { ...o, doors: o.doors.map((d) => (d.id === door.id ? { ...d, hinge: d.hinge === "left" ? "right" as const : "left" as const } : d)) } : o)) })}><ArrowLeftRight /></B>}
      {editable && z && <B label={z.kind === "doors" ? "Deur erbij" : "In twee splitsen"} onClick={() => p.onConfig(splitZone(config, z.id))}><SplitSquareVertical /></B>}
      {editable && z && <B label="Vlak dupliceren" onClick={() => p.onConfig(duplicateZone(config, z.id))}><Copy /></B>}
      {editable && z && (["doors", "drawer", "open"] as const).filter((kind) => kind !== z.kind).map((kind) => <B key={kind} label={`Vervang door ${ZONES[kind].toLowerCase()}`} onClick={() => gone(setZoneKind(config, z.id, kind))}>{ZONES[kind]}</B>)}
      {editable && z && <B label={door && z.doors.length > 1 ? "Deur verwijderen" : "Vlak verwijderen"} onClick={() => gone(door && z.doors.length > 1 ? { ...config, zones: config.zones.map((o) => (o.id === z.id ? { ...o, doors: o.doors.filter((d) => d.id !== door.id) } : o)) } : removeZone(config, z.id))}><Trash2 /></B>}
      {editable && !z && sel.id.startsWith("shelf-") && <B label="Legplank kopiëren" onClick={() => { const s = config.interior.shelves.find((x) => `shelf-${x.id}` === sel.id); if (s && config.interior.shelves.length < 30) p.onConfig({ ...config, interior: { ...config.interior, shelves: [...config.interior.shelves, { ...s, id: nid(), y: s.y + 120 }] } }); }}><Copy /></B>}
      {editable && !z && <B label={sel.id.startsWith("shelf-") || sel.id.startsWith("div-") || sel.id.startsWith("own-") ? "Verwijderen" : "Verbergen"} onClick={() => gone(removePart(config, sel.id))}>{sel.id.startsWith("shelf-") || sel.id.startsWith("div-") || sel.id.startsWith("own-") ? <Trash2 /> : <EyeOff />}</B>}
      <span className="px-1 text-[10px] text-muted-foreground">{sel.name}</span>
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
    toast.success(`Overgenomen van ${other.name}`);
  };

  const panel = () => {
    if (step === "layout") return <div className="space-y-3">
      <div><h3 className="pb-1.5 text-xs font-semibold">Kies een indeling</h3>
        <div className="grid grid-cols-4 gap-1">{LAYOUTS.map((l) => <button key={l.key} type="button" disabled={!editable} title={l.name} onClick={() => { setZone(null); setPart(null); p.onConfig(applyLayout(config, l.key, dims, mount)); }}
          className="flex min-w-0 flex-col items-center gap-0.5 rounded-md border border-border px-1 py-1.5 text-center text-[10px] leading-tight text-muted-foreground hover:border-primary hover:text-foreground disabled:opacity-50"><LayoutGlyph seeds={l.seeds} /><span className="line-clamp-2 w-full">{l.name}</span></button>)}</div>
      </div>
      <div className="space-y-1"><h3 className="text-xs font-semibold">Vlakken van boven naar onder</h3>
        {rows.map((r, i) => <div key={r.id} className={`grid grid-cols-[1rem_minmax(0,1fr)_4.2rem_repeat(5,1.5rem)] items-center gap-1 rounded-md border p-1 text-xs ${zone === r.id ? "border-primary bg-primary/5" : "border-border"}`} onClick={() => setZone(r.id)}>
          <span className="text-center text-muted-foreground">{i + 1}</span>
          <select aria-label={`Soort vlak ${i + 1}`} className="h-7 min-w-0 rounded-md border border-input bg-background px-1 text-xs" value={r.zone.kind} disabled={!editable} onChange={(e) => p.onConfig(setZoneKind(config, r.id, e.target.value as Zone["kind"]))}>{Object.entries(ZONES).map(([k, text]) => <option key={k} value={k}>{text}</option>)}</select>
          <Input type="number" aria-label={`Hoogte vlak ${i + 1}`} title={r.zone.height ? "Vaste hoogte" : "Automatische hoogte; typ een maat om ze vast te zetten"} className={`h-7 px-1.5 text-xs ${r.zone.height ? "" : "text-muted-foreground"}`} key={`${r.id}-${Math.round(r.h)}`} defaultValue={Math.round(r.h)} disabled={!editable}
            onBlur={(e) => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v) && v > 0 && v !== Math.round(r.h)) p.onConfig(fitDrawers({ ...config, zones: config.zones.map((z) => (z.id === r.id ? { ...z, height: Math.min(3000, v) } : z)) }, dims, mount)); else e.target.value = String(Math.round(r.h)); }}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); e.stopPropagation(); }} />
          {([
            [r.zone.height ? "Hoogte vrijgeven" : "Hoogte vastzetten", r.zone.height ? <Lock key="i" /> : <LockOpen key="i" />, () => p.onConfig(lockZone(config, r.id, !r.zone.height, dims, mount)), false],
            ["Omhoog", <ArrowUp key="i" />, () => p.onConfig(moveZone(config, i, i - 1)), i === 0], ["Omlaag", <ArrowDown key="i" />, () => p.onConfig(moveZone(config, i, i + 1)), i === rows.length - 1],
            ["Dupliceren", <Copy key="i" />, () => p.onConfig(duplicateZone(config, r.id)), config.zones.length >= 16], ["Verwijderen", <Trash2 key="i" />, () => { setZone(null); p.onConfig(removeZone(config, r.id)); }, false],
          ] as [string, React.ReactNode, () => void, boolean][]).map(([label, icon, run, off]) => <button key={label} type="button" title={label} aria-label={`${label} vlak ${i + 1}`} disabled={!editable || off} onClick={(e) => { e.stopPropagation(); run(); }} className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 [&_svg]:size-3.5">{icon}</button>)}
        </div>)}
        {!rows.length && <p className="text-xs text-muted-foreground">Nog geen vlakken: kies hierboven een indeling.</p>}
        <div className="grid grid-cols-2 gap-1 pt-1">
          <Button type="button" size="sm" variant="outline" className="h-7 px-1 text-xs" disabled={!editable} onClick={() => p.onConfig(equalZones(config))}>Gelijk verdelen</Button>
          <Button type="button" size="sm" variant="outline" className="h-7 px-1 text-xs" disabled={!editable} onClick={() => p.onConfig(fitDrawers(config, dims, mount, true))}>Ladehoogtes passend</Button>
        </div>
        <p className="text-[11px] text-muted-foreground">Een vlak met een slotje houdt zijn hoogte; de andere vangen een hogere of lagere kast op. In de tekening sleep je de lijnen en de vlakken zelf.</p>
      </div>
    </div>;
    if (step === "finish") return <div>
      <h3 className="pb-1.5 text-xs font-semibold">Stijl in één klik</h3>
      <div className="grid grid-cols-2 gap-1 pb-3">{STYLES.map((s) => <button key={s.key} type="button" disabled={!editable} onClick={() => { p.onConfig(applyStyle(config, s.key)); toast.success(`Stijl "${s.name}" toegepast`); }} className="rounded-md border border-border p-2 text-left hover:border-primary disabled:opacity-50"><span className="block text-xs font-medium">{s.name}</span><span className="block text-[11px] leading-snug text-muted-foreground">{s.note}</span></button>)}</div>
      {configurator("finish")}
    </div>;
    if (step === "price") return <div className="space-y-3">
      {p.price && <div className="space-y-1 rounded-md border border-border p-2 text-xs">
        <div className="flex justify-between"><span className="text-muted-foreground">Beslag (gekoppelde artikelen)</span><span>€ {hardware?.toFixed(2)}</span></div>
        <div className="flex justify-between"><span className="text-muted-foreground">Kostprijs volgens kostenstructuur</span><span>{p.price.cost}</span></div>
        <div className="flex justify-between text-sm font-medium"><span>Verkoopprijs</span><span>{p.price.sales}</span></div>
        {p.onHardwareToCosts && <Button type="button" size="sm" variant="outline" className="mt-1 h-7 w-full text-xs" onClick={p.onHardwareToCosts}><ListPlus />Beslaglijst naar kostprijs</Button>}
        <p className="text-[11px] text-muted-foreground">De verkoopprijs rekent met de kostenstructuur onderaan de pagina. Neem de beslaglijst over zodat elk artikel meetelt.</p>
      </div>}
      {configurator("price")}
      <div className="border-t border-border pt-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pb-1"><h3 className="text-xs font-semibold">Zaaglijst ({cuts.reduce((n, c) => n + c.qty, 0)} panelen)</h3>
          <Button type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => { void navigator.clipboard.writeText(tsv([["Onderdeel", "Lengte", "Breedte", "Dikte", "Aantal", "Kantenband m"], ...cuts.map((c) => [c.name, c.length, c.width, c.thickness, c.qty, c.edge])])).then(() => toast.success("Zaaglijst gekopieerd; plak ze in Excel.")); }}><Copy />Kopieer</Button></div>
        <div className="max-h-64 overflow-y-auto">{cuts.map((c) => <div key={`${c.name}${c.role}${c.length}${c.width}${c.thickness}`} className="grid grid-cols-[minmax(0,1fr)_auto_1.6rem] gap-2 border-t border-border/60 py-1 text-[11px]"><span className="min-w-0 truncate">{c.name}</span><span className="font-mono text-muted-foreground">{c.length} × {c.width} × {c.thickness}</span><span className="text-right font-mono">{c.qty}×</span></div>)}</div>
        <p className="pt-1 text-[11px] text-muted-foreground">Plaat {cuts.reduce((n, c) => n + c.area, 0).toFixed(2)} m² · kantenband {cuts.reduce((n, c) => n + c.edge, 0).toFixed(1)} m (fronten rondom, korpus en planken op de voorkant). Maten zonder kantenbandaftrek.</p>
      </div>
    </div>;
    return <div>
      {configurator(step)}
      {step === "shape" && editable && <div className="space-y-3 border-t border-border pt-3">
        {p.others.length > 0 && <div className="space-y-1"><h3 className="text-xs font-semibold">Kopieer instellingen van een andere kast</h3>
          <select aria-label="Andere kast" className="h-8 w-full rounded-md border border-input bg-background px-1.5 text-xs" value={source} onChange={(e) => setSource(e.target.value)}><option value="">Kies een kast…</option>{p.others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
          <div className="grid grid-cols-4 gap-1">{([["build", "Opbouw"], ["layout", "Indeling"], ["hardware", "Beslag"], ["finish", "Afwerking"]] as const).map(([k, text]) => <Button key={k} type="button" size="sm" variant="outline" className="h-7 px-1 text-xs" disabled={!from} onClick={() => copy(k)}>{text}</Button>)}</div>
        </div>}
        {p.onVariants && <div className="space-y-1"><h3 className="text-xs font-semibold">Maak maatvarianten</h3>
          <div className="grid grid-cols-3 gap-2">
            <Size label="Breedte van" value={range.from} min={100} max={3000} disabled={false} onChange={(v) => setRange((r) => ({ ...r, from: v }))} />
            <Size label="tot" value={range.to} min={100} max={3000} disabled={false} onChange={(v) => setRange((r) => ({ ...r, to: v }))} />
            <Size label="per" value={range.step} min={10} max={1000} disabled={false} onChange={(v) => setRange((r) => ({ ...r, step: v }))} />
          </div>
          <p className="text-[11px] text-muted-foreground">{widths.length ? `Nieuwe artikelen: ${widths.join(", ")} mm breed, met dezelfde opbouw en kostenstructuur.` : "Geen nieuwe breedtes in dit bereik."}{p.dirty ? " Bewaar eerst je wijzigingen." : ""}</p>
          <Button type="button" size="sm" variant="outline" className="h-7 w-full text-xs" disabled={!widths.length || p.dirty || making} onClick={() => { setMaking(true); void p.onVariants?.(widths).finally(() => setMaking(false)); }}><Plus />{making ? "Bezig…" : `Maak ${widths.length} varianten`}</Button>
        </div>}
      </div>}
    </div>;
  };

  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-end gap-x-3 gap-y-2 rounded-md border border-border bg-muted/40 p-2">
      <label className="min-w-40 flex-1 text-[11px] text-muted-foreground">Naam<Input aria-label="Naam van de kast" className="h-8 px-2 text-sm text-foreground" value={p.name} disabled={!editable} onChange={(e) => p.onName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></label>
      <Size label="Breedte" value={dims.w} min={LIMITS.w[0]} max={LIMITS.w[1]} disabled={!editable} onChange={(w) => p.onDims({ w })} />
      <Size label="Hoogte" value={dims.h} min={LIMITS.h[0]} max={LIMITS.h[1]} disabled={!editable} onChange={(h) => p.onDims({ h })} />
      <Size label="Diepte" value={dims.d} min={LIMITS.d[0]} max={LIMITS.d[1]} disabled={!editable} onChange={(d) => p.onDims({ d })} />
      <div className="flex items-center gap-1">
        <Button type="button" size="icon" variant="outline" className="size-8" title="Ongedaan maken (Ctrl+Z)" aria-label="Ongedaan maken" disabled={!p.history.canUndo} onClick={p.history.undo}><Undo2 /></Button>
        <Button type="button" size="icon" variant="outline" className="size-8" title="Opnieuw (Ctrl+Y)" aria-label="Opnieuw" disabled={!p.history.canRedo} onClick={p.history.redo}><Redo2 /></Button>
      </div>
      <div className="flex rounded-md bg-muted p-1" role="group" aria-label="Weergave van de instellingen">
        {([[false, "Eenvoudig"], [true, "Expert"]] as const).map(([v, text]) => <button key={text} type="button" aria-pressed={expert === v} className={`rounded px-2 py-1 text-xs font-medium ${expert === v ? "bg-background shadow-xs" : "text-muted-foreground"}`} onClick={() => setExpert(v)}>{text}</button>)}
      </div>
      <button type="button" className="ml-auto rounded-md px-2 py-1 text-right hover:bg-muted" onClick={() => setStep("price")} title="Naar prijs en lijsten">
        <span className="block text-[11px] text-muted-foreground">{parts.filter((x) => !x.id.startsWith("cx-")).length} onderdelen · {lines.length} beslagregels{hardware ? ` · beslag € ${hardware.toFixed(2)}` : ""}</span>
        {p.price && <span className="block font-display text-lg leading-tight">{p.price.sales}</span>}
      </button>
      {p.onSave && <Button type="button" size="sm" onClick={p.onSave} disabled={p.busy || !p.dirty} title="Bewaren (Ctrl+S)">{p.dirty ? <Save /> : <Check />}{p.dirty ? "Bewaren" : "Bewaard"}</Button>}
    </div>

    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[168px_minmax(0,1fr)_380px]">
      <nav aria-label="Stappen" className="flex flex-wrap gap-1 lg:col-span-2 xl:col-span-1 xl:flex-col xl:flex-nowrap">
        {STEPS.map((s, i) => { const n = issues.filter((x) => x.step === s.key).length; return (
          <button key={s.key} type="button" aria-current={step === s.key ? "step" : undefined} onClick={() => setStep(s.key)}
            className={`grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-1.5 rounded-md border px-2 py-1.5 text-left text-xs ${step === s.key ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}>
            <span className={`inline-flex size-5 items-center justify-center rounded-full text-[10px] font-semibold ${step === s.key ? "bg-primary-foreground text-primary" : "bg-muted text-muted-foreground"}`}>{i + 1}</span>
            <span className="min-w-0 truncate font-medium">{s.label}</span>
            {n > 0 && <span className="inline-flex items-center gap-0.5 rounded-full bg-destructive px-1.5 text-[10px] font-semibold text-destructive-foreground" title={`${n} aandachtspunten`}><TriangleAlert className="size-2.5" />{n}</span>}
          </button>); })}
      </nav>

      <div className="min-w-0 space-y-3">
        <CabinetStudio config={config} dims={dims} mount={mount} built={built} colors={p.colors} editable={editable} detail={p.detail} onDetail={p.onDetail} onConfig={p.onConfig} expert={expert} hideWarnings
          selectedId={part} onSelectedId={pickPart} bar={bar} onDims={p.onDims} history={p.history}
          open={openIds} onOpenAll={(on) => p.onOpen(on ? built.movers.map((m) => prefix + m.id) : [])} onToggle={toggle} />
        <FrontLayout config={config} dims={dims} mount={mount} editable={editable} zone={zone} part={part} onZone={pickZone} onPart={(id) => { setPart(id); setStep("inside"); }} onConfig={change} onDims={p.onDims} />
      </div>

      <aside className="min-w-0 rounded-md border border-border p-3 xl:max-h-[1180px] xl:overflow-y-auto" aria-label="Instellingen">
        <h2 className="pb-2 font-display text-base">{STEPS.find((s) => s.key === step)?.label}</h2>
        {panel()}
        <div className="mt-3 grid grid-cols-2 gap-1 border-t border-border pt-3">
          <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" disabled={step === STEPS[0].key} onClick={() => setStep(STEPS[Math.max(0, STEPS.findIndex((s) => s.key === step) - 1)]?.key ?? "shape")}>Vorige stap</Button>
          <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={step === "price"} onClick={() => setStep(STEPS[Math.min(STEPS.length - 1, STEPS.findIndex((s) => s.key === step) + 1)]?.key ?? "price")}>Volgende stap</Button>
        </div>
      </aside>
    </div>

    <div className={`rounded-md border p-2 ${issues.length ? "border-destructive/40" : "border-border"}`} role="status">
      {issues.length === 0 ? <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Check className="size-3.5" />Geen aandachtspunten: deze opbouw is consistent.</p> : issues.map((x, i) => <div key={`${i}${x.text}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5">
        <button type="button" className="flex min-w-0 gap-1.5 text-left text-xs text-destructive hover:underline" onClick={() => { setStep(x.step); if (x.zone) pickZone(x.zone); }}><TriangleAlert className="mt-0.5 size-3.5 shrink-0" /><span className="min-w-0">{x.text}</span></button>
        {x.fix && editable && <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => { if (x.fix) p.onConfig(x.fix); toast.success("Opgelost"); }}><Wand2 />Los op</Button>}
      </div>)}
    </div>
  </div>;
}
