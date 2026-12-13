import { tr } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { myOrgsQuery, setActiveOrgId } from "@/lib/org";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({ meta: [...pageMeta(tr("Create your organization"), tr("Create your company workspace in KitchenFlow."))] }),
  component: Onboarding,
});

function Onboarding() {
  const [name, setName] = useState("");
  const [lang, setLang] = useState("nl");
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabase.rpc("create_organization", { _name: name, _language: lang });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    setActiveOrgId(data);
    await qc.invalidateQueries({ queryKey: myOrgsQuery.queryKey });
    toast.success(tr("Organization created"));
    navigate({ to: "/settings" });
  }

  return (
    <div className="mx-auto max-w-lg py-10">
      <h1 className="text-4xl font-medium">{tr("Create your organization")}</h1>
      <p className="mt-2 text-muted-foreground">{tr("This is your company's workspace. You'll be its owner and can invite your team next.")}</p>
      <form onSubmit={submit} className="mt-8 space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="org-name">{tr("Company name")}</Label>
          <Input id="org-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-lang">{tr("Language for client documents")}</Label>
          <Select value={lang} onValueChange={setLang}>
            <SelectTrigger id="org-lang"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="nl">{tr("Nederlands")}</SelectItem>
              <SelectItem value="fr">{tr("Français")}</SelectItem>
              <SelectItem value="en">{tr("English")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-sm text-muted-foreground">{tr("Defaults: Belgium, EUR, metric, VAT 21% and 6% renovation rate. You can change these afterwards.")}</p>
        <Button type="submit" disabled={busy}>{tr("Create organization")}</Button>
      </form>
    </div>
  );
}
