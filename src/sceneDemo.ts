import { Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { ARENA_CENTER_Z, arenaToScene } from './arena/arenaSpace'
import type { ArenaIntro } from './arenaIntro'
import { canUseTestControls, createDemoMultiplayer, setDemoAttackTarget } from './demoMultiplayer'
import type { setupDragonEncounter } from './dragon/dragonEncounter'
import type { setupRelicFight } from './dragon/relicFight'
import type { RelicGuidance } from './dragon/relicGuidance'
import type { Duel } from './duel/duel'
import type { PlayerCombatEquipment } from './player/playerCombatEquipment'
import type { setupDragonStones } from './stones/dragonStones'

export function connectSceneDemo({ dragon, stones, equipment, intro, duel, relicFight, guidance, isSolo }: {
  dragon: ReturnType<typeof setupDragonEncounter>
  stones: ReturnType<typeof setupDragonStones>
  equipment: PlayerCombatEquipment
  intro: ArenaIntro
  duel: Duel
  relicFight: ReturnType<typeof setupRelicFight>
  guidance: RelicGuidance
  isSolo: () => boolean
}) {
  const dragonActions = {
    attack: dragon.onAttack,
    jump: dragon.onJumpAttack,
    roar: () => dragon.onRoar(false),
    lowRoar: () => dragon.onRoar(true),
    relicSweep: dragon.onRelicSweep
  }

  function performDragonAction(cue: keyof typeof dragonActions, sender?: string) {
    if ((cue === 'attack' || cue === 'jump') && dragon.canAttack()) setDemoAttackTarget(sender)
    return dragonActions[cue]()
  }

  const isDemoShared = () => !isSolo() && !duel.isActive()
  const send = createDemoMultiplayer((cue, sender, point, end, emoteUrn) => {
    if (!isDemoShared()) return
    switch (cue) {
      case 'reset':
        setDemoAttackTarget()
        void intro.replay('group')
        break
      case 'stone':
        if (point && end) stones.showRemoteThrow(sender, point, end)
        break
      case 'stonePickup':
        stones.showRemotePickup(sender)
        break
      case 'stoneDrop':
        stones.showRemoteDrop(sender)
        break
      case 'attack':
      case 'jump':
      case 'roar':
      case 'lowRoar':
      case 'relicSweep':
        performDragonAction(cue, sender)
        break
      default:
        equipment.showRemoteAction(cue, sender, emoteUrn)
    }
  })

  const publish: typeof send = (...args) => { if (isDemoShared()) send(...args) }
  const canResetDemo = () => canUseTestControls() && intro.canReplay() && !duel.isActive()

  return {
    publish,
    canUseDevView: canUseTestControls,
    runDragonAction(cue: keyof typeof dragonActions) {
      if (canUseTestControls() && performDragonAction(cue)) publish(cue)
    },
    toggleCombatMode() {
      if (canUseTestControls()) relicFight.toggle()
    },
    startQteTest() {
      if (!canUseTestControls() || guidance.isPaused() || !duel.canStartTest()) return
      if (!relicFight.isEnabled()) relicFight.toggle()
      duel.startTest()
    },
    startFinaleTest() {
      if (!canUseTestControls() || guidance.isPaused()) return
      duel.startFinaleTest()
    },
    startEscapeTest() {
      if (!canUseTestControls() || guidance.isPaused()) return
      duel.startEscapeTest()
    },
    async teleportToArenaCenter() {
      if (!canResetDemo()) return
      try {
        const { success } = await movePlayerTo({
          newRelativePosition: arenaToScene(dragon.caldera, Vector3.create(0, 4.5, ARENA_CENTER_Z))
        })
        if (!success) console.error('[Dev] Could not teleport to the arena center')
      } catch (error) {
        console.error('[Dev] Arena teleport failed', error)
      }
    },
    resetEveryone() {
      if (!canResetDemo()) return
      const shared = isDemoShared()
      void intro.replay(shared ? 'group' : 'local').then((success) => {
        if (success && shared) publish('reset')
      })
    }
  }
}
