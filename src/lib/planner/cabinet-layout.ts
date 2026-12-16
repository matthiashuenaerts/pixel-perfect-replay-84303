import {
  LEGRABOX, checkDrawer, layoutZones, nid, nominalLength, plinthOf, spread, zoneSchema,
  type Built, type CabinetConfig, type Door, type Drawer, type Hinge, type Mount, type Part, type Role, type SideHeight, type Zone,
} from "./cabinet";
import { flatParts, interiorBase } from "./cabinet-edit";

/** Pure helpers behind the guided cabinet builder: front layouts, zone edits, click targets, fixes and lists. */
type Dims = { w: number; h: number; d: number };

export const STEPS = [
  { key: "shape", label: "Vorm en maten" }, { key: "carcass", label: "Korpus" }, { key: "layout", label: "Indeling" }, { key: "fronts", label: "Fronten" },
  { key: "inside", label: "Binnenkant" }, { key: "hardware", label: "Beslag en verbindingen" }, { key: "finish", label: "Afwerking" }, { key: "price", label: "Prijs en lijsten" },
] as const;
export type StepKey = (typeof STEPS)[number]["key"];

/* ---------- one-click front layouts ---------- */

export type Seed = { kind: Zone["kind"]; height?: number; hinges?: Hinge[]; look?: Door["look"]; appliance?: Zone["appliance"] };
export const LAYOUTS: { key: string; name: string; seeds: Seed[] }[] = [
  { key: "door1", name: "1 deur", seeds: [{ kind: "doors", hinges: ["left"] }] },
  { key: "door2", name: "2 deuren", seeds: [{ kind: "doors", hinges: ["left", "right"] }] },
  { key: "drawer_door", name: "Lade + deur", seeds: [{ kind: "drawer", height: 140 }, { kind: "doors", hinges: ["left"] }] },
  { key: "drawer_door2", name: "Lade + 2 deuren", seeds: [{ kind: "drawer", height: 140 }, { kind: "doors", hinges: ["left", "right"] }] },
  { key: "drawers2_door", name: "2 laden + deur", seeds: [{ kind: "drawer", height: 140 }, { kind: "drawer", height: 140 }, { kind: "doors", hinges: ["left"] }] },
  { key: "drawers2", name: "2 laden", seeds: [{ kind: "drawer" }, { kind: "drawer" }] },
  { key: "drawers3", name: "3 laden gelijk", seeds: [{ kind: "drawer" }, { kind: "drawer" }, { kind: "drawer" }] },
  { key: "drawers13", name: "1 kleine + 2 grote laden", seeds: [{ kind: "drawer", height: 140 }, { kind: "drawer" }, { kind: "drawer" }] },
  { key: "drawers4", name: "4 laden", seeds: [{ kind: "drawer" }, { kind: "drawer" }, { kind: "drawer" }, { kind: "drawer" }] },
  { key: "open", name: "Open vak", seeds: [{ kind: "open" }] },
  { key: "open_door", name: "Open vak + deuren", seeds: [{ kind: "open", height: 300 }, { kind: "doors", hinges: ["left", "right"] }] },
  { key: "oven_drawer", name: "Oven + lade", seeds: [{ kind: "appliance", height: 595, appliance: "oven" }, { kind: "drawer" }] },
  { key: "tall_oven", name: "Deur + oven + 2 laden", seeds: [{ kind: "doors", hinges: ["left"] }, { kind: "appliance", height: 595, appliance: "oven" }, { kind: "drawer", height: 200 }, { kind: "drawer", height: 200 }] },
  { key: "flap", name: "Klep omhoog", seeds: [{ kind: "doors", hinges: ["top"] }] },
  { key: "flap2", name: "2 kleppen", seeds: [{ kind: "doors", hinges: ["top"] }, { kind: "doors", hinges: ["top"] }] },
  { key: "glass2", name: "2 glasdeuren", seeds: [{ kind: "doors", hinges: ["left", "right"], look: "glass" }] },
];

const SIDES: SideHeight[] = ["C", "K", "M", "N"];
/** Tallest LEGRABOX side that fits behind a front of this height (F only on request). */
export const bestSide = (front: number, only: SideHeight[] = SIDES): SideHeight => only.find((s) => LEGRABOX.sides[s].height + 15 <= front) ?? only[only.length - 1] ?? "N";

