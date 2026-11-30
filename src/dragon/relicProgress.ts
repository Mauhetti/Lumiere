export const HITS_TO_PROVOKE_JUMP = 5

export function recordRelicStoneHit(hits: number, jumpInProgress: boolean) {
  return jumpInProgress ? hits : Math.min(HITS_TO_PROVOKE_JUMP, hits + 1)
}
