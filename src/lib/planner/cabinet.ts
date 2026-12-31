import { z } from "zod";
import type { Snapshot } from "./model";

/**
 * Cabinet construction data. A cabinet is described by a configuration object (panels, front zones,
 * doors, drawers, interior, hardware); `buildCabinet` turns it into parts and moving groups in cabinet
 * millimetres (x left→right, y up, z back→front). The 3D view only draws what this returns.
 */

/* ---------- BLUM LEGRABOX ---------- */

/** Sizes as published in the Blum LEGRABOX catalogue; verify against the current catalogue when ordering. */
export const LEGRABOX = {
  sideThickness: 12.8,
  sides: {
    N: { height: 66.5, back: 63, label: "N · 66,5 mm" },
    M: { height: 90.5, back: 84, label: "M · 90,5 mm" },
    K: { height: 128.5, back: 116, label: "K · 128,5 mm" },
    C: { height: 177, back: 167, label: "C · 177 mm" },
    F: { height: 241, back: 218, label: "F · 241 mm" },
  },
  lengths: [270, 300, 350, 400, 450, 500, 550, 600, 650],
  colors: {
    silk_white: { label: "Zijdewit mat", hex: "#e8e7e2" },
    orion_grey: { label: "Oriongrijs mat", hex: "#6d7073" },
    terra_black: { label: "Terrazwart mat", hex: "#2a2928" },
    stainless: { label: "Inox", hex: "#b7babc" },
  },
  systems: { legrabox_pure: "LEGRABOX pure", legrabox_free: "LEGRABOX free", frame: "Uittrekframe (draadmanden)" },
  motions: { blumotion: "BLUMOTION (softclose)", tipon_blumotion: "TIP-ON BLUMOTION", servo: "SERVO-DRIVE (elektrisch)", tipon: "TIP-ON (mechanisch)" },
  loads: { "40": "40 kg", "70": "70 kg" },
  inserts: {
    none: "Geen", cutlery: "AMBIA-LINE bestekinzet", plates: "AMBIA-LINE bordenhouder", dividers: "AMBIA-LINE dwarsverdeler", wood: "Houten indeling",
    knives: "Messenhouder", spices: "Kruidenhouder", bottles: "Flessenrek", pans: "Potten en pannen", waste: "Afvalbakken", pantry: "Voorraadmanden",
  },
  designs: { none: "Geen", glass: "Glas", own: "Eigen materiaal" },
  fixings: { standard: "Standaard frontbevestiging", expando_t: "EXPANDO T (dunne fronten)" },
} as const;
export type SideHeight = keyof typeof LEGRABOX.sides;
const keys = <T extends Record<string, unknown>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

export const drawerSchema = z.object({
  system: z.enum(keys(LEGRABOX.systems)).default("legrabox_pure"),
  side: z.enum(keys(LEGRABOX.sides)).default("M"),
  /** Nominal length (mm); 0 picks the longest that fits the cabinet depth. */
  length: z.number().int().min(0).max(650).default(0),
  load: z.enum(keys(LEGRABOX.loads)).default("40"),
  motion: z.enum(keys(LEGRABOX.motions)).default("blumotion"),
  color: z.enum(keys(LEGRABOX.colors)).default("orion_grey"),
  design: z.enum(keys(LEGRABOX.designs)).default("none"),
  gallery: z.boolean().default(false),
  insert: z.enum(keys(LEGRABOX.inserts)).default("none"),
  fixing: z.enum(keys(LEGRABOX.fixings)).default("standard"),
});
export type Drawer = z.infer<typeof drawerSchema>;

export const nominalLength = (depthAvailable: number) => [...LEGRABOX.lengths].reverse().find((l) => l + 3 <= depthAvailable) ?? 270;

/** Compatibility notes for one drawer; an empty list means the choice is consistent. */
export function checkDrawer(d: Drawer, ctx: { front: number; depth: number; frontThickness: number }): string[] {
  if (d.system === "frame") return [];
  const out: string[] = [], nl = d.length || nominalLength(ctx.depth);
  if (d.system === "legrabox_free" && d.side !== "C" && d.side !== "F") out.push("LEGRABOX free bestaat alleen in zijhoogte C en F.");
  if (d.system === "legrabox_pure" && d.design !== "none") out.push("Designelementen horen bij LEGRABOX free.");
  if (d.motion === "tipon") out.push("LEGRABOX heeft geïntegreerde BLUMOTION: kies TIP-ON BLUMOTION voor grepeloos openen.");
  if (d.load === "70" && nl < 450) out.push("70 kg-geleiders zijn er vanaf nominale lengte 450 mm.");
  if (nl + 3 > ctx.depth) out.push(`Nominale lengte ${nl} mm past niet: de kast biedt ${Math.floor(ctx.depth)} mm inbouwdiepte.`);
  if (ctx.front > 0 && LEGRABOX.sides[d.side].height + 15 > ctx.front) out.push(`Zijhoogte ${d.side} is te hoog voor een front van ${Math.round(ctx.front)} mm.`);
  if (d.gallery && d.side !== "M") out.push("De reling wordt gecombineerd met zijhoogte M.");
  if (d.fixing === "standard" && ctx.frontThickness < 15) out.push("Fronten van 8–14 mm vragen EXPANDO T.");
  if (d.fixing === "expando_t" && ctx.frontThickness > 14) out.push("EXPANDO T is bedoeld voor dunne fronten (8–14 mm).");
  if (d.motion === "servo") out.push("SERVO-DRIVE heeft een stroomaansluiting in de kast nodig.");
  return out;
}

/* ---------- configuration ---------- */

export const HINGES = {
  left: "Links scharnierend", right: "Rechts scharnierend", top: "Klep omhoog (HK)", bottom: "Klep omlaag", lift: "Liftdeur omhoog (HL)", fold: "Vouwklep (HF)",
  bifold_left: "Vouwdeur links", bifold_right: "Vouwdeur rechts", slide_left: "Schuifdeur naar links", slide_right: "Schuifdeur naar rechts", pocket_left: "Inschuifdeur links", pocket_right: "Inschuifdeur rechts",
} as const;
export const LOOKS = { panel: "Vlak front", frame: "Kaderfront", glass: "Glasdeur", appliance: "Apparaatfront" } as const;
export const ZONES = { doors: "Deuren", drawer: "Lade", open: "Open vak", fixed: "Vast front", appliance: "Inbouwapparaat" } as const;
export const APPLIANCES = { oven: "Oven", compact: "Compacte oven", microwave: "Magnetron", warming: "Warmhoudlade" } as const;
export const ACCESSORIES = {
  basket: "Uittrekmand", bottle_rack: "Flessenrek", spice_rack: "Kruidenrek", waste: "Afvalscheiding", cleaning: "Poetsmiddelenhouder", tray: "Bakplaatverdelers",
  carousel: "Draaicarrousel", lemans: "LeMans-uitdraaiplateaus", magic_corner: "Magic Corner", rail: "Kledingroede", plates: "Bordenrek", pans: "Pannenrooster",
} as const;
export const SHAPES = { box: "Rechte kast", blind_left: "Blinde hoek links", blind_right: "Blinde hoek rechts", L: "L-hoekkast", diagonal: "Diagonale hoekkast" } as const;
export const HANDLES = { model: "Volgens model", bar: "Stanggreep", knob: "Knop", grip: "Greeplijst (geïntegreerd)", edge: "Randgreep", none: "Grepeloos" } as const;
export const ROLES = { front: "Fronten", carcass: "Korpus buitenzijde", interior: "Binnenzijde", shelf: "Legplanken", back: "Achterwand", plinth: "Plint" } as const;
export const SHEENS = { material: "Volgens materiaal", matte: "Mat", satin: "Zijdeglans", gloss: "Hoogglans" } as const;
export const SHEEN_ROUGHNESS: Record<keyof typeof SHEENS, number | undefined> = { material: undefined, matte: 0.9, satin: 0.45, gloss: 0.12 };

/* Connections and fittings. Sizes are the common trade sizes; check them against the supplier's data before production. */
export const JOINTS = {
  dowel_cam: "Deuvels + excenterverbinders (demontabel)", dowel: "Houten deuvels 8 × 30 (verlijmd)", lamello: "Lamello-koekjes nr. 20 (verlijmd)", clamex: "Lamello Clamex P-14 (demontabel)",
  domino: "Domino 8 × 40 (verlijmd)", confirmat: "Confirmatschroeven 7 × 50", screw: "Spaanplaatschroeven 4 × 50", pocket: "Pocket-hole schroeven 4 × 32",
} as const;
export type JointKind = keyof typeof JOINTS;
/** What one connection position consumes. */
export const JOINT_ITEMS: Record<JointKind, string[]> = {
  dowel_cam: ["Excenterverbinder 15 mm met bout", "Deuvel 8 × 30 mm"], dowel: ["Deuvel 8 × 30 mm"], lamello: ["Lamello-koekje nr. 20"], clamex: ["Lamello Clamex P-14"],
  domino: ["Domino 8 × 40 mm"], confirmat: ["Confirmatschroef 7 × 50 mm"], screw: ["Spaanplaatschroef 4 × 50 mm"], pocket: ["Pocket-hole schroef 4 × 32 mm"],
};
export const BACKS = { groove: "In groef (geen bevestiging)", nailed: "Genageld of geniet", screwed: "Opgeschroefd", rebate: "In sponning geschroefd" } as const;
export const HINGE_TYPES = {
  clip110: "Potscharnier 110° opliggend", clip110_half: "Potscharnier 110° half opliggend", clip_inset: "Potscharnier 110° inliggend", wide155: "Wijdhoekscharnier 155°", wide170: "Wijdhoekscharnier 170°",
  glass: "Glasdeurscharnier", blind: "Scharnier voor blinde hoek", angle45: "Hoekscharnier 45°",
} as const;

export const HINGE_FINISHES = { onyx: "Onyx black (ONYX)", nickel: "Nikkel" } as const;
export const HINGE_PLATES = { plate_horizontal_0: "Montageplaat horizontaal (0 mm)", plate_horizontal_3: "Montageplaat horizontaal (+3 mm)", plate_cross_0: "Montageplaat kruismontage (0 mm)" } as const;
export const HINGE_COVERS = { cover_standard: "Afdekkap standaard", cover_branded: "Afdekkap met Blum logo", cover_none: "Geen afdekkap" } as const;
export const HINGE_SYSTEMS = {
  cliptop_blumotion_110: { label: "CLIP top BLUMOTION 110°", angle: 110, blumotion: true, tipon: false, mounting: "screw_on" },
  cliptop_110: { label: "CLIP top 110°", angle: 110, blumotion: false, tipon: false, mounting: "screw_on" },
  cliptop_blumotion_155: { label: "CLIP top BLUMOTION 155° (0-protrusion)", angle: 155, blumotion: true, tipon: false, mounting: "screw_on" },
  cliptop_155: { label: "CLIP top 155°", angle: 155, blumotion: false, tipon: false, mounting: "screw_on" },
} as const;
export type HingeSystemId = keyof typeof HINGE_SYSTEMS;
export type HingeFinishId = keyof typeof HINGE_FINISHES;
export const HINGE_COMBINATIONS = [
  { id: "comb_blum_110_onyx_h", name: "CLIP top BLUMOTION 110° + horizontale montageplaat + afdekkap (ONYX)", system: "cliptop_blumotion_110", finish: "onyx", plate: "plate_horizontal_0", cover: "cover_standard", article: "71B3550 / 173H7100 / 70.1503" },
  { id: "comb_blum_110_nickel_h", name: "CLIP top BLUMOTION 110° + horizontale montageplaat + afdekkap (Nikkel)", system: "cliptop_blumotion_110", finish: "nickel", plate: "plate_horizontal_0", cover: "cover_standard", article: "71B3550 / 173H7100 / 70.1503" },
  { id: "comb_blum_110_onyx_h3", name: "CLIP top BLUMOTION 110° + montageplaat +3mm (ONYX)", system: "cliptop_blumotion_110", finish: "onyx", plate: "plate_horizontal_3", cover: "cover_standard", article: "71B3550 / 173H7130 / 70.1503" },
  { id: "comb_blum_110_nickel_h3", name: "CLIP top BLUMOTION 110° + montageplaat +3mm (Nikkel)", system: "cliptop_blumotion_110", finish: "nickel", plate: "plate_horizontal_3", cover: "cover_standard", article: "71B3550 / 173H7130 / 70.1503" },
  { id: "comb_blum_110_plain_onyx", name: "CLIP top 110° + horizontale montageplaat (ONYX)", system: "cliptop_110", finish: "onyx", plate: "plate_horizontal_0", cover: "cover_standard", article: "71T3550 / 173H7100 / 70.1503" },
  { id: "comb_blum_110_plain_nickel", name: "CLIP top 110° + horizontale montageplaat (Nikkel)", system: "cliptop_110", finish: "nickel", plate: "plate_horizontal_0", cover: "cover_standard", article: "71T3550 / 173H7100 / 70.1503" },
  { id: "comb_blum_155_onyx", name: "CLIP top BLUMOTION 155° + montageplaat (ONYX)", system: "cliptop_blumotion_155", finish: "onyx", plate: "plate_horizontal_0", cover: "cover_standard", article: "71B7550 / 173H7100 / 70.1503" },
  { id: "comb_blum_155_nickel", name: "CLIP top BLUMOTION 155° + montageplaat (Nikkel)", system: "cliptop_blumotion_155", finish: "nickel", plate: "plate_horizontal_0", cover: "cover_standard", article: "71B7550 / 173H7100 / 70.1503" },
] as const;
export const LEGS = { adjustable: "Stelpoten", fixed: "Vaste sokkel", none: "Geen" } as const;
export const HANGERS = { hidden: "Verdekte ophangbeugels + rail", visible: "Zichtbare ophangbeugels", screws: "Rechtstreeks geschroefd" } as const;
export const HANDLE_FITS = { auto: "Variabel · volgt de frontmaat", fixed: "Vaste lengte", full: "Over de volledige frontmaat" } as const;
export const QTY_MODES = { fixed: "Vast aantal", door: "Per deur", drawer: "Per lade", front: "Per front", shelf: "Per legplank", hinge: "Per scharnier", width: "Per meter breedte", height: "Per meter hoogte" } as const;

