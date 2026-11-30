import { HUD_CONFIRM_SECONDS, hudFlash, QTE_RESULT_SECONDS } from '../ui/hudReveal'
import { AudioSource, engine, InputAction, inputSystem,
  MainCamera, PointerEventType, Transform, VirtualCamera } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { getExplorerInformation } from '~system/Runtime'
import { movePlayerTo, triggerSceneEmote } from '~system/RestrictedActions'
import { ARENA_CENTER_Z, arenaToScene } from '../arena/arenaSpace'
import type { ArenaIntro } from '../arenaIntro'
import type { setupDragonEncounter } from '../dragon/dragonEncounter'
import type { PlayerCombatEquipment } from '../player/playerCombatEquipment'
import { RELIC_HEAL_SEQUENCE } from '../player/playerHit'
import type { createPlayerHit } from '../player/playerHit'
import { lockPlayerMovement } from '../player/playerInput'
import { ATTACK_END, BITE_RECOVERY_AT, BITE_RECOVERY_END,
  createDuelDragon, DRAGON_GROUND, DUEL_PLAYER, DUEL_TELL_TIME, DUEL_WALK_DURATION } from './dragonActor'
import { COMBO_WINDOW, COUNTER_BEATS, COUNTER_COMBO, cursorAt, DEFENSE_SECONDS, defenseOutcome, gradeDefense,
  JUMP_BEATS, JUMP_COMBO, LIGHT_BEATS, LIGHT_COMBO, lightDamage } from './rules'
import type { ComboKey, Defense, DragonMove, Grade } from './rules'
import { createShieldCounterSequence } from './shieldCounterSequence'
import { attackContactAt } from './attackTiming'
import { shieldCounterDamage, SHIELD_COUNTER_DURATION, SHIELD_COUNTER_SHOTS } from './shieldCounterTiming'
import { dragonAudio } from '../dragon/dragonAudio'
import { createDuelAttackMenu } from './attackMenu'
import { createRelicImpact } from './relicImpact'
import { createBlockEffects } from './blockEffects'
import { DUEL_LIGHT_BEAM_CONTACT, DUEL_LIGHT_JUMP_CONTACT } from '../player/playerLightCounter'
import { createImpactCamera } from '../dragon/impactCamera'
import { createVolcanoEscape, SMOKE_WALL } from './volcanoEscape'
import { finaleCamera, finaleFlightPosition, FINALE_COLLAPSE_IMPACT, FINALE_DIALOGUE_AT,
  FINALE_FLIGHT_AT, FINALE_LIFTOFF, FINALE_RETURN_AT } from './finale'

type Phase = 'waiting' | 'entry' | 'tutorial' | 'ready' | 'tell' | 'chooseDefense' | 'defense' | 'feedback' |
  'resolve' | 'select' | 'combo' | 'counterFocus' | 'counterPush' | 'playerAction' | 'shieldCounter' | 'paused' | 'finale' | 'escape' | 'finished' | 'defeat'
type Key = ComboKey | 'continue'
const MOVES: DragonMove[] = ['charged', 'volley', 'bite']
const CHOICE_SECONDS = 4
const FINALE_BREATH_AT = FINALE_FLIGHT_AT + 5.9
const DEFEAT_KNOCKOUT_EMOTE = 'assets/animations/combat_defeat_slow_emote.glb'
const DEFEAT_KNOCKOUT_SOUND = 'assets/Audio/sfx-you-lose.mp3'
const RELIC_IMPACT_SOUND = 'assets/Audio/sfx-hitting-sound.mp3'
const DRAGON_DEFEAT_SOUND = 'assets/Audio/sfx-dragon-defeat.mp3'
const DEFEAT_GROUND_EMOTE = 'assets/animations/combat_defeat_ground_emote.glb'
const DEFEAT_GROUND_AT = 2.35
const DEFEAT_OVERHEAD_AT = 6
const DEFEAT_RESTART_AT = 7.35
const DEFEAT_LAUGH = 'assets/Audio/ahahah.mp3'
const COUNTER_FREEZE_SOUND = 'assets/Audio/shield-counter-impact.mp3'
// The timing-ring atlas marks the last 60 degrees as the success window.
const BEAT_TARGET_START = 5 / 6
const VOICE_AT = DUEL_WALK_DURATION + 0.2
const AVATAR_SHOT_AT = VOICE_AT + dragonAudio.duelChallenge.duration + 0.18
// Request the guard loop while the entry clip still holds its final pose.
const GUARD_POSE_DURATION = 2.55
const GUARD_POSE_PREROLL = 0.28
const ARENA_REVEAL_AT = AVATAR_SHOT_AT + GUARD_POSE_DURATION
const ARENA_ORBIT_SECONDS = 5
const ARENA_RETURN_SECONDS = 1.65
const ENTRY_SECONDS = ARENA_REVEAL_AT + ARENA_ORBIT_SECONDS + ARENA_RETURN_SECONDS
const COMBAT_FOV = 58
const ARENA_REVEAL_FOV = 72
const ARENA_REVEAL_FOCUS = Vector3.create(0, 5.35, ARENA_CENTER_Z)
const smoothShot = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

