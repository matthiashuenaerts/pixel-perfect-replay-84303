import { currentLocale, tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import Decimal from "decimal.js";
import { Copy, Download, Layers, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/AppShell";
import { ArticlePicker } from "@/components/library/HardwareLinks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { HARDWARE_CSV_TEMPLATE, hardwareCsvRows, type HardwareCsvRow } from "@/lib/hardware-csv";
import { download, hardwarePartsQuery, hardwareQuery, suppliersQuery, toCsv } from "@/lib/library";
import { useActiveOrg } from "@/lib/org";
import { CATEGORY_KEYS, HARDWARE_CATEGORIES, articleMap, categoryOf, isSet, partsOf, setPrice, type Article } from "@/lib/planner/hardware";
import { HINGE_COMBINATIONS } from "@/lib/planner/cabinet";
import { HingePreview } from "@/components/app/HingePreview";
import { HingeDrillTemplate } from "@/components/app/HingeDrillTemplate";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/hardware")({
  head: () => ({ meta: [...pageMeta(tr("Hardware"), tr("Manage hardware, fittings and accessory prices for KitchenFlow cabinet calculations."))] }),
  validateSearch: (s: Record<string, unknown>): { q?: string; cat?: string } => ({ ...(typeof s["q"] === "string" && s["q"] ? { q: s["q"] } : {}), ...(typeof s["cat"] === "string" && s["cat"] ? { cat: s["cat"] } : {}) }),
  component: Page,
});

const NONE = "__none", SETS = "sets", UNITS = ["piece", "m", "m2", "set", "pair", "box"];
const eur = (v: Decimal.Value) => `€ ${new Decimal(v).toFixed(2)}`;
type Draft = { id?: string; name: string; sku: string; category: string; supplier_id: string; unit_price: string; unit: string; parts: { part_id: string; quantity: string }[] };
const number = (text: string) => { try { const d = new Decimal(text.trim().replace(",", ".") || "0"); return d.isFinite() ? d : null; } catch { return null; } };

