import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/app/AppShell";
import { CrudTable, money } from "@/components/app/CrudTable";
import { hardwareQuery, suppliersQuery } from "@/lib/library";
import { useActiveOrg } from "@/lib/org";

export const Route = createFileRoute("/_authenticated/hardware")({
  head: () => ({ meta: [...pageMeta("Hardware", "Manage hardware, fittings and accessory prices for KitchenFlow cabinet calculations.")] }),
  component: Page,
});

function Page() {
  const { org, can } = useActiveOrg();
  const orgId = org?.id ?? "";
  const rows = useQuery({ ...hardwareQuery(orgId), enabled: !!org });
  const sup = useQuery({ ...suppliersQuery(orgId), enabled: !!org });
  if (!org) return null;
  if (!can("costs.view")) return <><PageHeader title="Hardware & accessories" /><p className="text-muted-foreground">Prices are hidden for your role.</p></>;
  return (
    <>
      <PageHeader title="Hardware & accessories" description="Hinges, runners, handles, lighting and other bought-in parts." />
      <CrudTable table="hardware" noun="part" orgId={orgId} canEdit={can("library.manage")} queryKey={["lib", "hardware"]} rows={rows.data ?? []} fields={[
        { key: "name", label: "Name", required: true },
        { key: "sku", label: "SKU" },
        { key: "category", label: "Category", type: "select", required: true, options: ["fitting", "handle", "appliance", "lighting", "decor", "other"].map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) })) },
        { key: "supplier_id", label: "Supplier", type: "select", options: (sup.data ?? []).map((s) => ({ value: s.id, label: s.name })) },
        { key: "unit_price", label: "Unit price (€)", type: "decimal", required: true, format: money },
        { key: "unit", label: "Unit", required: true },
      ]} />
    </>
  );
}
