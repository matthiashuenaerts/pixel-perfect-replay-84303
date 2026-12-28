import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, Download, Pencil, Plus, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { download, toCsv, validateImageReference, materialsQuery, suppliersQuery, uploadLibraryFile, useSignedUrl, type Material } from "@/lib/library";
import { MATERIAL_CSV_TEMPLATE, materialCsvRows } from "@/lib/material-csv";
import { useActiveOrg } from "@/lib/org";

export const Route = createFileRoute("/_authenticated/materials")({
  head: () => ({ meta: [...pageMeta(tr("Materials"), tr("Manage boards, fronts, worktops, textures and material prices in KitchenFlow."))] }),
  validateSearch: (s: Record<string, unknown>): { q?: string; kind?: string; scope?: string } => ({ ...(typeof s["q"] === "string" ? { q: s["q"] } : {}), ...(typeof s["kind"] === "string" ? { kind: s["kind"] } : {}), ...(typeof s["scope"] === "string" ? { scope: s["scope"] } : {}) }),
  component: Materials,
});

const KINDS = ["board", "front", "worktop", "edge", "glass", "metal", "other"];
const UNITS = ["m2", "m", "piece", "sheet"];
type Form = {
  id?: string; name: string; code: string; kind: string; supplier_id: string; thickness_mm: string; sheet_length_mm: string; sheet_width_mm: string;
  has_grain: boolean; color: string; roughness: string; metalness: string; texture_scale_mm: string;
  albedo_path: string | null; normal_path: string | null; roughness_path: string | null;
  price: string; unit: string; waste_pct: string; valid_from: string;
};
const empty: Form = { name: "", code: "", kind: "board", supplier_id: "", thickness_mm: "18", sheet_length_mm: "2800", sheet_width_mm: "2070", has_grain: false, color: "#c8b8a2", roughness: "0.6", metalness: "0", texture_scale_mm: "1000", albedo_path: null, normal_path: null, roughness_path: null, price: "0", unit: "m2", waste_pct: "10", valid_from: new Date().toISOString().slice(0, 10) };

