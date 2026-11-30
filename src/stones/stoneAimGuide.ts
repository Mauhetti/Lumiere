import { ColliderLayer, engine, Material, MaterialTransparencyMode, MeshRenderer, RaycastQueryType, raycastSystem, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import type { createDragonColliders } from '../dragon/dragonColliders'
import { initialStoneMotion, sampleStoneFlight, stoneFlightDuration } from './stoneTrajectory'

const STONE_COUNT = 18
const PROBE_COUNT = 18
const PROBE_INTERVAL = 0.10
// The projectile keeps moving past the aim point after the displayed arc ends.
const PROBE_OVERSHOOT = 0.3

export function createStoneAimGuide(dragon: Pick<ReturnType<typeof createDragonColliders>, 'isAimTarget' | 'nearestSurface'>) {
  const stones = Array.from({ length: STONE_COUNT }, () => engine.addEntity())
  const probes = Array.from({ length: PROBE_COUNT }, () => engine.addEntity())
  for (const probe of probes) Transform.create(probe)
  for (const stone of stones) Transform.create(stone, { scale: Vector3.create(0.21, 0.135, 0.175) })
  let visible = false
  let hitsDragon: boolean | undefined
  let probeWait = 0
  let revision = 0

  function tint(hit: boolean) {
    if (hitsDragon === hit) return
    hitsDragon = hit
    for (const stone of stones) {
      Material.setPbrMaterial(stone, {
        albedoColor: hit ? Color4.create(0.16, 1, 0.30, 0.22) : Color4.create(0.68, 0.68, 0.68, 0.24),
        emissiveColor: hit ? Color3.create(0.12, 0.8, 0.25) : Color3.create(0.55, 0.55, 0.55),
        emissiveIntensity: hit ? 0.65 : 0.25,
        roughness: 1, specularIntensity: 0, castShadows: false,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
      })
    }
  }

  return {
    update(start: Vector3, end: Vector3, dt: number) {
      if (!visible) {
        tint(false)
        for (const stone of stones) MeshRenderer.setSphere(stone)
        visible = true
      }
      const duration = stoneFlightDuration(start, end)
      const { velocity, gravity } = initialStoneMotion(start, end, duration)
      const sample = (seconds: number) => sampleStoneFlight(start, velocity, gravity, seconds)
      for (const [index, stone] of stones.entries()) {
        const seconds = duration * (index + 1) / STONE_COUNT
        const pose = Transform.getMutable(stone)
        pose.position = sample(seconds)
        pose.rotation = Quaternion.lookRotation(Vector3.add(velocity, Vector3.create(0, -gravity * seconds, 0)))
      }

      probeWait -= dt
      if (probeWait > 0) return
      probeWait = PROBE_INTERVAL
      const batch = ++revision
      let remaining = PROBE_COUNT
      let first = PROBE_COUNT
      let firstIsDragon = false
      const endSpeed = Vector3.length(
        Vector3.add(velocity, Vector3.create(0, -gravity * duration, 0))
      )
      const probeDuration = duration + Math.min(0.03, PROBE_OVERSHOOT / Math.max(endSpeed, 1))
      for (const [index, probe] of probes.entries()) {
        const from = sample(probeDuration * index / PROBE_COUNT)
        const to = sample(probeDuration * (index + 1) / PROBE_COUNT)
        const delta = Vector3.subtract(to, from)
        Transform.getMutable(probe).position = from
        raycastSystem.registerGlobalDirectionRaycast({
          entity: probe,
          opts: { direction: Vector3.normalize(delta), maxDistance: Vector3.length(delta),
            collisionMask: ColliderLayer.CL_PHYSICS, queryType: RaycastQueryType.RQT_QUERY_ALL, continuous: false }
        }, ({ hits }) => {
          if (!visible || revision !== batch) return
          const hit = dragon.nearestSurface(hits, true)
          if (hit && index < first) {
            first = index
            firstIsDragon = dragon.isAimTarget(hit)
          }
          if (--remaining === 0) tint(firstIsDragon)
        })
      }
    },
    hide() {
      if (!visible) return
      for (const stone of stones) MeshRenderer.deleteFrom(stone)
      for (const probe of probes) raycastSystem.removeRaycasterEntity(probe)
      revision++
      probeWait = 0
      visible = false
    }
  }
}
