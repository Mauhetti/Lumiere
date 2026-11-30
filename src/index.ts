import { setupArenaMosaic } from './arena/arenaMosaic'
import { setupCalderaLava } from './arena/calderaLava'
import { setupLavaHazard } from './arena/lavaHazard'
import { setupLavaAmbience } from './arena/lavaAmbience'
import { setupVolcanoAmbient } from './arena/volcanoAmbient'
import { setupArenaIntro } from './arenaIntro'
import type { ArenaIntro } from './arenaIntro'
import { setupDragonEncounter } from './dragon/dragonEncounter'
import { setupRelicFight } from './dragon/relicFight'
import { createRelicGuidance } from './dragon/relicGuidance'
import { setupDuel } from './duel/duel'
import type { Duel } from './duel/duel'
import { setupPlayerCombatEquipment } from './player/playerCombatEquipment'
import type { PlayerCombatEquipment } from './player/playerCombatEquipment'
import { createPlayerHit } from './player/playerHit'
import { applyPlayerInput } from './player/playerInput'
import { connectSceneDemo } from './sceneDemo'
import { setupSoloVolcano } from './arena/soloVolcano'
import { setupLumiere } from './arena/lumiere'
import { setupLumiereAmbience } from './arena/lumiereAmbience'
import { setupSoundtrack } from './arena/soundtrack'
import { setupDragonStones } from './stones/dragonStones'
import { setupUi } from './ui'

