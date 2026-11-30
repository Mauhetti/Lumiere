import {
  ColliderLayer, engine, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem, PBParticleSystem_BlendMode,
  PBParticleSystem_PlaybackState, RaycastQueryType, raycastSystem, Transform
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { flameSprite } from '../vfx/flameSprite'
import type { createDragonColliders } from './dragonColliders'
import { arenaToScene, getPlayerInArena } from '../arena/arenaSpace'
import { createImpactCamera } from './impactCamera'
import { LANDING_TIME, RETURN_TAKEOFF } from './jumpTiming'

export const JUMP_CLIP = 'Dragon_Attaque_Saut'
export const JUMP_DURATION = 7.8
const RETURN_DUST_TIME = 5.84
const LOCK_TIME = 1.35
const STRIKE_TIMES = [4.05, 4.82]
const DIRECT_RADIUS = 2.25
const SHOCK_RADIUS = 5
const TAIL_RADIUS = 2.5
const TREMOR_DURATION = 0.65
const LANDING = Vector3.create(0, 4.29, -20)
const LEDGE_Z = -34.26

const turns = [
  [0, 0], [3.28, 0], [3.7, 35], [4.05, 94], [4.4, 105], [4.82, 128], [5.16, 151],
  [5.62, 180], [7.02, 180], [7.2, 190], [7.55, 350], [7.8, 360]
]
const clamp = (value: number) => Math.max(0, Math.min(1, value))
const smooth = (value: number) => value * value * (3 - 2 * value)
const distanceXZ = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z)