export const zoneHeights = (c: CabinetConfig, dims: Dims, mount: Mount) => layoutZones(c.zones, dims.h, plinthOf(c, mount)).map(({ zone, y0, y1 }) => ({ id: zone.id, zone, y0, y1, h: y1 - y0 }));

/** Gives every drawer a side height that fits its front; `force` also changes drawers that already fit. */
export function fitDrawers(c: CabinetConfig, dims: Dims, mount: Mount, force = false): CabinetConfig {
  const rows = zoneHeights(c, dims, mount);
  return { ...c, zones: c.zones.map((z) => {
    if (z.kind !== "drawer" || z.drawer.system === "frame") return z;
    const front = (rows.find((r) => r.id === z.id)?.h ?? 0) - c.construction.gap, fits = LEGRABOX.sides[z.drawer.side].height + 15 <= front;
    if (fits && !force) return z;
    return { ...z, drawer: { ...z.drawer, side: bestSide(front, z.drawer.system === "legrabox_free" ? ["C"] : SIDES) } };
  }) };
}
export function applyLayout(c: CabinetConfig, key: string, dims: Dims, mount: Mount): CabinetConfig {
  const layout = LAYOUTS.find((l) => l.key === key); if (!layout) return c;
  const drawer = c.zones.find((z) => z.kind === "drawer")?.drawer, look = c.zones.flatMap((z) => z.doors)[0]?.look;
  const zones = layout.seeds.map((s) => zoneSchema.parse({
    id: nid(), kind: s.kind, height: s.height ?? 0, ...(s.appliance ? { appliance: s.appliance } : {}), ...(drawer ? { drawer } : {}),
    doors: (s.hinges ?? []).map((hinge) => ({ id: nid(), hinge, look: s.look ?? look ?? "panel" })),
  }));
  return fitDrawers({ ...c, zones }, dims, mount, true);
}

/* ---------- zone edits ---------- */

