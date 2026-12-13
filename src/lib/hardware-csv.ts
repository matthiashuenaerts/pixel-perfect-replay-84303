import Decimal from "decimal.js";
import { tr, tx } from "./i18n";
import { parseCsv } from "./library";
import { CATEGORY_KEYS, HARDWARE_CATEGORIES, type HardwareCategory } from "./planner/hardware";

export type HardwareCsvRow = { sku: string; name: string | null; category: HardwareCategory | null; unit_price: string | null; unit: string | null; supplier_id: string | null; existing: boolean };
const pick = (r: Record<string, string>, ...keys: string[]) => { for (const k of keys) { const v = r[k]?.trim(); if (v) return v; } return ""; };

/** SKU is the key: a known SKU only gets its price overwritten, an unknown SKU becomes a new article. */
export function hardwareCsvRows(text: string, suppliers: { id: string; name: string }[], existing: Iterable<string> = []): HardwareCsvRow[] {
  const rows = parseCsv(text);
  if (!rows.length || rows.length > 2000) throw new Error(tr("Choose a CSV with 1–2000 hardware rows"));
  const known = new Set([...existing].map((s) => s.trim().toLowerCase())), seen = new Set<string>();
  return rows.map((raw, index) => {
    const r = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key.toLowerCase().trim(), value]));
    const fail = (message: string): never => { throw new Error(tr`Row ${index + 2}: ${tx(message)}`); };
    const sku = pick(r, "sku", "artikelnummer", "article", "article_number");
    if (!sku) fail("SKU is required");
    const key = sku.toLowerCase();
    if (seen.has(key)) fail("this SKU appears twice in the file");
    seen.add(key);
    const isKnown = known.has(key), name = pick(r, "name", "naam", "omschrijving");
    if (!isKnown && !name) fail("name is required for a new SKU");
    let unit_price: string | null = null;
    const price = pick(r, "price", "unit_price", "prijs");
    if (price) {
      try { const d = new Decimal(price.replace(",", ".")); if (!d.isFinite() || d.isNegative() || d.gte("10000000000") || d.decimalPlaces() > 4) fail("price is invalid (maximum four decimals)"); unit_price = d.toFixed(4); } catch { fail("price is invalid (maximum four decimals)"); }
    } else if (isKnown) fail("price is required to update an existing SKU");
    const cat = pick(r, "category", "categorie").toLowerCase();
    const category = cat ? CATEGORY_KEYS.find((k) => k === cat || HARDWARE_CATEGORIES[k].en.toLowerCase() === cat || HARDWARE_CATEGORIES[k].nl.toLowerCase() === cat) ?? null : null;
    if (cat && !category && !isKnown) fail("unknown category");
    const supplier = pick(r, "supplier", "supplier_id", "leverancier");
    const supplierId = supplier ? suppliers.find((s) => s.id === supplier || s.name.toLowerCase() === supplier.toLowerCase())?.id : null;
    if (supplier && !supplierId && !isKnown) fail("supplier was not found");
    return { sku, name: name || null, category, unit_price, unit: pick(r, "unit", "eenheid") || null, supplier_id: supplierId ?? null, existing: isKnown };
  });
}

export const HARDWARE_CSV_TEMPLATE = "sku,name,category,price,unit,supplier\nBL-71B3550,Clip top scharnier 110°,hinge,2.4500,piece,\nBL-173L6100,Montageplaat,hinge_part,0.8500,piece,";
