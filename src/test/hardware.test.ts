import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { buildCabinet, cabinetConfigSchema, cabinetJoints, hardwareList, hingeCount, jointPositions, ruleCount, ruleFormula } from "@/lib/planner/cabinet";
import { addOwnPart, addShelf, editPart, flatParts, removePart, showPart, snapFaces } from "@/lib/planner/cabinet-edit";
import { articleMap, lineCategory, linkLines, linkedTotal, setPrice, unlinked, type Article, type SetPart } from "@/lib/planner/hardware";
import { evaluate } from "@/lib/engine/formula";
import { buildVars } from "@/lib/engine/cost";

const cfg = (extra: Record<string, unknown> = {}) => cabinetConfigSchema.parse({ zones: [{ id: "z0", kind: "doors", doors: [{ id: "d0", hinge: "left" }] }], interior: { shelves: [{ id: "s0", y: 300 }] }, ...extra });
const art = (id: string, name: string, price: number, org: string | null = "org"): Article => ({ id, name, sku: null, category: "hinge", unit_price: price, unit: "piece", organization_id: org });
const dims = { w: 600, h: 870, d: 580 }, opts = { mount: "floor" as const, handle: "bar" as const, style: "flat" as const, z: 0 };
const qty = (lines: ReturnType<typeof hardwareList>, key: string) => lines.find((l) => l.key === key)?.qty ?? 0;

describe("combined hardware and prices", () => {
  const hinge = art("h", "Hinge", 4), plate = art("p", "Mounting plate", 1.5), cap = art("c", "Cover cap", 0.25);
  const sets: SetPart[] = [{ hardware_id: "h", part_id: "p", quantity: 1 }, { hardware_id: "h", part_id: "c", quantity: 2 }];
  it("prices a set as its own price plus every sub-article times its quantity", () => {
    expect(setPrice("h", articleMap([hinge, plate, cap]), sets).toString()).toBe("6");
    expect(setPrice("p", articleMap([hinge, plate, cap]), sets).toString()).toBe("1.5");
  });
  it("counts an article once when two sets contain each other", () => {
    const loop: SetPart[] = [{ hardware_id: "h", part_id: "p", quantity: 1 }, { hardware_id: "p", part_id: "h", quantity: 1 }];
    expect(setPrice("h", articleMap([hinge, plate]), loop).toString()).toBe("5.5");
  });
  it("links hardware-list lines to the chosen article, otherwise to an article with the same name", () => {
    const lines = hardwareList(cfg(), dims, "floor"), hingeLine = lines.find((l) => l.key === "hinge"), dowel = lines.find((l) => l.key.startsWith("joint:Deuvel"));
    if (!hingeLine || !dowel) throw new Error("lines missing");
    const rows = linkLines(lines, { hinge: "h" }, [hinge, plate, cap, art("d", dowel.name.toUpperCase(), 0.02)], sets);
    const h = rows.find((r) => r.line.key === "hinge"), d = rows.find((r) => r.line.key === dowel.key), p = rows.find((r) => r.line.key === "plate");
    expect(h?.via).toBe("chosen"); expect(h?.total.toString()).toBe(new Decimal(6).times(hingeLine.qty).toString());
    expect(d?.via).toBe("name"); expect(d?.total.toString()).toBe(new Decimal(0.02).times(dowel.qty).toString());
    expect(p?.included).toBe(true); // the plate is inside the hinge set, so it is not counted twice
    expect(unlinked(rows).some((r) => r.line.key === "plate")).toBe(false);
    expect(linkedTotal(rows).toString()).toBe(new Decimal(6).times(hingeLine.qty).plus(new Decimal(0.02).times(dowel.qty)).toString());
  });
  it("sorts hardware-list lines into catalogue categories", () => {
    const lines = hardwareList(cfg(), dims, "floor"), cat = (key: string) => { const l = lines.find((x) => x.key === key || x.key.startsWith(key)); return l ? lineCategory(l) : null; };
    expect(cat("hinge")).toBe("hinge"); expect(cat("plate")).toBe("hinge_part"); expect(cat("joint:")).toBe("connector"); expect(cat("legs")).toBe("leg"); expect(cat("pins")).toBe("shelf"); expect(cat("handle")).toBe("handle");
  });
});