export function createDragonJump(
  caldera: Entity, dragon: Entity, onDamage: (damage: number) => boolean,
  nearestSurface: ReturnType<typeof createDragonColliders>['nearestSurface'], attackTarget: () => Entity,
  onLanding: () => void, onLandingHit: (direct: boolean) => void
) {
  const wave = engine.addEntity()
  const dust = engine.addEntity()
  const marker = engine.addEntity()
  const shockMarker = engine.addEntity()
  const floorProbe = engine.addEntity()
  const camera = createImpactCamera()
  Transform.create(wave)
  Transform.create(dust)
  Transform.create(floorProbe)
  Transform.create(marker, { scale: Vector3.create(DIRECT_RADIUS * 2, 0.035, DIRECT_RADIUS * 2) })
  Transform.create(shockMarker, { scale: Vector3.create(SHOCK_RADIUS * 2, 0.024, SHOCK_RADIUS * 2) })
  Material.setPbrMaterial(shockMarker, {
    albedoColor: Color4.create(1, 0.37, 0.04, 0.28), roughness: 1,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
  Material.setPbrMaterial(marker, {
    albedoColor: Color4.create(1, 0.04, 0.03, 0.5),
    emissiveColor: Color3.create(0.9, 0.025, 0.02),
    emissiveIntensity: 0.55,
    roughness: 1,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
  ParticleSystem.create(dust, {
    ...flameSprite,
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
    rate: 0,
    maxParticles: 80,
    lifetime: 0.85,
    loop: false,
    gravity: -0.1,
    shape: ParticleSystem.Shape.Sphere({ radius: 2.1 }),
    initialVelocitySpeed: { start: 1.8, end: 5 },
    initialSize: { start: 0.5, end: 1.3 },
    sizeOverTime: { start: 0.8, end: 1.55 },
    initialColor: { start: Color4.create(0.56, 0.34, 0.22, 0.9), end: Color4.create(0.72, 0.59, 0.43, 0.9) },
    colorOverTime: { start: Color4.White(), end: Color4.create(0.75, 0.63, 0.45, 0) },
    bursts: { values: [{ time: 0, count: 72, cycles: 1 }] }
  })

  let landed = false
  let target: Vector3 | null = null
  let elapsedBefore = 0
  const toWorld = (point: Vector3) => arenaToScene(caldera, point)
  function placeMarkers(point: Vector3) {
    Transform.getMutable(marker).position = point
    Transform.getMutable(shockMarker).position = Vector3.add(point, Vector3.create(0, -0.013, 0))
  }

  const lock = () => {
    const player = getPlayerInArena(caldera, attackTarget())
    const locked = player ? Vector3.create(player.x, player.y + 0.04, player.z) : LANDING
    target = locked
    const point = toWorld(locked)
    placeMarkers(point)
    MeshRenderer.setCylinder(shockMarker)
    MeshRenderer.setCylinder(marker)
    if (!player) return

    Transform.getMutable(floorProbe).position = Vector3.add(point, Vector3.create(0, 0.18, 0))
    raycastSystem.registerGlobalDirectionRaycast({
      entity: floorProbe,
      opts: {
        direction: Vector3.Down(), maxDistance: 15, continuous: false,
        collisionMask: ColliderLayer.CL_PHYSICS, queryType: RaycastQueryType.RQT_QUERY_ALL
      }
    }, ({ hits }) => {
      const floor = nearestSurface(hits)?.position
      if (target !== locked || !floor || elapsedBefore >= 2) return
      const heightCorrection = (floor.y + 0.04 - point.y) / Transform.get(caldera).scale.y
      target = Vector3.add(locked, Vector3.create(0, heightCorrection, 0))
      placeMarkers(toWorld(target))
    })
  }

  const positionDragon = (elapsed: number) => {
    if (!target) return
    const progress = clamp(elapsed - 2) - clamp((elapsed - RETURN_TAKEOFF) / 1.12)
    const turnIn = smooth(clamp((elapsed - LOCK_TIME) / (2 - LOCK_TIME)))
    const turnOut = 1 - smooth(clamp((elapsed - 7.02) / (JUMP_DURATION - 7.02)))
    const yaw = Math.atan2(target.x, target.z - LEDGE_Z) * 180 / Math.PI
    const rotation = Quaternion.fromEulerDegrees(0, yaw * turnIn * turnOut, 0)
    const pivot = Vector3.create(0, 0, LEDGE_Z + (LANDING.z - LEDGE_Z) * progress)
    const offset = Vector3.scale(Vector3.subtract(target, LANDING), progress)
    const transform = Transform.getMutable(dragon)
    transform.position = Vector3.add(offset, Vector3.subtract(pivot, Vector3.rotate(pivot, rotation)))
    transform.rotation = rotation
  }

  const heading = (elapsed: number) => {
    const next = turns.findIndex(([time]) => time >= elapsed)
    let yaw = turns[next < 0 ? turns.length - 1 : next][1]
    if (next > 0) {
      const [start, from] = turns[next - 1]
      yaw = from + (yaw - from) * smooth(clamp((elapsed - start) / (turns[next][0] - start)))
    }
    return Vector3.rotate(Vector3.rotate(
      Vector3.rotate(Vector3.Forward(), Quaternion.fromEulerDegrees(0, -yaw, 0)),
      Transform.get(dragon).rotation
    ), Transform.get(caldera).rotation)
  }

  const emitDust = (ground: Vector3, takeoff: boolean) => {
    const particles = ParticleSystem.getMutable(dust)
    particles.initialColor = takeoff
      ? { start: Color4.create(0.16, 0.16, 0.17, 0.95), end: Color4.create(0.31, 0.31, 0.34, 0.9) }
      : { start: Color4.create(0.56, 0.34, 0.22, 0.9), end: Color4.create(0.72, 0.59, 0.43, 0.9) }
    particles.colorOverTime = {
      start: Color4.White(),
      end: takeoff ? Color4.create(0.25, 0.25, 0.28, 0) : Color4.create(0.75, 0.63, 0.45, 0)
    }
    Transform.getMutable(dust).position = Vector3.add(ground, Vector3.create(0, 0.45, 0))
    particles.playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
  }

  return {
    heading,
    reset() {
      camera.stop()
      landed = false
      target = null
      elapsedBefore = 0
      raycastSystem.removeRaycasterEntity(floorProbe)
      MeshRenderer.deleteFrom(marker)
      MeshRenderer.deleteFrom(shockMarker)
      MeshRenderer.deleteFrom(wave)
      ParticleSystem.getMutable(dust).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
    },
    update(elapsed: number) {
      const previous = elapsedBefore
      elapsedBefore = elapsed
      if (previous < LOCK_TIME && elapsed >= LOCK_TIME) lock()
      positionDragon(elapsed)

      const sinceLanding = elapsed - LANDING_TIME
      if (sinceLanding < 0) return
      const ground = toWorld(target ?? LANDING)
      const player = Transform.getOrNull(engine.PlayerEntity)?.position
      if (!landed) {
        landed = true
        onLanding()
        MeshRenderer.deleteFrom(marker)
        MeshRenderer.deleteFrom(shockMarker)
        Transform.getMutable(wave).position = ground
        emitDust(ground, false)
        MeshRenderer.setCylinder(wave)
        if (getPlayerInArena(caldera)) camera.start()
        if (player) {
          const distance = distanceXZ(player, ground)
          const height = player.y - ground.y
          if (distance <= SHOCK_RADIUS && height <= 1.4 && height >= -1) {
            onLandingHit(distance <= DIRECT_RADIUS)
          }
        }
      }

      if (previous < LANDING_TIME + 1 && elapsed >= LANDING_TIME + 1) {
        ParticleSystem.getMutable(dust).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      }
      if (previous < RETURN_DUST_TIME && elapsed >= RETURN_DUST_TIME) emitDust(ground, true)

      for (const time of STRIKE_TIMES) {
        if (previous >= time || elapsed < time || !player) continue
        if (distanceXZ(player, ground) <= TAIL_RADIUS && Math.abs(player.y - ground.y) <= 1.6) onDamage(15)
      }

      if (sinceLanding >= TREMOR_DURATION) {
        if (MeshRenderer.has(wave)) MeshRenderer.deleteFrom(wave)
        return
      }

      const progress = sinceLanding / TREMOR_DURATION
      const width = 2 + progress * 14
      const opacity = (1 - progress) * (0.12 + 0.14 * Math.abs(Math.cos(sinceLanding * 30)))
      Transform.getMutable(wave).scale = Vector3.create(width, 0.028, width)
      Material.setPbrMaterial(wave, {
        albedoColor: Color4.create(0.87, 0.59, 0.31, opacity),
        emissiveColor: Color3.create(0.32, 0.15, 0.05),
        roughness: 1,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
      })
    }
  }
}