const id = z.string().min(1).max(40);
/** "Up to this size (mm) → this many". The last row also covers everything larger. */
const sizeRule = z.object({ upTo: z.number().min(50).max(5000), count: z.number().int().min(1).max(12) });
export type SizeRule = z.infer<typeof sizeRule>;
export const HINGE_GUIDE: SizeRule[] = [{ upTo: 900, count: 2 }, { upTo: 1600, count: 3 }, { upTo: 2000, count: 4 }, { upTo: 2400, count: 5 }, { upTo: 5000, count: 6 }];
export const JOINT_GUIDE: SizeRule[] = [{ upTo: 300, count: 2 }, { upTo: 450, count: 3 }, { upTo: 600, count: 4 }, { upTo: 5000, count: 5 }];
const ordered = (rules: SizeRule[]) => [...rules].sort((a, b) => a.upTo - b.upTo);
/** Count for a size: the first row the size fits in, otherwise the last row. */
export function ruleCount(rules: SizeRule[], value: number): number {
  const rows = ordered(rules);
  return (rows.find((r) => value <= r.upTo) ?? rows[rows.length - 1])?.count ?? 0;
}
/** The same table as a price formula over `expr` (a size in mm). */
export function ruleFormula(rules: SizeRule[], expr: string): string {
  const rows = ordered(rules); let out = String(rows[rows.length - 1]?.count ?? 0);
  for (let i = rows.length - 2; i >= 0; i--) out = `IF(${expr} <= ${rows[i]!.upTo}, ${rows[i]!.count}, ${out})`;
  return out;
}
export const OWN_ROLES = { interior: "Korpusplaat", carcass: "Zichtzijde korpus", shelf: "Legplank", front: "Front", back: "Achterwandplaat", plinth: "Plint", metal: "Metaal", glass: "Glas" } as const;
export const doorSchema = z.object({ id, hinge: z.enum(keys(HINGES)).default("left"), look: z.enum(keys(LOOKS)).default("panel"), share: z.number().min(0.1).max(10).default(1), angle: z.number().min(30).max(170).default(110) });
export const zoneSchema = z.object({
  id, kind: z.enum(keys(ZONES)).default("doors"),
  /** Front height (mm); 0 shares the remaining height evenly. */
  height: z.number().min(0).max(3000).default(0),
  doors: z.array(doorSchema).max(6).default([]),
  drawer: drawerSchema.prefault({}),
  /** Drawers side by side in this zone. */
  columns: z.number().int().min(1).max(4).default(1),
  appliance: z.enum(keys(APPLIANCES)).default("oven"),
});
const constructionSchema = z.object({
  side: z.number().min(8).max(50).default(18), top: z.number().min(8).max(50).default(18), bottom: z.number().min(8).max(50).default(18),
  back: z.number().min(3).max(25).default(8), shelf: z.number().min(6).max(40).default(18), front: z.number().min(8).max(40).default(19),
  plinthHeight: z.number().min(0).max(300).default(100), plinthRecess: z.number().min(0).max(200).default(50),
  gap: z.number().min(0).max(20).default(3),
  left: z.boolean().default(true), right: z.boolean().default(true), bottomPanel: z.boolean().default(true), backPanel: z.boolean().default(true),
  topPanel: z.enum(["panel", "rails", "none"]).default("panel"), reinforcement: z.boolean().default(false),
});
const interiorSchema = z.object({
  shelves: z.array(z.object({ id, y: z.number().min(0).max(3000), inset: z.number().min(0).max(600).default(0), fixed: z.boolean().default(false), glass: z.boolean().default(false) })).max(30).default([]),
  dividers: z.array(z.object({ id, x: z.number().min(0).max(3000) })).max(10).default([]),
  inner: z.array(z.object({ id, y: z.number().min(0).max(3000), drawer: drawerSchema.prefault({}), front: z.enum(["none", "panel", "glass"]).default("panel") })).max(12).default([]),
  accessories: z.array(z.object({ id, kind: z.enum(keys(ACCESSORIES)), y: z.number().min(0).max(3000).default(0) })).max(20).default([]),
});
export const cabinetConfigSchema = z.object({
  /** Preset key this configuration started from. */
  type: z.string().max(60).default("custom"),
  name: z.string().max(120).default(""),
  shape: z.enum(keys(SHAPES)).default("box"),
  /** Width hidden in the corner (blind shapes) or depth of the legs (L and diagonal); 0 = automatic. */
  corner: z.number().min(0).max(1500).default(0),
  construction: constructionSchema.prefault({}),
  /** Front zones from top to bottom. */
  zones: z.array(zoneSchema).max(16).default([]),
  interior: interiorSchema.prefault({}),
  hardware: z.object({
    handle: z.enum(keys(HANDLES)).default("model"), position: z.enum(["auto", "top", "middle", "bottom"]).default("auto"), direction: z.enum(["auto", "horizontal", "vertical"]).default("auto"),
    softClose: z.boolean().default(true), pushToOpen: z.boolean().default(false),
    /** Handle size: variable with the front, a fixed length, or over the full front. */
    handleFit: z.enum(keys(HANDLE_FITS)).default("auto"), handleLength: z.number().min(20).max(2400).default(192), handleInset: z.number().min(0).max(300).default(45),
    hinge: z.enum(keys(HINGE_TYPES)).default("clip110"),
    /** Hinges per door; 0 follows the door height. */
    hingeCount: z.number().int().min(0).max(8).default(0), hingeEdge: z.number().min(40).max(300).default(90),
    /** Hinges by door height when the count is variable; empty uses the usual guide. */
    hingeRules: z.array(sizeRule).max(8).default([]),
    /** Doors at least this wide get one extra hinge; 0 switches it off. */
    hingeWide: z.number().min(0).max(2000).default(0),
    hingeSystem: z.string().max(60).default("cliptop_blumotion_110"),
    hingeFinish: z.enum(["onyx", "nickel"]).default("onyx"),
    hingePlate: z.string().max(60).default("plate_horizontal_0"),
    hingeCover: z.string().max(60).default("cover_standard"),
    hingeCupDia: z.number().min(20).max(60).default(35),
    hingeCupDepth: z.number().min(8).max(20).default(12.5),
    hingeTab: z.number().min(0).max(20).default(3),
    hingeScrewSpacing: z.number().min(20).max(80).default(45),
    hingePlateHoleSpacing: z.number().min(20).max(64).default(32),
    hingePlateFrontOffset: z.number().min(10).max(80).default(37),
    /** Hardware-list line → article from the hardware catalogue. */
    articles: z.record(z.string().max(200), z.string().uuid()).default({}),
    legs: z.enum(keys(LEGS)).default("adjustable"), hanger: z.enum(keys(HANGERS)).default("hidden"),
    /** Own fittings: a fixed number, or a number that follows doors, drawers, shelves, hinges or size. */
    extra: z.array(z.object({ id, name: z.string().max(80).default("Beslag"), hardwareId: z.string().uuid().nullable().default(null), mode: z.enum(keys(QTY_MODES)).default("fixed"), qty: z.number().min(0).max(500).default(1) })).max(30).default([]),
  }).prefault({}),
  joinery: z.object({
    carcass: z.enum(keys(JOINTS)).default("dowel_cam"), shelves: z.enum(keys(JOINTS)).default("dowel"), back: z.enum(keys(BACKS)).default("groove"),
    /** Distance of the first connection from the panel edge and the largest spacing between connections (mm). */
    first: z.number().min(32).max(200).default(50), pitch: z.number().min(32).max(800).default(160),
    /** Connections per joint by its length; empty spaces them by `pitch`. */
    rules: z.array(sizeRule).max(8).default([]),
  }).prefault({}),
  finish: z.object({ sheen: z.enum(keys(SHEENS)).default("material"), grain: z.enum(["vertical", "horizontal"]).default("vertical"), edge: z.string().max(20).default("") }).prefault({}),
  /** Colour per component (see ROLES) that replaces the linked material. */
  colors: z.record(z.string(), z.string().max(20)).default({}),
  /** Per-part overrides, in cabinet-local millimetres, applied to generated geometry. */
  partOverrides: z.record(z.string(), z.object({
    pos: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).optional(),
    size: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]).optional(),
    ry: z.number().finite().optional(),
    color: z.string().max(20).optional(),
    attachment: z.object({ parentPartId: z.string().min(1).max(100), offset: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]) }).optional(),
    hidden: z.boolean().optional(),
  })).default({}),
  /** Own loose parts (extra panels, rails, fillers), in cabinet-local millimetres; drawn with id "own-<id>". */
  extraParts: z.array(z.object({
    id, name: z.string().max(60).default("Paneel"), role: z.enum(keys(OWN_ROLES)).default("interior"),
    size: z.tuple([z.number().positive().max(4000), z.number().positive().max(4000), z.number().positive().max(4000)]),
    pos: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]), ry: z.number().finite().default(0),
  })).max(40).default([]),
});
export type CabinetConfig = z.infer<typeof cabinetConfigSchema>;
export type Zone = z.infer<typeof zoneSchema>;
export type Door = z.infer<typeof doorSchema>;
export type Hinge = Door["hinge"];
export type Mount = "floor" | "wall" | "tall";
export const LIMITS = { w: [100, 3000], h: [100, 3000], d: [100, 1200] } as const;
export const nid = () => Math.random().toString(36).slice(2, 10);

type DrawerIn = z.input<typeof drawerSchema>;
type ZoneIn = { kind: Zone["kind"]; height?: number; doors?: { hinge: Hinge; look?: Door["look"]; share?: number; angle?: number }[]; drawer?: DrawerIn; columns?: number; appliance?: Zone["appliance"] };
type ConfigIn = {
  shape?: CabinetConfig["shape"]; corner?: number; zones: ZoneIn[]; shelves?: number[]; construction?: z.input<typeof constructionSchema>;
  inner?: { y: number; drawer?: DrawerIn; front?: "none" | "panel" | "glass" }[]; accessories?: { kind: keyof typeof ACCESSORIES; y?: number }[];
  hardware?: z.input<typeof cabinetConfigSchema>["hardware"]; dividers?: number[];
};
/** Fills in defaults and stable ids so the same input always gives the same component ids. */
function make(type: string, name: string, c: ConfigIn): CabinetConfig {
  return cabinetConfigSchema.parse({
    type, name, shape: c.shape ?? "box", corner: c.corner ?? 0, construction: c.construction ?? {}, hardware: c.hardware ?? {},
    zones: c.zones.map((z, i) => ({ ...z, id: `z${i}`, doors: (z.doors ?? []).map((d, j) => ({ ...d, id: `z${i}d${j}` })) })),
    interior: {
      shelves: (c.shelves ?? []).map((y, i) => ({ id: `s${i}`, y })), dividers: (c.dividers ?? []).map((x, i) => ({ id: `v${i}`, x })),
      inner: (c.inner ?? []).map((d, i) => ({ ...d, id: `i${i}` })), accessories: (c.accessories ?? []).map((a, i) => ({ ...a, id: `a${i}` })),
    },
  });
}
const doors = (hinges: Hinge[], height = 0, look: Door["look"] = "panel"): ZoneIn => ({ kind: "doors", height, doors: hinges.map((hinge) => ({ hinge, look })) });
const drawer = (side: SideHeight, height = 0, extra: DrawerIn = {}): ZoneIn => ({ kind: "drawer", height, drawer: { side, ...extra } });
/** Evenly spread heights (mm above the cabinet floor) for n shelves in a clear height. */
export const spread = (n: number, clear: number) => Array.from({ length: n }, (_, i) => Math.round((clear * (i + 1)) / (n + 1)));

/* ---------- cabinet types (Dutch) ---------- */

