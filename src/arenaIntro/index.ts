import { HUD_CONFIRM_SECONDS } from '../ui/hudReveal'
import { AudioSource, engine, InputAction, inputSystem,
  LightSource, MainCamera, PointerEventType, Transform, VirtualCamera } from '@dcl/sdk/ecs'
import { isPlayerInputLocked, lockPlayerInput, lockPlayerMovement } from '../player/playerInput'
import type { Entity } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo, stopEmote, triggerEmote, triggerSceneEmote } from '~system/RestrictedActions'
import { ARENA_CENTER_Z, arenaToScene, sceneToArena } from '../arena/arenaSpace'
import { BREATH_FLIGHT, TUNNEL_IMPACT, createIntroScenery } from './scenery'
import { createCorridorVoice } from './corridorVoice'
import { dragonAudio } from '../dragon/dragonAudio'
import { EntityNames } from '../../assets/scene/entity-names'
import { ARRIVAL_DOWNSTROKES, ARRIVAL_DURATION, ARRIVAL_SETTLED, ARRIVAL_TOUCHDOWN, introArrivalOffset } from '../dragon/dragonArrival'
import {
  BREATH_CUE, DRAGON_TARGET, FINAL_ROAR, FINAL_ROAR_RECOVERY_END, FINAL_ROAR_RECOVERY_START, IMPACT_CUE, THREAT_CUE,
  INTRO_FOV, introArrivalShot, introCameraShot, introRelicReturnShot, introRelicShot, introWalkShot
} from './camera'

const BRIDGE_EXIT_Z = -9.2
// Centre of the default SpawnArea2 in scene.json, in scene coordinates.
const REPLAY_SPAWN = Vector3.create(256.55, 0.28, 389.5)
const SPAWN_CAMERA_TARGET = Vector3.create(255.5, 39, 255.47)
const THREAT = 'You will never get out of here'
const THREAT_END = THREAT_CUE + dragonAudio.introThreat.duration
const BREATH_PREPARATION = BREATH_CUE - 0.9
const GRAVEL_CUE = IMPACT_CUE + 0.18
const FADE_OUT = FINAL_ROAR + FINAL_ROAR_RECOVERY_START
const END = FINAL_ROAR + FINAL_ROAR_RECOVERY_END + 0.08
const RELIC_SHOT_DURATION = 4
const RELIC_RETURN_DURATION = 1.25
const ARRIVAL_DELAY = 0.36
const BREATH_REACTION_DURATION = 2.2
const DOOR_EXPLOSION_SOUND = 'assets/Audio/sfx-door-explosion.mp3'
const COLLAPSE_GRAVEL_SOUND = 'assets/Audio/sfx-rocks-gravel-rolling.mp3'
const atDoor = (point: Vector3) => Math.abs(point.x) < 2.25 &&
  point.z >= 2.8 && point.z <= 4.7 && point.y >= 3.1 && point.y < 6.4
const acrossBridge = (point: Vector3) => point.z <= BRIDGE_EXIT_Z &&
  Math.hypot(point.x, point.z - ARENA_CENTER_Z) < 15.3 && point.y >= 3.75 && point.y < 5.1

