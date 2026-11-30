import type { Vector3 } from '@dcl/sdk/math'

// Centerlines and widths of the rendered curtains, in caldera coordinates.
type CurtainPoint = readonly [x: number, y: number, z: number, width: number]
const curtains: { depth: number; acrossZ?: boolean; points: readonly CurtainPoint[] }[] = [
  { depth: 0, points: [[0.77, 58.8, -38.22, 12.5], [1.95, 48, -39.35, 15.4],
    [1.15, 32, -41.24, 16.9], [-0.45, 18, -42.95, 19], [0.77, 3.1, -44.68, 20.7]] },
  { depth: 0, acrossZ: true, points: [[-20.1, 27.9, -21.7, 2.45], [-21.89, 18.1, -21.55, 3.15], [-24.28, 3.1, -21.55, 3.65]] },
  { depth: 0, acrossZ: true, points: [[18.07, 27.9, -21.15, 2.55], [19.73, 18.1, -21.28, 3.15], [22.43, 3.1, -21.28, 3.52]] },
  { depth: 1.45, points: [[0, 23.95, 0.62, 2.65], [0.1, 20.1, 1.8, 2.65], [-0.03, 14.3, 3.33, 3.05], [0, 10.65, 3.77, 3.96]] },
  ...[-1, 1].map((side) => ({
    depth: 1.45,
    points: [
      [side * 0.99, 10.65, 3.77, 1.98], [side * 1.94, 9.79, 3.74, 1.53],
      [side * 2.69, 8.43, 3.61, 1.27], [side * 3.1, 6.14, 3.24, 1.1],
      [side * 3.34, 3.1, 2.67, 1.25]
    ] as const
  }))
]

const AVATAR_RADIUS = 0.32
const BODY_HEIGHTS = [0.18, 0.76, 1.34]

export function touchesLavaCurtain(feet: Vector3): boolean {
  for (const { points, acrossZ, depth } of curtains) {
    for (let i = 1; i < points.length; i++) {
      const [topX, topY, topZ, topWidth] = points[i - 1]
      const [bottomX, bottomY, bottomZ, bottomWidth] = points[i]
      for (const height of BODY_HEIGHTS) {
        const y = feet.y + height
        if (y < bottomY || y > topY) continue
        const t = (y - bottomY) / (topY - bottomY)
        const dx = feet.x - (bottomX + (topX - bottomX) * t)
        const dz = feet.z - (bottomZ + (topZ - bottomZ) * t)
        const across = acrossZ ? dz : dx
        const normal = acrossZ ? dx : dz
        const halfWidth = (bottomWidth + (topWidth - bottomWidth) * t) * 0.5
        // The baked edges undulate around the centerline, and the doorway has a solid return.
        if (Math.abs(across) <= halfWidth * 1.13 + AVATAR_RADIUS &&
          normal >= -0.5 && normal <= depth + 0.5) return true
      }
    }
  }
  return false
}
