import { lazy, Suspense, useMemo, useRef, useState } from "react";
import { Box, Copy, DoorClosed, DoorOpen, Eye, EyeOff, Focus, Maximize2, MousePointer2, Move3d, Redo2, RotateCw, Ruler, Scissors, Trash2, TriangleAlert, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { OWN_ROLES, type Built, type CabinetConfig, type Mount, type Part, type Role } from "@/lib/planner/cabinet";
import { ALIGNS, addDivider, addOwnPart, addShelf, alignPart, copyPart, editPart, flatParts, hiddenParts, interiorBase, moverOf, removePart, resetPart, showPart, snapFaces, type PartPatch, type V3 } from "@/lib/planner/cabinet-edit";
import type { Measure, Tool, ViewName } from "./CabinetPreview";

const CabinetPreview = lazy(() => import("./CabinetPreview"));

const TOOLS: { key: Tool; label: string; hint: string; icon: typeof Box; edit: boolean; hot: string }[] = [
  { key: "select", label: "Selecteren", hint: "Klik op een onderdeel om het te kiezen; dubbelklik op een deur of lade om ze te openen.", icon: MousePointer2, edit: false, hot: "v" },
  { key: "move", label: "Verplaatsen", hint: "Kies een onderdeel en sleep de pijlen. Legplanken en tussenschotten nemen hun dragers en verbindingen mee.", icon: Move3d, edit: true, hot: "m" },
  { key: "size", label: "Maat", hint: "Kies een paneel en sleep de blokjes om het breder, hoger of dieper te maken.", icon: Maximize2, edit: true, hot: "s" },
  { key: "rotate", label: "Draaien", hint: "Kies een onderdeel en sleep de ring; het draait per 15°.", icon: RotateCw, edit: true, hot: "r" },
  { key: "measure", label: "Meten", hint: "Klik twee punten aan. Hoeken en middens van panelen worden gevangen.", icon: Ruler, edit: false, hot: "l" },
];
const VIEWS: [ViewName, string][] = [["iso", "3D"], ["front", "Voor"], ["left", "Links"], ["right", "Rechts"], ["top", "Boven"], ["back", "Achter"]];
const deg = (r: number) => Math.round((r * 180) / Math.PI);

function Field({ label, value, onChange, disabled, min = -5000, max = 5000 }: { label: string; value: number; onChange: (v: number) => void; disabled: boolean; min?: number; max?: number }) {
  return <label className="min-w-0 text-[11px] text-muted-foreground">{label}
    <Input type="number" aria-label={label} className="h-8 px-2 text-xs text-foreground" key={value} defaultValue={Math.round(value * 10) / 10} disabled={disabled}
      onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && Math.abs(v - value) > 0.04) onChange(Math.max(min, Math.min(max, v))); else e.target.value = String(Math.round(value * 10) / 10); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); e.stopPropagation(); }} /></label>;
}
const Toggle = ({ on, onClick, children, label, disabled = false }: { on: boolean; onClick: () => void; children: React.ReactNode; label: string; disabled?: boolean }) =>
  <button type="button" title={label} aria-label={label} aria-pressed={on} disabled={disabled} onClick={onClick} className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-medium disabled:opacity-40 [&_svg]:size-3.5 ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted"}`}>{children}</button>;

