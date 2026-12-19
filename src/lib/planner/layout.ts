import type { Placed, Point, Room, Wall } from "./model";
import { distance, fixGaps, footprint, isSkew } from "./geometry";
import type { DxfDrawing } from "./dxf";

/** A drawn line of a layout: part of an imported drawing in the room. */
export type Reference = Room["references"][number];
export type Segment = { a: Point; b: Point; source: "layout" | "wall" | "face" | "cabinet"; /** Name of the layout a layout line belongs to. */ layout?: string };
/** Where a layout's own origin sits in the room: position, height, turn (degrees) and millimetres per drawing unit. */
export type LayoutPlace = Room["layouts"][number];
export type Snap =
  | { kind: "end" | "mid"; point: Point; segment: Segment; angle: number }
  | { kind: "line"; point: Point; segment: Segment; angle: number; corner: Point; measure: number; length: number }
  | { kind: "free"; point: Point };

const sub = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const round = (p: Point) => ({ x: Math.round(p.x), y: Math.round(p.y) });
export const segmentAngle = (s: { a: Point; b: Point }) => (Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) * 180) / Math.PI;

const turned = (p: Point, pivot: Point, degrees: number): Point => {
  const r = (degrees * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r), x = p.x - pivot.x, y = p.y - pivot.y;
  return { x: pivot.x + x * c - y * n, y: pivot.y + x * n + y * c };
};
const fine = (p: Point) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
/** The room point of a drawing coordinate. The drawing's Y points up, the room's Y points down the screen. */
export const layoutPoint = (place: LayoutPlace, p: Point): Point => turned({ x: place.x + p.x * place.scale, y: place.y - p.y * place.scale }, place, place.rotation);
/** Where the origin of a drawing lands: on the room origin (its own X, Y and Z are kept), or with its top-left corner on `origin`. */
export function dxfPlace(drawing: DxfDrawing, scale: number, layers: string[], source: string, origin?: Point): LayoutPlace {
  if (!Number.isFinite(scale) || scale <= 0) throw new Error("Confirm a positive import scale");
  const all = drawing.shapes.filter((s) => layers.includes(s.layer)).flatMap((s) => s.points);
  if (!origin || !all.length) return { source, x: 0, y: 0, z: 0, rotation: 0, scale };
  return { source, x: origin.x - Math.min(...all.map((p) => p.x)) * scale, y: origin.y + Math.max(...all.map((p) => p.y)) * scale, z: 0, rotation: 0, scale };
}
/** The lines of a drawing at a given place in the room. */
export function dxfAt(drawing: DxfDrawing, layers: string[], place: LayoutPlace): Reference[] {
  const exact = place.rotation % 90 === 0;
  return drawing.shapes.filter((s) => layers.includes(s.layer)).map((s) => {
    const z = (s.z ?? 0) * place.scale + place.z;
    return {
      points: s.points.map((p) => (exact ? round(layoutPoint(place, p)) : fine(layoutPoint(place, p)))),
      ...(s.text ? { text: s.text } : {}), layer: s.layer, source: place.source, ...(z ? { z: Math.round(z) } : {}),
    };
  });
}
/** Turn an imported drawing into layout lines in room millimetres. `origin` is where the drawing's top-left corner lands; without it the drawing keeps its own coordinates. */
export function dxfLayout(drawing: DxfDrawing, scale: number, layers: string[], source: string, origin?: Point): Reference[] {
  return dxfAt(drawing, layers, dxfPlace(drawing, scale, layers, source, origin));
}
export function moveLayout(references: Reference[], dx: number, dy: number, source?: string): Reference[] {
  return references.map((r) => (source !== undefined && (r.source ?? "") !== source ? r : { ...r, points: r.points.map((p) => ({ x: Math.round(p.x + dx), y: Math.round(p.y + dy) })) }));
}
/** How a layout held by `grab` lands on a snap: it lines up with a slanted target line, then turns by `turn`. */
export function hangLayout(grab: Point, grabAngle: number | null, snap: Snap, turn = 0): { pivot: Point; degrees: number; dx: number; dy: number } {
  const lean = snap.kind !== "free" && grabAngle !== null && isSkew(snap.angle - grabAngle) ? snap.angle - grabAngle : 0;
  return { pivot: grab, degrees: (((lean + turn) % 360) + 360) % 360, dx: snap.point.x - grab.x, dy: snap.point.y - grab.y };
}
/** Turn one layout around `pivot` and then shift it; its stored place follows. */
export function turnLayout(room: Pick<Room, "references" | "layouts">, source: string, pivot: Point, degrees: number, dx: number, dy: number, dz = 0): Pick<Room, "references" | "layouts"> {
  const go = (p: Point) => { const q = turned(p, pivot, degrees); return degrees % 90 === 0 ? round({ x: q.x + dx, y: q.y + dy }) : fine({ x: q.x + dx, y: q.y + dy }); };
  const known = room.layouts.some((l) => l.source === source);
  const layouts = (known ? room.layouts : [...room.layouts, { source, x: 0, y: 0, z: 0, rotation: 0, scale: 1 }]).map((l) => {
    if (l.source !== source) return l;
    const q = turned(l, pivot, degrees);
    return { ...l, x: Math.round((q.x + dx) * 100) / 100, y: Math.round((q.y + dy) * 100) / 100, z: l.z + dz, rotation: (((l.rotation + degrees) % 360) + 360) % 360 };
  });
  return {
    layouts,
    references: room.references.map((r) => {
      if ((r.source ?? "") !== source) return r;
      const z = (r.z ?? 0) + dz, { z: _old, ...rest } = r;
      return { ...rest, points: r.points.map(go), ...(z ? { z } : {}) };
    }),
  };
}
/** The stored place of a layout; layouts from before places were kept sit at the room origin. */
export const layoutPlace = (room: Pick<Room, "layouts">, source: string): LayoutPlace => room.layouts.find((l) => l.source === source) ?? { source, x: 0, y: 0, z: 0, rotation: 0, scale: 1 };
/** Put a layout's origin at exact room coordinates, height and turn. */
export function setLayoutPlace(room: Pick<Room, "references" | "layouts">, source: string, next: { x: number; y: number; z: number; rotation: number }) {
  const now = layoutPlace(room, source);
  return turnLayout(room, source, now, next.rotation - now.rotation, next.x - now.x, next.y - now.y, next.z - now.z);
}
export function removeLayout(room: Pick<Room, "references" | "layouts">, source: string): Pick<Room, "references" | "layouts"> {
  return { references: room.references.filter((r) => (r.source ?? "") !== source), layouts: room.layouts.filter((l) => l.source !== source) };
}
/** Names of the imported drawings in a room; lines from before named imports are grouped under "". */
export const layoutSources = (references: Reference[]) => [...new Set(references.map((r) => r.source ?? ""))];

