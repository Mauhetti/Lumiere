export interface PlayerHealth {
  current: number
  readonly max: number
  damageFlash: number
  relicHealFlash: number
}

export function createPlayerHealth(): PlayerHealth {
  const max = 100
  return { current: max, max, damageFlash: 0, relicHealFlash: 0 }
}
