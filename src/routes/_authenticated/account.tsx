import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({ meta: [...pageMeta(tr("Account"), tr("Manage your KitchenFlow profile and account security."))] }),
  component: Account,
});

function Account() {
  const qc = useQueryClient();
  const profile = useQuery({
    queryKey: ["profile"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const { data } = await supabase.from("profiles").select("id, full_name").eq("id", auth.user!.id).maybeSingle();
      return { id: auth.user!.id, email: auth.user!.email ?? "", full_name: data?.full_name ?? "" };
    },
  });
  const [name, setName] = useState("");
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  useEffect(() => setName(profile.data?.full_name ?? ""), [profile.data]);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("profiles").update({ full_name: name.trim() }).eq("id", profile.data!.id);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["profile"] });
    toast.success(tr("Profile saved"));
  }
  async function savePw(e: FormEvent) {
    e.preventDefault();
    const { error: signErr } = await supabase.auth.signInWithPassword({ email: profile.data!.email, password: current });
    if (signErr) { toast.error(tr("Current password is incorrect")); return; }
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) { toast.error(error.message); return; }
    setCurrent("");
    setPw("");
    toast.success(tr("Password changed"));
  }

  return (
    <>
      <PageHeader title={tr("Account")} description={tx(profile.data?.email) ?? ""} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-lg">{tr("Profile")}</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={saveName} className="space-y-4">
              <div className="space-y-1.5"><Label htmlFor="fn">{tr("Full name")}</Label><Input id="fn" required value={name} onChange={(e) => setName(e.target.value)} /></div>
              <Button type="submit">{tr("Save")}</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-lg">{tr("Change password")}</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={savePw} className="space-y-4">
              <div className="space-y-1.5"><Label htmlFor="cur">{tr("Current password")}</Label><Input id="cur" type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="npw">{tr("New password")}</Label><Input id="npw" type="password" required minLength={8} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
              <Button type="submit">{tr("Change password")}</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