type Dims = { w: number; h: number; d: number };
export type Preset = { key: string; name: string; group: "Onderkasten" | "Hoge kasten" | "Bovenkasten" | "Hoekkasten"; mount: Mount; w: number; h?: number; d?: number; cfg: (dims: Dims) => ConfigIn };
const inner = (h: number) => Math.max(200, h - 140);
const pair = (w: number): Hinge[] => (w > 600 ? ["left", "right"] : ["left"]);
export const PRESETS: Preset[] = [
  { key: "onder_1deur", name: "Onderkast 1 deur", group: "Onderkasten", mount: "floor", w: 600, cfg: ({ h }) => ({ zones: [doors(["left"])], shelves: spread(1, inner(h)) }) },
  { key: "onder_2deuren", name: "Onderkast 2 deuren", group: "Onderkasten", mount: "floor", w: 800, cfg: ({ h }) => ({ zones: [doors(["left", "right"])], shelves: spread(1, inner(h)) }) },
  { key: "onder_lade_deur", name: "Onderkast lade + deur", group: "Onderkasten", mount: "floor", w: 600, cfg: ({ h }) => ({ zones: [drawer("M", 140), doors(["left"])], shelves: [Math.round(inner(h) * 0.4)] }) },
  { key: "onder_lade_2deuren", name: "Onderkast lade + 2 deuren", group: "Onderkasten", mount: "floor", w: 900, cfg: ({ h }) => ({ zones: [drawer("M", 140), doors(["left", "right"])], shelves: [Math.round(inner(h) * 0.4)] }) },
  { key: "onder_2laden_2deuren", name: "Onderkast 2 laden naast elkaar + 2 deuren", group: "Onderkasten", mount: "floor", w: 1000, cfg: ({ h }) => ({ zones: [{ ...drawer("M", 140), columns: 2 }, doors(["left", "right"])], shelves: [Math.round(inner(h) * 0.4)] }) },
  { key: "laden_2", name: "Pannenladekast 2 laden", group: "Onderkasten", mount: "floor", w: 800, cfg: () => ({ zones: [drawer("F", 0, { insert: "pans", load: "70" }), drawer("F", 0, { load: "70" })] }) },
  { key: "laden_3", name: "Ladekast 3 laden", group: "Onderkasten", mount: "floor", w: 600, cfg: () => ({ zones: [drawer("M", 140, { insert: "cutlery" }), drawer("C"), drawer("C", 0, { insert: "plates" })] }) },
  { key: "laden_4", name: "Ladekast 4 laden", group: "Onderkasten", mount: "floor", w: 600, cfg: () => ({ zones: [drawer("M", 140, { insert: "cutlery" }), drawer("M", 140, { insert: "dividers" }), drawer("C"), drawer("C")] }) },
  { key: "laden_5", name: "Ladekast 5 laden", group: "Onderkasten", mount: "floor", w: 500, cfg: () => ({ zones: [drawer("N"), drawer("N"), drawer("N"), drawer("M"), drawer("M")] }) },
  { key: "laden_binnenlade", name: "Ladekast met binnenlade", group: "Onderkasten", mount: "floor", w: 600, cfg: ({ h }) => ({ zones: [drawer("C"), drawer("F")], inner: [{ y: Math.round(inner(h) * 0.72), drawer: { side: "M", insert: "cutlery" }, front: "panel" }] }) },
  { key: "spoelkast", name: "Spoelkast 2 deuren", group: "Onderkasten", mount: "floor", w: 800, cfg: () => ({ zones: [doors(["left", "right"])], construction: { topPanel: "rails" }, accessories: [{ kind: "cleaning", y: 0 }] }) },
  { key: "spoelkast_lade", name: "Spoelkast met uittreklade en afval", group: "Onderkasten", mount: "floor", w: 600, cfg: () => ({ zones: [{ kind: "fixed", height: 140 }, drawer("C", 0, { insert: "waste", load: "70" })], construction: { topPanel: "rails" } }) },
  { key: "kookplaatkast", name: "Kookplaatkast met laden", group: "Onderkasten", mount: "floor", w: 800, cfg: () => ({ zones: [{ kind: "fixed", height: 100 }, drawer("C", 0, { insert: "pans" }), drawer("F", 0, { load: "70" })], construction: { topPanel: "rails" } }) },
  { key: "ovenonderkast", name: "Ovenonderkast met lade", group: "Onderkasten", mount: "floor", w: 600, cfg: () => ({ zones: [{ kind: "appliance", appliance: "oven", height: 595 }, drawer("N")], construction: { topPanel: "rails" } }) },
  { key: "vaatwasser", name: "Vaatwasserkast (geïntegreerd)", group: "Onderkasten", mount: "floor", w: 600, cfg: () => ({ zones: [{ kind: "doors", doors: [{ hinge: "bottom", look: "appliance", angle: 90 }] }], construction: { topPanel: "none", bottomPanel: false, backPanel: false } }) },
  { key: "apparaat_onder", name: "Apparatenonderkast (compacte oven)", group: "Onderkasten", mount: "floor", w: 600, cfg: () => ({ zones: [{ kind: "appliance", appliance: "compact", height: 455 }, drawer("M")], construction: { topPanel: "rails" } }) },
  { key: "open_onder", name: "Open onderkast", group: "Onderkasten", mount: "floor", w: 400, cfg: ({ h }) => ({ zones: [{ kind: "open" }], shelves: spread(2, inner(h)) }) },
  { key: "uittrek_onder", name: "Uittrekkast met manden", group: "Onderkasten", mount: "floor", w: 300, cfg: () => ({ zones: [drawer("M", 0, { system: "frame", insert: "pantry" })] }) },
  { key: "flessenkast", name: "Flessen- en kruidenkast", group: "Onderkasten", mount: "floor", w: 150, cfg: () => ({ zones: [drawer("M", 0, { system: "frame", insert: "bottles" })] }) },
  { key: "afvalkast", name: "Afvalsorteerkast", group: "Onderkasten", mount: "floor", w: 450, cfg: ({ h }) => ({ zones: [drawer("C", 0, { insert: "waste", load: "70" })], inner: [{ y: Math.round(inner(h) * 0.75), drawer: { side: "N" }, front: "panel" }] }) },
  { key: "bakplaatkast", name: "Bakplatenkast", group: "Onderkasten", mount: "floor", w: 300, cfg: () => ({ zones: [doors(["left"])], accessories: [{ kind: "tray" }] }) },
  { key: "onder_maat", name: "Onderkast op maat", group: "Onderkasten", mount: "floor", w: 370, cfg: ({ h }) => ({ zones: [doors(["left"])], shelves: spread(1, inner(h)) }) },

  { key: "hoog_1deur", name: "Hoge kast 1 deur", group: "Hoge kasten", mount: "tall", w: 600, cfg: ({ h }) => ({ zones: [doors(["left"])], shelves: spread(5, inner(h)) }) },
  { key: "hoog_2deuren", name: "Hoge kast 2 deuren boven elkaar", group: "Hoge kasten", mount: "tall", w: 600, cfg: ({ h }) => ({ zones: [doors(["left"]), doors(["left"], 780)], shelves: spread(5, inner(h)) }) },
  { key: "hoog_4deuren", name: "Hoge kast 4 deuren", group: "Hoge kasten", mount: "tall", w: 1000, cfg: ({ h }) => ({ zones: [doors(["left", "right"]), doors(["left", "right"], 780)], shelves: spread(5, inner(h)) }) },
  { key: "voorraadkast", name: "Voorraadkast met binnenladen", group: "Hoge kasten", mount: "tall", w: 600, cfg: ({ h }) => ({ zones: [doors(["left"])], shelves: [Math.round(inner(h) * 0.62), Math.round(inner(h) * 0.8)], inner: [0, 1, 2, 3].map((i) => ({ y: 20 + i * Math.round(inner(h) * 0.14), drawer: { side: "C" as const, system: "legrabox_free" as const, design: "glass" as const }, front: "glass" as const })) }) },
  { key: "apothekerskast", name: "Apothekerskast", group: "Hoge kasten", mount: "tall", w: 300, cfg: () => ({ zones: [drawer("M", 0, { system: "frame", insert: "pantry" })] }) },
  { key: "koelkast", name: "Koelkastombouw (geïntegreerd)", group: "Hoge kasten", mount: "tall", w: 600, cfg: () => ({ zones: [{ kind: "doors", doors: [{ hinge: "right", look: "appliance" }] }], construction: { backPanel: false } }) },
  { key: "vriezer", name: "Vrieskastombouw (geïntegreerd)", group: "Hoge kasten", mount: "tall", w: 600, cfg: () => ({ zones: [{ kind: "doors", doors: [{ hinge: "left", look: "appliance" }] }], construction: { backPanel: false } }) },
  { key: "koel_vries", name: "Koel-vriescombinatie", group: "Hoge kasten", mount: "tall", w: 600, cfg: () => ({ zones: [{ kind: "doors", doors: [{ hinge: "right", look: "appliance" }] }, { kind: "doors", height: 720, doors: [{ hinge: "right", look: "appliance" }] }], construction: { backPanel: false } }) },
  { key: "ovenkast", name: "Hoge ovenkast", group: "Hoge kasten", mount: "tall", w: 600, cfg: ({ h }) => ({ zones: [doors(["left"]), { kind: "appliance", appliance: "oven", height: 595 }, drawer("C", 200), drawer("C", 200), drawer("C", 200)], shelves: [Math.round(inner(h) * 0.85)] }) },
  { key: "oven_magnetron", name: "Oven- en magnetronkast", group: "Hoge kasten", mount: "tall", w: 600, cfg: ({ h }) => ({ zones: [doors(["top"]), { kind: "appliance", appliance: "microwave", height: 380 }, { kind: "appliance", appliance: "oven", height: 595 }, drawer("C", 250), drawer("F", 300)], shelves: [Math.round(inner(h) * 0.88)] }) },
  { key: "oven_compact", name: "Oven + compacte oven met warmhoudlade", group: "Hoge kasten", mount: "tall", w: 600, cfg: () => ({ zones: [doors(["top"]), { kind: "appliance", appliance: "compact", height: 455 }, { kind: "appliance", appliance: "oven", height: 595 }, { kind: "appliance", appliance: "warming", height: 140 }, drawer("F")] }) },
  { key: "hoog_laden", name: "Hoge kast met laden onder", group: "Hoge kasten", mount: "tall", w: 600, cfg: ({ h }) => ({ zones: [doors(["left"]), drawer("M", 140), drawer("C", 280), drawer("F", 360)], shelves: [0.5, 0.65, 0.8].map((k) => Math.round(inner(h) * k)) }) },
  { key: "hoog_open", name: "Hoge kast met open vak", group: "Hoge kasten", mount: "tall", w: 600, cfg: ({ h }) => ({ zones: [doors(["left"]), { kind: "open", height: 450 }, doors(["left"], 780)], shelves: [0.2, 0.41, 0.63, 0.8].map((k) => Math.round(inner(h) * k)) }) },
  { key: "hoog_uittrek", name: "Hoge kast met uittreksysteem", group: "Hoge kasten", mount: "tall", w: 450, cfg: ({ h }) => ({ zones: [doors(["left"])], accessories: [0, 1, 2, 3, 4].map((i) => ({ kind: "basket" as const, y: 30 + i * Math.round(inner(h) / 5.4) })) }) },
  { key: "bezemkast", name: "Bezemkast", group: "Hoge kasten", mount: "tall", w: 400, cfg: ({ h }) => ({ zones: [doors(["left"])], shelves: [Math.round(inner(h) * 0.85)], accessories: [{ kind: "cleaning", y: 0 }] }) },
  { key: "garderobe", name: "Hoge kast met kledingroede", group: "Hoge kasten", mount: "tall", w: 800, cfg: ({ h }) => ({ zones: [doors(["left", "right"])], shelves: [Math.round(inner(h) * 0.88)], accessories: [{ kind: "rail", y: Math.round(inner(h) * 0.82) }] }) },

  { key: "boven_1deur", name: "Bovenkast 1 deur", group: "Bovenkasten", mount: "wall", w: 600, cfg: ({ h }) => ({ zones: [doors(["left"])], shelves: spread(2, h - 36) }) },
  { key: "boven_2deuren", name: "Bovenkast 2 deuren", group: "Bovenkasten", mount: "wall", w: 800, cfg: ({ h }) => ({ zones: [doors(["left", "right"])], shelves: spread(2, h - 36) }) },
  { key: "boven_klep", name: "Klepkast omhoog (AVENTOS HK)", group: "Bovenkasten", mount: "wall", w: 900, h: 360, cfg: () => ({ zones: [doors(["top"])] }) },
  { key: "boven_vouwklep", name: "Vouwklepkast (AVENTOS HF)", group: "Bovenkasten", mount: "wall", w: 900, cfg: ({ h }) => ({ zones: [doors(["fold"])], shelves: spread(1, h - 36) }) },
  { key: "boven_lift", name: "Liftkast (AVENTOS HL)", group: "Bovenkasten", mount: "wall", w: 600, h: 400, cfg: () => ({ zones: [doors(["lift"])] }) },
  { key: "boven_vouwdeur", name: "Bovenkast met vouwdeuren", group: "Bovenkasten", mount: "wall", w: 800, cfg: ({ h }) => ({ zones: [doors(["bifold_left"])], shelves: spread(2, h - 36) }) },
  { key: "boven_schuif", name: "Bovenkast met schuifdeuren", group: "Bovenkasten", mount: "wall", w: 1200, cfg: ({ h }) => ({ zones: [doors(["slide_right", "slide_left"])], shelves: spread(1, h - 36), hardware: { handle: "grip" } }) },
  { key: "boven_open", name: "Open bovenkast", group: "Bovenkasten", mount: "wall", w: 600, cfg: ({ h }) => ({ zones: [{ kind: "open" }], shelves: spread(2, h - 36) }) },
  { key: "boven_glas", name: "Vitrinekast met glasdeuren", group: "Bovenkasten", mount: "wall", w: 800, cfg: ({ h }) => ({ zones: [doors(["left", "right"], 0, "glass")], shelves: spread(2, h - 36) }) },
  { key: "boven_schappen", name: "Bovenkast met extra legplanken", group: "Bovenkasten", mount: "wall", w: 600, cfg: ({ h }) => ({ zones: [doors(["left"])], shelves: spread(4, h - 36) }) },
  { key: "boven_afzuig", name: "Afzuigkapkast", group: "Bovenkasten", mount: "wall", w: 600, cfg: () => ({ zones: [doors(["top"])], construction: { bottomPanel: false } }) },
  { key: "boven_kruiden", name: "Bovenkast met kruidenrek", group: "Bovenkasten", mount: "wall", w: 400, cfg: ({ h }) => ({ zones: [doors(["left"])], shelves: [Math.round((h - 36) * 0.6)], accessories: [{ kind: "spice_rack", y: 0 }] }) },
  { key: "boven_maat", name: "Bovenkast op maat", group: "Bovenkasten", mount: "wall", w: 450, cfg: ({ h }) => ({ zones: [doors(["left"])], shelves: spread(2, h - 36) }) },

  { key: "hoek_blind", name: "Blinde hoekonderkast", group: "Hoekkasten", mount: "floor", w: 1000, cfg: ({ h }) => ({ shape: "blind_left", corner: 500, zones: [doors(["right"])], shelves: spread(1, inner(h)) }) },
  { key: "hoek_l", name: "L-hoekonderkast", group: "Hoekkasten", mount: "floor", w: 900, d: 900, cfg: ({ h }) => ({ shape: "L", zones: [doors(["right"])], shelves: spread(1, inner(h)) }) },
  { key: "hoek_diagonaal", name: "Diagonale hoekonderkast", group: "Hoekkasten", mount: "floor", w: 900, d: 900, cfg: ({ h }) => ({ shape: "diagonal", zones: [doors(["right"])], shelves: spread(1, inner(h)) }) },
  { key: "hoek_carrousel", name: "Hoekonderkast met draaicarrousel", group: "Hoekkasten", mount: "floor", w: 900, d: 900, cfg: () => ({ shape: "L", zones: [doors(["right"])], accessories: [{ kind: "carousel" }] }) },
  { key: "hoek_lemans", name: "Hoekonderkast LeMans", group: "Hoekkasten", mount: "floor", w: 1000, cfg: () => ({ shape: "blind_left", corner: 500, zones: [doors(["right"])], accessories: [{ kind: "lemans" }] }) },
  { key: "hoek_magic", name: "Hoekonderkast Magic Corner", group: "Hoekkasten", mount: "floor", w: 1000, cfg: () => ({ shape: "blind_left", corner: 500, zones: [doors(["right"])], accessories: [{ kind: "magic_corner" }] }) },
  { key: "hoek_boven", name: "Hoekbovenkast (L-vorm)", group: "Hoekkasten", mount: "wall", w: 600, d: 600, cfg: ({ h }) => ({ shape: "L", zones: [doors(["right"])], shelves: spread(2, h - 36) }) },
  { key: "hoek_boven_diagonaal", name: "Diagonale hoekbovenkast", group: "Hoekkasten", mount: "wall", w: 600, d: 600, cfg: ({ h }) => ({ shape: "diagonal", zones: [doors(["right"])], shelves: spread(2, h - 36) }) },
  { key: "hoek_boven_blind", name: "Blinde hoekbovenkast", group: "Hoekkasten", mount: "wall", w: 800, cfg: ({ h }) => ({ shape: "blind_left", corner: 320, zones: [doors(["right"])], shelves: spread(2, h - 36) }) },
  { key: "hoek_hoog", name: "Hoge hoekkast", group: "Hoekkasten", mount: "tall", w: 1000, cfg: ({ h }) => ({ shape: "blind_left", corner: 500, zones: [doors(["right"])], shelves: spread(5, inner(h)) }) },
];
export const PRESET_GROUPS = ["Onderkasten", "Hoge kasten", "Bovenkasten", "Hoekkasten"] as const;
export const presetConfig = (p: Preset, dims: Dims): CabinetConfig => make(p.key, p.name, p.cfg(dims));

/* ---------- Dutch names for library cabinets ---------- */

