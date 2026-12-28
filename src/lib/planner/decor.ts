/** Decor catalogue. GLB models (when hosted locally) + procedural decor that always works. */
export type DecorCategory = "Plants" | "Vases" | "Table & food" | "Kitchen & bath" | "Lighting" | "Furniture" | "Wall & shelf";
export type DecorEntry = {
  kind: string;
  label: string;
  category: DecorCategory;
  /** GLB model URL (local asset, or undefined for procedural). */
  url?: string;
  thumb?: string;
  height?: number;
  hang?: boolean;
  wall?: boolean;
  /** Rendered with built-in procedural geometry (always available). */
  procedural?: boolean;
};

const builtins: DecorEntry[] = [
  { kind: "plant", label: "Plant", category: "Plants", thumb: "https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=400&h=400&fit=crop&auto=format", height: 0.8, procedural: true },
  { kind: "glass", label: "Glass", category: "Table & food", height: 0.12, procedural: true },
  { kind: "pendant", label: "Pendant light", category: "Lighting", height: 0.28, hang: true, procedural: true },
];

// Library assets may not exist on this machine (some are ignored by git). Only surface an entry when Vite bundled the file.
const glbUrls = import.meta.glob("../../assets/decor/*.glb.asset.json", { eager: true, import: "url" }) as Record<string, string>;
const thumbUrls = import.meta.glob("../../assets/decor/*.png.asset.json", { eager: true, import: "url" }) as Record<string, string>;

