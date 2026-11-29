import { describe, it, expect } from "vitest";
import { newScene, rectangleRoom, sceneSchema, type Placed } from "@/lib/planner/model";
import { collides, fixGaps, snapPoint, snapPlacement, wallPairs, moveJunction } from "@/lib/planner/geometry";
import { convertDxf, parseDxf } from "@/lib/planner/dxf";
const room = rectangleRoom("Kitchen", 4500, 3500, 2600);
const snapshot = {
  id: "10000000-0000-4000-8000-000000000001",
  name: "Base 600",
  sku: "B600",
  category_id: null,
  version: 1,
  mount: "floor",
  door_count: 1,
  drawer_count: 0,
  shelf_count: 1,
  width_min: 300,
  width_max: 1200,
  width_step: 50,
  height_min: 600,
  height_max: 900,
  height_step: 10,
  depth_min: 300,
  depth_max: 700,
  depth_step: 10,
};
const item: Placed = {
  id: "10000000-0000-4000-8000-000000000002",
  roomId: room.id,
  x: 0,
  y: 0,
  z: 0,
  w: 600,
  h: 720,
  d: 560,
  rotation: 0,
  quantity: 1,
  slots: { front: "front-a" },
  notes: "",
  run: "Base run",
  snapshot,
};
describe("room planning", () => {
  it("snaps cabinets to either side of a neighbour", () => {
    const next = snapPlacement({ ...item, id: crypto.randomUUID(), x: -640, y: 10 }, { ...room, walls: [] }, [item]);
    expect(next.x).toBe(-600); expect(next.y).toBe(0);
  });
  it("keeps cabinets inside the wall face rather than inside wall thickness", () => {
    const next = snapPlacement({ ...item, x: 700, y: 15 }, room, []);
    expect(next.y).toBe(50); expect(next.rotation).toBe(0);
  });
  it("moves connected wall endpoints together", () => {
    const walls = moveJunction(room.walls, { x: 4500, y: 0 }, { x: 4700, y: 100 });
    expect(walls[0]?.b).toEqual({ x: 4700, y: 100 }); expect(walls[1]?.a).toEqual({ x: 4700, y: 100 });
    expect(walls[0]?.a).toEqual({ x: 0, y: 0 });
  });
  it("keeps typed room dimensions and ceiling height", () => {
    expect(room.walls[0]?.b).toEqual({ x: 4500, y: 0 });
    expect(room.walls[1]?.b).toEqual({ x: 4500, y: 3500 });
    expect(room.height).toBe(2600);
  });
  it("snaps to wall endpoints", () =>
    expect(snapPoint({ x: 4490, y: 15 }, room.walls)).toEqual({ x: 4500, y: 0 }));
  it("snaps wall drawing to 45 degree angles", () => {
    const p = snapPoint({ x: 1030, y: 970 }, [], { x: 0, y: 0 });
    expect(p.x).toBe(p.y);
  });
  it("detects cabinet overlaps, not adjoining cabinets", () => {
    expect(collides(item, { ...item, x: 500 })).toBe(true);
    expect(collides(item, { ...item, x: 600 })).toBe(false);
  });
  it("keeps wall cabinets above base units collision-free", () =>
    expect(collides(item, { ...item, z: 1450 })).toBe(false));
  it("snaps to neighboring cabinet", () =>
    expect(
      snapPlacement({ ...item, id: crypto.randomUUID(), x: 640, y: 10 }, { ...room, walls: [] }, [
        item,
      ]).x,
    ).toBe(600));
  it("keeps placed item snapshots unchanged after a library revision", () => {
    const scene = sceneSchema.parse({ ...newScene(room), items: [item] });
    snapshot.version = 2;
    snapshot.name = "Revised base";
    expect(scene.items[0]?.snapshot.version).toBe(1);
    expect(scene.items[0]?.snapshot.name).toBe("Base 600");
    snapshot.version = 1;
    snapshot.name = "Base 600";
  });
  it("rejects invalid cabinet dimensions", () =>
    expect(sceneSchema.safeParse({ ...newScene(room), items: [{ ...item, w: 0 }] }).success).toBe(
      false,
    ));
  it("fixes small wall gaps", () => {
    const walls = room.walls.map((w, i) => (i === 1 ? { ...w, a: { x: 4510, y: 0 } } : w));
    const fixed = fixGaps(walls, 20);
    expect(fixed[0]?.b).toEqual(fixed[1]?.a);
  });
  it("detects a parallel 100mm wall pair", () => {
    const first = room.walls[0];
    if (!first) throw new Error("Missing wall");
    expect(
      wallPairs([
        first,
        { ...first, id: crypto.randomUUID(), a: { x: 0, y: 100 }, b: { x: 4500, y: 100 } },
      ])[0]?.thickness,
    ).toBe(100);
  });
});
const dxf = [
  "0",
  "SECTION",
  "2",
  "HEADER",
  "9",
  "$INSUNITS",
  "70",
  "6",
  "0",
  "ENDSEC",
  "0",
  "SECTION",
  "2",
  "ENTITIES",
  "0",
  "LINE",
  "8",
  "WALLS",
  "10",
  "0",
  "20",
  "0",
  "11",
  "4.5",
  "21",
  "0",
  "0",
  "LINE",
  "8",
  "WALLS",
  "10",
  "4.5",
  "20",
  "0",
  "11",
  "4.5",
  "21",
  "3.5",
  "0",
  "TEXT",
  "8",
  "NOTES",
  "10",
  "1",
  "20",
  "1",
  "40",
  "0.1",
  "1",
  "Kitchen",
  "0",
  "ENDSEC",
  "0",
  "EOF",
].join("\n");
describe("DXF review processing", () => {
  it("detects metre units and converts to millimetres", () => {
    const drawing = parseDxf(dxf);
    expect(drawing.unit).toBe("m");
    expect(drawing.scale).toBe(1000);
    const imported = convertDxf(drawing, 1000, { WALLS: "wall", NOTES: "reference" });
    expect(imported.walls[0]?.b.x).toBe(4500);
    expect(imported.walls[1]?.a.y).toBe(3500);
    expect(imported.references[0]?.text).toBe("Kitchen");
  });
  it("honours layer exclusion", () =>
    expect(
      convertDxf(parseDxf(dxf), 1000, { WALLS: "ignore", NOTES: "reference" }).walls,
    ).toHaveLength(0));
  it("requires a positive confirmed scale", () =>
    expect(() => convertDxf(parseDxf(dxf), 0, { WALLS: "wall" })).toThrow("positive import scale"));
});
