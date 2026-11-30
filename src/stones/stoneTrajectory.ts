import { Vector3 } from '@dcl/sdk/math'

export const PERFECT_CHARGE_MIN = 0.675
export const PERFECT_CHARGE_MAX = 0.825
const THROW_SPEED = 32

export function stoneFlightDuration(start: Vector3, end: Vector3) {
  return Math.max(0.08, Vector3.distance(start, end) / THROW_SPEED)
}

export function chargedStoneTarget(start: Vector3, target: Vector3, charge: number) {
  if (charge < PERFECT_CHARGE_MIN) {
    const weak = 1 - charge / PERFECT_CHARGE_MIN
    const end = Vector3.lerp(start, target, 1 - 0.58 * weak)
    end.y -= Math.hypot(end.x - start.x, end.z - start.z) * 0.29 * weak
    return end
  }
  if (charge > PERFECT_CHARGE_MAX) {
    const over = (charge - PERFECT_CHARGE_MAX) / (1 - PERFECT_CHARGE_MAX)
    return Vector3.add(target, Vector3.create(0,
      Math.hypot(target.x - start.x, target.z - start.z) * 0.24 * over, 0))
  }
  return target
}

export function sampleStoneArc(start: Vector3, end: Vector3, progress: number): Vector3 {
  const point = Vector3.lerp(start, end, progress)
  const horizontalDistance = Math.hypot(end.x - start.x, end.z - start.z)
  const height = Math.min(1.25, horizontalDistance * 0.065)
  point.y += height * 4 * progress * (1 - progress)
  return point
}

export function initialStoneMotion(start: Vector3, end: Vector3, duration: number) {
  const midpoint = sampleStoneArc(start, end, 0.5)
  const arcHeight = midpoint.y - (start.y + end.y) * 0.5
  const gravity = Math.max(4, 8 * arcHeight / (duration * duration))
  return {
    velocity: Vector3.add(Vector3.scale(Vector3.subtract(end, start), 1 / duration),
      Vector3.create(0, gravity * duration * 0.5, 0)),
    gravity
  }
}

export function sampleStoneFlight(start: Vector3, velocity: Vector3, gravity: number, seconds: number) {
  const point = Vector3.add(start, Vector3.scale(velocity, seconds))
  point.y -= gravity * seconds * seconds / 2
  return point
}

export function reflectStone(velocity: Vector3, normal: Vector3): Vector3 {
  const intoSurface = Math.min(0, Vector3.dot(velocity, normal))
  const tangent = Vector3.subtract(velocity, Vector3.scale(normal, intoSurface))
  return Vector3.add(Vector3.scale(tangent, 0.72), Vector3.scale(normal, -intoSurface * 0.49))
}

