import { ColliderLayer, engine, GltfContainer, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { flightEase, FLIGHT_RETURN_START, sampleCenterFlightAdjustment, sampleDragonOffset, TOUCHDOWN_TIME } from './dragonFlight'
import { ARENA_CENTER_Z, getPlayerInArena } from '../arena/arenaSpace'

// Position of Base on the ledge, including the scale of its parent in the GLB.
export const REST_PIVOT = Vector3.create(0, 13.30377, -34.26)
const AIM_START = 2
const AIM_RESPONSE = 10

export function createDragonModel(caldera: Entity, attackTarget: () => Entity) {
  const entity = engine.addEntity()
  Transform.create(entity, { parent: caldera })
  GltfContainer.create(entity, {
    src: 'assets/Models/Caldeira_fendue_32x32/Caldeira_Dragon.glb',
    visibleMeshesCollisionMask: ColliderLayer.CL_NONE,
    invisibleMeshesCollisionMask: ColliderLayer.CL_PHYSICS
  })
  let aim = Quaternion.Identity()
  let aimYaw = 0

  return {
    entity,
    heading(): Vector3 {
      const facing = Vector3.rotate(Vector3.Forward(), Transform.get(entity).rotation)
      return Vector3.rotate(facing, Transform.get(caldera).rotation)
    },
    reset() {
      aim = Quaternion.Identity()
      aimYaw = 0
      const transform = Transform.getMutable(entity)
      transform.position = Vector3.Zero()
      transform.rotation = aim
    },
    update(elapsed: number, dt: number, lockedTarget: Vector3 | null, centerFlight = false) {
      const pivot = Vector3.add(REST_PIVOT, sampleDragonOffset(elapsed))
      const adjustment = centerFlight ? sampleCenterFlightAdjustment(elapsed, ARENA_CENTER_Z, REST_PIVOT.z) : Vector3.Zero()
      let flightPivot = Vector3.add(pivot, adjustment)
      const target = elapsed >= AIM_START && elapsed < FLIGHT_RETURN_START ? lockedTarget ?? getPlayerInArena(caldera, attackTarget()) : null
      if (target) {
        const yaw = Math.atan2(target.x - flightPivot.x, target.z - flightPivot.z) * 180 / Math.PI
        const delta = ((yaw - aimYaw + 540) % 360) - 180
        aimYaw += delta * -Math.expm1(-AIM_RESPONSE * dt)
        aim = Quaternion.fromEulerDegrees(0, aimYaw, 0)
      }

      let rotation = aim
      if (elapsed >= FLIGHT_RETURN_START) {
        const start = Vector3.add(REST_PIVOT, sampleDragonOffset(FLIGHT_RETURN_START))
        if (centerFlight) {
          start.z = ARENA_CENTER_Z
          start.y += 2.2
        }
        const u = elapsed - FLIGHT_RETURN_START
        const inward = flightEase((u - 0.52) / 1.4)
        const descend = flightEase((u - 1.42) / (TOUCHDOWN_TIME - FLIGHT_RETURN_START - 1.42))
        const turnBack = flightEase((u - 1.46) / 1.3)
        const turnOut = flightEase(u / 0.88)
        const normalizedYaw = ((aimYaw + 540) % 360) - 180
        const side = normalizedYaw < 0 ? -1 : 1
        const yaw = (normalizedYaw + (side * 180 - normalizedYaw) * turnOut) * (1 - turnBack)
        flightPivot = Vector3.create(side * 1.05 * Math.sin(Math.PI * inward),
          start.y + (REST_PIVOT.y - start.y) * descend, start.z + (REST_PIVOT.z - start.z) * inward)
        rotation = Quaternion.fromEulerDegrees(0, yaw, side * 12 * Math.sin(Math.PI * turnOut) * (1 - descend))
      }
      const transform = Transform.getMutable(entity)
      transform.rotation = rotation
      transform.position = Vector3.subtract(flightPivot, Vector3.rotate(pivot, rotation))
      return Vector3.subtract(flightPivot, pivot)
    }
  }
}
