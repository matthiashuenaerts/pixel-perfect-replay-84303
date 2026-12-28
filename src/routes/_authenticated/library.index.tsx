import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Copy, Download, LayoutGrid, List, Plus, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/AppShell";
import { CabinetElevation } from "@/components/app/CabinetElevation";
import { CabinetPerspective } from "@/components/app/CabinetPerspective";
import { CabinetLibraryPreview } from "@/components/app/CabinetLibraryPreview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { categoriesQuery, collectionsQuery, download, itemsQuery, materialsQuery, parseCsv, toCsv, useSignedUrl, validateImageReference, type Item } from "@/lib/library";
import { useActiveOrg } from "@/lib/org";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PRESETS, PRESET_GROUPS, countComponents, presetConfig, type Preset } from "@/lib/planner/cabinet";

const presetDims = (p: Preset) => ({ w: p.w, h: p.h ?? (p.mount === "tall" ? 2200 : p.mount === "wall" ? 720 : 870), d: p.d ?? (p.mount === "wall" ? 350 : 580) });
const TYPES = PRESETS.map((p) => { const dims = presetDims(p), config = presetConfig(p, dims); return { p, dims, config, n: countComponents(config) }; });

type Search = { q?: string; cat?: string; scope?: "all" | "starter" | "mine"; view?: string; sort?: string };
export const Route = createFileRoute("/_authenticated/library/")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(typeof s["q"] === "string" && s["q"] ? { q: s["q"] } : {}),
    ...(typeof s["cat"] === "string" && s["cat"] ? { cat: s["cat"] } : {}),
    ...(typeof s["view"] === "string" ? { view: s["view"] } : {}),
    ...(typeof s["sort"] === "string" ? { sort: s["sort"] } : {}),
    ...(s["scope"] === "starter" || s["scope"] === "mine" ? { scope: s["scope"] } : {}),
  }),
  head: () => ({ meta: [...pageMeta(tr("Library"), tr("Browse cabinets and accessories in your KitchenFlow starter and organization libraries."))] }),
  component: Library,
});

