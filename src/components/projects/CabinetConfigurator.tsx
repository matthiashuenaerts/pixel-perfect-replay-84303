import { useState } from "react";
import { ArrowDown, ArrowUp, ClipboardPaste, Copy, DoorClosed, DoorOpen, Plus, RotateCcw, Save, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Material } from "@/lib/library";
import type { Placed, Scene } from "@/lib/planner/model";
import { resolveSlots } from "@/lib/planner/finishes";
import { buildItem, itemConfig, itemMount } from "@/lib/planner/cabinet-item";
import {
  ACCESSORIES, APPLIANCES, HANDLES, HINGES, LEGRABOX, LIMITS, LOOKS, PRESETS, PRESET_GROUPS, ROLES, SHAPES, SHEENS, ZONES,
  cabinetName, checkDrawer, drawerSchema, layoutZones, nid, plinthOf, spread, zoneSchema,
  type CabinetConfig, type Drawer, type Zone,
} from "@/lib/planner/cabinet";

let clipboard: CabinetConfig | null = null;
const labels = <T extends Record<string, string | { label: string }>>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? v : v.label])) as Record<keyof T & string, string>;

function Num({ label, value, onChange, disabled, min = 0, max = 5000, step = 1, hint }: { label: string; value: number; onChange: (v: number) => void; disabled: boolean; min?: number; max?: number; step?: number; hint?: string }) {
  return <div className="min-w-0"><Label className="text-[11px] text-muted-foreground">{label}</Label>
    <Input type="number" aria-label={label} className="h-8 px-2 text-xs" key={value} defaultValue={value} step={step} disabled={disabled} {...(hint ? { title: hint } : {})}
      onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== value) onChange(Math.max(min, Math.min(max, v))); else e.target.value = String(value); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); e.stopPropagation(); }} /></div>;
}
function Pick<K extends string>({ label, value, options, onChange, disabled }: { label: string; value: K; options: Record<K, string>; onChange: (v: K) => void; disabled: boolean }) {
  return <div className="min-w-0"><Label className="text-[11px] text-muted-foreground">{label}</Label>
    <select aria-label={label} className="h-8 w-full rounded-md border border-input bg-background px-1.5 text-xs disabled:opacity-50" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as K)}>
      {(Object.entries(options) as [K, string][]).map(([k, text]) => <option key={k} value={k}>{text}</option>)}
    </select></div>;
}
function Check({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled: boolean }) {
  return <Label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />{label}</Label>;
}
function Section({ title, count, children, open = false }: { title: string; count?: number; children: React.ReactNode; open?: boolean }) {
  return <details className="group border-t border-border" {...(open ? { open: true } : {})}>
    <summary className="flex cursor-pointer select-none items-center justify-between py-2 text-xs font-medium">{title}{count !== undefined && <span className="text-muted-foreground">{count}</span>}</summary>
    <div className="space-y-2 pb-3">{children}</div>
  </details>;
}
const IconButton = ({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled: boolean; children: React.ReactNode }) =>
  <Button type="button" size="icon" variant="ghost" className="size-6 shrink-0" title={label} aria-label={label} disabled={disabled} onClick={onClick}>{children}</Button>;

