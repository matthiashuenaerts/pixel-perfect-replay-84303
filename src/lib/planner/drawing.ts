import type { Placed, Point, Room, Wall } from "./model";
import { bounds, distance, footprint, itemCenter } from "./geometry";

/** Paper sizes in mm, landscape. */
export const PAPERS = { A4: { w: 297, h: 210 }, A3: { w: 420, h: 297 } } as const;
export type Paper = keyof typeof PAPERS;
export const SCALES = [5, 10, 20, 25, 50, 75, 100, 200];
/** Largest standard scale (1:n) at which a model of this size (mm) fits the paper area (mm). */
export function pickScale(width: number, height: number, areaW: number, areaH: number): number {
  return SCALES.find((n) => width / n <= areaW && height / n <= areaH) ?? 200;
}
export type WallItem = { item: Placed; u0: number; u1: number };
/** Cabinets standing along a wall, with their extent along it (mm from the wall's first end), left to right. */
export function wallItems(room: Room, items: Placed[], wall: Wall): WallItem[] {
  const length = distance(wall.a, wall.b);
  if (!length) return [];
  const dx = (wall.b.x - wall.a.x) / length, dy = (wall.b.y - wall.a.y) / length;
  return items.filter((i) => i.roomId === room.id).flatMap((item) => {
    const a = (item.rotation * Math.PI) / 180;
    if (Math.abs(Math.cos(a) * dy - Math.sin(a) * dx) > 0.1) return [];
    const c = itemCenter(item);
    if (Math.abs((c.x - wall.a.x) * -dy + (c.y - wall.a.y) * dx) > item.d / 2 + wall.thickness / 2 + 150) return [];
    const us = footprint(item).map((p) => (p.x - wall.a.x) * dx + (p.y - wall.a.y) * dy);
    const u0 = Math.max(0, Math.min(...us)), u1 = Math.min(length, Math.max(...us));
    return u1 - u0 > 1 ? [{ item, u0, u1 }] : [];
  }).sort((p, q) => p.u0 - q.u0);
}
/** Unit vector pointing from the wall away from the middle of the room. */
export function outward(room: Room, wall: Wall): Point {
  const b = bounds(room), length = distance(wall.a, wall.b) || 1;
  const nx = -(wall.b.y - wall.a.y) / length, ny = (wall.b.x - wall.a.x) / length;
  const side = ((wall.a.x + wall.b.x) / 2 - (b.x + b.width / 2)) * nx + ((wall.a.y + wall.b.y) / 2 - (b.y + b.height / 2)) * ny;
  return side >= 0 ? { x: nx, y: ny } : { x: -nx, y: -ny };
}
/** True when the wall runs right-to-left for someone standing in the room and looking at it. */
export function viewFlip(room: Room, wall: Wall): boolean {
  const o = outward(room, wall);
  return (wall.b.x - wall.a.x) * -o.y + (wall.b.y - wall.a.y) * o.x < 0;
}
/** Break points of a dimension chain: both ends plus every edge in between, without near-duplicates. */
export function chain(length: number, spans: { u0: number; u1: number }[]): number[] {
  const all = [0, length, ...spans.flatMap((s) => [s.u0, s.u1])].filter((v) => v >= 0 && v <= length).sort((a, b) => a - b);
  return all.reduce<number[]>((kept, v) => (kept.length && v - (kept[kept.length - 1] ?? 0) < 5 ? kept : [...kept, v]), []);
}
/** Position numbers for the cabinets of a room, shared by the plan, the elevations and the parts list. */
export function numbered(items: Placed[], roomId: string): Map<string, number> {
  const sorted = items.filter((i) => i.roomId === roomId).sort((p, q) => p.run.localeCompare(q.run) || p.z - q.z || p.x - q.x || p.y - q.y);
  return new Map(sorted.map((i, n) => [i.id, n + 1]));
}
export type WallOpening = { id: string; kind: string; u0: number; u1: number; sill: number; height: number };
/** Doors, windows and openings that sit in a wall, with their extent along it (mm from the wall's first end). */
export function wallOpenings(room: Room, wall: Wall): WallOpening[] {
  const length = distance(wall.a, wall.b);
  if (!length) return [];
  const dx = (wall.b.x - wall.a.x) / length, dy = (wall.b.y - wall.a.y) / length;
  return room.features.filter((f) => ["door", "window", "opening"].includes(f.kind)).flatMap((f) => {
    const u = (f.x - wall.a.x) * dx + (f.y - wall.a.y) * dy;
    const off = Math.abs((f.x - wall.a.x) * -dy + (f.y - wall.a.y) * dx);
    if (u < -1 || u > length + 1 || off > Math.max(250, wall.thickness)) return [];
    const u0 = Math.max(0, u), u1 = Math.min(length, u0 + f.width);
    return u1 - u0 > 1 ? [{ id: f.id, kind: f.kind, u0, u1, sill: f.sill, height: Math.min(wall.height - f.sill, f.height) }] : [];
  }).sort((p, q) => p.u0 - q.u0);
}
/** Break points of the vertical dimension chain of an elevation: floor, ceiling and every cabinet bottom and top. */
export function heightChain(height: number, items: Pick<Placed, "z" | "h">[]): number[] {
  return chain(height, items.map((i) => ({ u0: i.z, u1: i.z + i.h })));
}
