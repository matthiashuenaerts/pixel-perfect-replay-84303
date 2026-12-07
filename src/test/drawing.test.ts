import { describe, expect, it } from "vitest";
import { chain, heightChain, numbered, pickScale, wallItems, wallOpenings } from "@/lib/planner/drawing";
import { rectangleRoom, type Placed } from "@/lib/planner/model";

const room = rectangleRoom("Kitchen", 4000, 3000, 2600);
const snapshot = { id: crypto.randomUUID(), name: "Base", sku: null, category_id: null, version: 1, mount: "floor", door_count: 1, drawer_count: 0, shelf_count: 1, width_min: 300, width_max: 1200, width_step: 50, height_min: 700, height_max: 900, height_step: 10, depth_min: 300, depth_max: 700, depth_step: 10 };
const cabinet = (x: number, y: number, patch: Partial<Placed> = {}): Placed => ({ id: crypto.randomUUID(), roomId: room.id, x, y, z: 0, w: 600, h: 720, d: 560, rotation: 0, quantity: 1, slots: {}, notes: "", run: "A", snapshot, ...patch });

describe("production drawings", () => {
  it("picks the largest standard scale that fits the sheet", () => {
    expect(pickScale(4000, 3000, 250, 150)).toBe(20);
    expect(pickScale(9000, 3000, 250, 150)).toBe(50);
  });
  it("builds a dimension chain from both wall ends and every cabinet edge", () => {
    expect(chain(4000, [{ u0: 0, u1: 600 }, { u0: 600, u1: 1200 }])).toEqual([0, 600, 1200, 4000]);
  });
  it("builds the height chain from floor, cabinet tops and ceiling", () => {
    expect(heightChain(2600, [{ z: 0, h: 720 }, { z: 1400, h: 700 }])).toEqual([0, 720, 1400, 2100, 2600]);
  });
  it("numbers cabinets once per room, by run", () => {
    const a = cabinet(600, 0), b = cabinet(0, 0), c = cabinet(0, 0, { run: "B" });
    const n = numbered([c, a, b], room.id);
    expect([n.get(b.id), n.get(a.id), n.get(c.id)]).toEqual([1, 2, 3]);
  });
  it("lists only the cabinets standing along the chosen wall", () => {
    const wall = room.walls.find((w) => w.a.y === w.b.y);
    if (!wall) throw new Error("no horizontal wall");
    const y = wall.a.y < 1500 ? wall.a.y + wall.thickness / 2 : wall.a.y - wall.thickness / 2 - 560;
    const along = cabinet(Math.min(wall.a.x, wall.b.x) + 200, y), far = cabinet(1500, 1200);
    expect(wallItems(room, [along, far], wall).map((p) => p.item.id)).toEqual([along.id]);
  });
  it("finds a window in its wall", () => {
    const wall = room.walls[0];
    if (!wall) throw new Error("no wall");
    const t = 0.25, x = wall.a.x + (wall.b.x - wall.a.x) * t, y = wall.a.y + (wall.b.y - wall.a.y) * t;
    const withWindow = { ...room, features: [{ id: crypto.randomUUID(), kind: "window" as const, x, y, width: 900, depth: 100, height: 1200, sill: 900, rotation: 0, notes: "", photo: null, view: "auto" }] };
    const found = wallOpenings(withWindow, wall);
    expect(found).toHaveLength(1);
    expect(Math.round((found[0]?.u1 ?? 0) - (found[0]?.u0 ?? 0))).toBe(900);
  });
});