function DrawerEditor({ value, onChange, disabled, notes }: { value: Drawer; onChange: (d: Drawer) => void; disabled: boolean; notes: string[] }) {
  const set = (patch: Partial<Drawer>) => onChange({ ...value, ...patch }), frame = value.system === "frame";
  return <div className="space-y-2 rounded-md bg-muted/50 p-2">
    <Pick label="Ladesysteem" value={value.system} options={LEGRABOX.systems} disabled={disabled} onChange={(system) => set({ system, ...(system === "legrabox_free" && value.side !== "F" ? { side: "C" as const } : {}), ...(system === "legrabox_pure" ? { design: "none" as const } : {}) })} />
    {!frame && <div className="grid grid-cols-2 gap-2">
      <Pick label="Zijhoogte" value={value.side} options={labels(LEGRABOX.sides)} disabled={disabled} onChange={(side) => set({ side })} />
      <Pick label="Nominale lengte" value={String(value.length)} options={{ "0": "Automatisch", ...Object.fromEntries(LEGRABOX.lengths.map((l) => [String(l), `${l} mm`])) }} disabled={disabled} onChange={(l) => set({ length: Number(l) })} />
      <Pick label="Draagkracht" value={value.load} options={LEGRABOX.loads} disabled={disabled} onChange={(load) => set({ load })} />
      <Pick label="Kleur zijwand" value={value.color} options={labels(LEGRABOX.colors)} disabled={disabled} onChange={(color) => set({ color })} />
      <Pick label="Openen / sluiten" value={value.motion} options={LEGRABOX.motions} disabled={disabled} onChange={(motion) => set({ motion })} />
      <Pick label="Frontbevestiging" value={value.fixing} options={LEGRABOX.fixings} disabled={disabled} onChange={(fixing) => set({ fixing })} />
      {value.system === "legrabox_free" && <Pick label="Designelement" value={value.design} options={LEGRABOX.designs} disabled={disabled} onChange={(design) => set({ design })} />}
    </div>}
    <Pick label="Binnenindeling" value={value.insert} options={LEGRABOX.inserts} disabled={disabled} onChange={(insert) => set({ insert })} />
    {!frame && <Check label="Reling boven de zijwand" value={value.gallery} disabled={disabled} onChange={(gallery) => set({ gallery })} />}
    {notes.map((n) => <p key={n} className="flex gap-1 text-[11px] text-destructive"><TriangleAlert className="mt-0.5 size-3 shrink-0" />{n}</p>)}
  </div>;
}

