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
          <Card className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>{tr("Name")}</TableHead><TableHead>{tr("SKU")}</TableHead><TableHead>{tr("Category")}</TableHead><TableHead className="text-right">{tr("Own price")}</TableHead><TableHead className="text-right">{tr("Price incl. sub-articles")}</TableHead><TableHead>{tr("Unit")}</TableHead><TableHead>{tr("Source")}</TableHead><TableHead className="sr-only">{tr("Actions")}</TableHead></TableRow></TableHeader>
              <TableBody>
                {shown.map((a) => {
                  const sub = partsOf(a.id, sets), own = a.organization_id === orgId;
                  return <TableRow key={a.id}>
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
                {!shown.length && <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">{rows.isLoading ? tr("Loading…") : articles.length ? tr("No articles match this search or category.") : tr("No hardware yet. Add your first article.")}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Card>
        </div>
      </div>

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
