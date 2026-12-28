import { tr, tx } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import Decimal from "decimal.js";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { myOrgsQuery, useActiveOrg } from "@/lib/org";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [...pageMeta(tr("Organization settings"), tr("Manage regional settings, document language, VAT rates and rounding in KitchenFlow."))] }),
  component: Settings,
});

const LANGS = [
  { v: "nl", l: "Nederlands" },
  { v: "fr", l: "Français" },
  { v: "en", l: "English" },
];

function Settings() {
  const { org, can } = useActiveOrg();
  const qc = useQueryClient();
  const editable = can("organization.manage");
  const [f, setF] = useState({ name: "", country: "BE", currency: "EUR", default_language: "nl", document_language: "nl", vat_standard_rate: "21", vat_reduced_rate: "6", rounding_mode: "per_line" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (org)
      setF({
        name: org.name, country: org.country, currency: org.currency, default_language: org.default_language,
        document_language: org.document_language, vat_standard_rate: String(org.vat_standard_rate),
        vat_reduced_rate: String(org.vat_reduced_rate), rounding_mode: org.rounding_mode,
      });
  }, [org]);
  if (!org) return null;

  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!org) return;
    let std: Decimal, red: Decimal;
    try {
      std = new Decimal(f.vat_standard_rate.replace(",", "."));
      red = new Decimal(f.vat_reduced_rate.replace(",", "."));
    } catch {
      { toast.error(tr("VAT rates must be numbers")); return; }
    }
    if (std.lt(0) || std.gt(100) || red.lt(0) || red.gt(100)) { toast.error(tr("VAT rates must be between 0 and 100")); return; }
    setBusy(true);
    const { error } = await supabase.from("organizations").update({
      name: f.name.trim(), country: f.country.trim().toUpperCase(), currency: f.currency.trim().toUpperCase(),
      default_language: f.default_language, document_language: f.document_language,
      vat_standard_rate: std.toNumber(), vat_reduced_rate: red.toNumber(), rounding_mode: f.rounding_mode,
    }).eq("id", org.id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: myOrgsQuery.queryKey });
    toast.success(tr("Settings saved"));
  }

  return (
    <>
      <PageHeader title={tr("Organization")} description={editable ? tr("Company details and regional defaults.") : tr("You can view these settings; ask an owner or admin to change them.")} />
      <Card>
        <CardContent className="p-6">
          <form onSubmit={save}>
            <fieldset disabled={!editable || busy} className="grid gap-5 sm:grid-cols-2">
              <Field label={tr("Company name")} id="name"><Input id="name" required minLength={2} value={f.name} onChange={(e) => set("name")(e.target.value)} /></Field>
              <Field label={tr("Country code")} id="country"><Input id="country" maxLength={2} value={f.country} onChange={(e) => set("country")(e.target.value)} /></Field>
              <Field label={tr("Currency")} id="currency"><Input id="currency" maxLength={3} value={f.currency} onChange={(e) => set("currency")(e.target.value)} /></Field>
              <Field label={tr("Rounding")} id="rounding">
                <Select value={f.rounding_mode} onValueChange={set("rounding_mode")} disabled={!editable}>
                  <SelectTrigger id="rounding"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="per_line">{tr("Round per line")}</SelectItem>
                    <SelectItem value="per_total">{tr("Round on the total")}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label={tr("Standard VAT (%)")} id="vat-std"><Input id="vat-std" inputMode="decimal" value={f.vat_standard_rate} onChange={(e) => set("vat_standard_rate")(e.target.value)} /></Field>
              <Field label={tr("Reduced renovation VAT (%)")} id="vat-red"><Input id="vat-red" inputMode="decimal" value={f.vat_reduced_rate} onChange={(e) => set("vat_reduced_rate")(e.target.value)} /></Field>
              <Field label={tr("Team language")} id="lang">
                <Select value={f.default_language} onValueChange={set("default_language")} disabled={!editable}>
                  <SelectTrigger id="lang"><SelectValue /></SelectTrigger>
                  <SelectContent>{LANGS.map((l) => <SelectItem key={l.v} value={l.v}>{tx(l.l)}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label={tr("Client document language")} id="doclang">
                <Select value={f.document_language} onValueChange={set("document_language")} disabled={!editable}>
                  <SelectTrigger id="doclang"><SelectValue /></SelectTrigger>
                  <SelectContent>{LANGS.map((l) => <SelectItem key={l.v} value={l.v}>{tx(l.l)}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              {editable && <div className="sm:col-span-2"><Button type="submit">{tr("Save changes")}</Button></div>}
            </fieldset>
          </form>
        </CardContent>
      </Card>
    </>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{tx(label)}</Label>
      {children}
    </div>
  );
}
