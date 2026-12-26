import { describe, expect, it } from "vitest";
import { rankPickCandidates, type PickCandidate } from "@/lib/planner/point-picker";
const candidate = (screenDistance:number,depth:number):PickCandidate => ({ point:[depth,0,0], screenDistance, depth });
describe("clear point picking", () => {
  it("selects the point closest to the cursor rather than the frontmost point", () => {
    const near = candidate(2,10), front = candidate(12,1);
    expect(rankPickCandidates([front,near])).toEqual([near,front]);
  });
  it("offers a larger 26-pixel catch area without selecting remote points", () => {
    const inside = candidate(25,1), outside = candidate(27,1);
    expect(rankPickCandidates([outside,inside])).toEqual([inside]);
  });
  it("retains overlapping deeper points for Tab and prefers the front on ties", () => {
    const back = candidate(0,10), front = candidate(0,1);
    expect(rankPickCandidates([back,front])).toEqual([front,back]);
  });
});
