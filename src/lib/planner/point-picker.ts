export type PickCandidate = { point: [number, number, number]; depth: number; screenDistance: number; rayDistance?: number };
/**
 * Rank snap candidates by closeness to the cursor (screen pixels). This is naturally consistent at every
 * zoom level: when zoomed in the same pixel radius covers a smaller world area, so you must be closer.
 */
export function rankPickCandidates(candidates: PickCandidate[], radius = 56): PickCandidate[] {
  return candidates
    .filter((c) => c.screenDistance <= radius)
    .sort((a, b) => a.screenDistance - b.screenDistance || a.depth - b.depth);
}