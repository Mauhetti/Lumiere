import type { DragonMove } from './rules'

const RELEASE_AT: Record<DragonMove, number> = { charged: 1.1, volley: 1.1, bite: 1.23 }
export const BREATH_TRAVEL_TIME = 0.31
export const VOLLEY_SPACING = 0.18

export function attackReleaseAt(move: DragonMove, shot = 0) {
  return RELEASE_AT[move] + (move === 'volley' ? shot * VOLLEY_SPACING : 0)
}

export function attackContactAt(move: DragonMove, shot = 0) {
  return attackReleaseAt(move, shot) + (move === 'bite' ? 0 : BREATH_TRAVEL_TIME)
}
