import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "@/lib/library";

describe("csv", () => {
  it("round-trips quotes, commas and lists", () => {
    const csv = toCsv([{ name: 'Unit "A", tall', tags: ["a", "b"], w: 600 }]);
    expect(parseCsv(csv)).toEqual([{ name: 'Unit "A", tall', tags: "a|b", w: "600" }]);
  });
  it("accepts semicolon separated files", () => expect(parseCsv("name;w\nX;300\n")).toEqual([{ name: "X", w: "300" }]));
});
