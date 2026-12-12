import Decimal from "decimal.js";
import type { HardwareLine } from "./cabinet";

/**
 * Hardware catalogue helpers: categories, combined articles (sets) and linking a cabinet's
 * hardware list to catalogue articles so the price follows the list.
 */
export const HARDWARE_CATEGORIES = {
  hinge: { nl: "Scharnieren", en: "Hinges" },
  hinge_part: { nl: "Montageplaten en afdekkapjes", en: "Mounting plates & cover caps" },
  flap: { nl: "Klep- en liftbeslag", en: "Flap & lift fittings" },
  drawer: { nl: "Ladesystemen en geleiders", en: "Drawer systems & runners" },
  handle: { nl: "Grepen en knoppen", en: "Handles & knobs" },
  connector: { nl: "Verbindingen", en: "Connectors (dowels, cams, Lamello)" },
  screw: { nl: "Schroeven en nagels", en: "Screws & nails" },
  leg: { nl: "Poten en plint", en: "Legs & plinth" },
  hanger: { nl: "Ophanging", en: "Wall hanging" },
  shelf: { nl: "Plankdragers", en: "Shelf supports" },
  interior: { nl: "Interieur en accessoires", en: "Interior & accessories" },
  lighting: { nl: "Verlichting", en: "Lighting" },
  appliance: { nl: "Apparaten", en: "Appliances" },
  decor: { nl: "Decoratie", en: "Decor" },
  fitting: { nl: "Algemeen beslag", en: "General fittings" },
  other: { nl: "Overig", en: "Other" },
} as const;
export type HardwareCategory = keyof typeof HARDWARE_CATEGORIES;
export const CATEGORY_KEYS = Object.keys(HARDWARE_CATEGORIES) as HardwareCategory[];
export const categoryOf = (value: string): HardwareCategory => (value in HARDWARE_CATEGORIES ? (value as HardwareCategory) : "other");

export type Article = { id: string; name: string; sku: string | null; category: string; unit_price: Decimal.Value; unit: string; organization_id: string | null };
export type SetPart = { hardware_id: string; part_id: string; quantity: Decimal.Value };

/** The sub-articles of a set, one level deep. */
export const partsOf = (id: string, parts: SetPart[]) => parts.filter((p) => p.hardware_id === id);
export const isSet = (id: string, parts: SetPart[]) => parts.some((p) => p.hardware_id === id);

/** Price of one article: its own price plus every sub-article times its quantity. A loop counts an article once. */
export function setPrice(id: string, articles: Map<string, Article>, parts: SetPart[], seen: Set<string> = new Set()): Decimal {
  const own = articles.get(id);
  if (!own || seen.has(id)) return new Decimal(0);
  const path = new Set(seen).add(id);
  return partsOf(id, parts).reduce((sum, p) => sum.plus(setPrice(p.part_id, articles, parts, path).times(p.quantity)), new Decimal(own.unit_price));
}
export const articleMap = (articles: Article[]) => new Map(articles.map((a) => [a.id, a]));

/** Catalogue category a hardware-list line belongs to. */
export function lineCategory(line: Pick<HardwareLine, "key" | "group">): HardwareCategory {
  const k = line.key;
  if (k === "plate") return "hinge_part";
  if (k.startsWith("flap") || k === "slide") return "flap";
  if (k === "back" || k === "wallscrews" || /schroef|nagel/i.test(k)) return "screw";
  if (k === "legs" || k === "plinthclip") return "leg";
  if (k === "hanger" || k === "rail") return "hanger";
  if (k === "pins" || k === "glasspins") return "shelf";
  switch (line.group) {
    case "Verbindingen": return "connector";
    case "Scharnieren en kleppen": return "hinge";
    case "Grepen": return "handle";
    case "Laden": return "drawer";
    case "Korpus": return "fitting";
    case "Interieur": return "interior";
    default: return "other";
  }
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export type LinkedLine = {
  line: HardwareLine; article: Article | null;
  /** How the article was found: chosen for this cabinet, or picked up by its name. */
  via: "chosen" | "name" | null;
  /** Covered by the set of another line (a mounting plate inside a hinge set), so not counted again. */
  included: boolean; set: boolean; unit: Decimal; total: Decimal;
};
/**
 * Links every hardware-list line to a catalogue article: the article chosen for this cabinet,
 * otherwise an article with exactly the same name. Own articles win over starter articles.
 */
export function linkLines(lines: HardwareLine[], chosen: Record<string, string>, articles: Article[], parts: SetPart[]): LinkedLine[] {
  const map = articleMap(articles), ranked = [...articles].sort((a, b) => Number(a.organization_id === null) - Number(b.organization_id === null));
  const find = (l: HardwareLine): [Article | null, LinkedLine["via"]] => {
    const pick = map.get(chosen[l.key] ?? "") ?? (l.hardwareId ? map.get(l.hardwareId) : undefined);
    if (pick) return [pick, "chosen"];
    const named = ranked.find((a) => same(a.name, l.name));
    return named ? [named, "name"] : [null, null];
  };
  const found = lines.map((line) => ({ line, hit: find(line) }));
  const hinge = found.find((f) => f.line.key === "hinge")?.hit[0];
  return found.map(({ line, hit: [article, via] }) => {
    const included = line.key === "plate" && !article && !!hinge && isSet(hinge.id, parts);
    const unit = article ? setPrice(article.id, map, parts) : new Decimal(0);
    return { line, article, via, included, set: !!article && isSet(article.id, parts), unit, total: unit.times(line.qty) };
  });
}
export const linkedTotal = (rows: LinkedLine[]) => rows.reduce((sum, r) => sum.plus(r.total), new Decimal(0));
export const unlinked = (rows: LinkedLine[]) => rows.filter((r) => !r.article && !r.included);
