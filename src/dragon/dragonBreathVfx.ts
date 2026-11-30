import {
  AudioSource,
  engine,
  ParticleSystem,
  PBParticleSystem_BlendMode,
  PBParticleSystem_PlaybackState,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'

import { flameSprite } from '../vfx/flameSprite'
import { dragonAudio } from './dragonAudio'

export function createDragonBreathVfx(narrowOrigin = false, density = 1, size = 1, explicitPlayback = false, withSound = false) {
  const flame = engine.addEntity()
  const embers = engine.addEntity()
  for (const emitter of [flame, embers]) Transform.create(emitter)
  if (withSound) {
    AudioSource.create(flame, {
      audioClipUrl: dragonAudio.flamethrower, playing: false, loop: false, global: true, volume: 0.8
    })
    AudioSource.create(embers, {
      audioClipUrl: dragonAudio.fireHiss, playing: false, loop: false, global: true, volume: 0.65
    })
  }

  ParticleSystem.create(flame, {
    ...flameSprite,
    active: false,
    rate: Math.round(330 * density),
    maxParticles: Math.round(160 * density),
    lifetime: 0.42,
    shape: ParticleSystem.Shape.Sphere({ radius: (narrowOrigin ? 0.24 : 0.44) * size }),
    initialVelocitySpeed: { start: 0.15, end: narrowOrigin ? 0.82 : 1.4 },
    initialSize: { start: 0.85 * size, end: (narrowOrigin ? 1.46 : 1.75) * size },
    sizeOverTime: { start: 0.7, end: 1.9 },
    initialColor: { start: Color4.create(1, 0.84, 0.32, 1), end: Color4.create(1, 0.46, 0.07, 1) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.16, 0.05, 0) }
  })

  ParticleSystem.create(embers, {
    ...flameSprite,
    active: false,
    rate: Math.round(85 * density),
    maxParticles: Math.round(48 * density),
    lifetime: 0.5,
    gravity: -0.2,
    shape: ParticleSystem.Shape.Sphere({ radius: (narrowOrigin ? 0.26 : 0.52) * size }),
    initialVelocitySpeed: { start: 1.5, end: 3.6 },
    initialSize: { start: 0.08 * size, end: 0.22 * size },
    sizeOverTime: { start: 1, end: 0.4 },
    initialColor: { start: Color4.create(1, 0.8, 0.3, 1), end: Color4.create(1, 0.53, 0.12, 1) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.26, 0.04, 0) }
  })

  let emitting = false
  let sounding = false
  function setSound(audible: boolean) {
    if (!withSound || sounding === audible) return
    sounding = audible
    if (audible) {
      AudioSource.playSound(flame, dragonAudio.flamethrower)
      AudioSource.playSound(embers, dragonAudio.fireHiss)
    } else {
      AudioSource.stopSound(flame)
      AudioSource.stopSound(embers)
    }
  }
  const setTrailActive = (active: boolean) => {
    if (emitting === active) return
    emitting = active
    for (const emitter of [flame, embers]) {
      const particles = ParticleSystem.getMutable(emitter)
      particles.active = active
      if (explicitPlayback) {
        particles.playbackState = active ? PBParticleSystem_PlaybackState.PS_PLAYING
          : PBParticleSystem_PlaybackState.PS_STOPPED
      }
    }
  }

  return {
    stopSound() {
      setSound(false)
    },
    stop() {
      setTrailActive(false)
      setSound(false)
    },
    moveFront(position: Vector3, width?: number, audible = true) {
      Transform.getMutable(flame).position = position
      Transform.getMutable(embers).position = position
      if (width !== undefined) {
        const particles = ParticleSystem.getMutable(flame)
        particles.shape = ParticleSystem.Shape.Sphere({ radius: 0.24 * size * width })
        particles.initialSize = { start: 0.85 * size * width, end: 1.46 * size * width }
      }
      setTrailActive(true)
      setSound(audible)
    }
  }
}
