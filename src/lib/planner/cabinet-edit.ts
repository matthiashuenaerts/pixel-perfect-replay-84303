import { OWN_ROLES, nid, plinthOf, type Built, type CabinetConfig, type Mount, type Mover, type Part } from "./cabinet";

/**
 * Editing single parts of a cabinet from the 3D view. Every edit returns a new configuration:
 * shelves and dividers move in the configuration itself (so supports and connections follow),
 * own loose parts are edited directly, and everything else gets a per-part override.
 */
export type V3 = [number, number, number];
export type PartPatch = { pos?: V3; size?: V3; ry?: number; color?: string };
type Dims = { w: number; h: number; d: number };
const r1 = (n: number) => Math.round(n * 10) / 10, v3 = (v: V3): V3 => [r1(v[0]), r1(v[1]), r1(v[2])];
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Every drawn part, including those on doors and drawers. */
export function flatParts(b: Built): Part[] {
  const out = [...b.parts], walk = (ms: Mover[]) => ms.forEach((m) => { out.push(...m.parts); walk(m.children); });
  walk(b.movers);
  return out;
}
/** Id of the door or drawer that carries this part, if any. */
export function moverOf(b: Built, partId: string): string | null {
  const has = (m: Mover): boolean => m.parts.some((p) => p.id === partId) || m.children.some(has);
  return b.movers.find(has)?.id ?? null;
}
export function interiorBase(c: CabinetConfig, dims: Dims, mount: Mount) {
  const pl = Math.min(plinthOf(c, mount), dims.h / 3), k = c.construction;
  return { bottomY: pl + (k.bottomPanel ? k.bottom : 0), topY: dims.h - (k.topPanel === "none" ? 0 : k.top), x0: k.side, x1: dims.w - k.side, z0: k.backPanel ? k.back : 0 };
}

export function editPart(c: CabinetConfig, part: Part, patch: PartPatch, dims: Dims, mount: Mount): CabinetConfig {
  const id = part.id, prev = c.partOverrides[id], base = interiorBase(c, dims, mount);
  const colour = patch.color ? { partOverrides: { ...c.partOverrides, [id]: { ...prev, color: patch.color } } } : {};
  if (id.startsWith("own-")) return {
    ...c, ...colour,
    extraParts: c.extraParts.map((e) => (`own-${e.id}` === id ? { ...e, ...(patch.pos ? { pos: v3(patch.pos) } : {}), ...(patch.size ? { size: v3(patch.size).map((n) => clamp(n, 1, 4000)) as V3 } : {}), ...(patch.ry !== undefined ? { ry: patch.ry } : {}) } : e)),
  };
  const pos = patch.pos, only = (axis: number) => !!pos && !patch.size && patch.ry === undefined && !patch.color && !prev?.pos && [0, 1, 2].every((j) => j === axis || Math.abs((pos[j] ?? 0) - (part.pos[j] ?? 0)) < 0.05);
  if (pos && id.startsWith("shelf-") && only(1)) {
    const sid = id.slice(6);
    if (c.interior.shelves.some((s) => s.id === sid)) return { ...c, interior: { ...c.interior, shelves: c.interior.shelves.map((s) => (s.id === sid ? { ...s, y: clamp(r1(pos[1] - part.size[1] / 2 - base.bottomY), 0, 3000) } : s)) } };
  }
  if (pos && id.startsWith("div-") && only(0)) {
    const vid = id.slice(4);
    if (c.interior.dividers.some((v) => v.id === vid)) return { ...c, interior: { ...c.interior, dividers: c.interior.dividers.map((v) => (v.id === vid ? { ...v, x: clamp(r1(pos[0] - base.x0), 0, 3000) } : v)) } };
  }
  return { ...c, partOverrides: { ...c.partOverrides, [id]: { ...prev, ...(pos ? { pos: v3(pos) } : {}), ...(patch.size ? { size: v3(patch.size).map((n) => Math.max(0.5, n)) as V3 } : {}), ...(patch.ry !== undefined ? { ry: patch.ry } : {}), ...(patch.color ? { color: patch.color } : {}) } } };
}
/** Removes an own part, shelf or divider; any other part is hidden instead so it can be shown again. */
export function removePart(c: CabinetConfig, id: string): CabinetConfig {
  const { [id]: gone, ...rest } = c.partOverrides;
  if (id.startsWith("own-")) return { ...c, partOverrides: rest, extraParts: c.extraParts.filter((e) => `own-${e.id}` !== id) };
  if (id.startsWith("shelf-") && c.interior.shelves.some((s) => s.id === id.slice(6))) return { ...c, partOverrides: rest, interior: { ...c.interior, shelves: c.interior.shelves.filter((s) => s.id !== id.slice(6)) } };
  if (id.startsWith("div-") && c.interior.dividers.some((v) => v.id === id.slice(4))) return { ...c, partOverrides: rest, interior: { ...c.interior, dividers: c.interior.dividers.filter((v) => v.id !== id.slice(4)) } };
  return { ...c, partOverrides: { ...c.partOverrides, [id]: { ...gone, hidden: true } } };
}
export function showPart(c: CabinetConfig, id: string): CabinetConfig {
  const prev = c.partOverrides[id]; if (!prev) return c;
  const { hidden, ...kept } = prev, { [id]: _, ...rest } = c.partOverrides; void hidden; void _;
  return { ...c, partOverrides: Object.keys(kept).length ? { ...rest, [id]: kept } : rest };
}
/** Back to the generated position, size and colour. */
export function resetPart(c: CabinetConfig, id: string): CabinetConfig {
  const { [id]: _, ...rest } = c.partOverrides; void _;
  return { ...c, partOverrides: rest };
}
export const hiddenParts = (c: CabinetConfig) => Object.entries(c.partOverrides).filter(([, o]) => o.hidden).map(([id]) => id);

