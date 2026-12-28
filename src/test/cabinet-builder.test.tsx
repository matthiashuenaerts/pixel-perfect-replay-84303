import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CabinetBuilder } from "@/components/library/builder/CabinetBuilder";
import type { Item } from "@/lib/library";
import { PRESETS, buildCabinet, presetConfig, type CabinetConfig } from "@/lib/planner/cabinet";
import { newScene, placeItem, rectangleRoom } from "@/lib/planner/model";

// jsdom has no ResizeObserver; the slider in the 3D toolbar asks for one.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const dims = { w: 600, h: 870, d: 580 };
function setup(config: CabinetConfig = presetConfig(PRESETS.find((p) => p.key === "onder_lade_deur")!, dims)) {
  const base = newScene(rectangleRoom());
  const item = { id: "00000000-0000-4000-8000-000000000002", organization_id: null, name: "Onderkast", sku: null, mount: "floor", width_mm: 600, height_mm: 870, depth_mm: 580, door_count: 1, drawer_count: 1, shelf_count: 1, material_slots: {}, config: null, image_path: null, glb_path: null } as unknown as Item;
  const placed = { ...placeItem(item, base.rooms[0]!.id), id: "00000000-0000-4000-8000-000000000001", ...dims, config };
  const onConfig = vi.fn<(next: CabinetConfig) => void>();
  render(<CabinetBuilder name="Onderkast" config={config} dims={dims} mount="floor" built={buildCabinet(config, dims, { mount: "floor", handle: "bar", style: "flat", z: 0 })} colors={{}} editable
    scene={{ ...base, items: [placed] }} placed={placed} materials={[]} catalogue={[]} sets={[]} open={[]} onOpen={() => {}} detail={false} onDetail={() => {}} onConfig={onConfig} onScene={() => {}} onType={() => {}} onDims={() => {}} onName={() => {}}
    history={{ undo: () => {}, redo: () => {}, canUndo: false, canRedo: false }} dirty={false} busy={false} price={null} others={[]} onCopy={() => {}} />);
  return { onConfig, config };
}

describe("guided cabinet builder", () => {
  it("opens every step without crashing", () => {
    setup();
    for (const name of ["Korpus", "Indeling", "Fronten", "Binnenkant", "Beslag en verbindingen", "Afwerking", "Prijs en lijsten", "Vorm en maten"]) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(name) }));
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
  });
  it("applies a one-click layout from the layout step", () => {
    const { onConfig } = setup();
    fireEvent.click(screen.getByRole("button", { name: /Indeling/ }));
    fireEvent.click(screen.getByRole("button", { name: "3 laden gelijk" }));
    expect(onConfig.mock.calls[0]![0].zones.map((z) => z.kind)).toEqual(["drawer", "drawer", "drawer"]);
  });
  it("lists a warning with a fix that removes it", () => {
    const base = presetConfig(PRESETS.find((p) => p.key === "onder_lade_deur")!, dims);
    const { onConfig } = setup({ ...base, zones: base.zones.map((z) => (z.kind === "drawer" ? { ...z, drawer: { ...z.drawer, side: "F" as const } } : z)) });
    fireEvent.click(screen.getByRole("button", { name: /Los op/ }));
    expect(buildCabinet(onConfig.mock.calls[0]![0], dims, { mount: "floor", handle: "bar", style: "flat", z: 0 }).warnings).toEqual([]);
  });
});