function Page() {
  const { org, can } = useActiveOrg();
  const orgId = org?.id ?? "", qc = useQueryClient();
  const search = Route.useSearch(), navigate = Route.useNavigate();
  const rows = useQuery({ ...hardwareQuery(orgId), enabled: !!org });
  const parts = useQuery({ ...hardwarePartsQuery(orgId), enabled: !!org });
  const sup = useQuery({ ...suppliersQuery(orgId), enabled: !!org });
  const [edit, setEdit] = useState<Draft | null>(null), [busy, setBusy] = useState(false);
  const [importRows, setImportRows] = useState<HardwareCsvRow[] | null>(null), fileRef = useRef<HTMLInputElement>(null);
  const [hingeDetail, setHingeDetail] = useState<string | null>(null);
  const imgKey = `hw-images:${orgId}`;
  const [hwImages, setHwImages] = useState<Record<string, string>>(() => { try { return JSON.parse(localStorage.getItem(imgKey) || "{}"); } catch { return {}; } });
  const saveHwImage = (id: string, dataUrl: string | null) => { setHwImages((prev) => { const next = { ...prev }; if (dataUrl) next[id] = dataUrl; else delete next[id]; try { localStorage.setItem(imgKey, JSON.stringify(next)); } catch {} return next; }); };
  const pickHwImage = (id: string, file: File) => { if (!file.type.startsWith("image/")) { toast.error(tr("Choose an image file")); return; } if (file.size > 2 * 1024 * 1024) { toast.error(tr("Image is too large (max 2 MB)")); return; } const r = new FileReader(); r.onload = () => { if (typeof r.result === "string") saveHwImage(id, r.result); }; r.readAsDataURL(file); };
  type Drill = { edgeOffset:number; tab:number; cupDia:number; cupDepth:number; screwSpacing:number; plateHoleSpacing:number; plateFrontOffset:number };
  const drillDefaults: Drill = { edgeOffset: 90, tab: 3, cupDia: 35, cupDepth: 12.5, screwSpacing: 45, plateHoleSpacing: 32, plateFrontOffset: 37 };
  const drillKey = `hw-drill:${orgId}`;
  const [hwDrills, setHwDrills] = useState<Record<string, Drill>>(() => { try { return JSON.parse(localStorage.getItem(drillKey) || "{}"); } catch { return {}; } });
  const setHwDrill = (id: string, patch: Partial<Drill>) => { setHwDrills((prev) => { const next = { ...prev, [id]: { ...(prev[id] ?? drillDefaults), ...patch } }; try { localStorage.setItem(drillKey, JSON.stringify(next)); } catch {} return next; }); };
  type Tech = { minDoorThickness:number; maxDoorThickness:number; recommendedDoorThickness:number; hingeCountRule:string; mountingHeightTop:number; mountingHeightBottom:number; minDoorWidth:number; maxDoorWidth:number; notes:string; model3d:string };
  const techDefaults: Tech = { minDoorThickness:16, maxDoorThickness:24, recommendedDoorThickness:18, hingeCountRule:"2 tot 900mm, 3 tot 1600mm, 4 tot 2000mm, 5 tot 2400mm deurhoogte; +1 bij deurbreedte >= 600mm", mountingHeightTop:100, mountingHeightBottom:100, minDoorWidth:300, maxDoorWidth:600, notes:"Controleer altijd de exacte Blum artikelspecificatie voor productie.", model3d:"71B3550" };
  const techKey = `hw-tech:${orgId}`;
  const [hwTech, setHwTech] = useState<Record<string, Tech>>(() => { try { return JSON.parse(localStorage.getItem(techKey) || "{}"); } catch { return {}; } });
  const setTech = (id: string, patch: Partial<Tech>) => { setHwTech((prev) => { const next = { ...prev, [id]: { ...(prev[id] ?? techDefaults), ...patch } }; try { localStorage.setItem(techKey, JSON.stringify(next)); } catch {} return next; }); };
  const articles: Article[] = rows.data ?? [], sets = parts.data ?? [], map = useMemo(() => articleMap(articles), [articles]);
  if (!org) return null;
  if (!can("costs.view")) return <><PageHeader title={tr("Hardware & accessories")} /><p className="text-muted-foreground">{tr("Prices are hidden for your role.")}</p></>;
  const canEdit = can("library.manage"), q = (search.q ?? "").toLowerCase(), cat = search.cat ?? "all";
  const counts = new Map<string, number>(); for (const a of articles) counts.set(categoryOf(a.category), (counts.get(categoryOf(a.category)) ?? 0) + 1);
  const setCount = articles.filter((a) => isSet(a.id, sets)).length;
  const shown = articles.filter((a) => (cat === "all" ? true : cat === SETS ? isSet(a.id, sets) : categoryOf(a.category) === cat)).filter((a) => !q || a.name.toLowerCase().includes(q) || (a.sku ?? "").toLowerCase().includes(q));
  const go = (patch: { q?: string; cat?: string }) => navigate({ to: ".", search: (prev) => { const next = { ...prev, ...patch }; return { ...(next.q ? { q: next.q } : {}), ...(next.cat && next.cat !== "all" ? { cat: next.cat } : {}) }; }, replace: true });
  const draft = (a?: Article & { supplier_id?: string | null }, copy = false): Draft => ({
    ...(a && !copy ? { id: a.id } : {}), name: a ? (copy ? `${a.name}` : a.name) : "", sku: a?.sku ?? "", category: a ? categoryOf(a.category) : cat !== "all" && cat !== SETS ? cat : "hinge",
    supplier_id: a?.supplier_id ?? NONE, unit_price: a ? new Decimal(a.unit_price).toString() : "0", unit: a?.unit ?? "piece",
    parts: a ? partsOf(a.id, sets).map((p) => ({ part_id: p.part_id, quantity: new Decimal(p.quantity).toString() })) : [],
  });
  const draftTotal = (d: Draft) => d.parts.reduce((sum, p) => sum.plus(setPrice(p.part_id, map, sets, new Set(d.id ? [d.id] : [])).times(number(p.quantity) ?? 0)), number(d.unit_price) ?? new Decimal(0));

  async function readCsv(file: File) {
    try { setImportRows(hardwareCsvRows(await file.text(), sup.data ?? [], articles.filter((a) => a.organization_id === orgId && a.sku).map((a) => a.sku ?? ""))); } catch (e) { toast.error(e instanceof Error ? e.message : tr("Could not read CSV")); }
    if (fileRef.current) fileRef.current.value = "";
  }
  async function importCsv() {
    if (!importRows) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("import_hardware_csv", { _org: orgId, _rows: importRows });
    setBusy(false);
    if (error) { toast.error(tr`Import failed; nothing was changed. ${error.message}`); return; }
    const done = (data ?? {}) as { created?: number; updated?: number };
    await qc.invalidateQueries({ queryKey: ["lib", "hardware"] });
    setImportRows(null); toast.success(tr`${done.created ?? 0} new articles added, ${done.updated ?? 0} prices updated`);
  }
  async function save() {
    if (!edit) return;
    const price = number(edit.unit_price);
    if (!edit.name.trim()) { toast.error(tr("Name is required")); return; }
    if (!price || price.isNegative()) { toast.error(tr("Price must be a number of 0 or more")); return; }
    for (const p of edit.parts) { const n = number(p.quantity); if (!n || n.lte(0)) { toast.error(tr("Every sub-article needs a quantity above 0")); return; } }
    setBusy(true);
    const payload = { organization_id: orgId, name: edit.name.trim(), sku: edit.sku.trim() || null, category: edit.category, supplier_id: edit.supplier_id === NONE ? null : edit.supplier_id, unit_price: Number(price.toFixed(4)), unit: edit.unit };
    let id = edit.id, error: { message: string; code?: string } | null = null;
    if (id) error = (await supabase.from("hardware").update(payload).eq("id", id)).error;
    else { const res = await supabase.from("hardware").insert(payload).select("id").single(); error = res.error; id = res.data?.id; }
    if (!error && id) {
      const hid: string = id;
      error = (await supabase.from("hardware_parts").delete().eq("hardware_id", hid)).error;
      if (!error && edit.parts.length) error = (await supabase.from("hardware_parts").insert(edit.parts.map((p, i) => ({ organization_id: orgId, hardware_id: hid, part_id: p.part_id, quantity: Number((number(p.quantity) ?? new Decimal(1)).toFixed(4)), sort: i })))).error;
    }
    setBusy(false);
    if (error) { toast.error(error.code === "23505" ? tr("This SKU is already used by another article") : error.message); return; }
    await qc.invalidateQueries({ queryKey: ["lib", "hardware"] });
    setEdit(null); toast.success(tr("Saved"));
  }
  async function remove(a: Article) {
    const used = sets.filter((p) => p.part_id === a.id).length;
    if (!window.confirm(used ? tr`"${a.name}" is part of ${used} set(s). Delete it anyway?` : tr`Delete "${a.name}"?`)) return;
    const { error } = await supabase.from("hardware").update({ deleted_at: new Date().toISOString() }).eq("id", a.id);
    if (error) { toast.error(error.message); return; }
    if (used) await supabase.from("hardware_parts").delete().eq("part_id", a.id);
    await qc.invalidateQueries({ queryKey: ["lib", "hardware"] });
  }
  const chip = (key: string, label: string, n: number) => <button key={key} type="button" aria-pressed={cat === key} onClick={() => go({ cat: key })}
    className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm ${cat === key ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}><span className="min-w-0 truncate">{tx(label)}</span><span className="text-xs opacity-70">{tx(n)}</span></button>;

  return (
    <>
      <PageHeader title={tr("Hardware & accessories")} description={tr("Every fitting a cabinet uses comes from this list. Combine articles into a set (a hinge with its mounting plate and cover cap) and the set price is used wherever you pick it.")}>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => download("hardware-template.csv", HARDWARE_CSV_TEMPLATE)}><Download /> {tr("CSV template")}</Button>
          <Button variant="outline" size="sm" disabled={!shown.length} onClick={() => download("hardware.csv", toCsv(shown.map((a) => ({ sku: a.sku ?? "", name: a.name, category: categoryOf(a.category), price: new Decimal(a.unit_price).toFixed(4), unit: a.unit }))))}><Download /> {tr("Export CSV")}</Button>
          {canEdit && <><Button variant="outline" size="sm" disabled={busy || rows.isLoading || sup.isLoading} onClick={() => fileRef.current?.click()}><Upload /> {tr("Import CSV")}</Button><input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void readCsv(f); }} />
            <Button size="sm" onClick={() => setEdit(draft())}><Plus /> {tr("New article")}</Button></>}
        </div>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav aria-label={tr("Hardware categories")} className="grid grid-cols-2 gap-1 self-start sm:grid-cols-3 lg:grid-cols-1">
          {chip("all", "All articles", articles.length)}
          {chip(SETS, "Combined articles (sets)", setCount)}
          {CATEGORY_KEYS.filter((k) => counts.get(k) || k === cat).map((k) => chip(k, HARDWARE_CATEGORIES[k].en, counts.get(k) ?? 0))}
        </nav>
        <div className="min-w-0 space-y-3">
          <Input aria-label={tr("Search hardware")} placeholder={tr("Search by name or SKU")} value={search.q ?? ""} onChange={(e) => go({ q: e.target.value })} className="max-w-sm" />
          {(cat === SETS || cat === "all" || cat === "hinge") && <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
              <div><h3 className="text-sm font-semibold">{tr("Combined hardware - Hinges")}</h3><p className="text-xs text-muted-foreground">{tr("Standard hinge combinations. Click to open details and 3D view.")}</p></div>
              <Badge variant="secondary">{HINGE_COMBINATIONS.length}</Badge>
            </div>
            <div className="divide-y">
              {HINGE_COMBINATIONS.map((c:any) => { const img = hwImages[c.id]; return <button key={c.id} type="button" className={`flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/40 ${c.id === "comb_blum_110_onyx_h" ? "bg-primary/5" : ""}`} onClick={() => setHingeDetail(c.id)}>
                <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/30">{img ? <img src={img} alt={tx(c.name)} className="h-full w-full object-cover" /> : <div className="text-[9px] text-muted-foreground text-center px-1">{c.finish === "onyx" ? "ONYX" : "Ni"}</div>}</div>
                <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate text-sm font-medium">{tx(c.name)}</p>{c.id === "comb_blum_110_onyx_h" && <Badge className="shrink-0">{tr("Standard")}</Badge>}</div><p className="truncate text-xs text-muted-foreground">{tx(c.article)}</p></div>
                <span className="text-xs text-muted-foreground">{c.finish === "onyx" ? "ONYX" : "Nickel"}</span>
              </button>; })}
            </div>
          </Card>}

          <Card className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead className="w-14">{tr("Image")}</TableHead><TableHead>{tr("Name")}</TableHead><TableHead>{tr("SKU")}</TableHead><TableHead>{tr("Category")}</TableHead><TableHead className="text-right">{tr("Own price")}</TableHead><TableHead className="text-right">{tr("Price incl. sub-articles")}</TableHead><TableHead>{tr("Unit")}</TableHead><TableHead>{tr("Source")}</TableHead><TableHead className="sr-only">{tr("Actions")}</TableHead></TableRow></TableHeader>
              <TableBody>
                {shown.map((a) => {
                  const sub = partsOf(a.id, sets), own = a.organization_id === orgId;
                  const img = hwImages[a.id];
                  return <TableRow key={a.id}>
                    <TableCell><div className="flex size-10 items-center justify-center overflow-hidden rounded-md border bg-muted/30">{img ? <img src={img} alt={tx(a.name)} className="h-full w-full object-cover" /> : <span className="text-[9px] text-muted-foreground">—</span>}</div></TableCell>
                    <TableCell className="min-w-56"><p className="font-medium">{tx(a.name)}{sub.length > 0 && <Badge variant="secondary" className="ml-2"><Layers className="size-3" /> {tr("Set of")} {tx(sub.length)}</Badge>}</p>
                      {sub.length > 0 && <p className="text-xs text-muted-foreground">{sub.map((p) => `${new Decimal(p.quantity).toString()} × ${map.get(p.part_id)?.name ?? "removed article"}`).join(" · ")}</p>}</TableCell>
                    <TableCell className="text-muted-foreground">{tx(a.sku) ?? "—"}</TableCell>
                    <TableCell>{tx(HARDWARE_CATEGORIES[categoryOf(a.category)][currentLocale() === "nl" ? "nl" : "en"])}</TableCell>
                    <TableCell className="text-right font-mono">{eur(a.unit_price)}</TableCell>
                    <TableCell className="text-right font-mono font-medium">{eur(setPrice(a.id, map, sets))}</TableCell>
                    <TableCell>{tx(a.unit)}</TableCell>
                    <TableCell><Badge variant={own ? "default" : "outline"}>{own ? tr("Mine") : tr("Starter")}</Badge></TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      {canEdit && <Button size="icon" variant="ghost" title={tr("Copy to a new article")} aria-label={tr`Copy ${a.name}`} onClick={() => setEdit(draft(a, true))}><Copy /></Button>}
                      {canEdit && own && <Button size="icon" variant="ghost" aria-label={tr`Edit ${a.name}`} onClick={() => setEdit(draft(a))}><Pencil /></Button>}
                      {canEdit && own && <Button size="icon" variant="ghost" aria-label={tr`Delete ${a.name}`} onClick={() => remove(a)}><Trash2 /></Button>}
                    </TableCell>
                  </TableRow>;
                })}
                {!shown.length && <TableRow><TableCell colSpan={9} className="py-8 text-center text-muted-foreground">{rows.isLoading ? tr("Loading…") : articles.length ? tr("No articles match this search or category.") : tr("No hardware yet. Add your first article.")}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Card>
        </div>
      </div>

      <Dialog open={!!hingeDetail} onOpenChange={(o) => { if (!o) setHingeDetail(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto overflow-x-hidden sm:max-w-5xl">
          {(() => { const c:any = (HINGE_COMBINATIONS as any).find((x:any)=>x.id===hingeDetail); if(!c) return null; const img = hwImages[c.id]; const drill = { ...drillDefaults, ...(hwDrills[c.id] ?? {}) }; const tech = { ...techDefaults, ...(hwTech[c.id] ?? {}) }; const model = (tech.model3d || (String(c.system||"").includes("155") ? "71B7550" : "71B3550")) as "71B3550"|"71B7550";
            return <>
              <DialogHeader><DialogTitle>{tx(c.name)}</DialogTitle><DialogDescription>{tr("Combined hinge hardware (hinge + mounting plate + cover cap). Configure 3D, drill template and technical regulations.")}</DialogDescription></DialogHeader>
              <Tabs defaultValue="overview" className="w-full">
                <TabsList className="grid w-full grid-cols-3"><TabsTrigger value="overview">{tr("Overview / 3D")}</TabsTrigger><TabsTrigger value="drill">{tr("Drill template")}</TabsTrigger><TabsTrigger value="tech">{tr("Technical info")}</TabsTrigger></TabsList>
                <TabsContent value="overview" className="space-y-3 mt-3">
                  <HingePreview finish={c.finish} model={model} />
                  <div className="grid grid-cols-2 gap-2 text-sm"><div><p className="text-xs text-muted-foreground">{tr("Finish")}</p><p>{c.finish === "onyx" ? "ONYX" : "Nickel"}</p></div><div><p className="text-xs text-muted-foreground">{tr("Plate")}</p><p>{tx(c.plate)}</p></div><div className="col-span-2"><p className="text-xs text-muted-foreground">{tr("Articles")}</p><p className="font-mono text-xs">{tx(c.article)}</p></div></div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-2 rounded-md border p-3"><p className="text-sm font-medium">{tr("3D model")}</p><Label className="text-xs text-muted-foreground">{tr("Model file")}</Label><Select value={model} onValueChange={(v)=>setTech(c.id,{model3d:v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="71B3550">71B3550 (110°)</SelectItem><SelectItem value="71B7550">71B7550 (155°)</SelectItem></SelectContent></Select></div>
                    <div className="space-y-2 rounded-md border p-3"><p className="text-sm font-medium">{tr("List image")}</p><div className="flex items-center gap-3"><div className="flex size-16 items-center justify-center overflow-hidden rounded-md border bg-muted/30">{img ? <img src={img} alt={tx(c.name)} className="h-full w-full object-cover" /> : <span className="text-[10px] text-muted-foreground">{tr("No image")}</span>}</div><div className="flex flex-wrap gap-2"><label className="inline-flex cursor-pointer items-center rounded-md border px-3 py-2 text-sm hover:bg-muted"><input type="file" accept="image/*" className="hidden" onChange={(e)=>{ const f=e.target.files?.[0]; e.target.value=""; if(f) pickHwImage(c.id,f); }} />{tr("Upload image")}</label>{img && <Button variant="outline" onClick={() => saveHwImage(c.id, null)}>{tr("Remove image")}</Button>}</div></div></div>
                  </div>
                </TabsContent>
                <TabsContent value="drill" className="mt-3">
                  <div className="grid gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
                    <div className="space-y-2 rounded-md bg-muted/20 p-3"><p className="text-xs font-medium">{tr("Drill settings (variables)")}</p>
                      {([["edgeOffset","Edge offset (mm)"],["cupDia","Cup diameter Ø (mm)"],["cupDepth","Cup depth (mm)"],["tab","Tab K (mm)"],["screwSpacing","Screw spacing (mm)"],["plateHoleSpacing","Plate hole spacing (mm)"],["plateFrontOffset","Front offset (mm)"]] as const).map(([key,label]) => (
                        <div key={key} className="grid grid-cols-[1fr_96px] items-center gap-2"><Label className="text-[11px] text-muted-foreground">{tr(label)}</Label><Input className="h-8 text-xs" type="number" step="0.5" value={(drill as any)[key]} onChange={(e)=>setHwDrill(c.id, { [key]: Number(e.target.value) } as any)} /></div>
                      ))}
                      <Button variant="outline" size="sm" className="w-full" onClick={()=>setHwDrills((prev)=>{ const next={...prev}; delete next[c.id]; try{localStorage.setItem(drillKey, JSON.stringify(next));}catch{} return next; })}>{tr("Reset defaults")}</Button>
                    </div>
                    <div className="min-w-0 overflow-x-auto rounded-md border p-2"><HingeDrillTemplate compact finish={c.finish} edgeOffset={drill.edgeOffset} cupDia={drill.cupDia} cupDepth={drill.cupDepth} tab={drill.tab} screwSpacing={drill.screwSpacing} plateHoleSpacing={drill.plateHoleSpacing} plateFrontOffset={drill.plateFrontOffset} /></div>
                  </div>
                </TabsContent>
                <TabsContent value="tech" className="space-y-3 mt-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-2 rounded-md border p-3"><p className="text-sm font-medium">{tr("Door / mounting regulations")}</p>
                      <div className="grid grid-cols-2 gap-2">
                        <div><Label className="text-xs">{tr("Min door thickness (mm)")}</Label><Input type="number" value={tech.minDoorThickness} onChange={(e)=>setTech(c.id,{minDoorThickness:Number(e.target.value)})} /></div>
                        <div><Label className="text-xs">{tr("Max door thickness (mm)")}</Label><Input type="number" value={tech.maxDoorThickness} onChange={(e)=>setTech(c.id,{maxDoorThickness:Number(e.target.value)})} /></div>
                        <div><Label className="text-xs">{tr("Recommended thickness (mm)")}</Label><Input type="number" value={tech.recommendedDoorThickness} onChange={(e)=>setTech(c.id,{recommendedDoorThickness:Number(e.target.value)})} /></div>
                        <div><Label className="text-xs">{tr("Edge offset default (mm)")}</Label><Input type="number" value={drill.edgeOffset} onChange={(e)=>setHwDrill(c.id,{edgeOffset:Number(e.target.value)})} /></div>
                        <div><Label className="text-xs">{tr("Top mounting height (mm)")}</Label><Input type="number" value={tech.mountingHeightTop} onChange={(e)=>setTech(c.id,{mountingHeightTop:Number(e.target.value)})} /></div>
                        <div><Label className="text-xs">{tr("Bottom mounting height (mm)")}</Label><Input type="number" value={tech.mountingHeightBottom} onChange={(e)=>setTech(c.id,{mountingHeightBottom:Number(e.target.value)})} /></div>
                      </div>
                    </div>
                    <div className="space-y-2 rounded-md border p-3"><p className="text-sm font-medium">{tr("Hinge count / regulations")}</p><Label className="text-xs">{tr("Rule")}</Label><textarea className="min-h-[96px] w-full rounded-md border bg-background px-3 py-2 text-sm" value={tech.hingeCountRule} onChange={(e)=>setTech(c.id,{hingeCountRule:e.target.value})} /><Label className="text-xs">{tr("Notes / technical info")}</Label><textarea className="min-h-[120px] w-full rounded-md border bg-background px-3 py-2 text-sm" value={tech.notes} onChange={(e)=>setTech(c.id,{notes:e.target.value})} /><Button variant="outline" size="sm" onClick={()=>setTech(c.id, techDefaults)}>{tr("Reset technical defaults")}</Button></div>
                  </div>
                </TabsContent>
              </Tabs>
            </>;
          })()}
        </DialogContent>
      </Dialog>

      <Dialog open={!!importRows} onOpenChange={(o) => { if (!o && !busy) setImportRows(null); }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader><DialogTitle>{tr("Import hardware")}</DialogTitle><DialogDescription>{tr("The SKU is the key: for a SKU you already have only the price is overwritten, the rest of the article stays as it is. An unknown SKU is added as a new article. The entire import succeeds or nothing changes.")}</DialogDescription></DialogHeader>
          <p className="text-sm font-medium">{tr`${importRows?.filter((r) => !r.existing).length ?? 0} new articles and ${importRows?.filter((r) => r.existing).length ?? 0} price updates.`}</p>
          <div className="max-h-72 overflow-auto rounded-md border border-border"><table className="w-full text-left text-sm"><thead className="bg-muted"><tr><th className="p-3">{tr("SKU")}</th><th>{tr("Name")}</th><th className="text-right">{tr("Price")}</th><th className="pl-3">{tr("Action")}</th></tr></thead>
            <tbody>{importRows?.slice(0, 20).map((r) => { const old = r.existing ? articles.find((a) => a.organization_id === orgId && (a.sku ?? "").trim().toLowerCase() === r.sku.toLowerCase()) : undefined;
              return <tr key={r.sku} className="border-t border-border"><td className="p-3 font-mono">{r.sku}</td><td>{old?.name ?? r.name ?? "—"}</td><td className="text-right font-mono">{old && r.unit_price ? `${eur(old.unit_price)} → ` : ""}{r.unit_price ? eur(r.unit_price) : "—"}</td><td className="pl-3">{r.existing ? tr("Price update") : tr("New")}</td></tr>; })}</tbody></table></div>
          {(importRows?.length ?? 0) > 20 && <p className="text-xs text-muted-foreground">{tr("Showing the first 20 rows.")}</p>}
          <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setImportRows(null)}>{tr("Cancel")}</Button><Button disabled={busy} onClick={importCsv}>{busy ? tr("Importing…") : tr("Import hardware")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!edit} onOpenChange={(o) => { if (!o) setEdit(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{edit?.id ? tr("Edit article") : tr("New article")}</DialogTitle><DialogDescription>{tr("Add sub-articles to turn this into a set. Picking the set on a cabinet then counts every sub-article automatically.")}</DialogDescription></DialogHeader>
          {edit && <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><Label htmlFor="hw-name">{tr("Name")}</Label><Input id="hw-name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              <div><Label htmlFor="hw-sku">{tr("SKU / article number")}</Label><Input id="hw-sku" value={edit.sku} onChange={(e) => setEdit({ ...edit, sku: e.target.value })} /></div>
              <div><Label htmlFor="hw-cat">{tr("Category")}</Label>
                <Select value={edit.category} onValueChange={(category) => setEdit({ ...edit, category })}><SelectTrigger id="hw-cat"><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORY_KEYS.map((k) => <SelectItem key={k} value={k}>{tx(HARDWARE_CATEGORIES[k][currentLocale() === "nl" ? "nl" : "en"])}</SelectItem>)}</SelectContent></Select></div>
              <div><Label htmlFor="hw-sup">{tr("Supplier")}</Label>
                <Select value={edit.supplier_id} onValueChange={(supplier_id) => setEdit({ ...edit, supplier_id })}><SelectTrigger id="hw-sup"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>{tr("None")}</SelectItem>{(sup.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{tx(s.name)}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="hw-price">{tr("Own price (€)")}</Label><Input id="hw-price" inputMode="decimal" value={edit.unit_price} onChange={(e) => setEdit({ ...edit, unit_price: e.target.value })} /></div>
                <div><Label htmlFor="hw-unit">{tr("Unit")}</Label>
                  <Select value={edit.unit} onValueChange={(unit) => setEdit({ ...edit, unit })}><SelectTrigger id="hw-unit"><SelectValue /></SelectTrigger>
                    <SelectContent>{[...new Set([...UNITS, edit.unit])].map((u) => <SelectItem key={u} value={u}>{tx(u)}</SelectItem>)}</SelectContent></Select></div>
              </div>
            </div>
            <div className="space-y-2 rounded-md border border-border p-3">
              <p className="text-sm font-medium">{tr("Sub-articles in this set")}</p>
              <p className="text-xs text-muted-foreground">{tr("For a set, the own price is what the set costs on top of its sub-articles — leave it at 0 when the price is just the sum.")}</p>
              {edit.parts.map((p, i) => <div key={p.part_id} className="grid grid-cols-[minmax(0,1fr)_5rem_auto_auto] items-center gap-2 text-sm">
                <span className="min-w-0 truncate">{tx(map.get(p.part_id)?.name) ?? tr("Removed article")}</span>
                <Input aria-label={tr("Quantity")} inputMode="decimal" className="h-8" value={p.quantity} onChange={(e) => setEdit({ ...edit, parts: edit.parts.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)) })} />
                <span className="w-20 text-right font-mono text-xs">{eur(setPrice(p.part_id, map, sets).times(number(p.quantity) ?? 0))}</span>
                <Button size="icon" variant="ghost" aria-label={tr("Remove sub-article")} onClick={() => setEdit({ ...edit, parts: edit.parts.filter((_, j) => j !== i) })}><Trash2 /></Button>
              </div>)}
              <ArticlePicker lang={currentLocale() === "nl" ? "nl" : "en"} label={tr("Add a sub-article…")} articles={articles} sets={sets} value={null} exclude={[...(edit.id ? [edit.id] : []), ...edit.parts.map((p) => p.part_id)]} onPick={(id) => { if (id) setEdit({ ...edit, parts: [...edit.parts, { part_id: id, quantity: "1" }] }); }} />
              <p className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-border pt-2 text-sm font-medium"><span>{tr("Price used in calculations")}</span><span className="font-mono">{eur(draftTotal(edit))}</span></p>
            </div>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>{tr("Cancel")}</Button><Button onClick={save} disabled={busy}>{tr("Save")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
