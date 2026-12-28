import { z } from "zod";
import type { Item } from "@/lib/library";
import { cabinetConfigSchema, type CabinetConfig } from "./cabinet";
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
    .array(z.object({ points: z.array(point), text: z.string().optional(), /** Layer in the imported drawing. */ layer: z.string().max(200).optional(), /** Name of the imported drawing this line belongs to. */ source: z.string().max(200).optional(), /** Height above the floor (mm), from the drawing's Z. */ z: z.number().finite().optional() }))
    .default([]),
  /** Where each layout's own origin (0,0,0) sits in the room, so it can be aligned again or replaced by a newer file. */
  layouts: z
    .array(z.object({ source: z.string().max(200), x: z.number().finite(), y: z.number().finite(), z: z.number().finite().default(0), rotation: z.number().finite().default(0), scale: z.number().positive().default(1) }))
    .max(50)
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
  wallColor: z.string().default("#f2efe9"), floorColor: z.string().default("#c9a97a"),
  floor: z.enum(["wood", "oak", "walnut", "herringbone", "tile", "marble", "limestone", "terrazzo", "concrete", "microcement"]).default("wood"),
  wall: z.enum(["paint", "plaster", "limewash", "wallpaper", "brick", "stone", "concrete", "microcement", "wood_panels"]).default("paint"),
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
/** Something drawn on a sheet. With `vp` set, its points are in that viewport's model millimetres and it follows the view. */
export const sheetEntitySchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(["line", "polyline", "arrow", "rect", "circle", "cloud", "text", "leader", "dim", "balloon", "image"]),
  vp: z.string().uuid().nullable().default(null),
  pts: z.array(point).min(1).max(200),
  text: z.string().max(2000).default(""),
  /** Text height in paper mm. */
  size: z.number().min(0.5).max(100).default(3),
  color: z.string().max(20).default("#1a1a1a"),
  weight: z.number().min(0.05).max(5).default(0.25),
  dash: z.enum(["solid", "dashed", "dotted", "center"]).default("solid"),
  fill: z.enum(["none", "white", "tint"]).default("none"),
  /** Dimension: aligned, horizontal or vertical. Number balloon: circle, square or hexagon. */
  style: z.string().max(20).default(""),
  /** Distance of a dimension line from its first point, in paper mm. */
  offset: z.number().finite().default(8),
  rot: z.number().finite().default(0),
  layer: z.string().max(40).default("0"),
  /** Storage path of a placed picture. */
  src: z.string().max(400).default(""),
});
/** A window on the sheet that shows the model at a scale. */
export const viewportSchema = z.object({
  id: z.string().uuid(), x: z.number().finite(), y: z.number().finite(), w: z.number().positive(), h: z.number().positive(),
  source: z.enum(["plan", "wall", "section", "table"]), roomId: z.string().uuid(), wallId: z.string().nullable().default(null),
  /** Section: the slice runs where this axis equals `pos`; `flip` looks the other way. */
  axis: z.enum(["x", "y"]).default("x"), pos: z.number().finite().default(0), flip: z.boolean().default(false),
  scale: z.number().min(0.5).max(2000).default(20), cx: z.number().finite().default(0), cy: z.number().finite().default(0),
  locked: z.boolean().default(false), border: z.boolean().default(true), dims: z.boolean().default(true), numbers: z.boolean().default(true),
  title: z.string().max(120).default(""), start: z.number().int().nonnegative().default(0),
});
export const layoutSchema = z.object({
  id: z.string().uuid(), roomId: z.string().uuid(), name: z.string().min(1).max(80),
  paper: z.enum(["A4", "A3", "A2", "A1", "A0"]).default("A3"), portrait: z.boolean().default(false), titleBlock: z.boolean().default(true),
  fields: z.object({ title: z.string().max(120).default(""), number: z.string().max(40).default(""), drawnBy: z.string().max(60).default(""), checkedBy: z.string().max(60).default(""), date: z.string().max(40).default("") }).default({ title: "", number: "", drawnBy: "", checkedBy: "", date: "" }),
  viewports: z.array(viewportSchema).max(40).default([]),
  entities: z.array(sheetEntitySchema).max(2000).default([]),
});
export const roomPlateSchema = z.object({
  id: z.string().uuid(), roomId: z.string().uuid(), kind: z.enum(["toe", "ceiling"]),
  path: z.array(point).min(2).max(500), depth: z.number().finite().refine((n) => Math.abs(n) >= 1 && Math.abs(n) <= 3000),
  z: z.number().finite(), height: z.number().positive().max(3000), color: z.string().max(30),
});
export type RoomPlate = z.infer<typeof roomPlateSchema>;

export const roomElementSchema = z.object({
  id: z.string().uuid(),
  roomId: z.string().uuid(),
  kind: z.enum(["door", "window", "radiator"]),
  variant: z.string().min(1).max(60).default("modern"),
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite().default(0),
  width: z.number().positive().max(10000),
  height: z.number().positive().max(10000),
  depth: z.number().positive().max(5000),
  rotation: z.number().finite().default(0),
  color: z.string().max(30).default("#e8e2d8"),
  frameColor: z.string().max(30).default("#d6cec3"),
  open: z.number().min(0).max(100).default(0),
});
export type RoomElement = z.infer<typeof roomElementSchema>;
export const sceneSchema = z.object({
  schemaVersion: z.literal(1),
  plates: z.array(roomPlateSchema).max(200).default([]),
  elements: z.array(roomElementSchema).max(500).default([]),
  rooms: z.array(roomSchema).min(1).max(50),
  items: z.array(placedSchema).max(2000),
  models: z.array(finishModelSchema).max(100).default([]),
  defaultModelId: z.string().uuid().nullable().default(null),
  decor: z.array(decorSchema).max(200).default([]),
  appearance: appearanceSchema.default(() => appearanceSchema.parse({})),
  cameras: z.array(z.object({ id: z.string().uuid(), name: z.string(), roomId: z.string().uuid(), position: z.tuple([z.number(), z.number(), z.number()]), target: z.tuple([z.number(), z.number(), z.number()]), fov: z.number().min(15).max(100) })).max(50).default([]),
  annotations: z.array(annotationSchema).max(1000).default([]),
  /** Paper space: the user's own sheets with viewports, annotations and pictures. */
  layouts: z.array(layoutSchema).max(200).default([]),
  sheetLayers: z.array(z.object({ name: z.string().min(1).max(40), visible: z.boolean().default(true), locked: z.boolean().default(false) })).max(40).default([]),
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
export type Tool = "select" | "pan" | "wall" | "attach" | "layout" | "draw" | Feature["kind"];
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
export type SheetEntity = z.infer<typeof sheetEntitySchema>;
export type Viewport = z.infer<typeof viewportSchema>;
export type Layout = z.infer<typeof layoutSchema>;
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
    layouts: [],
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
/** The construction saved with a library cabinet, when it has one. */
export function libraryConfig(item: { config?: unknown }): CabinetConfig | null {
  if (!item.config || typeof item.config !== "object") return null;
  const parsed = cabinetConfigSchema.safeParse(item.config);
  return parsed.success ? parsed.data : null;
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
  const config = libraryConfig(item);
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
    ...(config ? { config } : {}),
  };
}