export function setupDuel(
  dragon: ReturnType<typeof setupDragonEncounter>, equipment: PlayerCombatEquipment,
  player: ReturnType<typeof createPlayerHit>, intro: ArenaIntro,
  combatEnabled: () => boolean, clearRemoteEffects: () => void, setChimneyDescent: (fraction: number, lower?: number) => void,
  setLavaTurbulence: (fraction: number) => void
) {
  const actor = createDuelDragon(dragon.caldera, dragon.entity)
  const escapeShake = createImpactCamera()
  const escape = createVolcanoEscape(dragon.caldera, {
    openDoor: intro.openEscapeDoor,
    sealDoor: intro.sealEscapeDoor,
    animateCollapse: intro.animateEscapeCollapse,
    cast() { void equipment.playEscapePunch() },
    faceDoor(point, door) {
      return movePlayerTo({ newRelativePosition: point, avatarTarget: door })
    },
    guard: equipment.keepDuelStance,
    releasePose() { void equipment.stopDuelPose() },
    glowRelics: equipment.glowEscapeRelics,
    quake(strength, duration) {
      if (MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity === undefined) escapeShake.start(strength, duration)
    },
    eruption(fraction, whiteLightFade, lowerSmoke) {
      setChimneyDescent(fraction, lowerSmoke)
      setLavaTurbulence(fraction)
      dragon.setFinaleLight(1 - whiteLightFade)
    },
    geyser: intro.playEscapeGeyser,
    emberFallout: intro.startEscapeEmberFallout,
    stopEmberFallout: intro.stopEscapeEmberFallout,
    brightenDoor: intro.brightenEscapeDoor,
    chargeCamera(eye, target) {
      escapeShake.stop()
      VirtualCamera.getMutable(camera).fov = COMBAT_FOV
      view(eye, target)
      if (MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity !== camera) {
        MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })
      }
    },
    releaseCamera() {
      escapeShake.stop()
      if (MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity === camera) {
        MainCamera.createOrReplace(engine.CameraEntity, {})
      }
    },
    damage(points) {
      player.apply(points, false, false)
    },
    revealRelics: equipment.revealFarewellRelics,
    removeRelics: equipment.reset,
    farewellSound: () => AudioSource.playSound(cueSound, COUNTER_FREEZE_SOUND)
  })
  const relicImpact = createRelicImpact()
  const blockEffects = createBlockEffects()
  const camera = engine.addEntity()
  const attackMenu = createDuelAttackMenu(press)
  const voice = engine.addEntity()
  const hitVoice = engine.addEntity()
  const impactSounds = SHIELD_COUNTER_SHOTS.map(() => {
    const entity = engine.addEntity()
    Transform.create(entity)
    AudioSource.create(entity, { audioClipUrl: RELIC_IMPACT_SOUND, playing: false, loop: false, global: true })
    return entity
  })
  const cueSound = engine.addEntity()
  const defeatSound = engine.addEntity()
  const dragonDefeatSound = engine.addEntity()
  const knockoutSound = engine.addEntity()
  Transform.create(camera)
  Transform.create(voice)
  Transform.create(cueSound)
  Transform.create(defeatSound)
  Transform.create(dragonDefeatSound)
  Transform.create(knockoutSound)
  Transform.create(hitVoice, { parent: dragon.caldera, position: DRAGON_GROUND })
  AudioSource.create(voice, { audioClipUrl: dragonAudio.duelChallenge.src, playing: false, loop: false, global: true, volume: 1 })
  AudioSource.create(hitVoice, { audioClipUrl: dragonAudio.stoneHit, playing: false, loop: false, global: false })
  AudioSource.create(cueSound, { audioClipUrl: COUNTER_FREEZE_SOUND, playing: false, loop: false, global: true, volume: 1 })
  AudioSource.create(defeatSound, { audioClipUrl: DEFEAT_LAUGH, playing: false, loop: false, global: true, volume: 1 })
  AudioSource.create(dragonDefeatSound, { audioClipUrl: DRAGON_DEFEAT_SOUND, playing: false, loop: false, global: true })
  AudioSource.create(knockoutSound, { audioClipUrl: DEFEAT_KNOCKOUT_SOUND, playing: false, loop: false, global: true, volume: 1 })
  VirtualCamera.create(camera, { fov: COMBAT_FOV, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0.28) } })
  let unlock: (() => void) | undefined
  let nextDodge: 'left' | 'right' = 'right'
  let move: DragonMove = 'charged'
  let defense: Defense | undefined
  let attackTime = 0
  let preparationAge = 0
  let impactApplied = false
  let lightJump = false
  let nextAfterCounter = false
  let shieldEarnedOnImpact = false
  let comboIndex = 0
  let beatStartedAt = 0
  let recoveryUntil = 0
  let hits = 0
  let elapsed = 0
  let restarting = false
  let placementPending = false
  let testing = false
  let pendingDamage = 0
  let victoryQueued = false
  let counterStarting = false
  let counterHits = 0
  let counterSuccessfulBeats = 0
  let dodgeStarted = false
  let relicHealAt: number | undefined
  let defeatCamera: { feet: Vector3; eye: Vector3 } | undefined
  let defeatGroundAt = Infinity
  let confirmation: { remaining: number; apply(): void } | undefined
  const hud = {
    phase: 'waiting' as Phase, turn: 1, shields: 0, cursor: 0, time: 0,
    grade: 'red' as Grade, defense: 'block' as Defense, combo: LIGHT_COMBO,
    comboResults: [] as ('Good' | 'Wrong Key' | 'Too Early' | 'Too Late')[],
    comboResultAge: 0, comboIndex: 0, beat: 0, subtitle: '', move: move as DragonMove,
    fade: 0, bars: 0, shieldFlashAge: Infinity, mobile: false, flash: true, beatReady: false, beatCountdown: 0,
    counterCombo: false, lightJump: false, restartVisible: false, confirmFlash: 0, confirmed: undefined as Key | undefined
  }
  void getExplorerInformation({}).then(({ platform }) => {
    hud.mobile = /mobile|android|ios/i.test(platform)
  }).catch(() => {})

  function phase(value: Phase) {
    confirmation = undefined
    hud.confirmed = undefined
    hud.confirmFlash = 0
    if (hud.phase === 'resolve' && value !== 'resolve' && value !== 'counterFocus') blockEffects.stop()
    if (value === 'select') attackMenu.show(camera)
    else attackMenu.hide()
    hud.phase = value
    elapsed = 0
  }
  function view(eye: Vector3, target: Vector3) {
    const pose = Transform.getMutable(camera)
    pose.position = arenaToScene(dragon.caldera, eye)
    pose.rotation = Quaternion.lookRotation(Vector3.subtract(arenaToScene(dragon.caldera, target), pose.position))
  }
  const combatEye = Vector3.add(DUEL_PLAYER, Vector3.create(1.25, 1.55, -3.2))
  const combatTarget = Vector3.add(DRAGON_GROUND, Vector3.create(0, 0.65, -2))
  const playerCamera = () => {
    VirtualCamera.getMutable(camera).fov = COMBAT_FOV
    view(combatEye, combatTarget)
  }
  const attackTarget = () => arenaToScene(dragon.caldera, Vector3.add(DRAGON_GROUND, Vector3.create(0, 2.8, -3.15)))

  function entryCamera(time: number) {
    if (time < AVATAR_SHOT_AT) {
      const track = smoothShot(time / DUEL_WALK_DURATION)
      const z = DRAGON_GROUND.z
      const eye = Vector3.lerp(Vector3.create(4.6, 7.8, z - 13.15), Vector3.create(0.1, 7.55, z - 12.6), track)
      const focus = Vector3.lerp(Vector3.create(4.4, 7.75, z - 3.7), Vector3.create(0, 8.35, z - 2.35), track)
      view(eye, focus)
      return
    }
    if (time < ARENA_REVEAL_AT) {
      view(Vector3.add(DUEL_PLAYER, Vector3.create(1.05, 1.35, 3.25)),
        Vector3.add(DUEL_PLAYER, Vector3.create(0, 0.93, 0)))
      return
    }
    const revealTime = time - ARENA_REVEAL_AT
    const revealEnd = Vector3.create(18.8, 8.4, ARENA_CENTER_Z - 1.5)
    if (revealTime < ARENA_ORBIT_SECONDS) {
      const angle = Math.PI * smoothShot(revealTime / ARENA_ORBIT_SECONDS)
      const eye = Vector3.create(-revealEnd.x * Math.cos(angle), revealEnd.y + 3.6 * Math.sin(angle),
        revealEnd.z + 19.2 * Math.sin(angle))
      VirtualCamera.getMutable(camera).fov = ARENA_REVEAL_FOV
      view(eye, ARENA_REVEAL_FOCUS)
      return
    }
    // Curve back behind the player, outside the space between the two fighters.
    const t = smoothShot((revealTime - ARENA_ORBIT_SECONDS) / ARENA_RETURN_SECONDS)
    const p1 = Vector3.create(17, 9.5, ARENA_CENTER_Z - 5)
    const p2 = Vector3.create(7, 8, combatEye.z - 2)
    const a = Vector3.lerp(Vector3.lerp(revealEnd, p1, t), Vector3.lerp(p1, p2, t), t)
    const b = Vector3.lerp(Vector3.lerp(p1, p2, t), Vector3.lerp(p2, combatEye, t), t)
    VirtualCamera.getMutable(camera).fov = ARENA_REVEAL_FOV + (COMBAT_FOV - ARENA_REVEAL_FOV) * t
    view(Vector3.lerp(a, b, t), Vector3.lerp(ARENA_REVEAL_FOCUS, combatTarget, t))
  }

  const counter = createShieldCounterSequence({
    actor, equipment, view, combatEye, combatTarget,
    stopBlockEffects: blockEffects.stop,
    playFreezeSound: () => AudioSource.playSound(cueSound, COUNTER_FREEZE_SOUND),
    feet: () => Transform.getOrNull(engine.PlayerEntity)?.position ?? arenaToScene(dragon.caldera, DUEL_PLAYER),
    target: attackTarget,
    impact: (position) => relicImpact.trigger(position, 20, 1.6)
  })

  function ready() {
    relicHealAt = undefined
    equipment.keepDuelStance()
    phase('ready')
  }
  function openTurn() {
    attackTime = 0
    defense = undefined
    if (hud.turn === 3) {
      phase('select')
    } else if (!combatEnabled()) {
      actor.idle()
      phase('paused')
    } else {
      move = MOVES[Math.floor(Math.random() * MOVES.length)]
      hud.move = move
      preparationAge = 0
      actor.startPreparation(move)
      phase('tell')
    }
  }
  function advanceTurn() {
    hud.turn = hud.turn % 3 + 1
    openTurn()
  }
  async function enter(mode: 'normal' | 'test' | 'finale' | 'escape' = 'normal') {
    testing = mode !== 'normal'
    placementPending = true
    phase('entry')
    clearRemoteEffects()
    unlock = lockPlayerMovement()
    const position = arenaToScene(dragon.caldera, DUEL_PLAYER)
    const target = arenaToScene(dragon.caldera, { ...DRAGON_GROUND, y: DUEL_PLAYER.y })
    let positioned = false
    try {
      const { success } = await movePlayerTo({ newRelativePosition: position, avatarTarget: target })
      positioned = success
      if (!success) console.error('[Duel] Positionnement de l’avatar refusé')
    } catch (error) { console.error('[Duel] Positionnement indisponible', error) }
    if (hud.phase !== 'entry') return
    if ((mode === 'finale' || mode === 'escape') && !positioned) {
      reset()
      return
    }
    if (testing) {
      equipment.equipRelics()
      dragon.health.current = mode === 'finale' || mode === 'escape' ? 10 : dragon.health.max
    }
    dragon.enterDuel()
    VirtualCamera.getMutable(camera).fov = COMBAT_FOV
    placementPending = false
    if (mode === 'escape') {
      intro.prepareEscapeTest()
      actor.leaveArena()
      escape.startEscapeTest()
      unlock?.()
      unlock = undefined
      phase('escape')
      return
    }
    if (mode === 'finale') {
      intro.prepareEscapeTest()
      victory()
      return
    }
    if (mode === 'test') {
      actor.idle()
      playerCamera()
      phase('tutorial')
    } else {
      actor.startEntry()
      entryCamera(0)
    }
    MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })
  }

  function beginCombo(jump: boolean, bonus = false) {
    lightJump = jump
    hud.lightJump = jump
    hud.counterCombo = bonus
    hud.combo = bonus ? COUNTER_COMBO : lightJump ? JUMP_COMBO : LIGHT_COMBO
    hud.comboResults = []
    hud.comboResultAge = 0
    hud.comboIndex = comboIndex = hits = 0
    beatStartedAt = hud.beat = 0
    hud.beatReady = false
    hud.beatCountdown = Math.max(0, beatDuration() - COMBO_WINDOW)
    phase('combo')
  }
  const beatDuration = () => (hud.counterCombo ? COUNTER_BEATS : lightJump ? JUMP_BEATS : LIGHT_BEATS)[comboIndex]
  function nextBeat(result: typeof hud.comboResults[number]) {
    hud.comboResults[comboIndex++] = result
    if (result === 'Good') hits++
    hud.comboIndex = comboIndex
    beatStartedAt = elapsed
    hud.beat = 0
    hud.beatReady = false
    hud.beatCountdown = Math.max(0, (beatDuration() ?? 0) - COMBO_WINDOW)
  }
  function resolveCombo() {
    if (hud.counterCombo) {
      hud.shields = 0
      counterSuccessfulBeats = hits
      counter.startResolution(move === 'bite')
      if (move === 'bite') phase('counterPush')
      else void startShieldCounter()
      return
    }
    pendingDamage = lightJump ? lightDamage(hits) : [1, 5, 10, 20][hits]
    victoryQueued = false
    impactApplied = false
    phase('playerAction')
    void equipment.playDuelLight(lightJump, pendingDamage / 20, attackTarget(),
      lightJump ? () => hud.phase === 'waiting' ? undefined : camera : undefined,
      lightJump ? () => AudioSource.playSound(cueSound, COUNTER_FREEZE_SOUND) : undefined)
  }
  async function startShieldCounter() {
    counterStarting = true
    counterHits = 0
    victoryQueued = false
    phase('shieldCounter')
    await counter.startCharge()
    if (hud.phase === 'shieldCounter') counterStarting = false
  }
  function damageDragon(damage: number, impactScale?: number, reaction = 0) {
    const previousHealth = dragon.health.current
    victoryQueued ||= previousHealth - damage < 10
    dragon.health.current = Math.max(10, previousHealth - damage)
    const dealt = Math.max(0, previousHealth - dragon.health.current)
    relicImpact.trigger(attackTarget(), Math.max(1, dealt), impactScale ?? (hud.phase === 'playerAction' && lightJump ? 1.9 : 1.6))
    const impactSound = impactSounds[hud.phase === 'shieldCounter' ? counterHits : 0]
    AudioSource.playSound(impactSound, RELIC_IMPACT_SOUND)
    // The supplied recording's main transient starts around 0.4 s into the file.
    AudioSource.getMutable(impactSound).currentTime = 0.38
    if (dealt > 0 || reaction > 0) actor.hit(dealt, reaction)
    if (dealt > 0) {
      AudioSource.playSound(hitVoice, dragonAudio.stoneHit)
    }
  }
  function lockDefense(grade: Grade) {
    hud.grade = grade
    hud.flash = true
    phase('feedback')
    if (defense === 'block') equipment.holdDuelBlock()
  }
  function resolveDefense() {
    const result = defenseOutcome(hud.grade, defense, hud.shields)
    shieldEarnedOnImpact = result.shields > hud.shields
    if (!shieldEarnedOnImpact) hud.shields = result.shields
    pendingDamage = result.damage
    nextAfterCounter = defense === 'block' && hud.grade === 'green' && result.shields === 3
    if (defense === 'block') equipment.holdDuelBlock()
    actor.startAttack(move, defense === 'block')
    dragon.playAttackSound()
    attackTime = 0
    dodgeStarted = false
    impactApplied = false
    recoveryUntil = move === 'bite' ? BITE_RECOVERY_END : ATTACK_END
    phase('resolve')
  }
  function defeat() {
    escape.reset()
    counter.stop()
    if (hud.phase === 'waiting') dragon.enterDuel()
    if (hud.phase === 'escape') unlock = lockPlayerMovement()
    else actor.idle()
    const feet = Transform.getOrNull(engine.PlayerEntity)?.position ?? arenaToScene(dragon.caldera, DUEL_PLAYER)
    const eye = Transform.getOrNull(engine.CameraEntity)?.position ?? arenaToScene(dragon.caldera, combatEye)
    defeatCamera = { feet: { ...feet }, eye: { ...eye } }
    const pose = Transform.getMutable(camera)
    pose.position = { ...eye }
    pose.rotation = Quaternion.lookRotation(Vector3.subtract(Vector3.add(feet, Vector3.create(0, 0.75, 0)), eye))
    MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })
    hud.time = DEFEAT_RESTART_AT
    hud.restartVisible = false
    AudioSource.stopSound(defeatSound)
    phase('defeat')
    const alreadyDown = player.wasDownOnDeath()
    if (alreadyDown) AudioSource.playSound(knockoutSound, DEFEAT_KNOCKOUT_SOUND)
    defeatGroundAt = Infinity
    void equipment.stopDuelPose(!alreadyDown).then(async () => {
      if (hud.phase !== 'defeat') return
      if (alreadyDown) {
        defeatGroundAt = elapsed
        return
      }
      AudioSource.playSound(knockoutSound, DEFEAT_KNOCKOUT_SOUND)
      const { success } = await triggerSceneEmote({ src: DEFEAT_KNOCKOUT_EMOTE, loop: false })
      if (!success) console.error('[Duel] Knock Out scene emote rejected')
      if (hud.phase === 'defeat') defeatGroundAt = elapsed + (success ? DEFEAT_GROUND_AT : 0)
    }).catch((error) => console.error('[Duel] Knock Out could not play', error))
  }
  function victory() {
    hud.subtitle = ''
    equipment.keepDuelStance()
    actor.startFinale()
    AudioSource.playSound(dragonDefeatSound, DRAGON_DEFEAT_SOUND)
    playerCamera()
    MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })
    phase('finale')
  }
  function reset() {
    escape.reset()
    counter.stop()
    relicImpact.reset()
    actor.reset()
    equipment.stopDuelPose()
    counterStarting = false
    AudioSource.stopSound(voice)
    AudioSource.stopSound(hitVoice)
    AudioSource.stopSound(dragonDefeatSound)
    for (const sound of impactSounds) AudioSource.stopSound(sound)
    blockEffects.stopSounds()
    AudioSource.stopSound(cueSound)
    AudioSource.stopSound(defeatSound)
    defeatCamera = undefined
    defeatGroundAt = Infinity
    if (MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity === camera) MainCamera.createOrReplace(engine.CameraEntity, {})
    unlock?.()
    unlock = undefined
    hud.turn = 1
    hud.shields = 0
    hud.shieldFlashAge = Infinity
    hud.fade = 0
    hud.restartVisible = false
    hud.bars = 0
    hud.subtitle = ''
    nextDodge = 'right'
    placementPending = false
    testing = false
    phase('waiting')
  }

  async function restart() {
    if (restarting || hud.phase !== 'defeat' || !hud.restartVisible) return
    restarting = true
    try {
      await intro.replay('defeat')
    } finally { restarting = false }
  }

  function press(key: Key) {
    if (confirmation) return
    function confirm(apply: () => void) {
      hud.confirmed = key
      confirmation = { remaining: HUD_CONFIRM_SECONDS, apply }
    }
    const state = hud.phase
    if (state === 'defeat') {
      if (key === 'E') void restart()
    } else if (state === 'tutorial') {
      if (key === 'E' || key === 'continue') confirm(ready)
    } else if (key !== 'continue' && state === 'chooseDefense') {
      confirm(() => {
        defense = key === 'E' ? 'block' : 'dodge'
        hud.defense = defense
        hud.cursor = 0
        hud.time = DEFENSE_SECONDS
        phase('defense')
      })
    } else if (state === 'defense' && key === (defense === 'block' ? 'E' : 'F') && defense) {
      const grade = gradeDefense(hud.cursor, defense)
      confirm(() => lockDefense(grade))
    } else if (state === 'select' && key !== 'continue') confirm(() => beginCombo(key === 'E'))
    else if (state === 'combo' && key !== 'continue') {
      const duration = beatDuration()
      if (duration !== undefined) {
        const offset = elapsed - beatStartedAt - duration
        nextBeat(hud.combo[comboIndex] !== key ? 'Wrong Key' :
          offset < -COMBO_WINDOW ? 'Too Early' : offset > COMBO_WINDOW ? 'Too Late' : 'Good')
      }
    }
  }

  engine.addSystem((dt) => {
    if (hud.phase === 'waiting') {
      if (intro.hasPresentedRelics() && !intro.isPlaying() && player.health.current <= 0) {
        unlock = lockPlayerMovement()
        defeat()
      } else if (intro.hasFinished() && equipment.hasCombatControls() && !player.isKnockedDown() &&
        (!dragon.isJumping() || dragon.isJumpGrounded())) void enter()
      return
    }
    if (!testing && !intro.hasFinished() && hud.phase !== 'defeat') { reset(); return }
    if (placementPending || restarting || counterStarting) return
    if (hud.phase !== 'defeat' && hud.phase !== 'finished' && hud.phase !== 'finale' && player.health.current <= 0) {
      defeat()
      return
    }
    if (confirmation) {
      confirmation.remaining -= dt
      hud.confirmFlash = hudFlash(HUD_CONFIRM_SECONDS - confirmation.remaining)
      if (hud.phase === 'select' && hud.confirmed !== undefined && hud.confirmed !== 'continue') {
        attackMenu.confirm(hud.confirmed, hud.confirmFlash)
      }
      if (confirmation.remaining <= 0) confirmation.apply()
      return
    }
    const state = hud.phase
    const previous = elapsed
    elapsed += dt
    if (counter.isFrozen()) counter.shimmer(dt)
    else {
      actor.update(dt)
      relicImpact.update(dt)
    }
    if (hud.shieldFlashAge < 1.2) hud.shieldFlashAge = Math.min(1.2, hud.shieldFlashAge + dt)
    if (state === 'tell' || state === 'chooseDefense' || state === 'defense' || state === 'feedback') {
      preparationAge += dt
      const weight = Math.max(0, Math.min(1, preparationAge / (0.46 / 0.7)))
      actor.prepare(weight * weight * (3 - 2 * weight), preparationAge)
    }
    if (!combatEnabled() && (state === 'tell' || state === 'chooseDefense' ||
      state === 'defense' || state === 'feedback' || state === 'resolve')) {
      actor.idle()
      equipment.keepDuelStance()
      if (state === 'resolve' && impactApplied) advanceTurn()
      else phase('paused')
      return
    }
    if (state === 'tutorial' || state === 'ready' || state === 'tell' || state === 'chooseDefense' || state === 'defense' ||
      (state === 'feedback' && defense !== 'block') ||
      state === 'select' || (state === 'combo' && !hud.counterCombo) || state === 'paused') {
      equipment.keepDuelStance()
    }
    if (state === 'entry') {
      entryCamera(elapsed)
      if (previous < AVATAR_SHOT_AT - GUARD_POSE_PREROLL && elapsed >= AVATAR_SHOT_AT - GUARD_POSE_PREROLL) {
        void equipment.playDuelEntry(GUARD_POSE_DURATION)
      }
      if (previous < VOICE_AT && elapsed >= VOICE_AT) {
        actor.startDialogue(dragonAudio.duelChallenge.duration)
        AudioSource.playSound(voice, dragonAudio.duelChallenge.src)
        hud.subtitle = 'Do you really think you can fight?'
      }
      if (previous < AVATAR_SHOT_AT && elapsed >= AVATAR_SHOT_AT) {
        hud.subtitle = ''
        actor.idle()
      }
      if (elapsed >= ENTRY_SECONDS) { hud.subtitle = ''; actor.idle(); playerCamera(); phase('tutorial') }
    } else if (state === 'ready') {
      if (relicHealAt === undefined && (equipment.isInDuelStance() || elapsed >= 2.2)) {
        relicHealAt = elapsed
        player.healFromRelics()
      }
      if (relicHealAt !== undefined && elapsed - relicHealAt >= RELIC_HEAL_SEQUENCE && equipment.canReset()) openTurn()
    } else if (state === 'paused') {
      if (combatEnabled()) openTurn()
    } else if (state === 'tell' && elapsed >= DUEL_TELL_TIME) {
      hud.time = CHOICE_SECONDS
      phase('chooseDefense')
    } else if (state === 'chooseDefense') {
      hud.time = Math.max(0, CHOICE_SECONDS - elapsed)
      if (hud.time === 0) lockDefense('red')
    } else if (state === 'defense' && defense) {
      hud.time = Math.max(0, DEFENSE_SECONDS - elapsed)
      hud.cursor = cursorAt(elapsed, defense)
      if (hud.time === 0) lockDefense('red')
    } else if (state === 'feedback') {
      hud.flash = Math.floor(elapsed * 8) % 2 === 0
      if (elapsed >= 0.5) resolveDefense()
    }
    else if (state === 'resolve') {
      const beforeAttack = attackTime
      attackTime += dt
      const damageAt = attackContactAt(move, move === 'volley' && !nextAfterCounter ? 2 : 0)
      if (nextAfterCounter && !impactApplied) attackTime = Math.min(attackTime, damageAt)
      if (move === 'bite' && beforeAttack < BITE_RECOVERY_AT && attackTime >= BITE_RECOVERY_AT) actor.speed(0.5)
      const dodgeAt = attackContactAt(move) - 0.28
      if (!dodgeStarted && defense === 'dodge' && hud.grade === 'green' && attackTime >= dodgeAt) {
        dodgeStarted = true
        equipment.playDuelDodge(nextDodge)
        nextDodge = nextDodge === 'right' ? 'left' : 'right'
      }
      const perfectBlock = defense === 'block' && hud.grade === 'green'
      const feet = Transform.getOrNull(engine.PlayerEntity)?.position ?? arenaToScene(dragon.caldera, DUEL_PLAYER)
      const shieldFace = perfectBlock ? Vector3.add(feet, Vector3.create(-0.24, 1.27, 0.58)) : undefined
      if (shieldFace) {
        equipment.holdDuelBlock()
        blockEffects.update(feet, shieldFace, move, attackTime)
      }
      actor.attack(move, attackTime, pendingDamage === 0 && defense === 'dodge', shieldFace)
      if (defense === 'block' && (hud.grade === 'green' || hud.grade === 'orange')) {
        blockEffects.playContacts(move, beforeAttack, attackTime)
      }
      if (!impactApplied && attackTime >= damageAt) {
        impactApplied = true
        if (shieldEarnedOnImpact) {
          hud.shields++
          hud.shieldFlashAge = 0
          shieldEarnedOnImpact = false
        }
        if (nextAfterCounter) {
          counter.freeze()
          phase('counterFocus')
          return
        }
        if (shieldFace && move === 'bite') relicImpact.trigger(shieldFace, 7)
        if (defense === 'block') recoveryUntil = Math.max(recoveryUntil, attackTime + 0.55)
        if (pendingDamage > 0) {
          if (defense === 'block') equipment.letDuelHitInterruptGuard()
          player.apply(pendingDamage, player.health.current > pendingDamage, move !== 'bite')
          recoveryUntil = Math.max(recoveryUntil, attackTime + 1.55)
        }
        if (player.health.current <= 0) { defeat(); return }
      }
      if (attackTime >= recoveryUntil && equipment.canReset()) {
        equipment.keepDuelStance()
        actor.recoverToIdle()
        advanceTurn()
      }
    } else if (state === 'counterFocus') {
      if (counter.focus(elapsed)) beginCombo(true, true)
    } else if (state === 'counterPush') {
      if (counter.push(elapsed, previous)) void startShieldCounter()
    } else if (state === 'combo') {
      const duration = beatDuration()
      const beatAge = elapsed - beatStartedAt
      if (duration === undefined) {
        hud.comboResultAge = beatAge
        if (beatAge >= QTE_RESULT_SECONDS) resolveCombo()
      } else if (beatAge > duration + COMBO_WINDOW) nextBeat('Too Late')
      else {
        const untilWindow = duration - COMBO_WINDOW
        hud.beatReady = beatAge >= untilWindow
        hud.beat = hud.beatReady
          ? Math.min(1, BEAT_TARGET_START + (1 - BEAT_TARGET_START) * (beatAge - untilWindow) / (2 * COMBO_WINDOW))
          : BEAT_TARGET_START * beatAge / untilWindow
        hud.beatCountdown = Math.max(0, untilWindow - beatAge)
      }
    } else if (state === 'playerAction') {
      const contact = lightJump ? DUEL_LIGHT_JUMP_CONTACT : DUEL_LIGHT_BEAM_CONTACT
      if (!impactApplied && (equipment.duelLightElapsed() ?? elapsed - 0.45) >= contact) {
        impactApplied = true
        damageDragon(pendingDamage)
      }
      if (elapsed >= (lightJump ? 5.6 : 1.9)) {
        if (victoryQueued) victory()
        else { equipment.keepDuelStance(); actor.idle(); advanceTurn() }
      }
    } else if (state === 'shieldCounter') {
      counter.charge(elapsed)
      while (counterHits < SHIELD_COUNTER_SHOTS.length) {
        const shot = SHIELD_COUNTER_SHOTS[counterHits]
        if (elapsed < shot.time + shot.travel) break
        damageDragon(shieldCounterDamage(shot.damage, counterSuccessfulBeats), counterHits === 0 ? 3.25 : 1.45,
          counterHits === 0 ? 0.9 : 0.72)
        counterHits++
      }
      if (elapsed >= SHIELD_COUNTER_DURATION) {
        counter.stop()
        equipment.keepDuelStance()
        if (victoryQueued) victory()
        else { actor.idle(); advanceTurn() }
      }
    } else if (state === 'defeat') {
      if (elapsed >= defeatGroundAt) {
        defeatGroundAt = Infinity
        void triggerSceneEmote({ src: DEFEAT_GROUND_EMOTE, loop: true }).then(({ success }) => {
          if (!success) console.error('[Duel] Grounded defeat pose rejected')
        }).catch(error => console.error('[Duel] Grounded defeat pose unavailable', error))
      }
      if (defeatCamera) {
        const { feet, eye } = defeatCamera
        const t = Math.min(1, elapsed / DEFEAT_OVERHEAD_AT)
        const smooth = t * t * (3 - 2 * t)
        const pose = Transform.getMutable(camera)
        pose.position = Vector3.lerp(eye, Vector3.add(feet, Vector3.create(0, 9, -0.26)), smooth)
        pose.rotation = Quaternion.lookRotation(Vector3.subtract(Vector3.add(feet, Vector3.create(0, 0.55, 0)), pose.position))
      }
      hud.fade = elapsed >= DEFEAT_RESTART_AT ? 1 :
        Math.max(0, (elapsed - DEFEAT_OVERHEAD_AT) / (DEFEAT_RESTART_AT - DEFEAT_OVERHEAD_AT))
      hud.time = Math.max(0, DEFEAT_RESTART_AT - elapsed)
      if (!hud.restartVisible && elapsed >= DEFEAT_RESTART_AT) {
        hud.restartVisible = true
        AudioSource.playSound(defeatSound, DEFEAT_LAUGH)
      }
    } else if (state === 'finale') {
      const shot = finaleCamera(elapsed, combatEye, combatTarget)
      const plumeAt = FINALE_BREATH_AT
      if (previous < plumeAt && elapsed >= plumeAt) dragon.playAttackSound()
      if (elapsed >= plumeAt) {
        const dragonPoint = finaleFlightPosition(elapsed - FINALE_FLIGHT_AT)
        escape.fireAtWall(Vector3.add(dragonPoint, Vector3.create(0, 1.8, -1.6)), elapsed - plumeAt)
      }
      if (elapsed >= plumeAt) escape.update(dt)
      const blastFraming = smoothShot((elapsed - plumeAt) / 0.6) * (1 - smoothShot((elapsed - plumeAt - 1.3) / 1.15))
      shot.target = Vector3.lerp(shot.target, SMOKE_WALL, 0.48 * blastFraming)
      shot.eye.y += escape.shake()
      if (elapsed < plumeAt + 1.3) view(shot.eye, shot.target)
      else if (MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity === camera) {
        MainCamera.createOrReplace(engine.CameraEntity, {})
      }
      hud.bars = Math.min(shot.bars, 1 - smoothShot((elapsed - plumeAt - 1) / 0.65))
      if (previous < FINALE_COLLAPSE_IMPACT && elapsed >= FINALE_COLLAPSE_IMPACT) actor.burstCollapseDust()
      if (previous < FINALE_DIALOGUE_AT && elapsed >= FINALE_DIALOGUE_AT) {
        AudioSource.playSound(voice, dragonAudio.defeat)
      }
      if (previous < FINALE_FLIGHT_AT && elapsed >= FINALE_FLIGHT_AT) actor.finaleTakeoff()
      if (elapsed >= FINALE_FLIGHT_AT && elapsed < FINALE_RETURN_AT) {
        const flight = elapsed - FINALE_FLIGHT_AT
        if (previous - FINALE_FLIGHT_AT < FINALE_LIFTOFF && flight >= FINALE_LIFTOFF) actor.burstDepartureDust()
        actor.finaleFlight(finaleFlightPosition(flight), flight)
      }
      if (previous < FINALE_RETURN_AT && elapsed >= FINALE_RETURN_AT) actor.leaveArena()
      if (elapsed >= FINALE_RETURN_AT) {
        MainCamera.createOrReplace(engine.CameraEntity, {})
        equipment.stopDuelPose()
        unlock?.()
        unlock = undefined
        phase('escape')
      }
    } else if (state === 'escape') {
      escape.update(dt)
      if (player.health.current <= 0) { defeat(); return }
      const e = inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)
      const f = inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)
      if (e) escape.press('E')
      else if (f) escape.press('F')
      return
    }

    if (state !== hud.phase) return
    const e = inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)
    const f = inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)
    if (e) press('E')
    else if (f) press('F')
  })

  const canStartTest = () => hud.phase === 'waiting' && intro.canReplay() && dragon.isLoaded()
  return {
    hud, press, escape,
    playAgain: () => {
      if (hud.phase === 'escape' && escape.hud.playAgain && !restarting) {
        restarting = true
        void intro.replay('defeat').finally(() => { restarting = false })
      }
    },
    hasStartedArenaReveal: () => hud.phase === 'entry' && elapsed >= ARENA_REVEAL_AT,
    isFinaleTakeoffPlaying: () => hud.phase === 'finale' && elapsed >= FINALE_FLIGHT_AT && elapsed < FINALE_BREATH_AT,
    isFinaleBreathPlaying: () => hud.phase === 'finale' && elapsed >= FINALE_BREATH_AT && elapsed < FINALE_BREATH_AT + 1.18,
    isActive: () => hud.phase !== 'waiting',
    allowsEscapeLavaDamage: () => hud.phase === 'escape' &&
      (escape.hud.stage === 'rumble' || escape.hud.stage === 'approach' || escape.hud.stage === 'run'),
    canStartTest,
    startTest() { if (canStartTest()) void enter('test') },
    startFinaleTest() { if (canStartTest()) void enter('finale') },
    startEscapeTest() { if (canStartTest()) void enter('escape') },
    exitForReplay() {
      if (hud.phase !== 'waiting') reset()
    },
    restart
  }
}

export type Duel = ReturnType<typeof setupDuel>
