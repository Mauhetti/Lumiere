import { Quaternion, Vector3 } from '@dcl/sdk/math'

export const ARRIVAL_CLIP = 'Dragon_Entree_Atterrissage'
export const ARRIVAL_DOWNSTROKES = [4.72, 5.32, 5.82, 6.17] as const
export const ARRIVAL_SETTLED = 10.8
export const ARRIVAL_DURATION = 12.8
export const ARRIVAL_TOUCHDOWN = 6.15
export const INTRO_FINAL_ROAR_SPEED = 0.9

function landingProgress(elapsed: number) {
  return Math.max(0, Math.min(1, elapsed / ARRIVAL_TOUCHDOWN))
}

export function introArrivalOffset(elapsed: number): Vector3 {
  const t = landingProgress(elapsed)
  const u = 1 - t
  const first = 3 * u * u * t
  const second = 3 * u * t * t
  let heave = 0
  for (const stroke of ARRIVAL_DOWNSTROKES) {
    const phase = (elapsed - stroke + 0.06) / 0.36
    if (phase > 0 && phase < 1) heave += 0.36 * Math.sin(Math.PI * phase) ** 2
  }
  heave *= Math.min(1, (1 - t) * 18)
  return Vector3.create(
    -16 * u ** 3 - 13 * first + 4.8 * second,
    26 * u ** 3 + 25 * first + 7.2 * second + heave,
    3 * u ** 3 + 19 * first - 6.5 * second
  )
}

export function introArrivalRotation(elapsed: number, headingToDoor: number): Quaternion {
  const t = landingProgress(elapsed)
  const bank = Math.sin(Math.PI * t)
  const noseDown = 8.5 * Math.sin(Math.PI * Math.min(1, t / 0.86))
  const flare = Math.sin(Math.PI * Math.max(0, (t - 0.65) / 0.35))
  const alignment = Math.max(0, Math.min(1, (t - 0.48) / 0.43))
  const turn = 1 - alignment * alignment * (3 - 2 * alignment)
  return Quaternion.fromEulerDegrees(
    noseDown + 3.5 * bank * bank - 4.8 * flare,
    headingToDoor,
    20 * bank * Math.sin(2.1 * Math.PI * t) * turn
  )
}