function Library() {
  const { org, can } = useActiveOrg();
  const orgId = org?.id ?? "";
  const { q = "", cat = "all", scope = "all", view = "grid", sort = "name" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const nav = useNavigate();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const items = useQuery({ ...itemsQuery(orgId), enabled: !!org });
  const cats = useQuery({ ...categoriesQuery(orgId), enabled: !!org });
  const cols = useQuery({ ...collectionsQuery(orgId), enabled: !!org });
  const mats = useQuery({ ...materialsQuery(orgId), enabled: !!org });
  const manage = can("library.manage");

  const filtered = useMemo(() => {
    const s = q.toLowerCase();
    return (items.data ?? []).filter(
      (i) =>
        (cat === "all" || i.category_id === cat) &&
        (scope === "all" || (scope === "starter" ? i.organization_id === null : i.organization_id === orgId)) &&
        (!s || i.name.toLowerCase().includes(s) || (i.sku ?? "").toLowerCase().includes(s) || i.tags.some((t) => t.toLowerCase().includes(s))),
    ).sort((a, b) => sort === "width" ? a.width_mm - b.width_mm : sort === "updated" ? b.updated_at.localeCompare(a.updated_at) : a.name.localeCompare(b.name));
  }, [items.data, q, cat, scope, orgId, sort]);
  const [picking, setPicking] = useState(false);
  if (!org) return null;

  const catName = (id: string | null) => cats.data?.find((c) => c.id === id)?.name ?? "—";
  const frontColor = (slots: unknown) => {
    const id = (slots as Record<string, string> | null)?.["front"];
    return mats.data?.find((m) => m.id === id)?.color ?? undefined;
  };
  const setSearch = (patch: { [K in keyof Search]?: Search[K] | undefined }) => navigate({ to: ".", search: (prev) => Object.fromEntries(Object.entries({ ...prev, ...patch }).filter(([, v]) => v !== undefined)) as Search, replace: true });

  async function duplicate(id: string) {
    const { data, error } = await supabase.rpc("duplicate_library_item", { _item: id, _org: orgId });
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["lib"] });
    toast.success(tr("Added to your library"));
    nav({ to: "/library/$itemId", params: { itemId: data } });
  }
  async function createNew(type?: (typeof TYPES)[number]) {
    const { data, error } = await supabase.from("library_items").insert(type ? {
      organization_id: orgId, name: type.p.name, category_id: cats.data?.[0]?.id ?? null, mount: type.p.mount, config: type.config as never,
      width_mm: type.dims.w, width_min: Math.min(150, type.dims.w), width_max: Math.max(1200, type.dims.w), height_mm: type.dims.h, height_min: Math.min(200, type.dims.h), height_max: Math.max(2600, type.dims.h),
      depth_mm: type.dims.d, depth_min: Math.min(200, type.dims.d), depth_max: Math.max(900, type.dims.d), door_count: type.n.doors, drawer_count: type.n.drawers, shelf_count: type.n.shelves,
    } : { organization_id: orgId, name: "Nieuw artikel", category_id: cats.data?.[0]?.id ?? null }).select("id").single();
    setPicking(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["lib", "items"] });
    nav({ to: "/library/$itemId", params: { itemId: data.id } });
  }
  function exportCsv() {
    download(
      "kitchenflow-library.csv",
      toCsv(filtered.map((i) => ({
        name: i.name, sku: i.sku, category: cats.data?.find((c) => c.id === i.category_id)?.slug ?? "", collection: cols.data?.find((c) => c.id === i.collection_id)?.name ?? "",
        image_url: i.image_path, description: i.description, tags: i.tags, mount: i.mount, width: i.width_mm, width_min: i.width_min, width_max: i.width_max, width_step: i.width_step,
        height: i.height_mm, height_min: i.height_min, height_max: i.height_max, height_step: i.height_step, depth: i.depth_mm, depth_min: i.depth_min, depth_max: i.depth_max, depth_step: i.depth_step,
        doors: i.door_count, drawers: i.drawer_count, shelves: i.shelf_count,
      }))),
    );
  }
  async function importCsv(file: File) {
    setBusy(true);
    try {
      const rows = parseCsv(await file.text());
      if (!rows.length) throw new Error(tr("The file has no rows"));
      const n = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Math.round(Number(v)) : d);
      const payload = rows.map((r, idx) => {
        if (!r["name"]) throw new Error(tr`Row ${idx + 2}: name is required`);
        validateImageReference(r["image_url"] || r["image_path"]);
        const w = n(r["width"], 600), h = n(r["height"], 720), d = n(r["depth"], 560);
        return {
          organization_id: orgId, name: r["name"], image_path: r["image_url"] || r["image_path"] || null, sku: r["sku"] || null, description: r["description"] || null,
          category_id: cats.data?.find((c) => c.slug === r["category"] || c.name === r["category"])?.id ?? null,
          collection_id: cols.data?.find((c) => c.name === r["collection"])?.id ?? null,
          tags: (r["tags"] ?? "").split("|").map((t) => t.trim()).filter(Boolean),
          mount: ["floor", "wall", "tall", "worktop", "free"].includes(r["mount"] ?? "") ? r["mount"]! : "floor",
          width_mm: w, width_min: n(r["width_min"], Math.min(w, 300)), width_max: n(r["width_max"], Math.max(w, 1200)), width_step: n(r["width_step"], 10),
          height_mm: h, height_min: n(r["height_min"], Math.min(h, 300)), height_max: n(r["height_max"], Math.max(h, 2400)), height_step: n(r["height_step"], 10),
          depth_mm: d, depth_min: n(r["depth_min"], Math.min(d, 200)), depth_max: n(r["depth_max"], Math.max(d, 700)), depth_step: n(r["depth_step"], 10),
          door_count: n(r["doors"], 1), drawer_count: n(r["drawers"], 0), shelf_count: n(r["shelves"], 1),
        };
      });
      const { error } = await supabase.from("library_items").insert(payload);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["lib", "items"] });
      toast.success(tr`Imported ${payload.length} items`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("Import failed"));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <>
      <PageHeader title={tr("Library")} description={tr("Cabinets and accessories. Starter items are shared; duplicate one to change it.")}>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv}><Download /> {tr("Export CSV")}</Button>
          {manage && (
            <>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}><Upload /> {tr("Import CSV")}</Button>
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && importCsv(e.target.files[0])} />
              <Button size="sm" onClick={() => setPicking(true)}><Plus /> {tr("New cabinet")}</Button>
            </>
          )}
        </div>
      </PageHeader>
      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="max-h-[85vh] max-w-4xl overflow-y-auto">
          <DialogHeader><DialogTitle>{tr("Nieuwe kast")}</DialogTitle><DialogDescription>{tr("Kies een kasttype om mee te starten. Daarna pas je in de kastbouwer maten, fronten, verbindingen en beslag aan.")}</DialogDescription></DialogHeader>
          {PRESET_GROUPS.map((g) => <section key={g} className="space-y-2">
            <h3 className="text-sm font-medium">{tx(g)}</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
              {TYPES.filter((t) => t.p.group === g).map((t) => <button key={t.p.key} type="button" className="rounded-md border border-border p-2 text-left hover:border-primary hover:bg-muted/50" onClick={() => createNew(t)}>
                <CabinetPerspective w={t.dims.w} h={t.dims.h} d={t.dims.d} doors={t.n.doors} drawers={t.n.drawers} mount={t.p.mount} className="mx-auto h-24 w-full" />
                <span className="mt-1 block text-xs font-medium leading-tight">{tx(t.p.name)}</span><span className="block text-[11px] text-muted-foreground">{tx(t.dims.w)} × {tx(t.dims.h)} × {tx(t.dims.d)}</span>
              </button>)}
            </div>
          </section>)}
          <Button variant="outline" onClick={() => createNew()}>{tr("Leeg artikel (geen kast, bv. plint of accessoire)")}</Button>
        </DialogContent>
      </Dialog>
      <div className="mb-6 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px_160px]">
        <div className="relative">
          <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input aria-label={tr("Search library")} placeholder={tr("Search name, SKU or tag")} className="pl-9" value={q} onChange={(e) => setSearch({ q: e.target.value || undefined })} />
        </div>
        <Select value={cat} onValueChange={(v) => setSearch({ cat: v === "all" ? undefined : v })}>
          <SelectTrigger aria-label={tr("Category")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("All categories")}</SelectItem>
            {cats.data?.map((c) => <SelectItem key={c.id} value={c.id}>{tx(c.name)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={scope} onValueChange={(v) => setSearch({ scope: v === "all" ? undefined : (v as Search["scope"]) })}>
          <SelectTrigger aria-label={tr("Source")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("All items")}</SelectItem>
            <SelectItem value="starter">{tr("Starter library")}</SelectItem>
            <SelectItem value="mine">{tr("My library")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><p className="text-sm text-muted-foreground">{tx(filtered.length)} {tr("items")}</p><div className="flex items-center gap-2"><Select value={sort} onValueChange={(v) => setSearch({ sort: v })}><SelectTrigger aria-label={tr("Sort library")} className="w-36"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="name">{tr("Name")}</SelectItem><SelectItem value="width">{tr("Width")}</SelectItem><SelectItem value="updated">{tr("Recently updated")}</SelectItem></SelectContent></Select><Button size="icon" variant={view === "grid" ? "secondary" : "ghost"} aria-label={tr("Grid view")} onClick={() => setSearch({ view: "grid" })}><LayoutGrid /></Button><Button size="icon" variant={view === "list" ? "secondary" : "ghost"} aria-label={tr("List view")} onClick={() => setSearch({ view: "list" })}><List /></Button></div></div>
      {items.isError && <Card className="p-6">{tr("Could not load the library.")} <Button variant="outline" onClick={() => items.refetch()}>{tr("Retry")}</Button></Card>}
      {items.isLoading ? <p className="text-muted-foreground">{tr("Loading…")}</p> : filtered.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">{tr("No items match these filters.")}</Card>
      ) : (
        <div className={view === "list" ? "grid gap-3" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"}>
          {filtered.map((i) => (
            <Card key={i.id} className={view === "list" ? "grid grid-cols-[100px_minmax(0,1fr)] overflow-hidden sm:grid-cols-[160px_minmax(0,1fr)]" : "flex flex-col overflow-hidden"}>
              <Link to="/library/$itemId" params={{ itemId: i.id }} className="block bg-secondary/50 p-4">
                <LibraryImage item={i} color={frontColor(i.material_slots)} />
              </Link>
              <div className="flex flex-1 flex-col gap-1 p-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <Link to="/library/$itemId" params={{ itemId: i.id }} className="min-w-0 font-medium hover:underline"><span className="line-clamp-2">{tx(i.name)}</span></Link>
                  <Badge variant={i.organization_id ? "default" : "secondary"} className="shrink-0">{i.organization_id ? tr("Mine") : tr("Starter")}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{catName(i.category_id)} · {tx(i.sku) ?? tr("no SKU")}</p>
                <p className="text-xs text-muted-foreground">{tx(i.width_mm)} × {tx(i.height_mm)} × {tx(i.depth_mm)} {tr("mm")}</p>
                {i.description && <p className="line-clamp-2 text-xs text-muted-foreground">{tx(i.description)}</p>}
                {i.tags.length > 0 && <div className="flex flex-wrap gap-1 pt-1">{i.tags.slice(0, 3).map((tag) => <Badge variant="outline" key={tag}>{tx(tag)}</Badge>)}</div>}
                {manage && (
                  <Button variant="ghost" size="sm" className="mt-auto self-start px-0" onClick={() => duplicate(i.id)}><Copy /> {i.organization_id ? tr("Duplicate") : tr("Add to my library")}</Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function LibraryImage({ item, color }: { item: Item; color: string | undefined }) {
  const image = useSignedUrl(item.image_path);
  const [failed, setFailed] = useState<string | null>(null);
  if (image.data && failed !== image.data) return <img src={image.data} alt={tx(item.name)} width={320} height={200} loading="lazy" onError={() => setFailed(image.data ?? null)} className="mx-auto h-32 w-full rounded-md object-contain" />;
  return <CabinetLibraryPreview w={item.width_mm} h={item.height_mm} d={item.depth_mm} doors={item.door_count} drawers={item.drawer_count} mount={item.mount} color={color} className="mx-auto h-32 w-full" />;
}
