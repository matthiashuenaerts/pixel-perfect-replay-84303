import type { FinishModel, Placed, Scene } from "./model";
import { resolveItemAttachments } from "./geometry";

/** A shared model overrides matching slots, while retaining item-specific slots. */
export function resolveSlots(item: Placed, models: FinishModel[]): Record<string, string> {
  const model = models.find((m) => m.id === item.modelId);
  return { ...item.slots, ...(model?.slots ?? {}) };
}

/** Resolve slots before persisting so normalized placed_items agree with the live preview. */
export function resolveScene(scene: Scene): Scene {
  return { ...scene, items: resolveItemAttachments(scene.items).map((item) => ({ ...item, slots: resolveSlots(item, scene.models) })) };
}