import { createFileRoute } from "@tanstack/react-router";
import { Ruler, PencilRuler, Sparkles, Calculator, Factory, ReceiptText } from "lucide-react";
import { MarketingShell } from "@/components/site/MarketingShell";
import { useI18n, type TKey } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/features")({
  head: () => ({ meta: pageMeta("Features", "Measure, design, render, quote, produce and invoice kitchens with KitchenFlow.") }),
  component: Features,
});

const ITEMS: { icon: typeof Ruler; title: TKey; body: TKey }[] = [
  { icon: Ruler, title: "chain.measure", body: "f.measure" },
  { icon: PencilRuler, title: "chain.design", body: "f.design" },
  { icon: Sparkles, title: "chain.visualize", body: "f.render" },
  { icon: Calculator, title: "chain.price", body: "f.quote" },
  { icon: Factory, title: "chain.produce", body: "f.produce" },
  { icon: ReceiptText, title: "chain.invoice", body: "f.invoice" },
];

function Features() {
  const { t } = useI18n();
  return (
    <MarketingShell>
      <section className="mx-auto max-w-7xl px-5 py-20">
        <h1 className="max-w-3xl text-5xl font-medium">{t("features.title")}</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">{t("features.intro")}</p>
        <div className="mt-14 grid gap-px overflow-hidden rounded-md border border-border bg-border md:grid-cols-2 lg:grid-cols-3">
          {ITEMS.map(({ icon: Icon, title, body }) => (
            <article key={title} className="bg-card p-8">
              <Icon className="size-6 text-accent" aria-hidden="true" />
              <h2 className="mt-5 text-2xl font-medium">{t(title)}</h2>
              <p className="mt-2 text-muted-foreground">{t(body)}</p>
            </article>
          ))}
        </div>
        <p className="mt-8 max-w-2xl text-sm text-muted-foreground">{t("features.roadmap")}</p>
      </section>
    </MarketingShell>
  );
}
