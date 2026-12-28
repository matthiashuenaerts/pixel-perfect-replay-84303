import { describe, expect, it } from "vitest";
import { materialCsvRows } from "@/lib/material-csv";
import { setCurrentLocale, tr, tx } from "@/lib/i18n";
import { hardwareCsvRows } from "@/lib/hardware-csv";
import { isImageUrl, validateImageReference } from "@/lib/library";

describe("material CSV import", () => {
  it("imports decimal prices, supplier names and image links", () => {
    const [row] = materialCsvRows("code;name;price;supplier;image_url;has_grain\nO1;Oak;25,5012;Boards;https://example.com/oak.jpg;yes", [{ id: "supplier-1", name: "Boards" }], true);
    expect(row?.price).toBe("25.5012");
    expect(row?.supplier_id).toBe("supplier-1");
    expect(row?.albedo_path).toBe("https://example.com/oak.jpg");
    expect(row?.has_grain).toBe(true);
  });
  it("requires cost permission for price imports", () => expect(() => materialCsvRows("code,name,price\nO1,Oak,25", [], false)).toThrow("cost access"));
  it("allows materials without prices for non-cost roles", () => expect(materialCsvRows("code,name\nO1,Oak", [], false)[0]?.price).toBeNull());
  it("rejects invalid finish values before writing", () => expect(() => materialCsvRows("code,name,roughness\nO1,Oak,2", [], true)).toThrow("Row 2"));
  it("rejects unknown suppliers", () => expect(() => materialCsvRows("code,name,supplier\nO1,Oak,Missing", [], true)).toThrow("not found"));
  it("rejects unsafe image links", () => expect(() => materialCsvRows("code,name,image_url\nO1,Oak,javascript:alert(1)", [], true)).toThrow("direct image URL"));
  it("rejects incomplete rows and impossible dates", () => {
    expect(() => materialCsvRows("name,code\n,X", [], true)).toThrow("name is required");
    expect(() => materialCsvRows("code,name,valid_from\nO1,Oak,2026-02-30", [], true)).toThrow("real YYYY-MM-DD");
  });
});

describe("CSV imports keyed on the article number", () => {
  it("requires a material code and rejects a code used twice", () => {
    expect(() => materialCsvRows("name\nOak", [], true)).toThrow("code is required");
    expect(() => materialCsvRows("code,name\nA,Oak\na,Oak 2", [], true)).toThrow("twice");
  });
  it("treats a known material code as a price update that needs no name", () => {
    const [row] = materialCsvRows("code,price\noak-18,31.5", [], true, ["OAK-18"]);
    expect(row?.existing).toBe(true);
    expect(row?.price).toBe("31.5000");
    expect(() => materialCsvRows("code,name\nOAK-18,Oak", [], true, ["OAK-18"])).toThrow("price is required");
  });
  it("hardware: a known SKU is a price update, an unknown SKU is a new article", () => {
    const rows = hardwareCsvRows("sku;prijs;naam;categorie\nH-1;2,45;;\nH-2;0,85;Montageplaat;Montageplaten en afdekkapjes", [], ["h-1"]);
    expect(rows[0]).toMatchObject({ sku: "H-1", existing: true, unit_price: "2.4500" });
    expect(rows[1]).toMatchObject({ sku: "H-2", existing: false, name: "Montageplaat", category: "hinge_part", unit_price: "0.8500" });
  });
  it("hardware: SKU is required and unique, new articles need a name, updates need a price", () => {
    expect(() => hardwareCsvRows("name,price\nHinge,2", [])).toThrow("SKU is required");
    expect(() => hardwareCsvRows("sku,name\nA,Hinge\na,Plate", [])).toThrow("twice");
    expect(() => hardwareCsvRows("sku,price\nA,2", [])).toThrow("name is required");
    expect(() => hardwareCsvRows("sku,name\nA,Hinge", [], ["A"])).toThrow("price is required");
  });
});

describe("Dutch app text", () => {
  it("shows Dutch for known text, fills in values and leaves other languages and own data alone", () => {
    setCurrentLocale("nl");
    expect(tr("Save")).toBe("Opslaan");
    expect(tr`Delete "${"Scharnier"}"?`).toBe('"Scharnier" verwijderen?');
    expect(tx("Hoekkast 900")).toBe("Hoekkast 900");
    expect(tx(12)).toBe(12);
    setCurrentLocale("en");
    expect(tr("Save")).toBe("Save");
  });
});

describe("image references", () => {
  it("allows HTTP(S) URLs and stored paths only", () => {
    expect(isImageUrl("https://example.com/photo.png")).toBe(true);
    expect(isImageUrl("data:image/png;base64,test")).toBe(false);
    expect(() => validateImageReference("javascript:alert(1)")).toThrow();
    expect(() => validateImageReference("org/images/file.png")).not.toThrow();
  });
});