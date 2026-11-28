import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/app/AppShell";
import { CrudTable, money } from "@/components/app/CrudTable";
import { laborQuery } from "@/lib/library";
import { useActiveOrg } from "@/lib/org";

export const Route = createFileRoute("/_authenticated/labor")({
  head: () => ({ meta: [...pageMeta("Labour", "Manage labour operations and hourly rates for KitchenFlow cost formulas.")] }),
  component: Page,
});

function Page() {
  const { org, can } = useActiveOrg();
  const orgId = org?.id ?? "";
  const rows = useQuery({ ...laborQuery(orgId), enabled: !!org });
  if (!org) return null;
  if (!can("costs.view")) return <><PageHeader title="Labour operations" /><p className="text-muted-foreground">Rates are hidden for your role.</p></>;
  return (
    <>
      <PageHeader title="Labour operations" description="Hourly rates used by cost formulas (quantity = hours)." />
      <CrudTable table="labor_operations" noun="operation" orgId={orgId} canEdit={can("library.manage")} queryKey={["lib", "labor"]} rows={rows.data ?? []} fields={[
        { key: "name", label: "Operation", required: true },
        { key: "hourly_rate", label: "Hourly rate (€)", type: "decimal", required: true, format: money },
      ]} />
    </>
  );
}