export function addOwnPart(c: CabinetConfig, part: { name: string; role: keyof typeof OWN_ROLES; size: V3; pos: V3; ry?: number }): { config: CabinetConfig; id: string } | null {
  if (c.extraParts.length >= 40) return null;
  const id = nid();
  return { id: `own-${id}`, config: { ...c, extraParts: [...c.extraParts, { id, name: part.name.slice(0, 60), role: part.role, size: v3(part.size).map((n) => clamp(n, 1, 4000)) as V3, pos: v3(part.pos), ry: part.ry ?? 0 }] } };
}
/** A loose copy of a panel, shifted so it does not hide the original. */
export function copyPart(c: CabinetConfig, part: Part, shift: V3 = [0, 0, 40]): { config: CabinetConfig; id: string } | null {
  if (part.shape !== "box") return null;
  const role = part.role in OWN_ROLES ? (part.role as keyof typeof OWN_ROLES) : "interior";
  return addOwnPart(c, { name: `${part.name} (kopie)`, role, size: part.size, pos: [part.pos[0] + shift[0], part.pos[1] + shift[1], part.pos[2] + shift[2]], ...(part.ry ? { ry: part.ry } : {}) });
}
export function addShelf(c: CabinetConfig, worldY: number, dims: Dims, mount: Mount): CabinetConfig | null {
  if (c.interior.shelves.length >= 30) return null;
  const b = interiorBase(c, dims, mount), y = clamp(Math.round(worldY - b.bottomY - c.construction.shelf / 2), 0, Math.max(0, b.topY - b.bottomY - c.construction.shelf));
  return { ...c, interior: { ...c.interior, shelves: [...c.interior.shelves, { id: nid(), y, inset: 0, fixed: false, glass: false }] } };
}
export function addDivider(c: CabinetConfig, worldX: number, dims: Dims, mount: Mount): CabinetConfig | null {
  if (c.interior.dividers.length >= 10) return null;
  const b = interiorBase(c, dims, mount), x = clamp(Math.round(worldX - b.x0), c.construction.side, Math.max(c.construction.side, b.x1 - b.x0 - c.construction.side));
  return { ...c, interior: { ...c.interior, dividers: [...c.interior.dividers, { id: nid(), x }] } };
}

const straight = (p: Part) => p.shape === "box" && !p.ry && !p.id.startsWith("cx-");
/** Pulls a moved panel against the faces of nearby panels (per moved axis, within `threshold` mm). */
export function snapFaces(part: { id: string; size: V3 }, pos: V3, others: Part[], moved: [boolean, boolean, boolean], threshold = 8): V3 {
  const out: V3 = [...pos];
  for (const i of [0, 1, 2] as const) {
    if (!moved[i]) continue;
    const lo = pos[i] - part.size[i] / 2, hi = pos[i] + part.size[i] / 2; let best = threshold + 1;
    for (const o of others) {
      if (o.id === part.id || !straight(o)) continue;
      const near = ([0, 1, 2] as const).every((j) => j === i || Math.abs(pos[j] - o.pos[j]) <= (part.size[j] + o.size[j]) / 2 + threshold);
      if (!near) continue;
      for (const face of [o.pos[i] - o.size[i] / 2, o.pos[i] + o.size[i] / 2]) for (const delta of [face - lo, face - hi]) if (Math.abs(delta) < Math.abs(best)) best = delta;
    }
    if (Math.abs(best) <= threshold) out[i] = r1(pos[i] + best);
  }
  return out;
}
export const ALIGNS = { left: "Tegen links", right: "Tegen rechts", bottom: "Tegen onder", top: "Tegen boven", back: "Tegen achter", front: "Tegen voor", cx: "Midden breedte", cy: "Midden hoogte", cz: "Midden diepte" } as const;
/** Puts a part against a side of the cabinet's outer box, or in its middle. */
export function alignPart(part: { size: V3; pos: V3 }, dims: Dims, to: keyof typeof ALIGNS): V3 {
  const [x, y, z] = part.pos, [sx, sy, sz] = part.size;
  switch (to) {
    case "left": return [sx / 2, y, z]; case "right": return [dims.w - sx / 2, y, z];
    case "bottom": return [x, sy / 2, z]; case "top": return [x, dims.h - sy / 2, z];
    case "back": return [x, y, sz / 2]; case "front": return [x, y, dims.d - sz / 2];
    case "cx": return [dims.w / 2, y, z]; case "cy": return [x, dims.h / 2, z]; case "cz": return [x, y, dims.d / 2];
  }
}
/** Nearest corner or edge midpoint of a straight panel to a point, when it lies within `reach` mm. */
export function snapPoint(part: Part, point: V3, reach = 30): V3 {
  if (!straight(part)) return point;
  let best = point, dist = reach;
  for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) {
    if ([a, b, c].filter((n) => n === 0).length > 1) continue;
    const q: V3 = [part.pos[0] + (a * part.size[0]) / 2, part.pos[1] + (b * part.size[1]) / 2, part.pos[2] + (c * part.size[2]) / 2], dd = Math.hypot(q[0] - point[0], q[1] - point[1], q[2] - point[2]);
    if (dd < dist) { dist = dd; best = q; }
  }
  return best;
}
