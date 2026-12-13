import { tr } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useState } from "react";
import { toast } from "sonner";
import { MarketingShell } from "@/components/site/MarketingShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/about")({
  head: () => ({ meta: pageMeta(tr("About & contact"), tr("Get in touch with KitchenFlow about software for your kitchen or interior studio.")) }),
  component: About,
});

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(255),
  company: z.string().trim().max(160).optional(),
  message: z.string().trim().min(5).max(4000),
});
type Values = z.infer<typeof schema>;

function About() {
  const { t } = useI18n();
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, reset, formState } = useForm<Values>({ resolver: zodResolver(schema) });
  const onSubmit = async (v: Values) => {
    const { error } = await supabase.from("contact_submissions").insert({ name: v.name, email: v.email, company: v.company || null, message: v.message });
    if (error) {
      toast.error(error.message.includes("Too many") ? error.message : tr("Your message could not be sent. Please try again."));
      return;
    }
    reset();
    setSent(true);
  };
  const err = formState.errors;
  return (
    <MarketingShell>
      <section className="mx-auto grid max-w-7xl gap-16 px-5 py-20 lg:grid-cols-2">
        <div>
          <h1 className="text-5xl font-medium">{t("about.title")}</h1>
          <p className="mt-6 text-lg text-muted-foreground">{t("about.body")}</p>
        </div>
        <div className="rounded-md border border-border bg-card p-8">
          <h2 className="text-2xl font-medium">{t("contact.title")}</h2>
          {sent ? (
            <p role="status" className="mt-6 text-muted-foreground">{t("contact.sent")}</p>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="c-name">{t("contact.name")}</Label>
                <Input id="c-name" autoComplete="name" aria-invalid={!!err.name} {...register("name")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-email">{t("contact.email")}</Label>
                <Input id="c-email" type="email" autoComplete="email" aria-invalid={!!err.email} {...register("email")} />
                {err.email && <p className="text-xs text-destructive">{tr("Enter a valid email address.")}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-company">{t("contact.company")}</Label>
                <Input id="c-company" autoComplete="organization" {...register("company")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-message">{t("contact.message")}</Label>
                <Textarea id="c-message" rows={5} aria-invalid={!!err.message} {...register("message")} />
                {err.message && <p className="text-xs text-destructive">{tr("Please write at least 5 characters.")}</p>}
              </div>
              <Button type="submit" disabled={formState.isSubmitting}>{t("contact.send")}</Button>
            </form>
          )}
        </div>
      </section>
    </MarketingShell>
  );
}
