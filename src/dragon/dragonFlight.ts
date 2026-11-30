import { Vector3 } from '@dcl/sdk/math'

// Dragon_Attaque_Vol → Base.translation, relative to the first keyframe.
// [seconds, vertical offset, forward offset], simplified within 2.2 cm in rig space.
const flightKeys = [
  [0, 0, 0],
  [0.3333, -0.1545, 0],
  [0.4583, -0.1545, 0],
  [0.6667, -0.0266, 0.0051],
  [0.75, 0.0514, 0.0445],
  [0.875, 0.1603, 0.17],
  [1.0417, 0.3606, 0.4429],
  [1.2083, 0.6495, 0.8106],
  [1.5417, 1.3922, 1.7183],
  [1.7917, 1.8178, 2.4391],
  [1.9167, 2.055, 2.7787],
  [2.0417, 2.3573, 3.0887],
  [2.1667, 2.6776, 3.3571],
  [2.2917, 2.9171, 3.5722],
  [2.375, 2.9946, 3.6801],
  [2.4583, 3.0067, 3.7555],
  [2.5417, 2.9756, 3.7949],
  [2.7083, 2.91, 3.8],
  [2.7917, 2.9367, 3.8],
  [3, 3.1323, 3.8],
  [3.125, 3.19, 3.8],
  [3.25, 3.1323, 3.8],
  [3.4583, 2.9367, 3.8],
  [3.5417, 2.91, 3.8],
  [3.625, 2.9367, 3.8],
  [3.8333, 3.1323, 3.8],
  [3.9583, 3.19, 3.8],
  [4.0833, 3.1323, 3.8],
  [4.2917, 2.9367, 3.8],
  [4.375, 2.91, 3.8],
  [4.4583, 2.9367, 3.8],
  [4.6667, 3.1323, 3.8],
  [4.7917, 3.19, 3.8],
  [4.9167, 3.1323, 3.8],
  [5.125, 2.9367, 3.8],
  [5.2083, 2.91, 3.8],
  [5.2917, 2.9367, 3.8],
  [5.5, 3.1323, 3.8],
  [5.625, 3.19, 3.8],
  [5.75, 3.1323, 3.8],
  [5.9583, 2.9367, 3.8],
  [6.0417, 2.91, 3.8],
  [6.125, 2.9367, 3.8],
  [6.3333, 3.1323, 3.8],
  [6.4583, 3.19, 3.8],
  [6.5833, 3.1323, 3.8],
  [6.7917, 2.9367, 3.8],
  [6.875, 2.91, 3.8],
  [6.9583, 2.9367, 3.8],
  [7.1667, 3.1323, 3.8],
  [7.2917, 3.19, 3.8],
  [7.4167, 3.1323, 3.8],
  [7.625, 2.9367, 3.8],
  [7.7083, 2.91, 3.8],
  [7.7917, 2.9367, 3.8],
  [8, 3.1323, 3.8],
  [8.125, 3.19, 3.8],
  [8.25, 3.1323, 3.8],
  [8.4583, 2.9367, 3.8],
  [8.5417, 2.91, 3.8],
  [8.625, 2.9367, 3.8],
  [8.8333, 3.1323, 3.8],
  [8.9583, 3.19, 3.8],
  [9.0417, 3.1633, 3.8],
  [9.25, 2.9677, 3.8],
  [9.375, 2.91, 3.8],
  [9.4583, 2.9367, 3.8],
  [9.75, 3.1831, 3.8],
  [9.875, 3.1633, 3.8],
  [10.0833, 2.9677, 3.8],
  [10.2083, 2.91, 3.8],
  [10.3333, 2.9677, 3.8],
  [10.5417, 3.1633, 3.8],
  [10.6667, 3.1601, 3.8],
  [10.75, 3.0707, 3.8],
  [10.8333, 2.9351, 3.7799],
  [11, 2.6587, 3.63],
  [11.125, 2.5317, 3.4353],
  [11.2917, 2.4251, 3.0887],
  [11.375, 2.3432, 2.8859],
  [11.4583, 2.2179, 2.6682],
  [11.8333, 1.3855, 1.598],
  [12.0833, 1.0009, 0.9141],
  [12.2083, 0.8201, 0.6166],
  [12.3333, 0.6218, 0.3647],
  [12.4583, 0.4266, 0.17],
  [12.5417, 0.3127, 0.0779],
  [12.6667, 0.1772, 0.0051],
  [12.7917, 0.0822, 0],
  [13.2083, -0.0582, 0],
  [14, 0, 0]
]

// The Dragon rig's parent in the caldera GLB has a uniform scale of 1.2.
const RIG_SCALE = 1.2

// Takeoff and touchdown inferred from the first and last advance along the flight path.
export const TAKEOFF_TIME = 16 / 24
export const FLIGHT_RETURN_START = 10.75
export const TOUCHDOWN_TIME = 13.8

export function flightEase(value: number): number {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

export function sampleCenterFlightAdjustment(seconds: number, centerZ: number, perchZ: number): Vector3 {
  const weight = flightEase((seconds - TAKEOFF_TIME) / (3.5 - TAKEOFF_TIME))
  const base = sampleDragonOffset(seconds)
  return Vector3.create(0, 2.2 * weight, (centerZ - perchZ - base.z) * weight)
}

export function sampleDragonOffset(seconds: number): Vector3 {
  const next = flightKeys.findIndex(([time]) => time > seconds)
  if (next <= 0) return Vector3.Zero()

  const [start, startY, startZ] = flightKeys[next - 1]
  const [end, endY, endZ] = flightKeys[next]
  const progress = (seconds - start) / (end - start)
  return Vector3.create(
    0,
    (startY + (endY - startY) * progress) * RIG_SCALE,
    (startZ + (endZ - startZ) * progress) * RIG_SCALE
  )
}