export function main() {
  applyPlayerInput()
  const player = createPlayerHit()
  const guidance = createRelicGuidance()

  // Some systems consult one another at runtime. Optional links keep setup safe before all systems are registered.
  const scene: {
    equipment?: PlayerCombatEquipment
    stones?: ReturnType<typeof setupDragonStones>
    intro?: ArenaIntro
    relicFight?: ReturnType<typeof setupRelicFight>
    duel?: Duel
    publishDemo?: ReturnType<typeof connectSceneDemo>['publish']
  } = {}

  const introBusy = () => scene.intro?.isBusy() ?? false
  const duelActive = () => scene.duel?.isActive() ?? false
  const dragonPaused = () => guidance.isPaused() || (scene.relicFight?.cue.pausesCombat() ?? false)
  const stonesPaused = () => guidance.isPaused() || (scene.relicFight?.cue.isPlaying() ?? false)
  const stoneInputBlocked = () => introBusy() || duelActive() || stonesPaused()
  // Intro playback suppresses lava damage, whereas pending resets only suppress stone input.
  const lavaDamageBlocked = () => (scene.intro?.isPlaying() ?? false) || stonesPaused() ||
    (duelActive() && !scene.duel?.allowsEscapeLavaDamage())

  const dragon = setupDragonEncounter({
    takeDamage: player.apply,
    ignite: player.ignite,
    tryParry: (source) => scene.equipment?.tryParryBreath(source) ?? false,
    isAboveGroundFire: () => scene.equipment?.isAboveGroundFire() ?? false,
    isHoldingStone: () => scene.stones?.isHoldingStone() ?? false,
    isDuelActive: duelActive,
    isTutorialPaused: dragonPaused,
    onRelicSweep: guidance.showSweep,
    onJumpLanding() {
      scene.stones?.dropHeldStone()
      guidance.showLanding()
    },
    onJumpLandingHit(direct) {
      player.apply(direct ? 25 : 5, false, false)
      if (direct) {
        scene.equipment?.cancelRelicPickup()
        player.knockDown()
      }
    },
    isClaimingRelics: () => !!scene.equipment &&
      (scene.equipment.isPickingUpRelics() || scene.equipment.collected() === 2),
    isRoutineEnabled: () => scene.relicFight?.isActive() ?? false
  })

  const { caldera } = dragon
  setupLavaAmbience(caldera, dragon.fireSoundVolumeAt)
  const { setBridgeEmbers, setChimneyDescent, setLavaTurbulence, lavaPoolRise } = setupCalderaLava(caldera)
  setupArenaMosaic(caldera)

  const stones = scene.stones = setupDragonStones(dragon, stoneInputBlocked, {
    pickup: () => scene.publishDemo?.('stonePickup'),
    drop: () => scene.publishDemo?.('stoneDrop'),
    launch: (start, end) => scene.publishDemo?.('stone', start, end),
    hit: () => scene.relicFight?.registerStoneHit()
  }, () => scene.equipment?.canInteractWithRelics() ?? false, stonesPaused,
  () => !player.isKnockedDown() && (scene.relicFight?.canPickUpStone() ?? false))

  const equipment = scene.equipment = setupPlayerCombatEquipment(caldera, introBusy,
    (cue, emoteUrn) => scene.publishDemo?.(cue, undefined, undefined, emoteUrn),
    () => !player.isKnockedDown() && (scene.relicFight?.canGrabRelics() ?? false),
    stones.dropHeldStone)

  const resetLavaHazard = setupLavaHazard(caldera, player.apply, lavaDamageBlocked, () => player.health.current, lavaPoolRise)
  const clearDemoEffects = () => {
    stones.clearRemoteEffects()
    equipment.clearRemoteEffects()
  }
  const { isSolo, setLocalAvatarHidden } = setupSoloVolcano(caldera, clearDemoEffects)
  const intro = scene.intro = setupArenaIntro(dragon, stones, equipment, setBridgeEmbers, () => {
    scene.duel?.exitForReplay()
    scene.relicFight?.reset()
    player.reset()
    resetLavaHazard()
    guidance.reset()
    lumiere.reset()
  }, duelActive, setLocalAvatarHidden)

  const relicFight = scene.relicFight = setupRelicFight(dragon, {
    ready: () => intro.hasFinished() && !intro.isBusy(),
    hasRelics: equipment.hasCombatControls,
    isAlive: () => player.health.current > 0,
    holdingStone: stones.isHoldingStone
  })

  const duel = scene.duel = setupDuel(dragon, equipment, player, intro, relicFight.isEnabled, clearDemoEffects, setChimneyDescent, setLavaTurbulence)
  setupSoundtrack(caldera, intro, duel, equipment)
  const lumiere = setupLumiere(caldera, () => !intro.isBusy() && !duel.isActive() && player.health.current > 0,
    () => !duel.escape.replacesEntranceLumiere())
  setupLumiereAmbience(() => [lumiere.soundPosition(), ...duel.escape.lumiereSoundPositions()],
    () => lumiere.isSpeaking() || duel.escape.isLumiereSpeaking())

  setupVolcanoAmbient(caldera)

  // Subscribe only after the demo adapter has all the scene controllers.
  const demo = connectSceneDemo({ dragon, stones, equipment, intro, duel, relicFight, guidance, isSolo })
  scene.publishDemo = demo.publish

  setupUi({
    controls: {
      health: dragon.health,
      isAttacking: dragon.isAttacking,
      isJumping: dragon.isJumping,
      isPreparingJump: dragon.isPreparingJump,
      canAttack: dragon.canAttack,
      canRoar: dragon.canRoar,
      onAttack: () => demo.runDragonAction('attack'),
      onJumpAttack: () => demo.runDragonAction('jump'),
      onRelicSweep: () => demo.runDragonAction('relicSweep'),
      onRoar: (low) => demo.runDragonAction(low ? 'lowRoar' : 'roar'),
      isCombatModeEnabled: relicFight.isEnabled,
      toggleCombatMode: demo.toggleCombatMode,
      startQteTest: demo.startQteTest,
      startFinaleTest: demo.startFinaleTest,
      startEscapeTest: demo.startEscapeTest
    },
    playerHealth: player.health,
    stones,
    equipment,
    intro,
    duel,
    guidance,
    relicFight,
    lumiere,
    canUseDevView: demo.canUseDevView,
    teleportToArenaCenter: demo.teleportToArenaCenter,
    resetEveryone: demo.resetEveryone
  })
}
