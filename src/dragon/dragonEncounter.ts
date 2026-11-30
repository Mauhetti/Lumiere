import { Animator, AudioSource, engine, GltfContainer, GltfContainerLoadingState, LoadingState, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { EntityNames } from '../../assets/scene/entity-names'
import { createDragonModel, REST_PIVOT } from './dragonAim'
import { dragonAudio } from './dragonAudio'
import { createDragonBreath } from './dragonBreath'
import { createDragonColliders } from './dragonColliders'
import { createDragonJump, JUMP_CLIP, JUMP_DURATION } from './dragonJump'
import { advanceJumpTime, GROUND_PHASE_SPEED, JUMP_OUTBOUND_SPEED, JUMP_TAKEOFF, LANDING_TIME, relicWindowOpenAt, RETURN_TAKEOFF } from './jumpTiming'
import { createDragonLighting } from './dragonLighting'
import { TOUCHDOWN_TIME } from './dragonFlight'
import { createFlightLandingDust } from './flightLandingDust'
import { dragonEyeAngles, getDragonLookTarget } from './dragonLook'
import { createDragonStoneDefense, STONE_BREATH_ROAR_SPEED, STONE_VOLLEY_CLIP, STONE_VOLLEY_SPEED } from './dragonStoneDefense'
import { arenaToScene, sceneToArena } from '../arena/arenaSpace'
import { demoTargetEntity, setDemoAttackTarget } from '../demoMultiplayer'
import { createDragonRelicSweep, RELIC_SWEEP_BREATH_END, RELIC_SWEEP_CLIP, RELIC_SWEEP_DURATION, RELIC_SWEEP_SPEED } from './dragonRelicSweep'
import {
  ARRIVAL_CLIP, ARRIVAL_SETTLED, INTRO_FINAL_ROAR_SPEED, introArrivalOffset, introArrivalRotation
} from './dragonArrival'

const IDLE_CLIP = 'Dragon_Idle'
const ATTACK_CLIP = 'Dragon_Attaque_Vol'
const ROAR_CLIP = 'Dragon_Cri'
const LOW_ROAR_CLIP = 'Dragon_Cri_Bas'
const INTRO_ROAR_CLIP = `${ARRIVAL_CLIP}_Preparation_Souffle`
const INTRO_AFTER_BREATH_CLIP = `${ARRIVAL_CLIP}_Apres_Souffle`
const INTRO_FINAL_ROAR_CLIP = `${ARRIVAL_CLIP}_Cri_Final`
const INTRO_FINAL_ROAR_BLEND = 0.42
const INTRO_GROUNDED_CLIP = `${ARRIVAL_CLIP}_Au_Sol`
const INTRO_LOOK_SUFFIXES = ['LookLeft', 'LookRight', 'LookUp', 'LookDown'] as const
const INTRO_LOOK_CLIPS = [INTRO_GROUNDED_CLIP, INTRO_AFTER_BREATH_CLIP]
  .flatMap(clip => INTRO_LOOK_SUFFIXES.map(suffix => `${clip}_${suffix}`))
const ROAR_DURATION = 2.2
const CENTRE_CLIP = 'Dragon_Idle_Centre'
const LEFT_CLIP = 'Dragon_Idle_Gauche'
const RIGHT_CLIP = 'Dragon_Idle_Droite'
const LOOK_CLIPS = [CENTRE_CLIP, LEFT_CLIP, RIGHT_CLIP]
const IDLE_CLIPS = [IDLE_CLIP, ...LOOK_CLIPS]
const STEEP_LOOK_CLIPS = LOOK_CLIPS.map((clip) => `${clip}_Bas`)
const LOW_ROAR_GAZE_CLIPS = [...LOOK_CLIPS, ...STEEP_LOOK_CLIPS]
  .map((clip) => clip.replace('Dragon_Idle_', `${LOW_ROAR_CLIP}_Regard_`))
const LOW_ROAR_GAZE_OVERLAY = LOW_ROAR_GAZE_CLIPS[0]
const IDLE_BLEND_CLIPS = [...IDLE_CLIPS, ...STEEP_LOOK_CLIPS]
const OPEN_JAW_CLIPS = IDLE_BLEND_CLIPS.map((clip) => `${clip}_Gueule_Ouverte`)
const CHARGE_WING_CLIPS = IDLE_BLEND_CLIPS.map((clip) => `${clip}_Ailes_Charge`)
const LOW_ROAR_LOOK_BLEND = 0.72
const LOW_ROAR_FADE_IN = 0.24
const VOLLEY_MOUTH_POSITIONS = [
  Vector3.create(0, 15.378, -30.162),
  Vector3.create(0, 15.366, -30.145),
  Vector3.create(0, 15.353, -30.126)
]
const HIT_REACTION_SPEED = 0.8
const HIT_REACTION_DURATION = 0.65 / HIT_REACTION_SPEED
const HIT_REACTION_BLEND_IN = 0.13
const HIT_REACTION_BLEND_OUT = 0.26
const hitReaction = (idle: string) => `${idle}_Touche`
// A step reaches about 95% of its target in 0.3 seconds.
const LOOK_RESPONSE = 10
const INTERESTING_JAW = [0, 1, 0.49, 0.89, 0.35, 0.46, 0.38, 0]
// Jaw angles from the original taunt, sampled at 20 Hz from 0.45 seconds.
const STONE_TAUNT_JAW = [0, 5.2, 15.8, 20, 18.7, 12.2, 14, 20, 20, 18.8, 18.4, 19.6, 19.1,
  15.6, 11.3, 11.9, 13.1, 12.4, 9.7, 7.4, 4.8, 0]
// The corrected GLB has attack keyframes from 0 to 14 seconds.
const ATTACK_DURATION = 14
const FIRE_SWEEP_SOUND = 'assets/Audio/sfx-fire-sweep.mp3'
const STONE_IMPACT_SOUND = 'assets/Audio/sfx-player-hit.mp3'
const DRAGON_MAX_HEALTH = 100
const ORIGINAL_CALDERA = 'assets/Models/Caldeira_fendue_32x32/Caldeira_fendue_32x32.glb'
const CALDERA_DECOR = 'assets/Models/Caldeira_fendue_32x32/Caldeira_Decor.glb'

export function setupDragonEncounter(player: {
  takeDamage(damage: number, playDizzy?: boolean, fire?: boolean): boolean
  ignite(): void
  tryParry(source: Vector3): boolean
  isAboveGroundFire(): boolean
  isHoldingStone(): boolean
  isRoutineEnabled(): boolean
  isDuelActive(): boolean
  isTutorialPaused(): boolean
  onRelicSweep(): void
  onJumpLanding(): void
  onJumpLandingHit(direct: boolean): void
  isClaimingRelics(): boolean
}) {
  const caldera = engine.getEntityOrNullByName(EntityNames.Caldeira_fendue_32x32_glb)
  if (caldera === null) throw new Error('Entité de la caldeira introuvable')

  // Creator Hub can restore the combined model when saving an older scene snapshot.
  if (GltfContainer.getOrNull(caldera)?.src === ORIGINAL_CALDERA) {
    GltfContainer.getMutable(caldera).src = CALDERA_DECOR
    Animator.deleteFrom(caldera)
  }

  let automaticAttack = false
  const attackTarget = () => automaticAttack ? engine.PlayerEntity : demoTargetEntity()
  const dragonModel = createDragonModel(caldera, attackTarget)
  const dragon = dragonModel.entity
  const roarAudio = engine.addEntity()
  const hitAudio = engine.addEntity()
  const stoneImpactAudio = engine.addEntity()
  const sweepAudio = engine.addEntity()
  const attackAudio = engine.addEntity()
  const landingAudio = engine.addEntity()
  const lowRoarAudio = engine.addEntity()
  const introRoarAudio = engine.addEntity()
  Transform.create(attackAudio)
  Transform.create(landingAudio)
  Transform.create(lowRoarAudio)
  Transform.create(introRoarAudio)
  Transform.create(stoneImpactAudio)
  Transform.create(sweepAudio)
  AudioSource.create(stoneImpactAudio, { audioClipUrl: STONE_IMPACT_SOUND, playing: false, loop: false, global: true, volume: 0.7 })
  AudioSource.create(sweepAudio, { audioClipUrl: FIRE_SWEEP_SOUND, playing: false, loop: false, global: true })
  AudioSource.create(attackAudio, { audioClipUrl: dragonAudio.attack, playing: false, loop: false, global: true })
  AudioSource.create(landingAudio, { audioClipUrl: dragonAudio.landing, playing: false, loop: false, global: true })
  AudioSource.create(lowRoarAudio, { audioClipUrl: dragonAudio.lowGrowl, playing: false, loop: false, global: true })
  AudioSource.create(introRoarAudio, { audioClipUrl: dragonAudio.introRoar, playing: false, loop: false, global: true })
  const playAttackSound = (volume = 1) => {
    AudioSource.playSound(attackAudio, dragonAudio.attack)
    AudioSource.getMutable(attackAudio).volume = volume
  }
  const playLandingSound = () => AudioSource.playSound(landingAudio, dragonAudio.landing)
  Transform.create(roarAudio, { parent: dragon, position: Vector3.create(0, 15.6, -30.1) })
  Transform.create(hitAudio, { parent: roarAudio })
  AudioSource.create(roarAudio, { audioClipUrl: dragonAudio.growl, playing: false, loop: false, global: false })
  AudioSource.create(hitAudio, { audioClipUrl: dragonAudio.stoneHit, playing: false, loop: false, global: false })
  const lighting = createDragonLighting(caldera)
  const landingDust = createFlightLandingDust(caldera)
  const colliders = createDragonColliders(dragon)
  const applyAttackDamage = (damage: number, fire = true) =>
    (!automaticAttack || player.isRoutineEnabled()) && player.takeDamage(damage, true, fire)
  const breath = createDragonBreath(caldera, dragon,
    (damage) => !player.isAboveGroundFire() && applyAttackDamage(damage), colliders.nearestSurface, player.tryParry, attackTarget)
  const jump = createDragonJump(caldera, dragon, damage => applyAttackDamage(damage, false), colliders.nearestSurface, attackTarget,
    () => { playLandingSound(); player.onJumpLanding() }, player.onJumpLandingHit)
  const healthBar = { current: DRAGON_MAX_HEALTH, max: DRAGON_MAX_HEALTH }
  const relicSweep = createDragonRelicSweep(caldera, player.ignite)
  const stoneDefense = createDragonStoneDefense((damage, origin) => {
    if (!player.tryParry(origin)) player.takeDamage(damage)
  }, colliders.nearestSurface, damage => player.isRoutineEnabled() && !player.isAboveGroundFire() && player.takeDamage(damage), playAttackSound)
  let breathHeading = 0
  let appliedBreathHeading = 0
  let breathTurnApplied = false

  function resetStoneDefense() {
    stoneDefense.reset()
    if (breathTurnApplied) dragonModel.reset()
    breathTurnApplied = false
    breathHeading = 0
    appliedBreathHeading = 0
  }

  const turnForStoneBreath = (dt: number, weight: number) => {
    const target = stoneDefense.isWarningVolley() ? undefined : stoneDefense.roarTarget()
    if (target) {
      const offset = Vector3.subtract(sceneToArena(caldera, target), REST_PIVOT)
      const heading = Math.atan2(offset.x, offset.z)
      const delta = Math.atan2(Math.sin(heading - breathHeading), Math.cos(heading - breathHeading))
      breathHeading += delta * -Math.expm1(-10 * dt)
      appliedBreathHeading = breathHeading * weight
    } else {
      if (!breathTurnApplied) return
      appliedBreathHeading *= Math.exp(-12 * dt)
      if (Math.abs(appliedBreathHeading) < 0.001) {
        dragonModel.reset()
        breathTurnApplied = false
        appliedBreathHeading = breathHeading = 0
        return
      }
    }
    const rotation = Quaternion.fromEulerDegrees(0, appliedBreathHeading * 180 / Math.PI, 0)
    const pose = Transform.getMutable(dragon)
    pose.rotation = rotation
    pose.position = Vector3.subtract(REST_PIVOT, Vector3.rotate(REST_PIVOT, rotation))
    breathTurnApplied = true
  }

  const stoneRoarMouth = (volleyIndex?: number) => {
    const pose = Transform.get(dragon)
    // Gueule sampled at 1.1 s, the widest opening of Dragon_Cri_Bas.
    const mouth = volleyIndex === undefined ? Vector3.create(0, 13.844, -29.016) : VOLLEY_MOUTH_POSITIONS[volleyIndex]
    return arenaToScene(caldera, Vector3.add(pose.position,
      Vector3.rotate(mouth, pose.rotation)))
  }

  Animator.createOrReplace(dragon, {
    states: [
      { clip: IDLE_CLIP, playing: true, loop: true, speed: 1, weight: 1, shouldReset: true },
      { clip: ATTACK_CLIP, playing: false, loop: false, speed: 1, weight: 1, shouldReset: true },
      ...[...LOOK_CLIPS, ...STEEP_LOOK_CLIPS, ...OPEN_JAW_CLIPS, ...CHARGE_WING_CLIPS].map((clip) =>
        ({ clip, playing: false, loop: true, speed: 1, weight: 0, shouldReset: false })),
      ...[JUMP_CLIP, ROAR_CLIP, LOW_ROAR_CLIP, STONE_VOLLEY_CLIP, INTRO_ROAR_CLIP,
        INTRO_AFTER_BREATH_CLIP, INTRO_FINAL_ROAR_CLIP, ARRIVAL_CLIP, INTRO_GROUNDED_CLIP, RELIC_SWEEP_CLIP,
        ...INTRO_LOOK_CLIPS, ...LOW_ROAR_GAZE_CLIPS, ...IDLE_CLIPS.map(hitReaction)].map(
        (clip) => ({ clip, playing: false, loop: false, speed: 1, weight: 1, shouldReset: true })
      )
    ]
  })

  let attackRequested: typeof ATTACK_CLIP | typeof JUMP_CLIP | null = null
  let attackElapsed: number | null = null
  let activeClip = IDLE_CLIP
  let reactionRequested = false
  let reactionRemaining = 0
  let reactionClip = hitReaction(IDLE_CLIP)
  let hasRoared = false
  let roarRemaining = 0
  let idleRoarWait = 12
  let routineRoar = false
  let lowRoaring = false
  let heldStoneLastFrame = false
  let stonePickupPending = false
  let firstVolleyStarted = false
  let pillarCamping = false
  let campingVoiceAge = Infinity
  let campingJaw = 0
  let tauntJaw = 0
  let sweepElapsed: number | undefined
  let attackAfterSweep = false
  let centerFlight = false
  let gaze = 0
  let gazePitch = 0
  let trackingWeight = 0
  let lastLookTarget: ReturnType<typeof getDragonLookTarget> = null
  let idleBlendPlaying = false
  let idleResetPending = false
  let previousOverlay = RELIC_SWEEP_CLIP
  let previousOverlayWeight = 0
  let previousJawWeight = 0
  let previousWingWeight = 0
  let introActive = false
  let introLookClip = ARRIVAL_CLIP
  let introLookYaw = 0
  let introLookPitch = 0
  let introRoarBlendAge: number | undefined

  function applyIntroLook(reset = false, strength = 1) {
    if (introLookClip === ARRIVAL_CLIP) return
    const weights = [Math.max(0, -introLookYaw), Math.max(0, introLookYaw),
      Math.max(0, -introLookPitch), Math.max(0, introLookPitch)]
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    const clips = [introLookClip, ...INTRO_LOOK_SUFFIXES.map(suffix => `${introLookClip}_${suffix}`)]
    const blend = [Math.max(0, 1 - total), ...weights.map(weight => weight / Math.max(1, total))]
    const { states } = Animator.getMutable(dragon)
    for (const [index, clip] of clips.entries()) {
      const state = states.find(state => state.clip === clip)!
      state.shouldReset = reset
      // Keep each variant advancing even while the player's direction gives it zero influence.
      state.weight = (blend[index] * 0.9995 + 0.0001) * strength
    }
  }

  function playIntroLook(clip: string) {
    introLookClip = clip
    Animator.playSingleAnimation(dragon, clip, true)
    for (const suffix of INTRO_LOOK_SUFFIXES) {
      const variant = Animator.getClip(dragon, `${clip}_${suffix}`)
      variant.playing = variant.shouldReset = true
    }
    applyIntroLook(true)
  }

  function trackIntroLook(avatar: Vector3, weight: number, dt: number, strength = 1) {
    const look = dragonEyeAngles(avatar)
    const response = -Math.expm1(-9 * dt)
    introLookYaw += (Math.max(-1, Math.min(1, look.yaw / 36)) * weight - introLookYaw) * response
    introLookPitch += (Math.max(-0.65, Math.min(0.85, (look.pitch - 27) / 20)) * weight - introLookPitch) * response
    applyIntroLook(false, strength)
  }
  let introPending = true
  VisibilityComponent.create(dragon, { visible: false, propagateToChildren: true })
  Transform.getMutable(dragon).position = introArrivalOffset(0)
  const isLoaded = () => [caldera, dragon].every(
    (entity) => GltfContainerLoadingState.getOrNull(entity)?.currentState === LoadingState.FINISHED
  )
  const isAttacking = () => attackAfterSweep || attackRequested !== null || attackElapsed !== null
  const isJumping = () => attackRequested === JUMP_CLIP || activeClip === JUMP_CLIP
  const isPreparingJump = () => attackRequested === JUMP_CLIP ||
    (activeClip === JUMP_CLIP && attackElapsed !== null && attackElapsed < JUMP_TAKEOFF)

  const updateIdle = (dt: number, overlayWeight = 0, overlay = RELIC_SWEEP_CLIP) => {
    const target = lastLookTarget
    const easing = -Math.expm1(-LOOK_RESPONSE * dt)
    const approach = (current: number, goal: number) =>
      Math.abs(goal - current) < 0.001 ? goal : current + (goal - current) * easing
    const yaw = approach(gaze, target?.yaw ?? 0)
    const pitch = approach(gazePitch, target?.pitch ?? 0)
    const tracking = approach(trackingWeight, target ? 1 : 0)
    const jaw = Math.max(stoneDefense.jawWeight(), campingJaw, tauntJaw)
    const wings = stoneDefense.wingWeight() * (1 - jaw)
    const startIdleBlend = !idleBlendPlaying
    if (startIdleBlend || idleResetPending || yaw !== gaze || pitch !== gazePitch || tracking !== trackingWeight ||
      overlay !== previousOverlay || overlayWeight !== previousOverlayWeight ||
      jaw !== previousJawWeight || wings !== previousWingWeight) {
      const left = Math.max(0, -yaw)
      const right = Math.max(0, yaw)
      const centre = 1 - left - right
      const shallow = tracking * (1 - pitch)
      const steep = tracking * pitch
      const weights = [1 - tracking, centre * shallow, left * shallow, right * shallow,
        centre * steep, left * steep, right * steep]
      const { states } = Animator.getMutable(dragon)
      if (startIdleBlend) {
        for (const state of states) {
          if (state.clip !== overlay) state.playing = state.shouldReset = false
        }
      }
      if (overlay !== previousOverlay) {
        const previousClips = previousOverlay === LOW_ROAR_GAZE_OVERLAY ? LOW_ROAR_GAZE_CLIPS : [previousOverlay]
        for (const clip of previousClips) states.find((state) => state.clip === clip)!.playing = false
      }
      if (overlay === LOW_ROAR_GAZE_OVERLAY) {
        // Start all six pose variants together, then adjust only their blend weights.
        for (const [index, clip] of LOW_ROAR_GAZE_CLIPS.entries()) {
          const state = states.find((state) => state.clip === clip)!
          const direction = [centre, left, right][index % LOOK_CLIPS.length]
          const elevation = index < LOOK_CLIPS.length ? 1 - pitch : pitch
          state.playing = overlayWeight > 0
          state.shouldReset = false
          state.weight = overlayWeight * direction * elevation
        }
      } else {
        const state = states.find((state) => state.clip === overlay)!
        state.playing = overlayWeight > 0
        state.shouldReset = false
        state.weight = overlayWeight
      }
      for (const [index, clip] of IDLE_BLEND_CLIPS.entries()) {
        const state = states.find((state) => state.clip === clip)!
        const open = states.find((state) => state.clip === OPEN_JAW_CLIPS[index])!
        const wing = states.find((state) => state.clip === CHARGE_WING_CLIPS[index])!
        const weight = weights[index] * (1 - overlayWeight)
        state.playing = true
        state.shouldReset = startIdleBlend
        state.weight = weight * (1 - jaw - wings)
        open.playing = true
        open.shouldReset = startIdleBlend
        open.weight = weight * jaw
        wing.playing = true
        wing.shouldReset = startIdleBlend
        wing.weight = weight * wings
      }
      previousOverlay = overlay
      previousOverlayWeight = overlayWeight
      previousJawWeight = jaw
      previousWingWeight = wings
      idleBlendPlaying = true
      idleResetPending = startIdleBlend
      gaze = yaw
      gazePitch = pitch
      trackingWeight = tracking
    }
    activeClip = tracking < 0.5 ? IDLE_CLIP : yaw < -0.5 ? LEFT_CLIP : yaw > 0.5 ? RIGHT_CLIP : CENTRE_CLIP
    return activeClip
  }

  const canAttack = () => !player.isDuelActive() && !introPending && !introActive && isLoaded() && healthBar.current > 0 &&
    !player.isTutorialPaused() && !isAttacking() && sweepElapsed === undefined
  const canRoar = () => canAttack() && roarRemaining === 0 && reactionRemaining === 0 &&
    campingVoiceAge >= dragonAudio.interesting.duration
  const canStartRoutine = () => canRoar() && !stoneDefense.isBusy()

  function startRelicSweep(followWithAttack: boolean, automatic = false, overCenter = false) {
    automaticAttack = automatic
    centerFlight = overCenter
    resetStoneDefense()
    if (!relicSweep.isBurning()) relicSweep.reset()
    attackAfterSweep = followWithAttack
    sweepElapsed = 0
    roarRemaining = reactionRemaining = 0
    routineRoar = false
    idleBlendPlaying = false
    const clip = Animator.getClip(dragon, RELIC_SWEEP_CLIP)
    clip.weight = 1
    clip.speed = RELIC_SWEEP_SPEED
    Animator.playSingleAnimation(dragon, RELIC_SWEEP_CLIP, true)
    AudioSource.playSound(sweepAudio, FIRE_SWEEP_SOUND)
  }

  const playRoar = (clip: string, automatic = false) => {
    resetStoneDefense()
    hasRoared = true
    roarRemaining = ROAR_DURATION
    routineRoar = automatic
    lowRoaring = clip === LOW_ROAR_CLIP
    if (lowRoaring) AudioSource.playSound(lowRoarAudio, dragonAudio.lowGrowl)
    else AudioSource.playSound(roarAudio, dragonAudio.growl)
    if (lowRoaring) {
      // Keep the current breathing and gaze cycles running under the roar.
      updateIdle(0, 0.001, LOW_ROAR_GAZE_OVERLAY)
      for (const variant of LOW_ROAR_GAZE_CLIPS) Animator.getClip(dragon, variant).shouldReset = true
    } else {
      idleBlendPlaying = false
      activeClip = IDLE_CLIP
      Animator.playSingleAnimation(dragon, clip, true)
    }
    if (!lowRoaring) {
      const state = Animator.getClip(dragon, clip)
      state.speed = 1
      state.shouldReset = true
      state.weight = 1
    }
  }

  function stopRoutine() {
    pillarCamping = false
    if (campingVoiceAge < dragonAudio.interesting.duration) AudioSource.stopSound(roarAudio)
    campingVoiceAge = Infinity
    campingJaw = 0
    const returnToIdle = automaticAttack && (isAttacking() || sweepElapsed !== undefined) ||
      (routineRoar && roarRemaining > 0) || stoneDefense.isBusy() || reactionRemaining > 0
    resetStoneDefense()
    stoneDefense.clearGroundFire()
    stonePickupPending = reactionRequested = false
    if (automaticAttack) {
      if (activeClip === ATTACK_CLIP && attackElapsed !== null) {
        lighting.endAttack()
        landingDust.finish()
      }
      attackRequested = attackElapsed = null
      sweepElapsed = undefined
      attackAfterSweep = false
      jump.reset()
      breath.reset()
      breath.clearFireZones()
      relicSweep.reset()
      dragonModel.reset()
      automaticAttack = false
    }
    if (routineRoar) roarRemaining = 0
    routineRoar = false
    reactionRemaining = 0
    if (returnToIdle && !introPending && !introActive) {
      idleBlendPlaying = false
      updateIdle(0)
    }
  }

  engine.addSystem((dt) => {
    if (introActive || player.isDuelActive() || player.isTutorialPaused()) return
    breath.updateFireZones(dt)
    stoneDefense.updateGroundFire(dt)
    if (introPending) return
    const routineEnabled = player.isRoutineEnabled()
    const hasStone = routineEnabled && !pillarCamping && player.isHoldingStone()
    if (hasStone && !heldStoneLastFrame) stonePickupPending = true
    if (!hasStone) stonePickupPending = false
    heldStoneLastFrame = hasStone
    const visibleTarget = getDragonLookTarget(caldera)
    if (visibleTarget) lastLookTarget = visibleTarget
    const canIdleRoar = routineEnabled && !hasStone && !pillarCamping && !!visibleTarget && canStartRoutine() && !reactionRequested
    if (canIdleRoar) idleRoarWait = Math.max(0, idleRoarWait - dt)
    relicSweep.updateBurn(dt)
    if (campingVoiceAge < dragonAudio.interesting.duration) {
      campingVoiceAge += dt
      const frame = Math.min(INTERESTING_JAW.length - 1, campingVoiceAge * 10 + 0.5)
      const next = Math.min(INTERESTING_JAW.length - 1, Math.floor(frame) + 1)
      campingJaw = 0.45 * (INTERESTING_JAW[Math.floor(frame)] * (1 - frame % 1) + INTERESTING_JAW[next] * (frame % 1))
      updateIdle(dt)
      return
    }

    if (sweepElapsed !== undefined) {
      sweepElapsed += dt * RELIC_SWEEP_SPEED
      relicSweep.update(sweepElapsed, attackAfterSweep)
      if (!attackAfterSweep && sweepElapsed >= RELIC_SWEEP_BREATH_END) {
        if (!idleBlendPlaying) {
          // Hold the last breath pose while the already-aimed idle takes over.
          Animator.getClip(dragon, RELIC_SWEEP_CLIP).speed = 0
          if (lastLookTarget) {
            gaze = lastLookTarget.yaw
            gazePitch = lastLookTarget.pitch
            trackingWeight = 1
          }
        }
        const remaining = Math.max(0, (RELIC_SWEEP_DURATION - sweepElapsed) /
          (RELIC_SWEEP_DURATION - RELIC_SWEEP_BREATH_END))
        updateIdle(dt, remaining ** 2 * (3 - 2 * remaining))
      }
      if (sweepElapsed >= RELIC_SWEEP_DURATION) {
        sweepElapsed = undefined
        if (attackAfterSweep) {
          activeClip = IDLE_CLIP
          attackRequested = ATTACK_CLIP
          attackAfterSweep = false
        } else {
          player.onRelicSweep()
        }
      }
      return
    }

    if (attackRequested) {
      resetStoneDefense()
      const clip = attackRequested
      attackRequested = null
      breath.reset()
      if (clip === JUMP_CLIP) {
        jump.reset()
        Animator.getClip(dragon, JUMP_CLIP).speed = 1
      } else {
        lighting.beginAttack()
      }
      Animator.playSingleAnimation(dragon, clip, true)
      activeClip = clip
      playAttackSound()
      idleBlendPlaying = false
      reactionRemaining = 0
      roarRemaining = 0
      gaze = 0
      attackElapsed = 0
      console.log(`[Dragon] ${clip} lancé (0.00 s)`)
      return
    }

    if (attackElapsed === null) {
      if (!isLoaded()) return
      if (roarRemaining > 0) {
        roarRemaining = Math.max(0, roarRemaining - dt)
        stoneDefense.tickPickupRoar(dt)
        if (lowRoaring) {
          const weight = Math.min(1, (ROAR_DURATION - roarRemaining) / LOW_ROAR_FADE_IN,
            roarRemaining / LOW_ROAR_LOOK_BLEND)
          const blend = weight * weight * (3 - 2 * weight)
          updateIdle(dt, blend, LOW_ROAR_GAZE_OVERLAY)
        } else if (roarRemaining === 0) updateIdle(dt)
      } else if (reactionRemaining > 0) {
        reactionRemaining = Math.max(0, reactionRemaining - dt)
        const weight = Math.min(1, (HIT_REACTION_DURATION - reactionRemaining) / HIT_REACTION_BLEND_IN,
          reactionRemaining / HIT_REACTION_BLEND_OUT)
        updateIdle(dt, weight * weight * (3 - 2 * weight), reactionClip)
      } else if (reactionRequested && !stoneDefense.isBusy()) {
        resetStoneDefense()
        reactionRequested = false
        reactionRemaining = HIT_REACTION_DURATION
        reactionClip = hitReaction(activeClip)
        updateIdle(dt, 0.001, reactionClip)
        const reaction = Animator.getClip(dragon, reactionClip)
        reaction.speed = HIT_REACTION_SPEED
        reaction.shouldReset = true
      } else if (stonePickupPending && healthBar.current > 0 && visibleTarget &&
        !stoneDefense.roarTarget() && !stoneDefense.hasChargedShot()) {
        stonePickupPending = false
        const target = Transform.getOrNull(engine.PlayerEntity)?.position
        if (!firstVolleyStarted && target) {
          firstVolleyStarted = true
          hasRoared = true
          stoneDefense.startVolley(target)
          updateIdle(dt, 0.001, STONE_VOLLEY_CLIP)
          const clip = Animator.getClip(dragon, STONE_VOLLEY_CLIP)
          clip.speed = STONE_VOLLEY_SPEED
          clip.shouldReset = true
        } else {
          playRoar(LOW_ROAR_CLIP, true)
          stoneDefense.startAfterPickup()
        }
      } else if (routineEnabled && !hasRoared && healthBar.current > 0 && activeClip === IDLE_CLIP &&
        visibleTarget !== null) {
        playRoar(ROAR_CLIP, true)
      } else if (canIdleRoar && idleRoarWait === 0) {
        idleRoarWait = 12 + Math.random() * 8
        playRoar(LOW_ROAR_CLIP, true)
      } else {
        if (routineEnabled && healthBar.current > 0) {
          // Gueule anchor sampled from the shallow and steep tracking poses.
          const mouth = arenaToScene(caldera, Vector3.create(
            gaze * (0.766 + 0.098 * gazePitch),
            15.59 - 0.39 * gazePitch,
            -30.067 + 0.127 * gazePitch - Math.abs(gaze) * (0.227 + 0.043 * gazePitch)
          ))
          const target = visibleTarget || stoneDefense.roarTarget() || stoneDefense.hasChargedShot()
            ? Transform.getOrNull(engine.PlayerEntity)?.position : undefined
          stoneDefense.update(dt, hasStone, target, mouth,
            () => turnForStoneBreath(dt, stoneDefense.roarWeight()), stoneRoarMouth)
        } else resetStoneDefense()
        const breathRoar = stoneDefense.roarTarget() ? Math.max(0.001, stoneDefense.roarWeight()) : 0
        if (!breathRoar) turnForStoneBreath(dt, 0)
        const isVolley = stoneDefense.isVolley()
        const overlay = isVolley ? STONE_VOLLEY_CLIP : LOW_ROAR_CLIP
        const startBreathRoar = breathRoar > 0 && (previousOverlay !== overlay || previousOverlayWeight === 0)
        updateIdle(dt, breathRoar, breathRoar > 0 ? overlay : RELIC_SWEEP_CLIP)
        if (startBreathRoar) {
          if (!isVolley) AudioSource.playSound(lowRoarAudio, dragonAudio.lowGrowl)
          const clip = Animator.getClip(dragon, overlay)
          clip.speed = isVolley ? STONE_VOLLEY_SPEED : STONE_BREATH_ROAR_SPEED
          clip.shouldReset = true
        }
      }
      return
    }

    const jumping = activeClip === JUMP_CLIP
    if (jumping) {
      const next = advanceJumpTime(attackElapsed, dt)
      const groundHold = RETURN_TAKEOFF - 0.03
      // A pickup reserved before takeoff finishes on the arena floor.
      const holdingForRelics = attackElapsed < RETURN_TAKEOFF && next >= groundHold && player.isClaimingRelics()
      attackElapsed = holdingForRelics ? groundHold : next
      const speed = holdingForRelics ? 0 :
        attackElapsed >= LANDING_TIME && attackElapsed < RETURN_TAKEOFF ? GROUND_PHASE_SPEED :
        attackElapsed >= JUMP_TAKEOFF && attackElapsed < LANDING_TIME ? JUMP_OUTBOUND_SPEED : 1
      const state = Animator.get(dragon).states.find(({ clip }) => clip === JUMP_CLIP)
      if (state && (state.shouldReset || state.speed !== speed)) {
        const mutable = Animator.getClip(dragon, JUMP_CLIP)
        mutable.shouldReset = false
        mutable.speed = speed
      }
      jump.update(attackElapsed)
    } else {
      attackElapsed += dt
      if (attackElapsed >= TOUCHDOWN_TIME) relicSweep.finishFlight()
      const adjustment = dragonModel.update(attackElapsed, dt, breath.updateLock(attackElapsed), centerFlight)
      lighting.updateAttack(attackElapsed, adjustment)
      landingDust.update(attackElapsed)
      breath.update(attackElapsed)
    }
    if (attackElapsed >= (jumping ? JUMP_DURATION : ATTACK_DURATION)) {
      if (!jumping) {
        lighting.endAttack()
        landingDust.finish()
      }
      dragonModel.reset()
      const idleClip = updateIdle(dt)
      console.log(`[Dragon] Retour à ${idleClip} après ${attackElapsed.toFixed(2)} s`)
      attackElapsed = null
      setDemoAttackTarget()
      return
    }

  })

  const hitHeading = () => activeClip === JUMP_CLIP ? jump.heading(attackElapsed ?? 0) : dragonModel.heading()

  return {
    playAttackSound, playLandingSound,
    fireSoundVolumeAt: (position: Vector3) => Math.max(breath.fireSoundVolumeAt(position), stoneDefense.fireSoundVolumeAt(position)),
    caldera,
    entity: dragon,
    beginIntro() {
      if (introActive || !isLoaded() || isAttacking()) return false
      introActive = true
      resetStoneDefense()
      stoneDefense.clearGroundFire()
      introLookYaw = introLookPitch = 0
      introRoarBlendAge = undefined
      breath.reset()
      dragonModel.reset()
      Transform.getMutable(dragon).position = introArrivalOffset(0)
      VisibilityComponent.getMutable(dragon).visible = false
      return true
    },
    startIntroLanding() {
      if (!introActive) return
      introLookClip = ARRIVAL_CLIP
      Animator.getClip(dragon, ARRIVAL_CLIP).weight = 1
      Animator.playSingleAnimation(dragon, ARRIVAL_CLIP, true)
      VisibilityComponent.getMutable(dragon).visible = true
    },
    updateIntroLanding(elapsed: number, door: Vector3, avatar: Vector3, gazeWeight: number, dt: number) {
      if (!introActive) return
      const transform = Transform.getMutable(dragon)
      const pivot = Vector3.add(REST_PIVOT, introArrivalOffset(elapsed))
      const target = Vector3.subtract(door, pivot)
      const doorHeading = Math.atan2(target.x, target.z) * 180 / Math.PI
      const rotation = introArrivalRotation(elapsed, doorHeading)
      transform.rotation = rotation
      transform.position = Vector3.subtract(pivot, Vector3.rotate(REST_PIVOT, rotation))
      trackIntroLook(avatar, gazeWeight, dt)
      // Only the grounded tail of the landing can contribute to the gaze blend.
      if (introLookClip === ARRIVAL_CLIP && elapsed >= ARRIVAL_SETTLED) playIntroLook(INTRO_GROUNDED_CLIP)
    },
    playIntroRoar(low: boolean) {
      if (!introActive) return
      if (low) {
        Animator.playSingleAnimation(dragon, INTRO_ROAR_CLIP, true)
        return
      }
      const finalRoar = Animator.getClip(dragon, INTRO_FINAL_ROAR_CLIP)
      finalRoar.playing = finalRoar.shouldReset = true
      finalRoar.weight = 0.0001
      finalRoar.speed = INTRO_FINAL_ROAR_SPEED
      introRoarBlendAge = 0
      idleBlendPlaying = false
      AudioSource.playSound(introRoarAudio, dragonAudio.introRoar)
    },
    startAfterBreathLook() {
      if (!introActive) return
      introLookYaw = introLookPitch = 0
      playIntroLook(INTRO_AFTER_BREATH_CLIP)
    },
    updateAfterBreathLook(avatar: Vector3, dt: number, recovery: number) {
      if (!introActive) return
      if (introRoarBlendAge !== undefined) {
        introRoarBlendAge += dt
        const t = Math.min(1, introRoarBlendAge / INTRO_FINAL_ROAR_BLEND)
        const weight = t * t * (3 - 2 * t)
        trackIntroLook(avatar, 1, dt, 1 - weight)
        const roar = Animator.getClip(dragon, INTRO_FINAL_ROAR_CLIP)
        roar.shouldReset = false
        roar.weight = weight
        if (t < 1) return
        introRoarBlendAge = undefined
        const { states } = Animator.getMutable(dragon)
        for (const state of states) {
          if (state.clip === introLookClip || state.clip.startsWith(`${introLookClip}_Look`)) state.playing = false
        }
      }
      const remaining = 1 - recovery * recovery * (3 - 2 * recovery)
      if (Animator.getClip(dragon, INTRO_FINAL_ROAR_CLIP).playing) {
        lastLookTarget = getDragonLookTarget(caldera) ?? lastLookTarget
        // Begin mixing the idle only at the recovery cue, after the roar is established.
        if (recovery > 0) updateIdle(dt, remaining, INTRO_FINAL_ROAR_CLIP)
      } else trackIntroLook(avatar, remaining, dt)
    },
    endIntro(completed: boolean) {
      AudioSource.stopSound(roarAudio)
      AudioSource.stopSound(lowRoarAudio)
      if (!completed) AudioSource.stopSound(introRoarAudio)
      landingDust.finish()
      resetStoneDefense()
      stoneDefense.clearGroundFire()
      setDemoAttackTarget()
      sweepElapsed = undefined
      attackAfterSweep = false
      relicSweep.reset()
      if (!completed) {
        healthBar.current = healthBar.max
        if (attackElapsed !== null && activeClip === ATTACK_CLIP) lighting.endAttack()
        if (activeClip === JUMP_CLIP) jump.reset()
        attackRequested = null
        attackElapsed = null
        breath.reset()
        breath.clearFireZones()
      }
      introActive = false
      introPending = !completed
      hasRoared = completed
      reactionRequested = false
      roarRemaining = reactionRemaining = 0
      idleRoarWait = 12
      heldStoneLastFrame = stonePickupPending = false
      automaticAttack = routineRoar = false
      firstVolleyStarted = false
      activeClip = IDLE_CLIP
      VisibilityComponent.getMutable(dragon).visible = completed
      if (completed) {
        // Keep the gaze and the idle loops already established during the cinematic fade.
        lastLookTarget = getDragonLookTarget(caldera) ?? lastLookTarget
        updateIdle(0)
      } else {
        dragonModel.reset()
        idleBlendPlaying = false
        trackingWeight = gaze = gazePitch = 0
        lastLookTarget = null
        Transform.getMutable(dragon).position = introArrivalOffset(0)
        Animator.getClip(dragon, IDLE_CLIP).weight = 1
        Animator.playSingleAnimation(dragon, IDLE_CLIP, true)
      }
    },
    isLoaded,
    health: healthBar,
    setFinaleLight: lighting.setFinaleLight,
    relicWindowOpen: () => activeClip === JUMP_CLIP && attackElapsed !== null && relicWindowOpenAt(attackElapsed),
    playStoneTaunt() {
      // The taunt is the hit reaction for this stone. Don't queue a second, forward-facing reaction.
      reactionRequested = false
      lastLookTarget = getDragonLookTarget(caldera) ?? lastLookTarget
      updateIdle(0)
    },
    blendStoneTaunt(dt: number, speechTime?: number) {
      const target = getDragonLookTarget(caldera)
      if (target) lastLookTarget = target
      const frame = Math.max(0, Math.min(STONE_TAUNT_JAW.length - 1, ((speechTime ?? 0) - 0.45) * 20))
      const low = STONE_TAUNT_JAW[Math.floor(frame)]
      const high = STONE_TAUNT_JAW[Math.ceil(frame)]
      tauntJaw = (low + (high - low) * (frame % 1)) / 42
      updateIdle(dt)
    },
    hitHeading,
    isDragonHit: colliders.isDragonHit,
    isAimTarget: colliders.isAimTarget,
    nearestSurface: colliders.nearestSurface,
    takeStoneHit(rear: boolean) {
      if (healthBar.current <= 0 || player.isDuelActive()) return
      const defendingRelics = player.isRoutineEnabled()
      AudioSource.playSound(stoneImpactAudio, STONE_IMPACT_SOUND)
      AudioSource.playSound(hitAudio, dragonAudio.stoneHit)
      healthBar.current = Math.max(defendingRelics ? 10 : 0, healthBar.current - (rear ? 5 : 1))
      reactionRequested = defendingRelics
    },
    isAttacking,
    isJumping,
    isPreparingJump,
    isJumpGrounded: () => activeClip === JUMP_CLIP && attackElapsed !== null &&
      attackElapsed >= LANDING_TIME && attackElapsed < RETURN_TAKEOFF,
    canAttack,
    canRoar,
    isRelicWallBurning: relicSweep.isBurning,
    canStartRoutine,
    setPillarCamping(value: boolean) { pillarCamping = value },
    playCampingTaunt() {
      if (reactionRequested || !canStartRoutine()) return false
      campingVoiceAge = 0
      AudioSource.playSound(roarAudio, dragonAudio.interesting.src)
      return true
    },
    startOpeningVolley(position: Vector3) {
      if (!canStartRoutine()) return false
      const towardDragon = Vector3.normalize(Vector3.create(-position.x, 0, REST_PIVOT.z - position.z))
      const impact = Vector3.add(Vector3.create(position.x, 4.29, position.z), Vector3.scale(towardDragon, 2))
      stoneDefense.startVolley(arenaToScene(caldera, impact), true)
      return true
    },
    stopRoutine,
    enterDuel() {
      stopRoutine()
      jump.reset()
      breath.reset()
      breath.clearFireZones()
      relicSweep.reset()
      VisibilityComponent.getMutable(dragon).visible = true
    },
    startRoutineAction(action: 'sweep' | 'flight' | 'centerFlight' | 'jump' | 'volley') {
      if (action === 'sweep' && player.isRoutineEnabled() && !player.isTutorialPaused() &&
        activeClip === ATTACK_CLIP && attackElapsed !== null && attackElapsed >= TOUCHDOWN_TIME) {
        lighting.endAttack()
        landingDust.finish()
        breath.reset()
        dragonModel.reset()
        attackElapsed = null
        startRelicSweep(false, true)
        return true
      }
      if (!player.isRoutineEnabled() ||
        !(action === 'sweep' ? canAttack() : canStartRoutine())) return false
      if (action === 'volley') {
        const target = Transform.getOrNull(engine.PlayerEntity)?.position
        if (!target) return false
        resetStoneDefense()
        stoneDefense.startVolley(target)
      } else if (action === 'jump') {
        automaticAttack = true
        resetStoneDefense()
        relicSweep.reset()
        reactionRequested = false
        attackRequested = JUMP_CLIP
      } else {
        startRelicSweep(action !== 'sweep', true, action === 'centerFlight')
      }
      return true
    },
    onRelicSweep() {
      if (!canRoar()) return false
      startRelicSweep(false)
      return true
    },
    onRoar: (low: boolean) => {
      if (!canRoar()) return false
      playRoar(low ? LOW_ROAR_CLIP : ROAR_CLIP)
      return true
    },
    onAttack: () => {
      if (!canAttack()) return false
      startRelicSweep(true)
      return true
    },
    onJumpAttack: () => {
      if (!canAttack()) return false
      automaticAttack = false
      relicSweep.reset()
      attackRequested = JUMP_CLIP
      return true
    }
  }
}