type Props = {
  item: Placed; scene: Scene; materials: Material[]; selected: string[]; readonly: boolean;
  onChange: (scene: Scene) => void; open: string[]; onOpen: (next: string[]) => void;
  /** Replace the cabinet by another type ("preset:<key>" or "custom:<id>"). */
  onType: (key: string) => void;
};
export function CabinetConfigurator({ item, scene, materials, selected, readonly, onChange, open, onOpen, onType }: Props) {
  const [side, setSide] = useState<"out" | "in">("out"), [presetName, setPresetName] = useState("");
  const cfg = itemConfig(item), k = cfg.construction, mount = itemMount(item), built = buildItem(item, scene.models);
  const patchItem = (patch: Partial<Placed>) => onChange({ ...scene, items: scene.items.map((i) => (i.id === item.id ? { ...i, config: cfg, ...patch } : i)) });
  const set = (patch: Partial<CabinetConfig>) => patchItem({ config: { ...cfg, ...patch } });
  const build = (patch: Partial<CabinetConfig["construction"]>) => set({ construction: { ...k, ...patch } });
  const zones = (next: Zone[]) => set({ zones: next });
  const zone = (id: string, patch: Partial<Zone>) => zones(cfg.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)));
  const interior = (patch: Partial<CabinetConfig["interior"]>) => set({ interior: { ...cfg.interior, ...patch } });
  const pl = plinthOf(cfg, mount), layout = layoutZones(cfg.zones, item.h, pl);
  const clearDepth = item.d - (k.backPanel ? k.back : 0), clearHeight = item.h - pl - (k.bottomPanel ? k.bottom : 0) - (k.topPanel === "none" ? 0 : k.top);
  const corner = cfg.shape === "L" || cfg.shape === "diagonal";
  const keys = built?.movers.map((m) => `${item.id}:${m.id}`) ?? [];
  const openAll = (on: boolean, kind?: "door" | "drawer") => {
    const mine = (built?.movers ?? []).filter((m) => !kind || m.kind === kind).map((m) => `${item.id}:${m.id}`);
    onOpen(on ? [...new Set([...open, ...mine])] : open.filter((key) => !mine.includes(key)));
  };
  const addZone = (kind: Zone["kind"]) => zones([...cfg.zones, zoneSchema.parse({ id: nid(), kind, ...(kind === "doors" ? { doors: [{ id: nid(), hinge: "left" }] } : {}), ...(kind === "drawer" ? { height: cfg.zones.length ? 200 : 0 } : {}) })]);
  const move = (i: number, by: number) => { const next = [...cfg.zones], a = next[i], b = next[i + by]; if (!a || !b) return; next[i] = b; next[i + by] = a; zones(next); };
  const resolved = resolveSlots(item, scene.models), model = scene.models.find((m) => m.id === item.modelId);
  const allDrawers = (patch: Partial<Drawer>) => set({ zones: cfg.zones.map((z) => (z.kind === "drawer" ? { ...z, drawer: { ...z.drawer, ...patch } } : z)), interior: { ...cfg.interior, inner: cfg.interior.inner.map((d) => ({ ...d, drawer: { ...d.drawer, ...patch } })) } });
  const first = cfg.zones.find((z) => z.kind === "drawer")?.drawer ?? cfg.interior.inner[0]?.drawer ?? drawerSchema.parse({});

  return <div className="space-y-1">
    <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1" role="tablist" aria-label="Buitenkant of binnenkant">
      {([["out", "Buitenkant"], ["in", "Binnenkant"]] as const).map(([v, text]) => <button key={v} type="button" role="tab" aria-selected={side === v} className={`rounded px-2 py-1 text-xs font-medium ${side === v ? "bg-background shadow-xs" : "text-muted-foreground"}`} onClick={() => { setSide(v); if (v === "in") openAll(true, "door"); }}>{text}</button>)}
    </div>
    <div className="flex flex-wrap gap-1 py-1">
      <Button size="sm" variant="outline" className="h-7 flex-1 px-2 text-xs" onClick={() => openAll(true)}><DoorOpen />Alles open</Button>
      <Button size="sm" variant="outline" className="h-7 flex-1 px-2 text-xs" onClick={() => openAll(false)}><DoorClosed />Alles dicht</Button>
    </div>
    {built && built.warnings.length > 0 && <div className="rounded-md border border-destructive/40 p-2">{built.warnings.map((n) => <p key={n} className="flex gap-1 text-[11px] text-destructive"><TriangleAlert className="mt-0.5 size-3 shrink-0" />{n}</p>)}</div>}

    {side === "out" ? <>
      <Section title="1 · Afmetingen" open>
        <div className="grid grid-cols-3 gap-2">
          <Num label="Breedte" value={item.w} min={LIMITS.w[0]} max={LIMITS.w[1]} disabled={readonly} onChange={(w) => patchItem({ w: Math.round(w) })} />
          <Num label="Hoogte" value={item.h} min={LIMITS.h[0]} max={LIMITS.h[1]} disabled={readonly} onChange={(h) => patchItem({ h: Math.round(h) })} />
          <Num label="Diepte" value={item.d} min={LIMITS.d[0]} max={LIMITS.d[1]} disabled={readonly} onChange={(d) => patchItem({ d: Math.round(d) })} />
          <Num label="Van vloer" value={item.z} max={3000} disabled={readonly} onChange={(z) => patchItem({ z: Math.round(z) })} />
          {mount !== "wall" && <Num label="Plinthoogte" value={k.plinthHeight} max={300} disabled={readonly} onChange={(plinthHeight) => build({ plinthHeight })} />}
          {mount !== "wall" && <Num label="Plint terug" value={k.plinthRecess} max={200} disabled={readonly} onChange={(plinthRecess) => build({ plinthRecess })} />}
        </div>
        <p className="text-[11px] text-muted-foreground">Plaatdiktes (mm)</p>
        <div className="grid grid-cols-3 gap-2">
          <Num label="Zijwand" value={k.side} min={8} max={50} disabled={readonly} onChange={(v) => build({ side: v })} />
          <Num label="Boven" value={k.top} min={8} max={50} disabled={readonly} onChange={(v) => build({ top: v })} />
          <Num label="Bodem" value={k.bottom} min={8} max={50} disabled={readonly} onChange={(v) => build({ bottom: v })} />
          <Num label="Achterwand" value={k.back} min={3} max={25} disabled={readonly} onChange={(v) => build({ back: v })} />
          <Num label="Legplank" value={k.shelf} min={6} max={40} disabled={readonly} onChange={(v) => build({ shelf: v })} />
          <Num label="Front" value={k.front} min={8} max={40} disabled={readonly} onChange={(v) => build({ front: v })} />
        </div>
      </Section>
      <Section title="2 · Kasttype">
        <div><Label className="text-[11px] text-muted-foreground">Vervang door</Label>
          <select aria-label="Kasttype" className="h-8 w-full rounded-md border border-input bg-background px-1.5 text-xs" value="" disabled={readonly} onChange={(e) => { if (e.target.value) onType(e.target.value); }}>
            <option value="">{cabinetName({ config: cfg, snapshot: item.snapshot })}</option>
            {PRESET_GROUPS.map((g) => <optgroup key={g} label={g}>{PRESETS.filter((p) => p.group === g).map((p) => <option key={p.key} value={`preset:${p.key}`}>{p.name}</option>)}</optgroup>)}
            {scene.presets.length > 0 && <optgroup label="Eigen kasten">{scene.presets.map((p) => <option key={p.id} value={`custom:${p.id}`}>{p.name}</option>)}</optgroup>}
          </select></div>
        <div><Label className="text-[11px] text-muted-foreground">Naam</Label><Input aria-label="Naam" className="h-8 px-2 text-xs" key={cfg.name} defaultValue={cfg.name} disabled={readonly} onBlur={(e) => { if (e.target.value !== cfg.name) set({ name: e.target.value.slice(0, 120) }); }} onKeyDown={(e) => e.stopPropagation()} /></div>
        <div className="grid grid-cols-2 gap-2">
          <Pick label="Vorm" value={cfg.shape} options={SHAPES} disabled={readonly} onChange={(shape) => set({ shape })} />
          {cfg.shape !== "box" && <Num label={corner ? "Diepte poten" : "Blinde breedte"} hint="0 = automatisch" value={cfg.corner} max={1500} disabled={readonly} onChange={(v) => set({ corner: v })} />}
        </div>
      </Section>
      <Section title="3 · Korpus">
        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
          <Check label="Linkerzijwand" value={k.left} disabled={readonly} onChange={(left) => build({ left })} />
          <Check label="Rechterzijwand" value={k.right} disabled={readonly} onChange={(right) => build({ right })} />
          <Check label="Bodem" value={k.bottomPanel} disabled={readonly} onChange={(bottomPanel) => build({ bottomPanel })} />
          <Check label="Achterwand" value={k.backPanel} disabled={readonly} onChange={(backPanel) => build({ backPanel })} />
          <Check label="Verstevigingslat" value={k.reinforcement} disabled={readonly} onChange={(reinforcement) => build({ reinforcement })} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Pick label="Bovenzijde" value={k.topPanel} options={{ panel: "Volledig paneel", rails: "Traversen", none: "Open" }} disabled={readonly} onChange={(topPanel) => build({ topPanel })} />
          <Num label="Voeg fronten" value={k.gap} max={20} disabled={readonly} onChange={(gap) => build({ gap })} />
        </div>
      </Section>
      <Section title="4–6 · Fronten, deuren en laden" count={cfg.zones.length} open>
        {corner && <p className="text-[11px] text-muted-foreground">Een hoekkast heeft vaste hoekdeuren; uitvoering en openingshoek komen van de eerste deur.</p>}
        <p className="text-[11px] text-muted-foreground">Van boven naar onder. Hoogte 0 verdeelt de resterende ruimte.</p>
        {layout.map(({ zone: z, y0, y1 }, i) => <div key={z.id} className="space-y-2 rounded-md border border-border p-2">
          <div className="flex items-center gap-1 text-xs font-medium"><span className="min-w-0 flex-1 truncate">{i + 1} · {ZONES[z.kind]} <span className="font-normal text-muted-foreground">{Math.round(y1 - y0)} mm</span></span>
            <IconButton label="Omhoog" disabled={readonly || i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-3" /></IconButton>
            <IconButton label="Omlaag" disabled={readonly || i === cfg.zones.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-3" /></IconButton>
            <IconButton label="Zone verwijderen" disabled={readonly} onClick={() => zones(cfg.zones.filter((o) => o.id !== z.id))}><Trash2 className="size-3" /></IconButton>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Pick label="Soort" value={z.kind} options={ZONES} disabled={readonly} onChange={(kind) => zone(z.id, { kind, ...(kind === "doors" && !z.doors.length ? { doors: [{ id: nid(), hinge: "left", look: "panel", share: 1, angle: 110 }] } : {}) })} />
            <Num label="Fronthoogte" hint="0 = automatisch" value={z.height} max={3000} disabled={readonly} onChange={(height) => zone(z.id, { height })} />
          </div>
          {z.kind === "doors" && <>
            {z.doors.map((dr, j) => <div key={dr.id} className="space-y-1 rounded-md bg-muted/50 p-2">
              <div className="flex items-center text-[11px] font-medium"><span className="flex-1">Deur {j + 1}</span>
                <IconButton label="Deur openen of sluiten" disabled={false} onClick={() => { const key = `${item.id}:door-${dr.id}`; onOpen(open.includes(key) ? open.filter((o) => o !== key) : [...open, key]); }}><DoorOpen className="size-3" /></IconButton>
                <IconButton label="Deur verwijderen" disabled={readonly} onClick={() => zone(z.id, { doors: z.doors.filter((o) => o.id !== dr.id) })}><Trash2 className="size-3" /></IconButton></div>
              <Pick label="Draairichting" value={dr.hinge} options={HINGES} disabled={readonly} onChange={(hinge) => zone(z.id, { doors: z.doors.map((o) => (o.id === dr.id ? { ...o, hinge } : o)) })} />
              <div className="grid grid-cols-3 gap-2">
                <Pick label="Uitvoering" value={dr.look} options={LOOKS} disabled={readonly} onChange={(look) => zone(z.id, { doors: z.doors.map((o) => (o.id === dr.id ? { ...o, look } : o)) })} />
                <Num label="Breedte-aandeel" value={dr.share} min={0.1} max={10} step={0.1} disabled={readonly} onChange={(share) => zone(z.id, { doors: z.doors.map((o) => (o.id === dr.id ? { ...o, share } : o)) })} />
                <Num label="Openingshoek °" value={dr.angle} min={30} max={170} step={5} disabled={readonly} onChange={(angle) => zone(z.id, { doors: z.doors.map((o) => (o.id === dr.id ? { ...o, angle } : o)) })} />
              </div>
            </div>)}
            <Button size="sm" variant="outline" className="h-7 w-full text-xs" disabled={readonly || z.doors.length >= 6} onClick={() => zone(z.id, { doors: [...z.doors, { id: nid(), hinge: z.doors.length % 2 ? "left" : "right", look: z.doors[0]?.look ?? "panel", share: 1, angle: 110 }] })}><Plus />Deur toevoegen</Button>
          </>}
          {z.kind === "drawer" && <>
            <Num label="Laden naast elkaar" value={z.columns} min={1} max={4} disabled={readonly} onChange={(columns) => zone(z.id, { columns: Math.round(columns) })} />
            <DrawerEditor value={z.drawer} disabled={readonly} onChange={(drawer) => zone(z.id, { drawer })} notes={checkDrawer(z.drawer, { front: y1 - y0 - k.gap, depth: clearDepth - 5, frontThickness: k.front })} />
          </>}
          {z.kind === "appliance" && <Pick label="Apparaat" value={z.appliance} options={APPLIANCES} disabled={readonly} onChange={(appliance) => zone(z.id, { appliance, height: appliance === "oven" ? 595 : appliance === "compact" ? 455 : appliance === "microwave" ? 380 : 140 })} />}
        </div>)}
        <div className="grid grid-cols-2 gap-1">{(Object.keys(ZONES) as Zone["kind"][]).map((kind) => <Button key={kind} size="sm" variant="outline" className="h-7 px-1 text-xs" disabled={readonly || cfg.zones.length >= 16} onClick={() => addZone(kind)}><Plus />{ZONES[kind]}</Button>)}</div>
        <div className="space-y-2 rounded-md border border-border p-2">
          <p className="text-xs font-medium">BLUM · alle laden tegelijk</p>
          <div className="grid grid-cols-2 gap-2">
            <Pick label="Openen / sluiten" value={first.motion} options={LEGRABOX.motions} disabled={readonly} onChange={(motion) => allDrawers({ motion })} />
            <Pick label="Kleur zijwand" value={first.color} options={labels(LEGRABOX.colors)} disabled={readonly} onChange={(color) => allDrawers({ color })} />
            <Pick label="Draagkracht" value={first.load} options={LEGRABOX.loads} disabled={readonly} onChange={(load) => allDrawers({ load })} />
            <Pick label="Ladesysteem" value={first.system} options={LEGRABOX.systems} disabled={readonly} onChange={(system) => allDrawers({ system })} />
          </div>
          <p className="text-[11px] text-muted-foreground">Maten volgens de Blum LEGRABOX-catalogus; controleer ze bij het bestellen.</p>
        </div>
      </Section>
      <Section title="9 · Materialen en kleuren">
        {model && <p className="text-[11px] text-muted-foreground">Volgt model “{model.name}”. Een materiaal hier kiezen maakt deze kast los van het model.</p>}
        {(Object.entries(ROLES) as [keyof typeof ROLES, string][]).map(([role, text]) => <div key={role} className="grid grid-cols-[minmax(0,1fr)_2rem_1.5rem] items-end gap-1">
          <div className="min-w-0"><Label className="text-[11px] text-muted-foreground">{text}</Label>
            <select aria-label={text} className="h-8 w-full rounded-md border border-input bg-background px-1.5 text-xs" value={resolved[role] ?? ""} disabled={readonly} onChange={(e) => { const slots = { ...resolved }; if (e.target.value) slots[role] = e.target.value; else delete slots[role]; patchItem({ slots, modelId: null }); }}>
              <option value="">Standaard</option>{materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select></div>
          <input type="color" aria-label={`Kleur ${text}`} title="Eigen kleur" className="h-8 w-8 cursor-pointer rounded border border-input bg-background p-0.5" disabled={readonly} value={cfg.colors[role] ?? "#ffffff"} onChange={(e) => set({ colors: { ...cfg.colors, [role]: e.target.value } })} />
          <IconButton label="Eigen kleur wissen" disabled={readonly || !cfg.colors[role]} onClick={() => { const colors = { ...cfg.colors }; delete colors[role]; set({ colors }); }}><RotateCcw className="size-3" /></IconButton>
        </div>)}
        <div className="grid grid-cols-2 gap-2">
          <Pick label="Afwerking fronten" value={cfg.finish.sheen} options={SHEENS} disabled={readonly} onChange={(sheen) => set({ finish: { ...cfg.finish, sheen } })} />
          <Pick label="Nerfrichting" value={cfg.finish.grain} options={{ vertical: "Verticaal", horizontal: "Horizontaal" }} disabled={readonly} onChange={(grain) => set({ finish: { ...cfg.finish, grain } })} />
        </div>
      </Section>
      <Section title="10 · Beslag en grepen">
        <div className="grid grid-cols-2 gap-2">
          <Pick label="Greep" value={cfg.hardware.handle} options={HANDLES} disabled={readonly} onChange={(handle) => set({ hardware: { ...cfg.hardware, handle } })} />
          <Pick label="Positie" value={cfg.hardware.position} options={{ auto: "Automatisch", top: "Boven", middle: "Midden", bottom: "Onder" }} disabled={readonly} onChange={(position) => set({ hardware: { ...cfg.hardware, position } })} />
          <Pick label="Richting" value={cfg.hardware.direction} options={{ auto: "Automatisch", horizontal: "Horizontaal", vertical: "Verticaal" }} disabled={readonly} onChange={(direction) => set({ hardware: { ...cfg.hardware, direction } })} />
        </div>
        <Check label="Softclose (gedempt sluiten)" value={cfg.hardware.softClose} disabled={readonly} onChange={(softClose) => set({ hardware: { ...cfg.hardware, softClose } })} />
        <Check label="Push-to-open (zonder greep)" value={cfg.hardware.pushToOpen} disabled={readonly} onChange={(pushToOpen) => set({ hardware: { ...cfg.hardware, pushToOpen } })} />
      </Section>
    </> : <>
      <Section title="7 · Legplanken en tussenschotten" count={cfg.interior.shelves.length + cfg.interior.dividers.length} open>
        <p className="text-[11px] text-muted-foreground">Hoogte gemeten vanaf de kastbodem · vrije hoogte {Math.round(clearHeight)} mm.</p>
        {cfg.interior.shelves.map((sh, i) => <div key={sh.id} className="space-y-1 rounded-md bg-muted/50 p-2">
          <div className="grid grid-cols-[1fr_1fr_1.5rem] items-end gap-2">
            <Num label={`Plank ${i + 1} · hoogte`} value={sh.y} max={3000} disabled={readonly} onChange={(y) => interior({ shelves: cfg.interior.shelves.map((o) => (o.id === sh.id ? { ...o, y } : o)) })} />
            <Num label="Minder diep" value={sh.inset} max={600} disabled={readonly} onChange={(inset) => interior({ shelves: cfg.interior.shelves.map((o) => (o.id === sh.id ? { ...o, inset } : o)) })} />
            <IconButton label="Plank verwijderen" disabled={readonly} onClick={() => interior({ shelves: cfg.interior.shelves.filter((o) => o.id !== sh.id) })}><Trash2 className="size-3" /></IconButton>
          </div>
          <div className="flex gap-3"><Check label="Vast" value={sh.fixed} disabled={readonly} onChange={(fixed) => interior({ shelves: cfg.interior.shelves.map((o) => (o.id === sh.id ? { ...o, fixed } : o)) })} /><Check label="Glas" value={sh.glass} disabled={readonly} onChange={(glass) => interior({ shelves: cfg.interior.shelves.map((o) => (o.id === sh.id ? { ...o, glass } : o)) })} /></div>
        </div>)}
        <div className="grid grid-cols-2 gap-1">
          <Button size="sm" variant="outline" className="h-7 px-1 text-xs" disabled={readonly || cfg.interior.shelves.length >= 30} onClick={() => interior({ shelves: [...cfg.interior.shelves, { id: nid(), y: Math.round(clearHeight / 2), inset: 0, fixed: false, glass: false }] })}><Plus />Legplank</Button>
          <Button size="sm" variant="outline" className="h-7 px-1 text-xs" disabled={readonly || !cfg.interior.shelves.length} onClick={() => { const ys = spread(cfg.interior.shelves.length, clearHeight); interior({ shelves: cfg.interior.shelves.map((o, i) => ({ ...o, y: ys[i] ?? o.y })) }); }}>Gelijk verdelen</Button>
        </div>
        {cfg.interior.dividers.map((v, i) => <div key={v.id} className="grid grid-cols-[1fr_1.5rem] items-end gap-2">
          <Num label={`Tussenschot ${i + 1} · vanaf links`} value={v.x} max={3000} disabled={readonly} onChange={(x) => interior({ dividers: cfg.interior.dividers.map((o) => (o.id === v.id ? { ...o, x } : o)) })} />
          <IconButton label="Tussenschot verwijderen" disabled={readonly} onClick={() => interior({ dividers: cfg.interior.dividers.filter((o) => o.id !== v.id) })}><Trash2 className="size-3" /></IconButton>
        </div>)}
        <Button size="sm" variant="outline" className="h-7 w-full text-xs" disabled={readonly || cfg.interior.dividers.length >= 10} onClick={() => interior({ dividers: [...cfg.interior.dividers, { id: nid(), x: Math.round((item.w - 2 * k.side) / 2) }] })}><Plus />Tussenschot</Button>
      </Section>
      <Section title="8 · Binnenladen" count={cfg.interior.inner.length} open>
        {cfg.interior.inner.map((d, i) => <div key={d.id} className="space-y-2 rounded-md border border-border p-2">
          <div className="grid grid-cols-[1fr_1fr_1.5rem] items-end gap-2">
            <Num label={`Binnenlade ${i + 1} · hoogte`} value={d.y} max={3000} disabled={readonly} onChange={(y) => interior({ inner: cfg.interior.inner.map((o) => (o.id === d.id ? { ...o, y } : o)) })} />
            <Pick label="Frontstuk" value={d.front} options={{ none: "Geen", panel: "Gesloten", glass: "Met glas" }} disabled={readonly} onChange={(front) => interior({ inner: cfg.interior.inner.map((o) => (o.id === d.id ? { ...o, front } : o)) })} />
            <IconButton label="Binnenlade verwijderen" disabled={readonly} onClick={() => interior({ inner: cfg.interior.inner.filter((o) => o.id !== d.id) })}><Trash2 className="size-3" /></IconButton>
          </div>
          <DrawerEditor value={d.drawer} disabled={readonly} onChange={(drawer) => interior({ inner: cfg.interior.inner.map((o) => (o.id === d.id ? { ...o, drawer } : o)) })} notes={checkDrawer(d.drawer, { front: 0, depth: clearDepth - 25, frontThickness: 19 })} />
        </div>)}
        <Button size="sm" variant="outline" className="h-7 w-full text-xs" disabled={readonly || cfg.interior.inner.length >= 12} onClick={() => interior({ inner: [...cfg.interior.inner, { id: nid(), y: Math.min(Math.max(0, clearHeight - 200), 20 + cfg.interior.inner.length * 200), drawer: drawerSchema.parse({ side: "M" }), front: "panel" }] })}><Plus />Binnenlade</Button>
      </Section>
      <Section title="8 · Interieuraccessoires" count={cfg.interior.accessories.length} open>
        {cfg.interior.accessories.map((a) => <div key={a.id} className="grid grid-cols-[minmax(0,1.4fr)_1fr_1.5rem] items-end gap-2">
          <Pick label="Accessoire" value={a.kind} options={ACCESSORIES} disabled={readonly} onChange={(kind) => interior({ accessories: cfg.interior.accessories.map((o) => (o.id === a.id ? { ...o, kind } : o)) })} />
          <Num label="Hoogte" value={a.y} max={3000} disabled={readonly} onChange={(y) => interior({ accessories: cfg.interior.accessories.map((o) => (o.id === a.id ? { ...o, y } : o)) })} />
          <IconButton label="Accessoire verwijderen" disabled={readonly} onClick={() => interior({ accessories: cfg.interior.accessories.filter((o) => o.id !== a.id) })}><Trash2 className="size-3" /></IconButton>
        </div>)}
        <select aria-label="Accessoire toevoegen" className="h-8 w-full rounded-md border border-input bg-background px-1.5 text-xs" value="" disabled={readonly || cfg.interior.accessories.length >= 20} onChange={(e) => { const kind = e.target.value as keyof typeof ACCESSORIES; if (kind) interior({ accessories: [...cfg.interior.accessories, { id: nid(), kind, y: 0 }] }); }}>
          <option value="">+ Accessoire toevoegen…</option>{Object.entries(ACCESSORIES).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
      </Section>
    </>}

    <Section title="Onderdelen openen en sluiten" count={keys.length}>
      <div className="grid grid-cols-2 gap-1">
        <Button size="sm" variant="outline" className="h-7 px-1 text-xs" onClick={() => openAll(true, "door")}>Deuren open</Button>
        <Button size="sm" variant="outline" className="h-7 px-1 text-xs" onClick={() => openAll(true, "drawer")}>Laden open</Button>
      </div>
      {built?.movers.map((m) => { const key = `${item.id}:${m.id}`, on = open.includes(key); return <button key={m.id} type="button" aria-pressed={on} className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs hover:bg-muted ${on ? "bg-muted font-medium" : ""}`} onClick={() => onOpen(on ? open.filter((o) => o !== key) : [...open, key])}>{on ? <DoorOpen className="size-3" /> : <DoorClosed className="size-3" />}<span className="min-w-0 flex-1 truncate">{m.name}</span><span className="text-muted-foreground">{on ? "open" : "dicht"}</span></button>; })}
      <p className="text-[11px] text-muted-foreground">Dubbelklik in 3D op een deur of lade om ze te openen.</p>
    </Section>
    <Section title="11 · Geavanceerd">
      <div className="grid grid-cols-2 gap-1">
        <Button size="sm" variant="outline" className="h-7 px-1 text-xs" onClick={() => { clipboard = cfg; toast.success("Configuratie gekopieerd"); }}><Copy />Kopieer</Button>
        <Button size="sm" variant="outline" className="h-7 px-1 text-xs" disabled={readonly} onClick={() => { const c = clipboard; if (!c) { toast.error("Kopieer eerst een configuratie"); return; } onChange({ ...scene, items: scene.items.map((i) => (selected.includes(i.id) || i.id === item.id ? { ...i, config: c } : i)) }); toast.success("Configuratie geplakt"); }}><ClipboardPaste />Plak</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">Plakken geldt voor alle geselecteerde kasten.</p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-1">
        <Input aria-label="Naam eigen kast" className="h-8 px-2 text-xs" placeholder="Naam eigen kast" value={presetName} disabled={readonly} onChange={(e) => setPresetName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        <Button size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={readonly || scene.presets.length >= 100} onClick={() => { const name = presetName.trim() || cabinetName({ config: cfg, snapshot: item.snapshot }); onChange({ ...scene, presets: [...scene.presets, { id: crypto.randomUUID(), name, mount: item.snapshot.mount, w: item.w, h: item.h, d: item.d, config: { ...cfg, name } }] }); setPresetName(""); toast.success("Opgeslagen bij eigen kasten"); }}><Save />Bewaar</Button>
      </div>
      {item.config && <Button size="sm" variant="ghost" className="h-7 w-full text-xs" disabled={readonly} onClick={() => onChange({ ...scene, items: scene.items.map((i) => { if (i.id !== item.id) return i; const { config: _config, ...rest } = i; return rest; }) })}><RotateCcw />Terug naar bibliotheekuitvoering</Button>}
    </Section>
  </div>;
}
