import { describe, expect, it } from "vitest";
import { materialCsvRows } from "@/lib/material-csv";
import { isImageUrl, validateImageReference } from "@/lib/library";

describe("material CSV import", () => {
  it("imports decimal prices, supplier names and image links", () => {
    const [row] = materialCsvRows("name;price;supplier;image_url;has_grain\nOak;25,5012;Boards;https://example.com/oak.jpg;yes", [{ id: "supplier-1", name: "Boards" }], true);
    expect(row?.price).toBe("25.5012");
    expect(row?.supplier_id).toBe("supplier-1");
    expect(row?.albedo_path).toBe("https://example.com/oak.jpg");
    expect(row?.has_grain).toBe(true);
  });
  it("requires cost permission for price imports", () => expect(() => materialCsvRows("name,price\nOak,25", [], false)).toThrow("cost access"));
  it("allows materials without prices for non-cost roles", () => expect(materialCsvRows("name\nOak", [], false)[0]?.price).toBeNull());
  it("rejects invalid finish values before writing", () => expect(() => materialCsvRows("name,roughness\nOak,2", [], true)).toThrow("Row 2"));
  it("rejects unknown suppliers", () => expect(() => materialCsvRows("name,supplier\nOak,Missing", [], true)).toThrow("not found"));
  it("rejects unsafe image links", () => expect(() => materialCsvRows("name,image_url\nOak,javascript:alert(1)", [], true)).toThrow("direct image URL"));
  it("rejects incomplete rows and impossible dates", () => {
    expect(() => materialCsvRows("name,code\n,X", [], true)).toThrow("name is required");
    expect(() => materialCsvRows("name,valid_from\nOak,2026-02-30", [], true)).toThrow("real YYYY-MM-DD");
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