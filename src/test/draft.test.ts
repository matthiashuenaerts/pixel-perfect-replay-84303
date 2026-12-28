import { describe, expect, it } from "vitest";
import { rectangleRoom } from "@/lib/planner/model";
import { addLines, applyErase, applyFillet, applyOffset, arc3, circle3, fillet, offsetPolyline, ortho, parseEntry, pickLine, SKETCH } from "@/lib/planner/draft";
import { dxfAt, dxfPlace, hangLayout, layoutPlace, resolveSnap, setLayoutPlace, turnLayout, type Segment } from "@/lib/planner/layout";
import type { DxfDrawing } from "@/lib/planner/dxf";
import { distance } from "@/lib/planner/geometry";

const drawing: DxfDrawing = { unit: "mm", scale: 1, unsupported: [], shapes: [{ layer: "0", type: "LINE", points: [{ x: 100, y: 200 }, { x: 1100, y: 200 }] }, { layer: "0", type: "LINE", points: [{ x: 0, y: 0 }, { x: 0, y: 500 }], z: 900 }] };

describe("layout placement", () => {
  it("keeps the drawing's own X, Y and Z on the WCS origin", () => {
    const place = dxfPlace(drawing, 1, ["0"], "a.dxf"), refs = dxfAt(drawing, ["0"], place);
    expect(place).toMatchObject({ x: 0, y: 0, z: 0, rotation: 0 });
    // The drawing's Y points up, the room's Y points down.
    expect(refs[0]?.points).toEqual([{ x: 100, y: -200 }, { x: 1100, y: -200 }]);
    expect(refs[1]?.z).toBe(900);
    expect(refs[0]?.z).toBeUndefined();
  });
  it("lands a replacement file on the place of the old one", () => {
    const place = { source: "b.dxf", x: 1000, y: 2000, z: 50, rotation: 90, scale: 10 }, refs = dxfAt(drawing, ["0"], place);
    expect(refs[0]?.points[0]).toEqual({ x: 3000, y: 3000 });
    expect(refs[1]?.z).toBe(9050);
  });
  it("turns a layout around the grab point and keeps its place", () => {
    const room = { references: dxfAt(drawing, ["0"], dxfPlace(drawing, 1, ["0"], "a.dxf")), layouts: [dxfPlace(drawing, 1, ["0"], "a.dxf")] };
    const next = turnLayout(room, "a.dxf", { x: 100, y: -200 }, 90, 400, 700);
    expect(next.references[0]?.points).toEqual([{ x: 500, y: 500 }, { x: 500, y: 1500 }]);
    expect(layoutPlace(next, "a.dxf")).toMatchObject({ x: 300, y: 400, rotation: 90 });
    const back = setLayoutPlace(next, "a.dxf", { x: 0, y: 0, z: 0, rotation: 0 });
    expect(back.references[0]?.points).toEqual([{ x: 100, y: -200 }, { x: 1100, y: -200 }]);
  });
  it("lines a held layout up with a slanted line and turns it per 90 degrees", () => {
    const slanted: Segment = { a: { x: 0, y: 0 }, b: { x: 1000, y: 1000 }, source: "wall" };
    const snap = resolveSnap({ x: 0, y: 0 }, [slanted], 50);
    expect(hangLayout({ x: 10, y: 10 }, 0, snap).degrees).toBeCloseTo(45);
    expect(hangLayout({ x: 10, y: 10 }, 0, snap, 90).degrees).toBeCloseTo(135);
    const straight = resolveSnap({ x: 0, y: 0 }, [{ a: { x: 0, y: 0 }, b: { x: 0, y: 900 }, source: "wall" }], 50);
    expect(hangLayout({ x: 10, y: 10 }, 0, straight)).toMatchObject({ degrees: 0, dx: -10, dy: -10 });
  });
});

