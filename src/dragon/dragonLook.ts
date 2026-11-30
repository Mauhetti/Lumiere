import { engine, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { LAVA_POOL_CENTER_Z, LAVA_POOL_RADIUS, sceneToArena } from '../arena/arenaSpace'

// Head position sampled from the neutral tracking clip, in caldera coordinates.
const HEAD_Z = -30.30
const HEAD_Y = 15.68
const FULL_TURN_DEGREES = 48
const SHALLOW_PITCH = 20
const STEEP_PITCH = 61
const AVATAR_EYE_HEIGHT = 1.6
const LOOK_TUNNEL_EDGE_Z = 0

export function dragonEyeAngles(local: { x: number; y: number; z: number }) {
  const forward = local.z - HEAD_Z
  return {
    yaw: Math.atan2(local.x, forward) * 180 / Math.PI,
    pitch: Math.atan2(HEAD_Y - local.y - AVATAR_EYE_HEIGHT, Math.hypot(local.x, forward)) * 180 / Math.PI
  }
}

export function getDragonLookTarget(caldera: Entity) {
  const player = Transform.getOrNull(engine.PlayerEntity)
  if (!player) return null
  const local = sceneToArena(caldera, player.position)
  if (local.z > LOOK_TUNNEL_EDGE_Z ||
    Math.hypot(local.x, local.z - LAVA_POOL_CENTER_Z) > LAVA_POOL_RADIUS) return null

  // The dragon faces +Z. Positive angles turn to its right (+X).
  const { yaw, pitch } = dragonEyeAngles(local)
  return {
    yaw: Math.max(-1, Math.min(1, yaw / FULL_TURN_DEGREES)),
    pitch: Math.max(0, Math.min(1, (pitch - SHALLOW_PITCH) / (STEEP_PITCH - SHALLOW_PITCH)))
  }
}
