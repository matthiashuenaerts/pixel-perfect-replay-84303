import { describe, expect, it } from "vitest";
import { calculateItemCost, clampDimension, pickMarkup, type Component, type PriceBook } from "@/lib/engine/cost";

const prices: PriceBook = {
  materials: { board: { id: "board", name: "Board", price: "14.5", unit: "m2", waste_pct: "15" }, front: { id: "front", name: "Front", price: "92", unit: "m2", waste_pct: "0" } },
  hardware: { hinge: { name: "Hinge", unit_price: "4.6" } },
  labor: { asm: { name: "Assembly", hourly_rate: "52" } },
};
const comps: Component[] = [
  { id: "1", kind: "material", label: "Carcass", material_slot: "carcass", quantity_formula: "(2*h*d + 2*w*d + shelves*w*d)/1000000" },
  { id: "2", kind: "material", label: "Front", material_slot: "front", quantity_formula: "w*h/1000000" },
  { id: "3", kind: "hardware", label: "Hinges", hardware_id: "hinge", quantity_formula: "doors*IF(h>1200,3,2)" },
  { id: "4", kind: "labor", label: "Assembly", labor_operation_id: "asm", quantity_formula: "0.5" },
];
const dim = { w: 600, h: 720, d: 560, doors: 1, drawers: 0, shelves: 1 };
const slots = { carcass: "board", front: "front" };

describe("cost engine", () => {
  it("calculates a base unit (per line rounding)", () => {
    const r = calculateItemCost({ dim, components: comps, slots, prices, markupPct: 60, rounding: "per_line" });
    // carcass 1.8144 m² × 14.5 × 1.15 = 30.25512 → 30.26 ; front 0.432 × 92 = 39.744 → 39.74
    // hinges 2 × 4.6 = 9.20 ; labour 0.5 × 52 = 26.00 → cost 105.20
    expect(r.lines.map((l) => l.total.toFixed(2))).toEqual(["30.26", "39.74", "9.20", "26.00"]);
    expect(r.cost.toFixed(2)).toBe("105.20");
    expect(r.sales.toFixed(2)).toBe("168.32"); // 105.20 × 1.6
  });
  it("per total rounding keeps fractions until the end", () => {
    const r = calculateItemCost({ dim, components: comps, slots, prices, markupPct: 60, rounding: "per_total" });
    expect(r.lines[0]!.total.toString()).toBe("30.25512");
    expect(r.cost.toFixed(2)).toBe("105.20"); // 105.19912
  });
  it("tall doors need 3 hinges each", () => {
    const r = calculateItemCost({ dim: { ...dim, h: 2100, doors: 2 }, components: [comps[2]!], slots, prices, markupPct: 0, rounding: "per_line" });
    expect(r.lines[0]!.quantity.toString()).toBe("6");
  });
  it("component unit cost overrides the price list", () => {
    const r = calculateItemCost({ dim, components: [{ ...comps[2]!, unit_cost: "10" }], slots, prices, markupPct: 0, rounding: "per_line" });
    expect(r.cost.toFixed(2)).toBe("20.00");
  });
  it("missing slot material is reported, not priced", () => {
    const r = calculateItemCost({ dim, components: [comps[0]!], slots: {}, prices, markupPct: 0, rounding: "per_line" });
    expect(r.errors).toBe(1);
    expect(r.cost.toFixed(2)).toBe("0.00");
  });
  it("item markup beats category beats global", () => {
    const rules = [
      { scope: "global", category_id: null, item_id: null, markup_pct: 60 },
      { scope: "category", category_id: "c", item_id: null, markup_pct: 45 },
      { scope: "item", category_id: null, item_id: "i", markup_pct: 30 },
    ];
    expect(pickMarkup(rules, "i", "c").toString()).toBe("30");
    expect(pickMarkup(rules, "x", "c").toString()).toBe("45");
    expect(pickMarkup(rules, "x", null).toString()).toBe("60");
  });
  it("dimensions snap to min/max/step", () => {
    expect(clampDimension(637, 300, 1200, 50)).toBe(650);
    expect(clampDimension(100, 300, 1200, 50)).toBe(300);
    expect(clampDimension(5000, 300, 1200, 50)).toBe(1200);
  });
});