/** The 3D workbench of the library cabinet builder: tools, views, cut, measuring and per-part editing. */
export function CabinetStudio({ config, dims, mount, built, colors, editable, open, onToggle, onOpenAll, detail, onDetail, onConfig, selectedId, onSelectedId, bar, onDims, history, expert = true, hideWarnings = false }: {
  config: CabinetConfig; dims: { w: number; h: number; d: number }; mount: Mount; built: Built; colors: Partial<Record<Role, string>>; editable: boolean;
  /** Opened door and drawer ids. */ open: string[]; onToggle: (id: string) => void; onOpenAll: (on: boolean) => void;
  detail: boolean; onDetail: (on: boolean) => void; onConfig: (next: CabinetConfig) => void;
  /** Selection kept by the parent (the guided builder); without it the workbench keeps its own. */
  selectedId?: string | null; onSelectedId?: (id: string | null) => void;
  /** Quick actions shown at the selected part. */
  bar?: (part: Part) => React.ReactNode;
  onDims?: (patch: { w?: number; h?: number; d?: number }) => void;
  /** Undo and redo kept by the parent, covering every setting. */
  history?: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  /** False leaves out the parts list, exact fields and drag settings. */
  expert?: boolean; hideWarnings?: boolean;
}) {
  const [tool, setTool] = useState<Tool>("select"), [ownSelected, setOwnSelected] = useState<string | null>(null), [hover, setHover] = useState<string | null>(null);
  const selected = selectedId !== undefined ? selectedId : ownSelected, setSelected = (id: string | null) => { setOwnSelected(id); onSelectedId?.(id); };
  const [xray, setXray] = useState(false), [explode, setExplode] = useState(0), [step, setStep] = useState(5), [magnet, setMagnet] = useState(true);
  const [cut, setCut] = useState<{ axis: "x" | "y" | "z" | null; at: number }>({ axis: null, at: 0.5 }), [view, setView] = useState<{ name: ViewName; n: number }>({ name: "iso", n: 0 });
  const [ortho, setOrtho] = useState(false), [showDims, setShowDims] = useState(!!onDims), [focus, setFocus] = useState(false), [measures, setMeasures] = useState<Measure[]>([]), [filter, setFilter] = useState("");
  const undo = useRef<CabinetConfig[]>([]), redo = useRef<CabinetConfig[]>([]), [, bump] = useState(0);
  const parts = useMemo(() => flatParts(built), [built]), part = selected ? parts.find((p) => p.id === selected) : undefined;
  const editing = tool === "move" || tool === "size" || tool === "rotate", hidden = hiddenParts(config), base = interiorBase(config, dims, mount);
  const change = (next: CabinetConfig | null | undefined, message?: string) => {
    if (!next) { toast.error("Het maximum aantal is bereikt."); return; }
    if (next === config) return;
    if (!history) { undo.current = [...undo.current.slice(-49), config]; redo.current = []; bump((n) => n + 1); }
    onConfig(next); if (message) toast.success(message);
  };
  const back = () => { if (history) { history.undo(); return; } const prev = undo.current.pop(); if (!prev) return; redo.current.push(config); bump((n) => n + 1); onConfig(prev); };
  const again = () => { if (history) { history.redo(); return; } const next = redo.current.pop(); if (!next) return; undo.current.push(config); bump((n) => n + 1); onConfig(next); };
  const patch = (target: Part, p: PartPatch, snap = false) => {
    let next = p;
    if (p.pos && snap && magnet) { const moved = [0, 1, 2].map((i) => Math.abs((p.pos?.[i] ?? 0) - (target.pos[i] ?? 0)) > 0.05) as [boolean, boolean, boolean]; next = { ...p, pos: snapFaces(target, p.pos, parts, moved) }; }
    change(editPart(config, target, next, dims, mount));
  };
  const added = (res: { config: CabinetConfig; id: string } | null) => { change(res?.config ?? null); if (res) { setSelected(res.id); setTool("move"); } };
  const iw = Math.max(50, base.x1 - base.x0), ih = Math.max(50, base.topY - base.bottomY), depth = Math.max(50, dims.d - base.z0 - 20), mid: V3 = [dims.w / 2, base.bottomY + ih / 2, base.z0 + depth / 2];
  const NEW: { label: string; role: keyof typeof OWN_ROLES; size: V3 }[] = [
    { label: "Liggend paneel", role: "interior", size: [iw, config.construction.shelf, depth] }, { label: "Staand paneel", role: "interior", size: [config.construction.side, ih, depth] },
    { label: "Lat / traverse", role: "interior", size: [iw, 80, 18] }, { label: "Passtuk voor", role: "front", size: [50, dims.h - base.bottomY + (config.construction.bottomPanel ? config.construction.bottom : 0), config.construction.front] },
  ];
  const remove = (id: string) => { change(removePart(config, id)); setSelected(null); };
  const pick = (t: Tool) => { setTool(t); if (t !== "select" && t !== "measure") setExplode(0); };
  const nudge = (i: 0 | 1 | 2, by: number) => { if (!part || !editable) return; const pos: V3 = [...part.pos]; pos[i] += by; patch(part, { pos }); };
  const keys = (e: React.KeyboardEvent) => {
    const k = e.key.toLowerCase(), big = e.shiftKey ? 10 : 1;
    if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); if (e.shiftKey) again(); else back(); return; }
    if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); again(); return; }
    if ((e.ctrlKey || e.metaKey) && k === "d") { e.preventDefault(); if (part && editable) added(copyPart(config, part)); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const found = TOOLS.find((t) => t.hot === k);
    if (found && (editable || !found.edit)) { pick(found.key); return; }
    if (k === "escape") { if (tool !== "select") setTool("select"); else setSelected(null); }
    else if ((k === "delete" || k === "backspace") && part && editable) remove(part.id);
    else if (k === "h" && part && editable) remove(part.id);
    else if (k === "x") setXray((v) => !v);
    else if (k === "f") setView((v) => ({ name: "iso", n: v.n + 1 }));
    else if (k === "arrowleft") { e.preventDefault(); nudge(0, -big); } else if (k === "arrowright") { e.preventDefault(); nudge(0, big); }
    else if (k === "arrowup") { e.preventDefault(); nudge(1, big); } else if (k === "arrowdown") { e.preventDefault(); nudge(1, -big); }
    else if (k === "pageup") { e.preventDefault(); nudge(2, big); } else if (k === "pagedown") { e.preventDefault(); nudge(2, -big); }
  };
  const info = TOOLS.find((t) => t.key === tool), carrier = part ? moverOf(built, part.id) : null, override = part ? config.partOverrides[part.id] : undefined, own = !!part?.id.startsWith("own-");
  const needle = filter.trim().toLowerCase(), listed = parts.filter((p) => !p.id.startsWith("cx-") && (!needle || p.name.toLowerCase().includes(needle))).slice(0, 200);
  const openIds = editing ? [] : open;

  return <div className="min-w-0 space-y-3 outline-hidden" tabIndex={0} onKeyDown={keys} aria-label="3D-werkbank">
    <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Gereedschap">
      {TOOLS.map((t) => <Toggle key={t.key} on={tool === t.key} disabled={t.edit && !editable} label={`${t.label} (${t.hot.toUpperCase()})`} onClick={() => pick(t.key)}><t.icon />{t.label}</Toggle>)}
      <span className="mx-1 h-6 w-px bg-border" />
      <Toggle on={tool === "shelf"} disabled={!editable} label="Legplank plaatsen: klik in de kast op de gewenste hoogte" onClick={() => pick(tool === "shelf" ? "select" : "shelf")}>+ Legplank</Toggle>
      <Toggle on={tool === "divider"} disabled={!editable} label="Tussenschot plaatsen: klik in de kast op de gewenste plaats" onClick={() => pick(tool === "divider" ? "select" : "divider")}>+ Tussenschot</Toggle>
      {NEW.map((n) => <Button key={n.label} type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={!editable} onClick={() => added(addOwnPart(config, { name: n.label, role: n.role, size: n.size, pos: n.role === "front" ? [25, dims.h - n.size[1] / 2, dims.d + n.size[2] / 2] : mid }))}>+ {n.label}</Button>)}
      <span className="mx-1 h-6 w-px bg-border" />
      <Button type="button" size="icon" variant="outline" className="size-8" title="Ongedaan maken (Ctrl+Z)" aria-label="Ongedaan maken" disabled={history ? !history.canUndo : !undo.current.length} onClick={back}><Undo2 /></Button>
      <Button type="button" size="icon" variant="outline" className="size-8" title="Opnieuw (Ctrl+Y)" aria-label="Opnieuw" disabled={history ? !history.canRedo : !redo.current.length} onClick={again}><Redo2 /></Button>
    </div>
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="flex rounded-md bg-muted p-1" role="group" aria-label="Aanzicht">
        {VIEWS.map(([name, text]) => <button key={name} type="button" className={`rounded px-2 py-1 text-xs font-medium ${view.name === name ? "bg-background shadow-xs" : "text-muted-foreground"}`} onClick={() => setView((v) => ({ name, n: v.n + 1 }))}>{text}</button>)}
      </div>
      <Toggle on={ortho} label="Zonder perspectief (parallel)" onClick={() => setOrtho((v) => !v)}>Parallel</Toggle>
      <Toggle on={xray} label="Doorzicht (X)" onClick={() => setXray((v) => !v)}>Doorzicht</Toggle>
      <Toggle on={detail} label="Verbindingen en poten tonen" onClick={() => onDetail(!detail)}>Verbindingen</Toggle>
      <Toggle on={showDims} label="Hoofdmaten tonen" onClick={() => setShowDims((v) => !v)}><Ruler />Maten</Toggle>
      <Toggle on={focus} label="Alleen het gekozen onderdeel massief tonen" onClick={() => setFocus((v) => !v)}><Focus />Isoleren</Toggle>
      <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" onClick={() => onOpenAll(true)}><DoorOpen /> Alles open</Button>
      <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" onClick={() => onOpenAll(false)}><DoorClosed /> Alles dicht</Button>
    </div>
    <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
      <label className="flex items-center gap-2 text-xs">Uit elkaar<Slider aria-label="Onderdelen uit elkaar" min={0} max={1} step={0.05} value={[explode]} disabled={editing} onValueChange={([v]) => setExplode(v ?? 0)} /></label>
      <div className="flex items-center gap-1.5 text-xs"><Scissors className="size-3.5 shrink-0" />
        <div className="flex rounded-md bg-muted p-0.5" role="group" aria-label="Doorsnede">
          {([[null, "Uit"], ["x", "Breedte"], ["y", "Hoogte"], ["z", "Diepte"]] as const).map(([axis, text]) => <button key={text} type="button" aria-pressed={cut.axis === axis} className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${cut.axis === axis ? "bg-background shadow-xs" : "text-muted-foreground"}`} onClick={() => setCut((c) => ({ ...c, axis }))}>{text}</button>)}
        </div>
        <Slider aria-label="Plaats van de doorsnede" min={0.02} max={1} step={0.01} value={[cut.at]} disabled={!cut.axis} onValueChange={([v]) => setCut((c) => ({ ...c, at: v ?? 0.5 }))} />
      </div>
      {editable && expert && <div className="flex flex-wrap items-center gap-1.5 text-xs sm:col-span-2">Stap bij slepen
        {[1, 5, 10, 32].map((n) => <button key={n} type="button" aria-pressed={step === n} className={`rounded border px-1.5 py-0.5 text-[11px] ${step === n ? "border-primary bg-primary text-primary-foreground" : "border-border"}`} onClick={() => setStep(n)}>{n} mm</button>)}
        <label className="ml-2 flex items-center gap-1.5"><input type="checkbox" checked={magnet} onChange={(e) => setMagnet(e.target.checked)} />Magnetisch tegen andere panelen</label>
        {measures.length > 0 && <Button type="button" size="sm" variant="ghost" className="ml-auto h-7 px-2 text-xs" onClick={() => setMeasures([])}>Metingen wissen ({measures.length})</Button>}
      </div>}
    </div>

    <div className="relative h-[420px] overflow-hidden rounded-md border border-border lg:h-[560px]">
      <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">3D-weergave laden…</p>}>
        <CabinetPreview built={built} dims={dims} colors={colors} xray={xray} explode={editing ? 0 : explode} onHover={setHover} open={openIds} onToggle={onToggle}
          tool={tool} selected={selected} onSelect={setSelected} step={step} cut={cut} view={view} ortho={ortho} showDims={showDims} focus={focus} measures={measures}
          onMeasure={(m) => setMeasures((all) => [...all.slice(-19), m])} {...(onDims && editable ? { onDims } : {})} {...(bar && part ? { bar: bar(part) } : {})}
          onPart={(id, p) => { const target = parts.find((x) => x.id === id); if (target && editable) patch(target, p, true); }}
          onPlace={(kind, point) => { if (!editable) return; change(kind === "shelf" ? addShelf(config, point[1], dims, mount) : addDivider(config, point[0], dims, mount), kind === "shelf" ? "Legplank geplaatst" : "Tussenschot geplaatst"); }} />
      </Suspense>
      <p className="pointer-events-none absolute left-2 top-2 max-w-[calc(100%-1rem)] rounded bg-background/85 px-2 py-1 text-xs">{hover ?? `${dims.w} × ${dims.h} × ${dims.d} mm · ${info?.hint ?? (tool === "shelf" ? "Klik in de kast op de hoogte van de nieuwe legplank." : "Klik in de kast op de plaats van het nieuwe tussenschot.")}`}</p>
      {xray && <p className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-3 rounded bg-background/85 px-2 py-1 text-[11px]"><span><i className="mr-1 inline-block size-2 rounded-full" style={{ background: "#e07b1a" }} />hout (deuvel, lamello, domino)</span><span><i className="mr-1 inline-block size-2 rounded-full" style={{ background: "#2563eb" }} />metaal (excenter, schroef, scharnier)</span><span><i className="mr-1 inline-block size-2 rounded-full" style={{ background: "#7c3aed" }} />kunststof (Clamex, poten)</span></p>}
    </div>
    {!hideWarnings && built.warnings.length > 0 && <div className="rounded-md border border-destructive/40 p-2">{built.warnings.map((n) => <p key={n} className="flex gap-1 text-xs text-destructive"><TriangleAlert className="mt-0.5 size-3 shrink-0" />{n}</p>)}</div>}

    {expert && <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="min-w-0 rounded-md border border-border p-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pb-1.5"><p className="text-xs font-medium">Onderdelen ({parts.filter((p) => !p.id.startsWith("cx-")).length})</p><Input aria-label="Onderdeel zoeken" placeholder="Zoeken" className="h-7 w-32 px-2 text-xs" value={filter} onChange={(e) => setFilter(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></div>
        <div className="max-h-56 overflow-y-auto">
          {listed.map((p) => <div key={p.id} className={`grid grid-cols-[minmax(0,1fr)_auto_1.5rem] items-center gap-1 rounded px-1.5 text-xs ${p.id === selected ? "bg-primary/10" : "hover:bg-muted"}`}>
            <button type="button" className="min-w-0 truncate py-1 text-left" onClick={() => setSelected(p.id)}>{p.name}{config.partOverrides[p.id] && <span className="ml-1 text-[10px] text-primary">aangepast</span>}</button>
            <span className="font-mono text-[10px] text-muted-foreground">{p.size.map((v) => Math.round(v)).join("×")}</span>
            <button type="button" title="Verbergen" aria-label={`${p.name} verbergen`} disabled={!editable} className="text-muted-foreground hover:text-foreground disabled:opacity-30" onClick={() => remove(p.id)}><EyeOff className="size-3.5" /></button>
          </div>)}
        </div>
        {hidden.length > 0 && <div className="mt-2 border-t border-border pt-2">
          <p className="pb-1 text-[11px] font-medium text-muted-foreground">Verborgen ({hidden.length})</p>
          <div className="flex flex-wrap gap-1">{hidden.map((id) => <Button key={id} type="button" size="sm" variant="outline" className="h-6 px-1.5 text-[11px]" disabled={!editable} onClick={() => change(showPart(config, id))}><Eye />{id}</Button>)}</div>
        </div>}
      </div>

      <div className="min-w-0 rounded-md border border-border p-2">
        {!part ? <p className="text-xs text-muted-foreground">Kies een onderdeel in de 3D-weergave of in de lijst om het te verplaatsen, van maat te veranderen, te draaien, te kleuren of te kopiëren. Sneltoetsen: V kiezen · M verplaatsen · S maat · R draaien · L meten · pijltjes schuiven 1 mm (Shift 10 mm) · Delete verwijderen · Ctrl+D kopie · Ctrl+Z terug.</p> : <div className="space-y-2">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            {own ? <Input aria-label="Naam onderdeel" className="h-8 px-2 text-xs" key={part.name} defaultValue={part.name} disabled={!editable} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); e.stopPropagation(); }}
              onBlur={(e) => { const name = e.target.value.trim().slice(0, 60); if (name && name !== part.name) change({ ...config, extraParts: config.extraParts.map((x) => (`own-${x.id}` === part.id ? { ...x, name } : x)) }); }} /> : <p className="min-w-0 truncate text-sm font-medium">{part.name}</p>}
            <span className="text-[11px] text-muted-foreground">{own ? "eigen onderdeel" : carrier ? "beweegt mee met deur of lade" : override ? "aangepast" : "standaard"}</span>
          </div>
          {own && <label className="block text-[11px] text-muted-foreground">Soort
            <select aria-label="Soort onderdeel" className="h-8 w-full rounded-md border border-input bg-background px-1.5 text-xs text-foreground" disabled={!editable} value={part.role} onChange={(e) => change({ ...config, extraParts: config.extraParts.map((x) => (`own-${x.id}` === part.id ? { ...x, role: e.target.value as keyof typeof OWN_ROLES } : x)) })}>
              {Object.entries(OWN_ROLES).map(([k, text]) => <option key={k} value={k}>{text}</option>)}</select></label>}
          <div className="grid grid-cols-3 gap-2">
            {(["Positie X", "Positie Y (hoogte)", "Positie Z (diepte)"] as const).map((label, i) => <Field key={label} label={label} value={part.pos[i] ?? 0} disabled={!editable} onChange={(v) => { const pos: V3 = [...part.pos]; pos[i] = v; patch(part, { pos }); }} />)}
            {part.shape === "box" && (["Breedte", "Hoogte", "Diepte"] as const).map((label, i) => <Field key={label} label={label} value={part.size[i] ?? 0} min={1} max={4000} disabled={!editable} onChange={(v) => { const size: V3 = [...part.size]; size[i] = v; patch(part, { size }); }} />)}
            <Field label="Draaiing (°)" value={deg(part.ry ?? 0)} min={-360} max={360} disabled={!editable} onChange={(v) => patch(part, { ry: (v * Math.PI) / 180 })} />
            <label className="min-w-0 text-[11px] text-muted-foreground">Kleur<input type="color" aria-label="Kleur van dit onderdeel" className="block h-8 w-full rounded-md border border-input bg-background" disabled={!editable} value={/^#[0-9a-f]{6}$/i.test(part.color ?? "") ? part.color : "#cccccc"} onChange={(e) => patch(part, { color: e.target.value })} /></label>
          </div>
          {editable && <>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Uitlijnen">
              {(Object.entries(ALIGNS) as [keyof typeof ALIGNS, string][]).map(([k, text]) => <Button key={k} type="button" size="sm" variant="outline" className="h-6 px-1.5 text-[11px]" onClick={() => patch(part, { pos: alignPart(part, dims, k) })}>{text}</Button>)}
            </div>
            <div className="flex flex-wrap gap-1">
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={part.shape !== "box"} onClick={() => added(copyPart(config, part))}><Copy />Kopie</Button>
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={!override} onClick={() => change(resetPart(config, part.id))}>Herstellen</Button>
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => remove(part.id)}><Trash2 />{own || part.id.startsWith("shelf-") || part.id.startsWith("div-") ? "Verwijderen" : "Verbergen"}</Button>
            </div>
          </>}
        </div>}
      </div>
    </div>}
  </div>;
}
