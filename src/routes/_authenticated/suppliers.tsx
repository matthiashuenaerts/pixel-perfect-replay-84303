import { tr } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/app/AppShell";
import { CrudTable } from "@/components/app/CrudTable";
import { suppliersQuery } from "@/lib/library";
import { useActiveOrg } from "@/lib/org";

export const Route = createFileRoute("/_authenticated/suppliers")({
  head: () => ({ meta: [...pageMeta(tr("Suppliers"), tr("Manage supplier contacts for KitchenFlow materials and hardware."))] }),
  component: Page,
});

function Page() {
  const { org, can } = useActiveOrg();
  const orgId = org?.id ?? "";
  const rows = useQuery({ ...suppliersQuery(orgId), enabled: !!org });
  if (!org) return null;
  return (
    <>
      <PageHeader title={tr("Suppliers")} description={tr("Who you buy boards, fronts, worktops and hardware from.")} />
      <CrudTable table="suppliers" noun="supplier" orgId={orgId} canEdit={can("library.manage")} queryKey={["lib", "suppliers"]} rows={rows.data ?? []} fields={[
        { key: "name", label: tr("Name"), required: true },
        { key: "email", label: tr("Email") },
        { key: "phone", label: tr("Phone") },
        { key: "notes", label: tr("Notes") },
      ]} />
    </>
  );
}
