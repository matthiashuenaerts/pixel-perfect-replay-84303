import type { Point, Wall, Placed, Room } from "./model";
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const snapGrid = (v: number, grid = 50) => Math.round(v / grid) * grid;
export function snapPoint(p: Point, walls: Wall[], origin?: Point, tolerance = 100): Point {
  const endpoint = walls.flatMap((w) => [w.a, w.b]).sort((a, b) => distance(p, a) - distance(p, b)).find((v) => distance(p, v) < tolerance);
  if (endpoint) return { ...endpoint };
  const midpoint = walls.map((w) => ({ x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 })).find((v) => distance(p, v) < tolerance * 0.65);
  if (midpoint) return midpoint;
  let next = { x: snapGrid(p.x), y: snapGrid(p.y) };
  if (origin) {
    const length = distance(origin, next);
    const angle = Math.atan2(next.y - origin.y, next.x - origin.x);
    const snap = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    if (Math.abs(angle - snap) < 0.12)
      next = {
        x: Math.round(origin.x + length * Math.cos(snap)),
        y: Math.round(origin.y + length * Math.sin(snap)),
      };
  }
  return next;
}
export function footprint(i: Pick<Placed, "x" | "y" | "w" | "d" | "rotation">): Point[] {
  const a = (i.rotation * Math.PI) / 180;
  const c = Math.cos(a),
    s = Math.sin(a);
  return [
    [0, 0],
    [i.w, 0],
    [i.w, i.d],
    [0, i.d],
  ].map(([x = 0, y = 0]) => ({ x: i.x + x * c - y * s, y: i.y + x * s + y * c }));
}
export function collides(a: Placed, b: Placed): boolean {
  if (a.roomId !== b.roomId || a.z + a.h <= b.z || b.z + b.h <= a.z) return false;
  const ap = footprint(a),
    bp = footprint(b);
  for (const poly of [ap, bp])
    for (let j = 0; j < poly.length; j++) {
      const p = poly[j],
        q = poly[(j + 1) % poly.length];
      if (!p || !q) continue;
      const axis = { x: -(q.y - p.y), y: q.x - p.x };
      const aa = ap.map((v) => v.x * axis.x + v.y * axis.y),
        bb = bp.map((v) => v.x * axis.x + v.y * axis.y);
      if (Math.max(...aa) <= Math.min(...bb) + 0.01 || Math.max(...bb) <= Math.min(...aa) + 0.01)
        return false;
    }
  return true;
}
export function projectOnWall(p: Point, w: Wall) {
  const dx = w.b.x - w.a.x,
    dy = w.b.y - w.a.y,
    l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - w.a.x) * dx + (p.y - w.a.y) * dy) / l2)) : 0;
  return { x: w.a.x + dx * t, y: w.a.y + dy * t };
}
export function snapPlacement(item: Placed, room: Room, others: Placed[], tolerance = 120): Placed {
  let next = { ...item, x: snapGrid(item.x), y: snapGrid(item.y) };
  let best = tolerance;
  for (const w of room.walls) {
    const p = projectOnWall(item, w);
    const d = distance(item, p);
    if (d < best) {
      best = d;
      next = {
        ...next,
        x: Math.round(p.x - (w.b.y - w.a.y) / Math.max(1, distance(w.a, w.b)) * w.thickness / 2),
        y: Math.round(p.y + (w.b.x - w.a.x) / Math.max(1, distance(w.a, w.b)) * w.thickness / 2),
        rotation: (Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI,
      };
    }
  }
  for (const other of others) {
    if (
      other.id === item.id ||
      other.roomId !== item.roomId ||
      Math.abs(other.rotation - next.rotation) > 1 ||
      other.z !== next.z
    )
      continue;
    const angle = next.rotation * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const candidates = [
      { x: other.x + other.w * c, y: other.y + other.w * s },
      { x: other.x - next.w * c, y: other.y - next.w * s },
    ];
    const corner = candidates.sort((a, b) => distance(item, a) - distance(item, b))[0];
    if (corner && distance(item, corner) < tolerance)
      next = { ...next, x: Math.round(corner.x), y: Math.round(corner.y) };
  }
  return next;
}
/** Move a wall junction and every wall sharing it, preserving a closed room. */
export function moveJunction(walls: Wall[], origin: Point, target: Point): Wall[] {
  return walls.map((w) => ({ ...w, a: distance(w.a, origin) < 1 ? target : w.a, b: distance(w.b, origin) < 1 ? target : w.b }));
}
export function bounds(room: Room, items: Placed[] = []) {
  const points = [
    ...room.walls.flatMap((w) => [w.a, w.b]),
    ...room.references.flatMap((r) => r.points),
    ...items.filter((i) => i.roomId === room.id).flatMap(footprint),
  ];
  if (!points.length) return { x: 0, y: 0, width: 4500, height: 3500 };
  const x = Math.min(...points.map((p) => p.x)),
    y = Math.min(...points.map((p) => p.y));
  return {
    x,
    y,
    width: Math.max(1000, Math.max(...points.map((p) => p.x)) - x),
    height: Math.max(1000, Math.max(...points.map((p) => p.y)) - y),
  };
}
export function gapEndpoints(walls: Wall[], tolerance = 100): Point[] {
  return walls
    .flatMap((w) => [w.a, w.b])
    .filter(
      (p, i, all) =>
        !all.some((q, j) => i !== j && distance(p, q) < 0.1) &&
        all.some((q, j) => i !== j && distance(p, q) <= tolerance),
    );
}
export function fixGaps(walls: Wall[], tolerance = 100): Wall[] {
  const ends = walls.flatMap((w) => [w.a, w.b]);
  return walls.map((w) => ({ ...w, a: fix(w.a), b: fix(w.b) }));
  function fix(p: Point) {
    const near = ends.filter((q) => distance(p, q) <= tolerance);
    return {
      x: Math.round(near.reduce((n, q) => n + q.x, 0) / near.length),
      y: Math.round(near.reduce((n, q) => n + q.y, 0) / near.length),
    };
  }
}
export function wallPairs(walls: Wall[]): { first: string; second: string; thickness: number }[] {
  const pairs: { first: string; second: string; thickness: number }[] = [];
  const used = new Set<string>();
  for (const a of walls) {
    if (used.has(a.id)) continue;
    for (const b of walls) {
      if (a.id === b.id || used.has(b.id)) continue;
      const da = { x: a.b.x - a.a.x, y: a.b.y - a.a.y },
        db = { x: b.b.x - b.a.x, y: b.b.y - b.a.y };
      const len = distance(a.a, a.b);
      if (!len || !distance(b.a, b.b)) continue;
      const parallel = Math.abs((da.x * db.y - da.y * db.x) / (len * distance(b.a, b.b))) < 0.015;
      const thick = distance(a.a, projectOnWall(a.a, b));
      const endpointMatch = Math.min(
        distance(a.a, b.a) + distance(a.b, b.b),
        distance(a.a, b.b) + distance(a.b, b.a),
      );
      if (parallel && thick >= 40 && thick <= 500 && endpointMatch < thick * 2.2 + 100) {
        pairs.push({ first: a.id, second: b.id, thickness: Math.round(thick) });
        used.add(a.id);
        used.add(b.id);
        break;
      }
    }
  }
  return pairs;
}
export function mergeWallPairs(walls: Wall[]): Wall[] {
  const pairs = wallPairs(walls);
  const removed = new Set(pairs.map((p) => p.second));
  return walls
    .filter((w) => !removed.has(w.id))
    .map((w) => {
      const pair = pairs.find((p) => p.first === w.id);
      if (!pair) return w;
      const b = walls.find((v) => v.id === pair.second);
      if (!b) return w;
      const same = distance(w.a, b.a) < distance(w.a, b.b);
      const a2 = same ? b.a : b.b,
        b2 = same ? b.b : b.a;
      return {
        ...w,
        a: { x: (w.a.x + a2.x) / 2, y: (w.a.y + a2.y) / 2 },
        b: { x: (w.b.x + b2.x) / 2, y: (w.b.y + b2.y) / 2 },
        thickness: pair.thickness,
      };
    });
}
