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
