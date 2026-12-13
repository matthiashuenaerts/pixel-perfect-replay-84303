import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import { PageHeader } from "@/components/app/AppShell";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { calculateItemCost, pickMarkup, type Component, type PriceBook } from "@/lib/engine/cost";
import { buildPriceBook, componentsQuery, hardwarePartsQuery, hardwareQuery, itemsQuery, laborQuery, marginsQuery, materialsQuery } from "@/lib/library";
import { useActiveOrg } from "@/lib/org";

export const Route = createFileRoute("/_authenticated/simulator")({
  head: () => ({ meta: [...pageMeta(tr("Cost simulation"), tr("Compare the effect of material and labour price changes in KitchenFlow."))] }),
  component: Simulator,
});

function Simulator() {
  const { org, can } = useActiveOrg();
  const orgId = org?.id ?? "";
  const en = !!org && can("costs.view");
  const items = useQuery({ ...itemsQuery(orgId), enabled: en });
  const mats = useQuery({ ...materialsQuery(orgId), enabled: en });
  const hw = useQuery({ ...hardwareQuery(orgId), enabled: en });
  const sets = useQuery({ ...hardwarePartsQuery(orgId), enabled: en });
  const lab = useQuery({ ...laborQuery(orgId), enabled: en });
  const margins = useQuery({ ...marginsQuery(orgId), enabled: en });
  const comps = useQuery({ ...componentsQuery("all", orgId), enabled: en });
  const [target, setTarget] = useState("kind:board");
  const [change, setChange] = useState("5");
  const [keepPrice, setKeepPrice] = useState("price");

  const rows = useMemo(() => {
    if (!items.data || !mats.data || !comps.data) return [];
    const base = buildPriceBook(mats.data, hw.data ?? [], lab.data ?? [], sets.data ?? []);
    const pctN = new Decimal(Number(change.replace(",", ".")) || 0).div(100).plus(1);
    const changed: PriceBook = structuredClone(base);
    const hit = (kind: string, id: string) => target === `kind:${kind}` || target === `mat:${id}` || (target === "labor" && kind === "labor") || (target === "hardware" && kind === "hardware");
    for (const m of mats.data) if (changed.materials[m.id] && hit(m.kind, m.id)) changed.materials[m.id]!.price = new Decimal(changed.materials[m.id]!.price).times(pctN);
    if (target === "labor") for (const k of Object.keys(changed.labor)) changed.labor[k]!.hourly_rate = new Decimal(changed.labor[k]!.hourly_rate).times(pctN);
    if (target === "hardware") for (const k of Object.keys(changed.hardware)) changed.hardware[k]!.unit_price = new Decimal(changed.hardware[k]!.unit_price).times(pctN);
    const rounding = org?.rounding_mode === "per_total" ? "per_total" : "per_line";
    return items.data.map((i) => {
      const cs = comps.data.filter((c) => c.item_id === i.id) as Component[];
      const dim = { w: i.width_mm, h: i.height_mm, d: i.depth_mm, doors: i.door_count, drawers: i.drawer_count, shelves: i.shelf_count };
      const markup = pickMarkup(margins.data ?? [], i.id, i.category_id);
      const slots = i.material_slots as Record<string, string>;
      const before = calculateItemCost({ dim, components: cs, slots, prices: base, markupPct: markup, rounding });
      const after = calculateItemCost({ dim, components: cs, slots, prices: changed, markupPct: markup, rounding });
      // Keeping the current sales price: margin absorbs the change. Otherwise the price follows the markup.
      const salesAfter = keepPrice === "price" ? before.sales : after.sales;
      const marginBefore = before.sales.isZero() ? new Decimal(0) : before.sales.minus(before.cost).div(before.sales).times(100);
      const marginAfter = salesAfter.isZero() ? new Decimal(0) : salesAfter.minus(after.cost).div(salesAfter).times(100);
      return { i, before, after, salesAfter, marginBefore, marginAfter };
    }).filter((r) => !r.before.cost.eq(r.after.cost));
  }, [items.data, mats.data, hw.data, sets.data, lab.data, comps.data, margins.data, target, change, keepPrice, org?.rounding_mode]);

  if (!org) return null;
  if (!can("costs.view")) return <><PageHeader title={tr("Cost simulation")} /><p className="text-muted-foreground">{tr("Costs are hidden for your role.")}</p></>;
  const avg = (f: (r: (typeof rows)[number]) => Decimal) => rows.length ? rows.reduce((s, r) => s.plus(f(r)), new Decimal(0)).div(rows.length) : new Decimal(0);

  return (
    <>
      <PageHeader title={tr("Cost simulation")} description={tr("What happens to your costs and margins if a price changes? Nothing is saved.")} />
      <Card className="mb-6">
        <CardContent className="grid gap-4 p-5 sm:grid-cols-3">
          <div className="space-y-1.5"><Label htmlFor="t">{tr("Price that changes")}</Label>
            <Select value={target} onValueChange={setTarget}><SelectTrigger id="t"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["board", "front", "worktop", "edge", "glass", "metal"].map((k) => <SelectItem key={k} value={`kind:${k}`}>{tr("All")} {tx(k)} {tr("materials")}</SelectItem>)}
                <SelectItem value="hardware">{tr("All hardware")}</SelectItem>
                <SelectItem value="labor">{tr("All labour rates")}</SelectItem>
                {mats.data?.map((m) => <SelectItem key={m.id} value={`mat:${m.id}`}>{tx(m.name)}</SelectItem>)}
              </SelectContent></Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="c">{tr("Change (%)")}</Label><Input id="c" inputMode="decimal" value={change} onChange={(e) => setChange(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="k">{tr("Sales prices")}</Label>
            <Select value={keepPrice} onValueChange={setKeepPrice}><SelectTrigger id="k"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="price">{tr("Keep current sales prices")}</SelectItem><SelectItem value="markup">{tr("Keep markup (prices follow)")}</SelectItem></SelectContent></Select>
          </div>
        </CardContent>
      </Card>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label={tr("Items affected")} v={String(rows.length)} />
        <Stat label={tr("Average cost change")} v={`€ ${avg((r) => r.after.cost.minus(r.before.cost)).toFixed(2)}`} />
        <Stat label={tr("Average margin")} v={`${avg((r) => r.marginBefore).toFixed(1)}% → ${avg((r) => r.marginAfter).toFixed(1)}%`} />
      </div>
      <Card className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>{tr("Item")}</TableHead><TableHead className="text-right">{tr("Cost now")}</TableHead><TableHead className="text-right">{tr("Cost after")}</TableHead><TableHead className="text-right">{tr("Sales after")}</TableHead><TableHead className="text-right">{tr("Margin")}</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.slice(0, 200).map((r) => (
              <TableRow key={r.i.id}>
                <TableCell><Link to="/library/$itemId" params={{ itemId: r.i.id }} className="hover:underline">{tx(r.i.name)}</Link></TableCell>
                <TableCell className="text-right">€ {r.before.cost.toFixed(2)}</TableCell>
                <TableCell className="text-right">€ {r.after.cost.toFixed(2)}</TableCell>
                <TableCell className="text-right">€ {r.salesAfter.toFixed(2)}</TableCell>
                <TableCell className="text-right">{r.marginBefore.toFixed(1)}% → {r.marginAfter.toFixed(1)}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {rows.length === 0 && <p className="p-6 text-sm text-muted-foreground">{tr("No items use this price.")}</p>}
      </Card>
    </>
  );
}

function Stat({ label, v }: { label: string; v: string }) {
  return <Card><CardContent className="p-5"><p className="text-sm text-muted-foreground">{tx(label)}</p><p className="mt-1 font-display text-2xl">{tx(v)}</p></CardContent></Card>;
}