describe("drawing tools", () => {
  it("reads typed entries in WCS coordinates", () => {
    const from = { x: 100, y: 100 };
    expect(parseEntry("1200", from, { x: 500, y: 100 })).toEqual({ x: 1300, y: 100 });
    expect(parseEntry("1000<90", from, null)).toEqual({ x: 100, y: -900 });
    expect(parseEntry("@300,-200", from, null)).toEqual({ x: 400, y: 300 });
    expect(parseEntry("500,800", null, null)).toEqual({ x: 500, y: -800 });
    expect(parseEntry("abc", from, from)).toBeNull();
  });
  it("locks to straight lines", () => {
    expect(ortho({ x: 0, y: 0 }, { x: 500, y: 40 })).toEqual({ x: 500, y: 0 });
    expect(ortho({ x: 0, y: 0 }, { x: 30, y: -400 })).toEqual({ x: 0, y: -400 });
  });
  it("draws an arc through three points", () => {
    const arc = arc3({ x: 1000, y: 0 }, { x: 0, y: 1000 }, { x: -1000, y: 0 });
    expect(arc[0]).toEqual({ x: 1000, y: 0 });
    expect(arc[arc.length - 1]).toEqual({ x: -1000, y: 0 });
    for (const p of arc) expect(distance(p, { x: 0, y: 0 })).toBeCloseTo(1000, 0);
    expect(arc.some((p) => p.y > 900)).toBe(true);
    expect(circle3({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 })).toBeNull();
  });
  it("rounds a corner with a radius and makes it sharp with radius 0", () => {
    const h = { a: { x: 0, y: 0 }, b: { x: 1000, y: 0 } }, v = { a: { x: 1000, y: 0 }, b: { x: 1000, y: 1000 } };
    const f = fillet(h, { x: 300, y: 0 }, v, { x: 1000, y: 700 }, 200);
    expect(f?.a).toEqual({ a: { x: 0, y: 0 }, b: { x: 800, y: 0 } });
    expect(f?.b).toEqual({ a: { x: 1000, y: 200 }, b: { x: 1000, y: 1000 } });
    for (const p of f?.arc ?? []) expect(distance(p, { x: 800, y: 200 })).toBeCloseTo(200, 0);
    const gap = fillet({ a: { x: 0, y: 0 }, b: { x: 600, y: 0 } }, { x: 300, y: 0 }, { a: { x: 1000, y: 300 }, b: { x: 1000, y: 1000 } }, { x: 1000, y: 700 }, 0);
    expect(gap?.a.b).toEqual({ x: 1000, y: 0 });
    expect(gap?.b.a).toEqual({ x: 1000, y: 0 });
    expect(fillet(h, { x: 300, y: 0 }, v, { x: 1000, y: 700 }, 5000)).toBeNull();
    expect(fillet(h, { x: 300, y: 0 }, { a: { x: 0, y: 500 }, b: { x: 1000, y: 500 } }, { x: 300, y: 500 }, 50)).toBeNull();
  });
  it("offsets a closed line on the clicked side", () => {
    const square = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }, { x: 0, y: 0 }];
    const out = offsetPolyline(square, 100, { x: 500, y: -500 });
    expect(out[0]).toEqual({ x: -100, y: -100 });
    expect(out).toHaveLength(5);
    expect(offsetPolyline(square, 100, { x: 500, y: 500 })[0]).toEqual({ x: 100, y: 100 });
    expect(offsetPolyline([{ x: 0, y: 0 }, { x: 1000, y: 0 }], 250, { x: 0, y: 900 })).toEqual([{ x: 0, y: 250 }, { x: 1000, y: 250 }]);
  });
  it("adds drawn lines as walls or as sketch lines, and fillets, offsets and erases them", () => {
    const empty = { ...rectangleRoom("K", 4000, 3000), walls: [] };
    const walls = addLines(empty, [[{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 2000, y: 1500 }]], "wall", 120);
    expect(walls.walls).toHaveLength(2);
    expect(walls.walls[0]?.thickness).toBe(120);
    const room = { ...empty, ...walls };
    const first = pickLine(room, { x: 500, y: 10 }, 50), second = pickLine(room, { x: 2000, y: 900 }, 50);
    expect(first?.kind).toBe("wall");
    const rounded = first && second ? applyFillet(room, first, { x: 500, y: 0 }, second, { x: 2000, y: 900 }, 300) : null;
    expect(rounded?.walls.length).toBeGreaterThan(3);
    expect(rounded?.walls[0]?.b).toEqual({ x: 1700, y: 0 });
    expect(rounded?.walls[1]?.a).toEqual({ x: 2000, y: 300 });
    const sketch = addLines(empty, [[{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 800 }]], "layout");
    expect(sketch.references[0]?.source).toBe(SKETCH);
    const sroom = { ...empty, ...sketch }, a = pickLine(sroom, { x: 400, y: 0 }, 30), b = pickLine(sroom, { x: 1000, y: 500 }, 30);
    const sharp = a && b ? applyFillet(sroom, a, { x: 400, y: 0 }, b, { x: 1000, y: 500 }, 100) : null;
    expect(sharp?.references).toHaveLength(3);
    const copy = a ? applyOffset(sroom, a, 200, { x: 500, y: 600 }) : null;
    expect(copy?.references[1]?.points).toEqual([{ x: 0, y: 200 }, { x: 800, y: 200 }, { x: 800, y: 800 }]);
    expect(a ? applyErase(sroom, a).references : [1]).toHaveLength(0);
    expect(first ? applyErase(room, first).walls : []).toHaveLength(1);
  });
});