const NL: [RegExp, string][] = [
  [/^Base unit drawer \+ door/i, "Onderkast lade + deur"], [/^Base unit 1 door/i, "Onderkast 1 deur"], [/^Base unit 2 doors/i, "Onderkast 2 deuren"], [/^Blind corner base/i, "Blinde hoekonderkast"],
  [/^Dishwasher front/i, "Vaatwasserfront"], [/^Pan drawer unit 2 drawers/i, "Pannenladekast 2 laden"], [/^Drawer unit (\d) drawers/i, "Ladekast $1 laden"], [/^End panel base/i, "Zijwand onderkast"],
  [/^End panel tall/i, "Zijwand hoge kast"], [/^Filler panel/i, "Passtuk"], [/^L-corner base/i, "L-hoekonderkast"], [/^Plinth/i, "Plint"], [/^Sink base unit/i, "Spoelkast"],
  [/^Broom cupboard/i, "Bezemkast"], [/^Fridge housing/i, "Koelkastombouw"], [/^Oven \+ microwave housing/i, "Oven- en magnetronkast"], [/^Oven housing/i, "Hoge ovenkast"], [/^Tall larder/i, "Hoge voorraadkast"],
  [/^Tall pantry with drawers/i, "Hoge voorraadkast met laden"], [/^Corner wall unit/i, "Hoekbovenkast"], [/^Floating shelf/i, "Zwevende wandplank"], [/^Glass wall unit/i, "Vitrinekast"], [/^Open shelf unit/i, "Open bovenkast"],
  [/^Under-cabinet LED strip/i, "LED-strip onder bovenkast"], [/^Wall unit lift-up/i, "Klepkast omhoog"], [/^Wall unit 1 door/i, "Bovenkast 1 deur"], [/^Wall unit 2 doors/i, "Bovenkast 2 deuren"],
  [/^Quartz worktop/i, "Kwarts werkblad"], [/^Solid oak worktop/i, "Massief eiken werkblad"], [/^Countertop/i, "Werkblad"], [/^Worktop/i, "Werkblad"],
];
export const NL_MOUNT: Record<string, string> = { all: "Alle artikelen", floor: "Onderkasten", wall: "Bovenkasten", tall: "Hoge kasten", worktop: "Werkbladen", free: "Vrijstaand" };
/** Dutch display name for a starter-library cabinet; names that are already Dutch or custom pass through. */
export function dutchName(name: string): string {
  for (const [from, to] of NL) if (from.test(name)) return name.replace(from, to);
  return name;
}
export const cabinetName = (item: { config?: CabinetConfig | null | undefined; snapshot: { name: string } }) => item.config?.name || dutchName(item.snapshot.name);

/** The configuration of a library cabinet that has not been configured yet, from its catalogue data. */
export function deriveConfig(s: Snapshot, dims: Dims): CabinetConfig {
  const n = s.name, wall = s.mount === "wall", tall = s.mount === "tall", clear = wall ? dims.h - 36 : inner(dims.h);
  const shelves = spread(Math.min(12, s.shelf_count), clear), name = dutchName(n), is = (re: RegExp) => re.test(n);
  let c: ConfigIn;
  if (wall) {
    if (is(/lift|klep/i)) c = { zones: [doors(["top"])], shelves };
    else if (is(/corner|hoek/i)) c = { shape: "L", zones: [doors(["right"])], shelves };
    else if (is(/open|shelf|plank/i) || (s.door_count === 0 && s.drawer_count === 0)) c = { zones: [{ kind: "open" }], shelves };
    else c = { zones: [doors(s.door_count > 1 ? ["left", "right"] : ["left"], 0, is(/glass|glas|vitrine/i) ? "glass" : "panel")], shelves };
  } else if (tall) {
    const low = Array.from({ length: Math.min(6, s.drawer_count) }, () => drawer("C", s.drawer_count > 2 ? 190 : 300));
    if (is(/oven|microwave|magnetron/i)) c = { zones: [doors(["top"]), ...(is(/microwave|magnetron/i) ? [{ kind: "appliance" as const, appliance: "microwave" as const, height: 380 }] : []), { kind: "appliance", appliance: "oven", height: 595 }, ...low, ...(s.door_count > 1 && !low.length ? [doors(["left"], 500)] : [])], shelves: [] };
    else if (is(/fridge|koel|freezer|vries/i)) c = { zones: [{ kind: "doors", doors: [{ hinge: "right", look: "appliance" }] }, ...(s.door_count > 1 ? [{ kind: "doors" as const, height: 720, doors: [{ hinge: "right" as const, look: "appliance" as const }] }] : [])], construction: { backPanel: false } };
    else if (s.door_count > 1 && dims.w <= 600) c = { zones: [doors(["left"]), doors(["left"], Math.round(dims.h * 0.38)), ...low], shelves };
    else c = { zones: [doors(pair(s.door_count > 1 ? 800 : 400)), ...low], shelves };
  } else if (is(/blind/i)) c = { shape: "blind_left", corner: Math.max(200, dims.w - 500), zones: [doors(["right"])], shelves };
  else if (is(/L-corner|L-hoek/i)) c = { shape: "L", zones: [doors(["right"])], shelves };
  else if (is(/dishwasher|vaatwasser/i)) c = { zones: [{ kind: "doors", doors: [{ hinge: "bottom", look: "appliance", angle: 90 }] }], construction: { topPanel: "none", bottomPanel: false, backPanel: false } };
  else if (is(/sink|spoel/i)) c = { zones: [doors(s.door_count > 1 ? ["left", "right"] : ["left"])], construction: { topPanel: "rails" } };
  else if (s.drawer_count > 0 && s.door_count === 0) {
    const k = Math.min(8, s.drawer_count);
    c = { zones: Array.from({ length: k }, (_, i) => (k === 2 ? drawer("F", 0, { load: "70" }) : k === 3 ? (i === 0 ? drawer("M", 140) : drawer("C")) : i < Math.ceil(k / 2) ? drawer("M", 140) : drawer("C"))) };
  } else if (s.drawer_count > 0) c = { zones: [...Array.from({ length: Math.min(4, s.drawer_count) }, () => drawer("M", 140)), doors(s.door_count > 1 ? ["left", "right"] : ["left"])], shelves: shelves.map((y) => Math.round(y * 0.75)) };
  else if (s.door_count === 0) c = { zones: [{ kind: "open" }], shelves };
  else c = { zones: [doors(s.door_count > 1 ? ["left", "right"] : ["left"])], shelves };
  return make("library", name, c);
}
/** Counts used by the price calculation. */
export function countComponents(c: CabinetConfig) {
  const fronts = c.zones.filter((z) => z.kind === "drawer").reduce((n, z) => n + z.columns, 0);
  return { doors: c.zones.reduce((n, z) => n + (z.kind === "doors" ? z.doors.length : 0), 0), drawers: fronts + c.interior.inner.length, shelves: c.interior.shelves.length };
}

/* ---------- geometry ---------- */

export type Role = "carcass" | "interior" | "shelf" | "back" | "plinth" | "front" | "glass" | "drawer" | "handle" | "metal" | "wire" | "appliance" | "steel" | "wood" | "white" | "dark" | "bottle";
type V3 = [number, number, number];
export type Part = { id: string; name: string; role: Role; shape: "box" | "cyl"; size: V3; pos: V3; ry?: number; axis?: "x" | "y" | "z"; round?: boolean; /** Colour for `drawer` parts. */ tint?: string; /** User-selected finish for this individual part. */ color?: string };
export type Motion = { type: "hinge"; pivot: V3; axis: "x" | "y"; angle: number } | { type: "slide"; by: V3 };
export type Mover = { id: string; name: string; kind: "door" | "drawer"; motion: Motion; parts: Part[]; children: Mover[]; soft: boolean };
export type Built = { parts: Part[]; movers: Mover[]; warnings: string[] };
export type BuildOptions = { mount: Mount; handle: "bar" | "knob" | "none"; style: "flat" | "shaker"; /** Height of the cabinet's underside above the floor. */ z: number; /** Also draw connections, legs and hangers (ids start with "cx-"). */ detail?: boolean };

const box = (idp: string, name: string, role: Role, size: V3, pos: V3, extra: Partial<Part> = {}): Part => ({ id: idp, name, role, shape: "box", size, pos, ...extra });
const cyl = (idp: string, name: string, role: Role, diameter: number, length: number, pos: V3, axis: "x" | "y" | "z" = "y", extra: Partial<Part> = {}): Part => ({ id: idp, name, role, shape: "cyl", size: [diameter, length, diameter], pos, axis, ...extra });
type Rect = { x0: number; x1: number; y0: number; y1: number };

/** Heights of the front zones (top to bottom) inside the front area. */
export function layoutZones(zones: Zone[], top: number, bottom: number): { zone: Zone; y0: number; y1: number }[] {
  const total = Math.max(0, top - bottom), fixed = zones.reduce((n, z) => n + z.height, 0), auto = zones.filter((z) => z.height === 0).length;
  const scale = fixed > total || (auto === 0 && fixed > 0) ? total / fixed : 1, share = auto ? Math.max(0, total - fixed * scale) / auto : 0;
  let y = top;
  return zones.map((zone) => { const hgt = zone.height ? zone.height * scale : share, y1 = y; y -= hgt; return { zone, y0: y, y1 }; });
}
export const plinthOf = (c: CabinetConfig, mount: Mount) => (mount === "wall" ? 0 : c.construction.plinthHeight);
const cornerLeg = (c: CabinetConfig, dims: Dims, mount: Mount) => c.corner || (mount === "wall" ? Math.round(Math.min(dims.w, dims.d) / 2) : Math.min(600, Math.max(250, Math.min(dims.w, dims.d) - 300)));

function wireBasket(idp: string, x0: number, x1: number, y: number, z0: number, z1: number, hgt: number): Part[] {
  const w = x1 - x0, l = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, name = "Draadmand";
  return [
    box(`${idp}b`, name, "wire", [w, 3, l], [cx, y + 1.5, cz]),
    box(`${idp}f`, name, "wire", [w, 5, 5], [cx, y + hgt, z1 - 2.5]), box(`${idp}r`, name, "wire", [w, 5, 5], [cx, y + hgt, z0 + 2.5]),
    box(`${idp}l`, name, "wire", [5, 5, l], [x0 + 2.5, y + hgt, cz]), box(`${idp}k`, name, "wire", [5, 5, l], [x1 - 2.5, y + hgt, cz]),
    ...[[x0 + 2.5, z0 + 2.5], [x1 - 2.5, z0 + 2.5], [x0 + 2.5, z1 - 2.5], [x1 - 2.5, z1 - 2.5]].map(([x, z], i) => box(`${idp}p${i}`, name, "wire", [5, hgt, 5], [x ?? 0, y + hgt / 2, z ?? 0])),
  ];
}
function insertParts(idp: string, kind: Drawer["insert"], x0: number, x1: number, y: number, z0: number, z1: number, room: number): Part[] {
  const w = x1 - x0, l = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, name = LEGRABOX.inserts[kind], out: Part[] = [];
  if (kind === "cutlery" || kind === "wood") {
    const tw = Math.min(w, kind === "cutlery" ? 450 : w), n = Math.max(2, Math.round(tw / 90));
    out.push(box(`${idp}t`, name, "wood", [tw, 5, l * 0.9], [x0 + tw / 2, y + 2.5, cz]));
    for (let i = 0; i <= n; i++) out.push(box(`${idp}v${i}`, name, "wood", [6, 42, l * 0.9], [x0 + 3 + ((tw - 6) * i) / n, y + 21, cz]));
    out.push(box(`${idp}c`, name, "wood", [tw, 42, 6], [x0 + tw / 2, y + 21, cz + (kind === "wood" ? 0 : l * 0.2)]));
  } else if (kind === "dividers") {
    out.push(box(`${idp}a`, name, "drawer", [w, 50, 8], [cx, y + 25, cz]), box(`${idp}b`, name, "drawer", [8, 50, l / 2], [cx, y + 25, cz + l / 4]));
  } else if (kind === "plates") {
    const dia = Math.min(250, l * 0.45, w * 0.45), n = Math.max(1, Math.floor(w / (dia + 30)));
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) out.push(cyl(`${idp}p${i}${s}`, name, "white", dia, Math.min(room, 110), [x0 + (w * (i + 0.5)) / n, y + Math.min(room, 110) / 2, cz + s * l * 0.24]));
  } else if (kind === "pans") {
    const dia = Math.min(260, l * 0.5, w * 0.45);
    out.push(cyl(`${idp}a`, name, "dark", dia, Math.min(room, 120), [x0 + dia / 2 + 20, y + Math.min(room, 120) / 2, cz]), cyl(`${idp}b`, name, "steel", dia * 0.8, Math.min(room, 90), [x1 - dia / 2 - 10, y + Math.min(room, 90) / 2, cz + l * 0.1]));
  } else if (kind === "knives") out.push(box(`${idp}k`, name, "wood", [Math.min(w, 200), 45, l * 0.8], [x0 + Math.min(w, 200) / 2, y + 22.5, cz]));
  else if (kind === "spices") { const n = Math.max(1, Math.floor(w / 60)); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) out.push(cyl(`${idp}s${i}${j}`, name, j % 2 ? "wood" : "white", 46, Math.min(room, 95), [x0 + 30 + i * ((w - 60) / Math.max(1, n - 1 || 1)), y + Math.min(room, 95) / 2, z0 + (l * (j + 0.5)) / 3])); }
  else if (kind === "bottles") { const n = Math.max(1, Math.floor(l / 100)); for (let i = 0; i < n; i++) out.push(cyl(`${idp}f${i}`, name, "bottle", Math.min(78, w - 20), Math.min(room, 290), [cx, y + Math.min(room, 290) / 2, z0 + (l * (i + 0.5)) / n])); }
  else if (kind === "waste") { const n = w > 450 ? 3 : 2, bh = Math.max(120, Math.min(room, 330)); for (let i = 0; i < n; i++) out.push(box(`${idp}w${i}`, name, i === 0 ? "dark" : "white", [w / n - 12, bh, l - 40], [x0 + (w * (i + 0.5)) / n, y + bh / 2, cz], { round: true })); }
  return out;
}