export function referenceSegments(references: Reference[], minLength = 1): Segment[] {
  const out: Segment[] = [];
  for (const r of references) {
    if (r.text !== undefined) continue;
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], b = r.points[i];
      if (a && b && distance(a, b) >= minLength) out.push({ a, b, source: "layout", layout: r.source ?? "" });
    }
  }
  return out;
}
function meet(p: Point, d: Point, q: Point, e: Point): Point | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(sub(q, p), e) / den;
  return { x: p.x + d.x * t, y: p.y + d.y * t };
}
/** Both faces of every wall, mitred where two walls share a corner. */
export function wallFaces(walls: Wall[]): Segment[] {
  const out: Segment[] = [];
  for (const w of walls) {
    const len = distance(w.a, w.b);
    if (len < 1) continue;
    const d = { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len }, n = { x: -d.y, y: d.x };
    for (const side of [1, -1]) {
      const off = { x: n.x * side * w.thickness / 2, y: n.y * side * w.thickness / 2 };
      const ends = ([[w.a, w.b], [w.b, w.a]] as const).map(([end, far]) => {
        const plain = { x: end.x + off.x, y: end.y + off.y };
        const v = walls.find((o) => o.id !== w.id && (distance(o.a, end) < 1 || distance(o.b, end) < 1));
        if (!v) return plain;
        const vFar = distance(v.a, end) < 1 ? v.b : v.a, vl = distance(end, vFar);
        if (vl < 1) return plain;
        const vd = { x: (vFar.x - end.x) / vl, y: (vFar.y - end.y) / vl }, vn = { x: -vd.y, y: vd.x };
        const sideOfW = Math.sign(dot(sub(vFar, end), n)), sideOfV = Math.sign(dot(sub(far, end), vn));
        if (!sideOfW || !sideOfV) return plain;
        const t = side === sideOfW ? sideOfV : -sideOfV;
        const hit = meet(plain, d, { x: end.x + vn.x * t * v.thickness / 2, y: end.y + vn.y * t * v.thickness / 2 }, vd);
        return hit && distance(hit, end) < (w.thickness + v.thickness) * 3 ? hit : plain;
      });
      const a = ends[0], b = ends[1];
      if (a && b) out.push({ a, b, source: "face" });
    }
  }
  return out;
}
/** Every line a cabinet can be attached to: the layout, the walls (centre and faces) and the other cabinets. */
export function snapSegments(room: Room, items: Placed[] = [], exclude?: string): Segment[] {
  const out: Segment[] = [...referenceSegments(room.references), ...wallFaces(room.walls)];
  for (const w of room.walls) out.push({ a: w.a, b: w.b, source: "wall" });
  for (const i of items) {
    if (i.roomId !== room.id || i.id === exclude || i.hidden) continue;
    const f = footprint(i);
    f.forEach((a, k) => { const b = f[(k + 1) % f.length]; if (b) out.push({ a, b, source: "cabinet" }); });
  }
  return out;
}
/** Where a pointer lands: a line end, a line middle, or the nearest line with the distance from its closest corner. `reach` limits how far a line may be. */
export function resolveSnap(p: Point, segments: Segment[], tolerance: number, reach = tolerance * 3): Snap {
  type Hit = { d: number; point: Point; segment: Segment };
  let end = null as Hit | null, mid = null as Hit | null, line = null as Hit | null;
  for (const s of segments) {
    for (const point of [s.a, s.b]) { const d = distance(p, point); if (d <= tolerance && (!end || d < end.d)) end = { d, point, segment: s }; }
    const m = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }, dm = distance(p, m);
    if (dm <= tolerance * 0.8 && (!mid || dm < mid.d)) mid = { d: dm, point: m, segment: s };
    const v = sub(s.b, s.a), l2 = dot(v, v);
    if (l2 < 1) continue;
    const t = Math.max(0, Math.min(1, dot(sub(p, s.a), v) / l2)), q = { x: s.a.x + v.x * t, y: s.a.y + v.y * t }, d = distance(p, q);
    if (d <= reach && (!line || d < line.d)) line = { d, point: q, segment: s };
  }
  if (end) return { kind: "end", point: { ...end.point }, segment: end.segment, angle: segmentAngle(end.segment) };
  if (mid) return { kind: "mid", point: mid.point, segment: mid.segment, angle: segmentAngle(mid.segment) };
  if (line) {
    const s = line.segment, corner = distance(line.point, s.a) <= distance(line.point, s.b) ? s.a : s.b;
    return { kind: "line", point: line.point, segment: s, angle: segmentAngle(s), corner: { ...corner }, measure: distance(corner, line.point), length: distance(s.a, s.b) };
  }
  return { kind: "free", point: p };
}
/** The point on a line at `measure` millimetres from one of its corners, towards the other end. */
export function alongSegment(segment: { a: Point; b: Point }, corner: Point, measure: number): Point {
  const from = distance(corner, segment.a) <= distance(corner, segment.b) ? segment.a : segment.b, to = from === segment.a ? segment.b : segment.a;
  const len = distance(from, to);
  if (len < 1) return { ...from };
  return { x: from.x + ((to.x - from.x) / len) * measure, y: from.y + ((to.y - from.y) / len) * measure };
}

