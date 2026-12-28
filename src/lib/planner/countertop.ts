import type { Item } from "@/lib/library";
import { placeItem, type Placed, type Scene } from "./model";
import { footprint, itemCenter, normalizeAngle, surfaceHeight } from "./geometry";

export type Surface = { x: number; y: number; w: number; d: number; z: number; rotation: number; run: string; modelId: string | null };
export type CountertopOptions = { overhang?: number; maxLength?: number };

const axes = (rotation: number) => { const a = (rotation * Math.PI) / 180; return { u: { x: Math.cos(a), y: Math.sin(a) }, n: { x: -Math.sin(a), y: Math.cos(a) } }; };
const span = (points: { x: number; y: number }[], axis: { x: number; y: number }): [number, number] => { const v = points.map((p) => p.x * axis.x + p.y * axis.y); return [Math.min(...v), Math.max(...v)]; };

/** True for a floor-standing cabinet that carries a countertop. */
export const carriesCountertop = (i: Placed) => i.snapshot.mount === "floor" && i.z === 0 && i.h >= 500 && i.h <= 1100;

/**
 * Find the surfaces a countertop can sit on: rows of base cabinets that share an angle,
 * a back line and a top height. Rows meeting in a corner are joined (L and U shapes):
 * one row runs through the corner and the other butts against its front edge.
 * Cabinets already under a countertop are left out.
 */
export function detectCountertops(items: Placed[], roomId: string, options: CountertopOptions = {}): Surface[] {
  const overhang = options.overhang ?? 20;
  const tops = items.filter((i) => i.roomId === roomId && i.snapshot.mount === "worktop");
  const bases = items.filter((i) => i.roomId === roomId && carriesCountertop(i) && surfaceHeight(itemCenter(i), tops, roomId) < i.h);
  const rows = new Map<string, Placed[]>();
  for (const i of bases) {
    const { n } = axes(i.rotation);
    const key = `${Math.round(normalizeAngle(i.rotation))}:${i.h}:${Math.round((i.x * n.x + i.y * n.y) / 40)}`;
    rows.set(key, [...(rows.get(key) ?? []), i]);
  }
  const surfaces: Surface[] = [];
  for (const row of rows.values()) {
    const first = row[0];
    if (!first) continue;
    const { u, n } = axes(first.rotation);
    const sorted = [...row].sort((a, b) => a.x * u.x + a.y * u.y - (b.x * u.x + b.y * u.y));
    let group: Placed[] = [];
    const flush = () => {
      const begin = group[0];
      if (!begin) return;
      const start = begin.x * u.x + begin.y * u.y, end = Math.max(...group.map((i) => i.x * u.x + i.y * u.y + i.w));
      const back = Math.min(...group.map((i) => i.x * n.x + i.y * n.y));
      surfaces.push({ x: u.x * start + n.x * back, y: u.y * start + n.y * back, w: end - start, d: Math.max(...group.map((i) => i.d)) + overhang, z: begin.h, rotation: normalizeAngle(begin.rotation), run: begin.run, modelId: begin.modelId ?? null });
      group = [];
    };
    for (const i of sorted) {
      const last = group[group.length - 1];
      if (last && i.x * u.x + i.y * u.y - (last.x * u.x + last.y * u.y + last.w) > 60) flush();
      group.push(i);
    }
    flush();
  }
  // Corners: extend through an empty corner, or butt against a row that already covers it.
  for (const s of surfaces) {
    const { u, n } = axes(s.rotation);
    for (const end of ["right", "left"] as const) {
      for (const other of surfaces) {
        if (other === s || other.z !== s.z || Math.abs(normalizeAngle(other.rotation - s.rotation) % 180) < 1) continue;
        const st = span(footprint(s), u), sn = span(footprint(s), n), ot = span(footprint(other), u), on = span(footprint(other), n);
        const gap = end === "right" ? ot[0] - st[1] : st[0] - ot[1];
        const crossing = Math.min(sn[1], on[1]) - Math.max(sn[0], on[0]) > 1;
        let grow = 0;
        if (crossing && gap > 0 && gap <= 100) grow = gap;
        else if (!crossing && on[0] - sn[1] >= -5 && on[0] - sn[1] <= 100 && gap >= -60 - (ot[1] - ot[0]) && gap <= 100) grow = end === "right" ? ot[1] - st[1] : st[0] - ot[0];
        if (grow <= 0) continue;
        s.w += grow;
        if (end === "left") { s.x -= u.x * grow; s.y -= u.y * grow; }
      }
    }
  }
  const max = options.maxLength ?? Infinity, result: Surface[] = [];
  for (const s of surfaces) {
    const { u } = axes(s.rotation), parts = Math.max(1, Math.ceil(s.w / max)), length = s.w / parts;
    for (let p = 0; p < parts; p++) result.push({ ...s, x: Math.round(s.x + u.x * length * p), y: Math.round(s.y + u.y * length * p), w: Math.round(length), d: Math.round(s.d) });
  }
  return result;
}

/** Countertop sections ready to place: one library worktop per detected surface, at the cabinets' top height. */
export function countertopItems(scene: Scene, roomId: string, source: Item, options: CountertopOptions & { thickness?: number } = {}): Placed[] {
  return detectCountertops(scene.items, roomId, { maxLength: source.width_max, ...options }).map((s) => ({
    ...placeItem(source, roomId, s.x, s.y), w: s.w, d: s.d, h: Math.max(1, Math.round(options.thickness ?? source.height_mm)), z: s.z, rotation: s.rotation, run: s.run, modelId: s.modelId ?? scene.defaultModelId,
  }));
}
