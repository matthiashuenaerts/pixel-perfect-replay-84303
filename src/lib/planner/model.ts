import { z } from "zod";
import type { Item } from "@/lib/library";
import { cabinetConfigSchema } from "./cabinet";
const point = z.object({ x: z.number().finite(), y: z.number().finite() });
export const wallSchema = z.object({
  id: z.string().uuid(),
  a: point,
  b: point,
  thickness: z.number().positive().max(2000),
  height: z.number().positive().max(20000),
  notes: z.string().default(""),
  photo: z.string().nullable().optional(),
});
export const featureSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum([
    "door",
    "window",
    "opening",
    "column",
    "obstacle",
    "water",
    "drain",
    "gas",
    "electrical",
    "ventilation",
  ]),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().positive(),
  depth: z.number().positive(),
  height: z.number().nonnegative(),
  sill: z.number().nonnegative(),
  rotation: z.number().finite(),
  notes: z.string(),
  photo: z.string().nullable().default(null),
  /** Outdoor view behind a window: "auto" follows the lighting mood. */
  view: z.string().max(30).default("auto"),
});
const roomSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  height: z.number().positive(),
  notes: z.string(),
  walls: z.array(wallSchema).max(2000),
  features: z.array(featureSchema).max(1000),
  references: z
    .array(z.object({ points: z.array(point), text: z.string().optional() }))
    .default([]),
});
const snapshotSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  sku: z.string().nullable(),
  category_id: z.string().nullable(),
  version: z.number(),
  mount: z.string(),
  door_count: z.number(),
  drawer_count: z.number(),
  shelf_count: z.number(),
  width_min: z.number(),
  width_max: z.number(),
  width_step: z.number(),
  height_min: z.number(),
  height_max: z.number(),
  height_step: z.number(),
  depth_min: z.number(),
  depth_max: z.number(),
  depth_step: z.number(),
});
export const placedSchema = z.object({
  id: z.string().uuid(),
  roomId: z.string().uuid(),
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().nonnegative(),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
  d: z.number().int().positive(),
  rotation: z.number().finite(),
  quantity: z.number().int().min(1).max(1000),
  slots: z.record(z.string(), z.string()),
  notes: z.string(),
  run: z.string(),
  snapshot: snapshotSchema,
  modelId: z.string().uuid().nullable().optional(),
  /** Scene-only view and interaction flags; absent on legacy cabinets. */
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
  /** Position relative to another placed item; stored in parent-local millimetres. */
  attachedTo: z.object({
    parentItemId: z.string().uuid(),
    offset: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
    rotationOffset: z.number().finite().default(0),
  }).optional(),
  /** Detailed construction; absent on cabinets that still follow their library data. */
  config: cabinetConfigSchema.optional(),
});
export const finishModelSchema = z.object({
  id: z.string().uuid(), name: z.string().min(1),
  slots: z.record(z.string(), z.string()),
  style: z.enum(["flat", "shaker"]).default("flat"),
  handle: z.enum(["bar", "knob", "none"]).default("bar"),
});
export const decorSchema = z.object({
  id: z.string().uuid(), roomId: z.string().uuid(),
  kind: z.string().min(1).max(80),
  x: z.number().finite(), y: z.number().finite(), z: z.number().nonnegative(),
  rotation: z.number().finite().default(0), scale: z.number().min(0.05).max(5).default(1),
});
export const appearanceSchema = z.object({
  wallColor: z.string().default("#f2f1ed"), floorColor: z.string().default("#aaa79f"),
  floor: z.enum(["wood", "tile", "marble", "concrete"]).default("wood"),
  wall: z.enum(["paint", "plaster", "brick", "concrete"]).default("paint"),
  lighting: z.enum(["day", "evening", "studio"]).default("day"),
  intensity: z.number().min(0).max(5).default(1),
  kelvin: z.number().min(2200).max(6500).default(3500),
  sunAngle: z.number().min(0).max(360).default(45),
  underCabinet: z.boolean().default(true),
  cutaway: z.boolean().default(true),
  ceiling: z.boolean().default(true),
  spots: z.boolean().default(true),
});
export const annotationSchema = z.object({
  id: z.string().uuid(), roomId: z.string().uuid(),
  /** "plan", "wall:<wall id>" or "list:<page>". */
  sheet: z.string().min(1).max(60),
  kind: z.enum(["dim", "text", "leader"]),
  a: point, b: point, text: z.string().max(300).default(""),
});
export const sceneSchema = z.object({
  schemaVersion: z.literal(1),
  rooms: z.array(roomSchema).min(1).max(50),
  items: z.array(placedSchema).max(2000),
  models: z.array(finishModelSchema).max(100).default([]),
  defaultModelId: z.string().uuid().nullable().default(null),
  decor: z.array(decorSchema).max(200).default([]),
  appearance: appearanceSchema.default(() => appearanceSchema.parse({})),
  cameras: z.array(z.object({ id: z.string().uuid(), name: z.string(), roomId: z.string().uuid(), position: z.tuple([z.number(), z.number(), z.number()]), target: z.tuple([z.number(), z.number(), z.number()]), fov: z.number().min(15).max(100) })).max(50).default([]),
  annotations: z.array(annotationSchema).max(1000).default([]),
  /** Doors and drawers standing open, as "<cabinet id>:<component id>". */
  open: z.array(z.string().max(120)).max(5000).default([]),
  /** Cabinet configurations saved for reuse in this project. */
  presets: z.array(z.object({ id: z.string().uuid(), name: z.string().min(1).max(120), mount: z.string(), w: z.number().int().positive(), h: z.number().int().positive(), d: z.number().int().positive(), config: cabinetConfigSchema })).max(100).default([]),
  renders: z.array(z.object({ id: z.string().uuid(), name: z.string(), roomId: z.string().uuid(), path: z.string(), createdAt: z.string() })).max(100).default([]),
});
/** Outdoor views that can be chosen per window. */
export const WINDOW_VIEWS: Record<string, string> = { auto: "Automatic (follows the lighting)", garden: "Garden", sunset: "Sunset", street: "Street", landscape: "Landscape", trees: "Trees and park", road: "Country road" };
export type Point = z.infer<typeof point>;
export type Wall = z.infer<typeof wallSchema>;
export type Feature = z.infer<typeof featureSchema>;
export type Tool = "select" | "pan" | "wall" | Feature["kind"];
export type PlanLayers = {
  references: boolean;
  walls: boolean;
  cabinets: boolean;
  features: boolean;
};
export type Room = z.infer<typeof roomSchema>;
export type Placed = z.infer<typeof placedSchema>;
export type Scene = z.infer<typeof sceneSchema>;
export type FinishModel = z.infer<typeof finishModelSchema>;
export type Decor = z.infer<typeof decorSchema>;
export type Annotation = z.infer<typeof annotationSchema>;
export type Snapshot = Placed["snapshot"];
export const STATUSES = [
  "lead",
  "measure",
  "design",
  "quote",
  "won",
  "production",
  "installed",
  "completed",
] as const;
export const FEATURE_KINDS = featureSchema.shape.kind.options;
export function rectangleRoom(name = "Kitchen", width = 4500, depth = 3500, height = 2600): Room {
  const corners = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: depth },
    { x: 0, y: depth },
  ];
  return {
    id: crypto.randomUUID(),
    name,
    height,
    notes: "",
    features: [],
    references: [],
    walls: corners.map((a, i) => ({
      id: crypto.randomUUID(),
      a,
      b: corners[(i + 1) % 4] ?? a,
      thickness: 100,
      height,
      notes: "",
    })),
  };
}
export function newScene(room: Room): Scene {
  return sceneSchema.parse({ schemaVersion: 1, rooms: [room], items: [] });
}
export function snapshotItem(item: Item): Snapshot {
  const {
    id,
    name,
    sku,
    category_id,
    version,
    mount,
    door_count,
    drawer_count,
    shelf_count,
    width_min,
    width_max,
    width_step,
    height_min,
    height_max,
    height_step,
    depth_min,
    depth_max,
    depth_step,
  } = item;
  return {
    id,
    name,
    sku,
    category_id,
    version,
    mount,
    door_count,
    drawer_count,
    shelf_count,
    width_min,
    width_max,
    width_step,
    height_min,
    height_max,
    height_step,
    depth_min,
    depth_max,
    depth_step,
  };
}
export function placeItem(item: Item, roomId: string, x = 0, y = 0): Placed {
  const slots: Record<string, string> = {};
  if (
    item.material_slots &&
    typeof item.material_slots === "object" &&
    !Array.isArray(item.material_slots)
  )
    for (const [k, v] of Object.entries(item.material_slots))
      if (typeof v === "string") slots[k] = v;
  return {
    id: crypto.randomUUID(),
    roomId,
    x,
    y,
    z: item.mount === "wall" ? 1450 : 0,
    w: item.width_mm,
    h: item.height_mm,
    d: item.depth_mm,
    rotation: 0,
    quantity: 1,
    slots,
    run: "",
    notes: "",
    snapshot: snapshotItem(item),
  };
}