/* ---------- automatic walls ---------- */
type Seg = { a: Point; b: Point };
export type AutoWallOptions = {
  height: number;
  /** Thickness for walls drawn as one line. */
  thickness: number;
  /** How far two ends may be apart and still count as one corner. */
  tolerance?: number;
  /** Shorter lines (door swings, hatching, symbols) are ignored. */
  minLength?: number;
  /** "auto" uses drawn wall thickness when it finds it. */
  mode?: "auto" | "outline" | "thickness";
  /** In outline mode: the drawn line is the inside face of the wall instead of its centre. */
  inside?: boolean;
  layers?: string[];
};
export type AutoWalls = { walls: Wall[]; thickness: boolean; thicknesses: number[]; used: number; skipped: number };

function straighten(references: Reference[], minLength: number, layers?: string[]): Seg[] {
  const out: Seg[] = [];
  for (const r of references) {
    if (r.text !== undefined || (layers && !layers.includes(r.layer ?? ""))) continue;
    let start = r.points[0], prev = start;
    const push = (a: Point, b: Point) => { if (distance(a, b) >= minLength) out.push({ a, b }); };
    for (let i = 1; i < r.points.length; i++) {
      const p = r.points[i];
      if (!p || !start || !prev) continue;
      if (prev !== start) {
        const d = sub(prev, start), e = sub(p, prev), le = Math.hypot(e.x, e.y), ld = Math.hypot(d.x, d.y);
        // A vertex on a straight run is not a corner.
        if (le > 0 && ld > 0 && Math.abs(cross(d, e)) / (ld * le) < 0.002 && dot(d, e) > 0) { prev = p; continue; }
        push(start, prev); start = prev;
      }
      prev = p;
    }
    if (start && prev && prev !== start) push(start, prev);
  }
  // The same line drawn twice counts once.
  return out.filter((s, i) => !out.some((o, j) => j < i && ((distance(s.a, o.a) < 1 && distance(s.b, o.b) < 1) || (distance(s.a, o.b) < 1 && distance(s.b, o.a) < 1))));
}
/** Pairs of parallel lines that are the two faces of one wall, as centre lines with their thickness. */
function centreLines(segs: Seg[], tolerance: number): { lines: (Seg & { thickness: number })[]; paired: Set<number> } {
  const cands: { i: number; j: number; d: number; line: Seg & { thickness: number } }[] = [];
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const s = segs[i], o = segs[j];
    if (!s || !o) continue;
    const ls = distance(s.a, s.b), lo = distance(o.a, o.b), u = { x: (s.b.x - s.a.x) / ls, y: (s.b.y - s.a.y) / ls };
    if (Math.abs(cross(u, sub(o.b, o.a))) / lo > 0.02) continue;
    const off = cross(u, sub(o.a, s.a)), d = Math.abs(off);
    if (d < 40 || d > 600) continue;
    const t1 = dot(sub(o.a, s.a), u), t2 = dot(sub(o.b, s.a), u), oMin = Math.min(t1, t2), oMax = Math.max(t1, t2);
    const lo2 = Math.max(0, oMin), hi2 = Math.min(ls, oMax);
    if (hi2 - lo2 < Math.max(100, Math.min(ls, lo) * 0.5)) continue;
    // Ends that differ by about one wall thickness belong to a corner: the centre line ends halfway.
    const near = d * 1.6 + tolerance;
    const from = Math.abs(oMin) <= near ? oMin / 2 : lo2, to = Math.abs(oMax - ls) <= near ? (oMax + ls) / 2 : hi2;
    const n = { x: -u.y, y: u.x }, base = { x: s.a.x + n.x * off / 2, y: s.a.y + n.y * off / 2 };
    cands.push({ i, j, d, line: { a: { x: base.x + u.x * from, y: base.y + u.y * from }, b: { x: base.x + u.x * to, y: base.y + u.y * to }, thickness: Math.round(d) } });
  }
  const nearest = new Map<number, number>();
  for (const c of cands) for (const k of [c.i, c.j]) nearest.set(k, Math.min(nearest.get(k) ?? Infinity, c.d));
  const paired = new Set<number>(), lines: (Seg & { thickness: number })[] = [];
  for (const c of cands) {
    if (c.d > (nearest.get(c.i) ?? 0) * 1.05 + 1 && c.d > (nearest.get(c.j) ?? 0) * 1.05 + 1) continue;
    paired.add(c.i); paired.add(c.j); lines.push(c.line);
  }
  return { lines, paired };
}
/** Join centre lines that continue each other across the width of a crossing wall. */
function joinCollinear(lines: (Seg & { thickness: number })[], gap: number) {
  const out = [...lines];
  for (let changed = true; changed;) {
    changed = false;
    outer: for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const s = out[i], o = out[j];
      if (!s || !o) continue;
      const ls = distance(s.a, s.b);
      if (ls < 1) continue;
      const u = { x: (s.b.x - s.a.x) / ls, y: (s.b.y - s.a.y) / ls };
      if (Math.abs(cross(u, sub(o.a, s.a))) > 8 || Math.abs(cross(u, sub(o.b, s.a))) > 8) continue;
      const t = [0, ls, dot(sub(o.a, s.a), u), dot(sub(o.b, s.a), u)], oMin = Math.min(t[2] ?? 0, t[3] ?? 0), oMax = Math.max(t[2] ?? 0, t[3] ?? 0);
      if (oMin > ls + gap || oMax < -gap) continue;
      const lo = Math.min(0, oMin), hi = Math.max(ls, oMax);
      out[i] = { a: { x: s.a.x + u.x * lo, y: s.a.y + u.y * lo }, b: { x: s.a.x + u.x * hi, y: s.a.y + u.y * hi }, thickness: Math.max(s.thickness, o.thickness) };
      out.splice(j, 1); changed = true; break outer;
    }
  }
  return out;
}
/** Remove lines with a loose end until only closed outlines are left. */
function closedOnly(segs: Seg[], tolerance: number): Seg[] {
  let list = segs;
  for (;;) {
    const next = list.filter((s) => [s.a, s.b].every((p) => list.some((o) => o !== s && (distance(p, o.a) <= tolerance || distance(p, o.b) <= tolerance))));
    if (next.length === list.length) return next;
    list = next;
  }
}
/** Corner points of one closed loop, in drawing order; null when the lines are not a single loop. */
function loop(segs: Seg[], tolerance: number): Point[] | null {
  const first = segs[0];
  if (!first || segs.length < 3) return null;
  const left = segs.slice(1), points = [first.a, first.b];
  while (left.length) {
    const tip = points[points.length - 1];
    if (!tip) return null;
    const k = left.findIndex((s) => distance(s.a, tip) <= tolerance || distance(s.b, tip) <= tolerance);
    const s = left[k];
    if (!s) return null;
    left.splice(k, 1);
    points.push(distance(s.a, tip) <= tolerance ? s.b : s.a);
  }
  const last = points.pop(), start = points[0];
  return last && start && distance(last, start) <= tolerance ? points : null;
}
/** Walls found in a layout: on drawn double lines when wall thickness is drawn, otherwise on the closed outline. */
export function autoWalls(references: Reference[], options: AutoWallOptions): AutoWalls {
  const tolerance = options.tolerance ?? 60, minLength = options.minLength ?? 150, mode = options.mode ?? "auto";
  const segs = straighten(references, minLength, options.layers);
  const wall = (s: Seg, thickness: number): Wall => ({ id: crypto.randomUUID(), a: round(s.a), b: round(s.b), thickness, height: options.height, notes: "" });
  const done = (walls: Wall[], thickness: boolean): AutoWalls => {
    const kept = walls.filter((w) => distance(w.a, w.b) > 1);
    return { walls: kept, thickness, thicknesses: [...new Set(kept.map((w) => w.thickness))].sort((a, b) => a - b), used: kept.length, skipped: Math.max(0, segs.length - (thickness ? kept.length * 2 : kept.length)) };
  };
  if (mode !== "outline") {
    const { lines } = centreLines(segs, tolerance);
    if (lines.length >= 2 || (mode === "thickness" && lines.length)) {
      const widest = Math.max(...lines.map((l) => l.thickness));
      let centre = joinCollinear(lines, widest + tolerance);
      // A wall that ends against the face of another runs on to that wall's centre line.
      centre = centre.map((l) => {
        const fix = (p: Point, other: Point): Point => {
          if (centre.some((o) => o !== l && (distance(o.a, p) <= tolerance || distance(o.b, p) <= tolerance))) return p;
          for (const o of centre) {
            if (o === l) continue;
            const hit = meet(p, sub(p, other), o.a, sub(o.b, o.a));
            if (!hit || distance(hit, p) > o.thickness / 2 + tolerance) continue;
            const v = sub(o.b, o.a), t = dot(sub(hit, o.a), v) / dot(v, v);
            if (t > -0.05 && t < 1.05) return hit;
          }
          return p;
        };
        return { ...l, a: fix(l.a, l.b), b: fix(l.b, l.a) };
      });
      return done(fixGaps(centre.map((l) => wall(l, l.thickness)), Math.max(tolerance, widest * 0.75)), true);
    }
    if (mode === "thickness") return done([], true);
  }
  const closed = closedOnly(segs, tolerance), outline = closed.length >= 3 ? closed : segs;
  let walls = fixGaps(outline.map((s) => wall(s, options.thickness)), tolerance);
  if (options.inside) {
    const pts = loop(walls.map((w) => ({ a: w.a, b: w.b })), 1);
    if (pts) {
      let area = 0;
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; if (q) area += cross(p, q); });
      const half = options.thickness / 2, sign = area > 0 ? -1 : 1;
      const edges = pts.map((p, i) => {
        const q = pts[(i + 1) % pts.length] ?? p, l = distance(p, q) || 1, d = { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
        return { p: { x: p.x - d.y * half * sign, y: p.y + d.x * half * sign }, d };
      });
      const corners = edges.map((e, i) => { const prev = edges[(i + edges.length - 1) % edges.length] ?? e; return meet(prev.p, prev.d, e.p, e.d) ?? e.p; });
      walls = corners.map((a, i) => wall({ a, b: corners[(i + 1) % corners.length] ?? a }, options.thickness));
    }
  }
  return done(walls, false);
}