/** One pull-out: LEGRABOX box (or wire frame) with its static runners. `zf` is the rear face of its front. */
function drawerBox(idp: string, d: Drawer, x0: number, x1: number, yb: number, top: number, zf: number, depth: number): { moving: Part[]; fixed: Part[]; travel: number } {
  if (d.system === "frame") {
    const hgt = top - yb, tiers = Math.max(1, Math.floor(hgt / 320)), l = Math.max(150, depth - 30), moving: Part[] = [], cx = (x0 + x1) / 2;
    for (const [i, z] of [zf - 12, zf - l + 12].entries()) moving.push(box(`${idp}u${i}`, "Uittrekframe", "wire", [12, hgt - 40, 12], [cx, yb + hgt / 2, z]));
    for (let i = 0; i < tiers; i++) {
      const y = yb + 10 + (i * (hgt - 60)) / tiers;
      moving.push(...wireBasket(`${idp}m${i}`, x0 + 8, x1 - 8, y, zf - l, zf - 4, 70));
      if (d.insert === "bottles" || d.insert === "pantry") moving.push(...insertParts(`${idp}c${i}`, i === 0 || d.insert === "bottles" ? "bottles" : "spices", x0 + 14, x1 - 14, y + 3, zf - l + 8, zf - 12, Math.min(290, (hgt - 60) / tiers - 30)));
    }
    return { moving, fixed: [box(`${idp}g`, "Geleider", "metal", [x1 - x0 - 30, 12, l], [cx, yb - 2, zf - l / 2])], travel: l - 10 };
  }
  const nl = d.length || nominalLength(depth), side = LEGRABOX.sides[d.side], t = LEGRABOX.sideThickness, tint = LEGRABOX.colors[d.color].hex, name = LEGRABOX.systems[d.system];
  const l = x0 + 4, r = x1 - 4, cz = zf - nl / 2, free = d.system === "legrabox_free" && d.design !== "none" && side.height > LEGRABOX.sides.N.height;
  const metal = free ? LEGRABOX.sides.N.height : side.height, moving: Part[] = [];
  for (const [i, x] of [l + t / 2, r - t / 2].entries()) {
    moving.push(box(`${idp}s${i}`, `${name} zijwand ${d.side}`, "drawer", [t, metal, nl], [x, yb + metal / 2, cz], { tint }));
    if (free) moving.push(box(`${idp}e${i}`, "Designelement", d.design === "glass" ? "glass" : "front", [8, side.height - metal - 4, nl - 30], [x, yb + metal + (side.height - metal) / 2, cz]));
    if (d.gallery) moving.push(cyl(`${idp}r${i}`, "Reling", "drawer", 9, nl - 40, [x, yb + side.height + 62, cz], "z", { tint }), box(`${idp}q${i}`, "Reling", "drawer", [9, 62, 9], [x, yb + side.height + 31, zf - nl + 25], { tint }));
  }
  moving.push(box(`${idp}b`, "Ladebodem", "interior", [r - l - 2 * t + 6, 8, nl - 6], [(l + r) / 2, yb + 12, cz]));
  moving.push(box(`${idp}k`, "Achterwand lade", "drawer", [r - l - 2 * t, side.back, 14], [(l + r) / 2, yb + 16 + side.back / 2, zf - nl + 7], { tint }));
  moving.push(...insertParts(`${idp}i`, d.insert, l + t + 4, r - t - 4, yb + 16, zf - nl + 18, zf - 6, Math.max(40, top - yb - 30)));
  const fixed = [l + 6, r - 6].map((x, i) => box(`${idp}g${i}`, `Geleider ${LEGRABOX.loads[d.load]}`, "metal", [12, 14, nl], [x, yb - 4, cz]));
  return { moving, fixed, travel: Math.max(120, Math.min(nl, depth) - 25) };
}

type HandleSpec = { kind: "bar" | "knob" | "grip" | "edge" | "none"; vertical: boolean; ax: -1 | 0 | 1; ay: -1 | 0 | 1; cy?: number; fit?: keyof typeof HANDLE_FITS; length?: number; inset?: number };
/** Length of a handle on a front edge of the given size. */
export const handleLength = (fit: keyof typeof HANDLE_FITS, length: number, inset: number, edge: number, kind = "bar") =>
  fit === "fixed" ? Math.max(20, Math.min(length, edge - 20)) : fit === "full" ? Math.max(20, edge - 2 * inset) : Math.min(kind === "edge" ? 160 : 192, edge * 0.55);
function handleParts(idp: string, r: Rect, zf: number, s: HandleSpec): Part[] {
  const fw = r.x1 - r.x0, fh = r.y1 - r.y0, name = "Greep";
  if (s.kind === "none" || fw < 40 || fh < 40) return [];
  if (s.kind === "grip") return s.vertical ? [box(`${idp}g`, "Greeplijst", "handle", [20, fh, 5], [s.ax < 0 ? r.x0 + 10 : r.x1 - 10, (r.y0 + r.y1) / 2, zf + 1])] : [box(`${idp}g`, "Greeplijst", "handle", [fw, 20, 5], [(r.x0 + r.x1) / 2, s.ay < 0 ? r.y0 + 10 : r.y1 - 10, zf + 1])];
  const inset = s.inset ?? 45, len = handleLength(s.fit ?? "auto", s.length ?? 192, inset, s.vertical ? fh : fw, s.kind);
  const cx = s.fit === "full" && !s.vertical ? (r.x0 + r.x1) / 2 : s.ax < 0 ? r.x0 + (s.vertical ? inset : inset + len / 2) : s.ax > 0 ? r.x1 - (s.vertical ? inset : inset + len / 2) : (r.x0 + r.x1) / 2;
  const low = r.y0 + (s.vertical ? Math.min(50, inset + 5) + len / 2 : inset), high = r.y1 - (s.vertical ? Math.min(50, inset + 5) + len / 2 : inset);
  const cy = s.cy !== undefined ? Math.max(Math.min(low, high), Math.min(Math.max(low, high), s.cy)) : fh < 150 || s.ay === 0 ? (r.y0 + r.y1) / 2 : s.ay < 0 ? low : high;
  if (s.kind === "knob") return [cyl(`${idp}k`, "Knop", "handle", 28, 12, [cx, cy, zf + 22], "z"), cyl(`${idp}n`, "Knop", "handle", 12, 18, [cx, cy, zf + 9], "z")];
  if (s.kind === "edge") return [box(`${idp}e`, "Randgreep", "handle", s.vertical ? [3, len, 30] : [len, 3, 30], s.vertical ? [s.ax < 0 ? r.x0 + 1 : r.x1 - 1, cy, zf + 9] : [cx, s.ay < 0 ? r.y0 + 1 : r.y1 - 1, zf + 9])];
  const off = Math.max(10, len / 2 - 20);
  return [
    cyl(`${idp}b`, name, "handle", 11, len, [cx, cy, zf + 30], s.vertical ? "y" : "x"),
    ...[-off, off].map((o, i) => cyl(`${idp}p${i}`, name, "handle", 8, 30, s.vertical ? [cx, cy + o, zf + 15] : [cx + o, cy, zf + 15], "z")),
  ];
}
function frontParts(idp: string, name: string, r: Rect, z: number, t: number, look: Door["look"], shaker: boolean): Part[] {
  const fw = r.x1 - r.x0, fh = r.y1 - r.y0, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, rail = Math.min(60, fw / 4, fh / 4);
  const frame = (depth: number, zc: number, role: Role = "front"): Part[] => [
    ...[-1, 1].map((s) => box(`${idp}fv${s}`, name, role, [rail, fh, depth], [cx + s * (fw / 2 - rail / 2), cy, zc])),
    ...[-1, 1].map((s) => box(`${idp}fh${s}`, name, role, [fw - 2 * rail, rail, depth], [cx, cy + s * (fh / 2 - rail / 2), zc])),
  ];
  if (look === "glass") return [...frame(t, z + t / 2), box(`${idp}gl`, "Glas", "glass", [fw - 2 * rail, fh - 2 * rail, 4], [cx, cy, z + t / 2])];
  const out = [box(`${idp}p`, name, "front", [fw, fh, t], [cx, cy, z + t / 2], { round: true })];
  if ((look === "frame" || shaker) && look !== "appliance") out.push(...frame(9, z + t + 4.5));
  return out;
}
/** Rotates parts about the vertical axis and moves them: local x runs along the front, local z points outward. */
function place(parts: Part[], origin: [number, number], angle: number): Part[] {
  const c = Math.cos(angle), s = Math.sin(angle);
  return parts.map((p) => ({ ...p, pos: [origin[0] + p.pos[0] * c + p.pos[2] * s, p.pos[1], origin[1] - p.pos[0] * s + p.pos[2] * c], ry: (p.ry ?? 0) + angle }));
}

