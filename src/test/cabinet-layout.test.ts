import { describe, expect, it } from "vitest";
import { PRESETS, buildCabinet, checkDrawer, presetConfig } from "@/lib/planner/cabinet";
import { applyLayout, applyStyle, cabinetIssues, cutList, duplicateZone, equalZones, fixDrawer, insertZone, lockZone, moveZone, partTarget, resizeBoundary, sizeVariants, splitZone, zoneHeights } from "@/lib/planner/cabinet-layout";
import { flatParts } from "@/lib/planner/cabinet-edit";

const dims = { w: 600, h: 870, d: 580 }, mount = "floor" as const;
const base = () => presetConfig(PRESETS.find((p) => p.key === "onder_lade_deur")!, dims);
const opts = { mount, handle: "bar" as const, style: "flat" as const, z: 0 };

describe("front layouts", () => {
  it("replaces the fronts by a one-click layout and gives drawers a side that fits", () => {
    const c = applyLayout(base(), "drawers3", dims, mount);
    expect(c.zones.map((z) => z.kind)).toEqual(["drawer", "drawer", "drawer"]);
    const rows = zoneHeights(c, dims, mount);
    expect(rows.every((r) => Math.abs(r.h - (870 - 100) / 3) < 0.01)).toBe(true);
    expect(buildCabinet(c, dims, opts).warnings).toEqual([]);
    expect(applyLayout(base(), "nope", dims, mount).zones).toHaveLength(2);
  });
  it("drags the line between two zones and keeps the total height", () => {
    const c = resizeBoundary(base(), 0, 600, dims, mount), rows = zoneHeights(c, dims, mount);
    expect(Math.round(rows[0]!.h)).toBe(270);
    expect(Math.round(rows[1]!.h)).toBe(500);
    expect(c.zones[1]!.height).toBe(0);
    const tight = zoneHeights(resizeBoundary(base(), 0, 5000, dims, mount), dims, mount);
    expect(Math.round(tight[0]!.h)).toBe(60);
  });
  it("a locked zone keeps its height when the cabinet gets taller", () => {
    const c = lockZone(applyLayout(base(), "drawers3", dims, mount), "", true, dims, mount);
    const first = applyLayout(base(), "drawers3", dims, mount), locked = lockZone(first, first.zones[0]!.id, true, dims, mount);
    expect(c.zones.every((z) => z.height === 0)).toBe(true);
    const taller = zoneHeights(locked, { ...dims, h: 970 }, mount);
    expect(Math.round(taller[0]!.h)).toBe(257);
    expect(Math.round(taller[1]!.h)).toBe(307);
    expect(equalZones(locked).zones.every((z) => z.height === 0)).toBe(true);
  });
  it("moves, inserts, splits and duplicates zones", () => {
    const c = base();
    expect(moveZone(c, 0, 1).zones.map((z) => z.kind)).toEqual(["doors", "drawer"]);
    const ins = insertZone(c, 1)!;
    expect(ins.config.zones.map((z) => z.kind)).toEqual(["drawer", "drawer", "doors"]);
    expect(splitZone(c, c.zones[1]!.id).zones[1]!.doors).toHaveLength(2);
    const split = splitZone(c, c.zones[0]!.id);
    expect(split.zones.map((z) => z.height)).toEqual([70, 70, 0]);
    const dup = duplicateZone(c, c.zones[1]!.id);
    expect(dup.zones).toHaveLength(3);
    expect(new Set(dup.zones.flatMap((z) => [z.id, ...z.doors.map((d) => d.id)])).size).toBe(5);
  });
});

describe("click targets, fixes and lists", () => {
  it("maps a clicked part to the step and the zone it belongs to", () => {
    const c = base(), built = buildCabinet(c, dims, opts), parts = flatParts(built);
    const door = parts.find((p) => p.id.startsWith("door-") && p.role === "front")!, drawer = parts.find((p) => p.id.startsWith("zone-") && p.role === "front")!;
    expect(partTarget(c, door)).toMatchObject({ step: "fronts", zone: c.zones[1]!.id, door: c.zones[1]!.doors[0]!.id });
    expect(partTarget(c, drawer)).toMatchObject({ step: "fronts", zone: c.zones[0]!.id });
    expect(partTarget(c, parts.find((p) => p.id === "left")!)?.step).toBe("carcass");
    expect(partTarget(c, parts.find((p) => p.id.startsWith("shelf-"))!)?.step).toBe("inside");
    expect(partTarget(c, parts.find((p) => p.role === "handle")!)?.step).toBe("hardware");
  });
  it("offers a fix for a drawer that is too high for its front", () => {
    const c = { ...base(), zones: base().zones.map((z) => (z.kind === "drawer" ? { ...z, drawer: { ...z.drawer, side: "F" as const, motion: "tipon" as const } } : z)) };
    const warnings = buildCabinet(c, dims, opts).warnings, issues = cabinetIssues(c, dims, mount, warnings);
    expect(warnings.length).toBeGreaterThan(0);
    expect(issues[0]).toMatchObject({ step: "fronts", zone: c.zones[0]!.id });
    expect(buildCabinet(issues[0]!.fix!, dims, opts).warnings).toEqual([]);
    const ctx = { front: 137, depth: 567, frontThickness: 19 };
    expect(checkDrawer(fixDrawer(c.zones[0]!.drawer, ctx)!, ctx)).toEqual([]);
    expect(fixDrawer(base().zones[0]!.drawer, ctx)).toBeNull();
  });
  it("a style changes handles and drawers in one go", () => {
    const c = applyStyle(base(), "handleless");
    expect(c.hardware).toMatchObject({ handle: "none", pushToOpen: true });
    expect(c.zones[0]!.drawer.motion).toBe("tipon_blumotion");
  });
  it("lists the panels to cut with edge banding", () => {
    const rows = cutList(buildCabinet(base(), dims, opts)), sides = rows.find((r) => r.name === "Linkerzijwand")!;
    expect(sides).toMatchObject({ length: 770, width: 580, thickness: 18, qty: 1, edge: 0.77 });
    const door = rows.find((r) => r.name.startsWith("Deur"))!;
    expect(door.edge).toBeCloseTo((2 * (door.length + door.width)) / 1000, 3);
    expect(rows.some((r) => r.name === "Greep")).toBe(false);
  });
  it("gives the widths of size variants", () => {
    expect(sizeVariants(300, 600, 100, [600])).toEqual([300, 400, 500]);
    expect(sizeVariants(100, 9000, 10)).toHaveLength(30);
  });
});
