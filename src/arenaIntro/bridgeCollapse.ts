import { Vector3 } from '@dcl/sdk/math'

export const BRIDGE_SUBMERGED_TIME = 3
const clamp = (value: number) => Math.max(0, Math.min(1, value))
const smooth = (value: number) => {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}

export function bridgeCollapsePose(seconds: number, index: number) {
  const side = index % 2 === 0 ? -1 : 1
  if (index === 5) {
    const t = Math.min(seconds, 1.04)
    return {
      offset: Vector3.create(t * 2.8, 5.8 * t - 9.8 * t * t, -3.2 * t),
      angles: Vector3.create(t * 143, t * 45, t * 117),
      cracked: false,
      submerged: t >= 1.02
    }
  }

  const delay = (4 - index) * 0.075
  const t = Math.max(0, seconds - delay)
  const buckle = smooth((t - 0.18) / 0.91)
  const sinkTime = clamp((t - 0.73) / (BRIDGE_SUBMERGED_TIME - delay - 0.73))
  const sinking = sinkTime ** 1.18
  const jolt = Math.sin(t * 27) * Math.exp(-t * 8.8)
  return {
    offset: Vector3.create(side * (0.16 * buckle + 0.14 * sinking),
      -0.66 * buckle - 4.75 * sinking + 0.11 * jolt, -0.18 * buckle - 0.38 * sinking),
    angles: Vector3.create(18 * buckle + 24 * sinking, side * 4.6 * buckle,
      side * (10.5 * buckle + 6 * sinking) + 2.8 * jolt),
    cracked: t > 0.23,
    submerged: seconds >= BRIDGE_SUBMERGED_TIME
  }
}
