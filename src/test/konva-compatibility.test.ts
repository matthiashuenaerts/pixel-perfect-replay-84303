import { expect, it } from "vitest";

it("loads the actual Konva renderer with the installed React version", async () => {
  const renderer = await import("react-konva");
  expect(renderer.Stage).toBeDefined();
  expect(renderer.Layer).toBeDefined();
});