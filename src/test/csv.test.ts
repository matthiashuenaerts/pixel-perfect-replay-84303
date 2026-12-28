import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "@/lib/library";

describe("csv", () => {
  it("round-trips quotes, commas and lists", () => {
    const csv = toCsv([{ name: 'Unit "A", tall', tags: ["a", "b"], w: 600 }]);
    expect(parseCsv(csv)).toEqual([{ name: 'Unit "A", tall', tags: "a|b", w: "600" }]);
  });
  it("accepts semicolon separated files", () => expect(parseCsv("name;w\nX;300\n")).toEqual([{ name: "X", w: "300" }]));
  it("keeps decimal commas in semicolon files", () => expect(parseCsv("\uFEFFname;price\nOak;25,50")).toEqual([{ name: "Oak", price: "25,50" }]));
  it("keeps semicolons inside comma-separated text", () => expect(parseCsv("name,description\nOak,wood; natural")).toEqual([{ name: "Oak", description: "wood; natural" }]));
  it("rejects unclosed quoted fields", () => expect(() => parseCsv('name\n"Oak')).toThrow("unclosed"));
});
