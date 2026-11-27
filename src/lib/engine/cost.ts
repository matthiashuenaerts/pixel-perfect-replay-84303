import Decimal from "decimal.js";
import { evaluate, FormulaError } from "./formula";

export const FORMULA_VARS = [
  { name: "w", label: "Width (mm)" },
  { name: "h", label: "Height (mm)" },
  { name: "d", label: "Depth (mm)" },
  { name: "qty", label: "Quantity" },
  { name: "doors", label: "Door count" },
  { name: "drawers", label: "Drawer count" },
  { name: "shelves", label: "Shelf count" },
  { name: "area", label: "Front area w×h (m²)" },
  { name: "thickness", label: "Slot material thickness (mm)" },
] as const;
export const FORMULA_VAR_NAMES = FORMULA_VARS.map((v) => v.name);

export type Dimensions = { w: number; h: number; d: number; doors: number; drawers: number; shelves: number; qty?: number };
export type MaterialPrice = { id: string; name: string; price: Decimal.Value; unit: string; waste_pct: Decimal.Value; thickness_mm?: Decimal.Value | null };
export type Component = {
  id: string;
  kind: "material" | "hardware" | "labor" | "other";
  label: string;
  quantity_formula: string;
  material_slot?: string | null;
  material_id?: string | null;
  hardware_id?: string | null;
  labor_operation_id?: string | null;
  unit_cost?: Decimal.Value | null;
};
export type PriceBook = {
  materials: Record<string, MaterialPrice>;
  hardware: Record<string, { name: string; unit_price: Decimal.Value }>;
  labor: Record<string, { name: string; hourly_rate: Decimal.Value }>;
};
export type CostLine = { id: string; kind: Component["kind"]; label: string; source: string; quantity: Decimal; unit: string; unitCost: Decimal; total: Decimal; error?: string };
export type CostResult = { lines: CostLine[]; byKind: Record<Component["kind"], Decimal>; cost: Decimal; markupPct: Decimal; sales: Decimal; errors: number };

export function buildVars(dim: Dimensions, thickness: Decimal.Value = 0) {
  return {
    w: dim.w, h: dim.h, d: dim.d, qty: dim.qty ?? 1,
    doors: dim.doors, drawers: dim.drawers, shelves: dim.shelves,
    area: new Decimal(dim.w).times(dim.h).div(1_000_000),
    thickness,
  };
}

export function round(v: Decimal, dp = 2) {
  return v.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
}

/**
 * Cost of one library item at given dimensions.
 * material: qty (in the price unit) × price × (1 + waste%)
 * hardware: qty × unit price; labor: qty (hours) × hourly rate; other: qty × unit_cost.
 * A component's own unit_cost overrides the referenced price.
 * rounding "per_line" rounds every line to cents before summing; "per_total" rounds only the totals.
 */
export function calculateItemCost(opts: {
  dim: Dimensions;
  components: Component[];
  slots: Record<string, string>;
  prices: PriceBook;
  markupPct: Decimal.Value;
  rounding: "per_line" | "per_total";
}): CostResult {
  const byKind = { material: new Decimal(0), hardware: new Decimal(0), labor: new Decimal(0), other: new Decimal(0) };
  let errors = 0;
  const lines: CostLine[] = opts.components.map((c) => {
    let source = "—", unit = "pcs", unitCost = new Decimal(c.unit_cost ?? 0), factor = new Decimal(1), thickness: Decimal.Value = 0, error: string | undefined;
    if (c.kind === "material") {
      const mid = c.material_id ?? (c.material_slot ? opts.slots[c.material_slot] : undefined);
      const m = mid ? opts.prices.materials[mid] : undefined;
      if (!m) error = c.material_slot ? `No material in slot "${c.material_slot}"` : "No material selected";
      else {
        source = m.name; unit = m.unit; thickness = m.thickness_mm ?? 0;
        if (c.unit_cost == null) unitCost = new Decimal(m.price);
        factor = new Decimal(1).plus(new Decimal(m.waste_pct).div(100));
      }
    } else if (c.kind === "hardware") {
      const hw = c.hardware_id ? opts.prices.hardware[c.hardware_id] : undefined;
      if (!hw && c.unit_cost == null) error = "No hardware selected";
      if (hw) { source = hw.name; if (c.unit_cost == null) unitCost = new Decimal(hw.unit_price); }
    } else if (c.kind === "labor") {
      unit = "h";
      const op = c.labor_operation_id ? opts.prices.labor[c.labor_operation_id] : undefined;
      if (!op && c.unit_cost == null) error = "No labour operation selected";
      if (op) { source = op.name; if (c.unit_cost == null) unitCost = new Decimal(op.hourly_rate); }
    }
    let quantity = new Decimal(0);
    try {
      quantity = evaluate(c.quantity_formula, buildVars(opts.dim, thickness));
      if (quantity.isNeg()) { error = "Quantity is negative"; quantity = new Decimal(0); }
    } catch (e) {
      error = e instanceof FormulaError ? e.message : "Formula error";
    }
    let total = error ? new Decimal(0) : quantity.times(unitCost).times(factor).times(opts.dim.qty ?? 1);
    if (opts.rounding === "per_line") total = round(total);
    if (error) errors++;
    byKind[c.kind] = byKind[c.kind].plus(total);
    return { id: c.id, kind: c.kind, label: c.label, source, quantity, unit, unitCost, total, ...(error ? { error } : {}) };
  });
  const rawCost = byKind.material.plus(byKind.hardware).plus(byKind.labor).plus(byKind.other);
  const cost = round(rawCost);
  const markupPct = new Decimal(opts.markupPct);
  const sales = round(rawCost.times(markupPct.div(100).plus(1)));
  return { lines, byKind, cost, markupPct, sales, errors };
}

/** Item rule beats category rule beats global rule. */
export function pickMarkup(rules: { scope: string; category_id: string | null; item_id: string | null; markup_pct: Decimal.Value }[], itemId: string, categoryId: string | null): Decimal {
  const item = rules.find((r) => r.scope === "item" && r.item_id === itemId);
  const cat = categoryId ? rules.find((r) => r.scope === "category" && r.category_id === categoryId) : undefined;
  const glob = rules.find((r) => r.scope === "global");
  return new Decimal((item ?? cat ?? glob)?.markup_pct ?? 0);
}

export function clampDimension(v: number, min: number, max: number, step: number) {
  const c = Math.min(max, Math.max(min, v));
  return step > 0 ? Math.min(max, min + Math.round((c - min) / step) * step) : c;
}
