import Decimal from "decimal.js";
import { tr, tx } from "./i18n";
import { isImageUrl, parseCsv } from "./library";

/** Code is the key: a known code only gets its price overwritten, an unknown code becomes a new material. */
export function materialCsvRows(text: string, suppliers: { id: string; name: string }[], costs: boolean, existing: Iterable<string> = []) {
  const rows = parseCsv(text);
  if (!rows.length || rows.length > 20000) throw new Error(tr("Choose a CSV with 1-20000 material rows"));
  const known = new Set([...existing].map((c) => c.trim().toLowerCase())), seen = new Set<string>();
  return rows.map((raw, index) => {
    const r = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key.toLowerCase().trim(), value]));
    const fail = (message: string): never => { throw new Error(tr`Row ${index + 2}: ${tx(message)}`); };
    const number = (key: string, fallback: number | null, max = Infinity, integer = false) => {
      const value = r[key];
      if (!value) return fallback;
      const n = Number(value.replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > max || (integer && !Number.isInteger(n))) fail(`${key} is invalid`);
      return n;
    };
    const code = (r["code"] ?? "").trim();
    if (!code) fail("code is required");
    if (seen.has(code.toLowerCase())) fail("this code appears twice in the file");
    seen.add(code.toLowerCase());
    const isKnown = known.has(code.toLowerCase());
    if (!isKnown && !r["name"]) fail("name is required");
    if (isKnown && !r["price"]) fail("price is required to update an existing code");
    const kind = r["kind"] || "board", unit = r["unit"] || "m2";
    if (!["board", "front", "worktop", "edge", "glass", "metal", "other"].includes(kind)) fail("unknown kind");
    if (!["m2", "m", "piece", "sheet"].includes(unit)) fail("unknown price unit");
    const supplier = r["supplier"] || r["supplier_id"];
    const supplierId = supplier ? suppliers.find((s) => s.id === supplier || s.name.toLowerCase() === supplier.toLowerCase())?.id : null;
    if (supplier && !supplierId) fail(`supplier '${supplier}' was not found`);
    const color = r["color"] || "#c8b8a2";
    if (!/^#[0-9a-f]{6}$/i.test(color)) fail("color must be a six-digit hex colour");
    const grain = (r["has_grain"] || "false").toLowerCase();
    if (!["true", "false", "1", "0", "yes", "no"].includes(grain)) fail("has_grain must be true or false");
    const image = (key: string, alias: string) => {
      const value = r[key] || r[alias] || null;
      if (value && !isImageUrl(value) && !/^[0-9a-f-]{36}\//i.test(value)) fail(`${key} must be a direct image URL or an existing storage path`);
      return value;
    };
    let price: string | null = null;
    if (r["price"]) {
      if (!costs) fail("you need cost access to import prices");
      try { const d = new Decimal(r["price"].replace(",", ".")); if (!d.isFinite() || d.isNegative() || d.gte("10000000000") || d.decimalPlaces() > 4) fail("price is invalid (maximum four decimals)"); price = d.toFixed(4); } catch { fail("price is invalid"); }
    }
    const validFrom = r["valid_from"] || null;
    if (validFrom && (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom) || !Number.isFinite(Date.parse(validFrom)) || new Date(validFrom).toISOString().slice(0, 10) !== validFrom)) fail("valid_from must be a real YYYY-MM-DD date");
    const scale = number("texture_scale_mm", 1000, Infinity, true);
    if (!scale) fail("texture_scale_mm must be greater than zero");
    return { existing: isKnown, name: r["name"] ?? "", code, kind, supplier_id: supplierId ?? null,
      thickness_mm: number("thickness_mm", 18), sheet_length_mm: number("sheet_length_mm", null, Infinity, true), sheet_width_mm: number("sheet_width_mm", null, Infinity, true),
      has_grain: ["true", "1", "yes"].includes(grain), color, roughness: number("roughness", 0.6, 1), metalness: number("metalness", 0, 1), texture_scale_mm: scale,
      albedo_path: image("albedo_path", "image_url"), normal_path: image("normal_path", "normal_url"), roughness_path: image("roughness_path", "roughness_url"),
      price, unit, waste_pct: number("waste_pct", 0, 100), valid_from: validFrom };
  });
}

export const MATERIAL_CSV_TEMPLATE = "name,code,kind,thickness_mm,sheet_length_mm,sheet_width_mm,has_grain,color,roughness,metalness,texture_scale_mm,image_url,normal_url,roughness_url,price,unit,waste_pct,valid_from,supplier\nVoorbeeld eik,OAK-18,board,18,2800,2070,true,#c8b8a2,0.6,0,1000,,,,25.5000,m2,10,,";