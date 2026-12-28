import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/lib/org";
import { assignableRoles, ROLES, type Role } from "@/lib/permissions";

export const Route = createFileRoute("/_authenticated/team")({
  head: () => ({ meta: [...pageMeta(tr("Team"), tr("Manage your KitchenFlow team, organization roles and invitations."))] }),
  component: Team,
});

function Team() {
  const { org, can } = useActiveOrg();
  const qc = useQueryClient();
  const orgId = org?.id ?? "";
  const manage = can("members.manage");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("designer");
  const [link, setLink] = useState<string | null>(null);

  const me = useQuery({ queryKey: ["me"], queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null });
  const members = useQuery({
    queryKey: ["members", orgId],
    enabled: !!org,
    queryFn: async () => {
      const [m, r] = await Promise.all([
        supabase.from("memberships").select("user_id, created_at, profiles(full_name)").eq("organization_id", orgId),
        supabase.from("user_roles").select("user_id, role").eq("organization_id", orgId),
      ]);
      if (m.error) throw m.error;
      if (r.error) throw r.error;
      return m.data.map((x) => ({ ...x, role: (r.data.find((y) => y.user_id === x.user_id)?.role ?? "viewer") as Role }));
    },
  });
  const invites = useQuery({
    queryKey: ["invites", orgId],
    enabled: !!org && manage,
    queryFn: async () => {
      const { data, error } = await supabase.from("invitations").select("id, email, role, expires_at").eq("organization_id", orgId).is("accepted_at", null).is("revoked_at", null).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  if (!org) return null;
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["members", orgId] }), qc.invalidateQueries({ queryKey: ["invites", orgId] }), qc.invalidateQueries({ queryKey: ["dashboard", orgId] })]);

  async function invite(e: FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase.rpc("create_invitation", { _org: orgId, _email: email, _role: role });
    if (error) { toast.error(error.message); return; }
    setLink(`${window.location.origin}/invite/${data}`);
    setEmail("");
    await refresh();
  }
  async function changeRole(userId: string, r: Role) {
    const { error } = await supabase.rpc("set_member_role", { _org: orgId, _user: userId, _role: r });
    if (error) { toast.error(error.message); return; }
    toast.success(tr("Role updated"));
    await refresh();
  }
  async function remove(userId: string) {
    if (!window.confirm(tr("Remove this member from the organization?"))) return;
    const { error } = await supabase.rpc("remove_member", { _org: orgId, _user: userId });
    if (error) { toast.error(error.message); return; }
    await refresh();
  }
  async function revoke(id: string) {
    const { error } = await supabase.rpc("revoke_invitation", { _id: id });
    if (error) { toast.error(error.message); return; }
    await refresh();
  }

  return (
    <>
      <PageHeader title={tr("Team")} description={tr("People in this organization and their roles.")} />
      {manage && (
        <Card className="mb-6">
          <CardHeader><CardTitle className="text-lg">{tr("Invite a team member")}</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={invite} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_auto] sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="inv-email">{tr("Email")}</Label>
                <Input id="inv-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-role">{tr("Role")}</Label>
                <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                  <SelectTrigger id="inv-role" className="capitalize"><SelectValue /></SelectTrigger>
                  <SelectContent>{ROLES.filter((r) => r !== "owner" || org.role === "owner").map((r) => <SelectItem key={r} value={r} className="capitalize">{tr(r)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <Button type="submit">{tr("Create invite link")}</Button>
            </form>
            {link && (
              <div className="mt-4 rounded-md border border-border bg-muted p-3 text-sm">
                <p className="mb-2 text-muted-foreground">{tr("Send this link to the person you invited. It works once, for their email only, and expires in 7 days.")}</p>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <code className="truncate">{tx(link)}</code>
                  <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(link); toast.success(tr("Link copied")); }}><Copy /> {tr("Copy")}</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>{tr("Name")}</TableHead><TableHead>{tr("Role")}</TableHead><TableHead>{tr("Joined")}</TableHead><TableHead className="sr-only">{tr("Actions")}</TableHead></TableRow></TableHeader>
          <TableBody>
            {members.data?.map((m) => {
              const isSelf = m.user_id === me.data;
              const options = manage ? assignableRoles(org.role, m.role, isSelf) : [];
              return (
                <TableRow key={m.user_id}>
                  <TableCell>{tx(m.profiles?.full_name) || tr("Unnamed member")}{isSelf && <span className="ml-2 text-xs text-muted-foreground">{tr("(you)")}</span>}</TableCell>
                  <TableCell>
                    {options.length ? (
                      <Select value={m.role} onValueChange={(v) => changeRole(m.user_id, v as Role)}>
                        <SelectTrigger className="h-8 w-36 capitalize" aria-label={tr("Role")}><SelectValue /></SelectTrigger>
                        <SelectContent>{options.map((r) => <SelectItem key={r} value={r} className="capitalize">{tr(r)}</SelectItem>)}</SelectContent>
                      </Select>
                    ) : <span className="capitalize">{tr(m.role)}</span>}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{new Date(m.created_at).toLocaleDateString()}</TableCell>
                  <TableCell className="text-right">
                    {(isSelf || options.length > 0) && <Button size="sm" variant="ghost" onClick={() => remove(m.user_id)}>{isSelf ? tr("Leave") : tr("Remove")}</Button>}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
      {manage && !!invites.data?.length && (
        <Card className="mt-6">
          <CardHeader><CardTitle className="text-lg">{tr("Pending invitations")}</CardTitle></CardHeader>
          <Table>
            <TableBody>
              {invites.data.map((i) => (
                <TableRow key={i.id}>
                  <TableCell>{tx(i.email)}</TableCell>
                  <TableCell className="capitalize">{tr(i.role)}</TableCell>
                  <TableCell className="text-muted-foreground">{tr("Expires")} {new Date(i.expires_at).toLocaleDateString()}</TableCell>
                  <TableCell className="text-right"><Button size="sm" variant="ghost" onClick={() => revoke(i.id)}>{tr("Revoke")}</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
