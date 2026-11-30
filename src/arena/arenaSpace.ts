import { engine, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'

// Local coordinates of the caldera model.
export const ARENA_CENTER_Z = -20
// The basalt ledge marks the transition from the shared exterior to solo play.
export const GALLERY_ROCK_APPROACH_Z = 73
export const ARENA_RADIUS = 16
export const LAVA_POOL_CENTER_Z = ARENA_CENTER_Z - 1
export const LAVA_POOL_SCALE = 1.06
export const LAVA_POOL_RADIUS = 29.2 * LAVA_POOL_SCALE
export const RELIC_DISPLAY = Vector3.create(0, 4.25, -30.25)
const ARENA_MIN_Y = 2.8

export function arenaToScene(caldera: Entity, point: Vector3): Vector3 {
  const { position, rotation, scale } = Transform.get(caldera)
  return Vector3.add(position, Vector3.rotate(Vector3.multiply(point, scale), rotation))
}

export function sceneToArena(caldera: Entity, point: Vector3): Vector3 {
  const { position, rotation, scale } = Transform.get(caldera)
  const inverse = { x: -rotation.x, y: -rotation.y, z: -rotation.z, w: rotation.w }
  return Vector3.divide(Vector3.rotate(Vector3.subtract(point, position), inverse), scale)
}

export function getPlayerInArena(caldera: Entity, target = engine.PlayerEntity): Vector3 | null {
  const avatar = Transform.getOrNull(target)
  if (!avatar) return null

  const local = sceneToArena(caldera, avatar.position)
  if (local.y < ARENA_MIN_Y || Math.hypot(local.x, local.z - ARENA_CENTER_Z) > ARENA_RADIUS) return null
  return local
}
