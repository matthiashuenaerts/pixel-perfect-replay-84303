import { describe, expect, it } from "vitest";
import { rankPickCandidates, type PickCandidate } from "@/lib/planner/point-picker";
const candidate = (screenDistance:number,depth:number):PickCandidate => ({ point:[depth,0,0], screenDistance, depth });
describe("clear point picking", () => {
  it("selects the point closest to the cursor rather than the frontmost point", () => {
    const near = candidate(2,10), front = candidate(12,1);
    expect(rankPickCandidates([front,near])).toEqual([near,front]);
  });
  it("snaps within a screen-radius (zoom-consistent) and ignores farther points", () => {
    const inside = candidate(55,1), outside = candidate(57,1);
    expect(rankPickCandidates([outside,inside])).toEqual([inside]);
  });
  it("does not snap a point that is far on screen even if close in world (zoomed in requires closeness)", () => {
    const farOnScreen = { ...candidate(160, 5), rayDistance: 40 };
    expect(rankPickCandidates([farOnScreen])).toEqual([]);
  });
  it("retains overlapping deeper points for Tab and prefers the front on ties", () => {
    const back = candidate(0,10), front = candidate(0,1);
    expect(rankPickCandidates([back,front])).toEqual([front,back]);
  });
});