import { describe, expect, it } from "vitest";
import { PRESETS, buildCabinet, checkDrawer, countComponents, deriveConfig, drawerSchema, dutchName, layoutZones, nominalLength, presetConfig } from "@/lib/planner/cabinet";

const ctx = { front: 300, depth: 540, frontThickness: 19 };
describe("BLUM LEGRABOX rules", () => {
  it("accepts a standard pure drawer", () => expect(checkDrawer(drawerSchema.parse({ side: "M" }), ctx)).toEqual([]));
  it("limits LEGRABOX free to side heights C and F", () => expect(checkDrawer(drawerSchema.parse({ system: "legrabox_free", side: "M" }), ctx).join(" ")).toContain("C en F"));
  it("offers 70 kg runners from nominal length 450", () => expect(checkDrawer(drawerSchema.parse({ load: "70", length: 400 }), ctx).join(" ")).toContain("450"));
  it("rejects a nominal length deeper than the cabinet", () => expect(checkDrawer(drawerSchema.parse({ length: 600 }), ctx).join(" ")).toContain("past niet"));
  it("picks the longest nominal length that fits", () => { expect(nominalLength(540)).toBe(500); expect(nominalLength(560)).toBe(550); });
});
describe("cabinet construction", () => {
  it("builds every cabinet type from separate parts", () => {
    for (const p of PRESETS) {
      const dims = { w: p.w, h: p.h ?? (p.mount === "tall" ? 2200 : p.mount === "wall" ? 720 : 870), d: p.d ?? (p.mount === "wall" ? 350 : 580) };
      const built = buildCabinet(presetConfig(p, dims), dims, { mount: p.mount, handle: "bar", style: "flat", z: 0 });
      expect(built.parts.length + built.movers.length, p.name).toBeGreaterThan(3);
      for (const part of [...built.parts, ...built.movers.flatMap((m) => [...m.parts, ...m.children.flatMap((c) => c.parts)])]) expect([...part.size, ...part.pos].every(Number.isFinite), `${p.name} ${part.id}`).toBe(true);
    }
  });
  it("hinges a left door on its left edge and slides drawers out by their runner length", () => {
    const dims = { w: 600, h: 870, d: 580 }, p = PRESETS.find((x) => x.key === "onder_lade_deur");
    if (!p) throw new Error("preset missing");
    const built = buildCabinet(presetConfig(p, dims), dims, { mount: "floor", handle: "bar", style: "flat", z: 0 });
    const door = built.movers.find((m) => m.kind === "door"), drawer = built.movers.find((m) => m.kind === "drawer");
    expect(door?.motion).toMatchObject({ type: "hinge", axis: "y" });
    if (door?.motion.type === "hinge") { expect(door.motion.pivot[0]).toBeLessThan(5); expect(door.motion.angle).toBeLessThan(0); }
    if (drawer?.motion.type === "slide") { expect(drawer.motion.by[2]).toBeGreaterThan(400); expect(drawer.motion.by[2]).toBeLessThanOrEqual(580); }
  });
  it("shares the remaining height between automatic zones", () => {
    const c = presetConfig(PRESETS.find((x) => x.key === "laden_3") ?? PRESETS[0]!, { w: 600, h: 870, d: 580 });
    const rows = layoutZones(c.zones, 870, 100);
    expect(rows.map((r) => Math.round(r.y1 - r.y0))).toEqual([140, 315, 315]);
    expect(countComponents(c)).toMatchObject({ drawers: 3, doors: 0 });
  });
  it("names library cabinets in Dutch", () => {
    expect(dutchName("Base unit 2 doors 800")).toBe("Onderkast 2 deuren 800");
    expect(dutchName("Drawer unit 3 drawers 600")).toBe("Ladekast 3 laden 600");
    const s = { id: "x", name: "Wall unit lift-up 900", sku: null, category_id: null, version: 1, mount: "wall", door_count: 1, drawer_count: 0, shelf_count: 1, width_min: 0, width_max: 0, width_step: 0, height_min: 0, height_max: 0, height_step: 0, depth_min: 0, depth_max: 0, depth_step: 0 };
    expect(deriveConfig(s, { w: 900, h: 360, d: 350 }).name).toBe("Klepkast omhoog 900");
  });
});

import { buildCabinet as build2, cabinetConfigSchema, cabinetJoints, connectorParts, handleLength, hardwareList, hingeCount, spaced } from "@/lib/planner/cabinet";
import { validate } from "@/lib/engine/formula";
import { FORMULA_VAR_NAMES } from "@/lib/engine/cost";

