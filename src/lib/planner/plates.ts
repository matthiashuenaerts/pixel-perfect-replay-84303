import { arc3, offsetPolyline } from "./draft";
import type { Point } from "./model";
export type PlatePath = { start: Point; end: Point; via?: Point | null };
/** A three-point arc follows a rounded front; straight paths need only two points. */
export function platePath({ start, end, via }: PlatePath): Point[] {
  if (Math.hypot(end.x - start.x, end.y - start.y) < 1) return [];
  if (!via) return [start, end];
  const area = (via.x - start.x) * (end.y - start.y) - (via.y - start.y) * (end.x - start.x);
  return Math.abs(area) < 1 ? [] : arc3(start, via, end);
}
/** Signed depth selects the side of the path. The polygon is shared by plan and 3D. */
export function plateOutline(path: Point[], depth: number): Point[] {
  const a = path[0], b = path[1];
  if (!a || !b || !Number.isFinite(depth) || Math.abs(depth) < 1) return [];
  const side = { x: a.x - (b.y - a.y) * Math.sign(depth), y: a.y + (b.x - a.x) * Math.sign(depth) };
  const offset = offsetPolyline(path, Math.abs(depth), side);
  return [...path, ...offset.reverse()];
}
