import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { categoriesQuery, marginsQuery } from "@/lib/library";
import { useActiveOrg } from "@/lib/org";

export const Route = createFileRoute("/_authenticated/margins")({
  head: () => ({ meta: [...pageMeta(tr("Margins"), tr("Configure organization and category markups for KitchenFlow pricing."))] }),
  component: Margins,
});

const pct = (v: string) => { const n = Number(v.replace(",", ".")); return Number.isNaN(n) || n < -100 || n > 1000 ? null : n; };

function Margins() {
  const { org, can } = useActiveOrg();
  const orgId = org?.id ?? "";
  const qc = useQueryClient();
  const rules = useQuery({ ...marginsQuery(orgId), enabled: !!org });
  const cats = useQuery({ ...categoriesQuery(orgId), enabled: !!org });
  const global = rules.data?.find((r) => r.scope === "global");
  const [g, setG] = useState("");
  const [cat, setCat] = useState("");
  const [cp, setCp] = useState("");
  useEffect(() => setG(global ? String(global.markup_pct) : "60"), [global]);
  if (!org) return null;
  if (!can("costs.view")) return <><PageHeader title={tr("Margins")} /><p className="text-muted-foreground">{tr("Margins are hidden for your role.")}</p></>;
  const edit = can("organization.manage");
  const refresh = () => qc.invalidateQueries({ queryKey: ["lib", "margins"] });

  async function saveGlobal() {
    const v = pct(g);
    if (v === null) { toast.error(tr("Enter a markup between -100 and 1000%")); return; }
    const r = global ? await supabase.from("margin_rules").update({ markup_pct: v }).eq("id", global.id) : await supabase.from("margin_rules").insert({ organization_id: orgId, scope: "global", markup_pct: v });
    if (r.error) { toast.error(r.error.message); return; }
    await refresh(); toast.success(tr("Saved"));
  }
  async function addCat() {
    const v = pct(cp);
    if (!cat || v === null) { toast.error(tr("Choose a category and a valid markup")); return; }
    const existing = rules.data?.find((r) => r.scope === "category" && r.category_id === cat);
    const r = existing ? await supabase.from("margin_rules").update({ markup_pct: v }).eq("id", existing.id) : await supabase.from("margin_rules").insert({ organization_id: orgId, scope: "category", category_id: cat, markup_pct: v });
    if (r.error) { toast.error(r.error.message); return; }
    setCat(""); setCp(""); await refresh();
  }
  async function del(id: string) { const r = await supabase.from("margin_rules").delete().eq("id", id); if (r.error) toast.error(r.error.message); else await refresh(); }

  return (
    <>
      <PageHeader title={tr("Margins")} description={tr("Markup on cost price. Item rules beat category rules, which beat the global rule.")} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-lg">{tr("Global markup")}</CardTitle></CardHeader>
          <CardContent className="flex items-end gap-3">
            <div className="space-y-1.5"><Label htmlFor="g">{tr("Markup (%)")}</Label><Input id="g" className="w-32" inputMode="decimal" value={g} disabled={!edit} onChange={(e) => setG(e.target.value)} /></div>
            {edit && <Button onClick={saveGlobal}>{tr("Save")}</Button>}
            <p className="pb-2 text-sm text-muted-foreground">{tr("Margin on sales:")} {(() => { const v = pct(g); return v === null || v <= -100 ? "—" : `${((v / (100 + v)) * 100).toFixed(1)}%`; })()}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-lg">{tr("Per category")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {rules.data?.filter((r) => r.scope === "category").map((r) => (
              <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 text-sm">
                <span className="truncate">{tx(cats.data?.find((c) => c.id === r.category_id)?.name) ?? "—"}</span>
                <span>{Number(r.markup_pct)}%</span>
                {edit ? <Button size="icon" variant="ghost" aria-label={tr("Delete rule")} onClick={() => del(r.id)}><Trash2 /></Button> : <span />}
              </div>
            ))}
            {edit && (
              <div className="grid grid-cols-[minmax(0,1fr)_100px_auto] gap-2 pt-2">
                <Select value={cat} onValueChange={setCat}><SelectTrigger aria-label={tr("Category")}><SelectValue placeholder={tr("Category")} /></SelectTrigger>
                  <SelectContent>{cats.data?.map((c) => <SelectItem key={c.id} value={c.id}>{tx(c.name)}</SelectItem>)}</SelectContent></Select>
                <Input aria-label={tr("Category markup")} placeholder="%" inputMode="decimal" value={cp} onChange={(e) => setCp(e.target.value)} />
                <Button onClick={addCat}>{tr("Add")}</Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
