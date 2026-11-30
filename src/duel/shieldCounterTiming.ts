export const SHIELD_CHARGE_SECONDS = 3
export const SHIELD_COUNTER_REWIND_AT = 3.71
export const SHIELD_COUNTER_REWIND_SECONDS = 1.42
export const SHIELD_COUNTER_RETURN_AT = 6.55
export const SHIELD_COUNTER_DURATION = 7.70
export const SHIELD_COUNTER_SHOTS = [
  { time: SHIELD_CHARGE_SECONDS, travel: 0.17, linger: 0.54, damage: 25 },
  { time: 3.78 + SHIELD_COUNTER_REWIND_SECONDS, travel: 0.12, linger: 0.25, damage: 3 },
  { time: 4.24 + SHIELD_COUNTER_REWIND_SECONDS, travel: 0.12, linger: 0.25, damage: 3 },
  { time: 4.70 + SHIELD_COUNTER_REWIND_SECONDS, travel: 0.12, linger: 0.25, damage: 3 }
] as const

export function shieldCounterDamage(baseDamage: number, successfulBeats: number) {
  const power = Math.max(0, Math.min(4, successfulBeats)) * 0.2 + 0.2
  return Math.max(1, Math.round(baseDamage * power))
}
