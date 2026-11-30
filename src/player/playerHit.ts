import {
  engine, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem, PBParticleSystem_PlaybackState,
  PBParticleSystem_SimulationSpace, Transform
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { stopEmote, triggerSceneEmote } from '~system/RestrictedActions'
import { flameSprite } from '../vfx/flameSprite'
import { createPlayerHealth } from './playerHealth'
import type { PlayerHealth } from './playerHealth'
import { lockPlayerMovement } from './playerInput'

const DIZZY_EMOTE = 'assets/asset-packs/dizzy/Avatar_Dizzy_emote.glb'
export const KNOCK_OUT_EMOTE = 'assets/animations/combat_knockout_emote.glb'
const KNOCK_DOWN_TIME = 0.9 + 3
const FIRE_DURATION = 3
export const RELIC_HEAL_SEQUENCE = 1.25
const HEAL_FLASH_DURATION = 0.56
const HALO_DURATION = 0.88

export function createPlayerHit() {
  const health = createPlayerHealth()
  const halos = Array.from({ length: 2 }, () => {
    const entity = engine.addEntity()
    Transform.create(entity, { rotation: Quaternion.fromEulerDegrees(90, 0, 0) })
    return entity
  })
  const haloTexture = Material.Texture.Common({ src: 'assets/Images/light-shockwave.png' })
  const haloMaterial = {
    texture: haloTexture, emissiveTexture: haloTexture, emissiveColor: Color3.White(),
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
  }
  let healElapsed: number | undefined
  const emitter = engine.addEntity()
  Transform.create(emitter)
  ParticleSystem.create(emitter, {
    ...flameSprite,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_LOCAL,
    playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
    rate: 85,
    maxParticles: 48,
    lifetime: 0.45,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(0.7, 1.4, 0.65) }),
    gravity: -0.3,
    initialVelocitySpeed: { start: 0.2, end: 1 },
    initialSize: { start: 0.25, end: 0.62 },
    initialColor: { start: Color4.create(1, 0.71, 0.24, 1), end: Color4.create(1, 0.36, 0.07, 1) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.2, 0.03, 0) }
  })

  let remaining = 0
  let knockDown: { remaining: number; unlock: () => void } | undefined
  let alreadyDownOnDeath = false

  function clearKnockDown(stopAnimation: boolean) {
    if (!knockDown) return
    knockDown.unlock()
    knockDown = undefined
    if (stopAnimation) void stopEmote({}).catch(() => {})
  }
  const followPlayer = () => {
    const player = Transform.getOrNull(engine.PlayerEntity)
    if (player) Transform.getMutable(emitter).position = Vector3.add(player.position, Vector3.create(0, 0.9, 0))
  }

  engine.addSystem((dt) => {
    if (knockDown) {
      knockDown.remaining -= dt
      if (health.current <= 0 || knockDown.remaining <= 0) clearKnockDown(health.current > 0)
    }
    health.damageFlash = Math.max(0, health.damageFlash - dt)
    if (healElapsed !== undefined) {
      const previous = healElapsed
      healElapsed += dt
      const flash = healElapsed / HEAL_FLASH_DURATION * 2
      health.relicHealFlash = flash < 2 ? Math.sin(Math.PI * (flash % 1)) : 0
      if (previous < HEAL_FLASH_DURATION && healElapsed >= HEAL_FLASH_DURATION) health.current = health.max
      const position = Transform.getOrNull(engine.PlayerEntity)?.position
      for (const [i, entity] of halos.entries()) {
        const t = (healElapsed - i * 0.12) / (HALO_DURATION - 0.12)
        if (!position || t < 0 || t >= 1) { MeshRenderer.deleteFrom(entity); continue }
        const pose = Transform.getMutable(entity)
        pose.position = Vector3.add(position, Vector3.create(0, 0.10 + 1.37 * t, 0))
        pose.scale = Vector3.create(1.1 + t * 1.5, 1.1 + t * 1.5, 1)
        const alpha = Math.sin(Math.PI * t)
        Material.setPbrMaterial(entity, { ...haloMaterial,
          albedoColor: Color4.create(1, 1, 1, alpha), emissiveIntensity: 3 * alpha })
        if (!MeshRenderer.has(entity)) MeshRenderer.setPlane(entity)
      }
      if (healElapsed >= HALO_DURATION) healElapsed = undefined
    }
    if (remaining <= 0) return
    remaining -= dt
    if (remaining <= 0) {
      ParticleSystem.getMutable(emitter).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
    } else {
      followPlayer()
    }
  })

  function ignite() {
    remaining = FIRE_DURATION
    followPlayer()
    ParticleSystem.getMutable(emitter).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
  }

  return {
    isKnockedDown: () => knockDown !== undefined,
    wasDownOnDeath: () => alreadyDownOnDeath,
    knockDown() {
      if (health.current <= 0 || knockDown) return
      knockDown = { remaining: KNOCK_DOWN_TIME, unlock: lockPlayerMovement() }
      void triggerSceneEmote({ src: KNOCK_OUT_EMOTE, loop: false }).then(({ success }) => {
        if (!success) console.error('[Jump] Knock Out refused')
      }).catch((error) => console.error('[Jump] Knock Out unavailable', error))
    },
    health: health as Readonly<PlayerHealth>,
    ignite,
    healFromRelics() {
      healElapsed = 0
      health.damageFlash = 0
      remaining = 0
      ParticleSystem.getMutable(emitter).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
    },
    reset() {
      clearKnockDown(true)
      alreadyDownOnDeath = false
      health.current = health.max
      health.damageFlash = 0
      health.relicHealFlash = 0
      healElapsed = undefined
      for (const halo of halos) MeshRenderer.deleteFrom(halo)
      remaining = 0
      ParticleSystem.getMutable(emitter).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
    },
    apply(damage: number, playDizzy = true, fire = true): boolean {
      if (health.current <= 0) return false
      health.current = Math.max(0, health.current - damage)
      if (health.current === 0) alreadyDownOnDeath = !!knockDown && knockDown.remaining <= 3
      health.damageFlash = 0.5
      if (fire) ignite()
      if (playDizzy && !knockDown && health.current > 0) void triggerSceneEmote({ src: DIZZY_EMOTE, loop: false })
        .then(({ success }) => {
          if (!success) console.error('[Joueur] Dizzy a été refusée par le client')
        })
        .catch((error) => console.error('[Joueur] Impossible de jouer Dizzy', error))
      return true
    }
  }
}
