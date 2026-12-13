import { tr } from "@/lib/i18n";
import { createFileRoute, Link } from "@tanstack/react-router";
import { MarketingShell } from "@/components/site/MarketingShell";
import { Button } from "@/components/ui/button";
import { useI18n, type TKey } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/pricing")({
  head: () => ({ meta: pageMeta(tr("Pricing"), tr("Starter, Professional and Enterprise plans for kitchen and interior studios.")) }),
  component: Pricing,
});

const PLANS: { name: TKey; body: TKey }[] = [
  { name: "pricing.starter", body: "pricing.starter.b" },
  { name: "pricing.pro", body: "pricing.pro.b" },
  { name: "pricing.ent", body: "pricing.ent.b" },
];

function Pricing() {
  const { t } = useI18n();
  return (
    <MarketingShell>
      <section className="mx-auto max-w-7xl px-5 py-20">
        <h1 className="max-w-3xl text-5xl font-medium">{t("pricing.title")}</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">{t("pricing.intro")}</p>
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {PLANS.map((p, i) => (
            <article key={p.name} className={`flex flex-col rounded-md border p-8 ${i === 1 ? "border-primary bg-card shadow-sm" : "border-border bg-card"}`}>
              <h2 className="text-3xl font-medium">{t(p.name)}</h2>
              <p className="mt-3 flex-1 text-muted-foreground">{t(p.body)}</p>
              <Button asChild className="mt-8" variant={i === 1 ? "default" : "outline"}><Link to="/about">{t("pricing.ask")}</Link></Button>
            </article>
          ))}
        </div>
      </section>
    </MarketingShell>
  );
}
