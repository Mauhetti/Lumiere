import { engine, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { arenaToScene } from '../arena/arenaSpace'
import { REST_PIVOT } from './dragonAim'
import { flightEase, TOUCHDOWN_TIME } from './dragonFlight'

export function createFlightLandingDust(caldera: Entity) {
  const dust = engine.addEntity()
  Transform.create(dust, {
    position: arenaToScene(caldera, Vector3.add(REST_PIVOT, Vector3.create(0, -1.85, 0.6))),
    rotation: Quaternion.fromEulerDegrees(-90, 0, 0)
  })
  ParticleSystem.create(dust, {
    texture: { src: 'assets/Images/caldera-smoke.png' },
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    playbackState: PBParticleSystem_PlaybackState.PS_STOPPED, active: false, loop: true, rate: 0, maxParticles: 76,
    lifetime: 1.1, billboard: true, gravity: -0.14,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(5.1, 3.2, 0.1) }),
    initialVelocitySpeed: { start: 0.4, end: 2.7 },
    initialSize: { start: 0.7, end: 1.85 },
    sizeOverTime: { start: 0.6, end: 1.7 },
    initialColor: { start: Color4.create(0.43, 0.37, 0.33, 0.65), end: Color4.create(0.6, 0.52, 0.45, 0.82) },
    colorOverTime: { start: Color4.White(), end: Color4.create(0.78, 0.72, 0.65, 0) }
  })
  let emitting = false

  function finish() {
    if (!emitting) return
    ParticleSystem.getMutable(dust).active = false
    emitting = false
  }
  return {
    update(time: number) {
      const strength = flightEase((time - 12.15) / (TOUCHDOWN_TIME - 12.15))
      if (strength === 0) return
      const particles = ParticleSystem.getMutable(dust)
      if (!emitting) {
        particles.active = true
        particles.playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
        emitting = true
      }
      particles.rate = Math.round(8 + 62 * strength)
    },
    finish
  }
}
