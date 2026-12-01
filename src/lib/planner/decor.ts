/** Decor catalogue. Models and pictures are CC0 Poly Haven assets hosted as project assets. */
type Pointer = { url: string };
const models = import.meta.glob<Pointer>("../../assets/models/*.glb.asset.json", { eager: true, import: "default" });
const thumbs = import.meta.glob<Pointer>("../../assets/decor/*.png.asset.json", { eager: true, import: "default" });

export type DecorCategory = "Plants" | "Vases" | "Table & food" | "Lighting" | "Furniture" | "Wall & shelf";
export type DecorEntry = {
  kind: string; label: string; category: DecorCategory; url: string; thumb: string;
  /** Scale the model to this height (m); otherwise it keeps its real-world size. */
  height?: number;
  /** Hangs from the ceiling and lights the room. */
  hang?: boolean;
  /** Keeps its height while it is dragged (wall pieces). */
  wall?: boolean;
};
type Row = [kind: string, model: string, label: string, category: DecorCategory, options?: Pick<DecorEntry, "height" | "hang" | "wall">];
const rows: Row[] = [
  ["plant", "potted_plant_01", "Potted plant", "Plants", { height: 0.55 }],
  ["potted_plant_02", "potted_plant_02", "Leafy plant", "Plants"],
  ["potted_plant_04", "potted_plant_04", "Succulent", "Plants"],
  ["anthurium_botany_01", "anthurium_botany_01", "Anthurium", "Plants"],
  ["calathea_orbifolia_01", "calathea_orbifolia_01", "Calathea", "Plants"],
  ["planter_box_01", "planter_box_01", "Planter box", "Plants"],
  ["vase", "ceramic_vase_01", "Ceramic vase", "Vases", { height: 0.26 }],
  ["ceramic_vase_02", "ceramic_vase_02", "Round vase", "Vases"],
  ["ceramic_vase_03", "ceramic_vase_03", "Tall vase", "Vases"],
  ["brass_vase_01", "brass_vase_01", "Brass vase", "Vases"],
  ["antique_ceramic_vase_01", "antique_ceramic_vase_01", "Antique vase", "Vases"],
  ["jug_01", "jug_01", "Jug", "Vases"],
  ["bowl", "wooden_bowl_01", "Wooden bowl", "Table & food", { height: 0.12 }],
  ["wooden_bowl_02", "wooden_bowl_02", "Shallow bowl", "Table & food"],
  ["tea_set_01", "tea_set_01", "Tea set", "Table & food"],
  ["wine_bottles_01", "wine_bottles_01", "Wine bottles", "Table & food"],
  ["brass_goblets", "brass_goblets", "Goblets", "Table & food"],
  ["wooden_cutting_board", "wooden_cutting_board", "Cutting board", "Table & food"],
  ["pot_enamel_01", "pot_enamel_01", "Cooking pot", "Table & food"],
  ["wooden_spoon", "wooden_spoon", "Wooden spoon", "Table & food"],
  ["wicker_basket_01", "wicker_basket_01", "Basket", "Table & food"],
  ["food_apple_01", "food_apple_01", "Apple", "Table & food"],
  ["lemon", "lemon", "Lemon", "Table & food"],
  ["bananas", "bananas", "Bananas", "Table & food"],
  ["croissant", "croissant", "Croissant", "Table & food"],
  ["carrot_cake", "carrot_cake", "Cake", "Table & food"],
  ["modern_ceiling_lamp_01", "modern_ceiling_lamp_01", "Ceiling lamp", "Lighting", { hang: true }],
  ["hanging_industrial_lamp", "hanging_industrial_lamp", "Pendant lamp", "Lighting", { hang: true }],
  ["wooden_candlestick", "wooden_candlestick", "Candlestick", "Lighting"],
  ["bar_chair_round_01", "bar_chair_round_01", "Bar stool", "Furniture"],
  ["wooden_stool_01", "wooden_stool_01", "Stool", "Furniture"],
  ["dining_chair_02", "dining_chair_02", "Dining chair", "Furniture"],
  ["round_wooden_table_01", "round_wooden_table_01", "Round table", "Furniture"],
  ["dining_table", "dining_table", "Dining table", "Furniture"],
  ["hanging_picture_frame_01", "hanging_picture_frame_01", "Picture frame", "Wall & shelf", { wall: true }],
  ["standing_picture_frame_01", "standing_picture_frame_01", "Standing frame", "Wall & shelf"],
  ["book_encyclopedia_set_01", "book_encyclopedia_set_01", "Books", "Wall & shelf"],
];
/** Only entries whose model and picture were actually hosted are offered. */
export const DECOR: DecorEntry[] = rows.flatMap(([kind, model, label, category, options]) => {
  const url = models[`../../assets/models/${model}.glb.asset.json`]?.url, thumb = thumbs[`../../assets/decor/${model}.png.asset.json`]?.url;
  return url && thumb ? [{ kind, label, category, url, thumb, ...options }] : [];
});
export const DECOR_CATEGORIES: DecorCategory[] = ["Plants", "Vases", "Table & food", "Lighting", "Furniture", "Wall & shelf"];
export const decorEntry = (kind: string) => DECOR.find((d) => d.kind === kind);