export function buildCabinet(c: CabinetConfig, dims: Dims, o: BuildOptions): Built {
  const { w, h, d } = dims, k = c.construction, parts: Part[] = [], movers: Mover[] = [], warnings: string[] = [];
  const pl = Math.min(plinthOf(c, o.mount), h / 3), s = k.side, H = h - pl, yc = pl + H / 2, ft = k.front, g = k.gap;
  const handleKind: HandleSpec["kind"] = c.hardware.pushToOpen ? "none" : c.hardware.handle === "model" ? o.handle : c.hardware.handle;
  const shaker = o.style === "shaker", soft = c.hardware.softClose;
  const spec = (auto: Omit<HandleSpec, "kind">): HandleSpec => ({
    kind: handleKind, ...auto, fit: c.hardware.handleFit, length: c.hardware.handleLength, inset: c.hardware.handleInset,
    vertical: c.hardware.direction === "auto" ? auto.vertical : c.hardware.direction === "vertical",
    ay: c.hardware.position === "auto" ? auto.ay : c.hardware.position === "top" ? 1 : c.hardware.position === "bottom" ? -1 : 0,
    ...(c.hardware.position !== "auto" ? {} : auto.cy !== undefined ? { cy: auto.cy } : {}),
  });
  const doorHandle = (hinge: Hinge, r: Rect): HandleSpec => {
    if (hinge === "top" || hinge === "lift" || hinge === "fold") return spec({ vertical: false, ax: 0, ay: -1 });
    if (hinge === "bottom") return spec({ vertical: false, ax: 0, ay: 1 });
    const left = hinge.endsWith("left") ? hinge.startsWith("slide") : !hinge.startsWith("slide");
    const hingeLeft = hinge === "left" || hinge === "bifold_left" || hinge === "pocket_left";
    const ax = hinge.startsWith("slide") ? (left ? 1 : -1) : hingeLeft ? 1 : -1;
    return spec({ vertical: true, ax, ay: o.mount === "wall" ? -1 : 1, ...(o.mount === "tall" && r.y1 - r.y0 > 900 ? { cy: 1050 - o.z } : {}) });
  };
  const bottomY = pl + (k.bottomPanel ? k.bottom : 0), topY = h - (k.topPanel === "none" ? 0 : k.top), clearDepth = d - (k.backPanel ? k.back : 0);
  const L = c.shape === "L" || c.shape === "diagonal", leg = L ? Math.min(cornerLeg(c, dims, o.mount), w - 100, d - 100) : 0;
  const finish = (result: Built): Built => {
    if (o.detail) result.parts.push(...connectorParts(c, dims, o.mount));
    for (const e of c.extraParts) result.parts.push(box(`own-${e.id}`, e.name, e.role, e.size as V3, e.pos as V3, e.ry ? { ry: e.ry } : {}));
    const shown = (p: Part) => !c.partOverrides[p.id]?.hidden;
    const part = (p: Part): Part => {
      const override = c.partOverrides[p.id];
      return override ? { ...p, ...(override.pos ? { pos: override.pos as V3 } : {}), ...(override.size ? { size: override.size as V3 } : {}), ...(override.ry !== undefined ? { ry: override.ry } : {}), ...(override.color ? { color: override.color } : {}) } : p;
    };
    const prepared: Part[] = [...result.parts.map(part)];
    const collect = (rows: Mover[]): void => { rows.forEach((m) => { prepared.push(...m.parts.map(part)); collect(m.children); }); };
    collect(result.movers);
    const byId = new Map(prepared.map((p) => [p.id, p])), resolved = new Map<string, Part>(), visiting = new Set<string>();
    const resolve = (id: string): Part => {
      const cached = resolved.get(id); if (cached) return cached;
      const current = byId.get(id); if (!current) throw new Error(`Unknown cabinet part: ${id}`);
      if (visiting.has(id)) return current;
      visiting.add(id);
      const attachment = c.partOverrides[id]?.attachment, parent = attachment && byId.has(attachment.parentPartId) ? resolve(attachment.parentPartId) : undefined;
      const next = parent && attachment ? { ...current, pos: [parent.pos[0] + attachment.offset[0], parent.pos[1] + attachment.offset[1], parent.pos[2] + attachment.offset[2]] as V3 } : current;
      visiting.delete(id); resolved.set(id, next); return next;
    };
    const mover = (m: Mover): Mover => ({ ...m, parts: m.parts.filter(shown).map((p) => resolve(p.id)), children: m.children.map(mover) });
    return { ...result, parts: result.parts.filter(shown).map((p) => resolve(p.id)), movers: result.movers.map(mover) };
  };

  /* carcass */
  if (L) {
    parts.push(box("left", "Linkerzijwand", "carcass", [s, H, d], [s / 2, yc, d / 2]), box("back", "Achterwand", k.backPanel ? "back" : "carcass", [w - s, H, k.back], [(w + s) / 2, yc, k.back / 2]));
    parts.push(box("right", "Rechterzijwand", "carcass", [s, H, leg], [w - s / 2, yc, leg / 2]), box("end", "Kopwand", "carcass", [leg - s, H, s], [(leg + s) / 2, yc, d - s / 2]));
    const slab = (idp: string, name: string, role: Role, y: number, t: number, inset = 0) => {
      parts.push(box(`${idp}a`, name, role, [w - 2 * s, t, leg - k.back - inset], [w / 2, y, (leg + k.back - inset) / 2]), box(`${idp}b`, name, role, [leg - s - inset, t, d - leg - s], [(leg + s - inset) / 2, y, (leg + d - s) / 2]));
      if (c.shape === "diagonal") parts.push(box(`${idp}c`, name, role, [(w - leg) / 2 - inset, t, (d - leg) / 2 - inset], [leg + (w - leg) / 4 - inset / 2, y, leg + (d - leg) / 4 - inset / 2]));
    };
    if (k.bottomPanel) slab("bottom", "Bodem", "interior", pl + k.bottom / 2, k.bottom);
    if (k.topPanel !== "none") slab("top", "Bovenpaneel", "carcass", h - k.top / 2, k.top);
    c.interior.shelves.forEach((sh) => slab(`shelf-${sh.id}`, "Legplank", sh.glass ? "glass" : "shelf", bottomY + sh.y + k.shelf / 2, sh.glass ? 8 : k.shelf, 20 + sh.inset));
    const rect: Rect = { x0: 0, x1: 0, y0: pl + g / 2, y1: h - g / 2 }, zone = c.zones.find((z) => z.kind === "doors"), door = zone?.doors[0], look = door?.look ?? "panel", angle = Math.min(door?.angle ?? 95, 100);
    if (c.shape === "L") {
      if (pl > 0) parts.push(box("plinth-a", "Plint", "plinth", [w - leg + k.plinthRecess, pl, 16], [(w + leg - k.plinthRecess) / 2, pl / 2, leg - k.plinthRecess - 8]), box("plinth-b", "Plint", "plinth", [16, pl, d - leg + k.plinthRecess], [leg - k.plinthRecess - 8, pl / 2, (d + leg - k.plinthRecess) / 2]));
      if (zone) {
        const a: Rect = { ...rect, x0: leg + ft + g, x1: w - g / 2 }, len = d - leg - g;
        movers.push({ id: "door-a", name: "Hoekdeur rechts", kind: "door", soft, motion: { type: "hinge", pivot: [w, yc, leg], axis: "y", angle }, children: [], parts: [...frontParts("da", "Deur", a, leg, ft, look, shaker), ...handleParts("da-h", a, leg + ft, doorHandle("right", a))] });
        const b = place(frontParts("db", "Deur", { ...rect, x0: 0, x1: len }, 0, ft, look, shaker), [leg, d - g / 2], Math.PI / 2);
        movers.push({ id: "door-b", name: "Hoekdeur links", kind: "door", soft, motion: { type: "hinge", pivot: [leg, yc, d], axis: "y", angle: -angle }, children: [], parts: b });
      }
    } else {
      const len = Math.hypot(w - leg, d - leg), theta = Math.atan2(d - leg, w - leg);
      if (pl > 0) parts.push(...place([box("plinth", "Plint", "plinth", [len, pl, 16], [len / 2, pl / 2, -k.plinthRecess])], [leg, d], theta));
      if (zone) {
        const r: Rect = { ...rect, x0: g / 2, x1: len - g / 2 };
        movers.push({ id: "door-a", name: "Diagonale deur", kind: "door", soft, motion: { type: "hinge", pivot: [w, yc, leg], axis: "y", angle }, children: [], parts: place([...frontParts("da", "Deur", r, 0, ft, look, shaker), ...handleParts("da-h", r, ft, doorHandle("right", r))], [leg, d], theta) });
      } else parts.push();
    }
    for (const a of c.interior.accessories) if (a.kind === "carousel") {
      const dia = Math.min(w, d) - 2 * s - 120, cx = Math.min(w, d) / 2 - 20;
      parts.push(cyl(`acc-${a.id}-p`, "Carrousel-as", "metal", 25, topY - bottomY, [cx, (topY + bottomY) / 2, cx]));
      for (const [i, f] of [0.04, 0.5].entries()) parts.push(cyl(`acc-${a.id}-${i}`, "Draaiplateau", "white", dia, 16, [cx, bottomY + (topY - bottomY) * f + 8 + a.y, cx]));
    }
    return finish({ parts, movers, warnings });
  }

  const blind = c.shape === "blind_left" || c.shape === "blind_right" ? Math.min(c.corner || Math.round(w / 2), w - 150) : 0;
  const fx0 = c.shape === "blind_left" ? blind : 0, fx1 = c.shape === "blind_right" ? w - blind : w;
  if (k.left) parts.push(box("left", "Linkerzijwand", "carcass", [s, H, d], [s / 2, yc, d / 2]));
  if (k.right) parts.push(box("right", "Rechterzijwand", "carcass", [s, H, d], [w - s / 2, yc, d / 2]));
  const iw = w - 2 * s, zin = (d + (k.backPanel ? k.back : 0)) / 2;
  if (k.bottomPanel) parts.push(box("bottom", "Bodem", "interior", [iw, k.bottom, clearDepth], [w / 2, pl + k.bottom / 2, zin]));
  if (k.topPanel === "panel") parts.push(box("top", "Bovenpaneel", "carcass", [iw, k.top, clearDepth], [w / 2, h - k.top / 2, zin]));
  if (k.topPanel === "rails") for (const [i, z] of [d - 50, (k.backPanel ? k.back : 0) + 50].entries()) parts.push(box(`rail${i}`, "Traverse", "interior", [iw, k.top, 100], [w / 2, h - k.top / 2, z]));
  if (k.backPanel) parts.push(box("back", "Achterwand", "back", [iw, H, k.back], [w / 2, yc, k.back / 2]));
  if (k.reinforcement) parts.push(box("brace", "Verstevigingslat", "interior", [iw, 80, 18], [w / 2, topY - 40, clearDepth > 0 ? d - clearDepth + 9 : 9]));
  if (pl > 0) parts.push(box("plinth", "Plint", "plinth", [w, pl, 16], [w / 2, pl / 2, d - k.plinthRecess - 8]));
  if (blind) parts.push(box("blind", "Blind paneel", "carcass", [blind, H, s], [c.shape === "blind_left" ? blind / 2 : w - blind / 2, yc, d - s / 2]));

  /* interior */
  const ix0 = s, ix1 = w - s, ih = topY - bottomY, z0 = d - clearDepth;
  for (const sh of c.interior.shelves) {
    if (sh.y > ih) continue;
    const t = sh.glass ? 8 : k.shelf, depth = clearDepth - 20 - sh.inset;
    parts.push(box(`shelf-${sh.id}`, sh.fixed ? "Vaste legplank" : "Legplank", sh.glass ? "glass" : "shelf", [iw - 2, t, depth], [w / 2, bottomY + sh.y + t / 2, z0 + depth / 2]));
    if (!sh.fixed && !sh.glass) for (const [i, x] of [ix0 + 3, ix1 - 3].entries()) for (const [j, z] of [z0 + 50, z0 + depth - 50].entries()) parts.push(cyl(`pin-${sh.id}-${i}${j}`, "Plankdrager", "metal", 5, 8, [x, bottomY + sh.y - 3, z], "x"));
  }
  for (const v of c.interior.dividers) if (v.x > 0 && v.x < iw) parts.push(box(`div-${v.id}`, "Tussenschot", "interior", [s, ih, clearDepth - 20], [s + v.x, bottomY + ih / 2, z0 + (clearDepth - 20) / 2]));
  const innerZ = d - 22;
  for (const inn of c.interior.inner) {
    const yb = bottomY + inn.y + 8, side = LEGRABOX.sides[inn.drawer.side].height, b = drawerBox(`inner-${inn.id}-`, inn.drawer, ix0, ix1, yb, yb + side + 60, innerZ, clearDepth - 25), tint = LEGRABOX.colors[inn.drawer.color].hex;
    const front: Part[] = inn.front === "none" ? [] : inn.front === "panel" ? [box(`inner-${inn.id}-f`, "Frontstuk binnenlade", "drawer", [iw - 8, side, 13], [w / 2, yb + side / 2, innerZ + 6.5], { tint })]
      : [box(`inner-${inn.id}-f`, "Frontstuk binnenlade", "drawer", [iw - 8, LEGRABOX.sides.N.height, 13], [w / 2, yb + LEGRABOX.sides.N.height / 2, innerZ + 6.5], { tint }), box(`inner-${inn.id}-fg`, "Glazen designelement", "glass", [iw - 12, Math.max(10, side - LEGRABOX.sides.N.height - 4), 6], [w / 2, yb + (side + LEGRABOX.sides.N.height) / 2, innerZ + 6.5])];
    parts.push(...b.fixed);
    movers.push({ id: `inner-${inn.id}`, name: `Binnenlade ${inn.drawer.side}`, kind: "drawer", soft: true, motion: { type: "slide", by: [0, 0, b.travel] }, parts: [...b.moving, ...front], children: [] });
    warnings.push(...checkDrawer(inn.drawer, { front: 0, depth: clearDepth - 25, frontThickness: 19 }).map((m) => `Binnenlade: ${m}`));
  }
  for (const a of c.interior.accessories) {
    const y = bottomY + a.y, idp = `acc-${a.id}-`, name = ACCESSORIES[a.kind], zf = d - 25, zb = z0 + 15, cx = w / 2;
    const slide = (ps: Part[], by: V3 = [0, 0, clearDepth - 60]) => movers.push({ id: `acc-${a.id}`, name, kind: "drawer", soft: true, motion: { type: "slide", by }, parts: ps, children: [] });
    if (a.kind === "basket") { slide(wireBasket(idp, ix0 + 20, ix1 - 20, y + 20, zb, zf, 90)); parts.push(...[ix0 + 9, ix1 - 9].map((x, i) => box(`${idp}g${i}`, "Geleider", "metal", [14, 30, clearDepth - 50], [x, y + 35, (zb + zf) / 2]))); }
    else if (a.kind === "waste") slide([box(`${idp}fr`, name, "metal", [iw - 30, 10, clearDepth - 60], [cx, y + 15, (zb + zf) / 2]), ...insertParts(idp, "waste", ix0 + 20, ix1 - 20, y + 20, zb + 10, zf - 10, 330)]);
    else if (a.kind === "magic_corner") slide([0, 1].flatMap((i) => wireBasket(`${idp}${i}`, fx0 + 30, fx1 - s - 20, y + 30 + (i * ih) / 2, zb + 20, zf, 90)));
    else if (a.kind === "lemans") [0, 1].forEach((i) => movers.push({ id: `acc-${a.id}-${i}`, name: `${name} ${i + 1}`, kind: "drawer", soft: true, motion: { type: "slide", by: [c.shape === "blind_left" ? (fx1 - fx0) * 0.35 : -(fx1 - fx0) * 0.35, 0, clearDepth * 0.8] }, children: [], parts: [cyl(`${idp}k${i}`, name, "white", Math.min(clearDepth - 80, fx1 - fx0 - 60), 18, [(fx0 + fx1) / 2, y + 40 + (i * ih) / 2, (zb + zf) / 2]), cyl(`${idp}r${i}`, name, "wire", Math.min(clearDepth - 70, fx1 - fx0 - 50), 6, [(fx0 + fx1) / 2, y + 85 + (i * ih) / 2, (zb + zf) / 2])] }));
    else if (a.kind === "carousel") { parts.push(cyl(`${idp}p`, "Carrousel-as", "metal", 25, ih, [cx, bottomY + ih / 2, d / 2])); for (const [i, f] of [0.04, 0.5].entries()) parts.push(cyl(`${idp}${i}`, "Draaiplateau", "white", Math.min(iw, clearDepth) - 60, 16, [cx, bottomY + ih * f + 8, d / 2])); }
    else if (a.kind === "bottle_rack") { parts.push(box(`${idp}b`, name, "wire", [iw - 10, 6, clearDepth - 60], [cx, y + 60, (zb + zf) / 2])); parts.push(...insertParts(idp, "bottles", ix0 + 10, ix1 - 10, y + 63, zb, zf, 290)); }
    else if (a.kind === "spice_rack") { for (const i of [0, 1, 2]) { parts.push(box(`${idp}r${i}`, name, "wire", [iw - 40, 5, 70], [cx, y + 60 + i * 150, zf - 45])); parts.push(...insertParts(`${idp}${i}`, "spices", ix0 + 30, ix1 - 30, y + 63 + i * 150, zf - 75, zf - 15, 90).filter((p) => p.id.endsWith("0"))); } }
    else if (a.kind === "cleaning") { parts.push(...wireBasket(idp, ix0 + 30, Math.min(ix1 - 30, ix0 + 330), y + 10, zf - 260, zf - 20, 110)); for (const i of [0, 1, 2]) parts.push(cyl(`${idp}c${i}`, name, i === 1 ? "white" : "bottle", 70, 230, [ix0 + 75 + i * 85, y + 128, zf - 140])); }
    else if (a.kind === "tray") { const n = Math.max(1, Math.floor(iw / 90)); for (let i = 1; i <= n; i++) parts.push(box(`${idp}t${i}`, name, "wire", [4, Math.min(ih - 40, 500), clearDepth - 80], [ix0 + (iw * i) / (n + 1), y + 20 + Math.min(ih - 40, 500) / 2, (zb + zf) / 2])); }
    else if (a.kind === "rail") parts.push(cyl(`${idp}r`, name, "metal", 25, iw, [cx, y, (zb + zf) / 2], "x"));
    else if (a.kind === "plates") { parts.push(box(`${idp}b`, name, "wire", [iw - 20, 6, clearDepth - 80], [cx, y + 20, (zb + zf) / 2])); const n = Math.max(2, Math.floor(iw / 30)); for (let i = 0; i < n; i++) parts.push(cyl(`${idp}p${i}`, name, "white", Math.min(240, clearDepth - 100), 6, [ix0 + 20 + (i * (iw - 40)) / (n - 1), y + 25 + Math.min(240, clearDepth - 100) / 2, (zb + zf) / 2], "x")); }
    else if (a.kind === "pans") { parts.push(box(`${idp}b`, name, "wire", [iw - 10, 6, clearDepth - 60], [cx, y + 40, (zb + zf) / 2])); parts.push(...insertParts(idp, "pans", ix0 + 10, ix1 - 10, y + 43, zb, zf, 140)); }
  }

  /* fronts */
  for (const [zi, { zone, y0, y1 }] of layoutZones(c.zones, h, pl).entries()) {
    const r: Rect = { x0: fx0 + g / 2, x1: fx1 - g / 2, y0: y0 + g / 2, y1: y1 - g / 2 }, fh = r.y1 - r.y0, zid = `zone-${zone.id}`;
    if (fh < 20 || r.x1 - r.x0 < 20) continue;
    const mid = (r.y0 + r.y1) / 2;
    if (zone.kind === "open") continue;
    if (zone.kind === "fixed") { parts.push(...frontParts(zid, "Vast front", r, d, ft, "panel", shaker)); continue; }
    if (zone.kind === "appliance") {
      const warming = zone.appliance === "warming", name = APPLIANCES[zone.appliance], cx = (r.x0 + r.x1) / 2, fw = r.x1 - r.x0;
      parts.push(box(`${zid}-body`, name, "dark", [fw - 40, fh - 30, Math.min(clearDepth - 30, 520)], [cx, mid, d - Math.min(clearDepth - 30, 520) / 2 - 5]));
      if (warming) movers.push({ id: zid, name, kind: "drawer", soft: true, motion: { type: "slide", by: [0, 0, 380] }, children: [], parts: [box(`${zid}-f`, name, "appliance", [fw, fh, 20], [cx, mid, d + 10], { round: true })] });
      else {
        const panel = Math.min(90, fh * 0.2), door: Rect = { ...r, y1: r.y1 - panel };
        parts.push(box(`${zid}-ctl`, `${name} bediening`, "appliance", [fw, panel - 2, 20], [cx, r.y1 - panel / 2, d + 10]), cyl(`${zid}-knob`, name, "steel", 34, 14, [cx, r.y1 - panel / 2, d + 24], "z"));
        const microwave = zone.appliance === "microwave";
        movers.push({ id: zid, name: `${name}deur`, kind: "door", soft: true, motion: microwave ? { type: "hinge", pivot: [r.x0, mid, d], axis: "y", angle: -100 } : { type: "hinge", pivot: [cx, door.y0, d], axis: "x", angle: 88 }, children: [], parts: [
          box(`${zid}-d`, `${name}deur`, "appliance", [fw, door.y1 - door.y0, 20], [cx, (door.y0 + door.y1) / 2, d + 10], { round: true }),
          microwave ? cyl(`${zid}-h`, "Greep", "steel", 14, (door.y1 - door.y0) * 0.7, [r.x1 - 40, (door.y0 + door.y1) / 2, d + 45]) : cyl(`${zid}-h`, "Greep", "steel", 16, fw - 110, [cx, door.y1 - 45, d + 48], "x"),
          ...(microwave ? [] : [-1, 1].map((sg) => cyl(`${zid}-hp${sg}`, "Greep", "steel", 10, 30, [cx + sg * (fw / 2 - 75), door.y1 - 45, d + 33], "z"))),
        ] });
      }
      continue;
    }
    if (zone.kind === "drawer") {
      const n = zone.columns, cw = (r.x1 - r.x0 + g) / n;
      for (let i = 0; i < n; i++) {
        const fr: Rect = { ...r, x0: r.x0 + i * cw, x1: r.x0 + (i + 1) * cw - g }, id2 = n > 1 ? `${zid}-${i}` : zid;
        const bx0 = Math.max(ix0, i === 0 ? ix0 : fr.x0 + s / 2), bx1 = Math.min(ix1, i === n - 1 ? ix1 : fr.x1 - s / 2);
        const yb = Math.max(y0 + 22, bottomY + 6), b = drawerBox(`${id2}-`, zone.drawer, bx0, bx1, yb, y1 - 8, d, clearDepth - 5);
        parts.push(...b.fixed);
        if (i > 0) parts.push(box(`${id2}-div`, "Tussenschot", "interior", [s, y1 - y0 - 6, clearDepth - 10], [fr.x0 - g / 2, (y0 + y1) / 2, z0 + (clearDepth - 10) / 2]));
        movers.push({ id: id2, name: `Lade ${zi + 1}${n > 1 ? String.fromCharCode(97 + i) : ""} · ${zone.drawer.system === "frame" ? "uittrek" : zone.drawer.side}`, kind: "drawer", soft: zone.drawer.motion !== "tipon" && soft, motion: { type: "slide", by: [0, 0, b.travel] }, children: [],
          parts: [...frontParts(id2, "Ladefront", fr, d, ft, "panel", shaker), ...handleParts(`${id2}-h`, fr, d + ft, zone.drawer.motion === "tipon" || zone.drawer.motion === "tipon_blumotion" || zone.drawer.motion === "servo" ? { ...spec({ vertical: false, ax: 0, ay: 1 }), kind: handleKind === "grip" ? "grip" : "none" } : spec({ vertical: fh > 900, ax: 0, ay: 1, ...(fh > 900 ? { cy: 1050 - o.z } : {}) })), ...b.moving] });
      }
      warnings.push(...checkDrawer(zone.drawer, { front: fh, depth: clearDepth - 5, frontThickness: ft }).map((m) => `Lade ${zi + 1}: ${m}`));
      continue;
    }
    const total = zone.doors.reduce((n, dr) => n + dr.share, 0) || 1; let x = r.x0;
    for (const [di, dr] of zone.doors.entries()) {
      const fw = ((r.x1 - r.x0 + g) * dr.share) / total - g, fr: Rect = { ...r, x0: x, x1: x + fw }; x += fw + g;
      const id2 = `door-${dr.id}`, name = `Deur ${zi + 1}${zone.doors.length > 1 ? String.fromCharCode(97 + di) : ""}`, cx = (fr.x0 + fr.x1) / 2, hs = doorHandle(dr.hinge, fr);
      const leaf = (rr: Rect, idp: string, withHandle: boolean) => [...frontParts(idp, name, rr, d, ft, dr.look, shaker), ...(withHandle ? handleParts(`${idp}-h`, rr, d + ft, hs) : [])];
      const hn = doorHinges(c, fr.y1 - fr.y0, fw), he = Math.min(c.hardware.hingeEdge, (fr.y1 - fr.y0) / 3);
      const cups = (px: number): Part[] => Array.from({ length: hn }, (_, i) => box(`${id2}-hinge${i}`, HINGE_TYPES[c.hardware.hinge], "metal", [45, 50, 12], [px, fr.y0 + he + ((fr.y1 - fr.y0 - 2 * he) * i) / Math.max(1, hn - 1), d - 7]));
      if (sideHinged(dr.hinge) && c.hardware.hingeCount > 0 && c.hardware.hingeCount < hingeCount(fr.y1 - fr.y0, 0, c.hardware.hingeRules, fw, c.hardware.hingeWide)) warnings.push(`${name}: ${c.hardware.hingeCount} scharnieren is minder dan de richtwaarde van ${hingeCount(fr.y1 - fr.y0, 0, c.hardware.hingeRules, fw, c.hardware.hingeWide)} voor ${Math.round(fr.y1 - fr.y0)} mm deurhoogte.`);
      const a = Math.min(dr.angle, 170);
      let m: Mover;
      if (dr.hinge === "left" || dr.hinge === "pocket_left") m = { id: id2, name, kind: "door", soft, motion: { type: "hinge", pivot: [fr.x0, mid, d], axis: "y", angle: -(dr.hinge === "left" ? a : 90) }, parts: [...leaf(fr, id2, true), ...cups(fr.x0 + 30)], children: [] };
      else if (dr.hinge === "right" || dr.hinge === "pocket_right") m = { id: id2, name, kind: "door", soft, motion: { type: "hinge", pivot: [fr.x1, mid, d], axis: "y", angle: dr.hinge === "right" ? a : 90 }, parts: [...leaf(fr, id2, true), ...cups(fr.x1 - 30)], children: [] };
      else if (dr.hinge === "top") m = { id: id2, name, kind: "door", soft, motion: { type: "hinge", pivot: [cx, fr.y1, d], axis: "x", angle: -Math.min(a, 107) }, parts: leaf(fr, id2, true), children: [] };
      else if (dr.hinge === "bottom") m = { id: id2, name, kind: "door", soft, motion: { type: "hinge", pivot: [cx, fr.y0, d], axis: "x", angle: Math.min(a, 90) }, parts: leaf(fr, id2, true), children: [] };
      else if (dr.hinge === "lift") m = { id: id2, name, kind: "door", soft, motion: { type: "slide", by: [0, fh + 10, 70] }, parts: leaf(fr, id2, true), children: [] };
      else if (dr.hinge === "fold") {
        const half = (fr.y0 + fr.y1) / 2;
        m = { id: id2, name, kind: "door", soft, motion: { type: "hinge", pivot: [cx, fr.y1, d], axis: "x", angle: -78 }, parts: leaf({ ...fr, y0: half + g / 2 }, `${id2}t`, false),
          children: [{ id: `${id2}-leaf`, name, kind: "door", soft, motion: { type: "hinge", pivot: [cx, half, d + ft], axis: "x", angle: 156 }, parts: leaf({ ...fr, y1: half - g / 2 }, `${id2}b`, true), children: [] }] };
      } else if (dr.hinge === "bifold_left" || dr.hinge === "bifold_right") {
        const left = dr.hinge === "bifold_left", half = (fr.x0 + fr.x1) / 2, sign = left ? -1 : 1;
        const first: Rect = left ? { ...fr, x1: half - g / 2 } : { ...fr, x0: half + g / 2 }, second: Rect = left ? { ...fr, x0: half + g / 2 } : { ...fr, x1: half - g / 2 };
        m = { id: id2, name, kind: "door", soft, motion: { type: "hinge", pivot: [left ? fr.x0 : fr.x1, mid, d], axis: "y", angle: sign * 80 }, parts: [...leaf(first, `${id2}a`, false), ...cups(left ? fr.x0 + 30 : fr.x1 - 30)],
          children: [{ id: `${id2}-leaf`, name, kind: "door", soft, motion: { type: "hinge", pivot: [half, mid, d + ft], axis: "y", angle: -sign * 160 }, parts: leaf(second, `${id2}b`, true), children: [] }] };
      } else m = { id: id2, name, kind: "door", soft, motion: { type: "slide", by: [(dr.hinge === "slide_left" ? -1 : 1) * fw * 0.92, 0, di % 2 ? 0 : ft + 3] }, parts: leaf(fr, id2, true).map((p) => (di % 2 ? p : { ...p, pos: [p.pos[0], p.pos[1], p.pos[2] + ft + 3] as V3 })), children: [] };
      if (m.motion.type === "slide" && dr.hinge.startsWith("slide")) m.motion = { type: "slide", by: [m.motion.by[0], 0, 0] };
      movers.push(m);
    }
  }
  return finish({ parts, movers, warnings });
}
/** Every component that can be opened, nested leaves excluded (they follow their door). */
export const moverKeys = (itemId: string, built: Built) => built.movers.map((m) => `${itemId}:${m.id}`);


