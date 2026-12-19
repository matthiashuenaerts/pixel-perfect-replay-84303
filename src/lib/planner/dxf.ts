import DxfParser from "dxf-parser";
import type { Point, Wall } from "./model";
export type DxfShape = { layer: string; type: string; points: Point[]; text?: string; /** Height in drawing units, when the entity is not on Z 0. */ z?: number };
export type DxfDrawing = {
  shapes: DxfShape[];
  unit: string;
  scale: number | null;
  unsupported: string[];
};
type Entity = {
  type: string;
  layer?: string;
  vertices?: { x: number; y: number; z?: number; bulge?: number }[];
  position?: Point & { z?: number };
  startPoint?: Point & { z?: number };
  center?: Point & { z?: number };
  elevation?: number;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  shape?: boolean;
  text?: string;
  name?: string;
  xScale?: number;
  yScale?: number;
  rotation?: number;
};
export const DXF_UNITS: Record<string, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  inches: 25.4,
  feet: 304.8,
};
export function parseDxf(text: string): DxfDrawing {
  const parsed = new DxfParser().parseSync(text);
  if (!parsed) throw new Error("The DXF file could not be read");
  const units: Record<number, string> = { 1: "inches", 2: "feet", 4: "mm", 5: "cm", 6: "m" };
  const code = Number(parsed.header?.["$INSUNITS"] ?? 0);
  const unit = units[code] ?? "unknown";
  const shapes: DxfShape[] = [],
    unsupported = new Set<string>();
  const identity = (p: Point) => p;
  function visit(
    entities: Entity[],
    transform: (p: Point) => Point,
    depth: number,
    inherited = "0",
  ) {
    if (depth > 8) throw new Error("DXF block nesting is too deep");
    for (const e of entities) {
      if (shapes.length > 20000)
        throw new Error("Drawing exceeds 20,000 entities; simplify it before importing");
      const layer = e.layer === "0" ? inherited : (e.layer ?? inherited);
      const height = Number(e.elevation ?? e.vertices?.[0]?.z ?? e.center?.z ?? e.startPoint?.z ?? e.position?.z ?? 0);
      const lift = Number.isFinite(height) && height !== 0 ? { z: height } : {};
      let points: Point[] = [];
      if (["LINE", "LWPOLYLINE", "POLYLINE"].includes(e.type)) {
        const vertices = e.vertices ?? [];
        for (let i = 0; i < vertices.length; i++) {
          const a = vertices[i];
          if (!a) continue;
          points.push({ x: a.x, y: a.y });
          const b = vertices[(i + 1) % vertices.length];
          if (!b || (!e.shape && i === vertices.length - 1) || !a.bulge) continue;
          const chord = Math.hypot(b.x - a.x, b.y - a.y),
            bulge = a.bulge,
            theta = 4 * Math.atan(bulge),
            radius = (chord * (1 + bulge * bulge)) / (4 * Math.abs(bulge));
          const offset = (chord * (1 - bulge * bulge)) / (4 * bulge),
            cx = (a.x + b.x) / 2 - ((b.y - a.y) / chord) * offset,
            cy = (a.y + b.y) / 2 + ((b.x - a.x) / chord) * offset,
            start = Math.atan2(a.y - cy, a.x - cx);
          const steps = Math.max(2, Math.ceil(Math.abs(theta) / (Math.PI / 24)));
          for (let j = 1; j < steps; j++) {
            const angle = start + (theta * j) / steps;
            points.push({ x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) });
          }
        }
        if (e.shape && points[0]) points.push({ ...points[0] });
      } else if (e.type === "ARC" || e.type === "CIRCLE") {
        const c = e.center,
          r = e.radius;
        if (!c || !r) continue;
        const start = e.type === "CIRCLE" ? 0 : (e.startAngle ?? 0);
        let end = e.type === "CIRCLE" ? Math.PI * 2 : (e.endAngle ?? Math.PI * 2);
        if (end < start) end += Math.PI * 2;
        const steps = Math.max(4, Math.ceil((end - start) / (Math.PI / 24)));
        points = Array.from({ length: steps + 1 }, (_, i) => ({
          x: c.x + r * Math.cos(start + ((end - start) * i) / steps),
          y: c.y + r * Math.sin(start + ((end - start) * i) / steps),
        }));
      } else if (e.type === "INSERT") {
        const block = e.name ? parsed?.blocks?.[e.name] : undefined;
        if (!block) {
          unsupported.add("INSERT (missing block)");
          continue;
        }
        const pos = e.position ?? { x: 0, y: 0 },
          base = block.position ?? { x: 0, y: 0 },
          a = ((e.rotation ?? 0) * Math.PI) / 180;
        visit(
          block.entities as unknown as Entity[],
          (p) => {
            const x = (p.x - base.x) * (e.xScale ?? 1),
              y = (p.y - base.y) * (e.yScale ?? 1);
            return transform({
              x: pos.x + x * Math.cos(a) - y * Math.sin(a),
              y: pos.y + x * Math.sin(a) + y * Math.cos(a),
            });
          },
          depth + 1,
          layer,
        );
        continue;
      } else if (e.type === "TEXT" || e.type === "MTEXT") {
        const p = e.startPoint ?? e.position ?? { x: 0, y: 0 };
        shapes.push({ layer, type: e.type, points: [transform(p)], text: e.text ?? "", ...lift });
        continue;
      } else {
        unsupported.add(e.type);
        continue;
      }
      shapes.push({ layer, type: e.type, points: points.map(transform), ...lift });
    }
  }
  visit(parsed.entities as unknown as Entity[], identity, 0);
  if (!shapes.length) throw new Error("No supported drawing entities were found");
  return { shapes, unit, scale: DXF_UNITS[unit] ?? null, unsupported: [...unsupported] };
}
export function convertDxf(
  drawing: DxfDrawing,
  scale: number,
  layers: Record<string, "wall" | "reference" | "ignore">,
  height = 2600,
  thickness = 100,
) {
  if (!Number.isFinite(scale) || scale <= 0) throw new Error("Confirm a positive import scale");
  const chosen = drawing.shapes.filter((s) => layers[s.layer] && layers[s.layer] !== "ignore");
  const all = chosen.flatMap((s) => s.points);
  const ox = Math.min(...all.map((p) => p.x)),
    oy = Math.max(...all.map((p) => p.y));
  const walls: Wall[] = [],
    references: { points: Point[]; text?: string }[] = [];
  for (const s of chosen) {
    const points = s.points.map((p) => ({
      x: Math.round((p.x - ox) * scale),
      y: Math.round((oy - p.y) * scale),
    }));
    if (layers[s.layer] === "wall" && !s.text) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i];
        if (a && b && Math.hypot(a.x - b.x, a.y - b.y) > 1)
          walls.push({ id: crypto.randomUUID(), a, b, thickness, height, notes: "" });
      }
    } else references.push({ points, ...(s.text ? { text: s.text } : {}) });
  }
  return { walls, references };
}
