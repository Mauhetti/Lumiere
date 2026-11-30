export const DRAGON_HEALTH_TOP = 18
export const DRAGON_HEALTH_HEIGHT = 76
const DRAGON_HUD_GAP = 12
const STONE_ROW_HEIGHT = 35
export const DRAGON_STONES_TOP = DRAGON_HEALTH_TOP + DRAGON_HEALTH_HEIGHT + DRAGON_HUD_GAP

export function dragonAnnouncementTop(showHealth: boolean, showStones: boolean) {
  if (showStones) return DRAGON_STONES_TOP + STONE_ROW_HEIGHT + DRAGON_HUD_GAP
  return showHealth ? DRAGON_STONES_TOP : DRAGON_HEALTH_TOP
}
