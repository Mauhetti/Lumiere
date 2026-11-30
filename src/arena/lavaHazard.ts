import { engine, ParticleSystem, PBParticleSystem_PlaybackState, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER_Z, ARENA_RADIUS, LAVA_POOL_CENTER_Z, LAVA_POOL_RADIUS, sceneToArena } from './arenaSpace'
import { touchesLavaCurtain } from './lavaCurtainContact'
import { flameSprite } from '../vfx/flameSprite'

const LAVA_DAMAGE = [10, 10, 20, 30] as const
const LAVA_CONTACT_Y = 3.24
const ARENA_RECOVERY_Y = 4.05

export function setupLavaHazard(
  caldera: Entity,
  takeDamage: (damage: number, playDizzy: boolean) => void,
  isBlocked: () => boolean,
  health: () => number,
  lavaPoolRise: () => number
) {
  const deathFlame = engine.addEntity()
  Transform.create(deathFlame, { rotation: Quaternion.fromEulerDegrees(-90, 0, 0) })
  ParticleSystem.create(deathFlame, {
    ...flameSprite, playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
    loop: false, rate: 0, maxParticles: 90, lifetime: 1.15, gravity: -0.55,
    shape: ParticleSystem.Shape.Cone({ radius: 0.63, angle: 18 }),
    initialVelocitySpeed: { start: 3.5, end: 8.5 },
    initialSize: { start: 0.9, end: 2.25 },
    sizeOverTime: { start: 0.72, end: 1.75 },
    initialColor: { start: Color4.create(1, 0.78, 0.25, 1), end: Color4.create(1, 0.28, 0.05, 1) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.25, 0.04, 0) },
    bursts: { values: [{ time: 0, count: 55, cycles: 1 }, { time: 0.14, count: 24, cycles: 1 }] }
  })
  let exposureTime = 0
  let nextTick = 0

  function clearExposure() {
    exposureTime = 0
    nextTick = 0
  }

  function damage(position: Vector3) {
    takeDamage(LAVA_DAMAGE[nextTick] ?? health(), false)
    nextTick++
    if (health() <= 0) {
      Transform.getMutable(deathFlame).position = { ...position }
      ParticleSystem.getMutable(deathFlame).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      clearExposure()
    }
  }

  engine.addSystem((dt) => {
    const avatar = Transform.getOrNull(engine.PlayerEntity)
    if (!avatar || isBlocked() || health() <= 0) {
      clearExposure()
      return
    }
    const local = sceneToArena(caldera, avatar.position)
    const abovePool = Math.hypot(local.x, local.z - LAVA_POOL_CENTER_Z) <= LAVA_POOL_RADIUS
    const touchingLava = (abovePool && local.y <= LAVA_CONTACT_Y + lavaPoolRise()) || touchesLavaCurtain(local)
    const backInArena = local.y >= ARENA_RECOVERY_Y && Math.hypot(local.x, local.z - ARENA_CENTER_Z) <= ARENA_RADIUS
    if (!touchingLava && backInArena) {
      clearExposure()
      return
    }
    if (nextTick === 0) {
      if (touchingLava) damage(avatar.position)
      return
    }
    exposureTime += dt
    while (exposureTime >= 1 && health() > 0) {
      exposureTime -= 1
      damage(avatar.position)
    }
  })

  return () => {
    clearExposure()
    ParticleSystem.getMutable(deathFlame).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
  }
}