describe("connections and hardware", () => {
  const cfg = (extra: Record<string, unknown> = {}) => cabinetConfigSchema.parse({ zones: [{ id: "z0", kind: "doors", doors: [{ id: "d0", hinge: "left" }] }], interior: { shelves: [{ id: "s0", y: 300 }] }, ...extra });
  const qty = (lines: ReturnType<typeof hardwareList>, key: string) => lines.find((l) => l.key === key)?.qty ?? 0;
  it("keeps connections a fixed distance from the edges and never further apart than the spacing", () => {
    expect(spaced(560, 50, 160)).toEqual([50, 203.33333333333334, 356.6666666666667, 510]);
    expect(spaced(300, 50, 160)).toEqual([50, 150, 250]);
    expect(spaced(260, 50, 160)).toEqual([50, 210]);
  });
  it("gives a deeper cabinet more connections", () => {
    const c = cfg({ joinery: { carcass: "dowel" } });
    const shallow = qty(hardwareList(c, { w: 600, h: 870, d: 350 }, "floor"), "joint:Deuvel 8 × 30 mm"), deep = qty(hardwareList(c, { w: 600, h: 870, d: 700 }, "floor"), "joint:Deuvel 8 × 30 mm");
    expect(cabinetJoints(c, { w: 600, h: 870, d: 350 }, "floor")).toHaveLength(4);
    expect(deep).toBeGreaterThan(shallow);
  });
  it("uses the chosen connection type", () => {
    const names = (carcass: string) => hardwareList(cfg({ joinery: { carcass } }), { w: 600, h: 870, d: 580 }, "floor").filter((l) => l.group === "Verbindingen").map((l) => l.name);
    expect(names("lamello")).toEqual(["Lamello-koekje nr. 20"]);
    expect(names("dowel_cam")).toEqual(["Excenterverbinder 15 mm met bout", "Deuvel 8 × 30 mm"]);
  });
  it("lets hinges follow the door height unless a fixed number is set", () => {
    expect([700, 900, 1500, 2000, 2300, 2600].map((h) => hingeCount(h))).toEqual([2, 2, 3, 4, 5, 6]);
    expect(hingeCount(2300, 3)).toBe(3);
    expect(qty(hardwareList(cfg(), { w: 600, h: 870, d: 580 }, "floor"), "hinge")).toBe(2);
    expect(qty(hardwareList(cfg(), { w: 600, h: 2200, d: 580 }, "tall"), "hinge")).toBe(5);
    expect(qty(hardwareList(cfg({ hardware: { hingeCount: 4 } }), { w: 600, h: 870, d: 580 }, "floor"), "hinge")).toBe(4);
  });
  it("keeps a fixed handle length and lets a variable one follow the front", () => {
    expect(handleLength("fixed", 320, 45, 800)).toBe(320);
    expect(handleLength("full", 320, 45, 800)).toBe(710);
    expect(handleLength("auto", 320, 45, 200)).toBeCloseTo(110);
  });
  it("counts own fittings as fixed or per door, shelf and metre", () => {
    const extra = [{ id: "a", name: "Demper", mode: "door", qty: 2 }, { id: "b", name: "Slot", mode: "fixed", qty: 1 }, { id: "c", name: "LED-profiel", mode: "width", qty: 1 }];
    const lines = hardwareList(cfg({ hardware: { extra } }), { w: 800, h: 870, d: 580 }, "floor");
    expect(qty(lines, "extra:a")).toBe(2); expect(qty(lines, "extra:b")).toBe(1); expect(qty(lines, "extra:c")).toBe(0.8);
    expect(lines.find((l) => l.key === "extra:b")?.variable).toBe(false);
    expect(lines.find((l) => l.key === "extra:a")?.variable).toBe(true);
  });
  it("writes quantity formulas the price calculation accepts", () => {
    for (const p of PRESETS) for (const l of hardwareList(presetConfig(p, { w: p.w, h: p.h ?? 870, d: p.d ?? 580 }), { w: p.w, h: p.h ?? 870, d: p.d ?? 580 }, p.mount)) expect(validate(l.formula, FORMULA_VAR_NAMES), `${p.name}: ${l.name} = ${l.formula}`).toBeNull();
  });
  it("draws connections only when asked and inside the cabinet", () => {
    const dims = { w: 600, h: 870, d: 580 }, c = cfg();
    expect(build2(c, dims, { mount: "floor", handle: "bar", style: "flat", z: 0 }).parts.some((p) => p.id.startsWith("cx-"))).toBe(false);
    const parts = connectorParts(c, dims, "floor");
    expect(parts.length).toBeGreaterThan(10);
    for (const p of parts) { expect(p.pos[0]).toBeGreaterThanOrEqual(0); expect(p.pos[0]).toBeLessThanOrEqual(600); expect(p.pos[2]).toBeGreaterThanOrEqual(0); expect(p.pos[2]).toBeLessThanOrEqual(600); }
    expect(build2(c, dims, { mount: "floor", handle: "bar", style: "flat", z: 0, detail: true }).parts.filter((p) => p.id.startsWith("cx-"))).toHaveLength(parts.length);
  });
});
