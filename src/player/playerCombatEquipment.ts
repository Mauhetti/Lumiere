import {
  AudioSource, AvatarAnchorPointType, AvatarAttach, AvatarEmoteCommand, ColliderLayer, EmoteState, engine, GltfContainer, GltfNodeModifiers,
  LightSource, MeshCollider, Transform, VisibilityComponent
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { getPlayer } from '@dcl/sdk/src/players'
import { stopEmote, triggerEmote, triggerSceneEmote } from '~system/RestrictedActions'
import { COMBAT_DASH_DURATION, performCombatDash, prepareCombatDash } from './playerCombatDash'
import { createPlayerLightCounter, LIGHT_CAST_DURATION, LIGHT_COUNTER_DURATION, lightCounterHeight } from './playerLightCounter'
import type { LightAttackOptions } from './playerLightCounter'
import { RELIC_DISPLAY, sceneToArena } from '../arena/arenaSpace'
import { SHIELD_COUNTER_DURATION } from '../duel/shieldCounterTiming'
import { lockPlayerMovement } from './playerInput'

type EquipmentCue = 'shield' | 'bracelet' | 'shieldArm' | 'shieldBack' | 'light_cast' | 'light_counter' | 'lightStop'
type Shield = { entity: Entity; arm: Entity; back: Entity; escapeRim?: Entity }

const MODEL_DIRECTORY = 'assets/Models/LightEquipment'
const EMOTE_DIRECTORY = 'assets/animations'
const GUARD_TRANSITION_DURATION = 0.4
const DUEL_GUARD_DURATION = 5.8
const PEDESTAL_SIZE = Vector3.create(2.32, 1.05, 1.03)
const RELIC_PICKUP_DISTANCE = 0.95
const RELIC_PICKUP_FALLBACK = 'assets/animations/relic_pickup_emote.glb'
const RELIC_PICKUP_FALLBACK_DURATION = 1.05
const RELIC_PICKUP_SOUND = 'assets/Audio/sfx-grab-relics.mp3'
const LIGHT_BEAM_SOUND = 'assets/Audio/sfx-light-beam.mp3'
const YOU_WIN_SOUND = 'assets/Audio/sfx-you-win.mp3'
const DODGE_SOUND = 'assets/Audio/sfx-dodging.mp3'

export const combatEmotes = [
  { id: 'idle', label: 'Combat Stance', duration: Infinity },
  { id: 'guard', label: 'Raise Shield', duration: Infinity },
  { id: 'dash_right', label: 'Dodge Right', duration: COMBAT_DASH_DURATION },
  { id: 'dash_left', label: 'Dodge Left', duration: COMBAT_DASH_DURATION },
  { id: 'light_cast', label: 'Light Beam', duration: LIGHT_CAST_DURATION },
  { id: 'light_counter', label: 'Light Jump', duration: LIGHT_COUNTER_DURATION }
] as const

type CombatEmote = typeof combatEmotes[number]['id']
const isLightAttack = (clip: string): clip is 'light_cast' | 'light_counter' =>
  clip === 'light_cast' || clip === 'light_counter'

const shieldBack = {
  position: Vector3.create(0, -0.105, -0.23),
  rotation: Quaternion.create(0, Math.SQRT1_2, -Math.SQRT1_2, 0)
}

const equipment = [
  {
    model: 'LightShieldAntique.glb',
    displayOffset: Vector3.create(-0.61, 1.43, 0.04),
    displayRotation: Quaternion.fromEulerDegrees(76, 0, 0),
    anchor: AvatarAnchorPointType.AAPT_LEFT_FOREARM,
    position: Vector3.create(0.001200, 0.142737, -0.070715),
    rotation: Quaternion.create(-0.497114, -0.521131, 0.483920, 0.497114)
  },
  {
    model: 'LightBraceletAntique.glb',
    displayOffset: Vector3.create(0.64, 1.15, 0.02),
    displayRotation: Quaternion.fromEulerDegrees(4, -18, 0),
    anchor: AvatarAnchorPointType.AAPT_RIGHT_FOREARM,
    position: Vector3.create(0.000264, 0.239, 0.000851),
    rotation: Quaternion.multiply(
      Quaternion.create(-0.515719, 0.502526, -0.478508, -0.502526),
      Quaternion.fromEulerDegrees(0, 0, 12)
    ),
    wornScale: Vector3.create(0.87, 0.87, 1)
  }
]

export function setupPlayerCombatEquipment(
  caldera: Entity, isIntroBusy: () => boolean, send: (cue: EquipmentCue, emoteUrn?: string) => void,
  canGrabRelics: () => boolean, dropHeldStone: () => void
) {
  const display = engine.addEntity()
  Transform.create(display, { parent: caldera, position: RELIC_DISPLAY })
  GltfContainer.create(display, {
    src: `${MODEL_DIRECTORY}/RelicPedestalAntique.glb`,
    visibleMeshesCollisionMask: 0,
    invisibleMeshesCollisionMask: 0
  })
  const sunburstSlab = engine.addEntity()
  Transform.create(sunburstSlab, { parent: display, position: Vector3.create(0, PEDESTAL_SIZE.y, -0.54) })
  GltfContainer.create(sunburstSlab, {
    src: `${MODEL_DIRECTORY}/RelicSunburstSlab.glb`,
    visibleMeshesCollisionMask: 0,
    invisibleMeshesCollisionMask: 0
  })
  const sunburstSupports = engine.addEntity()
  Transform.create(sunburstSupports, { parent: display, position: Vector3.create(0, 0, -0.21) })
  GltfContainer.create(sunburstSupports, {
    src: `${MODEL_DIRECTORY}/RelicSunburstSupports.glb`,
    visibleMeshesCollisionMask: 0,
    invisibleMeshesCollisionMask: 0
  })
  const displayCollider = engine.addEntity()
  Transform.create(displayCollider, {
    parent: display, position: Vector3.create(0, PEDESTAL_SIZE.y / 2, 0), scale: PEDESTAL_SIZE
  })
  MeshCollider.setBox(displayCollider, ColliderLayer.CL_PHYSICS)
  const wornRelics = new Map<(typeof equipment)[number], Entity[]>()
  let counterBracelet: { normal: Entity; glow: Entity } | undefined
  const displayedRelics = new Map<(typeof equipment)[number], Entity>()
  let requestPending = false
  let dashing = false
  let counterWindow = 0
  const lightCounter = createPlayerLightCounter()
  type RemoteEquipment = {
    relics: Map<(typeof equipment)[number], Entity[]>
    shield?: Shield
    shieldEmote?: string
    light?: ReturnType<typeof createPlayerLightCounter>
    attack?: { elapsed: number; duration: number }
  }
  const remotePlayers = new Map<string, RemoteEquipment>()
  const dashHipProbe = engine.addEntity()
  AvatarAttach.create(dashHipProbe, { anchorPointId: AvatarAnchorPointType.AAPT_HIP })
  let shield: Shield | undefined
  let combat: {
    duration: number
    remaining: number
    elapsed: number
    clip: string
    accepted: boolean
    next?: 'idle' | 'guard_hold'
    urn?: string
    startPosition?: Vector3
    light?: LightAttackOptions
  } | undefined
  let latestEvent = -1

  function fitShield(shield: Shield, inCombat: boolean) {
    const fit = inCombat ? equipment[0] : shieldBack
    const parent = inCombat ? shield.arm : shield.back
    if (Transform.get(shield.entity).parent === parent) return false
    Transform.createOrReplace(shield.entity, { parent, position: fit.position, rotation: fit.rotation })
    return true
  }

  function carryShield(inCombat: boolean, urn?: string) {
    if (!shield) return
    const changed = fitShield(shield, inCombat)
    if (inCombat && urn) send('shieldArm', urn)
    if (!inCombat && changed) send('shieldBack')
  }

  let keepShieldOnArm = false
  let holdingDuelBlock = false
  let dashRecoveryVersion = 0
  let relicPickup: { unlock: () => void; remaining: number; phase: 'requested' | 'playing' | 'fallback' } | undefined

  function fitEntryShield(progress: number) {
    if (!shield) return
    const easing = progress * progress * (3 - 2 * progress)
    const outward = Quaternion.fromEulerDegrees(0, -16 * (1 - easing), 0)
    Transform.getMutable(shield.entity).rotation = Quaternion.multiply(outward, equipment[0].rotation)
  }

  function stowShield() {
    if (combat && isLightAttack(combat.clip)) send('lightStop')
    lightCounter.stop()
    combat = undefined
    carryShield(keepShieldOnArm)
  }

  function clearRemoteEffects() {
    for (const remote of remotePlayers.values()) {
      remote.light?.stop()
      remote.attack = undefined
      for (const entities of remote.relics.values()) for (const entity of entities) engine.removeEntity(entity)
      remote.relics.clear()
      remote.shield = undefined
      remote.shieldEmote = undefined
    }
  }

  AvatarEmoteCommand.onChange(engine.PlayerEntity, (event) => {
    if (!event || event.timestamp < latestEvent) return
    latestEvent = event.timestamp
    const state = event.state ?? EmoteState.ES_STARTED
    if (relicPickup && relicPickup.phase !== 'fallback' &&
      event.emoteUrn.toLowerCase().replace(/[^a-z]/g, '').endsWith('buttonfront')) {
      if (state === EmoteState.ES_STARTED) {
        relicPickup.phase = 'playing'
        relicPickup.remaining = 2.5
      } else if (relicPickup.phase === 'playing') {
        if (state === EmoteState.ES_FINISHED) finishRelicPickup()
        else playPickupFallback()
      }
    }
    if (!combat) {
      if (dashing && state === EmoteState.ES_STARTED) carryShield(true, event.emoteUrn)
      return
    }
    if (state === EmoteState.ES_STARTED) {
      if (combat.urn === undefined) {
        combat.urn = event.emoteUrn
        combat.elapsed = 0
        combat.remaining = combat.duration + (combat.next ? 0 : 0.25)
        carryShield(true, event.emoteUrn)
        if (isLightAttack(combat.clip)) lightCounter.start(combat.clip, engine.PlayerEntity, combat.light)
      } else if (event.emoteUrn !== combat.urn && !keepShieldOnArm) {
        stowShield()
      }
    } else if (event.emoteUrn === combat.urn) {
      if (holdingDuelBlock && combat.clip === 'guard_hold' && state === EmoteState.ES_FINISHED) return
      if (combat.next && state === EmoteState.ES_FINISHED) combat.remaining = 0
      else stowShield()
    }
  })

  function updateRemoteShield(avatarId: string, { shield, shieldEmote }: RemoteEquipment) {
    if (!shield || !shieldEmote) return
    const avatar = getPlayer({ userId: avatarId })
    if (!avatar) {
      fitShield(shield, false)
      return
    }
    const events = Array.from(AvatarEmoteCommand.get(avatar.entity))
    const event = events.reduce<(typeof events)[number] | undefined>(
      (latest, event) => !latest || event.timestamp >= latest.timestamp ? event : latest, undefined)
    fitShield(shield, event?.emoteUrn === shieldEmote &&
      (event.state ?? EmoteState.ES_STARTED) === EmoteState.ES_STARTED)
  }

  engine.addSystem((dt) => {
    if (relicPickup) {
      relicPickup.remaining -= dt
      if (relicPickup.remaining <= 0) {
        if (relicPickup.phase === 'requested') playPickupFallback()
        else finishRelicPickup()
      }
    } else grabRelics()
    for (const [avatarId, remote] of remotePlayers) {
      updateRemoteShield(avatarId, remote)
      const { attack, light } = remote
      if (!attack || !light) continue
      attack.elapsed += dt
      if (attack.elapsed >= attack.duration) {
        light.stop()
        remote.attack = undefined
      } else light.update(attack.elapsed, false)
    }
    counterWindow = Math.max(0, counterWindow - dt)
    if (!combat || requestPending || !combat.accepted) return
    combat.elapsed += dt
    combat.remaining -= dt
    if (combat.clip === 'duel_entry') fitEntryShield(Math.min(1, Math.max(0, combat.elapsed - 0.4) / 1.12))
    const player = Transform.getOrNull(engine.PlayerEntity)
    if (!combat.startPosition && player) combat.startPosition = { ...player.position }
    const moved = !keepShieldOnArm && player && combat.startPosition &&
      Vector3.distance(player.position, combat.startPosition) > 0.18
    if (moved) stowShield()
    else if (combat.remaining <= 0) {
      if (combat.next) void playClip(combat.next, Infinity)
      else stowShield()
    }
    else if (isLightAttack(combat.clip)) lightCounter.update(combat.elapsed, !combat.light || !!combat.light.returnCamera)
  })

  function attachRelic(piece: (typeof equipment)[number], avatarId?: string) {
    const arm = engine.addEntity()
    AvatarAttach.create(arm, { anchorPointId: piece.anchor, avatarId })
    const entity = engine.addEntity()
    Transform.create(entity, { parent: arm, position: piece.position, rotation: piece.rotation, scale: piece.wornScale })
    GltfContainer.create(entity, {
      src: `${MODEL_DIRECTORY}/${piece.model}`, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0
    })
    const entities = [entity, arm]
    if (piece !== equipment[0]) {
      if (avatarId === undefined) {
        const glow = engine.addEntity()
        Transform.create(glow, { parent: arm, position: piece.position, rotation: piece.rotation, scale: piece.wornScale })
        GltfContainer.create(glow, { src: `${MODEL_DIRECTORY}/LightBraceletCounter.glb`,
          visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
        VisibilityComponent.create(entity, { visible: true })
        VisibilityComponent.create(glow, { visible: false })
        counterBracelet = { normal: entity, glow }
        entities.push(glow)
      }
      return { entities }
    }
    const back = engine.addEntity()
    AvatarAttach.create(back, { anchorPointId: AvatarAnchorPointType.AAPT_SPINE2, avatarId })
    const mountedShield = { entity, arm, back }
    fitShield(mountedShield, false)
    entities.push(back)
    return { entities, mountedShield }
  }

  function placeRelic(piece: (typeof equipment)[number]) {
    const pickup = engine.addEntity()
    Transform.create(pickup, {
      parent: display, position: piece.displayOffset, rotation: piece.displayRotation
    })
    const src = `${MODEL_DIRECTORY}/${piece.model}`
    GltfContainer.create(pickup, {
      src, visibleMeshesCollisionMask: ColliderLayer.CL_NONE, invisibleMeshesCollisionMask: ColliderLayer.CL_NONE
    })
    displayedRelics.set(piece, pickup)
  }

  function canInteractWithRelics() {
    if (relicPickup) return true
    if (isIntroBusy() || displayedRelics.size !== equipment.length || !canGrabRelics()) return false
    const player = Transform.getOrNull(engine.PlayerEntity)
    if (!player) return false
    const point = Vector3.subtract(sceneToArena(caldera, player.position), RELIC_DISPLAY)
    if (point.y < -0.5 || point.y > PEDESTAL_SIZE.y + 0.35) return false
    const scale = Transform.get(caldera).scale
    const dx = Math.max(0, Math.abs(point.x) - PEDESTAL_SIZE.x / 2) * Math.abs(scale.x)
    const dz = Math.max(0, Math.abs(point.z) - PEDESTAL_SIZE.z / 2) * Math.abs(scale.z)
    return Math.hypot(dx, dz) <= RELIC_PICKUP_DISTANCE
  }

  const pickupSound = engine.addEntity()
  Transform.create(pickupSound)
  AudioSource.create(pickupSound, { audioClipUrl: RELIC_PICKUP_SOUND, playing: false, loop: false, global: true })
  const lightBeamSound = engine.addEntity()
  Transform.create(lightBeamSound)
  AudioSource.create(lightBeamSound, { audioClipUrl: LIGHT_BEAM_SOUND, playing: false, loop: false, global: true })
  const youWinSound = engine.addEntity()
  Transform.create(youWinSound)
  AudioSource.create(youWinSound, { audioClipUrl: YOU_WIN_SOUND, playing: false, loop: false, global: true })
  const dodgeSound = engine.addEntity()
  Transform.create(dodgeSound)
  AudioSource.create(dodgeSound, { audioClipUrl: DODGE_SOUND, playing: false, loop: false, global: true })

  function grabRelics() {
    if (relicPickup || !canInteractWithRelics()) return
    dropHeldStone()
    const pickup = { unlock: lockPlayerMovement(), remaining: 0.65, phase: 'requested' as const }
    relicPickup = pickup
    AudioSource.playSound(pickupSound, RELIC_PICKUP_SOUND)
    void triggerEmote({ predefinedEmote: 'buttonFront' }).catch(() => {
      if (relicPickup === pickup && relicPickup.phase === 'requested') playPickupFallback()
    })
  }

  function playPickupFallback() {
    const pickup = relicPickup
    if (!pickup) return
    pickup.phase = 'fallback'
    pickup.remaining = 2.5
    void triggerSceneEmote({ src: RELIC_PICKUP_FALLBACK, loop: false }).then(({ success }) => {
      if (relicPickup !== pickup) return
      if (success) pickup.remaining = RELIC_PICKUP_FALLBACK_DURATION
      else {
        console.error('[Relics] Pickup emote rejected')
        finishRelicPickup()
      }
    }).catch((error) => {
      if (relicPickup !== pickup) return
      console.error('[Relics] Pickup emote unavailable', error)
      finishRelicPickup()
    })
  }

  function cancelRelicPickup() {
    relicPickup?.unlock()
    relicPickup = undefined
  }

  function finishRelicPickup() {
    // Eligibility is checked when the pickup is reserved, before the jump window can close.
    cancelRelicPickup()
    equipRelics()
    send('shield')
    send('bracelet')
  }

  function equipRelics() {
    for (const pickup of displayedRelics.values()) engine.removeEntity(pickup)
    displayedRelics.clear()
    for (const piece of equipment) {
      if (wornRelics.has(piece)) continue
      const { entities, mountedShield } = attachRelic(piece)
      if (mountedShield) shield = mountedShield
      wornRelics.set(piece, entities)
    }
  }

  for (const piece of equipment) placeRelic(piece)

  const canReset = () => !requestPending && !dashing && !relicPickup
  const hasCombatControls = () => wornRelics.size === equipment.length && !isIntroBusy()
  const canPlay = () => hasCombatControls() && canReset()

  async function dash(side: 'left' | 'right', centerFirst = true) {
    const path = prepareCombatDash(caldera, side)
    if (!path) return
    const previous = combat
    const recoveryVersion = dashRecoveryVersion
    if (previous?.clip === 'idle') {
      console.log('[Esquive] Phase de la posture au clic', (previous.elapsed % (63 / 30)).toFixed(2), 's', side)
    }
    dashing = true
    lightCounter.stop()
    combat = undefined
    carryShield(true)
    try {
      const completed = await performCombatDash(path, async (hopSide) => {
        const { success } = await triggerSceneEmote({
          src: `${EMOTE_DIRECTORY}/combat_dash_${hopSide}_emote.glb`,
          loop: false
        })
        return success
      }, dashHipProbe, () => AudioSource.playSound(dodgeSound, DODGE_SOUND),
      centerFirst && (previous?.clip === 'idle' || previous?.clip === 'guard_hold') ? async () => {
        const { success } = await triggerSceneEmote({
          src: `${EMOTE_DIRECTORY}/combat_dash_entry_emote.glb`,
          loop: false
        })
        return success
      } : undefined)
      if (completed && recoveryVersion === dashRecoveryVersion) await playClip('idle', Infinity)
      else stowShield()
    } catch (error) {
      stowShield()
      console.error('[Combat] Déplacement d’esquive refusé', error)
    } finally {
      dashing = false
    }
  }

  async function playClip(clip: string, duration: number, next?: 'idle' | 'guard_hold', light?: LightAttackOptions) {
    if (combat?.clip === 'duel_entry' && clip !== 'duel_entry') fitEntryShield(1)
    lightCounter.stop()
    if (clip === 'light_counter') counterWindow = 0
    requestPending = true
    const player = Transform.getOrNull(engine.PlayerEntity)
    const nextCombat: NonNullable<typeof combat> = {
      clip, duration, remaining: duration + (next ? 0 : 0.25), elapsed: 0, accepted: false, next, light,
      startPosition: player ? { ...player.position } : undefined
    }
    combat = nextCombat
    try {
      const src = `${EMOTE_DIRECTORY}/combat_${clip}_emote.glb`
      const { success } = await triggerSceneEmote({ src, loop: duration === Infinity })
      if (!success) {
        if (combat === nextCombat) stowShield()
        console.error('[Combat] Emote refusée', src)
      } else if (combat === nextCombat) {
        nextCombat.accepted = true
        if (clip === 'light_cast') AudioSource.playSound(lightBeamSound, LIGHT_BEAM_SOUND)
        if (clip === 'shield_counter') AudioSource.playSound(youWinSound, YOU_WIN_SOUND)
        if (isLightAttack(clip)) {
          carryShield(true)
          lightCounter.start(clip, engine.PlayerEntity, light)
          send(clip)
        } else if (nextCombat.urn === undefined) {
          carryShield(true)
        }
      }
    } catch (error) {
      if (combat === nextCombat) stowShield()
      console.error('[Combat] Impossible de jouer l’emote', error)
    } finally {
      requestPending = false
    }
  }

  function setGuard(raised: boolean) {
    if (!canPlay() || combat?.next) return
    const guarding = combat?.clip === 'guard_hold' || combat?.clip === 'guard_duel'
    if (raised && !guarding) {
      const idlePhase = combat?.clip === 'idle' ? combat.elapsed % (63 / 30) / (63 / 30) : 0
      const variant = Math.floor(idlePhase * 8)
      void playClip(`guard_raise_${variant}`, GUARD_TRANSITION_DURATION, 'guard_hold')
    } else if (!raised && guarding) {
      const clip = combat?.clip === 'guard_duel' ? 'guard_duel_lower' : 'guard_lower'
      void playClip(clip, GUARD_TRANSITION_DURATION, 'idle')
    }
  }

  return {
    equipRelics,
    cancelRelicPickup,
    isPickingUpRelics: () => relicPickup !== undefined,
    canInteractWithRelics,
    playDuelEntry(duration: number) {
      keepShieldOnArm = true
      carryShield(true)
      fitEntryShield(0)
      return playClip('duel_entry', duration, 'idle')
    },
    keepDuelStance() {
      holdingDuelBlock = false
      keepShieldOnArm = true
      if (!canPlay() || combat?.clip === 'idle' || combat?.next === 'idle') return
      if (combat?.clip === 'guard_hold' || combat?.clip === 'guard_duel') setGuard(false)
      else if (!combat?.next) void playClip('idle', Infinity)
    },
    isInDuelStance: () => combat?.clip === 'idle' && combat.accepted,
    holdDuelBlock() {
      holdingDuelBlock = true
      keepShieldOnArm = true
      carryShield(true)
      if (combat?.clip !== 'guard_duel' && canPlay()) void playClip('guard_duel', DUEL_GUARD_DURATION)
    },
    letDuelHitInterruptGuard() {
      if (!holdingDuelBlock) return
      holdingDuelBlock = false
      stowShield()
    },
    duelLightElapsed() {
      return combat?.light && combat.accepted ? combat.elapsed : undefined
    },
    showRemoteAction(cue: EquipmentCue, avatarId: string, emoteUrn?: string) {
      let remote = remotePlayers.get(avatarId)
      if (!remote) {
        remote = { relics: new Map() }
        remotePlayers.set(avatarId, remote)
      }
      if (cue === 'shield' || cue === 'bracelet') {
        const piece = equipment[cue === 'shield' ? 0 : 1]
        if (remote.relics.has(piece)) return
        const { entities, mountedShield } = attachRelic(piece, avatarId)
        remote.relics.set(piece, entities)
        if (mountedShield) remote.shield = mountedShield
      } else if (cue === 'shieldArm' && emoteUrn) {
        remote.shieldEmote = emoteUrn
      } else if (cue === 'shieldBack' || cue === 'shieldArm') {
        remote.shieldEmote = undefined
        if (remote.shield) fitShield(remote.shield, false)
      } else {
        remote.light?.stop()
        remote.attack = undefined
        if (cue === 'lightStop') return
        const avatar = getPlayer({ userId: avatarId })
        if (!avatar) return
        remote.light ??= createPlayerLightCounter()
        remote.light.start(cue, avatar.entity)
        remote.attack = { elapsed: 0, duration: cue === 'light_cast' ? LIGHT_CAST_DURATION : LIGHT_COUNTER_DURATION }
      }
    },
    canReset,
    clearRemoteEffects,
    shieldEntity: () => shield?.entity,
    revealFarewellRelics(strength: number) {
      if (strength <= 0) return
      for (const entity of [shield?.entity, counterBracelet?.normal]) {
        if (entity === undefined) continue
        GltfNodeModifiers.createOrReplace(entity, { modifiers: [{
          path: '', material: { material: { $case: 'pbr', pbr: {
            albedoColor: Color4.lerp(Color4.create(0.42, 0.4, 0.38, 1), Color4.White(), strength),
            emissiveColor: Color3.White(), emissiveIntensity: 2.5 * strength, roughness: 0.95, metallic: 0
          } } }
        }] })
      }
    },
    glowEscapeRelics(strength: number) {
      const active = strength > 0
      if (counterBracelet && VisibilityComponent.get(counterBracelet.glow).visible !== active) {
        VisibilityComponent.getMutable(counterBracelet.glow).visible = active
        VisibilityComponent.getMutable(counterBracelet.normal).visible = !active
      }
      if (!shield) return
      if (active && shield.escapeRim === undefined) {
        const rim = engine.addEntity()
        shield.escapeRim = rim
        Transform.create(rim, { parent: shield.entity })
        GltfContainer.create(rim, { src: `${MODEL_DIRECTORY}/ShieldCounterRim.glb`,
          visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
        wornRelics.get(equipment[0])?.push(rim)
      }
      if (shield.escapeRim !== undefined) {
        const visibility = VisibilityComponent.getOrNull(shield.escapeRim)
        if (visibility?.visible !== active) VisibilityComponent.createOrReplace(shield.escapeRim, { visible: active })
      }
      const light = LightSource.getMutableOrNull(shield.entity)
      if (light) {
        light.active = active
        light.intensity = strength * 7800
      } else if (active) {
        LightSource.create(shield.entity, { type: LightSource.Type.Point({}), color: Color3.White(),
          active: true, intensity: strength * 7800, range: 4.8, shadow: false })
      }
    },
    setCounterBraceletGlow(active: boolean) {
      if (!counterBracelet || VisibilityComponent.get(counterBracelet.glow).visible === active) return
      VisibilityComponent.getMutable(counterBracelet.glow).visible = active
      VisibilityComponent.getMutable(counterBracelet.normal).visible = !active
    },
    freezeDuelBlock() {
      holdingDuelBlock = true
      keepShieldOnArm = true
      carryShield(true)
      return playClip('counter_hold', Infinity)
    },
    playCounterPush: (duration: number) => playClip('counter_push', duration),
    playShieldCounter: () => playClip('shield_counter', SHIELD_COUNTER_DURATION - 0.08, 'idle'),
    playDuelDodge(side: 'left' | 'right') {
      if (canPlay()) void dash(side, false)
    },
    playEscapePunch() {
      return triggerSceneEmote({ src: `${EMOTE_DIRECTORY}/combat_light_cast_emote.glb`, loop: false })
        .then(({ success }) => {
          if (success) AudioSource.playSound(youWinSound, YOU_WIN_SOUND)
        })
        .catch(error => console.error('[Escape] Light Punch emote unavailable', error))
    },
    playDuelLight(counter: boolean, strength: number, target: Vector3, returnCamera?: () => Entity | undefined,
      onTakeoff?: () => void) {
      return playClip(counter ? 'light_counter' : 'light_cast',
        counter ? LIGHT_COUNTER_DURATION : LIGHT_CAST_DURATION, 'idle', { strength, target, returnCamera, onTakeoff })
    },
    stopDuelPose(stopAnimation = true) {
      cancelRelicPickup()
      dashRecoveryVersion++
      holdingDuelBlock = false
      keepShieldOnArm = false
      stowShield()
      return stopAnimation ? stopEmote({}).catch(() => {}) : Promise.resolve()
    },
    reset() {
      cancelRelicPickup()
      holdingDuelBlock = false
      keepShieldOnArm = false
      clearRemoteEffects()
      const wasPlayingCombat = combat !== undefined
      lightCounter.stop()
      combat = undefined
      shield = undefined
      counterWindow = 0
      if (wasPlayingCombat) {
        void stopEmote({}).catch((error) => console.error('[Combat] Impossible de stopper l’émote', error))
      }
      for (const [piece, entities] of wornRelics) {
        for (const entity of entities) engine.removeEntity(entity)
        placeRelic(piece)
      }
      wornRelics.clear()
      counterBracelet = undefined
    },
    collected: () => wornRelics.size,
    hasCombatControls,
    isDashing: () => dashing,
    isActionPending: (id: CombatEmote) => id === 'guard'
      ? !!combat?.next || (requestPending && combat?.clip === 'guard_hold')
      : (dashing && (id === 'dash_left' || id === 'dash_right')) || (requestPending && combat?.clip === id),
    isGuarding: () => combat?.clip === 'guard_hold' && combat.accepted,
    isCounterReady: () => counterWindow > 0,
    isAboveGroundFire: () => combat?.clip === 'light_counter' && combat.urn !== undefined &&
      lightCounterHeight(combat.elapsed) > 2,
    tryParryBreath(source: Vector3) {
      const player = Transform.getOrNull(engine.PlayerEntity)
      if (!player || combat?.clip !== 'guard_hold' || !combat.accepted) return false
      const toSource = Vector3.subtract(source, player.position)
      const facing = Vector3.rotate(Vector3.Forward(), player.rotation)
      const incoming = Vector3.normalize(Vector3.create(toSource.x, 0, toSource.z))
      if (Vector3.dot(facing, incoming) < 0.4) return false
      if (combat.elapsed <= 0.45) counterWindow = 2
      return true
    },
    setGuard,
    play(id: CombatEmote) {
      if (!canPlay()) return
      if (id === 'guard') {
        setGuard(combat?.clip !== 'guard_hold')
      } else if (id === 'dash_left' || id === 'dash_right') {
        void dash(id === 'dash_left' ? 'left' : 'right')
      } else {
        void playClip(id, combatEmotes.find((emote) => emote.id === id)!.duration)
      }
    }
  }
}

export type PlayerCombatEquipment = ReturnType<typeof setupPlayerCombatEquipment>
