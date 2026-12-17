import { describe, expect, it } from "vitest";
import { rectangleRoom } from "@/lib/planner/model";
import { alongSegment, autoWalls, moveLayout, referenceSegments, resolveSnap, snapSegments, wallFaces, type Reference, type Segment } from "@/lib/planner/layout";
import { distance } from "@/lib/planner/geometry";

const line = (x1: number, y1: number, x2: number, y2: number): Reference => ({ points: [{ x: x1, y: y1 }, { x: x2, y: y2 }] });
const seg: Segment = { a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, source: "layout" };

describe("snapping on a layout", () => {
  it("catches a line end before anything else", () => {
    const s = resolveSnap({ x: 40, y: 30 }, [seg], 100);
    expect(s.kind).toBe("end");
    expect(s.point).toEqual({ x: 0, y: 0 });
  });
  it("catches the middle of a line", () => {
    const s = resolveSnap({ x: 1520, y: -20 }, [seg], 100);
    expect(s.kind).toBe("mid");
    expect(s.point).toEqual({ x: 1500, y: 0 });
  });
  it("away from an end or middle it lands on the line with the distance from the closest corner", () => {
    const s = resolveSnap({ x: 2400, y: 150 }, [seg], 100);
    expect(s.kind).toBe("line");
    if (s.kind !== "line") return;
    expect(s.point).toEqual({ x: 2400, y: 0 });
    expect(s.corner).toEqual({ x: 3000, y: 0 });
    expect(s.measure).toBe(600);
  });
  it("out of reach it still names the closest line when the reach is unlimited", () => {
    const far: Segment = { a: { x: 0, y: 5000 }, b: { x: 3000, y: 5000 }, source: "layout" };
    expect(resolveSnap({ x: 700, y: 1800 }, [seg, far], 100).kind).toBe("free");
    const s = resolveSnap({ x: 700, y: 1800 }, [seg, far], 100, Infinity);
    expect(s.kind === "line" && s.segment === seg && s.measure === 700).toBe(true);
  });
  it("places a typed measurement from the chosen corner", () => {
    expect(alongSegment(seg, { x: 3000, y: 0 }, 450)).toEqual({ x: 2550, y: 0 });
    expect(alongSegment(seg, { x: 0, y: 0 }, 450)).toEqual({ x: 450, y: 0 });
  });
  it("offers layout lines, wall faces and other cabinets, and moves a layout", () => {
    const room = { ...rectangleRoom("K", 4000, 3000), references: [line(500, 500, 2500, 500)] };
    const segs = snapSegments(room);
    expect(segs.filter((s) => s.source === "layout")).toHaveLength(1);
    expect(segs.filter((s) => s.source === "face")).toHaveLength(8);
    // The inside faces of a 100 mm wall meet 50 mm inside the corner.
    expect(wallFaces(room.walls).some((s) => distance(s.a, { x: 50, y: 50 }) < 1 || distance(s.b, { x: 50, y: 50 }) < 1)).toBe(true);
    expect(referenceSegments(moveLayout(room.references, 100, -200))[0]?.a).toEqual({ x: 600, y: 300 });
  });
});

describe("automatic walls from a layout", () => {
  const outline = [line(0, 0, 4000, 0), line(4000, 0, 4000, 3000), line(4000, 3000, 0, 3000), line(0, 3000, 0, 0)];
  it("puts walls on a closed outline and ignores loose lines and small symbols", () => {
    const r = autoWalls([...outline, line(1000, 1000, 1800, 1400), line(10, 10, 60, 10)], { height: 2600, thickness: 100 });
    expect(r.thickness).toBe(false);
    expect(r.walls).toHaveLength(4);
    expect(r.walls.every((w) => w.thickness === 100 && w.height === 2600)).toBe(true);
  });
  it("moves the walls outward when the outline is the inside face", () => {
    const r = autoWalls(outline, { height: 2600, thickness: 200, inside: true });
    const xs = r.walls.flatMap((w) => [w.a.x, w.b.x]), ys = r.walls.flatMap((w) => [w.a.y, w.b.y]);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([-100, 4100, -100, 3100]);
  });
  it("uses drawn wall thickness: centre lines between the two faces", () => {
    const t = 300, inner = [line(t, t, 4000 - t, t), line(4000 - t, t, 4000 - t, 3000 - t), line(4000 - t, 3000 - t, t, 3000 - t), line(t, 3000 - t, t, t)];
    const r = autoWalls([...outline, ...inner], { height: 2600, thickness: 100 });
    expect(r.thickness).toBe(true);
    expect(r.walls).toHaveLength(4);
    expect(r.thicknesses).toEqual([300]);
    const corners = r.walls.flatMap((w) => [w.a, w.b]);
    for (const c of [{ x: 150, y: 150 }, { x: 3850, y: 150 }, { x: 3850, y: 2850 }, { x: 150, y: 2850 }]) expect(corners.filter((p) => distance(p, c) < 2)).toHaveLength(2);
  });
  it("keeps one outer wall whole where an inner wall meets it", () => {
    const t = 100;
    // Outer wall along the top, a partition coming down at x = 2000..2100.
    const refs = [line(0, 0, 4000, 0), line(0, t, 2000, t), line(2100, t, 4000, t), line(2000, t, 2000, 2000), line(2100, t, 2100, 2000)];
    const r = autoWalls(refs, { height: 2600, thickness: 100 });
    expect(r.walls).toHaveLength(2);
    const top = r.walls.find((w) => Math.abs(w.a.y - w.b.y) < 1), part = r.walls.find((w) => Math.abs(w.a.x - w.b.x) < 1);
    expect(top && Math.round(distance(top.a, top.b))).toBe(4000);
    expect(part && Math.min(part.a.y, part.b.y)).toBe(50);
    expect(part?.a.x).toBe(2050);
  });
});
