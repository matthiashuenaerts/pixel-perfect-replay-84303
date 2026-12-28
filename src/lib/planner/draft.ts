import type { Point, Room, Wall } from "./model";
import { distance } from "./geometry";
import type { Reference } from "./layout";

/** Name of the layout that holds lines drawn in the app. */
export const SKETCH = "Sketch";
export type Seg = { a: Point; b: Point };
/** A line picked in the plan: one segment of a layout line, or a wall. */
export type LinePick = ({ kind: "ref"; index: number; seg: number } | { kind: "wall"; id: string }) & Seg;

const sub = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const unit = (v: Point) => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
const tidy = (p: Point) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
const STEP = Math.PI / 24;

/** Lock a point to the horizontal or vertical through `from`. */
export function ortho(from: Point, p: Point): Point {
  return Math.abs(p.x - from.x) >= Math.abs(p.y - from.y) ? { x: p.x, y: from.y } : { x: from.x, y: p.y };
}
/**
 * A typed entry while drawing, as in a CAD command line. Coordinates are in the WCS (Y up):
 * "1200" = that length towards the pointer, "1200<45" = length at an angle, "@300,-200" = relative, "500,800" = absolute.
 */
export function parseEntry(text: string, from: Point | null, toward: Point | null): Point | null {
  const t = text.trim().replace(/\s+/g, "");
  const num = (v: string | undefined) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  const polar = /^@?(-?[\d.]+)<(-?[\d.]+)$/.exec(t);
  if (polar) {
    const l = num(polar[1]), a = num(polar[2]);
    if (l === null || a === null || !from) return null;
    const r = (a * Math.PI) / 180;
    return tidy({ x: from.x + l * Math.cos(r), y: from.y - l * Math.sin(r) });
  }
  const pair = /^(@?)(-?[\d.]+),(-?[\d.]+)$/.exec(t);
  if (pair) {
    const x = num(pair[2]), y = num(pair[3]);
    if (x === null || y === null) return null;
    if (pair[1]) return from ? tidy({ x: from.x + x, y: from.y - y }) : null;
    return { x, y: -y || 0 };
  }
  const l = num(t);
  if (l === null || !from || !toward || distance(from, toward) < 0.001) return null;
  const u = unit(sub(toward, from));
  return tidy({ x: from.x + u.x * l, y: from.y + u.y * l });
}
export const rectPoints = (a: Point, b: Point): Point[] => [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }, { ...a }];
export function circlePoints(c: Point, r: number): Point[] {
  const n = 48;
  return Array.from({ length: n + 1 }, (_, i) => tidy({ x: c.x + r * Math.cos((i * 2 * Math.PI) / n), y: c.y + r * Math.sin((i * 2 * Math.PI) / n) }));
}
/** Centre and radius of the circle through three points; null when they are on one line. */
export function circle3(a: Point, b: Point, c: Point): { c: Point; r: number } | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-6) return null;
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const centre = { x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d, y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d };
  return { c: centre, r: distance(centre, a) };
}
/** An arc from `a` to `b` that passes through `via`, as a run of short lines. */
export function arc3(a: Point, via: Point, b: Point): Point[] {
  const k = circle3(a, via, b);
  if (!k) return [a, b];
  const ang = (p: Point) => Math.atan2(p.y - k.c.y, p.x - k.c.x), two = Math.PI * 2, norm = (v: number) => ((v % two) + two) % two;
  const start = ang(a), toVia = norm(ang(via) - start), toEnd = norm(ang(b) - start);
  const sweep = toVia <= toEnd ? toEnd : toEnd - two;
  const n = Math.max(2, Math.ceil(Math.abs(sweep) / STEP));
  return Array.from({ length: n + 1 }, (_, i) => (i === 0 ? a : i === n ? b : tidy({ x: k.c.x + k.r * Math.cos(start + (sweep * i) / n), y: k.c.y + k.r * Math.sin(start + (sweep * i) / n) })));
}
function meet(p: Point, d: Point, q: Point, e: Point): Point | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(sub(q, p), e) / den;
  return { x: p.x + d.x * t, y: p.y + d.y * t };
}
/**
 * Round the corner between two lines. Each line keeps the part that was clicked (`near1`, `near2`);
 * radius 0 makes a sharp corner, so it also trims or extends the two lines to each other.
 */
