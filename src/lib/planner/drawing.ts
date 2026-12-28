import { tr } from "../i18n";
import type { Annotation, Layout, Placed, Point, Room, SheetEntity, Viewport, Wall } from "./model";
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

/* ---------- paper space ---------- */

/** Sheet sizes in mm, landscape. */
export const SHEETS = { A4: { w: 297, h: 210 }, A3: { w: 420, h: 297 }, A2: { w: 594, h: 420 }, A1: { w: 841, h: 594 }, A0: { w: 1189, h: 841 } } as const;
export const SHEET_MARGIN = 8, TITLE_BLOCK = 18;
export function sheetSize(layout: Pick<Layout, "paper" | "portrait">): { w: number; h: number } {
  const s = SHEETS[layout.paper];
  return layout.portrait ? { w: s.h, h: s.w } : { w: s.w, h: s.h };
}
/** Paper point (mm on the sheet) to the model point a viewport shows there. */
export function toModel(vp: Viewport, p: Point): Point {
  return { x: (p.x - vp.x - vp.w / 2) * vp.scale + vp.cx, y: (p.y - vp.y - vp.h / 2) * vp.scale + vp.cy };
}
export function toPaper(vp: Viewport, p: Point): Point {
  return { x: (p.x - vp.cx) / vp.scale + vp.x + vp.w / 2, y: (p.y - vp.cy) / vp.scale + vp.y + vp.h / 2 };
}
export function inViewport(vp: Viewport, p: Point): boolean {
  return p.x >= vp.x && p.x <= vp.x + vp.w && p.y >= vp.y && p.y <= vp.y + vp.h;
}
export type SectionBox = { id: string; x: number; w: number; z: number; h: number; cut: boolean };
/**
 * Vertical slice through a room where `axis` equals `pos`. Cabinets the slice passes through are `cut`; the ones
 * behind it, in the viewing direction, are seen in elevation. `x` runs left to right for the viewer.
 */
