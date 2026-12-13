import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/app/AppShell";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/lib/org";

export const Route = createFileRoute("/_authenticated/audit")({
  head: () => ({ meta: [...pageMeta(tr("Audit log"), tr("Review organization actions and saved project activity in KitchenFlow."))] }),
  component: Audit,
});

function Audit() {
  const { org, can } = useActiveOrg();
  const allowed = can("audit.view");
  const log = useQuery({
    queryKey: ["audit", org?.id],
    enabled: !!org && allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_log").select("id, action, details, created_at").eq("organization_id", org!.id).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });
  if (!org) return null;
  return (
    <>
      <PageHeader title={tr("Audit log")} description={tr("Sensitive actions in this organization (latest 200).")} />
      {!allowed ? (
        <p className="text-muted-foreground">{tr("You don't have access to the audit log.")}</p>
      ) : (
        <Card>
          <Table>
            <TableHeader><TableRow><TableHead>{tr("When")}</TableHead><TableHead>{tr("Action")}</TableHead><TableHead>{tr("Details")}</TableHead></TableRow></TableHeader>
            <TableBody>
              {log.data?.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{new Date(a.created_at).toLocaleString()}</TableCell>
                  <TableCell>{tx(a.action)}</TableCell>
                  <TableCell className="max-w-md truncate font-mono text-xs">{JSON.stringify(a.details)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {log.data?.length === 0 && <p className="p-6 text-sm text-muted-foreground">{tr("No activity yet.")}</p>}
        </Card>
      )}
    </>
  );
}
