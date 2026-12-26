export type PickCandidate = { point: [number, number, number]; depth: number; screenDistance: number };
/** Prefer pointer accuracy to camera depth; Tab can still reach points behind the first. */
export function rankPickCandidates(candidates: PickCandidate[], radius = 26): PickCandidate[] {
  return candidates.filter((c) => c.screenDistance <= radius).sort((a,b) => a.screenDistance - b.screenDistance || a.depth - b.depth);
}