/** Moves the line between zone `index` and the one below it to height `y` (mm above the floor). */
export function resizeBoundary(c: CabinetConfig, index: number, y: number, dims: Dims, mount: Mount, min = 60): CabinetConfig {
  const rows = zoneHeights(c, dims, mount), a = rows[index], b = rows[index + 1];
  if (!a || !b) return c;
  const at = Math.round(Math.max(b.y0 + min, Math.min(a.y1 - min, y)));
  if (a.y1 - b.y0 < 2 * min) return c;
  const autos = c.zones.filter((z) => z.height === 0 && z.id !== a.id && z.id !== b.id).length;
  const keepAuto = b.zone.height === 0 && autos === 0;
  return fitDrawers({ ...c, zones: c.zones.map((z) => {
    if (z.id === a.id) return { ...z, height: Math.round(a.y1 - at) };
    if (z.id === b.id) return { ...z, height: keepAuto ? 0 : Math.round(at - b.y0) };
    const row = rows.find((r) => r.id === z.id);
    return z.height && row ? { ...z, height: Math.round(row.h) } : z;
  }) }, dims, mount);
}
export function moveZone(c: CabinetConfig, from: number, to: number): CabinetConfig {
  const zones = [...c.zones], [z] = zones.splice(from, 1);
  if (!z || from === to) return c;
  zones.splice(Math.max(0, Math.min(zones.length, to)), 0, z);
  return { ...c, zones };
}
const fresh = (z: Zone): Zone => ({ ...z, id: nid(), doors: z.doors.map((d) => ({ ...d, id: nid() })) });
/** Adds a zone at position `at` (0 = top); it takes the kind of its neighbour and an automatic height. */
export function insertZone(c: CabinetConfig, at: number, kind?: Zone["kind"]): { config: CabinetConfig; id: string } | null {
  if (c.zones.length >= 16) return null;
  const near = c.zones[Math.max(0, at - 1)] ?? c.zones[0], k = kind ?? near?.kind ?? "doors";
  const zone = zoneSchema.parse({ id: nid(), kind: k, height: 0, ...(near && k === "drawer" ? { drawer: near.drawer } : {}), doors: k === "doors" ? [{ id: nid(), hinge: near?.doors[0]?.hinge ?? "left", look: near?.doors[0]?.look ?? "panel" }] : [] });
  const zones = [...c.zones]; zones.splice(Math.max(0, Math.min(zones.length, at)), 0, zone);
  return { config: { ...c, zones }, id: zone.id };
}
/** Doors get one more door; any other zone becomes two zones of half the height. */
export function splitZone(c: CabinetConfig, id: string): CabinetConfig {
  const i = c.zones.findIndex((z) => z.id === id), z = c.zones[i];
  if (!z) return c;
  if (z.kind === "doors") {
    if (z.doors.length >= 6) return c;
    const last = z.doors[z.doors.length - 1];
    return { ...c, zones: c.zones.map((o) => (o.id === id ? { ...o, doors: [...o.doors, { id: nid(), hinge: last?.hinge === "left" ? "right" : last?.hinge === "right" ? "left" : last?.hinge ?? "left", look: last?.look ?? "panel", share: 1, angle: 110 }] } : o)) };
  }
  if (c.zones.length >= 16) return c;
  const half = z.height ? Math.round(z.height / 2) : 0, zones = [...c.zones];
  zones.splice(i, 1, { ...z, height: half }, fresh({ ...z, height: half }));
  return { ...c, zones };
}
export function duplicateZone(c: CabinetConfig, id: string): CabinetConfig {
  const i = c.zones.findIndex((z) => z.id === id), z = c.zones[i];
  if (!z || c.zones.length >= 16) return c;
  const zones = [...c.zones]; zones.splice(i + 1, 0, fresh(z));
  return { ...c, zones };
}
export const removeZone = (c: CabinetConfig, id: string): CabinetConfig => ({ ...c, zones: c.zones.filter((z) => z.id !== id) });
export function setZoneKind(c: CabinetConfig, id: string, kind: Zone["kind"]): CabinetConfig {
  return { ...c, zones: c.zones.map((z) => (z.id === id ? { ...z, kind, ...(kind === "doors" && !z.doors.length ? { doors: [{ id: nid(), hinge: "left" as const, look: "panel" as const, share: 1, angle: 110 }] } : {}), ...(kind === "appliance" ? { height: z.appliance === "oven" ? 595 : z.appliance === "compact" ? 455 : z.appliance === "microwave" ? 380 : 140 } : {}) } : z)) };
}
/** Locked = the zone keeps its height and the automatic zones take up changes of the cabinet height. */
export function lockZone(c: CabinetConfig, id: string, on: boolean, dims: Dims, mount: Mount): CabinetConfig {
  const row = zoneHeights(c, dims, mount).find((r) => r.id === id);
  return row ? { ...c, zones: c.zones.map((z) => (z.id === id ? { ...z, height: on ? Math.max(1, Math.round(row.h)) : 0 } : z)) } : c;
}
export const equalZones = (c: CabinetConfig): CabinetConfig => ({ ...c, zones: c.zones.map((z) => (z.kind === "appliance" ? z : { ...z, height: 0 })) });
export function equalShelves(c: CabinetConfig, dims: Dims, mount: Mount): CabinetConfig {
  const base = interiorBase(c, dims, mount), ys = spread(c.interior.shelves.length, base.topY - base.bottomY), sorted = [...c.interior.shelves].sort((a, b) => a.y - b.y);
  return { ...c, interior: { ...c.interior, shelves: sorted.map((s, i) => ({ ...s, y: ys[i] ?? s.y })) } };
}

/* ---------- click a part → what to edit ---------- */

export type Target = { step: StepKey; zone?: string; door?: string; label: string };
const CARCASS = ["left", "right", "bottom", "top", "back", "rail", "brace", "blind", "plinth"];
export function partTarget(c: CabinetConfig, part: Pick<Part, "id" | "role" | "name">): Target | null {
  const id = part.id, label = part.name;
  if (id.startsWith("own-")) return null;
  if (id.startsWith("cx-")) return { step: "hardware", label };
  const owns = (prefix: string) => id.startsWith(prefix) && !/^\d/.test(id.slice(prefix.length));
  for (const z of c.zones) for (const d of z.doors) if (owns(`door-${d.id}`)) return { step: part.role === "handle" || id.includes("-hinge") ? "hardware" : "fronts", zone: z.id, door: d.id, label };
  const zone = [...c.zones].sort((x, y) => y.id.length - x.id.length).find((z) => owns(`zone-${z.id}`));
  if (zone) return { step: part.role === "handle" ? "hardware" : "fronts", zone: zone.id, label };
  if (/^(shelf|pin|div|inner|acc)-/.test(id)) return { step: "inside", label };
  if (CARCASS.some((k) => id === k || id.startsWith(k))) return { step: "carcass", label };
  return null;
}

