import { tr } from "@/lib/i18n";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import hero from "@/assets/hero.jpg.asset.json";
import detail from "@/assets/detail.jpg.asset.json";
import { MarketingShell } from "@/components/site/MarketingShell";
import { Button } from "@/components/ui/button";
import { useI18n, type TKey } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: pageMeta(
      tr("Kitchen & interior sales software"),
      tr("KitchenFlow connects measuring, design, visualisation, pricing, sales, production and invoicing for kitchen and interior companies."),
      hero.url,
    ),
  }),
  component: Home,
});

const CHAIN: TKey[] = ["chain.measure", "chain.design", "chain.visualize", "chain.price", "chain.sell", "chain.produce", "chain.invoice"];

function Home() {
  const { t } = useI18n();
  return (
    <MarketingShell>
      <section className="relative isolate overflow-hidden">
        <img src={hero.url} alt={tr("Contemporary oak and stone kitchen")} width={1536} height={1024} fetchPriority="high" className="absolute inset-0 -z-10 size-full object-cover" />
        <div className="absolute inset-0 -z-10 bg-linear-to-r from-background via-background/85 to-background/10" />
        <div className="mx-auto max-w-7xl px-5 py-24 sm:py-36">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">{t("hero.eyebrow")}</p>
          <h1 className="mt-5 max-w-2xl text-5xl leading-[1.05] font-medium sm:text-7xl">{t("hero.title")}</h1>
          <p className="mt-6 max-w-xl text-lg text-muted-foreground">{t("hero.body")}</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link to="/auth" search={{ mode: "signup" }}>{t("hero.cta")} <ArrowRight /></Link></Button>
            <Button asChild size="lg" variant="outline" className="bg-background/60"><Link to="/features">{t("hero.secondary")}</Link></Button>
          </div>
        </div>
      </section>

      <section className="border-y border-border bg-card">
        <div className="mx-auto max-w-7xl px-5 py-14">
          <h2 className="text-2xl font-medium">{t("chain.title")}</h2>
          <ol className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-4 lg:grid-cols-7">
            {CHAIN.map((k, i) => (
              <li key={k} className="bg-card p-5">
                <span className="font-display text-sm text-accent">{String(i + 1).padStart(2, "0")}</span>
                <p className="mt-2 font-medium">{t(k)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-24 lg:grid-cols-2">
        <img src={detail.url} alt={tr("Oak panel, hinge and measured drawing on a stone worktop")} width={1024} height={1536} loading="lazy" className="aspect-[4/5] w-full rounded-md object-cover" />
        <div className="space-y-10">
          {([1, 2, 3] as const).map((n) => (
            <div key={n}>
              <h3 className="text-2xl font-medium">{t(`value.${n}.t` as TKey)}</h3>
              <p className="mt-2 text-muted-foreground">{t(`value.${n}.b` as TKey)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-5 py-16 md:flex-row md:items-center">
          <div>
            <h2 className="text-3xl font-medium">{t("cta.title")}</h2>
            <p className="mt-2 opacity-75">{t("cta.body")}</p>
          </div>
          <Button asChild size="lg" variant="secondary"><Link to="/auth" search={{ mode: "signup" }}>{t("hero.cta")}</Link></Button>
        </div>
      </section>
    </MarketingShell>
  );
}
