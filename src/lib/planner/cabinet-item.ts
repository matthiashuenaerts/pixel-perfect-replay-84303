import type { FinishModel, Placed } from "./model";
import { buildCabinet, deriveConfig, moverKeys, type Built, type CabinetConfig, type Mount } from "./cabinet";

export const itemMount = (item: Placed): Mount => (item.snapshot.mount === "wall" ? "wall" : item.snapshot.mount === "tall" ? "tall" : "floor");
/** Panels, plinths, strips and worktops are single boards, not cabinets. */
export const isCabinet = (item: Placed) => item.snapshot.mount !== "worktop" && item.h >= 120 && item.w >= 100 && item.d >= 100;
export const itemConfig = (item: Placed): CabinetConfig => item.config ?? deriveConfig(item.snapshot, { w: item.w, h: item.h, d: item.d });
export function buildItem(item: Placed, models: FinishModel[]): Built | null {
  if (!isCabinet(item)) return null;
  const model = models.find((m) => m.id === item.modelId);
  return buildCabinet(itemConfig(item), { w: item.w, h: item.h, d: item.d }, { mount: itemMount(item), handle: model?.handle ?? "bar", style: model?.style ?? "flat", z: item.z });
}
/** Keys of every door and drawer of the given cabinets. */
export const openKeys = (items: Placed[], models: FinishModel[]) => items.flatMap((i) => { const b = buildItem(i, models); return b ? moverKeys(i.id, b) : []; });
