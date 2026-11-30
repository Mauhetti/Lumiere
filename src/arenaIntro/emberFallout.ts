import {
  ColliderLayer, engine, Material, MeshRenderer,
  RaycastQueryType, raycastSystem, Transform
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { arenaToScene, sceneToArena } from '../arena/arenaSpace'

const COUNT = 96
const GRAVITY = 38
const COLOR_UPDATE_INTERVAL = 1 / 16
export const GEYSER_EMBER_APPEARANCE = {
  texture: { src: 'assets/Images/caldera-ember.png' },
  initialSize: { start: 0.48, end: 1.52 },
  initialColor: { start: Color4.create(1, 0.28, 0.055, 0.84), end: Color4.create(1, 0.72, 0.27, 1) }
}

export function createEmberFallout(caldera: Entity) {
  const chips = Array.from({ length: COUNT }, (_, i) => {
    const entity = engine.addEntity()
    const probe = engine.addEntity()
    const onLedge = i < 45
    const spread = Math.sin(i * 2.39996)
    const target = Vector3.create(
      onLedge ? spread * 10.4 : spread * 11.7,
      onLedge ? 10.9 : 4.25,
      onLedge ? -32.2 + Math.cos(i * 1.83) * 2.4 : -16.7 + Math.cos(i * 1.83) * 8.1
    )
    const { initialSize } = GEYSER_EMBER_APPEARANCE
    const variant = ((i * 37) % COUNT) / (COUNT - 1)
    const size = initialSize.start + (initialSize.end - initialSize.start) * variant
    const tint = Color3.create(1, 0.035 + 0.06 * variant, 0.008 + 0.012 * variant)
    Transform.create(entity, { parent: caldera })
    Transform.create(probe)
    return {
      entity, probe, target, size, tint,
      delay: (i % 19) * 0.034,
      origin: Vector3.create(spread * (onLedge ? 7.7 : 8.8),
        20.7 + Math.cos(i * 1.68) * 1.25, -37.4 + Math.sin(i * 1.88) * 1.35),
      drift: Vector3.create(Math.cos(i * 2.4) * 2.1, 0, -1.7 + Math.sin(i * 1.88) * 1.4),
      bounce: i % 4 !== 0 ? 0 : 0.22 + (i % 3) * 0.16,
      coolTime: 1.55 + (i % 7) * 0.115,
      surface: target.y,
      nextColor: 0
    }
  })
  let elapsed: number | undefined
  let generation = 0

  function hide(entity: Entity) {
    if (MeshRenderer.has(entity)) MeshRenderer.deleteFrom(entity)
  }

  function reset() {
    elapsed = undefined
    generation++
    for (const { entity, probe } of chips) {
      hide(entity)
      raycastSystem.removeRaycasterEntity(probe)
    }
  }

  engine.addSystem((dt) => {
    if (elapsed === undefined) return
    elapsed += dt
    let anyActive = false
    for (const chip of chips) {
      const { entity, target, origin, size, tint, delay, drift, bounce, surface, coolTime } = chip
      const time = elapsed - delay
      const height = Math.max(0.1, origin.y - surface)
      const impactTime = Math.sqrt(2 * height / GRAVITY)
      const age = time - impactTime
      if (age >= coolTime) {
        hide(entity)
        continue
      }
      anyActive = true
      if (time < 0) continue

      const travel = Math.min(1, time / impactTime)
      const rebound = Math.max(0, Math.min(1, age / 0.31))
      const jump = age > 0 ? 4 * rebound * (1 - rebound) * bounce : 0
      const cool = Math.max(0, age / coolTime)
      const fade = 1 - Math.max(0, (cool - 0.82) / 0.18)
      const coreSize = size * 0.285 * 0.7
      const position = Vector3.create(
        origin.x + (target.x - origin.x) * travel - drift.x * rebound * bounce,
        surface + coreSize * 0.36 + height * (1 - travel * travel) + jump,
        origin.z + (target.z - origin.z) * travel - drift.z * rebound * bounce
      )
      const transform = Transform.getMutable(entity)
      transform.position = position
      const spin = Math.min(time, impactTime + (bounce > 0 ? 0.31 : 0))
      transform.rotation = Quaternion.fromEulerDegrees(spin * 530, spin * 317, spin * 211)
      transform.scale = Vector3.create(coreSize * fade, coreSize * 0.58 * fade, coreSize * 0.84 * fade)
      if (elapsed >= chip.nextColor) {
        const heat = (1 - cool) ** 1.9
        Material.setPbrMaterial(entity, {
          albedoColor: Color4.create(0.013 + heat * 0.55, 0.009 + heat * tint.g * 0.47, 0.008 + heat * tint.b * 0.32, 1),
          emissiveColor: Color3.create(1, tint.g, tint.b),
          emissiveIntensity: 1.1 * heat, roughness: 1, metallic: 0, castShadows: false
        })
        chip.nextColor = elapsed + COLOR_UPDATE_INTERVAL
      }
      if (!MeshRenderer.has(entity)) MeshRenderer.setBox(entity)
    }
    if (!anyActive) reset()
  })

  return {
    reset,
    start(probeSurfaces = true) {
      reset()
      elapsed = 0
      const currentGeneration = generation
      for (const chip of chips) {
        chip.nextColor = 0
        if (!probeSurfaces) continue
        chip.surface = chip.target.y
        Transform.getMutable(chip.probe).position = arenaToScene(caldera,
          Vector3.create(chip.target.x, chip.target.y + 10.5, chip.target.z))
        raycastSystem.registerGlobalDirectionRaycast({
          entity: chip.probe,
          opts: {
            direction: Vector3.Down(), maxDistance: 16, collisionMask: ColliderLayer.CL_PHYSICS,
            queryType: RaycastQueryType.RQT_QUERY_ALL, continuous: false
          }
        }, ({ hits }) => {
          if (generation !== currentGeneration || elapsed === undefined) return
          const surfaces = hits.flatMap(({ position }) => position ? [sceneToArena(caldera, position).y] : [])
            .filter((y) => y >= chip.target.y - 1.7 && y <= chip.target.y + 6.4)
          if (surfaces.length) chip.surface = Math.max(...surfaces)
        })
      }
    }
  }
}
