import type { Point, Wall, Placed, Room } from "./model";
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const snapGrid = (v: number, grid = 50) => Math.round(v / grid) * grid;
export function itemAttachment(item: Placed, parent: Placed): NonNullable<Placed["attachedTo"]> {
  const angle = parent.rotation * Math.PI / 180, dx = item.x - parent.x, dy = item.y - parent.y;
  return {
    parentItemId: parent.id,
    offset: [dx * Math.cos(angle) + dy * Math.sin(angle), -dx * Math.sin(angle) + dy * Math.cos(angle), item.z - parent.z],
    rotationOffset: item.rotation - parent.rotation,
  };
}
export function canAttachItem(items: Placed[], itemId: string, parentItemId: string): boolean {
  const byId = new Map(items.map((item) => [item.id, item]));
  const visited = new Set<string>();
  let current = byId.get(parentItemId);
  while (current) {
    if (current.id === itemId || visited.has(current.id)) return false;
    visited.add(current.id);
    current = current.attachedTo ? byId.get(current.attachedTo.parentItemId) : undefined;
  }
  return true;
}
export function resolveItemAttachments(items: Placed[]): Placed[] {
  const byId = new Map(items.map((item) => [item.id, item])), resolved = new Map<string, Placed>(), resolving = new Set<string>();
  const detach = (item: Placed) => { const free = { ...item }; delete free.attachedTo; return free; };
  const resolve = (item: Placed): Placed => {
    const cached = resolved.get(item.id);
    if (cached) return cached;
    const link = item.attachedTo, source = link && byId.get(link.parentItemId);
    if (!link || !source || source.id === item.id || resolving.has(source.id) || resolving.has(item.id)) {
      const free = link && (!source || source.id === item.id || resolving.has(source.id) || resolving.has(item.id)) ? detach(item) : item;
      resolved.set(item.id, free);
      return free;
    }
    resolving.add(item.id);
    const parent = resolve(source);
    resolving.delete(item.id);
    const angle = parent.rotation * Math.PI / 180, [offsetX, offsetY, offsetZ] = link.offset;
    const positioned = {
      ...item,
      x: parent.x + offsetX * Math.cos(angle) - offsetY * Math.sin(angle),
      y: parent.y + offsetX * Math.sin(angle) + offsetY * Math.cos(angle),
      z: Math.max(0, parent.z + offsetZ),
      rotation: parent.rotation + link.rotationOffset,
    };
    resolved.set(item.id, positioned);
    return positioned;
  };
  return items.map(resolve);
}
export function syncItemAttachments(previous: Placed[], next: Placed[]): Placed[] {
  const previousById = new Map(previous.map((item) => [item.id, item])), positioned = resolveItemAttachments(next), positionedById = new Map(positioned.map((item) => [item.id, item]));
  const synced = next.map((item) => {
    const prior = previousById.get(item.id), link = item.attachedTo;
    if (!prior?.attachedTo || !link || prior.attachedTo.parentItemId !== link.parentItemId) return item;
    const moved = item.x !== prior.x || item.y !== prior.y || item.z !== prior.z || item.rotation !== prior.rotation;
    if (!moved) return item;
    const parent = positionedById.get(link.parentItemId);
    return parent ? { ...item, attachedTo: itemAttachment(item, parent) } : item;
  });
  return resolveItemAttachments(synced);
}
export function alignItemAnchor(item: Placed, grabPoint: [number, number, number], targetPoint: [number, number, number]): Placed {
  const angle = item.rotation * Math.PI / 180, dx = grabPoint[0] * 1000 - item.x, dy = grabPoint[2] * 1000 - item.y;
  const localX = dx * Math.cos(angle) + dy * Math.sin(angle), localZ = -dx * Math.sin(angle) + dy * Math.cos(angle), localY = grabPoint[1] * 1000 - item.z;
  const next = { ...item };
  delete next.attachedTo;
  return {
    ...next,
    x: Math.round(targetPoint[0] * 1000 - (localX * Math.cos(angle) - localZ * Math.sin(angle))),
    y: Math.round(targetPoint[2] * 1000 - (localX * Math.sin(angle) + localZ * Math.cos(angle))),
    z: Math.max(0, Math.round(targetPoint[1] * 1000 - localY)),
  };
}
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
/** An item's own point for a place in the room: millimetres along its width, up, and along its depth. */
export function itemLocalPoint(item: Pick<Placed, "x" | "y" | "z" | "rotation">, world: { x: number; y: number; z: number }): [number, number, number] {
  const a = item.rotation * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = world.x - item.x, dy = world.y - item.y;
  return [dx * c + dy * s, world.z - item.z, -dx * s + dy * c];
}
/** Hang an item by one of its own points: that point lands on `target` with the item turned to `rotation`. */
export function hangItem(item: Placed, local: [number, number, number], target: { x: number; y: number; z: number }, rotation: number): Placed {
  const a = rotation * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), next = { ...item };
  delete next.attachedTo;
  return { ...next, rotation: normalizeAngle(rotation), x: Math.round(target.x - (local[0] * c - local[2] * s)), y: Math.round(target.y - (local[0] * s + local[2] * c)), z: Math.max(0, Math.round(target.z - local[1])) };
}
/** True for a line that runs neither along nor square to the room axes. */
export function isSkew(degrees: number): boolean { const r = ((degrees % 90) + 90) % 90; return r > 0.5 && r < 89.5; }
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
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
const range = (points: Point[], axis: Point, origin: Point): [number, number] => {
  const values = points.map((p) => (p.x - origin.x) * axis.x + (p.y - origin.y) * axis.y);
  return [Math.min(...values), Math.max(...values)];
};
export const normalizeAngle = (deg: number) => { const a = ((deg % 360) + 360) % 360; return Math.abs(a - Math.round(a)) < 0.01 ? Math.round(a) % 360 : a; };
export function itemCenter(i: Pick<Placed, "x" | "y" | "w" | "d" | "rotation">): Point {
  const a = (i.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: i.x + (i.w / 2) * c - (i.d / 2) * s, y: i.y + (i.w / 2) * s + (i.d / 2) * c };
}
/** Turn an item around its own centre, so it stays where the user sees it. */
export function rotateAboutCenter<T extends Pick<Placed, "x" | "y" | "w" | "d" | "rotation">>(i: T, deg: number): T {
  const center = itemCenter(i), rotation = normalizeAngle(i.rotation + deg);
  const a = (rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { ...i, rotation, x: Math.round(center.x - (i.w / 2) * c + (i.d / 2) * s), y: Math.round(center.y - (i.w / 2) * s - (i.d / 2) * c) };
}
/**
 * Snap a dragged cabinet: back against the nearest wall face (turning to face the room),
 * ends against room corners and neighbouring cabinets, never overlapping a neighbour.
 * Away from walls it keeps its angle and lines up with nearby cabinets.
 */
export function snapPlacement(item: Placed, room: Room, others: Placed[], tolerance = 120): Placed {
  const center = itemCenter(item);
  const near = others.filter((o) => o.id !== item.id && o.roomId === item.roomId);
  const stacked = (o: Placed) => o.z < item.z + item.h && item.z < o.z + o.h;
  let best: { u: Point; n: Point; start: Point; length: number; half: number; score: number } | null = null;
  for (const w of room.walls) {
    const length = distance(w.a, w.b);
    if (length < 1) continue;
    const dir = { x: (w.b.x - w.a.x) / length, y: (w.b.y - w.a.y) / length };
    const along = (center.x - w.a.x) * dir.x + (center.y - w.a.y) * dir.y;
    if (along < -tolerance || along > length + tolerance) continue;
    const side = (center.x - w.a.x) * -dir.y + (center.y - w.a.y) * dir.x;
    const u = side >= 0 ? dir : { x: -dir.x, y: -dir.y };
    const gap = Math.abs(side) - w.thickness / 2 - item.d / 2;
    if (gap > tolerance) continue;
    const same = Math.abs(normalizeAngle((Math.atan2(u.y, u.x) * 180) / Math.PI) - normalizeAngle(item.rotation)) < 1;
    const score = Math.abs(gap) - (same ? tolerance / 2 : 0);
    if (!best || score < best.score) best = { u, n: { x: -u.y, y: u.x }, start: side >= 0 ? w.a : w.b, length, half: w.thickness / 2, score };
  }
  const u = best?.u ?? { x: Math.cos((item.rotation * Math.PI) / 180), y: Math.sin((item.rotation * Math.PI) / 180) };
  const n = best?.n ?? { x: -u.y, y: u.x };
  const origin = best?.start ?? { x: 0, y: 0 };
  let t: number, back: number;
  if (best) {
    t = (center.x - origin.x) * u.x + (center.y - origin.y) * u.y - item.w / 2;
    back = best.half;
    const min = best.half, max = best.length - best.half - item.w;
    if (max >= min) t = Math.abs(t - min) < tolerance || t < min ? min : Math.abs(t - max) < tolerance || t > max ? max : t;
  } else {
    const x = snapGrid(item.x, 10), y = snapGrid(item.y, 10);
    t = x * u.x + y * u.y; back = x * n.x + y * n.y;
  }
  const boxes = near.map((o) => ({ o, t: range(footprint(o), u, origin), b: range(footprint(o), n, origin) }));
  if (!best) {
    // Free-standing: line the back or the front up with a neighbour first.
    let d = tolerance;
    for (const box of boxes) {
      if (overlap(t - tolerance, t + item.w + tolerance, box.t[0], box.t[1]) <= 0) continue;
      for (const value of [box.b[0], box.b[1] - item.d, ...(stacked(box.o) ? [box.b[1], box.b[0] - item.d] : [])])
        if (Math.abs(value - back) < d) { d = Math.abs(value - back); back = value; }
    }
  }
  let d = tolerance, snapped = t;
  for (const box of boxes) {
    if (overlap(back, back + item.d, box.b[0], box.b[1]) <= 1) continue;
    const candidates = stacked(box.o) ? [box.t[1], box.t[0] - item.w] : [box.t[0], box.t[1] - item.w];
    for (const value of candidates) if (Math.abs(value - t) < d) { d = Math.abs(value - t); snapped = value; }
  }
  t = snapped;
  for (const box of boxes) {
    // Push out of a neighbour it would still overlap.
    if (!stacked(box.o) || overlap(back, back + item.d, box.b[0], box.b[1]) <= 1 || overlap(t, t + item.w, box.t[0], box.t[1]) <= 1) continue;
    t = t + item.w / 2 < (box.t[0] + box.t[1]) / 2 ? box.t[0] - item.w : box.t[1];
  }
  return {
    ...item,
    x: Math.round(origin.x + u.x * t + n.x * back),
    y: Math.round(origin.y + u.y * t + n.y * back),
    rotation: best ? normalizeAngle((Math.atan2(u.y, u.x) * 180) / Math.PI) : item.rotation,
  };
}
/** Height (mm) of the highest cabinet or countertop under a point, or the floor. */
export function surfaceHeight(p: Point, items: Placed[], roomId: string): number {
  let top = 0;
  for (const i of items) {
    if (i.roomId !== roomId) continue;
    const a = (i.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const lx = (p.x - i.x) * c + (p.y - i.y) * s, ly = -(p.x - i.x) * s + (p.y - i.y) * c;
    if (lx >= 0 && lx <= i.w && ly >= 0 && ly <= i.d) top = Math.max(top, i.z + i.h);
  }
  return top;
}
export type Edge = "left" | "right" | "front" | "back";
/** Move one edge of an item by delta mm (positive grows), keeping the opposite edge in place. */
export function resizeEdge<T extends Pick<Placed, "x" | "y" | "w" | "d" | "rotation">>(i: T, edge: Edge, delta: number, min = 50): T {
  const a = (i.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  if (edge === "right") return { ...i, w: Math.max(min, Math.round(i.w + delta)) };
  if (edge === "front") return { ...i, d: Math.max(min, Math.round(i.d + delta)) };
  if (edge === "left") { const w = Math.max(min, Math.round(i.w + delta)), g = w - i.w; return { ...i, w, x: Math.round(i.x - g * c), y: Math.round(i.y - g * s) }; }
  const d = Math.max(min, Math.round(i.d + delta)), g = d - i.d;
  return { ...i, d, x: Math.round(i.x + g * s), y: Math.round(i.y - g * c) };
}
/** Distance (mm) from a point, along a direction, to the nearest wall face; null when no wall is ahead. */
export function wallDistance(p: Point, dir: Point, room: Room): number | null {
  let best: number | null = null;
  for (const w of room.walls) {
    const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y, den = dir.x * ey - dir.y * ex, length = Math.hypot(ex, ey);
    if (Math.abs(den) < 1e-9 || length < 1) continue;
    const t = ((w.a.x - p.x) * ey - (w.a.y - p.y) * ex) / den, s = ((w.a.x - p.x) * dir.y - (w.a.y - p.y) * dir.x) / den;
    if (s < 0 || s > 1 || t <= 0) continue;
    const face = t - ((w.thickness / 2) * length) / Math.abs(den);
    if (face > -w.thickness && (best === null || face < best)) best = face;
  }
  return best;
}
/** Gap (mm) between one edge of an item and the wall it faces. */
export function edgeGap(i: Pick<Placed, "x" | "y" | "w" | "d" | "rotation">, edge: Edge, room: Room): number | null {
  const a = (i.rotation * Math.PI) / 180, u = { x: Math.cos(a), y: Math.sin(a) }, n = { x: -u.y, y: u.x };
  const at = (lx: number, ly: number) => ({ x: i.x + u.x * lx + n.x * ly, y: i.y + u.y * lx + n.y * ly });
  if (edge === "left") return wallDistance(at(0, i.d / 2), { x: -u.x, y: -u.y }, room);
  if (edge === "right") return wallDistance(at(i.w, i.d / 2), u, room);
  if (edge === "front") return wallDistance(at(i.w / 2, i.d), n, room);
  return wallDistance(at(i.w / 2, 0), { x: -n.x, y: -n.y }, room);
}
const fit = (v: number, min: number, max: number, step: number) => Math.max(min, Math.min(max, Math.round(v / Math.max(1, step)) * Math.max(1, step)));
/**
 * Resize a placed item by dragging one edge: cabinets follow their own size limits and steps,
 * countertops move freely in 10 mm steps and stop exactly at a wall that is within reach.
 */
export function resizePlaced(item: Placed, edge: Edge, delta: number, room?: Room): Placed {
  const s = item.snapshot, worktop = s.mount === "worktop", across = edge === "left" || edge === "right";
  const size = across ? item.w : item.d;
  const min = worktop ? 50 : across ? s.width_min : s.depth_min, max = across ? s.width_max : s.depth_max;
  let target = fit(size + delta, Math.min(min, max), Math.max(max, min), worktop ? 10 : across ? s.width_step : s.depth_step);
  if (worktop && room) {
    const gap = edgeGap(item, edge, room);
    if (gap !== null && Math.abs(size + gap - target) < 60) target = Math.max(50, Math.round(size + gap));
  }
  return resizeEdge(item, edge, target - size);
}
/**
 * Where a newly added cabinet goes without dragging: beside (or above/below) the selected cabinet,
 * otherwise the first free place along a wall, back against the wall face.
 */
export function autoPlace(item: Placed, room: Room, others: Placed[], anchor?: Placed): Placed {
  const near = others.filter((o) => o.roomId === item.roomId);
  const free = (c: Placed) => !near.some((o) => collides(c, o));
  if (anchor) {
    const a = (anchor.rotation * Math.PI) / 180, u = { x: Math.cos(a), y: Math.sin(a) };
    const stacked = anchor.z < item.z + item.h && item.z < anchor.z + anchor.h;
    for (const offset of stacked ? [anchor.w, -item.w] : [0, anchor.w, -item.w]) {
      const c = { ...item, rotation: anchor.rotation, x: Math.round(anchor.x + u.x * offset), y: Math.round(anchor.y + u.y * offset) };
      if (free(c)) return c;
    }
  }
  const ends = room.walls.flatMap((w) => [w.a, w.b]);
  const mid = { x: ends.reduce((n, p) => n + p.x, 0) / Math.max(1, ends.length), y: ends.reduce((n, p) => n + p.y, 0) / Math.max(1, ends.length) };
  for (const w of room.walls) {
    const length = distance(w.a, w.b);
    if (length < item.w + w.thickness) continue;
    const dir = { x: (w.b.x - w.a.x) / length, y: (w.b.y - w.a.y) / length };
    const inside = (mid.x - w.a.x) * -dir.y + (mid.y - w.a.y) * dir.x >= 0;
    const u = inside ? dir : { x: -dir.x, y: -dir.y }, n = { x: -u.y, y: u.x }, start = inside ? w.a : w.b, half = w.thickness / 2;
    for (let t = half; t + item.w <= length - half; t += 50) {
      const c = { ...item, rotation: normalizeAngle((Math.atan2(u.y, u.x) * 180) / Math.PI), x: Math.round(start.x + u.x * t + n.x * half), y: Math.round(start.y + u.y * t + n.y * half) };
      if (free(c)) return c;
    }
  }
  return snapPlacement(item, room, others);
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