export function sectionCut(room: Room, items: Placed[], axis: "x" | "y", pos: number, flip: boolean): { width: number; boxes: SectionBox[] } {
  const b = bounds(room), min = axis === "x" ? b.y : b.x, max = min + (axis === "x" ? b.height : b.width);
  // Looking along +x the viewer's left is at the smallest y; looking along +y it is at the largest x.
  const mirror = axis === "x" ? flip : !flip;
  const boxes = items.filter((i) => i.roomId === room.id).flatMap((item): (SectionBox & { far: number })[] => {
    const fp = footprint(item), along = fp.map((p) => (axis === "x" ? p.x : p.y)), across = fp.map((p) => (axis === "x" ? p.y : p.x));
    const c0 = Math.min(...along), c1 = Math.max(...along), o0 = Math.min(...across), o1 = Math.max(...across);
    const cut = c0 <= pos && pos <= c1, behind = flip ? c1 < pos : c0 > pos;
    if (!cut && !behind) return [];
    return [{ id: item.id, x: mirror ? max - o1 : o0 - min, w: o1 - o0, z: item.z, h: item.h, cut, far: cut ? 0 : flip ? pos - c1 : c0 - pos }];
  }).sort((p, q) => q.far - p.far);
  return { width: max - min, boxes: boxes.map(({ far: _far, ...box }) => box) };
}
/** Centre and size (model mm) of everything a viewport can show. */
export function viewportExtent(room: Room, items: Placed[], vp: Pick<Viewport, "source" | "wallId" | "axis">): { cx: number; cy: number; w: number; h: number } {
  if (vp.source === "plan") { const b = bounds(room, items); return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, w: b.width, h: b.height }; }
  if (vp.source === "wall") { const wall = room.walls.find((w) => w.id === vp.wallId) ?? room.walls[0], L = wall ? distance(wall.a, wall.b) : 0; return { cx: L / 2, cy: -room.height / 2, w: L, h: room.height }; }
  if (vp.source === "section") { const b = bounds(room), w = vp.axis === "x" ? b.height : b.width; return { cx: w / 2, cy: -room.height / 2, w, h: room.height }; }
  return { cx: 0, cy: 0, w: 0, h: 0 };
}
/** Centres the model in the viewport at the largest standard scale that fits, leaving room for the dimension chains. */
export function fitViewport<T extends Viewport>(room: Room, items: Placed[], vp: T): T {
  if (vp.source === "table") return vp;
  const e = viewportExtent(room, items, vp), pad = vp.dims ? 44 : 8;
  return { ...vp, cx: e.cx, cy: e.cy, scale: pickScale(e.w, e.h, Math.max(10, vp.w - pad), Math.max(10, vp.h - pad)) };
}
const blankViewport = (roomId: string, source: Viewport["source"], box: { x: number; y: number; w: number; h: number }, title: string): Viewport => ({
  id: crypto.randomUUID(), ...box, source, roomId, wallId: null, axis: "x", pos: 0, flip: false, scale: 20, cx: 0, cy: 0, locked: false, border: false, dims: true, numbers: true, title, start: 0,
});
export const blankEntity = (kind: SheetEntity["kind"], pts: Point[]): SheetEntity => ({ id: crypto.randomUUID(), kind, vp: null, pts, text: "", size: 3, color: "#1a1a1a", weight: 0.25, dash: "solid", fill: "none", style: "", offset: 8, rot: 0, layer: "0", src: "" });
export const blankLayout = (roomId: string, name: string): Layout => ({ id: crypto.randomUUID(), roomId, name, paper: "A3", portrait: false, titleBlock: true, fields: { title: "", number: "", drawnBy: "", checkedBy: "", date: "" }, viewports: [], entities: [] });
/** Rows of the cabinet list that fit a table viewport of this height (mm). */
export const tableRows = (h: number) => Math.max(1, Math.floor((h - 8) / 6));
/** The starting set of sheets for a room: floor plan, one elevation per wall and the cabinet list. Earlier notes move along. */
export function standardLayouts(room: Room, items: Placed[], notes: Annotation[] = []): Layout[] {
  const P = SHEETS.A3, box = { x: SHEET_MARGIN + 2, y: SHEET_MARGIN + 4, w: P.w - 2 * SHEET_MARGIN - 4, h: P.h - 2 * SHEET_MARGIN - TITLE_BLOCK - 14 };
  const carry = (sheet: string, vp: Viewport): SheetEntity[] => notes.filter((n) => n.roomId === room.id && n.sheet === sheet).map((n) => ({
    ...blankEntity(n.kind, n.kind === "text" ? [n.a] : [n.a, n.b]), vp: vp.id, text: n.text, ...(n.kind === "dim" ? { style: "aligned", offset: -6 } : {}),
  }));
  const sheet = (name: string, key: string, vp: Viewport): Layout => ({ ...blankLayout(room.id, name), viewports: [fitViewport(room, items, vp)], entities: carry(key, vp) });
  const walls = room.walls.filter((w) => distance(w.a, w.b) > 1), count = items.filter((i) => i.roomId === room.id).length, rows = tableRows(box.h), pages = Math.max(1, Math.ceil(count / rows));
  return [
    sheet(tr("Floor plan"), "plan", blankViewport(room.id, "plan", box, tr("Floor plan"))),
    ...walls.map((wall, i) => sheet(tr`Elevation wall ${i + 1}`, `wall:${wall.id}`, { ...blankViewport(room.id, "wall", box, tr`Elevation wall ${i + 1}`), wallId: wall.id })),
    ...Array.from({ length: pages }, (_, i) => sheet(pages > 1 ? tr`Cabinet list ${i + 1}` : tr("Cabinet list"), `list:${i + 1}`, { ...blankViewport(room.id, "table", box, "Cabinet list"), start: i * rows })),
  ];
}
/** A copy of a sheet with fresh ids, its notes still attached to the copied viewports. */
export function copyLayout(layout: Layout, name: string): Layout {
  const ids = new Map(layout.viewports.map((v) => [v.id, crypto.randomUUID()]));
  return { ...layout, id: crypto.randomUUID(), name, viewports: layout.viewports.map((v) => ({ ...v, id: ids.get(v.id) ?? v.id })), entities: layout.entities.map((e) => ({ ...e, id: crypto.randomUUID(), vp: e.vp ? ids.get(e.vp) ?? null : null })) };
}
