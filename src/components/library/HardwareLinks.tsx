import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import { Check, ChevronsUpDown, Layers, Link2Off, PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { HardwareLine } from "@/lib/planner/cabinet";
import { CATEGORY_KEYS, HARDWARE_CATEGORIES, articleMap, categoryOf, isSet, lineCategory, linkLines, linkedTotal, partsOf, setPrice, unlinked, type Article, type HardwareCategory, type SetPart } from "@/lib/planner/hardware";

const eur = (v: Decimal.Value) => `€ ${new Decimal(v).toFixed(2)}`;
const TEXT = {
  nl: { choose: "Kies artikel uit de beslaglijst", search: "Zoek op naam of artikelnummer", all: "Alles", none: "Geen artikel", empty: "Geen artikelen gevonden. Voeg ze toe in Hardware.", set: "set" },
  en: { choose: "Choose an article", search: "Search by name or SKU", all: "All", none: "No article", empty: "No articles found.", set: "set" },
} as const;

/** Article chooser split by hardware category, with search. Shows the full price of combined articles. */
export function ArticlePicker({ articles, sets, value, onPick, disabled = false, category, lang = "nl", exclude = [], label }: {
  articles: Article[]; sets: SetPart[]; value: string | null; onPick: (id: string | null) => void; disabled?: boolean;
  /** Category opened first. */ category?: HardwareCategory; lang?: "nl" | "en"; exclude?: string[]; label?: string;
}) {
  const t = TEXT[lang], map = useMemo(() => articleMap(articles), [articles]);
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), [cat, setCat] = useState<HardwareCategory | "all" | null>(null);
  const usable = articles.filter((a) => !exclude.includes(a.id));
  const counts = new Map<HardwareCategory, number>(); for (const a of usable) counts.set(categoryOf(a.category), (counts.get(categoryOf(a.category)) ?? 0) + 1);
  const active = cat ?? (category && counts.get(category) ? category : "all"), needle = q.trim().toLowerCase();
  const shown = usable.filter((a) => (needle ? true : active === "all" || categoryOf(a.category) === active)).filter((a) => !needle || a.name.toLowerCase().includes(needle) || (a.sku ?? "").toLowerCase().includes(needle)).slice(0, 60);
  const current = value ? map.get(value) : undefined;
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button type="button" variant="outline" size="sm" disabled={disabled} aria-label={label ?? t.choose} className="h-8 w-full min-w-0 justify-between gap-1 px-2 text-xs font-normal">
        <span className={`min-w-0 truncate ${current ? "" : "text-muted-foreground"}`}>{current ? current.name : label ?? t.choose}</span><ChevronsUpDown className="size-3 shrink-0 opacity-60" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" className="w-[min(92vw,26rem)] space-y-2 p-2" onKeyDown={(e) => e.stopPropagation()}>
      <Input autoFocus aria-label={t.search} placeholder={t.search} className="h-8 text-xs" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="flex flex-wrap gap-1" role="group" aria-label="Categorie">
        {(["all", ...CATEGORY_KEYS.filter((k) => counts.get(k))] as const).map((k) => <button key={k} type="button" aria-pressed={active === k} onClick={() => { setCat(k); setQ(""); }}
          className={`rounded-full border px-2 py-0.5 text-[11px] ${active === k && !needle ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>
          {k === "all" ? `${t.all} ${usable.length}` : `${HARDWARE_CATEGORIES[k][lang]} ${counts.get(k)}`}</button>)}
      </div>
      <div className="max-h-64 overflow-y-auto rounded-md border border-border">
        {value && <button type="button" className="flex w-full items-center gap-2 border-b border-border px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted" onClick={() => { onPick(null); setOpen(false); }}><Link2Off className="size-3" />{t.none}</button>}
        {shown.map((a) => <button key={a.id} type="button" className="grid w-full grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-2 border-b border-border/60 px-2 py-1.5 text-left text-xs last:border-0 hover:bg-muted" onClick={() => { onPick(a.id); setOpen(false); }}>
          {a.id === value ? <Check className="size-3" /> : <span />}
          <span className="min-w-0"><span className="block truncate">{a.name}{isSet(a.id, sets) && <span className="ml-1 rounded bg-primary/10 px-1 text-[10px] text-primary">{t.set}</span>}</span><span className="block truncate text-[10px] text-muted-foreground">{[a.sku, HARDWARE_CATEGORIES[categoryOf(a.category)][lang], a.organization_id ? null : "starter"].filter(Boolean).join(" · ")}</span></span>
          <span className="font-mono">{eur(setPrice(a.id, map, sets))}</span>
        </button>)}
        {!shown.length && <p className="p-3 text-xs text-muted-foreground">{t.empty}</p>}
      </div>
    </PopoverContent>
  </Popover>;
}

const GROUPS: HardwareLine["group"][] = ["Verbindingen", "Scharnieren en kleppen", "Grepen", "Laden", "Korpus", "Interieur", "Eigen beslag"];
/** The cabinet's hardware list with an article from the catalogue per line and the resulting price. */
export function HardwareLinks({ lines, chosen, articles, sets, readonly, onLink, onCreateMissing }: {
  lines: HardwareLine[]; chosen: Record<string, string>; articles: Article[]; sets: SetPart[]; readonly: boolean;
  onLink: (key: string, id: string | null) => void;
  /** Adds an article (price 0) to the own hardware list for every line without one. */
  onCreateMissing?: (rows: HardwareLine[]) => void;
}) {
  const map = useMemo(() => articleMap(articles), [articles]);
  const rows = linkLines(lines, chosen, articles, sets), missing = unlinked(rows), total = linkedTotal(rows);
  if (!lines.length) return <p className="text-[11px] text-muted-foreground">Nog geen beslag.</p>;
  return <div className="space-y-2">
    {GROUPS.filter((g) => rows.some((r) => r.line.group === g)).map((g) => <div key={g}>
      <p className="pb-0.5 text-[11px] font-medium text-muted-foreground">{g}</p>
      {rows.filter((r) => r.line.group === g).map((r) => <div key={r.line.key} className="space-y-1 border-t border-border/60 py-1.5 text-xs" title={r.line.rule}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
          <span className="min-w-0 truncate">{r.line.name}</span>
          <span className={`rounded px-1 text-[10px] ${r.line.variable ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{r.line.variable ? "variabel" : "vast"}</span>
          <span className="w-14 text-right font-mono">{r.line.unit === "m" ? `${r.line.qty.toFixed(2)} m` : `${r.line.qty} st`}</span>
        </div>
        {r.included ? <p className="text-[11px] text-muted-foreground">Inbegrepen in de scharnierset — niet apart gerekend.</p> : <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <ArticlePicker articles={articles} sets={sets} value={r.article?.id ?? null} disabled={readonly || r.line.key.startsWith("extra:")} category={categoryOf(r.article?.category ?? "") === "other" ? lineCategory(r.line) : categoryOf(r.article?.category ?? "")} onPick={(id) => onLink(r.line.key, id)} />
          <span className={`w-24 text-right font-mono ${r.article ? "" : "text-destructive"}`}>{r.article ? `${eur(r.unit)} → ${eur(r.total)}` : "geen prijs"}</span>
        </div>}
        {r.article && r.set && <p className="flex flex-wrap items-center gap-x-2 text-[10px] text-muted-foreground"><Layers className="size-3" />{partsOf(r.article.id, sets).map((p) => `${new Decimal(p.quantity).toString()} × ${map.get(p.part_id)?.name ?? "?"}`).join(" · ")}</p>}
        {r.article && r.via === "name" && <p className="text-[10px] text-muted-foreground">Automatisch gekoppeld op naam.</p>}
      </div>)}
    </div>)}
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-border pt-2 text-xs font-medium"><span>Beslag totaal ({rows.length - missing.length} van {rows.length} regels geprijsd)</span><span className="font-mono">{eur(total)}</span></div>
    {missing.length > 0 && <div className="space-y-1 rounded-md border border-destructive/40 p-2">
      <p className="text-[11px] text-destructive">{missing.length} {missing.length === 1 ? "regel heeft" : "regels hebben"} nog geen artikel uit de beslaglijst.</p>
      {onCreateMissing && !readonly && <Button type="button" size="sm" variant="outline" className="h-7 w-full text-xs" onClick={() => onCreateMissing(missing.map((m) => m.line))}><PackagePlus />Ontbrekende artikelen aanmaken ({missing.length})</Button>}
    </div>}
  </div>;
}
