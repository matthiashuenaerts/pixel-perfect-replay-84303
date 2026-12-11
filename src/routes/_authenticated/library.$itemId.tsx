import { pageMeta } from "@/lib/seo";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import Decimal from "decimal.js";
import { ArrowLeft, Copy, DoorClosed, DoorOpen, ListPlus, Plus, Trash2, TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/AppShell";
import { CabinetElevation } from "@/components/app/CabinetElevation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { calculateItemCost, clampDimension, FORMULA_VAR_NAMES, FORMULA_VARS, pickMarkup, type Component } from "@/lib/engine/cost";
import { FUNCTIONS, validate } from "@/lib/engine/formula";
import {
  buildPriceBook, categoriesQuery, collectionsQuery, componentsQuery, hardwareQuery, itemsQuery, laborQuery, marginsQuery, materialsQuery,
  SLOT_KINDS, validateImageReference, uploadLibraryFile, useSignedUrl, type ComponentRow, type Item,
} from "@/lib/library";
import { useActiveOrg } from "@/lib/org";
import { CabinetConfigurator } from "@/components/projects/CabinetConfigurator";
import { PRESETS, buildCabinet, countComponents, deriveConfig, hardwareList, presetConfig, type CabinetConfig, type Mount, type Role } from "@/lib/planner/cabinet";
import { libraryConfig, newScene, placeItem, rectangleRoom, snapshotItem, type Scene } from "@/lib/planner/model";

const CabinetPreview = lazy(() => import("@/components/library/CabinetPreview"));
const PREVIEW_ID = "00000000-0000-4000-8000-000000000001";
const SIZES: Record<Mount, { h: number; d: number }> = { floor: { h: 870, d: 580 }, tall: { h: 2200, d: 580 }, wall: { h: 720, d: 350 } };

export const Route = createFileRoute("/_authenticated/library/$itemId")({
  head: () => ({ meta: [...pageMeta("Library item", "Configure cabinet dimensions, material slots and cost components in KitchenFlow.")] }),
  component: ItemPage,
});

type Draft = Omit<ComponentRow, "created_at" | "updated_at"> & { _new?: boolean };
const NONE = "__none";
const eur = (v: Decimal) => `€ ${v.toFixed(2)}`;

function ItemPage() {
  const { itemId } = Route.useParams();
  const { org, can } = useActiveOrg();
  const orgId = org?.id ?? "";
  const qc = useQueryClient();
  const navigate = useNavigate();
  const items = useQuery({ ...itemsQuery(orgId), enabled: !!org });
  const cats = useQuery({ ...categoriesQuery(orgId), enabled: !!org });
  const cols = useQuery({ ...collectionsQuery(orgId), enabled: !!org });
  const mats = useQuery({ ...materialsQuery(orgId), enabled: !!org });
  const hw = useQuery({ ...hardwareQuery(orgId), enabled: !!org });
  const lab = useQuery({ ...laborQuery(orgId), enabled: !!org });
  const margins = useQuery({ ...marginsQuery(orgId), enabled: !!org });
  const comps = useQuery({ ...componentsQuery([itemId], orgId), enabled: !!org });
  const item = items.data?.find((i) => i.id === itemId);
  const costs = can("costs.view");
  const editable = !!item && item.organization_id === orgId && can("library.manage");

  const [f, setF] = useState<Item | null>(null);
  const [rows, setRows] = useState<Draft[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [sample, setSample] = useState({ w: 600, h: 720, d: 560 });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (item) { setF(item); setSample({ w: item.width_mm, h: item.height_mm, d: item.depth_mm }); } }, [item]);
  useEffect(() => { if (comps.data) { setRows(comps.data); setRemoved([]); } }, [comps.data]);
  const image = useSignedUrl(f?.image_path);
  const [open, setOpen] = useState<string[]>([]), [xray, setXray] = useState(false), [explode, setExplode] = useState(0), [detail, setDetail] = useState(true), [hover, setHover] = useState<string | null>(null);
  const base = useMemo(() => newScene(rectangleRoom()), []);
  const isCabinet = !!f && (f.mount === "floor" || f.mount === "wall" || f.mount === "tall");
  const mount: Mount = f?.mount === "wall" ? "wall" : f?.mount === "tall" ? "tall" : "floor";
  const saved = useMemo(() => (f ? libraryConfig(f) : null), [f?.config]);
  const config = useMemo(() => (f && isCabinet ? saved ?? deriveConfig(snapshotItem(f), sample) : null), [saved, isCabinet, f?.name, f?.mount, f?.door_count, f?.drawer_count, f?.shelf_count, sample]);
  const built = useMemo(() => (config ? buildCabinet(config, sample, { mount, handle: "bar", style: "flat", z: mount === "wall" ? 1450 : 0, detail }) : null), [config, sample, mount, detail]);

  const slots = (f?.material_slots ?? {}) as Record<string, string>;
  const result = useMemo(() => {
    if (!f || !mats.data) return null;
    return calculateItemCost({
      dim: { ...sample, doors: f.door_count, drawers: f.drawer_count, shelves: f.shelf_count },
      components: rows as Component[],
      slots,
      prices: buildPriceBook(mats.data, hw.data ?? [], lab.data ?? []),
      markupPct: pickMarkup(margins.data ?? [], f.id, f.category_id),
      rounding: org?.rounding_mode === "per_total" ? "per_total" : "per_line",
    });
  }, [f, rows, sample, mats.data, hw.data, lab.data, margins.data, org?.rounding_mode, slots]);

  if (!org) return null;
  if (items.isSuccess && !item) return <p className="text-muted-foreground">This item doesn't exist or isn't available. <Link to="/library" className="underline">Back to library</Link></p>;
  if (!f) return <p className="text-muted-foreground">Loading…</p>;

  const set = <K extends keyof Item>(k: K, v: Item[K]) => setF((p) => (p ? { ...p, [k]: v } : p));
  const num = (k: keyof Item) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Math.round(Number(e.target.value) || 0) as never);
  const setRow = (id: string, patch: Partial<Draft>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  async function duplicate() {
    const { data, error } = await supabase.rpc("duplicate_library_item", { _item: itemId, _org: orgId });
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["lib"] });
    navigate({ to: "/library/$itemId", params: { itemId: data } });
  }
  async function upload(kind: "image" | "glb", file: File) {
    try {
      const path = await uploadLibraryFile(orgId, kind === "image" ? "images" : "models", file);
      set(kind === "image" ? "image_path" : "glb_path", path);
      toast.success("File uploaded — save to keep it");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); }
  }
  async function save() {
    if (!f) return;
    try { validateImageReference(f.image_path); } catch (e) { toast.error(e instanceof Error ? e.message : "Invalid image URL"); return; }
    if (!f.name.trim()) { toast.error("Name is required"); return; }
    for (const r of rows) {
      const err = validate(r.quantity_formula, FORMULA_VAR_NAMES);
      if (err) { toast.error(`${r.label}: ${err}`); return; }
    }
    for (const dim of ["width", "height", "depth"] as const) {
      const v = f[`${dim}_mm`], mn = f[`${dim}_min`], mx = f[`${dim}_max`];
      if (mn > mx || v < mn || v > mx) { toast.error(`${dim}: default must be between min and max`); return; }
    }
    setBusy(true);
    const { id, created_at, updated_at, organization_id, source_item_id, ...rest } = f;
    void created_at; void updated_at; void organization_id; void source_item_id;
    const construction = saved ? ({ ...saved, name: f.name.trim().slice(0, 120) } as never) : rest.config;
    const up = await supabase.from("library_items").update({ ...rest, config: construction, version: f.version + 1 }).eq("id", id);
    let error = up.error;
    if (!error && removed.length) error = (await supabase.from("library_item_components").delete().in("id", removed)).error;
    if (!error && costs) {
      const payload = rows.map((r, i) => ({
        id: r.id, item_id: id, organization_id: orgId, kind: r.kind, label: r.label, material_slot: r.material_slot, material_id: r.material_id,
        hardware_id: r.hardware_id, labor_operation_id: r.labor_operation_id, quantity_formula: r.quantity_formula, unit_cost: r.unit_cost, sort: i,
      }));
      if (payload.length) error = (await supabase.from("library_item_components").upsert(payload)).error;
    }
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["lib"] });
    toast.success("Saved");
  }
  async function remove() {
    if (!window.confirm("Delete this item from your library?")) return;
    const { error } = await supabase.from("library_items").update({ deleted_at: new Date().toISOString() }).eq("id", itemId);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["lib", "items"] });
    navigate({ to: "/library" });
  }

  const frontColor = mats.data?.find((m) => m.id === slots["front"])?.color;
  const dimPatch = (w: number, h: number, d: number) => ({ width_mm: w, width_min: Math.min(f.width_min, w), width_max: Math.max(f.width_max, w), height_mm: h, height_min: Math.min(f.height_min, h), height_max: Math.max(f.height_max, h), depth_mm: d, depth_min: Math.min(f.depth_min, d), depth_max: Math.max(f.depth_max, d) });
  const applyConfig = (next: CabinetConfig, extra: Partial<Item> = {}) => { const n = countComponents(next); setF((p) => (p ? { ...p, ...extra, config: next as never, door_count: n.doors, drawer_count: n.drawers, shelf_count: n.shelves } : p)); };
  const placed = config ? { ...placeItem(f, base.rooms[0]?.id ?? PREVIEW_ID), id: PREVIEW_ID, w: sample.w, h: sample.h, d: sample.d, config } : null;
  const scene: Scene | null = placed ? { ...base, items: [placed] } : null;
  function fromScene(next: Scene) {
    const it = next.items[0]; if (!it || !it.config) return;
    setSample({ w: it.w, h: it.h, d: it.d });
    applyConfig(it.config, { ...dimPatch(it.w, it.h, it.d), material_slots: it.slots });
  }
  function replaceType(key: string) {
    const preset = PRESETS.find((x) => `preset:${x.key}` === key); if (!preset) return;
    const same = preset.mount === mount, dims = { w: preset.w, h: preset.h ?? (same ? sample.h : SIZES[preset.mount].h), d: preset.d ?? (same ? sample.d : SIZES[preset.mount].d) };
    setSample(dims); setOpen([]);
    applyConfig(presetConfig(preset, dims), { ...dimPatch(dims.w, dims.h, dims.d), mount: preset.mount });
  }
  const tone = (slot: string) => mats.data?.find((m) => m.id === slots[slot])?.color;
  const colors: Partial<Record<Role, string>> = {};
  for (const [role, slot] of [["front", "front"], ["carcass", "carcass"], ["interior", "interior"], ["shelf", "shelf"], ["back", "back"], ["plinth", "plinth"], ["handle", "handle"]] as const) {
    const c = config?.colors[role] ?? tone(slot) ?? (role === "interior" || role === "shelf" || role === "back" ? tone("carcass") : role === "plinth" ? tone("front") : undefined);
    if (c) colors[role] = c;
  }
  const moverIds = built?.movers.map((m) => m.id) ?? [];
  const lines = config ? hardwareList(config, sample, mount) : [];
  function hardwareToCosts() {
    let added = 0, updated = 0;
    setRows((rs) => {
      const next = [...rs];
      for (const l of lines) {
        const at = next.findIndex((r) => r.kind === "hardware" && r.label === l.name), found = at >= 0 ? next[at] : undefined;
        if (found) { if (found.quantity_formula !== l.formula) { next[at] = { ...found, quantity_formula: l.formula }; updated++; } }
        else { next.push({ id: crypto.randomUUID(), item_id: itemId, organization_id: orgId, kind: "hardware", label: l.name, material_slot: null, material_id: null, hardware_id: l.hardwareId ?? null, labor_operation_id: null, quantity_formula: l.formula, unit_cost: null, sort: next.length, _new: true }); added++; }
      }
      return next;
    });
    toast.success(`Beslaglijst overgenomen: ${lines.length} regels. Koppel per regel een artikel of prijs en bewaar.`);
    void added; void updated;
  }

  return (
    <>
      <Link to="/library" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Library</Link>
      <PageHeader title={f.name} description={`${f.sku ?? "No SKU"} · version ${f.version}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={item?.organization_id ? "default" : "secondary"}>{item?.organization_id ? "My library" : "Starter library"}</Badge>
          {can("library.manage") && <Button variant="outline" size="sm" onClick={duplicate}><Copy /> {editable ? "Duplicate" : "Duplicate to edit"}</Button>}
          {editable && <Button variant="ghost" size="sm" onClick={remove}><Trash2 /> Delete</Button>}
          {editable && <Button size="sm" onClick={save} disabled={busy}>Save</Button>}
        </div>
      </PageHeader>

      {isCabinet && config && built && scene && placed && (
        <Card className="mb-6 overflow-hidden">
          <CardHeader className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="min-w-0"><CardTitle className="text-lg">Kastbouwer</CardTitle><p className="text-sm text-muted-foreground">Stel de kast op, kies verbindingen en beslag en bekijk het resultaat in 3D. {saved ? "" : "Nog niet opgebouwd: dit is een voorstel uit de artikelgegevens."}</p></div>
            {costs && editable && <Button type="button" size="sm" variant="outline" onClick={hardwareToCosts}><ListPlus /> Beslaglijst naar kostprijs</Button>}
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-md bg-muted p-1" role="group" aria-label="Weergave">
                  {([[false, "Massief"], [true, "Doorzicht"]] as const).map(([v, text]) => <button key={text} type="button" aria-pressed={xray === v} className={`rounded px-2.5 py-1 text-xs font-medium ${xray === v ? "bg-background shadow-xs" : "text-muted-foreground"}`} onClick={() => setXray(v)}>{text}</button>)}
                </div>
                <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} />Verbindingen en poten tonen</label>
                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setOpen(moverIds.map((m) => `${PREVIEW_ID}:${m}`))}><DoorOpen /> Alles open</Button>
                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setOpen([])}><DoorClosed /> Alles dicht</Button>
                <label className="flex min-w-40 flex-1 items-center gap-2 text-xs">Uit elkaar<Slider aria-label="Onderdelen uit elkaar" min={0} max={1} step={0.05} value={[explode]} onValueChange={([v]) => setExplode(v ?? 0)} /></label>
              </div>
              <div className="relative h-[420px] overflow-hidden rounded-md border border-border lg:h-[560px]">
                <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">3D-weergave laden…</p>}>
                  <CabinetPreview built={built} dims={sample} colors={colors} xray={xray} explode={explode} onHover={setHover}
                    open={open.map((k) => k.slice(PREVIEW_ID.length + 1))} onToggle={(m) => { const key = `${PREVIEW_ID}:${m}`; setOpen((o) => (o.includes(key) ? o.filter((x) => x !== key) : [...o, key])); }} />
                </Suspense>
                <p className="pointer-events-none absolute left-2 top-2 rounded bg-background/85 px-2 py-1 text-xs">{hover ?? `${sample.w} × ${sample.h} × ${sample.d} mm · klik op een deur of lade om ze te openen`}</p>
                {xray && <p className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-3 rounded bg-background/85 px-2 py-1 text-[11px]"><span><i className="mr-1 inline-block size-2 rounded-full" style={{ background: "#e07b1a" }} />hout (deuvel, lamello, domino)</span><span><i className="mr-1 inline-block size-2 rounded-full" style={{ background: "#2563eb" }} />metaal (excenter, schroef, scharnier)</span><span><i className="mr-1 inline-block size-2 rounded-full" style={{ background: "#7c3aed" }} />kunststof (Clamex, poten)</span></p>}
              </div>
              {built.warnings.length > 0 && <div className="rounded-md border border-destructive/40 p-2">{built.warnings.map((n) => <p key={n} className="flex gap-1 text-xs text-destructive"><TriangleAlert className="mt-0.5 size-3 shrink-0" />{n}</p>)}</div>}
            </div>
            <div className="min-w-0 lg:max-h-[640px] lg:overflow-y-auto lg:pr-1">
              <CabinetConfigurator library item={placed} scene={scene} materials={mats.data ?? []} selected={[PREVIEW_ID]} readonly={!editable} onChange={fromScene} open={open} onOpen={setOpen} onType={replaceType} catalogue={(hw.data ?? []).map((x) => ({ id: x.id, name: x.name }))} />
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <fieldset disabled={!editable} className="min-w-0 space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-lg">Details</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <F label="Name" id="nm"><Input id="nm" value={f.name} onChange={(e) => set("name", e.target.value)} /></F>
              <F label="SKU" id="sku"><Input id="sku" value={f.sku ?? ""} onChange={(e) => set("sku", e.target.value || null)} /></F>
              <F label="Category" id="cat">
                <Select value={f.category_id ?? NONE} onValueChange={(v) => set("category_id", v === NONE ? null : v)} disabled={!editable}>
                  <SelectTrigger id="cat"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>None</SelectItem>{cats.data?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </F>
              <F label="Collection" id="col">
                <Select value={f.collection_id ?? NONE} onValueChange={(v) => set("collection_id", v === NONE ? null : v)} disabled={!editable}>
                  <SelectTrigger id="col"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>None</SelectItem>{cols.data?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </F>
              <F label="Mounting" id="mount">
                <Select value={f.mount} onValueChange={(v) => set("mount", v)} disabled={!editable}>
                  <SelectTrigger id="mount"><SelectValue /></SelectTrigger>
                  <SelectContent>{["floor", "wall", "tall", "worktop", "free"].map((m) => <SelectItem key={m} value={m} className="capitalize">{m}</SelectItem>)}</SelectContent>
                </Select>
              </F>
              <F label="Tags (comma separated)" id="tags"><Input id="tags" value={f.tags.join(", ")} onChange={(e) => set("tags", e.target.value.split(",").map((t) => t.trim()).filter(Boolean))} /></F>
              <div className="sm:col-span-2"><F label="Description" id="desc"><Textarea id="desc" rows={2} value={f.description ?? ""} onChange={(e) => set("description", e.target.value || null)} /></F></div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-lg">Parametric dimensions (mm)</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="hidden grid-cols-[90px_repeat(4,minmax(0,1fr))] gap-2 text-xs text-muted-foreground sm:grid"><span /><span>Default</span><span>Min</span><span>Max</span><span>Step</span></div>
              {(["width", "height", "depth"] as const).map((d) => (
                <div key={d} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[90px_repeat(4,minmax(0,1fr))]">
                  <span className="text-sm capitalize">{d}</span>
                  <Input aria-label={`${d} default`} type="number" value={f[`${d}_mm`]} onChange={num(`${d}_mm`)} />
                  <Input aria-label={`${d} min`} type="number" value={f[`${d}_min`]} onChange={num(`${d}_min`)} />
                  <Input aria-label={`${d} max`} type="number" value={f[`${d}_max`]} onChange={num(`${d}_max`)} />
                  <Input aria-label={`${d} step`} type="number" value={f[`${d}_step`]} onChange={num(`${d}_step`)} />
                </div>
              ))}
              <div className="grid grid-cols-3 gap-3 pt-2">
                <F label="Doors" id="doors"><Input id="doors" type="number" min={0} value={f.door_count} onChange={num("door_count")} /></F>
                <F label="Drawers" id="drawers"><Input id="drawers" type="number" min={0} value={f.drawer_count} onChange={num("drawer_count")} /></F>
                <F label="Shelves" id="shelves"><Input id="shelves" type="number" min={0} value={f.shelf_count} onChange={num("shelf_count")} /></F>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-lg">Material slots</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {Object.keys(SLOT_KINDS).map((slot) => {
                const opts = (mats.data ?? []).filter((m) => SLOT_KINDS[slot]!.includes(m.kind));
                return (
                  <F key={slot} label={slot[0]!.toUpperCase() + slot.slice(1)} id={`slot-${slot}`}>
                    <Select value={slots[slot] ?? NONE} disabled={!editable} onValueChange={(v) => {
                      const next = { ...slots };
                      if (v === NONE) delete next[slot]; else next[slot] = v;
                      set("material_slots", next);
                    }}>
                      <SelectTrigger id={`slot-${slot}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>Not used</SelectItem>
                        {opts.map((m) => <SelectItem key={m.id} value={m.id}><span className="mr-2 inline-block size-3 rounded-sm align-middle" style={{ background: m.color }} />{m.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </F>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-lg">Files</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Product image</Label>
                {image.data ? <img src={image.data} alt="" className="h-32 rounded-md object-cover" /> : <p className="text-sm text-muted-foreground">No image</p>}
                {editable && <><F label="Image URL" id="product-image-url"><Input id="product-image-url" placeholder="https://… direct image URL" value={f.image_path && !/^[0-9a-f-]{36}\//i.test(f.image_path) ? f.image_path : ""} onChange={(e) => set("image_path", e.target.value.trim() || null)} /></F><p className="text-xs text-muted-foreground">Paste an image link or upload a file. Save to keep your changes.</p><div className="flex flex-wrap gap-2"><FileButton accept="image/*" onFile={(file) => upload("image", file)} label="Upload image" />{f.image_path && <Button variant="outline" onClick={() => set("image_path", null)}>Remove image</Button>}</div></>}
              </div>
              <div className="space-y-2">
                <Label>3D model (GLB)</Label>
                <p className="text-sm text-muted-foreground">{f.glb_path ? "Model uploaded" : "Uses the parametric model"}</p>
                {editable && <FileButton accept=".glb,model/gltf-binary" onFile={(file) => upload("glb", file)} label="Upload GLB (max 25 MB)" />}
              </div>
            </CardContent>
          </Card>

          {costs ? (
            <Card>
              <CardHeader className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
                <CardTitle className="text-lg">Cost structure</CardTitle>
                {editable && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setRows((r) => [...r, { id: crypto.randomUUID(), item_id: itemId, organization_id: orgId, kind: "hardware", label: "New part", material_slot: null, material_id: null, hardware_id: null, labor_operation_id: null, quantity_formula: "1", unit_cost: null, sort: r.length, _new: true }])}><Plus /> Add part</Button>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  Variables: {FORMULA_VARS.map((v) => <code key={v.name} title={v.label} className="mr-1.5">{v.name}</code>)} · Functions: {FUNCTIONS.join(", ")}
                </p>
                {rows.map((r) => {
                  const err = validate(r.quantity_formula, FORMULA_VAR_NAMES);
                  const line = result?.lines.find((l) => l.id === r.id);
                  return (
                    <div key={r.id} className="grid gap-2 rounded-md border border-border p-3 md:grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)_auto]">
                      <Select value={r.kind} onValueChange={(v) => setRow(r.id, { kind: v, material_slot: null, material_id: null, hardware_id: null, labor_operation_id: null })} disabled={!editable}>
                        <SelectTrigger aria-label="Part type"><SelectValue /></SelectTrigger>
                        <SelectContent>{["material", "hardware", "labor", "other"].map((k) => <SelectItem key={k} value={k} className="capitalize">{k === "labor" ? "Labour" : k}</SelectItem>)}</SelectContent>
                      </Select>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Input aria-label="Part name" value={r.label} onChange={(e) => setRow(r.id, { label: e.target.value })} />
                        <SourceSelect row={r} editable={editable} mats={mats.data ?? []} hw={hw.data ?? []} lab={lab.data ?? []} onChange={(p) => setRow(r.id, p)} />
                      </div>
                      <div className="space-y-1">
                        <Input aria-label="Quantity formula" className="font-mono text-xs" aria-invalid={!!err} value={r.quantity_formula} onChange={(e) => setRow(r.id, { quantity_formula: e.target.value })} />
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-xs">
                          <span className={err || line?.error ? "text-destructive" : "text-muted-foreground"}>{err ?? line?.error ?? `= ${line?.quantity.toDecimalPlaces(4).toString()} ${line?.unit ?? ""}`}</span>
                          <span className="font-medium">{line ? eur(line.total) : ""}</span>
                        </div>
                      </div>
                      <div className="flex items-start gap-1">
                        <Input aria-label="Unit cost override" placeholder="€ override" className="w-24" inputMode="decimal" value={r.unit_cost ?? ""} onChange={(e) => { const v = e.target.value.replace(",", "."); setRow(r.id, { unit_cost: v === "" || Number.isNaN(Number(v)) ? null : Number(v) }); }} />
                        {editable && <Button type="button" size="icon" variant="ghost" aria-label="Remove part" onClick={() => { setRows((rs) => rs.filter((x) => x.id !== r.id)); if (!r._new) setRemoved((x) => [...x, r.id]); }}><Trash2 /></Button>}
                      </div>
                    </div>
                  );
                })}
                {rows.length === 0 && <p className="text-sm text-muted-foreground">No parts yet.</p>}
              </CardContent>
            </Card>
          ) : (
            <Card className="p-6 text-sm text-muted-foreground">Cost prices are hidden for your role.</Card>
          )}
        </fieldset>

        <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start">
          <Card>
            <CardContent className="space-y-4 p-5">
              <CabinetElevation w={sample.w} h={sample.h} doors={f.door_count} drawers={f.drawer_count} mount={f.mount} color={frontColor} className="mx-auto h-44" />
              {(["w", "h", "d"] as const).map((k) => {
                const d = k === "w" ? "width" : k === "h" ? "height" : "depth";
                const mn = f[`${d}_min`], mx = f[`${d}_max`], st = Math.max(1, f[`${d}_step`]);
                return (
                  <div key={k} className="space-y-1.5">
                    <div className="flex justify-between text-sm"><span className="capitalize">{d}</span><span className="font-mono">{sample[k]} mm</span></div>
                    <Slider aria-label={`Sample ${d}`} min={mn} max={Math.max(mn, mx)} step={st} value={[sample[k]]} onValueChange={([v]) => setSample((s) => ({ ...s, [k]: clampDimension(v ?? mn, mn, mx, st) }))} />
                  </div>
                );
              })}
            </CardContent>
          </Card>
          {costs && result && (
            <Card>
              <CardHeader><CardTitle className="text-lg">Price at these dimensions</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {(["material", "hardware", "labor", "other"] as const).map((k) => (
                  <div key={k} className="flex justify-between"><span className="capitalize text-muted-foreground">{k === "labor" ? "Labour" : k}</span><span>{eur(result.byKind[k])}</span></div>
                ))}
                <div className="flex justify-between border-t border-border pt-2 font-medium"><span>Cost price</span><span>{eur(result.cost)}</span></div>
                <div className="flex justify-between text-muted-foreground"><span>Markup</span><span>{result.markupPct.toString()}%</span></div>
                <div className="flex justify-between font-display text-2xl"><span>Sales price</span><span>{eur(result.sales)}</span></div>
                <p className="text-xs text-muted-foreground">Excl. VAT · {org.rounding_mode === "per_total" ? "rounded on total" : "rounded per line"}{result.errors ? ` · ${result.errors} part(s) need attention` : ""}</p>
              </CardContent>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}

function SourceSelect({ row, editable, mats, hw, lab, onChange }: {
  row: Draft; editable: boolean; mats: { id: string; name: string }[]; hw: { id: string; name: string }[]; lab: { id: string; name: string }[]; onChange: (p: Partial<Draft>) => void;
}) {
  if (row.kind === "other") return <Input disabled value="Uses unit cost override" aria-label="Source" />;
  if (row.kind === "material") {
    const value = row.material_id ? `m:${row.material_id}` : row.material_slot ? `s:${row.material_slot}` : NONE;
    return (
      <Select value={value} disabled={!editable} onValueChange={(v) => onChange(v.startsWith("s:") ? { material_slot: v.slice(2), material_id: null } : v.startsWith("m:") ? { material_id: v.slice(2), material_slot: null } : { material_id: null, material_slot: null })}>
        <SelectTrigger aria-label="Material source"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Choose…</SelectItem>
          {Object.keys(SLOT_KINDS).map((s) => <SelectItem key={s} value={`s:${s}`}>Slot: {s}</SelectItem>)}
          {mats.map((m) => <SelectItem key={m.id} value={`m:${m.id}`}>{m.name}</SelectItem>)}
        </SelectContent>
      </Select>
    );
  }
  const list = row.kind === "hardware" ? hw : lab;
  const val = (row.kind === "hardware" ? row.hardware_id : row.labor_operation_id) ?? NONE;
  return (
    <Select value={val} disabled={!editable} onValueChange={(v) => onChange(row.kind === "hardware" ? { hardware_id: v === NONE ? null : v } : { labor_operation_id: v === NONE ? null : v })}>
      <SelectTrigger aria-label="Source"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value={NONE}>Choose…</SelectItem>{list.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function F({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function FileButton({ accept, label, onFile }: { accept: string; label: string; onFile: (f: File) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-secondary">
      <Upload className="size-4" /> {label}
      <input type="file" accept={accept} className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) onFile(file); e.target.value = ""; }} />
    </label>
  );
}
