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

import { copyLayout, fitViewport, sectionCut, sheetSize, standardLayouts, toModel, toPaper } from "@/lib/planner/drawing";
import { rectangleRoom as paperRoom, sceneSchema as paperScene } from "@/lib/planner/model";

describe("paper space", () => {
  const room = paperRoom("Kitchen", 4500, 3500, 2600);
  it("makes a floor plan, one elevation per wall and a cabinet list as the starting sheets", () => {
    const sheets = standardLayouts(room, []);
    expect(sheets.map((s) => s.name)).toEqual(["Floor plan", "Elevation wall 1", "Elevation wall 2", "Elevation wall 3", "Elevation wall 4", "Cabinet list"]);
    expect(paperScene.safeParse({ schemaVersion: 1, rooms: [room], items: [], layouts: sheets }).success).toBe(true);
  });
  it("maps paper points to model points and back through a viewport", () => {
    const vp = standardLayouts(room, [])[0]?.viewports[0];
    expect(vp).toBeDefined();
    if (!vp) return;
    const back = toPaper(vp, toModel(vp, { x: 100, y: 80 }));
    expect(back.x).toBeCloseTo(100);
    expect(back.y).toBeCloseTo(80);
    expect(toModel(vp, { x: vp.x + vp.w / 2, y: vp.y + vp.h / 2 })).toEqual({ x: 2250, y: 1750 });
  });
  it("fits the model at a standard scale", () => {
    const vp = standardLayouts(room, [])[0]?.viewports[0];
    if (!vp) return;
    expect(fitViewport(room, [], { ...vp, w: 100, h: 80, dims: false }).scale).toBe(50);
  });
  it("turns the paper for portrait sheets", () => {
    expect(sheetSize({ paper: "A3", portrait: false })).toEqual({ w: 420, h: 297 });
    expect(sheetSize({ paper: "A3", portrait: true })).toEqual({ w: 297, h: 420 });
  });
  it("slices a room: nothing is cut where no cabinet stands", () => {
    expect(sectionCut(room, [], "x", 2250, false)).toEqual({ width: 3500, boxes: [] });
    expect(sectionCut(room, [], "y", 1000, false).width).toBe(4500);
  });
  it("keeps notes tied to their view when a sheet is copied", () => {
    const sheet = standardLayouts(room, [], [{ id: crypto.randomUUID(), roomId: room.id, sheet: "plan", kind: "text", a: { x: 10, y: 10 }, b: { x: 10, y: 10 }, text: "Check" }])[0];
    if (!sheet) return;
    const copy = copyLayout(sheet, "Copy");
    expect(copy.entities[0]?.vp).toBe(copy.viewports[0]?.id);
    expect(copy.viewports[0]?.id).not.toBe(sheet.viewports[0]?.id);
  });
});