/* ---------- connections, fittings and the hardware list ---------- */

/** Positions along an edge: the first and last sit `first` from the ends, with at most `pitch` between neighbours. */
export function spaced(length: number, first: number, pitch: number): number[] {
  const span = length - 2 * first;
  if (span <= 0) return [length / 2];
  const n = Math.max(2, Math.ceil(span / pitch) + 1);
  return Array.from({ length: n }, (_, i) => first + (span * i) / (n - 1));
}
/** Hinges for a door: a fixed number, or the usual guide by door height (2 up to 900 mm, then 3, 4, 5, 6). */
export const hingeCount = (doorHeight: number, fixed = 0, rules: SizeRule[] = [], doorWidth = 0, wideFrom = 0) =>
  fixed > 0 ? fixed : ruleCount(rules.length ? rules : HINGE_GUIDE, doorHeight) + (wideFrom > 0 && doorWidth >= wideFrom ? 1 : 0);
/** Hinges for one door of this cabinet: the fixed number, or its own table by door height (plus one for a wide door). */
export const doorHinges = (c: CabinetConfig, doorHeight: number, doorWidth = 0) => hingeCount(doorHeight, c.hardware.hingeCount, c.hardware.hingeRules, doorWidth, c.hardware.hingeWide);
const sideHinged = (hinge: Hinge) => hinge === "left" || hinge === "right" || hinge.startsWith("bifold") || hinge.startsWith("pocket");

/** One panel-to-panel connection line. `at` is the meeting plane, `dir` points into the panel that is drilled in its edge. */
export type Joint = { id: string; name: string; axis: "x" | "y"; at: number; dir: 1 | -1; mid: number; z0: number; z1: number; kind: JointKind; face: number; short: boolean };
export function cabinetJoints(c: CabinetConfig, dims: Dims, mount: Mount): Joint[] {
  const { w, h, d } = dims, k = c.construction, j = c.joinery, pl = Math.min(plinthOf(c, mount), h / 3), s = k.side, zb = k.backPanel ? k.back : 0, out: Joint[] = [];
  const bottomY = pl + (k.bottomPanel ? k.bottom : 0), topY = h - (k.topPanel === "none" ? 0 : k.top);
  const L = c.shape === "L" || c.shape === "diagonal", leg = L ? Math.min(cornerLeg(c, dims, mount), w - 100, d - 100) : 0;
  const sides: [string, string, number, 1 | -1, number][] = [];
  if (L || k.left) sides.push(["l", "Linkerzijwand", s, 1, L ? d - s : d]);
  if (L || k.right) sides.push(["r", "Rechterzijwand", w - s, -1, L ? leg : d]);
  for (const [n, label, at, dir, zEnd] of sides) {
    const add = (idp: string, name: string, mid: number, z0: number, z1: number, kind: JointKind = j.carcass, short = false) => { if (z1 - z0 > 30) out.push({ id: `${n}-${idp}`, name: `${label} ↔ ${name}`, axis: "x", at, dir, mid, z0, z1, kind, face: s, short }); };
    if (k.bottomPanel) add("b", "bodem", pl + k.bottom / 2, zb, zEnd);
    if (k.topPanel === "panel" || (L && k.topPanel !== "none")) add("t", "bovenpaneel", h - k.top / 2, zb, zEnd);
    else if (k.topPanel === "rails") { add("t0", "traverse voor", h - k.top / 2, d - 100, d, j.carcass, true); add("t1", "traverse achter", h - k.top / 2, zb, zb + 100, j.carcass, true); }
    if (!L) for (const sh of c.interior.shelves) if (sh.fixed && !sh.glass && sh.y <= topY - bottomY) add(`s${sh.id}`, "vaste legplank", bottomY + sh.y + k.shelf / 2, zb, d - 20 - sh.inset, j.shelves);
  }
  if (!L) for (const v of c.interior.dividers) if (v.x > 0 && v.x < w - 2 * s) {
    if (k.bottomPanel) out.push({ id: `v${v.id}-b`, name: "Tussenschot ↔ bodem", axis: "y", at: bottomY, dir: 1, mid: s + v.x, z0: zb, z1: d - 20, kind: j.shelves, face: k.bottom, short: false });
    if (k.topPanel === "panel") out.push({ id: `v${v.id}-t`, name: "Tussenschot ↔ bovenpaneel", axis: "y", at: topY, dir: -1, mid: s + v.x, z0: zb, z1: d - 20, kind: j.shelves, face: k.top, short: false });
  }
  return out;
}
export function jointPositions(jt: Joint, c: CabinetConfig): number[] {
  const len = jt.z1 - jt.z0, first = Math.min(c.joinery.first, len / 3);
  if (!jt.short && c.joinery.rules.length) {
    const n = ruleCount(c.joinery.rules, len);
    return n <= 1 ? [jt.z0 + len / 2] : Array.from({ length: n }, (_, i) => jt.z0 + first + ((len - 2 * first) * i) / (n - 1));
  }
  return spaced(len, jt.short ? 25 : first, jt.short ? 1000 : c.joinery.pitch).map((z) => jt.z0 + z);
}

