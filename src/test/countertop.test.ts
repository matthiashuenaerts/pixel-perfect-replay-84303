import { describe, expect, it } from "vitest";
import { detectCountertops } from "@/lib/planner/countertop";
import { autoPlace, collides } from "@/lib/planner/geometry";
import { rectangleRoom, type Placed } from "@/lib/planner/model";
const room = rectangleRoom("Kitchen", 4500, 3500);
const cabinet = (x: number, y = 50, patch: Partial<Placed> = {}): Placed => ({
  id: crypto.randomUUID(), roomId: room.id, x, y, z: 0, w: 600, h: 720, d: 560, rotation: 0, quantity: 1, notes: "", run: "", slots: {},
  snapshot: { id: "10000000-0000-4000-8000-000000000004", name: "Base", sku: null, category_id: null, version: 1, mount: "floor", door_count: 1, drawer_count: 0, shelf_count: 1, width_min: 300, width_max: 1200, width_step: 50, height_min: 600, height_max: 900, height_step: 10, depth_min: 300, depth_max: 700, depth_step: 10 },
  ...patch,
});
describe("countertop detection", () => {
  it("covers a row of touching base cabinets with one surface at their top, with a front overhang", () => {
    const [s, ...rest] = detectCountertops([cabinet(50), cabinet(650), cabinet(1250)], room.id);
    expect(rest).toEqual([]);
    expect(s).toMatchObject({ x: 50, y: 50, w: 1800, d: 580, z: 720 });
  });
  it("makes separate surfaces for rows with a gap and skips wall cabinets", () => {
    const wall = cabinet(50, 50, { z: 1450 });
    expect(detectCountertops([cabinet(50), cabinet(2000), wall], room.id).map((s) => s.w).sort()).toEqual([600, 600]);
  });
  it("leaves out cabinets that already carry a countertop", () => {
    const base = cabinet(50);
    const top = cabinet(50, 50, { z: 720, h: 40, d: 580, snapshot: { ...base.snapshot, mount: "worktop" } });
    expect(detectCountertops([base, top], room.id)).toEqual([]);
  });
});
describe("adding a cabinet without dragging", () => {
  it("goes directly beside the selected cabinet", () => {
    const anchor = cabinet(50);
    const placed = autoPlace(cabinet(0, 0), room, [anchor], anchor);
    expect(placed).toMatchObject({ x: 650, y: 50, rotation: 0 });
  });
  it("takes the first free space along a wall when nothing is selected", () => {
    const existing = cabinet(50);
    const placed = autoPlace(cabinet(2000, 2000), room, [existing]);
    expect(collides(placed, existing)).toBe(false);
    expect(placed.y).toBe(50);
  });
});