/* ---------- warnings with a jump target and, where possible, a fix ---------- */

/** A drawer with the inconsistent choices corrected, or null when nothing can be corrected automatically. */
export function fixDrawer(d: Drawer, ctx: { front: number; depth: number; frontThickness: number }): Drawer | null {
  if (d.system === "frame") return null;
  const n = { ...d };
  if (n.system === "legrabox_free" && n.side !== "C" && n.side !== "F") n.side = "C";
  if (n.system === "legrabox_pure" && n.design !== "none") n.design = "none";
  if (n.motion === "tipon") n.motion = "tipon_blumotion";
  if (n.gallery && n.side !== "M") n.gallery = false;
  if (n.fixing === "standard" && ctx.frontThickness < 15) n.fixing = "expando_t";
  if (n.fixing === "expando_t" && ctx.frontThickness > 14) n.fixing = "standard";
  if (n.length && n.length + 3 > ctx.depth) n.length = 0;
  if (n.load === "70" && (n.length || nominalLength(ctx.depth)) < 450) n.load = "40";
  if (ctx.front > 0 && LEGRABOX.sides[n.side].height + 15 > ctx.front) { n.side = bestSide(ctx.front); if (n.system === "legrabox_free" && n.side !== "C") n.system = "legrabox_pure"; n.design = n.system === "legrabox_pure" ? "none" : n.design; if (n.side !== "M") n.gallery = false; }
  return checkDrawer(n, ctx).length < checkDrawer(d, ctx).length ? n : null;
}
export type Issue = { text: string; step: StepKey; zone?: string; fix?: CabinetConfig };
export function cabinetIssues(c: CabinetConfig, dims: Dims, mount: Mount, warnings: string[]): Issue[] {
  const k = c.construction, depth = dims.d - (k.backPanel ? k.back : 0), rows = zoneHeights(c, dims, mount);
  return warnings.map((text): Issue => {
    const lade = /^Lade (\d+): /.exec(text);
    if (lade) {
      const z = c.zones[Number(lade[1]) - 1], row = rows.find((r) => r.id === z?.id);
      const fixed = z && row ? fixDrawer(z.drawer, { front: row.h - 2 * (k.gap / 2), depth: depth - 5, frontThickness: k.front }) : null;
      return { text, step: "fronts", ...(z ? { zone: z.id } : {}), ...(z && fixed ? { fix: { ...c, zones: c.zones.map((o) => (o.id === z.id ? { ...o, drawer: fixed } : o)) } } : {}) };
    }
    if (text.startsWith("Binnenlade: ")) {
      let changed = false;
      const inner = c.interior.inner.map((i) => { const f = fixDrawer(i.drawer, { front: 0, depth: depth - 25, frontThickness: 19 }); if (f) changed = true; return f ? { ...i, drawer: f } : i; });
      return { text, step: "inside", ...(changed ? { fix: { ...c, interior: { ...c.interior, inner } } } : {}) };
    }
    if (text.includes("scharnieren is minder")) return { text, step: "hardware", fix: { ...c, hardware: { ...c.hardware, hingeCount: 0 } } };
    return { text, step: "shape" };
  });
}

/* ---------- style presets ---------- */

