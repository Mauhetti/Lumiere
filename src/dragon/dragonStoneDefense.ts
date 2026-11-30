import { Billboard, ColliderLayer, engine, Material, MeshRenderer, ParticleSystem, PBParticleSystem_BlendMode,
  PBParticleSystem_PlaybackState, RaycastQueryType, raycastSystem, TextShape, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { createDragonBreathVfx } from './dragonBreathVfx'
import { createDragonFireZones } from './dragonFireZones'
import type { createDragonColliders } from './dragonColliders'
import { flameSprite } from '../vfx/flameSprite'

const CHARGE_SECONDS = 1.5
const DAMAGE = 10
const HIT_RADIUS = 1.1
const TARGET_HEIGHT = Vector3.create(0, 1.05, 0)
const nextDelay = (volley: boolean) => (3 + Math.random() * 2) * (volley ? 1 : 0.8)
const BLINK_SIZE = Vector3.One()
const PULSE_CONE = Quaternion.fromEulerDegrees(90, 0, 0)
const ALERT_COLOR = Color4.create(1, 0.05, 0.025, 1)
export const STONE_BREATH_ROAR_DURATION = 2.2
export const STONE_BREATH_ROAR_SPEED = 1.3
export const STONE_VOLLEY_CLIP = 'Dragon_Cri_Rafale'
export const STONE_VOLLEY_SPEED = 1.1
const FIRE_TIME = 1.1
const VOLLEY_TIMES = [1.1, 1.28, 1.46]
const VOLLEY_DAMAGE = 4
const VOLLEY_MOUTH_FLASH = 0.095
const BREATH_SPEED_MULTIPLIER = 1.1 * 1.2
const IMPACT_FLASH_SECONDS = 0.18
const BREATH_RANGE = 80
const PATH_QUERY_TIMEOUT = 0.25
const smooth = (value: number) => value * value * (3 - 2 * value)
type Shot = { origin: Vector3; target: Vector3; front: Vector3; duration: number; elapsed: number; hit: boolean; warning?: boolean }
type ChargedShot = Shot & { speed: number; queryWait: number; resolved: boolean; surface?: 'ground' | 'wall' }

function touchesShot(shot: Shot, front: Vector3, player: Vector3, radius: number) {
  const segment = Vector3.subtract(front, shot.front)
  const centre = Vector3.add(player, TARGET_HEIGHT)
  const relative = Vector3.subtract(centre, shot.front)
  const along = Math.max(0, Math.min(1, Vector3.dot(relative, segment) / Math.max(0.0001, Vector3.dot(segment, segment))))
  return Vector3.distance(centre, Vector3.add(shot.front, Vector3.scale(segment, along))) <= radius
}

export function createDragonStoneDefense(
  onHit: (damage: number, origin: Vector3) => void,
  nearestSurface: ReturnType<typeof createDragonColliders>['nearestSurface'],
  onGroundFireDamage: (damage: number) => boolean,
  onAttack: () => void
) {
  const alert = engine.addEntity()
  Transform.create(alert, { scale: Vector3.Zero() })
  Billboard.create(alert)
  TextShape.create(alert, {
    text: '!', fontSize: 21, textColor: ALERT_COLOR,
    outlineColor: Color3.create(0.2, 0.01, 0.01), outlineWidth: 0.14
  })
  const triangle = [Vector3.create(0, 1.58, 0), Vector3.create(-1.18, -1.06, 0), Vector3.create(1.18, -1.06, 0)]
  for (const [index, start] of triangle.entries()) {
    const end = triangle[(index + 1) % triangle.length]
    const edge = Vector3.subtract(end, start)
    const bar = engine.addEntity()
    Transform.create(bar, {
      parent: alert, position: Vector3.lerp(start, end, 0.5),
      rotation: Quaternion.fromEulerDegrees(0, 0, Math.atan2(edge.y, edge.x) * 180 / Math.PI),
      scale: Vector3.create(Vector3.length(edge) + 0.07, 0.085, 0.045)
    })
    Material.setBasicMaterial(bar, { diffuseColor: ALERT_COLOR })
    MeshRenderer.setBox(bar)
  }
  const nostrils = [-1, 1].map(() => {
    const emitter = engine.addEntity()
    Transform.create(emitter)
    ParticleSystem.create(emitter, {
      texture: { src: 'assets/Images/caldera-smoke.png' },
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      active: true, playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
      loop: true, billboard: true, rate: 22, maxParticles: 105, lifetime: 1.05,
      gravity: -0.85,
      shape: ParticleSystem.Shape.Cone({ radius: 0.065, angle: 20 }),
      initialVelocitySpeed: { start: 1.25, end: 2.5 },
      initialSize: { start: 0.28, end: 0.61 },
      initialColor: { start: Color4.create(0.73, 0.68, 0.63, 0.92), end: Color4.create(0.51, 0.46, 0.43, 0.82) },
      sizeOverTime: { start: 0.85, end: 2.5 },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.75, 0.70, 0.66, 0) }
    })
    return emitter
  })
  const puff = createDragonBreathVfx(true, 0.16, 0.29)
  const breath = createDragonBreathVfx(true, 0.85, 0.86, true, true)
  const wake = createDragonBreathVfx(true, 0.52, 0.76, true)
  const mouthFlame = createDragonBreathVfx(true, 0.45, 0.62, true)
  const volleyMouthFlame = createDragonBreathVfx(true, 0.42, 0.54, true)
  const volley = VOLLEY_TIMES.map(() => {
    const flash = engine.addEntity()
    Transform.create(flash)
    ParticleSystem.create(flash, {
      ...flameSprite, rate: 0, maxParticles: 18, lifetime: 0.25, loop: false,
      playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
      shape: ParticleSystem.Shape.Sphere({ radius: 0.2 }),
      initialVelocitySpeed: { start: 2.8, end: 5 },
      initialSize: { start: 0.26, end: 0.58 },
      colorOverTime: { start: Color4.create(1, 0.73, 0.24, 1), end: Color4.create(1, 0.21, 0.035, 0) },
      bursts: { values: [{ time: 0, count: 18, cycles: 1 }] }
    })
    return { flash, vfx: createDragonBreathVfx(true, 0.6, 0.72, true, true), shot: undefined as Shot | undefined }
  })
  const groundFire = createDragonFireZones(undefined, 1, 2)
  const warningFire = createDragonFireZones(onGroundFireDamage, 1, 2)
  const pathProbe = engine.addEntity()
  Transform.create(pathProbe)
  let wait: number | undefined
  let nextIsVolley = false
  let charge = 0
  let jaw = 0
  let roar: { elapsed: number; target: Vector3; kind: 'charged' | 'volley'; warning?: boolean } | undefined
  let shot: ChargedShot | undefined

  function scheduleNextAttack() {
    nextIsVolley = Math.random() < 0.4
    wait = nextDelay(nextIsVolley)
  }

  function startVolley(target: Vector3, warning = false) {
    wait = undefined
    roar = { elapsed: 0, target: warning ? target : Vector3.add(target, TARGET_HEIGHT), kind: 'volley', warning }
    onAttack()
  }

  function fireVolleyShot(index: number, mouth: Vector3, aim: Vector3, warning = false) {
    const direction = Vector3.normalize(Vector3.subtract(aim, mouth))
    const side = Vector3.normalize(Vector3.cross(Vector3.Up(), direction))
    const origin = Vector3.add(mouth, Vector3.scale(direction, 0.30))
    const range = 0.91 + Math.random() * 0.17
    const spread = (index - 1) * 1.8 + (Math.random() - 0.5) * 3.1
    const target = warning ? Vector3.add(aim, Vector3.scale(side, (index - 1) * 0.63)) :
      Vector3.add(Vector3.lerp(origin, aim, range),
        Vector3.add(Vector3.scale(side, spread), Vector3.create(0, (Math.random() - 0.5) * 1.3, 0)))
    volley[index].shot = {
      origin, target, front: origin, duration: 0.23 + Math.random() * 0.15, elapsed: 0, hit: false, warning
    }
    ParticleSystem.getMutable(volley[index].flash).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
    volley[index].vfx.moveFront(origin)
    volleyMouthFlame.moveFront(origin)
  }

  function hideWarning() {
    Transform.getMutable(alert).scale = Vector3.Zero()
    for (const emitter of nostrils) {
      ParticleSystem.getMutable(emitter).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
    }
    puff.stop()
  }

  function reset() {
    if (charge > 0) hideWarning()
    if (shot) {
      raycastSystem.removeRaycasterEntity(pathProbe)
      breath.stop()
      wake.stop()
      mouthFlame.stop()
    }
    wait = undefined
    charge = 0
    jaw = 0
    roar = undefined
    shot = undefined
    volleyMouthFlame.stop()
    for (const burst of volley) {
      burst.vfx.stop()
      if (ParticleSystem.get(burst.flash).playbackState !== PBParticleSystem_PlaybackState.PS_STOPPED) {
        ParticleSystem.getMutable(burst.flash).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      }
      burst.shot = undefined
    }
  }

  function resolveChargedPath(flight: ChargedShot, direction: Vector3) {
    Transform.getMutable(pathProbe).position = flight.origin
    raycastSystem.registerGlobalDirectionRaycast({
      entity: pathProbe,
      opts: {
        direction, maxDistance: BREATH_RANGE, continuous: false,
        collisionMask: ColliderLayer.CL_PHYSICS, queryType: RaycastQueryType.RQT_QUERY_ALL
      }
    }, ({ hits }) => {
      if (shot !== flight || flight.resolved) return
      const impact = nearestSurface(hits)
      if (impact) {
        flight.target = impact.position ?? Vector3.add(flight.origin, Vector3.scale(direction, impact.length))
        flight.duration = Vector3.distance(flight.origin, flight.target) / flight.speed
        flight.surface = (impact.normalHit?.y ?? 0) > 0.5 ? 'ground' : 'wall'
      }
      flight.resolved = true
    })
  }

  return {
    reset,
    fireSoundVolumeAt: (position: Vector3) => Math.max(groundFire.soundVolumeAt(position), warningFire.soundVolumeAt(position)),
    updateGroundFire(dt: number) {
      groundFire.update(dt)
      warningFire.update(dt)
    },
    clearGroundFire() {
      groundFire.clear()
      warningFire.clear()
    },
    jawWeight: () => jaw,
    wingWeight: () => {
      const progress = charge / CHARGE_SECONDS
      return Math.sin(Math.PI * progress) ** 2 * (0.52 + 0.35 * Math.sin(charge * 7))
    },
    roarWeight: () => {
      if (!roar) return 0
      return smooth(Math.min(1, roar.elapsed / 0.22, (STONE_BREATH_ROAR_DURATION - roar.elapsed) / 0.36))
    },
    roarTarget: () => roar?.target,
    isWarningVolley: () => roar?.warning === true,
    isBusy: () => charge > 0 || roar !== undefined || shot !== undefined || volley.some(burst => burst.shot !== undefined),
    hasChargedShot: () => shot !== undefined,
    isVolley: () => roar?.kind === 'volley',
    startVolley,
    startAfterPickup: scheduleNextAttack,
    tickPickupRoar(dt: number) {
      if (wait !== undefined) wait = Math.max(0, wait - dt)
    },
    update(dt: number, holdingStone: boolean, target: Vector3 | undefined, mouth: Vector3,
      aimRoar: () => void, roarMouth: (volleyIndex?: number) => Vector3) {
      let showMouthFlame = false
      for (const [index, burst] of volley.entries()) {
        const pellet = burst.shot
        if (!pellet) continue
        const before = pellet.elapsed
        pellet.elapsed += dt
        if (pellet.elapsed < VOLLEY_MOUTH_FLASH) {
          const mouth = roarMouth(index)
          const direction = Vector3.normalize(Vector3.subtract(pellet.target, mouth))
          volleyMouthFlame.moveFront(Vector3.add(mouth, Vector3.scale(direction, 0.30)))
          showMouthFlame = true
        }
        const front = Vector3.lerp(pellet.origin, pellet.target, Math.min(1, pellet.elapsed / pellet.duration))
        burst.vfx.moveFront(front, undefined, pellet.elapsed < VOLLEY_MOUTH_FLASH)
        if (!pellet.warning && !pellet.hit && target && before < pellet.duration && touchesShot(pellet, front, target, 0.73)) {
          pellet.hit = true
          onHit(VOLLEY_DAMAGE, pellet.origin)
        }
        pellet.front = front
        if (before < pellet.duration && pellet.elapsed >= pellet.duration) {
          Transform.getMutable(burst.flash).position = front
          ParticleSystem.getMutable(burst.flash).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
          if (pellet.warning) warningFire.ignite(pellet.target, false)
        }
        if (pellet.elapsed >= pellet.duration + 0.13) {
          burst.vfx.stop()
          burst.shot = undefined
        }
      }
      if (!showMouthFlame) volleyMouthFlame.stop()
      if (shot && !shot.resolved) {
        shot.queryWait += dt
        if (shot.queryWait >= PATH_QUERY_TIMEOUT) shot.resolved = true
      }
      if (shot?.resolved) {
        const before = shot.elapsed
        const { duration } = shot
        shot.elapsed += dt
        const progress = (time: number) => duration > 0 ? Math.min(1, time / duration) : 1
        const front = Vector3.lerp(shot.origin, shot.target, progress(shot.elapsed))
        breath.moveFront(front)
        const wakeProgress = progress(Math.max(0, shot.elapsed - 0.12))
        wake.moveFront(Vector3.lerp(shot.origin, shot.target, wakeProgress))
        if (shot.elapsed < 0.22) mouthFlame.moveFront(Vector3.lerp(shot.origin, shot.target, 0.035))
        else mouthFlame.stop()
        if (!shot.hit && target && before < shot.duration && touchesShot(shot, front, target, HIT_RADIUS)) {
          shot.hit = true
          onHit(DAMAGE, shot.origin)
        }
        shot.front = front
        if (shot.surface === 'ground' && (before < duration || before === 0) && shot.elapsed >= duration) {
          groundFire.ignite(shot.target, false)
        }
        if (shot.elapsed >= shot.duration + (shot.surface ? IMPACT_FLASH_SECONDS : 0)) {
          shot = undefined
          breath.stop()
          wake.stop()
          mouthFlame.stop()
        }
      }

      if (roar) {
        const previousTime = roar.elapsed
        const isVolley = roar.kind === 'volley'
        roar.elapsed += dt * (isVolley ? STONE_VOLLEY_SPEED : STONE_BREATH_ROAR_SPEED)
        const lockUntil = isVolley ? VOLLEY_TIMES[VOLLEY_TIMES.length - 1] : FIRE_TIME
        if (!roar.warning && previousTime < lockUntil && target) roar.target = Vector3.add(target, TARGET_HEIGHT)
        aimRoar()
        if (isVolley) {
          for (const [index, time] of VOLLEY_TIMES.entries()) {
            if (previousTime < time && roar.elapsed >= time) fireVolleyShot(index, roarMouth(index), roar.target, roar.warning)
          }
        } else if (previousTime < FIRE_TIME && roar.elapsed >= FIRE_TIME) {
          const mouth = roarMouth()
          const aim = roar.target
          const direction = Vector3.normalize(Vector3.subtract(aim, mouth))
          const origin = Vector3.add(mouth, Vector3.scale(direction, 0.28))
          const distance = Vector3.distance(origin, aim)
          const speed = Math.max(0.1, distance) /
            (Math.max(0.42, Math.min(0.92, distance / 22)) / BREATH_SPEED_MULTIPLIER)
          shot = {
            origin, target: Vector3.add(origin, Vector3.scale(direction, BREATH_RANGE)), front: origin,
            elapsed: 0, hit: false, duration: BREATH_RANGE / speed, speed, queryWait: 0, resolved: false
          }
          resolveChargedPath(shot, direction)
          breath.moveFront(origin)
          wake.moveFront(origin)
          mouthFlame.moveFront(Vector3.lerp(origin, aim, 0.035))
        }
        if (roar.elapsed >= STONE_BREATH_ROAR_DURATION) roar = undefined
        return
      }
      if (shot) return

      if (!target) {
        reset()
        return
      }
      if (charge === 0) {
        if (!holdingStone) {
          wait = undefined
          return
        }
        if (wait === undefined) scheduleNextAttack()
        wait = (wait ?? 0) - dt
        if (wait > 0) return
        wait = undefined
        if (nextIsVolley) {
          startVolley(target)
          return
        }
      }
      charge += dt
      const aim = Vector3.add(target, TARGET_HEIGHT)
      const direction = Vector3.normalize(Vector3.subtract(aim, mouth))
      const origin = Vector3.add(mouth, Vector3.scale(direction, 0.28))
      if (charge < CHARGE_SECONDS) {
        const sign = Transform.getMutable(alert)
        sign.position = Vector3.add(mouth, Vector3.create(0, 3.48, 0))
        const progress = charge / CHARGE_SECONDS
        sign.scale = Math.floor(4 * progress + 12 * progress ** 2) % 2 === 0 ? BLINK_SIZE : Vector3.Zero()
        const right = Vector3.normalize(Vector3.cross(Vector3.Up(), direction))
        const nasalDirection = Vector3.normalize(Vector3.create(direction.x * 0.48, 0.94, direction.z * 0.48))
        for (const [index, emitter] of nostrils.entries()) {
          const pose = Transform.getMutable(emitter)
          pose.position = Vector3.add(Vector3.add(origin, Vector3.create(0, 0.29, 0)),
            Vector3.add(Vector3.scale(direction, 0.36), Vector3.scale(right, index === 0 ? -0.19 : 0.19)))
          pose.rotation = Quaternion.multiply(Quaternion.lookRotation(nasalDirection), PULSE_CONE)
          const smoke = ParticleSystem.getMutable(emitter)
          smoke.playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
          smoke.rate = Math.round(22 + 75 * progress ** 1.6)
        }
        const exhaleTime = progress * 2
        const exhale = exhaleTime < 0.9 ? exhaleTime - 0.34 : exhaleTime - 1.15
        const exhaling = exhale >= 0 && exhale < 0.34
        jaw = exhaling ? 0.19 * Math.sin(Math.PI * exhale / 0.34) : 0
        if (exhaling && exhale > 0.04) puff.moveFront(Vector3.add(origin, Vector3.scale(direction, 0.2 + exhale * 1.8)))
        else puff.stop()
        return
      }
      charge = 0
      jaw = 0
      hideWarning()
      roar = { elapsed: 0, target: aim, kind: 'charged' }
      onAttack()
    }
  }
}