export function fillet(s1: Seg, near1: Point, s2: Seg, near2: Point, radius: number): { a: Seg; b: Seg; arc: Point[] } | null {
  const d1 = unit(sub(s1.b, s1.a)), d2 = unit(sub(s2.b, s2.a)), corner = meet(s1.a, d1, s2.a, d2);
  if (!corner) return null;
  const keep = (s: Seg, d: Point, near: Point) => {
    const side = dot(sub(near, corner), d), ta = dot(sub(s.a, corner), d), tb = dot(sub(s.b, corner), d);
    const sign = Math.abs(side) > 1 ? Math.sign(side) : Math.abs(ta) >= Math.abs(tb) ? Math.sign(ta) || 1 : Math.sign(tb) || 1;
    return { u: { x: d.x * sign, y: d.y * sign }, far: ta * sign >= tb * sign ? s.a : s.b, reach: Math.max(ta * sign, tb * sign) };
  };
  const k1 = keep(s1, d1, near1), k2 = keep(s2, d2, near2);
  const angle = Math.acos(Math.max(-1, Math.min(1, dot(k1.u, k2.u))));
  if (angle < 0.01 || angle > Math.PI - 0.01) return null;
  const r = Math.max(0, radius), t = r / Math.tan(angle / 2);
  if (t > k1.reach + 0.5 || t > k2.reach + 0.5) return null;
  const t1 = tidy({ x: corner.x + k1.u.x * t, y: corner.y + k1.u.y * t }), t2 = tidy({ x: corner.x + k2.u.x * t, y: corner.y + k2.u.y * t });
  if (r === 0) return { a: { a: k1.far, b: t1 }, b: { a: t2, b: k2.far }, arc: [] };
  const mid = unit({ x: k1.u.x + k2.u.x, y: k1.u.y + k2.u.y }), h = r / Math.sin(angle / 2), c = { x: corner.x + mid.x * h, y: corner.y + mid.y * h };
  const a1 = Math.atan2(t1.y - c.y, t1.x - c.x);
  let sweep = Math.atan2(t2.y - c.y, t2.x - c.x) - a1;
  while (sweep > Math.PI) sweep -= Math.PI * 2;
  while (sweep < -Math.PI) sweep += Math.PI * 2;
  const n = Math.max(2, Math.ceil(Math.abs(sweep) / STEP));
  const arc = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? t1 : i === n ? t2 : tidy({ x: c.x + r * Math.cos(a1 + (sweep * i) / n), y: c.y + r * Math.sin(a1 + (sweep * i) / n) })));
  return { a: { a: k1.far, b: t1 }, b: { a: t2, b: k2.far }, arc };
}
/** A copy of a line at `d` millimetres, on the side of `side`. Corners stay sharp; a closed line stays closed. */
export function offsetPolyline(points: Point[], d: number, side: Point, seg = 1): Point[] {
  const a = points[seg - 1], b = points[seg];
  if (!a || !b || points.length < 2) return [];
  const sign = cross(sub(b, a), sub(side, a)) >= 0 ? 1 : -1;
  const first = points[0], last = points[points.length - 1], closed = points.length > 3 && !!first && !!last && distance(first, last) < 1;
  const pts = closed ? points.slice(0, -1) : points;
  const edges: { p: Point; d: Point }[] = [];
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    if (!p || !q || distance(p, q) < 0.001) continue;
    const u = unit(sub(q, p));
    edges.push({ p: { x: p.x - u.y * d * sign, y: p.y + u.x * d * sign }, d: u });
  }
  const out: Point[] = [];
  edges.forEach((e, i) => {
    const prev = edges[i - 1] ?? (closed ? edges[edges.length - 1] : undefined);
    out.push(tidy(prev ? (meet(prev.p, prev.d, e.p, e.d) ?? e.p) : e.p));
  });
  const end = edges[edges.length - 1], tip = pts[pts.length - 1], start = out[0];
  if (closed && start) out.push({ ...start });
  else if (end && tip) { const before = pts[pts.length - 2] ?? tip, len = distance(before, tip); out.push(tidy({ x: end.p.x + end.d.x * len, y: end.p.y + end.d.y * len })); }
  return out;
}
/** The layout line or wall closest to a point, within `tolerance`. */
export function pickLine(room: Pick<Room, "walls" | "references">, p: Point, tolerance: number): LinePick | null {
  let best: { d: number; pick: LinePick } | null = null as { d: number; pick: LinePick } | null;
  const test = (a: Point, b: Point, pick: () => LinePick, extra = 0) => {
    const v = sub(b, a), l2 = dot(v, v);
    if (l2 < 0.01) return;
    const t = Math.max(0, Math.min(1, dot(sub(p, a), v) / l2)), d = Math.max(0, distance(p, { x: a.x + v.x * t, y: a.y + v.y * t }) - extra);
    if (d <= tolerance && (!best || d < best.d)) best = { d, pick: pick() };
  };
  room.references.forEach((r, index) => {
    if (r.text !== undefined) return;
    for (let seg = 1; seg < r.points.length; seg++) { const a = r.points[seg - 1], b = r.points[seg]; if (a && b) test(a, b, () => ({ kind: "ref", index, seg, a, b })); }
  });
  for (const w of room.walls) test(w.a, w.b, () => ({ kind: "wall", id: w.id, a: w.a, b: w.b }), w.thickness / 2);
  return best?.pick ?? null;
}
const newWall = (a: Point, b: Point, like: Pick<Wall, "thickness" | "height">): Wall => ({ id: crypto.randomUUID(), a: { x: Math.round(a.x), y: Math.round(a.y) }, b: { x: Math.round(b.x), y: Math.round(b.y) }, thickness: like.thickness, height: like.height, notes: "" });
type Patch = Pick<Room, "walls" | "references">;
/** Add drawn lines to the room: as walls, or as lines of the sketch layout. */
export function addLines(room: Pick<Room, "walls" | "references" | "height">, lines: Point[][], as: "wall" | "layout", thickness = 100, source = SKETCH): Patch {
  if (as === "layout") return { walls: room.walls, references: [...room.references, ...lines.filter((l) => l.length > 1).map((points) => ({ points: points.map(tidy), layer: "0", source }))] };
  const walls = [...room.walls];
  for (const l of lines) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; if (a && b && distance(a, b) > 5) walls.push(newWall(a, b, { thickness, height: room.height })); }
  return { walls, references: room.references };
}
/** Replace the picked segments of layout lines; the rest of each line is kept as loose pieces. */
function swapSegments(references: Reference[], swaps: { pick: Extract<LinePick, { kind: "ref" }>; next: Seg | null }[], extra: Reference[]): Reference[] {
  const touched = new Set(swaps.map((s) => s.pick.index)), out: Reference[] = [];
  references.forEach((r, index) => {
    if (!touched.has(index)) { out.push(r); return; }
    let run: Point[] = [];
    const flush = () => { if (run.length > 1) out.push({ ...r, points: run }); run = []; };
    for (let seg = 1; seg < r.points.length; seg++) {
      const a = r.points[seg - 1], b = r.points[seg];
      if (!a || !b) continue;
      const swap = swaps.find((s) => s.pick.index === index && s.pick.seg === seg);
      if (!swap) { if (!run.length) run.push(a); run.push(b); continue; }
      flush();
      if (swap.next) out.push({ ...r, points: [swap.next.a, swap.next.b] });
    }
    flush();
  });
  return [...out, ...extra];
}
const sameEnd = (s: Seg, p: Point) => (distance(s.a, p) <= distance(s.b, p) ? "a" : "b");
/** Fillet two picked lines in the room. Two walls get a rounded wall; anything else gets a layout arc. */
export function applyFillet(room: Pick<Room, "walls" | "references" | "height">, first: LinePick, near1: Point, second: LinePick, near2: Point, radius: number): Patch | null {
  if (first.kind === second.kind && ((first.kind === "wall" && second.kind === "wall" && first.id === second.id) || (first.kind === "ref" && second.kind === "ref" && first.index === second.index && first.seg === second.seg))) return null;
  const f = fillet(first, near1, second, near2, radius);
  if (!f) return null;
  // Each trimmed line keeps the direction it was drawn in.
  const trimmed = (pick: LinePick, far: Point, tangent: Point): Seg => (sameEnd(pick, far) === "a" ? { a: pick.a, b: tangent } : { a: tangent, b: pick.b });
  const s1 = trimmed(first, f.a.a, f.a.b), s2 = trimmed(second, f.b.b, f.b.a);
  let walls = room.walls.map((w) => (first.kind === "wall" && w.id === first.id ? { ...w, a: tidy(s1.a), b: tidy(s1.b) } : second.kind === "wall" && w.id === second.id ? { ...w, a: tidy(s2.a), b: tidy(s2.b) } : w));
  const bothWalls = first.kind === "wall" && second.kind === "wall";
  const extra: Reference[] = [];
  if (f.arc.length > 1) {
    if (bothWalls) { const like = room.walls.find((w) => w.id === first.id) ?? { thickness: 100, height: room.height }; for (let i = 1; i < f.arc.length; i++) { const a = f.arc[i - 1], b = f.arc[i]; if (a && b) walls = [...walls, { ...newWall(a, b, like), a, b }]; } }
    else { const like = first.kind === "ref" ? room.references[first.index] : second.kind === "ref" ? room.references[second.index] : undefined; extra.push({ points: f.arc, layer: like?.layer ?? "0", source: like?.source ?? SKETCH }); }
  }
  const swaps = [{ pick: first, next: s1 }, { pick: second, next: s2 }].flatMap((s) => (s.pick.kind === "ref" ? [{ pick: s.pick, next: s.next }] : []));
  return { walls, references: swapSegments(room.references, swaps, extra) };
}
/** A parallel copy of the picked line at `d` millimetres, on the side that was clicked. */
export function applyOffset(room: Pick<Room, "walls" | "references" | "height">, pick: LinePick, d: number, side: Point): Patch | null {
  if (!(d > 0)) return null;
  if (pick.kind === "wall") {
    const w = room.walls.find((v) => v.id === pick.id), line = offsetPolyline([pick.a, pick.b], d, side), a = line[0], b = line[1];
    return w && a && b ? { walls: [...room.walls, newWall(a, b, w)], references: room.references } : null;
  }
  const r = room.references[pick.index];
  if (!r) return null;
  const points = offsetPolyline(r.points, d, side, pick.seg);
  return points.length > 1 ? { walls: room.walls, references: [...room.references, { ...r, points }] } : null;
}
/** Remove the picked wall or the whole layout line it belongs to. */
export function applyErase(room: Pick<Room, "walls" | "references">, pick: LinePick): Patch {
  return pick.kind === "wall" ? { walls: room.walls.filter((w) => w.id !== pick.id), references: room.references } : { walls: room.walls, references: room.references.filter((_, i) => i !== pick.index) };
}
