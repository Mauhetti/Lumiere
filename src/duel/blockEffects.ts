import { AudioSource, engine, Material, MaterialTransparencyMode, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { createDragonBreathVfx } from '../dragon/dragonBreathVfx'
import { attackContactAt } from './attackTiming'
import type { DragonMove } from './rules'

export const SHIELD_BLOCK_SOUND = 'assets/Audio/sfx-shield-block.mp3'

export function createBlockEffects() {
  const impactSounds = Array.from({ length: 3 }, () => {
    const entity = engine.addEntity()
    Transform.create(entity)
    AudioSource.create(entity, { audioClipUrl: SHIELD_BLOCK_SOUND, playing: false, loop: false, global: true })
    return entity
  })
  const rings = Array.from({ length: 5 }, () => engine.addEntity())
  const ringTexture = Material.Texture.Common({ src: 'assets/Images/light-shockwave.png' })
  for (const ring of rings) Transform.create(ring)
  const flames = createDragonBreathVfx(true, 0.95, 0.66 * Math.sqrt(10), true)

  return {
    playContacts(move: DragonMove, previous: number, current: number) {
      const shots = move === 'volley' ? impactSounds.length : 1
      for (let shot = 0; shot < shots; shot++) {
        const contact = attackContactAt(move, shot)
        if (previous < contact && current >= contact) AudioSource.playSound(impactSounds[shot], SHIELD_BLOCK_SOUND)
      }
    },
    stopSounds() {
      for (const sound of impactSounds) AudioSource.stopSound(sound)
    },
    update(feet: Vector3, shieldFace: Vector3, move: DragonMove, attackTime: number) {
      const impacts = (move === 'volley' ? [0, 1, 2] : [0]).map(shot => attackContactAt(move, shot))
      const shock = impacts.reduce((strength, impact) => {
        const age = attackTime - impact
        return age >= 0 ? Math.max(strength, Math.exp(-age * 15)) : strength
      }, 0)
      for (const [index, ring] of rings.entries()) {
        const t = attackTime * (6.4 + index * 0.65) + index * Math.PI * 0.72
        const pose = Transform.getMutable(ring)
        pose.position = Vector3.add(feet, Vector3.create(0, 0.36 + index * 0.29 + Math.sin(t) * 0.19, 0))
        pose.rotation = Quaternion.fromEulerDegrees(89 + Math.sin(t) * 24, 0, Math.cos(t) * 21)
        const size = 1.4 + 0.25 * Math.sin(t * 1.7) + (0.58 + index * 0.12) * shock
        pose.scale = Vector3.create(size, size, 1)
        Material.setPbrMaterial(ring, {
          texture: ringTexture, emissiveTexture: ringTexture, emissiveColor: Color3.White(), emissiveIntensity: 0.35 + shock * 0.25,
          albedoColor: Color4.create(1, 1, 1, 0.08 + 0.035 * (1 + Math.cos(t * 2)) + shock * 0.16),
          metallic: 0, roughness: 1, castShadows: false, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
        })
        if (!MeshRenderer.has(ring)) MeshRenderer.setPlane(ring)
      }
      // Pre-roll the particles so an impact freeze can capture a visible burst.
      const hitsShield = move !== 'bite' && impacts.some(start =>
        attackTime >= start - 0.06 && attackTime < start + (move === 'charged' ? 0.42 : 0.07))
      if (hitsShield) flames.moveFront(shieldFace)
      else flames.stop()
    },
    stop() {
      for (const ring of rings) MeshRenderer.deleteFrom(ring)
      flames.stop()
    }
  }
}
