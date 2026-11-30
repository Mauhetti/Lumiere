import { engine, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { flameSprite } from '../vfx/flameSprite'
import { arenaToScene } from './arenaSpace'

// Contact points sampled from the animated curtains at the height of the lava pool.
const CONTACTS = [
  { x: 0.3, z: -42.75, axis: 'x', width: 16, count: 3, strength: 1 },
  { x: -22.85, z: -21.58, axis: 'z', width: 3.1, count: 1, strength: 0.90 },
  { x: 21.0, z: -21.52, axis: 'z', width: 3.0, count: 1, strength: 0.90 },
  { x: -3.55, z: 1.55, axis: 'x', width: 1.2, count: 1, strength: 0.64 },
  { x: 3.55, z: 1.55, axis: 'x', width: 1.2, count: 1, strength: 0.64 }
] as const

const PLAYING = PBParticleSystem_PlaybackState.PS_PLAYING

export function setupLavaFallContacts(caldera: Entity, surfaceY: number) {
  for (const { x, z, axis, width, count, strength } of CONTACTS) {
    for (let index = 0; index < count; index++) {
      const offset = ((index + 0.5) / count - 0.5) * width
      const point = arenaToScene(caldera, Vector3.create(
        x + (axis === 'x' ? offset : 0), surfaceY + 0.48, z + (axis === 'z' ? offset : 0)
      ))
      const flame = engine.addEntity()
      const embers = engine.addEntity()
      Transform.create(flame, { position: point })
      Transform.create(embers, { position: point })
      ParticleSystem.create(flame, {
        ...flameSprite, active: true, playbackState: PLAYING, loop: true, prewarm: true, billboard: true,
        rate: 24 * strength, maxParticles: 19, lifetime: 0.88, gravity: -0.6,
        shape: ParticleSystem.Shape.Cone({ radius: width / count * 0.37, angle: 24 }),
        initialVelocitySpeed: { start: 1.3, end: 3.3 * strength },
        additionalForce: Vector3.create(0, 1.8, 0),
        initialSize: { start: 0.75, end: 1.9 * strength },
        sizeOverTime: { start: 0.84, end: 1.55 },
        initialColor: { start: Color4.create(1, 0.52, 0.09, 0.86), end: Color4.create(1, 0.23, 0.035, 0.76) },
        colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.16, 0.03, 0) }
      })
      ParticleSystem.create(embers, {
        texture: { src: 'assets/Images/caldera-ember.png' },
        active: true, playbackState: PLAYING, loop: true, prewarm: true, billboard: true,
        blendMode: PBParticleSystem_BlendMode.PSB_ADD,
        rate: 14 * strength, maxParticles: 19, lifetime: 1.45, gravity: 1.35,
        shape: ParticleSystem.Shape.Cone({ radius: width / count * 0.47, angle: 38 }),
        initialVelocitySpeed: { start: 1.8, end: 4.5 * strength },
        initialSize: { start: 0.28, end: 0.58 },
        sizeOverTime: { start: 0.9, end: 0.22 },
        initialColor: { start: Color4.create(1, 0.4, 0.08, 0.92), end: Color4.create(1, 0.69, 0.26, 1) },
        colorOverTime: { start: Color4.White(), end: Color4.create(0.68, 0.12, 0.02, 0) }
      })
    }
    const smoke = engine.addEntity()
    Transform.create(smoke, { position: arenaToScene(caldera, Vector3.create(x, surfaceY + 0.72, z)) })
    ParticleSystem.create(smoke, {
      texture: { src: 'assets/Images/caldera-smoke.png' },
      active: true, playbackState: PLAYING, loop: true, prewarm: true, billboard: true,
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      rate: 9 * strength * count, maxParticles: 9 + count * 8, lifetime: 3.3, gravity: -0.38,
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(axis === 'x' ? width : 0.6, 0.2, axis === 'z' ? width : 0.75) }),
      additionalForce: Vector3.create(0, 0.35, z < 0 ? 0.12 : -0.12),
      initialVelocitySpeed: { start: 0.35, end: 0.95 },
      initialSize: { start: 1.1 * strength, end: 2.7 * strength },
      sizeOverTime: { start: 0.78, end: 2.1 },
      initialColor: { start: Color4.create(0.62, 0.49, 0.41, 0.78), end: Color4.create(0.48, 0.37, 0.31, 0.65) },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.82, 0.74, 0.7, 0) }
    })
  }
}