export function setupArenaIntro(dragon: {
  caldera: Entity
  beginIntro(): boolean
  startIntroLanding(): void
  updateIntroLanding(elapsed: number, door: Vector3, avatar: Vector3, gazeWeight: number, dt: number): void
  playIntroRoar(low: boolean): void
  playAttackSound(volume?: number): void
  playLandingSound(): void
  startAfterBreathLook(): void
  updateAfterBreathLook(avatar: Vector3, dt: number, recovery: number): void
  endIntro(completed: boolean): void
}, debris: { scatterFromExplosion(): void; reset(): void }, equipment: { canReset(): boolean; reset(): void },
setBridgeEmbers: (enabled: boolean) => void, onReplay: () => void, isDuelActive: () => boolean,
setLocalAvatarHidden: (hidden: boolean) => void) {
  const caldera = dragon.caldera
  const camera = engine.addEntity()
  const voice = engine.addEntity()
  const doorExplosion = engine.addEntity()
  const collapseGravel = engine.addEntity()
  const corridorSpot = engine.getEntityOrNullByName(EntityNames.Spotlight_3)
  let corridorSpotWasActive: boolean | undefined
  Transform.create(camera)
  Transform.create(voice, { parent: caldera, position: DRAGON_TARGET })
  Transform.create(doorExplosion)
  Transform.create(collapseGravel)
  AudioSource.create(voice, {
    audioClipUrl: dragonAudio.introThreat.src, playing: false, loop: false, global: true, volume: 1
  })
  AudioSource.create(doorExplosion, {
    audioClipUrl: DOOR_EXPLOSION_SOUND, playing: false, loop: false, global: true
  })
  AudioSource.create(collapseGravel, {
    audioClipUrl: COLLAPSE_GRAVEL_SOUND, playing: false, loop: false, global: true, volume: 0.85
  })
  VirtualCamera.create(camera, { fov: INTRO_FOV, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0.28) } })

  const world = (point: Vector3) => arenaToScene(caldera, point)
  const local = (point: Vector3) => sceneToArena(caldera, point)

  const scenery = createIntroScenery(caldera, world)
  const corridorVoice = createCorridorVoice()
  const hud = { bars: 0, subtitle: '', relicTitle: false, relicConfirming: false, relicConfirmAge: 0, relicsAcknowledged: false, dragonIntroCompleted: false }
  let phase: 'waiting' | 'relics' | 'crossing' | 'arrival' | 'sequence' | 'done' = 'waiting'
  let elapsed = 0
  let relicStart = Vector3.Zero()
  let waitingForSpawn = false
  let unlockInput: (() => void) | undefined
  let playingIntroReaction = false
  let resetting = false
  let groupResetPending = false
  const isPlaying = () => phase === 'relics' || phase === 'arrival' || phase === 'sequence'
  const isBusy = () => resetting || groupResetPending || isPlaying()
  const canReplay = () => !isBusy() && equipment.canReset()

  function view(position: Vector3, target: Vector3) {
    const pose = Transform.getMutable(camera)
    pose.position = position
    pose.rotation = Quaternion.lookRotation(Vector3.subtract(target, position))
  }

  function showShot(shot: ReturnType<typeof introCameraShot> & { fov?: number }) {
    const fov = shot.fov ?? INTRO_FOV
    if (VirtualCamera.get(camera).fov !== fov) VirtualCamera.getMutable(camera).fov = fov
    view(world(shot.position), world(shot.target))
  }

  function restoreNativeIdle() {
    if (typeof stopEmote === 'function') {
      void stopEmote({}).catch((error) => console.error('[Arène] Retour à la pose naturelle impossible', error))
    }
    playingIntroReaction = false
  }

  function releaseView() {
    setLocalAvatarHidden(false)
    if (MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity === camera) {
      MainCamera.createOrReplace(engine.CameraEntity, {})
    }
    if (playingIntroReaction) restoreNativeIdle()
    unlockInput?.()
    unlockInput = undefined
    hud.bars = 0
    hud.subtitle = ''
    hud.relicTitle = false
    hud.relicConfirming = false
  }

  function captureView(shot: Parameters<typeof showShot>[0], transitionTime: number) {
    if (!unlockInput) {
      unlockInput = phase === 'relics' ? lockPlayerMovement() : lockPlayerInput()
      restoreNativeIdle()
    }
    VirtualCamera.getMutable(camera).defaultTransition = { transitionMode: VirtualCamera.Transition.Time(transitionTime) }
    showShot(shot)
    MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })
  }

  function release(next: 'waiting' | 'done') {
    scenery.breath(1)
    AudioSource.stopSound(voice)
    releaseView()
    phase = next
    hud.dragonIntroCompleted = next === 'done'
    if (next === 'waiting') {
      AudioSource.stopSound(doorExplosion)
      AudioSource.stopSound(collapseGravel)
      hud.relicsAcknowledged = false
      if (corridorSpot !== null && corridorSpotWasActive !== undefined && LightSource.has(corridorSpot)) {
        LightSource.getMutable(corridorSpot).active = corridorSpotWasActive
        corridorSpotWasActive = undefined
      }
      scenery.reset()
      corridorVoice.reset()
    }
    dragon.endIntro(next === 'done')
    setBridgeEmbers(next === 'done')
  }

  function startRelics(point: Vector3) {
    corridorVoice.stop()
    hud.subtitle = ''
    phase = 'relics'
    relicStart = point
    elapsed = 0
    setLocalAvatarHidden(true)
    captureView(introRelicShot(point, 0), 0)
  }

  function continueRelics() {
    if (phase !== 'relics' || !hud.relicTitle || hud.relicConfirming) return
    hud.relicConfirmAge = 0
    hud.relicConfirming = true
  }

  function startArrival(point: Vector3) {
    if (!dragon.beginIntro()) return false
    if (corridorSpot !== null && LightSource.has(corridorSpot)) {
      const light = LightSource.getMutable(corridorSpot)
      corridorSpotWasActive = light.active ?? true
      light.active = false
    }
    phase = 'arrival'
    elapsed = 0
    captureView(introWalkShot(point, 0), 0.28)
    return true
  }

  engine.addSystem((dt) => {
    if (groupResetPending && equipment.canReset()) {
      groupResetPending = false
      void replay('group')
      return
    }
    if (phase === 'done' || resetting || isDuelActive()) return
    const player = Transform.getOrNull(engine.PlayerEntity)
    if (!player) return
    if (phase === 'waiting' || phase === 'crossing') {
      const point = local(player.position)
      if (waitingForSpawn) {
        if (point.z > 12) waitingForSpawn = false
        return
      }
      if (phase === 'waiting') hud.subtitle = corridorVoice.update(point, dt)
      if (isPlayerInputLocked() || MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity) return
      if (phase === 'waiting') {
        if (!atDoor(point)) return
        startRelics(point)
        return
      }
      if (acrossBridge(point)) startArrival(point)
      return
    }

    const previous = elapsed
    elapsed += dt
    hud.bars = Math.min(1, hud.bars + dt / 0.42)
    const crosses = (time: number) => previous < time && elapsed >= time
    const smoothGaze = (progress: number) => {
      const t = Math.min(1, Math.max(0, progress))
      return t * t * (3 - 2 * t)
    }
    if (phase === 'relics') {
      if (previous < RELIC_SHOT_DURATION) {
        showShot(introRelicShot(relicStart, elapsed / RELIC_SHOT_DURATION))
        if (elapsed >= RELIC_SHOT_DURATION) {
          elapsed = RELIC_SHOT_DURATION
          hud.relicTitle = true
        }
        return
      }
      if (hud.relicTitle) {
        if (hud.relicConfirming) {
          hud.relicConfirmAge += dt
          if (hud.relicConfirmAge >= HUD_CONFIRM_SECONDS) {
            hud.relicTitle = hud.relicConfirming = false
            hud.relicsAcknowledged = true
            elapsed = RELIC_SHOT_DURATION
          }
        } else {
          elapsed = RELIC_SHOT_DURATION
          if (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)) continueRelics()
        }
        return
      }
      showShot(introRelicReturnShot(relicStart, (elapsed - RELIC_SHOT_DURATION) / RELIC_RETURN_DURATION))
      if (elapsed >= RELIC_SHOT_DURATION + RELIC_RETURN_DURATION) {
        phase = 'crossing'
        elapsed = 0
        const finalShot = introRelicReturnShot(relicStart, 1)
        void movePlayerTo({ newRelativePosition: { ...player.position }, cameraTarget: world(finalShot.target) })
          .catch(error => console.error('[Arena] Relic camera handoff failed', error))
          .finally(() => { if (phase === 'crossing') releaseView() })
      }
      return
    }
    if (phase === 'arrival') {
      const arrival = Math.max(0, elapsed - ARRIVAL_DELAY)
      if (crosses(ARRIVAL_DELAY)) dragon.startIntroLanding()
      if (elapsed >= ARRIVAL_DELAY) {
        dragon.updateIntroLanding(arrival, TUNNEL_IMPACT, local(player.position),
          smoothGaze((arrival - ARRIVAL_SETTLED) / (ARRIVAL_DURATION - ARRIVAL_SETTLED - THREAT_CUE)), dt)
        const light = Math.min(1, arrival / 0.65, Math.max(0, (ARRIVAL_SETTLED - arrival) / 0.85))
        scenery.lightArrival(introArrivalOffset(arrival), light)
      }
      for (const [index, stroke] of ARRIVAL_DOWNSTROKES.entries()) {
        if (crosses(ARRIVAL_DELAY + stroke)) scenery.wingDust(index)
      }
      if (crosses(ARRIVAL_DELAY + ARRIVAL_TOUCHDOWN)) {
        scenery.landingImpact()
        dragon.playLandingSound()
      }
      if (crosses(ARRIVAL_DELAY + ARRIVAL_TOUCHDOWN + 0.2)) scenery.startEmberFallout()
      if (crosses(ARRIVAL_DELAY + ARRIVAL_TOUCHDOWN + 2)) scenery.stopGeyserEmission()
      showShot(introArrivalShot(local(player.position), arrival))
      if (arrival >= ARRIVAL_DURATION - THREAT_CUE) {
        phase = 'sequence'
        elapsed = Math.min(THREAT_CUE - Number.EPSILON, arrival - (ARRIVAL_DURATION - THREAT_CUE))
      }
      return
    }
    if (previous < BREATH_PREPARATION) {
      dragon.updateIntroLanding(ARRIVAL_DURATION, TUNNEL_IMPACT, local(player.position),
        smoothGaze((BREATH_PREPARATION - elapsed) / (BREATH_PREPARATION - THREAT_END)), dt)
    }
    hud.subtitle = elapsed >= THREAT_CUE && elapsed < THREAT_END ? THREAT : ''
    if (crosses(THREAT_CUE)) {
      AudioSource.playSound(voice, dragonAudio.introThreat.src)
    }
    if (crosses(BREATH_PREPARATION)) {
      dragon.playIntroRoar(true)
      dragon.playAttackSound(0.25)
    }
    if (crosses(BREATH_CUE)) {
      playingIntroReaction = true
      void triggerSceneEmote({ src: 'assets/animations/arena_breath_reaction_emote.glb', loop: false })
        .then(({ success }) => { if (!success && playingIntroReaction) return triggerEmote({ predefinedEmote: 'getHit' }) })
        .catch((error) => console.error('[Arène] Emote de réaction indisponible', error))
    }
    if (crosses(BREATH_CUE + BREATH_REACTION_DURATION)) restoreNativeIdle()
    if (elapsed >= BREATH_CUE && elapsed < IMPACT_CUE) scenery.breath((elapsed - BREATH_CUE) / BREATH_FLIGHT)
    if (crosses(IMPACT_CUE)) {
      AudioSource.playSound(doorExplosion, DOOR_EXPLOSION_SOUND)
      scenery.collapse()
      debris.scatterFromExplosion()
    }
    if (crosses(GRAVEL_CUE)) AudioSource.playSound(collapseGravel, COLLAPSE_GRAVEL_SOUND)
    // Let the tail of the jet keep flowing into the tunnel as the camera catches up.
    if (elapsed >= IMPACT_CUE && elapsed < BREATH_CUE + 1.28) {
      scenery.breath(0.86 + 0.135 * (elapsed - IMPACT_CUE) / (1.28 - BREATH_FLIGHT))
    }
    if (crosses(BREATH_CUE + 1.28)) {
      scenery.breath(1)
      dragon.startAfterBreathLook()
    }
    const recovery = Math.max(0, Math.min(1, (elapsed - FADE_OUT) / (FINAL_ROAR_RECOVERY_END - FINAL_ROAR_RECOVERY_START)))
    if (previous >= BREATH_CUE + 1.28) {
      dragon.updateAfterBreathLook(local(player.position), dt, recovery)
    }
    if (elapsed >= IMPACT_CUE && elapsed < FINAL_ROAR + 0.65) scenery.updateCollapse(elapsed - IMPACT_CUE)
    showShot(introCameraShot(elapsed, local(player.position)))
    if (crosses(FINAL_ROAR)) dragon.playIntroRoar(false)
    if (crosses(FADE_OUT)) {
      VirtualCamera.getMutable(camera).defaultTransition = { transitionMode: VirtualCamera.Transition.Time(0.82) }
    }
    if (elapsed >= FADE_OUT) hud.bars = Math.max(0, (END - elapsed) / (END - FADE_OUT))
    if (elapsed >= END) release('done')
  })

  async function replay(mode: 'local' | 'defeat' | 'group' = 'local') {
    if (resetting || (mode === 'local' && (isPlaying() || groupResetPending)) ||
      (mode === 'defeat' && !isDuelActive()) || (mode === 'group' && isDuelActive())) return false
    if (!equipment.canReset()) {
      groupResetPending = mode === 'group'
      return false
    }
    resetting = true
    try {
      const { success } = await movePlayerTo({
        newRelativePosition: REPLAY_SPAWN,
        cameraTarget: SPAWN_CAMERA_TARGET
      })
      if (!success) {
        console.error('[Arène] Retour au spawn refusé')
        return false
      }
      // Release cinematic owners before removing the entities they drive.
      onReplay()
      debris.reset()
      equipment.reset()
      groupResetPending = false
      elapsed = 0
      // Instant moves are queued. Ignore the old arena position until the player has left it.
      waitingForSpawn = true
      release('waiting')
      return true
    } catch (error) {
      console.error('[Arène] Retour au spawn impossible', error)
      return false
    } finally {
      resetting = false
    }
  }

  return {
    hud, isPlaying, isBusy, canReplay, replay, continueRelics,
    openEscapeDoor: scenery.openEscapeDoor, sealEscapeDoor: scenery.sealEscapeDoor,
    animateEscapeCollapse: scenery.animateEscapeCollapse,
    brightenEscapeDoor: scenery.brightenEscapeDoor, playEscapeGeyser: scenery.playEscapeGeyser,
    startEscapeEmberFallout: scenery.startEscapeEmberFallout, stopEscapeEmberFallout: scenery.stopEmberFallout,
    prepareEscapeTest() { scenery.collapse(); scenery.updateCollapse(12) },
    hasPassedCorridorThreat: corridorVoice.hasPassedThreat,
    isDragonIntroPlaying: () => phase === 'arrival' || phase === 'sequence',
    hasPresentedRelics: () => phase !== 'waiting' && phase !== 'relics',
    hasFinished: () => phase === 'done'
  }
}

export type ArenaIntro = ReturnType<typeof setupArenaIntro>
