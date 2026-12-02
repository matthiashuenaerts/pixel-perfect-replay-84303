import { describe, expect, it } from "vitest";
import { calculateItemCost } from "@/lib/engine/cost";
import { resolveScene, resolveSlots } from "@/lib/planner/finishes";
import { newScene, rectangleRoom, sceneSchema, type Placed } from "@/lib/planner/model";
const modelId = "10000000-0000-4000-8000-000000000001";
const item: Placed = {
  id: "10000000-0000-4000-8000-000000000002", roomId: "10000000-0000-4000-8000-000000000003",
  x: 0, y: 0, z: 0, w: 600, h: 720, d: 560, rotation: 0, quantity: 1, notes: "", run: "", slots: { front: "original", carcass: "board" }, modelId,
  snapshot: { id: "10000000-0000-4000-8000-000000000004", name: "Cabinet", sku: "B600", category_id: null, version: 1, mount: "floor", door_count: 1, drawer_count: 0, shelf_count: 1, width_min: 300, width_max: 1200, width_step: 50, height_min: 600, height_max: 900, height_step: 10, depth_min: 300, depth_max: 700, depth_step: 10 },
};
describe("shared project cabinet models", () => {
  it("one model edit changes every linked cabinet without changing unrelated cabinet defaults", () => {
    const models = [{ id: modelId, name: "Oak", slots: { front: "oak" }, style: "flat" as const, handle: "bar" as const as const }];
    const second = { ...item, id: crypto.randomUUID() };
    expect(resolveSlots(item, models)).toEqual({ front: "oak", carcass: "board" });
    expect(resolveSlots(second, models)["front"]).toBe("oak");
    models[0] = { id: modelId, name: "Sage", slots: { front: "sage" }, style: "flat" as const, handle: "bar" as const };
    expect(resolveSlots(item, models)["front"]).toBe("sage");
    expect(resolveSlots(second, models)["front"]).toBe("sage");
    expect(resolveSlots({ ...item, modelId: null }, models)["front"]).toBe("original");
  });
  it("changing only the shared model changes the calculated price", () => {
    const prices = { materials: { oak: { id: "oak", name: "Oak", price: 135, unit: "m2", waste_pct: 0 }, sage: { id: "sage", name: "Sage", price: 118, unit: "m2", waste_pct: 0 } }, hardware: {}, labor: {} };
    const cost = (front: string) => calculateItemCost({ dim: { w: 600, h: 720, d: 560, doors: 1, drawers: 0, shelves: 1 }, components: [{ id: "front", kind: "material", label: "Front", quantity_formula: "area", material_slot: "front" }], slots: resolveSlots(item, [{ id: modelId, name: "Model", style: "flat" as const, handle: "bar" as const, slots: { front } }]), prices, markupPct: 60, rounding: "per_total" });
    expect(cost("oak").sales.toFixed(2)).toBe("93.31");
    expect(cost("sage").sales.toFixed(2)).toBe("81.56");
  });
  it("persists models and resolves normalized material slots without mutating editor state", () => {
    const scene = { ...newScene(rectangleRoom()), items: [item], models: [{ id: modelId, name: "Oak", slots: { front: "oak" }, style: "flat" as const, handle: "bar" as const as const }] };
    const saved = sceneSchema.parse(resolveScene(scene));
    expect(saved.items[0]?.slots["front"]).toBe("oak");
    expect(saved.items[0]?.modelId).toBe(modelId);
    expect(saved.models[0]?.name).toBe("Oak");
    expect(scene.items[0]?.slots["front"]).toBe("original");
  });
  it("opens earlier room plans with safe defaults for the new showroom fields", () => {
    const scene = sceneSchema.parse({ schemaVersion: 1, rooms: [rectangleRoom()], items: [] });
    expect(scene.models).toEqual([]); expect(scene.decor).toEqual([]); expect(scene.appearance.lighting).toBe("day");
  });
});