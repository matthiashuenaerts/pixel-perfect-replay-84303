import { describe, expect, it } from "vitest";
import { evaluate, validate } from "@/lib/engine/formula";

// Golden values — shared expectations for any other implementation of the engine.
const GOLDEN: [string, Record<string, number>, string][] = [
  ["2 + 3 * 4", {}, "14"],
  ["(2 + 3) * 4", {}, "20"],
  ["2 ^ 3 ^ 2", {}, "512"],
  ["-w + 10", { w: 4 }, "6"],
  ["doors * IF(h > 1200, 3, 2)", { doors: 2, h: 2100 }, "6"],
  ["doors * IF(h > 1200, 3, 2)", { doors: 2, h: 720 }, "4"],
  ["CEIL(w / 1000)", { w: 2400 }, "3"],
  ["FLOOR(7.9)", {}, "7"],
  ["ROUND(2.345, 2)", {}, "2.35"],
  ["ROUND(2.5)", {}, "3"],
  ["MIN(3, w, 10)", { w: 1 }, "1"],
  ["MAX(3, w, 10)", { w: 12 }, "12"],
  ["0.1 + 0.2", {}, "0.3"],
  ["w*h/1000000", { w: 600, h: 720 }, "0.432"],
  ["(2*h*d + 2*w*d + shelves*w*d) / 1000000", { w: 600, h: 720, d: 560, shelves: 1 }, "1.8144"],
  ["IF(w >= 600 AND h < 800, 1, 0)", { w: 600, h: 720 }, "1"],
  ["IF(NOT (w = 600) OR h <> 720, 1, 0)", { w: 600, h: 720 }, "0"],
  ["10 % 4", {}, "2"],
];

describe("formula engine", () => {
  it.each(GOLDEN)("%s", (f, vars, expected) => expect(evaluate(f, vars).toString()).toBe(expected));
  it("is case-insensitive for functions and variables", () => expect(evaluate("if(W>1,2,3)", { w: 2 }).toString()).toBe("2"));
  it("rejects code injection", () => expect(() => evaluate("constructor.constructor('x')()", {})).toThrow());
  it("rejects unknown functions", () => expect(() => evaluate("EVAL(1)", {})).toThrow("Unknown function"));
  it("rejects unknown variables", () => expect(() => evaluate("foo + 1", {})).toThrow("Unknown variable"));
  it("rejects division by zero", () => expect(() => evaluate("1/0", {})).toThrow("Division by zero"));
  it("limits nesting depth", () => expect(() => evaluate("(".repeat(60) + "1" + ")".repeat(60), {})).toThrow());
  it("limits length", () => expect(() => evaluate("1+".repeat(300) + "1", {})).toThrow());
  it("validate reports unknown variables", () => expect(validate("w + x", ["w"])).toBe("Unknown variable x"));
  it("validate passes good formulas", () => expect(validate("IF(h>1200,3,2)*doors", ["h", "doors"])).toBeNull());
  it("validate reports syntax errors", () => expect(validate("(w + 1", ["w"])).toMatch(/parenthesis/));
});
