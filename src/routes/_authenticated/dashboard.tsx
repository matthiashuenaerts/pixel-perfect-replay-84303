import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle } from "lucide-react";
import { PageHeader } from "@/components/app/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/lib/org";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [...pageMeta(tr("Dashboard"), tr("Your KitchenFlow workspace overview and recent organization activity."))] }),
  component: Dashboard,
});

function Dashboard() {
  const { org, can } = useActiveOrg();
  const orgId = org?.id ?? "";
  const stats = useQuery({
    queryKey: ["dashboard", orgId],
    enabled: !!org,
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const [members, invites, profile] = await Promise.all([
        supabase.from("memberships").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
        can("members.manage")
          ? supabase.from("invitations").select("id", { count: "exact", head: true }).eq("organization_id", orgId).is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString())
          : Promise.resolve({ count: null }),
        supabase.from("profiles").select("full_name").eq("id", auth.user?.id ?? "").maybeSingle(),
      ]);
      return { members: members.count ?? 0, invites: invites.count, hasName: !!profile.data?.full_name };
    },
  });
  const activity = useQuery({
    queryKey: ["activity", orgId],
    enabled: !!org && can("audit.view"),
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_log").select("id, action, created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(6);
      if (error) throw error;
      return data;
    },
  });
  if (!org) return null;
  const s = stats.data;
  const checklist = [
    { done: true, label: tr("Create your organization"), to: "/onboarding" as const },
    { done: org.updated_at !== org.created_at, label: tr("Review regional defaults and VAT"), to: "/settings" as const },
    { done: (s?.members ?? 0) > 1 || (s?.invites ?? 0) > 0, label: tr("Invite a team member"), to: "/team" as const },
    { done: !!s?.hasName, label: tr("Complete your profile"), to: "/account" as const },
  ];
  return (
    <>
      <PageHeader title={tr`Welcome to ${org.name}`} description={tr("An overview of your workspace.")} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label={tr("Team members")} value={s?.members} />
        <Stat label={tr("Open invitations")} value={s?.invites ?? "—"} />
        <Stat label={tr("Your role")} value={org.role} />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-lg">{tr("Getting started")}</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {checklist.map((c) => (
                <li key={c.label}>
                  <Link to={c.to} className="flex items-center gap-3 text-sm hover:underline">
                    {c.done ? <CheckCircle2 className="size-4 text-accent" /> : <Circle className="size-4 text-muted-foreground" />}
                    <span className={c.done ? "text-muted-foreground line-through" : ""}>{tx(c.label)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        {can("audit.view") && (
          <Card>
            <CardHeader><CardTitle className="text-lg">{tr("Recent activity")}</CardTitle></CardHeader>
            <CardContent>
              {activity.data?.length ? (
                <ul className="space-y-2 text-sm">
                  {activity.data.map((a) => (
                    <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                      <span className="truncate">{a.action.replace(/[._]/g, " ")}</span>
                      <time className="text-muted-foreground">{new Date(a.created_at).toLocaleString()}</time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{tr("No activity yet.")}</p>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string | number | undefined }) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-sm text-muted-foreground">{tx(label)}</p>
        <p className="mt-1 font-display text-3xl capitalize">{tx(value) ?? "…"}</p>
      </CardContent>
    </Card>
  );
}
