import { describe, expect, it } from "vitest";
import { plateOutline, platePath } from "@/lib/planner/plates";
import { newScene, rectangleRoom, sceneSchema } from "@/lib/planner/model";
describe("room plate drawing", () => {
  const start = { x: 0, y: 0 }, end = { x: 1000, y: 0 };
  it("draws a plate from a start, end and depth", () => {
    expect(plateOutline(platePath({ start, end }), 100)).toEqual([start,end,{ x: 1000, y: 100 },{ x: 0, y: 100 }]);
  });
  it("flips the depth without moving selected points", () => {
    expect(plateOutline([start,end], -100)).toEqual([start,end,{ x: 1000, y: -100 },{ x: 0, y: -100 }]);
  });
  it("follows a round front through a third cabinet point", () => {
    const path = platePath({ start, end, via: { x: 500, y: 500 } });
    expect(path.length).toBeGreaterThan(10);
    expect(path[0]).toEqual(start); expect(path.at(-1)).toEqual(end);
    expect(Math.max(...path.map((p) => p.y))).toBeGreaterThan(490);
    const outline = plateOutline(path, 18);
    expect(outline.length).toBe(path.length*2);
    expect(outline.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
  });
  it("rejects coincident endpoints and collinear arc points", () => {
    expect(platePath({ start, end:start })).toEqual([]);
    expect(platePath({ start, end, via:{ x:500, y:0 } })).toEqual([]);
    expect(plateOutline([start,end],0)).toEqual([]);
  });
  it("keeps both kinds of plates through scene validation", () => {
    const scene = newScene(rectangleRoom()), roomId = scene.rooms[0]!.id;
    scene.plates = ["toe","ceiling"].map((kind) => ({ id:crypto.randomUUID(), roomId, kind:kind as "toe"|"ceiling", path:[start,end], depth:18, height:kind === "toe" ? 100 : 18, z:kind === "toe" ? 0 : 2382, color:"#c8b9a8" }));
    expect(sceneSchema.parse(scene).plates).toEqual(scene.plates);
    expect(sceneSchema.parse({ ...scene, plates:undefined }).plates).toEqual([]);
  });
});