const glb: { kind: string; label: string; category: DecorCategory; file: string; height?: number; hang?: boolean; wall?: boolean }[] = [
  { kind: "potted_plant_04", label: "Potted plant", category: "Plants", file: "potted_plant_04_1k-5d9eefaa.glb", height: 0.45 },
  { kind: "potted_plant_02", label: "Large potted plant", category: "Plants", file: "potted_plant_02_1k-a0b6c3c8.glb", height: 0.7 },
  { kind: "anthurium_botany_01", label: "Anthurium", category: "Plants", file: "anthurium_botany_01-4c4d2853.glb", height: 0.35 },
  { kind: "calathea_orbifolia_01", label: "Calathea", category: "Plants", file: "calathea_orbifolia_01_2k-e4648223.glb", height: 0.55 },
  { kind: "planter_box_01", label: "Planter box", category: "Plants", file: "planter_box_01_1k-c5dc3a96.glb", height: 0.25 },
  { kind: "ceramic_vase_02", label: "Ceramic vase", category: "Vases", file: "Ceramic_Vase_02-1ca6821f.glb", height: 0.3 },
  { kind: "ceramic_vase_03", label: "Ceramic vase (tall)", category: "Vases", file: "Ceramic_Vase_03-d893d291.glb", height: 0.35 },
  { kind: "brass_vase_01", label: "Brass vase", category: "Vases", file: "brass_vase_01_1k-0d90f8a2.glb", height: 0.28 },
  { kind: "antique_ceramic_vase_01", label: "Antique vase", category: "Vases", file: "antique_ceramic_vase_01_1k-7a0ac7c1.glb", height: 0.32 },
  { kind: "jug_01", label: "Jug", category: "Vases", file: "jug_01_1k-f6adcf04.glb", height: 0.25 },
  { kind: "wooden_bowl_02", label: "Wooden bowl", category: "Vases", file: "wooden_bowl_02_1k-8ac92edf.glb", height: 0.1 },
  { kind: "wooden_cutting_board", label: "Cutting board", category: "Table & food", file: "wooden_cutting_board_1k-9056b53b.glb", height: 0.03 },
  { kind: "tea_set_01", label: "Tea set", category: "Table & food", file: "tea_set_01_1k-d3078753.glb", height: 0.2 },
  { kind: "wine_bottles_01", label: "Wine bottles", category: "Table & food", file: "wine_bottles_01_1k-8d1c7e1c.glb", height: 0.32 },
  { kind: "brass_goblets", label: "Brass goblets", category: "Table & food", file: "brass_goblets_1k-b1e13eb5.glb", height: 0.18 },
  { kind: "food_apple_01", label: "Apple", category: "Table & food", file: "food_apple_01_1k-2e96f44c.glb", height: 0.08 },
  { kind: "croissant", label: "Croissant", category: "Table & food", file: "Croissant-4520674a.glb", height: 0.06 },
  { kind: "carrot_cake", label: "Carrot cake", category: "Table & food", file: "carrot_cake_1k-a3edafcc.glb", height: 0.12 },
  { kind: "lemon", label: "Lemon", category: "Table & food", file: "Lemon-8f33ae86.glb", height: 0.08 },
  { kind: "bananas", label: "Bananas", category: "Table & food", file: "bananas-10a03f51.glb", height: 0.06 },
  { kind: "pot_enamel_01", label: "Enamel pot", category: "Kitchen & bath", file: "pot_enamel_01_1k-98f53a59.glb", height: 0.18 },
  { kind: "wooden_spoon", label: "Wooden spoon", category: "Kitchen & bath", file: "wooden_spoon_01_1k-f9a22e95.glb", height: 0.3 },
  { kind: "wicker_basket_01", label: "Wicker basket", category: "Kitchen & bath", file: "wicker_basket_01_1k-81e5f5e2.glb", height: 0.25 },
  { kind: "modern_ceiling_lamp_01", label: "Ceiling lamp", category: "Lighting", file: "modern_ceiling_lamp_01_1k-ea2f1c0c.glb", height: 0.2, hang: true },
  { kind: "hanging_industrial_lamp", label: "Industrial lamp", category: "Lighting", file: "hanging_industrial_lamp_1k-8a1fb8c5.glb", height: 0.35, hang: true },
  { kind: "wooden_candlestick", label: "Candlestick", category: "Lighting", file: "wooden_candlestick_1k-9916f39c.glb", height: 0.25 },
  { kind: "bar_chair_round_01", label: "Bar chair", category: "Furniture", file: "bar_chair_round_01_1k-3f2d22fb.glb", height: 0.75 },
  { kind: "wooden_stool_01", label: "Wooden stool", category: "Furniture", file: "wooden_stool_01_1k-bd89e56d.glb", height: 0.45 },
  { kind: "dining_chair_02", label: "Dining chair", category: "Furniture", file: "dining_chair_02_1k-8a2cd9b7.glb", height: 0.85 },
  { kind: "round_wooden_table_01", label: "Round table", category: "Furniture", file: "round_wooden_table_01_1k-3ecff37d.glb", height: 0.75 },
  { kind: "dining_table", label: "Dining table", category: "Furniture", file: "Dining_Table-6bf5c8d9.glb", height: 0.75 },
  { kind: "hanging_picture_frame_01", label: "Picture frame", category: "Wall & shelf", file: "hanging_picture_frame_01_1k-5a7fc73c.glb", height: 0.6, wall: true },
  { kind: "standing_picture_frame_01", label: "Standing frame", category: "Wall & shelf", file: "standing_picture_frame_01_1k-326d8536.glb", height: 0.35 },
  { kind: "book_encyclopedia_set_01", label: "Books", category: "Wall & shelf", file: "book_encyclopedia_set_01_1k-b82f9d12.glb", height: 0.28 },
];

const glbDecor: DecorEntry[] = glb.flatMap(({ kind, label, category, file, ...rest }) => {
  const model = file.replace(/\.glb$/, "");
  const url = glbUrls[`../../assets/decor/${model}.glb.asset.json`];
  const thumb = thumbUrls[`../../assets/decor/${model}.png.asset.json`];
  if (!url) return [];
  const e: DecorEntry = { kind, label, category, url, ...rest };
  if (thumb) e.thumb = thumb;
  return [e];
});

/** Procedural decor: always available, no external assets needed. */
const proc = (kind: string, label: string, category: DecorCategory, options?: Pick<DecorEntry, "height" | "hang" | "wall">): DecorEntry => ({ kind, label, category, procedural: true, ...options });
const ph = (id: string, res = "1k") => `/decor/ph/${id}/${id}_${res}.gltf`;
const phThumb = (id: string) => `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=256&height=256`;