function connectorAt(idp: string, jt: Joint, z: number): Part[] {
  const P = (u: number, dz = 0): V3 => (jt.axis === "x" ? [jt.at + jt.dir * u, jt.mid, z + dz] : [jt.mid, jt.at + jt.dir * u, z + dz]);
  const across = jt.axis === "x" ? "y" : "x";
  const bx = (key: string, name: string, role: Role, len: number, thick: number, wide: number, u: number) => box(`${idp}${key}`, name, role, jt.axis === "x" ? [len, thick, wide] : [thick, len, wide], P(u));
  switch (jt.kind) {
    case "dowel": return [cyl(`${idp}d`, "Deuvel 8 × 30", "wood", 8, 30, P(5), jt.axis)];
    case "lamello": return [bx("l", "Lamello nr. 20", "wood", 23, 4, 56, 0)];
    case "clamex": return [bx("c", "Clamex P-14", "dark", 20, 8, 66, 0)];
    case "domino": return [bx("o", "Domino 8 × 40", "wood", 40, 8, 22, 5)];
    case "confirmat": return [cyl(`${idp}s`, "Confirmatschroef 7 × 50", "metal", 7, 50, P(25 - jt.face), jt.axis)];
    case "screw": return [cyl(`${idp}s`, "Schroef 4 × 50", "metal", 4, 50, P(25 - jt.face), jt.axis)];
    case "pocket": return [cyl(`${idp}s`, "Pocket-hole schroef", "metal", 4, 32, P(12), jt.axis)];
    case "dowel_cam": return [cyl(`${idp}k`, "Excenter 15 mm", "metal", 15, 13, P(34), across), cyl(`${idp}b`, "Verbindingsbout", "metal", 7, 34, P(17), jt.axis), cyl(`${idp}d`, "Deuvel 8 × 30", "wood", 8, 30, P(5, 32), jt.axis)];
  }
}
const legCount = (c: CabinetConfig, dims: Dims, mount: Mount) => (mount === "wall" || plinthOf(c, mount) <= 0 || c.hardware.legs !== "adjustable" ? 0 : c.shape === "L" || c.shape === "diagonal" ? 6 : dims.w > 900 ? 6 : 4);
/** Connections, legs and hangers as drawable parts (ids start with "cx-"). */
export function connectorParts(c: CabinetConfig, dims: Dims, mount: Mount): Part[] {
  const { w, h, d } = dims, k = c.construction, pl = Math.min(plinthOf(c, mount), h / 3), out: Part[] = [];
  for (const jt of cabinetJoints(c, dims, mount)) jointPositions(jt, c).forEach((z, i) => out.push(...connectorAt(`cx-${jt.id}-${i}`, jt, z)));
  const legs = legCount(c, dims, mount), zf = Math.max(80, d - k.plinthRecess - 70);
  if (legs) { const xs = legs === 6 ? [60, w / 2, w - 60] : [60, w - 60]; xs.forEach((x, i) => [70, zf].forEach((z, n) => out.push(cyl(`cx-leg-${i}${n}`, "Stelpoot", "dark", 34, pl, [x, pl / 2, z]), cyl(`cx-foot-${i}${n}`, "Stelpoot", "dark", 60, 8, [x, 4, z])))); }
  if (mount !== "wall" && pl > 0 && c.hardware.legs === "fixed") [k.side / 2, w - k.side / 2].forEach((x, i) => out.push(box(`cx-base-${i}`, "Sokkel", "interior", [k.side, pl, zf], [x, pl / 2, zf / 2])));
  if (mount === "wall" && c.hardware.hanger !== "screws") {
    const y = h - (k.topPanel === "none" ? 0 : k.top) - 32, z = (k.backPanel ? k.back : 0) + 11;
    [k.side + 24, w - k.side - 24].forEach((x, i) => out.push(box(`cx-hang-${i}`, "Ophangbeugel", "metal", [44, 60, 22], [x, y, z])));
    out.push(box("cx-rail", "Ophangrail", "metal", [w - 40, 30, 3], [w / 2, y + 20, -1.5]));
  }
  return out;
}

const ruleText = (rules: SizeRule[]) => ordered(rules).map((r, i, all) => (i === all.length - 1 && all.length > 1 ? `daarboven ${r.count}` : `${r.count} tot ${r.upTo} mm`)).join(", ");
export type HardwareLine = { key: string; group: "Verbindingen" | "Scharnieren en kleppen" | "Grepen" | "Laden" | "Korpus" | "Interieur" | "Eigen beslag"; name: string; qty: number; unit: "st" | "m"; /** Follows the cabinet's size or contents. */ variable: boolean; rule: string; /** Quantity formula for the price calculation (variables w, h, d, doors, drawers, shelves). */ formula: string; hardwareId?: string | null };
/** Every connection and fitting the configuration needs at these dimensions. */
export function hardwareList(c: CabinetConfig, dims: Dims, mount: Mount, handle: "bar" | "knob" | "none" = "bar"): HardwareLine[] {
  const { w, h } = dims, k = c.construction, hw = c.hardware, out: HardwareLine[] = [];
  const add = (line: HardwareLine) => { const same = out.find((o) => o.key === line.key); if (same) { same.qty += line.qty; same.formula = /^[\d.]+$/.test(same.formula) && /^[\d.]+$/.test(line.formula) ? String(same.qty) : `${same.formula} + ${line.formula}`; } else if (line.qty > 0) out.push(line); };
  const round = (n: number) => Math.round(n * 1000) / 1000;

  const joints = cabinetJoints(c, dims, mount), off = (k.backPanel ? k.back : 0) + 2 * c.joinery.first;
  const tally = new Map<string, { full: number; fixed: number; qty: number }>(), byRule = c.joinery.rules.length > 0;
  for (const jt of joints) {
    const n = jointPositions(jt, c).length;
    for (const name of JOINT_ITEMS[jt.kind]) { const t = tally.get(name) ?? { full: 0, fixed: 0, qty: 0 }; t.qty += n; if (jt.short) t.fixed += n; else t.full++; tally.set(name, t); }
  }
  for (const [name, t] of tally) add({ key: `joint:${name}`, group: "Verbindingen", name, qty: t.qty, unit: "st", variable: t.full > 0, rule: byRule ? `volgens tabel: ${ruleText(c.joinery.rules)}` : `hoogstens ${c.joinery.pitch} mm uit elkaar, ${c.joinery.first} mm van de rand`, formula: [t.full ? `${t.full} * ${byRule ? `(${ruleFormula(c.joinery.rules, `d - ${k.backPanel ? k.back : 0}`)})` : `MAX(2, CEIL((d - ${round(off)}) / ${c.joinery.pitch}) + 1)`}` : "", t.fixed ? String(t.fixed) : ""].filter(Boolean).join(" + ") });
  if (k.backPanel && c.joinery.back !== "groove") {
    const step = c.joinery.back === "nailed" ? 150 : 200, n = Math.ceil((2 * (w + h)) / step);
    add({ key: "back", group: "Verbindingen", name: c.joinery.back === "nailed" ? "Nagels of nieten achterwand" : "Schroef 3,5 × 16 mm achterwand", qty: n, unit: "st", variable: true, rule: `elke ${step} mm rondom`, formula: `CEIL(2 * (w + h) / ${step})` });
  }

  const pl = plinthOf(c, mount), zones = layoutZones(c.zones, h, pl), handleKind = hw.pushToOpen ? "none" : hw.handle === "model" ? handle : hw.handle;
  let doors = 0, fronts = 0, hinges = 0, handles = 0, pushers = 0;
  const corner = c.shape === "L" || c.shape === "diagonal";
  const fixedSum = c.zones.reduce((n, z) => n + z.height, 0), autoZones = c.zones.filter((z) => z.height === 0).length, fits = fixedSum <= h - pl && autoZones > 0;
  const blindW = c.shape === "blind_left" || c.shape === "blind_right" ? Math.min(c.corner || Math.round(w / 2), w - 150) : 0;
  /** Hinge terms for the price formula: per door-height expression, how many doors use it. */
  const byHeight = new Map<string, number>(); let hingeConst = 0;
  for (const { zone, y0, y1 } of zones) {
    const fh = Math.max(0, y1 - y0 - k.gap);
    if (zone.kind === "doors") for (const dr of corner ? zone.doors.slice(0, 1) : zone.doors) {
      doors++; fronts++;
      if (sideHinged(dr.hinge)) {
        const share = zone.doors.reduce((n, x) => n + x.share, 0) || 1, fw = corner ? 0 : ((w - blindW) * dr.share) / share - k.gap, times = corner && c.shape === "L" ? 2 : 1;
        hinges += doorHinges(c, fh, fw) * times;
        const wide = hw.hingeWide > 0 && fw >= hw.hingeWide ? 1 : 0;
        if (zone.height === 0 && fits) { const expr = `(h - ${round(pl + fixedSum)}) / ${autoZones} - ${k.gap}`; byHeight.set(expr, (byHeight.get(expr) ?? 0) + times); hingeConst += wide * times; }
        else hingeConst += doorHinges(c, fh, fw) * times;
      }
      else if (dr.hinge === "top" || dr.hinge === "lift" || dr.hinge === "fold") add({ key: `flap:${dr.hinge}`, group: "Scharnieren en kleppen", name: `Klepbeslag ${HINGES[dr.hinge]} (set)`, qty: 1, unit: "st", variable: false, rule: "1 set per klep", formula: "1" });
      else if (dr.hinge === "bottom") { add({ key: "flap:bottom", group: "Scharnieren en kleppen", name: "Klepscharnier", qty: 2, unit: "st", variable: false, rule: "2 per klep", formula: "2" }); add({ key: "flap:stay", group: "Scharnieren en kleppen", name: "Klephouder", qty: 1, unit: "st", variable: false, rule: "1 per klep", formula: "1" }); }
      else add({ key: "slide", group: "Scharnieren en kleppen", name: "Schuifdeurbeslag (set per deur)", qty: 1, unit: "st", variable: false, rule: "1 set per schuifdeur", formula: "1" });
      if (dr.hinge.startsWith("bifold")) add({ key: "bifold", group: "Scharnieren en kleppen", name: "Vouwdeurscharnier (middenscharnier)", qty: doorHinges(c, fh), unit: "st", variable: hw.hingeCount === 0, rule: "tussen de twee deurdelen", formula: String(doorHinges(c, fh)) });
      if (handleKind !== "none") handles++; else if (hw.pushToOpen) pushers++;
    }
    if (zone.kind === "drawer") {
      fronts += zone.columns;
      const dw = zone.drawer, tip = dw.motion === "tipon" || dw.motion === "tipon_blumotion" || dw.motion === "servo";
      if (handleKind !== "none" && (!tip || handleKind === "grip")) handles += zone.columns;
      add(drawerLine(dw, zone.columns, dims.d - (k.backPanel ? k.back : 0) - 5));
    }
  }
  for (const inn of c.interior.inner) add(drawerLine(inn.drawer, 1, dims.d - (k.backPanel ? k.back : 0) - 25, "Binnenlade "));
  if (hinges) {
    const perDoor = hw.hingeCount > 0, table = hw.hingeRules.length ? hw.hingeRules : HINGE_GUIDE;
    const sized = [...[...byHeight].map(([expr, n]) => `${n} * (${ruleFormula(table, expr)})`), ...(hingeConst ? [String(hingeConst)] : [])].join(" + ");
    const formula = perDoor ? `doors * ${hw.hingeCount}` : sized && sized.length <= 420 ? sized : String(hinges);
    add({ key: "hinge", group: "Scharnieren en kleppen", name: `${HINGE_TYPES[hw.hinge]}${hw.softClose ? " met demping" : ""}`, qty: hinges, unit: "st", variable: !perDoor, rule: perDoor ? `vast ${hw.hingeCount} per deur` : `volgt de deurhoogte (${ruleText(table)})${hw.hingeWide ? `, +1 vanaf ${hw.hingeWide} mm deurbreedte` : ""}`, formula });
    add({ key: "plate", group: "Scharnieren en kleppen", name: "Montageplaat scharnier", qty: hinges, unit: "st", variable: !perDoor, rule: "1 per scharnier", formula });
  }
  if (handles) {
    const fit = hw.handleFit, label = handleKind === "bar" ? "Stanggreep" : handleKind === "knob" ? "Knop" : handleKind === "grip" ? "Greeplijst" : "Randgreep";
    const size = handleKind === "knob" ? "" : fit === "fixed" ? ` ${Math.round(hw.handleLength)} mm` : fit === "full" ? " op frontmaat" : " (lengte volgt het front)";
    add({ key: "handle", group: "Grepen", name: `${label}${size}`, qty: handles, unit: "st", variable: fit !== "fixed" && handleKind !== "knob", rule: "1 per front", formula: String(handles) });
  }
  if (pushers) add({ key: "push", group: "Grepen", name: "Push-to-open drukker", qty: pushers, unit: "st", variable: false, rule: "1 per deur", formula: String(pushers) });

  const pins = c.interior.shelves.filter((sh) => !sh.fixed && !sh.glass).length, glass = c.interior.shelves.filter((sh) => sh.glass).length;
  if (pins) add({ key: "pins", group: "Interieur", name: "Plankdrager 5 mm", qty: pins * 4, unit: "st", variable: false, rule: "4 per losse legplank", formula: String(pins * 4) });
  if (glass) add({ key: "glasspins", group: "Interieur", name: "Glasplaatdrager", qty: glass * 4, unit: "st", variable: false, rule: "4 per glazen legplank", formula: String(glass * 4) });
  for (const a of c.interior.accessories) add({ key: `acc:${a.kind}`, group: "Interieur", name: ACCESSORIES[a.kind], qty: 1, unit: "st", variable: false, rule: "per stuk", formula: "1" });

  const legs = legCount(c, dims, mount);
  if (legs) { add({ key: "legs", group: "Korpus", name: `Stelpoot ${Math.round(pl)} mm`, qty: legs, unit: "st", variable: true, rule: "4 tot 900 mm breed, daarboven 6", formula: c.shape === "L" || c.shape === "diagonal" ? "6" : "IF(w > 900, 6, 4)" }); add({ key: "plinthclip", group: "Korpus", name: "Plintclip", qty: legs / 2, unit: "st", variable: true, rule: "1 per voorste poot", formula: c.shape === "L" || c.shape === "diagonal" ? "3" : "IF(w > 900, 3, 2)" }); }
  if (mount === "wall") {
    if (hw.hanger === "screws") add({ key: "wallscrews", group: "Korpus", name: "Bevestigingsschroef met plug", qty: 4, unit: "st", variable: false, rule: "4 per kast", formula: "4" });
    else { add({ key: "hanger", group: "Korpus", name: HANGERS[hw.hanger].replace(" + rail", ""), qty: 2, unit: "st", variable: false, rule: "2 per kast", formula: "2" }); add({ key: "rail", group: "Korpus", name: "Ophangrail", qty: round(w / 1000), unit: "m", variable: true, rule: "kastbreedte", formula: "w / 1000" }); }
  }

  const counts = countComponents(c);
  for (const e of hw.extra) {
    const by = { fixed: [1, ""], door: [doors, "doors * "], drawer: [counts.drawers, "drawers * "], front: [fronts, "(doors + drawers) * "], shelf: [counts.shelves, "shelves * "], hinge: [hinges, ""], width: [w / 1000, "w / 1000 * "], height: [h / 1000, "h / 1000 * "] } as const;
    const [n, f] = by[e.mode], qty = round(n * e.qty);
    out.push({ key: `extra:${e.id}`, group: "Eigen beslag", name: e.name || "Beslag", qty, unit: e.mode === "width" || e.mode === "height" ? "m" : "st", variable: e.mode !== "fixed", rule: `${QTY_MODES[e.mode]} × ${e.qty}`, formula: e.mode === "hinge" ? String(qty) : `${f}${e.qty}`, hardwareId: e.hardwareId });
  }
  return out;
}
function drawerLine(dw: Drawer, n: number, depth: number, prefix = ""): HardwareLine {
  const frame = dw.system === "frame", nl = dw.length || nominalLength(depth);
  const name = frame ? `${prefix}${LEGRABOX.systems.frame}` : `${prefix}${LEGRABOX.systems[dw.system]} ${dw.side} · ${nl} mm · ${LEGRABOX.loads[dw.load]} · ${LEGRABOX.motions[dw.motion]}`;
  return { key: `drawer:${name}`, group: "Laden", name, qty: n, unit: "st", variable: !frame && dw.length === 0, rule: !frame && dw.length === 0 ? "lengte volgt de kastdiepte" : "1 set per lade", formula: String(n) };
}
