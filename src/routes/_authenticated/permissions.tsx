import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/AppShell";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { matrixQuery, useActiveOrg } from "@/lib/org";
import { canEditMatrixRow, PERMISSIONS, ROLES } from "@/lib/permissions";

export const Route = createFileRoute("/_authenticated/permissions")({
  head: () => ({ meta: [...pageMeta(tr("Permissions"), tr("Configure organization role permissions for KitchenFlow projects, libraries and pricing."))] }),
  component: Permissions,
});

function Permissions() {
  const { org } = useActiveOrg();
  const qc = useQueryClient();
  const matrix = useQuery({ ...matrixQuery(org?.id ?? "none"), enabled: !!org });
  if (!org) return null;
  const roles = ROLES.filter((r) => r !== "owner");

  async function toggle(id: string, allowed: boolean) {
    const { error, count } = await supabase.from("permission_matrix").update({ allowed }, { count: "exact" }).eq("id", id);
    if (error || count === 0) { toast.error(tr("You can't change this permission")); return; }
    await qc.invalidateQueries({ queryKey: matrixQuery(org!.id).queryKey });
  }

  return (
    <>
      <PageHeader title={tr("Permissions")} description={tr("What each role may do in this organization. Owners can always do everything.")} />
      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tr("Permission")}</TableHead>
              {roles.map((r) => <TableHead key={r} className="text-center capitalize">{tr(r)}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {PERMISSIONS.map((p) => (
              <TableRow key={p.key}>
                <TableCell>{tx(p.label)}</TableCell>
                {roles.map((r) => {
                  const row = matrix.data?.find((m) => m.role === r && m.permission === p.key);
                  return (
                    <TableCell key={r} className="text-center">
                      {row && (
                        <Switch
                          checked={row.allowed}
                          disabled={!canEditMatrixRow(org.role, r)}
                          aria-label={tr`${p.label} for ${r}`}
                          onCheckedChange={(v) => toggle(row.id, v)}
                        />
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