export const PROCEDURAL_DECOR: DecorEntry[] = [
  // Plants (real PBR models where available)
  { kind:"p_plant_small", label:"Small plant", category:"Plants", height:0.35, url:ph("potted_plant_04"), thumb:phThumb("potted_plant_04") },
  { kind:"p_plant_medium", label:"Indoor plant", category:"Plants", height:0.7, url:ph("potted_plant_02"), thumb:phThumb("potted_plant_02") },
  { kind:"p_plant_tall", label:"Tall plant", category:"Plants", height:1.2, url:ph("potted_plant_01"), thumb:phThumb("potted_plant_01") },
  { kind:"p_plant_floor", label:"Floor plant", category:"Plants", height:1.6, url:ph("potted_plant_02"), thumb:phThumb("potted_plant_02") },
  { kind:"p_herbs", label:"Herb pots", category:"Plants", height:0.28, procedural:true, thumb:"/thumbs/decor/p_herbs.svg" },
  { kind:"p_olive", label:"Olive tree", category:"Plants", height:1.8, procedural:true, thumb:"/thumbs/decor/p_olive.svg" },
  { kind:"p_succulent", label:"Succulent", category:"Plants", height:0.18, procedural:true, thumb:"/thumbs/decor/p_succulent.svg" },
  { kind:"p_monstera", label:"Monstera", category:"Plants", height:0.95, procedural:true, thumb:"/thumbs/decor/p_monstera.svg" },
  { kind:"p_bamboo", label:"Bamboo plant", category:"Plants", height:1.1, procedural:true, thumb:"/thumbs/decor/p_bamboo.svg" },
  { kind:"p_flowers", label:"Flower vase", category:"Plants", height:0.42, procedural:true, thumb:"/thumbs/decor/p_flowers.svg" },
  { kind:"p_hanging_plant", label:"Hanging plant", category:"Plants", height:0.55, hang:true, procedural:true, thumb:"/thumbs/decor/p_hanging_plant.svg" },

  // Vases / decor
  { kind:"p_vase_ceramic", label:"Ceramic vase", category:"Vases", height:0.28, url:ph("ceramic_vase_01"), thumb:phThumb("ceramic_vase_01") },
  { kind:"p_vase_tall", label:"Tall vase", category:"Vases", height:0.42, url:ph("ceramic_vase_02"), thumb:phThumb("ceramic_vase_02") },
  { kind:"p_vase_glass", label:"Glass vase", category:"Vases", height:0.3, url:ph("ceramic_vase_03"), thumb:phThumb("ceramic_vase_03") },
  { kind:"p_bowl_decor", label:"Decorative bowl", category:"Vases", height:0.12, procedural:true, thumb:"/thumbs/decor/p_bowl_decor.svg" },
  { kind:"p_vase_bud", label:"Bud vase", category:"Vases", height:0.18, procedural:true, thumb:"/thumbs/decor/p_vase_bud.svg" },
  { kind:"p_sculpture", label:"Sculpture", category:"Vases", height:0.32, procedural:true, thumb:"/thumbs/decor/p_sculpture.svg" },
  { kind:"p_tray_decor", label:"Decor tray", category:"Vases", height:0.05, procedural:true, thumb:"/thumbs/decor/p_tray_decor.svg" },
  { kind:"p_candle_holder", label:"Candle holder", category:"Vases", height:0.22, procedural:true, thumb:"/thumbs/decor/p_candle_holder.svg" },

  // Table & food
  { kind:"p_fruit_apple", label:"Apple", category:"Table & food", height:0.08, url:ph("food_apple_01"), thumb:phThumb("food_apple_01") },
  { kind:"p_fruit_lime", label:"Lime", category:"Table & food", height:0.07, url:ph("food_lime_01"), thumb:phThumb("food_lime_01") },
  { kind:"p_fruit_kiwi", label:"Kiwi", category:"Table & food", height:0.07, url:ph("food_kiwi_01"), thumb:phThumb("food_kiwi_01") },
  { kind:"p_fruit_bowl", label:"Fruit bowl", category:"Table & food", height:0.18, procedural:true, thumb:"https://images.unsplash.com/photo-1519996529931-28324d5a630e?w=300&h=300&fit=crop&auto=format" },
  { kind:"p_bread_board", label:"Bread board", category:"Table & food", height:0.06, procedural:true, thumb:"/thumbs/decor/p_bread_board.svg" },
  { kind:"p_coffee_set", label:"Coffee set", category:"Table & food", height:0.16, procedural:true, thumb:"/thumbs/decor/p_coffee_set.svg" },
  { kind:"p_cookbook", label:"Cookbook", category:"Table & food", height:0.03, procedural:true, thumb:"/thumbs/decor/p_cookbook.svg" },
  { kind:"p_wine_bottle", label:"Wine bottle", category:"Table & food", height:0.32, procedural:true, thumb:"/thumbs/decor/p_wine_bottle.svg" },
  { kind:"p_glasses", label:"Drinking glasses", category:"Table & food", height:0.14, procedural:true, thumb:"/thumbs/decor/p_glasses.svg" },
  { kind:"p_mug", label:"Mug", category:"Table & food", height:0.1, procedural:true, thumb:"/thumbs/decor/p_mug.svg" },
  { kind:"p_plate_stack", label:"Plate stack", category:"Table & food", height:0.06, procedural:true, thumb:"/thumbs/decor/p_plate_stack.svg" },
  { kind:"p_serving_tray", label:"Serving tray", category:"Table & food", height:0.05, procedural:true, thumb:"/thumbs/decor/p_serving_tray.svg" },
  { kind:"p_oil_bottles", label:"Oil & vinegar", category:"Table & food", height:0.28, procedural:true, thumb:"/thumbs/decor/p_oil_bottles.svg" },
  { kind:"p_bottle_clear", label:"Glass bottle", category:"Table & food", height:0.3, procedural:true, thumb:"/thumbs/decor/p_bottle_clear.svg" },
  { kind:"p_bottle_wine_set", label:"Wine set", category:"Table & food", height:0.32, procedural:true, thumb:"/thumbs/decor/p_bottle_wine_set.svg" },
  { kind:"p_carafe", label:"Carafe", category:"Table & food", height:0.28, procedural:true, thumb:"/thumbs/decor/p_carafe.svg" },

  // Kitchen & bath
  { kind:"p_canisters", label:"Canisters", category:"Kitchen & bath", height:0.22, procedural:true, thumb:"/thumbs/decor/p_canisters.svg" },
  { kind:"p_soap", label:"Soap dispenser", category:"Kitchen & bath", height:0.2, procedural:true, thumb:"/thumbs/decor/p_soap.svg" },
  { kind:"p_towel_stack", label:"Towel stack", category:"Kitchen & bath", height:0.12, procedural:true, thumb:"/thumbs/decor/p_towel_stack.svg" },
  { kind:"p_utensil_holder", label:"Utensil holder", category:"Kitchen & bath", height:0.24, procedural:true, thumb:"/thumbs/decor/p_utensil_holder.svg" },
  { kind:"p_kettle", label:"Kettle", category:"Kitchen & bath", height:0.22, procedural:true, thumb:"/thumbs/decor/p_kettle.svg" },
  { kind:"p_toaster", label:"Toaster", category:"Kitchen & bath", height:0.2, procedural:true, thumb:"/thumbs/decor/p_toaster.svg" },
  { kind:"p_coffee_machine", label:"Coffee machine", category:"Kitchen & bath", height:0.34, procedural:true, thumb:"/thumbs/decor/p_coffee_machine.svg" },
  { kind:"p_brass_pan", label:"Brass pan", category:"Kitchen & bath", height:0.12, url:ph("brass_pan_01"), thumb:phThumb("brass_pan_01") },
  { kind:"p_brass_pot", label:"Brass pot", category:"Kitchen & bath", height:0.2, url:ph("brass_pot_01"), thumb:phThumb("brass_pot_01") },
  { kind:"p_salt_pepper", label:"Salt & pepper", category:"Kitchen & bath", height:0.14, procedural:true, thumb:"/thumbs/decor/p_salt_pepper.svg" },
  { kind:"p_cutting_boards", label:"Cutting boards", category:"Kitchen & bath", height:0.32, procedural:true, thumb:"/thumbs/decor/p_cutting_boards.svg" },
  { kind:"p_dish_brush", label:"Dish brush set", category:"Kitchen & bath", height:0.18, procedural:true, thumb:"/thumbs/decor/p_dish_brush.svg" },
  { kind:"p_perfume", label:"Perfume bottles", category:"Kitchen & bath", height:0.16, procedural:true, thumb:"/thumbs/decor/p_perfume.svg" },
  { kind:"p_bath_towels", label:"Rolled towels", category:"Kitchen & bath", height:0.16, procedural:true, thumb:"/thumbs/decor/p_bath_towels.svg" },
  { kind:"p_basket", label:"Storage basket", category:"Kitchen & bath", height:0.22, procedural:true, thumb:"/thumbs/decor/p_basket.svg" },

  // Lighting
  { kind:"p_pendant_black", label:"Pendant lamp", category:"Lighting", height:0.28, hang:true, procedural:true, thumb:"/thumbs/decor/p_pendant_black.svg" },
  { kind:"p_pendant_globe", label:"Globe pendant", category:"Lighting", height:0.28, hang:true, procedural:true, thumb:"/thumbs/decor/p_pendant_globe.svg" },
  { kind:"p_ceiling_spot", label:"Ceiling spot", category:"Lighting", height:0.12, hang:true, procedural:true, thumb:"/thumbs/decor/p_ceiling_spot.svg" },
  { kind:"p_table_lamp", label:"Table lamp", category:"Lighting", height:0.42, procedural:true, thumb:"/thumbs/decor/p_table_lamp.svg" },
  { kind:"p_floor_lamp", label:"Floor lamp", category:"Lighting", height:1.6, procedural:true, thumb:"/thumbs/decor/p_floor_lamp.svg" },
  { kind:"p_wall_sconce", label:"Wall sconce", category:"Lighting", height:0.28, wall:true, procedural:true, thumb:"/thumbs/decor/p_wall_sconce.svg" },
  { kind:"p_candle", label:"Candle", category:"Lighting", height:0.18, procedural:true, thumb:"/thumbs/decor/p_candle.svg" },
  { kind:"p_lantern", label:"Lantern", category:"Lighting", height:0.35, procedural:true, thumb:"/thumbs/decor/p_lantern.svg" },
  { kind:"p_chandelier", label:"Chandelier", category:"Lighting", height:0.65, hang:true, url:ph("Chandelier_01"), thumb:phThumb("Chandelier_01") },
  { kind:"p_chandelier_ornate", label:"Ornate chandelier", category:"Lighting", height:0.75, hang:true, url:ph("Chandelier_03"), thumb:phThumb("Chandelier_03") },

  // Furniture
  { kind:"p_stool", label:"Bar stool", category:"Furniture", height:0.75, procedural:true, thumb:"/thumbs/decor/p_stool.svg" },
  { kind:"p_chair", label:"Chair", category:"Furniture", height:0.85, procedural:true, thumb:"/thumbs/decor/p_chair.svg" },
  { kind:"p_table_round", label:"Round table", category:"Furniture", height:0.75, procedural:true, thumb:"/thumbs/decor/p_table_round.svg" },
  { kind:"p_bench", label:"Bench", category:"Furniture", height:0.45, procedural:true, thumb:"/thumbs/decor/p_bench.svg" },
  { kind:"p_table_wood", label:"Wooden table", category:"Furniture", height:0.75, url:ph("wooden_table_02"), thumb:phThumb("wooden_table_02") },
  { kind:"p_coffee_table", label:"Coffee table", category:"Furniture", height:0.42, url:ph("CoffeeTable_01"), thumb:phThumb("CoffeeTable_01") },
  { kind:"p_side_table", label:"Side table", category:"Furniture", height:0.5, procedural:true, thumb:"/thumbs/decor/p_side_table.svg" },
  { kind:"p_ottoman", label:"Ottoman", category:"Furniture", height:0.42, procedural:true, thumb:"/thumbs/decor/p_ottoman.svg" },
  { kind:"p_sofa", label:"Sofa", category:"Furniture", height:0.82, url:ph("sofa_03"), thumb:phThumb("sofa_03") },
  { kind:"p_armchair", label:"Armchair", category:"Furniture", height:0.9, url:ph("ArmChair_01"), thumb:phThumb("ArmChair_01") },
  { kind:"p_armchair_modern", label:"Modern armchair", category:"Furniture", height:0.85, url:ph("modern_arm_chair_01"), thumb:phThumb("modern_arm_chair_01") },
  { kind:"p_dining_chair_wood", label:"Wooden dining chair", category:"Furniture", height:0.9, url:ph("WoodenChair_01"), thumb:phThumb("WoodenChair_01") },
  { kind:"p_dining_table", label:"Dining table", category:"Furniture", height:0.75, procedural:true, thumb:"/thumbs/decor/p_dining_table.svg" },
  { kind:"p_rug", label:"Rug", category:"Furniture", height:0.02, procedural:true, thumb:"/thumbs/decor/p_rug.svg" },
  { kind:"p_carpet_round", label:"Round carpet", category:"Furniture", height:0.02, procedural:true, thumb:"/thumbs/decor/p_carpet_round.svg" },
  { kind:"p_runner", label:"Runner rug", category:"Furniture", height:0.02, procedural:true, thumb:"/thumbs/decor/p_runner.svg" },
  { kind:"p_sofa_modern", label:"Modern sofa", category:"Furniture", height:0.78, procedural:true, thumb:"https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=300&h=300&fit=crop&auto=format" },
  { kind:"p_lounge_chair", label:"Lounge chair", category:"Furniture", height:0.82, procedural:true, thumb:"https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=300&h=300&fit=crop&auto=format" },
  { kind:"p_console_tv", label:"TV console", category:"Furniture", height:0.45, procedural:true, thumb:"https://images.unsplash.com/photo-1600585154526-990dced4db0d?w=300&h=300&fit=crop&auto=format" },
  { kind:"p_coffee_table_modern", label:"Modern coffee table", category:"Furniture", height:0.38, procedural:true, thumb:"https://images.unsplash.com/photo-1634712282287-14ed57b9cc89?w=300&h=300&fit=crop&auto=format" },
  { kind:"p_dining_set", label:"Dining set", category:"Furniture", height:0.75, procedural:true, thumb:"https://images.unsplash.com/photo-1617806118233-18e1de247200?w=300&h=300&fit=crop&auto=format" },
  { kind:"p_arc_floor_lamp", label:"Arc floor lamp", category:"Lighting", height:1.9, procedural:true, thumb:"https://images.unsplash.com/photo-1524484485831-a92ffc0de03f?w=300&h=300&fit=crop&auto=format" },
  { kind:"p_pendant_linear", label:"Linear pendant", category:"Lighting", height:0.12, hang:true, procedural:true, thumb:"https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?w=300&h=300&fit=crop&auto=format" },

  // Wall & shelf
  { kind:"p_frame", label:"Picture frame", category:"Wall & shelf", height:0.6, wall:true, procedural:true, thumb:"/thumbs/decor/p_frame.svg" },
  { kind:"p_frame_large", label:"Large frame", category:"Wall & shelf", height:0.9, wall:true, procedural:true, thumb:"/thumbs/decor/p_frame_large.svg" },
  { kind:"p_frame_fancy", label:"Fancy frame", category:"Wall & shelf", height:0.5, wall:true, url:ph("fancy_picture_frame_01"), thumb:phThumb("fancy_picture_frame_01") },
  { kind:"p_mirror_round", label:"Round mirror", category:"Wall & shelf", height:0.7, wall:true, procedural:true, thumb:"/thumbs/decor/p_mirror_round.svg" },
  { kind:"p_mirror_arch", label:"Arch mirror", category:"Wall & shelf", height:1.0, wall:true, procedural:true, thumb:"/thumbs/decor/p_mirror_arch.svg" },
  { kind:"p_shelf_decor", label:"Wall shelf", category:"Wall & shelf", height:0.18, wall:true, procedural:true, thumb:"/thumbs/decor/p_shelf_decor.svg" },
  { kind:"p_clock", label:"Wall clock", category:"Wall & shelf", height:0.3, wall:true, procedural:true, thumb:"/thumbs/decor/p_clock.svg" },
  { kind:"p_books", label:"Books", category:"Wall & shelf", height:0.24, procedural:true, thumb:"/thumbs/decor/p_books.svg" },
  { kind:"p_wall_art_set", label:"Wall art set", category:"Wall & shelf", height:0.7, wall:true, procedural:true, thumb:"/thumbs/decor/p_wall_art_set.svg" },
  { kind:"p_floating_shelf", label:"Floating shelf", category:"Wall & shelf", height:0.22, wall:true, procedural:true, thumb:"/thumbs/decor/p_floating_shelf.svg" },
];

const seen = new Set<string>();
export const DECOR: DecorEntry[] = [...PROCEDURAL_DECOR, ...glbDecor].filter((d) => { if (seen.has(d.kind)) return false; seen.add(d.kind); return true; });
export const DECOR_CATEGORIES: DecorCategory[] = ["Plants", "Vases", "Table & food", "Kitchen & bath", "Lighting", "Furniture", "Wall & shelf"];
export const decorEntry = (kind: string) => DECOR.find((d) => d.kind === kind);
export const isProceduralDecor = (kind: string) => {
  const e = decorEntry(kind);
  if (e?.url && !e.procedural) return false;
  return !!e?.procedural || kind.startsWith("p_");
};