describe("hinges and connectors follow the cabinet size", () => {
  it("reads a count from an 'up to' table and writes the same table as a formula", () => {
    const rules = [{ upTo: 800, count: 2 }, { upTo: 1500, count: 3 }, { upTo: 5000, count: 5 }];
    expect([500, 800, 801, 1500, 2600, 9000].map((v) => ruleCount(rules, v))).toEqual([2, 2, 3, 3, 5, 5]);
    for (const v of [500, 801, 2600]) expect(evaluate(ruleFormula(rules, "h"), buildVars({ w: 600, h: v, d: 580, doors: 1, drawers: 0, shelves: 0 })).toNumber()).toBe(ruleCount(rules, v));
  });
  it("uses the cabinet's own hinge table and adds one hinge for a wide door", () => {
    const rules = [{ upTo: 700, count: 2 }, { upTo: 5000, count: 4 }];
    expect(qty(hardwareList(cfg({ hardware: { hingeRules: rules } }), dims, "floor"), "hinge")).toBe(4);
    expect(qty(hardwareList(cfg({ hardware: { hingeRules: rules } }), { ...dims, h: 760 }, "floor"), "hinge")).toBe(2);
    expect(qty(hardwareList(cfg({ hardware: { hingeWide: 500 } }), dims, "floor"), "hinge")).toBe(3);
    expect(hingeCount(700, 0, [], 400, 500)).toBe(2);
  });
  it("gives a hinge formula that follows the height the cabinet is placed at", () => {
    const c = cfg(), line = hardwareList(c, dims, "floor").find((l) => l.key === "hinge");
    if (!line) throw new Error("no hinge line");
    for (const h of [870, 1400, 2200]) expect(evaluate(line.formula, buildVars({ w: 600, h, d: 580, doors: 1, drawers: 0, shelves: 1 })).toNumber()).toBe(qty(hardwareList(c, { ...dims, h }, "floor"), "hinge"));
  });
  it("counts connectors from a table by joint length when one is set", () => {
    const c = cfg({ joinery: { rules: [{ upTo: 400, count: 2 }, { upTo: 5000, count: 6 }] } });
    const count = (d: number) => jointPositions(cabinetJoints(c, { ...dims, d }, "floor")[0]!, c).length;
    expect(count(350)).toBe(2); expect(count(580)).toBe(6);
    const line = hardwareList(c, dims, "floor").find((l) => l.key.startsWith("joint:Deuvel"));
    if (!line) throw new Error("no joint line");
    for (const d of [350, 580]) expect(evaluate(line.formula, buildVars({ ...dims, d, doors: 1, drawers: 0, shelves: 1 })).toNumber()).toBe(qty(hardwareList(c, { ...dims, d }, "floor"), line.key));
  });
});

describe("editing parts in 3D", () => {
  it("moves a shelf in the configuration so its supports follow", () => {
    const c = cfg(), shelf = flatParts(buildCabinet(c, dims, opts)).find((p) => p.id === "shelf-s0");
    if (!shelf) throw new Error("no shelf");
    const next = editPart(c, shelf, { pos: [shelf.pos[0], shelf.pos[1] + 120, shelf.pos[2]] }, dims, "floor");
    expect(next.interior.shelves[0]?.y).toBe(420); expect(next.partOverrides["shelf-s0"]).toBeUndefined();
    const pin = flatParts(buildCabinet(next, dims, opts)).find((p) => p.id.startsWith("pin-s0"));
    expect(pin?.pos[1]).toBeCloseTo(shelf.pos[1] + 120 - shelf.size[1] / 2 - 3, 1);
  });
  it("keeps other edits as an override and can hide and show a part", () => {
    const c = cfg(), left = flatParts(buildCabinet(c, dims, opts)).find((p) => p.id === "left");
    if (!left) throw new Error("no side");
    const moved = editPart(c, left, { pos: [30, left.pos[1], left.pos[2]], size: [25, left.size[1], left.size[2]] }, dims, "floor"), built = flatParts(buildCabinet(moved, dims, opts)).find((p) => p.id === "left");
    expect(built?.pos[0]).toBe(30); expect(built?.size[0]).toBe(25);
    const hidden = removePart(moved, "left");
    expect(flatParts(buildCabinet(hidden, dims, opts)).some((p) => p.id === "left")).toBe(false);
    expect(flatParts(buildCabinet(showPart(hidden, "left"), dims, opts)).find((p) => p.id === "left")?.pos[0]).toBe(30);
  });
  it("adds own panels and shelves, and removes them again", () => {
    const c = cfg(), res = addOwnPart(c, { name: "Lat", role: "interior", size: [564, 80, 18], pos: [300, 500, 200] });
    if (!res) throw new Error("not added");
    expect(flatParts(buildCabinet(res.config, dims, opts)).find((p) => p.id === res.id)?.size).toEqual([564, 80, 18]);
    expect(removePart(res.config, res.id).extraParts).toHaveLength(0);
    expect(addShelf(c, 600, dims, "floor")?.interior.shelves).toHaveLength(2);
    expect(removePart(c, "shelf-s0").interior.shelves).toHaveLength(0);
  });
  it("pulls a moved panel against a neighbouring panel", () => {
    const parts = flatParts(buildCabinet(cfg(), dims, opts));
    const snapped = snapFaces({ id: "own-x", size: [100, 18, 100] }, [72, 400, 300], parts, [true, false, false]);
    expect(snapped[0]).toBe(68); // left face against the inside of the 18 mm side panel
  });
});
