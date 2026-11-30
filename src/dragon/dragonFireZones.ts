import { AudioSource, engine, ParticleSystem, PBParticleSystem_BlendMode, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { flameSprite } from '../vfx/flameSprite'
import { dragonAudio } from './dragonAudio'

export function playFireGroundImpact(entity: Entity) {
  AudioSource.createOrReplace(entity, {
    audioClipUrl: dragonAudio.fireGroundImpact, playing: true, currentTime: 0, loop: false, global: true, volume: 0.3
  })
}

const FIRE_DURATION = 20
const CONTACT_DAMAGE = 5
const CONTACT_INTERVAL = 1
export const FIRE_RADIUS = 2
const EMITTER_COUNT = 14
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

export function isInFireArea(player: Vector3, centre: Vector3, radius = FIRE_RADIUS): boolean {
  return Math.hypot(player.x - centre.x, player.z - centre.z) < radius - 0.01 && Math.abs(player.y - centre.y) <= 2
}

export function createDragonFireZones(
  onDamage?: (damage: number) => boolean, radius = FIRE_RADIUS, duration = FIRE_DURATION
) {
  const zones: { emitters: Entity[]; centre: Vector3; remaining: number }[] = []
  let contactCooldown = 0

  return {
    soundVolumeAt(position: Vector3) {
      let volume = 0
      for (const zone of zones) {
        volume = Math.max(volume, 1 - Vector3.distance(position, zone.centre) / 2)
      }
      return volume
    },
    ignite(centre: Vector3, directHit: boolean) {
      if (directHit) contactCooldown = CONTACT_INTERVAL

      const emitters = Array.from({ length: EMITTER_COUNT }, (_, index) => {
        const distance = (radius - 0.28) * Math.sqrt(index / (EMITTER_COUNT - 1))
        const angle = index * GOLDEN_ANGLE
        const entity = engine.addEntity()
        Transform.create(entity, {
          position: Vector3.add(centre, Vector3.create(distance * Math.cos(angle), 0.10, distance * Math.sin(angle)))
        })
        ParticleSystem.create(entity, {
          ...flameSprite,
          blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
          rate: 15,
          maxParticles: 14,
          lifetime: 0.75,
          gravity: -0.55,
          shape: ParticleSystem.Shape.Cone({ radius: 0.24, angle: 20 }),
          initialVelocitySpeed: { start: 0.72, end: 1.65 },
          initialSize: { start: 0.48, end: 0.82 },
          sizeOverTime: { start: 0.85, end: 1.35 },
          initialColor: { start: Color4.create(1, 0.65, 0.16, 0.96), end: Color4.create(1, 0.31, 0.045, 0.88) },
          colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.25, 0.04, 0) },
          bursts: { values: [{ time: 0, count: 6, cycles: 1, probability: 1 }] }
        })
        return entity
      })
      playFireGroundImpact(emitters[0])
      zones.push({ emitters, centre, remaining: duration })
    },
    clear() {
      for (const zone of zones) {
        for (const emitter of zone.emitters) engine.removeEntity(emitter)
      }
      zones.length = 0
      contactCooldown = 0
    },
    update(dt: number) {
      contactCooldown = Math.max(0, contactCooldown - dt)
      const player = Transform.getOrNull(engine.PlayerEntity)?.position
      let inFire = false
      for (let i = zones.length - 1; i >= 0; i--) {
        const zone = zones[i]
        zone.remaining -= dt
        if (zone.remaining <= 0) {
          for (const emitter of zone.emitters) engine.removeEntity(emitter)
          zones.splice(i, 1)
        } else if (onDamage && player && isInFireArea(player, zone.centre, radius)) {
          inFire = true
        }
      }
      if (inFire && contactCooldown === 0 && onDamage?.(CONTACT_DAMAGE)) {
        contactCooldown = CONTACT_INTERVAL
      }
    }
  }
}