const allDrawers = (c: CabinetConfig, patch: Partial<Drawer>): CabinetConfig => ({ ...c, zones: c.zones.map((z) => (z.kind === "drawer" ? { ...z, drawer: { ...z.drawer, ...patch } } : z)), interior: { ...c.interior, inner: c.interior.inner.map((i) => ({ ...i, drawer: { ...i.drawer, ...patch } })) } });
const allDoors = (c: CabinetConfig, look: Door["look"]): CabinetConfig => ({ ...c, zones: c.zones.map((z) => ({ ...z, doors: z.doors.map((d) => (d.look === "appliance" ? d : { ...d, look })) })) });
export const STYLES: { key: string; name: string; note: string; apply: (c: CabinetConfig) => CabinetConfig }[] = [
  { key: "handleless", name: "Greeploos", note: "Geen grepen, push-to-open deuren en TIP-ON BLUMOTION laden.", apply: (c) => allDoors(allDrawers({ ...c, hardware: { ...c.hardware, handle: "none", pushToOpen: true, softClose: true } }, { motion: "tipon_blumotion" }), "panel") },
  { key: "grip", name: "Greeplijst", note: "Geïntegreerde greeplijst over de volle breedte, softclose.", apply: (c) => allDoors(allDrawers({ ...c, hardware: { ...c.hardware, handle: "grip", pushToOpen: false, softClose: true, handleFit: "full" } }, { motion: "blumotion" }), "panel") },
  { key: "bar", name: "Modern met stanggreep", note: "Vlakke fronten, stanggreep die de frontmaat volgt, softclose.", apply: (c) => allDoors(allDrawers({ ...c, hardware: { ...c.hardware, handle: "bar", pushToOpen: false, softClose: true, handleFit: "auto" } }, { motion: "blumotion" }), "panel") },
  { key: "classic", name: "Landelijk met knop", note: "Kaderfronten met knoppen, zijdeglans.", apply: (c) => allDoors(allDrawers({ ...c, hardware: { ...c.hardware, handle: "knob", pushToOpen: false, softClose: true }, finish: { ...c.finish, sheen: "satin" } }, { motion: "blumotion" }), "frame") },
  { key: "vitrine", name: "Vitrine", note: "Glasdeuren en glazen legplanken.", apply: (c) => ({ ...allDoors(c, "glass"), interior: { ...c.interior, shelves: c.interior.shelves.map((s) => ({ ...s, glass: true })) } }) },
];
export const applyStyle = (c: CabinetConfig, key: string): CabinetConfig => STYLES.find((s) => s.key === key)?.apply(c) ?? c;

/* ---------- lists ---------- */

export type CutRow = { name: string; role: Role; length: number; width: number; thickness: number; qty: number; /** Edge banding for all pieces (m). */ edge: number; /** Surface of all pieces (m²). */ area: number };
const PANELS: Role[] = ["carcass", "interior", "shelf", "back", "plinth", "front", "glass"];
/** Panels to cut, grouped by name and size (mm). Edge banding: fronts all round, carcass panels and shelves on the front edge. */
export function cutList(built: Built): CutRow[] {
  const rows = new Map<string, CutRow>();
  for (const p of flatParts(built)) {
    if (p.shape !== "box" || !PANELS.includes(p.role) || p.id.startsWith("cx-")) continue;
    const [length = 0, width = 0, thickness = 0] = [...p.size].map((n) => Math.round(n * 10) / 10).sort((a, b) => b - a);
    if (length < 30 || thickness > 60) continue;
    const key = `${p.name}|${p.role}|${length}|${width}|${thickness}`, per = p.role === "front" ? 2 * (length + width) : p.role === "carcass" || p.role === "interior" || p.role === "shelf" ? length : 0;
    const row = rows.get(key) ?? { name: p.name, role: p.role, length, width, thickness, qty: 0, edge: 0, area: 0 };
    row.qty += 1; row.edge = Math.round((row.edge + per / 1000) * 1000) / 1000; row.area = Math.round((row.area + (length * width) / 1e6) * 10000) / 10000;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => PANELS.indexOf(a.role) - PANELS.indexOf(b.role) || b.length - a.length);
}
/** Widths for a range of size variants, without the width that already exists. */
export function sizeVariants(from: number, to: number, step: number, skip: number[] = []): number[] {
  const out: number[] = [], st = Math.max(10, Math.round(step)), lo = Math.max(100, Math.round(Math.min(from, to))), hi = Math.min(3000, Math.round(Math.max(from, to)));
  for (let w = lo; w <= hi && out.length < 30; w += st) if (!skip.includes(w)) out.push(w);
  return out;
}