function Materials() {
  const { org, can } = useActiveOrg();
  const orgId = org?.id ?? "";
  const qc = useQueryClient();
  const mats = useQuery({ ...materialsQuery(orgId), enabled: !!org });
  const sup = useQuery({ ...suppliersQuery(orgId), enabled: !!org });
  const { q = "", kind = "all", scope = "all" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const filter = (patch: { q?: string; kind?: string; scope?: string }) => navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  const fileRef = useRef<HTMLInputElement>(null);
  const [importRows, setImportRows] = useState<ReturnType<typeof materialCsvRows> | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const costs = can("costs.view"), manage = can("library.manage");
  useEffect(() => { setPage(1); }, [q, kind, scope]);
  if (!org) return null;
  const list = (mats.data ?? []).filter((m) => (kind === "all" || m.kind === kind) && (scope === "all" || (scope === "mine" ? !!m.organization_id : !m.organization_id)) && (!q || `${m.name} ${m.code ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const PAGE_SIZE = 100;
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageList = list.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const fromMaterial = (m: Material, copy: boolean): Form => ({
    ...(copy ? {} : { id: m.id }), name: copy ? m.name : m.name, code: m.code ?? "", kind: m.kind, supplier_id: m.supplier_id ?? "",
    thickness_mm: String(m.thickness_mm ?? ""), sheet_length_mm: String(m.sheet_length_mm ?? ""), sheet_width_mm: String(m.sheet_width_mm ?? ""),
    has_grain: m.has_grain, color: m.color, roughness: String(m.roughness), metalness: String(m.metalness), texture_scale_mm: String(m.texture_scale_mm),
    albedo_path: m.albedo_path, normal_path: m.normal_path, roughness_path: m.roughness_path,
    price: String(m.price?.price ?? 0), unit: m.price?.unit ?? "m2", waste_pct: String(m.price?.waste_pct ?? 0), valid_from: m.price?.valid_from ?? empty.valid_from,
  });

  async function readCsv(file: File) {
    try { setImportRows(materialCsvRows(await file.text(), sup.data ?? [], costs, (mats.data ?? []).filter((m) => m.organization_id === orgId && m.code).map((m) => m.code ?? ""))); } catch (e) { toast.error(e instanceof Error ? e.message : tr("Could not read CSV")); }
    if (fileRef.current) fileRef.current.value = "";
  }
  async function importCsv() {
    if (!importRows) return;
    setBusy(true);
    try {
      // Load existing materials for this org to decide insert vs update.
      const existingRes = await supabase.from("materials").select("id, code").eq("organization_id", orgId).is("deleted_at", null);
      if (existingRes.error) throw existingRes.error;
      const byCode = new Map((existingRes.data ?? []).filter((m) => m.code).map((m) => [m.code!.trim().toLowerCase(), m.id]));
      let created = 0, updated = 0;
      const chunkSize = 100;
      for (let i = 0; i < importRows.length; i += chunkSize) {
        const chunk = importRows.slice(i, i + chunkSize);
        const inserts: any[] = [];
        const updates: { id: string; row: any }[] = [];
        for (const row of chunk) {
          const id = byCode.get(row.code.trim().toLowerCase());
          const payload = {
            organization_id: orgId,
            name: row.name,
            code: row.code,
            kind: row.kind,
            supplier_id: row.supplier_id || null,
            thickness_mm: row.thickness_mm,
            sheet_length_mm: row.sheet_length_mm,
            sheet_width_mm: row.sheet_width_mm,
            has_grain: row.has_grain,
            color: row.color,
            roughness: row.roughness,
            metalness: row.metalness,
            texture_scale_mm: row.texture_scale_mm,
            albedo_path: row.albedo_path,
            normal_path: row.normal_path,
            roughness_path: row.roughness_path,
          };
          if (id) updates.push({ id, row: { ...payload, price: row.price, unit: row.unit, waste_pct: row.waste_pct, valid_from: row.valid_from } });
          else inserts.push({ ...payload, _price: row.price, _unit: row.unit, _waste_pct: row.waste_pct, _valid_from: row.valid_from });
        }
        if (inserts.length) {
          const toInsert = inserts.map(({ _price, _unit, _waste_pct, _valid_from, ...m }) => m);
          const ins = await supabase.from("materials").insert(toInsert).select("id, code");
          if (ins.error) throw ins.error;
          const inserted = ins.data ?? [];
          for (const it of inserted) { if (it.code) byCode.set(it.code.trim().toLowerCase(), it.id); }
          created += inserted.length;
          if (costs) {
            const prices = inserted.map((it) => {
              const src = inserts.find((x) => x.code === it.code);
              return src ? { material_id: it.id, organization_id: orgId, price: src._price ?? 0, unit: src._unit || "m2", waste_pct: src._waste_pct ?? 0, valid_from: src._valid_from || new Date().toISOString().slice(0, 10) } : null;
            }).filter(Boolean) as any[];
            if (prices.length) { const pr = await supabase.from("material_prices").upsert(prices, { onConflict: "material_id" }); if (pr.error) throw pr.error; }
          }
        }
        for (const u of updates) {
          const { price, unit, waste_pct, valid_from, ...mat } = u.row;
          const up = await supabase.from("materials").update(mat).eq("id", u.id);
          if (up.error) throw up.error;
          if (costs && price !== null && price !== undefined) {
            const pr = await supabase.from("material_prices").upsert({ material_id: u.id, organization_id: orgId, price: price ?? 0, unit: unit || "m2", waste_pct: waste_pct ?? 0, valid_from: valid_from || new Date().toISOString().slice(0, 10) }, { onConflict: "material_id" });
            if (pr.error) throw pr.error;
          }
          updated += 1;
        }
      }
      await qc.invalidateQueries({ queryKey: ["lib", "materials"] });
      toast.success(tr`${created} new materials added, ${updated} materials updated`); setImportRows(null);
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("Import failed; some materials may already have been added")); } finally { setBusy(false); }
  }

  async function upload(slot: "albedo_path" | "normal_path" | "roughness_path", file: File) {
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
      if (img.width > 4096 || img.height > 4096) { toast.error(tr("Textures can be at most 4096 × 4096 px")); return; }
      const path = await uploadLibraryFile(orgId, "textures", file);
      setForm((f) => (f ? { ...f, [slot]: path } : f));
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("Upload failed")); }
  }

  async function save() {
    if (!form) return;
    const dec = (v: string, label: string, min = 0, max = Infinity) => {
      const n = Number(v.replace(",", "."));
      if (v.trim() === "" ) return null;
      if (Number.isNaN(n) || n < min || n > max) throw new Error(tr`${label} is not valid`);
      return n;
    };
    try {
      for (const slot of ["albedo_path", "normal_path", "roughness_path"] as const) validateImageReference(form[slot]);
      if (!form.name.trim()) throw new Error(tr("Name is required"));
      const m = {
        organization_id: orgId, name: form.name.trim(), code: form.code || null, kind: form.kind, supplier_id: form.supplier_id || null,
        thickness_mm: dec(form.thickness_mm, "Thickness"), sheet_length_mm: dec(form.sheet_length_mm, "Sheet length"), sheet_width_mm: dec(form.sheet_width_mm, "Sheet width"),
        has_grain: form.has_grain, color: /^#[0-9a-f]{6}$/i.test(form.color) ? form.color : "#c8b8a2",
        roughness: dec(form.roughness, "Roughness", 0, 1) ?? 0.6, metalness: dec(form.metalness, "Metalness", 0, 1) ?? 0, texture_scale_mm: dec(form.texture_scale_mm, "Texture scale", 1) ?? 1000,
        albedo_path: form.albedo_path, normal_path: form.normal_path, roughness_path: form.roughness_path,
      };
      setBusy(true);
      let id = form.id;
      if (id) { const r = await supabase.from("materials").update(m).eq("id", id); if (r.error) throw r.error; }
      else { const r = await supabase.from("materials").insert(m).select("id").single(); if (r.error) throw r.error; id = r.data.id; }
      if (costs) {
        const r = await supabase.from("material_prices").upsert({ material_id: id, organization_id: orgId, price: dec(form.price, "Price") ?? 0, unit: form.unit, waste_pct: dec(form.waste_pct, "Waste", 0, 100) ?? 0, valid_from: form.valid_from }, { onConflict: "material_id" });
        if (r.error) throw r.error;
      }
      await qc.invalidateQueries({ queryKey: ["lib", "materials"] });
      setForm(null);
      toast.success(tr("Material saved"));
    } catch (e) {
      toast.error(typeof e === "object" && e && "code" in e && e.code === "23505" ? tr("This code is already used by another material") : e instanceof Error ? e.message : tr("Could not save"));
    } finally { setBusy(false); }
  }

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => (f ? { ...f, [k]: e.target.value } : f));

  return (
    <>
      <PageHeader title={tr("Materials")} description={tr("Boards, fronts, worktops, edge banding, glass and metal — with PBR textures and prices.")}>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => download("materials-template.csv", MATERIAL_CSV_TEMPLATE)}><Download /> {tr("CSV template")}</Button>
          <Button variant="outline" size="sm" onClick={() => download("materials.csv", toCsv(list.map((m) => ({ name: m.name, code: m.code, kind: m.kind, thickness_mm: m.thickness_mm, sheet_length_mm: m.sheet_length_mm, sheet_width_mm: m.sheet_width_mm, has_grain: m.has_grain, color: m.color, roughness: m.roughness, metalness: m.metalness, texture_scale_mm: m.texture_scale_mm, albedo_path: m.albedo_path, normal_path: m.normal_path, roughness_path: m.roughness_path, supplier: sup.data?.find((s) => s.id === m.supplier_id)?.name ?? "", ...(costs ? { price: m.price?.price, unit: m.price?.unit, waste_pct: m.price?.waste_pct, valid_from: m.price?.valid_from } : {}) }))))}><Download /> {tr("Export CSV")}</Button>
          {manage && <><Button variant="outline" size="sm" disabled={busy || sup.isLoading} onClick={() => fileRef.current?.click()}><Upload /> {tr("Import CSV")}</Button><input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void readCsv(f); }} /><Button size="sm" onClick={() => setForm({ ...empty })}><Plus /> {tr("New material")}</Button></>}
        </div>
      </PageHeader>
      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
        <div className="relative"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input aria-label={tr("Search materials")} placeholder={tr("Search name or code")} className="pl-9" value={q} onChange={(e) => filter({ q: e.target.value })} /></div>
        <Select value={scope} onValueChange={(v) => filter({ scope: v })}><SelectTrigger aria-label={tr("Material source")}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">{tr("All materials")}</SelectItem><SelectItem value="mine">{tr("My materials")}</SelectItem><SelectItem value="starter">{tr("Starter materials")}</SelectItem></SelectContent></Select>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {["all", ...KINDS].map((k) => <Button key={k} size="sm" variant={kind === k ? "default" : "outline"} onClick={() => filter({ kind: k })} className="capitalize">{tr(k)}</Button>)}
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{tx(list.length)} {tr("materials")}{list.length > 0 ? ` · ${tr("Page")} ${safePage} / ${totalPages}` : ""}</p>
        {totalPages > 1 && <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft className="size-4" />{tr("Previous")}</Button>
          <span className="min-w-20 text-center text-sm text-muted-foreground">{(safePage - 1) * PAGE_SIZE + 1}-{Math.min(safePage * PAGE_SIZE, list.length)} / {list.length}</span>
          <Button variant="outline" size="sm" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>{tr("Next")}<ChevronRight className="size-4" /></Button>
        </div>}
      </div>
      {mats.isLoading && <p className="text-muted-foreground">{tr("Loading materials…")}</p>}
      {mats.isError && <Card className="p-6">{tr("Could not load materials.")} <Button variant="outline" onClick={() => mats.refetch()}>{tr("Retry")}</Button></Card>}
      {mats.isSuccess && !list.length && <Card className="p-8 text-center text-muted-foreground">{tr("No materials match your filters.")}</Card>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {pageList.map((m) => (
          <Card key={m.id} className="overflow-hidden">
            <Swatch m={m} />
            <div className="space-y-1 p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><p className="truncate font-medium">{tx(m.name)}</p><Badge variant={m.organization_id ? "default" : "secondary"}>{m.organization_id ? tr("Mine") : tr("Starter")}</Badge></div>
              <p className="text-xs text-muted-foreground capitalize">{tx(m.kind)}{m.code ? ` · ${m.code}` : ""}{m.thickness_mm ? tr` · ${m.thickness_mm} mm` : ""}{m.has_grain ? tr(" · grain") : ""}</p>
              {costs && m.price && <p className="text-sm">€ {Number(m.price.price).toFixed(2)} / {tx(m.price.unit)} <span className="text-xs text-muted-foreground">+{Number(m.price.waste_pct)}{tr("% waste")}</span></p>}
              {manage && (
                <div className="pt-1">
                  {m.organization_id ? <Button size="sm" variant="ghost" className="px-0" onClick={() => setForm(fromMaterial(m, false))}><Pencil /> {tr("Edit")}</Button>
                    : <Button size="sm" variant="ghost" className="px-0" onClick={() => setForm(fromMaterial(m, true))}><Copy /> {tr("Copy to my materials")}</Button>}
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>
      {totalPages > 1 && <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft className="size-4" />{tr("Previous")}</Button>
        <span className="min-w-20 text-center text-sm text-muted-foreground">{tr("Page")} {safePage} / {totalPages}</span>
        <Button variant="outline" size="sm" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>{tr("Next")}<ChevronRight className="size-4" /></Button>
      </div>}

      <Dialog open={!!importRows} onOpenChange={(open) => !open && !busy && setImportRows(null)}>
        <DialogContent className="sm:max-w-2xl"><DialogHeader><DialogTitle>{tr("Import materials")}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{tr`${importRows?.filter((r) => !r.existing).length ?? 0} new materials and ${importRows?.filter((r) => r.existing).length ?? 0} price updates.`} {tr("The code is the key: for a code you already have only the price is overwritten, the rest of the material stays as it is. Large imports are processed in steps.")}</p>
          <div className="max-h-72 overflow-auto rounded-md border border-border"><table className="w-full text-left text-sm"><thead className="bg-muted"><tr><th className="p-3">{tr("Code")}</th><th>{tr("Name")}</th><th>{tr("Price")}</th><th>{tr("Action")}</th></tr></thead><tbody>{importRows?.slice(0, 20).map((r, i) => <tr key={i} className="border-t border-border"><td className="p-3 font-mono">{r.code}</td><td>{r.name || "—"}</td><td className="font-mono">{r.price ?? "—"}</td><td>{r.existing ? tr("Price update") : tr("New")}</td></tr>)}</tbody></table></div>
          {(importRows?.length ?? 0) > 20 && <p className="text-xs text-muted-foreground">{tr("Showing the first 20 rows.")}</p>}
          <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setImportRows(null)}>{tr("Cancel")}</Button><Button disabled={busy} onClick={importCsv}>{busy ? tr("Importing…") : tr("Import materials")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{form?.id ? tr("Edit material") : tr("New material")}</DialogTitle></DialogHeader>
          {form && (
            <div className="grid gap-4 sm:grid-cols-2">
              <F l={tr("Name")} id="m-name"><Input id="m-name" value={form.name} onChange={set("name")} /></F>
              <F l={tr("Code")} id="m-code"><Input id="m-code" value={form.code} onChange={set("code")} /></F>
              <F l={tr("Type")} id="m-kind">
                <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v })}><SelectTrigger id="m-kind" className="capitalize"><SelectValue /></SelectTrigger>
                  <SelectContent>{KINDS.map((k) => <SelectItem key={k} value={k} className="capitalize">{tr(k)}</SelectItem>)}</SelectContent></Select>
              </F>
              <F l={tr("Supplier")} id="m-sup">
                <Select value={form.supplier_id || "__none"} onValueChange={(v) => setForm({ ...form, supplier_id: v === "__none" ? "" : v })}><SelectTrigger id="m-sup"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="__none">{tr("None")}</SelectItem>{sup.data?.map((s) => <SelectItem key={s.id} value={s.id}>{tx(s.name)}</SelectItem>)}</SelectContent></Select>
              </F>
              <F l={tr("Thickness (mm)")} id="m-th"><Input id="m-th" inputMode="decimal" value={form.thickness_mm} onChange={set("thickness_mm")} /></F>
              <div className="grid grid-cols-2 gap-2">
                <F l={tr("Sheet length")} id="m-sl"><Input id="m-sl" inputMode="numeric" value={form.sheet_length_mm} onChange={set("sheet_length_mm")} /></F>
                <F l={tr("Sheet width")} id="m-sw"><Input id="m-sw" inputMode="numeric" value={form.sheet_width_mm} onChange={set("sheet_width_mm")} /></F>
              </div>
              <div className="flex items-center gap-3"><Switch id="m-grain" checked={form.has_grain} onCheckedChange={(v) => setForm({ ...form, has_grain: v })} /><Label htmlFor="m-grain">{tr("Has grain direction")}</Label></div>
              <F l={tr("Base colour")} id="m-col"><div className="flex gap-2"><input aria-label={tr("Pick colour")} type="color" value={form.color} onChange={set("color")} className="h-9 w-12 rounded border border-input" /><Input id="m-col" value={form.color} onChange={set("color")} /></div></F>
              <F l={tr("Roughness (0–1)")} id="m-r"><Input id="m-r" inputMode="decimal" value={form.roughness} onChange={set("roughness")} /></F>
              <F l={tr("Metalness (0–1)")} id="m-mt"><Input id="m-mt" inputMode="decimal" value={form.metalness} onChange={set("metalness")} /></F>
              <F l={tr("Texture real-world size (mm)")} id="m-ts"><Input id="m-ts" inputMode="numeric" value={form.texture_scale_mm} onChange={set("texture_scale_mm")} /></F>
              <div className="sm:col-span-2 grid gap-3 sm:grid-cols-3">
                {(["albedo_path", "normal_path", "roughness_path"] as const).map((s) => (
                  <TextureSlot key={s} label={s === "albedo_path" ? tr("Colour map") : s === "normal_path" ? tr("Normal map") : tr("Roughness map")} path={form[s]} onFile={(file) => upload(s, file)} onClear={() => setForm({ ...form, [s]: null })} onUrl={(value) => setForm({ ...form, [s]: value || null })} />
                ))}
              </div>
              {costs && (
                <>
                  <F l={tr("Price (€)")} id="m-p"><Input id="m-p" inputMode="decimal" value={form.price} onChange={set("price")} /></F>
                  <F l={tr("Price unit")} id="m-u">
                    <Select value={form.unit} onValueChange={(v) => setForm({ ...form, unit: v })}><SelectTrigger id="m-u"><SelectValue /></SelectTrigger>
                      <SelectContent>{UNITS.map((u) => <SelectItem key={u} value={u}>{u === "m2" ? tr("per m²") : tr`per ${u}`}</SelectItem>)}</SelectContent></Select>
                  </F>
                  <F l={tr("Waste / offcut (%)")} id="m-w"><Input id="m-w" inputMode="decimal" value={form.waste_pct} onChange={set("waste_pct")} /></F>
                  <F l={tr("Price valid from")} id="m-vf"><Input id="m-vf" type="date" value={form.valid_from} onChange={set("valid_from")} /></F>
                </>
              )}
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>{tr("Cancel")}</Button><Button onClick={save} disabled={busy}>{tr("Save")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Swatch({ m }: { m: Material }) {
  const url = useSignedUrl(m.albedo_path);
  return <div className="h-24" style={{ background: url.data ? `url(${url.data}) center/cover` : `linear-gradient(135deg, ${m.color}, color-mix(in oklab, ${m.color} 70%, black))` }} aria-hidden="true" />;
}

function TextureSlot({ label, path, onFile, onClear, onUrl }: { label: string; path: string | null; onFile: (f: File) => void; onClear: () => void; onUrl: (value: string) => void }) {
  const url = useSignedUrl(path);
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{tx(label)}</p>
      <div className="h-20 rounded-md border border-dashed border-border bg-muted" style={url.data ? { background: `url(${url.data}) center/cover` } : undefined} />
      <Input aria-label={tr`${label} image URL`} placeholder={tr("https://… image URL")} value={path && !/^[0-9a-f-]{36}\//i.test(path) ? path : ""} onChange={(e) => onUrl(e.target.value.trim())} />
      <div className="flex gap-2">
        <label className="inline-flex cursor-pointer items-center gap-1 text-xs hover:underline"><Upload className="size-3" /> {tr("Upload")}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} /></label>
        {path && <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={onClear}>{tr("Remove")}</button>}
      </div>
    </div>
  );
}

function F({ l, id, children }: { l: string; id: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{tx(l)}</Label>{children}</div>;
}
