/** @jsx ReactEcs.createElement */
// Scene UI entry point. The Creator Hub UI editor regenerates this file (no backup) whenever src/ui/ contains
// a UI component file, so don't put logic here: put each UI in its own file that exports a component with the
// same name as the file (for example `export const MyHud` in src/ui/MyHud.tsx) and only render it from here.
import ReactEcs, { Button, Label, ReactEcsRenderer, ScreenInsetArea, UiEntity } from '@dcl/sdk/react-ecs'
import { getPlayer } from '@dcl/sdk/src/players'
import { engine } from '@dcl/sdk/ecs'
import type { PlayerHealth } from '../player/playerHealth'
import type { PlayerCombatEquipment } from '../player/playerCombatEquipment'
import type { ArenaIntro } from '../arenaIntro'
import { ArenaIntroLetterbox, ArenaSubtitle } from '../arenaIntro/Letterbox'
import { DragonCombatHud } from './DragonCombatHud'
import { dragonAnnouncementTop } from './dragonHudLayout'
import { PlayerCombatAnimationHud } from './PlayerCombatAnimationHud'
import { PlayerHealthBar, PlayerObjectives } from './PlayerHealthBar'
import { DamageVignette } from './DamageVignette'
import { DuelHud } from './DuelHud'
import type { Duel } from '../duel/duel'
import { RelicGuidanceHud } from './RelicGuidanceHud'
import type { RelicGuidance } from '../dragon/relicGuidance'
import type { setupRelicFight } from '../dragon/relicFight'
import { createHealthBarMotion } from './healthBarMotion'
import { createHudReveal, hudFlash } from './hudReveal'
import { DevViewSwitch } from './DevViewSwitch'
import { ContinueAction } from './HudAction'
import { LumiereDialogue } from './LumiereDialogue'
import type { Lumiere } from '../arena/lumiere'
import { hudEmber, hudFrame, hudSilver, hudText, hudTitle } from './hudTheme'

type SceneUiOptions = {
  controls: {
    isAttacking: () => boolean
    isJumping: () => boolean
    isPreparingJump: () => boolean
    canAttack: () => boolean
    onAttack: () => void
    onJumpAttack: () => void
    onRelicSweep: () => void
    canRoar: () => boolean
    onRoar: (low: boolean) => void
    isCombatModeEnabled: () => boolean
    toggleCombatMode: () => void
    startQteTest: () => void
    startFinaleTest: () => void
    startEscapeTest: () => void
    health: { current: number; max: number }
  }
  playerHealth: Readonly<PlayerHealth>
  stones: {
    isAiming(): boolean
    chargeProgress(): number | null
    releasedCharge(): { power: number; progress: number } | undefined
    hint(): string
  }
  equipment: PlayerCombatEquipment
  intro: ArenaIntro
  duel: Duel
  guidance: RelicGuidance
  relicFight: ReturnType<typeof setupRelicFight>
  lumiere: Lumiere
  canUseDevView: () => boolean
  teleportToArenaCenter: () => Promise<void>
  resetEveryone: () => void
}

export function setupUi({
  controls, playerHealth, stones, equipment, intro, duel, guidance, relicFight, lumiere,
  canUseDevView, teleportToArenaCenter, resetEveryone
}: SceneUiOptions) {
  let devViewEnabled = true
  const showTestButtons = () => devViewEnabled && canUseDevView()
  const toggleDevView = () => {
    if (canUseDevView()) devViewEnabled = !devViewEnabled
  }
  const playerMotion = createHealthBarMotion(playerHealth)
  const dragonMotion = createHealthBarMotion(controls.health)
  const showDragonHealth = () => !['finished', 'escape'].includes(duel.hud.phase) && (intro.hasFinished() || duel.isActive())
  const showPlayerHealth = () => intro.hud.dragonIntroCompleted &&
    duel.hud.phase !== 'finished' && duel.hud.phase !== 'finale' &&
    !['thanks', 'return', 'farewell', 'done'].includes(duel.escape.hud.stage)
  const showCollect = () => duel.hud.phase !== 'escape' && intro.hud.relicsAcknowledged && equipment.collected() < 2
  const showEnterVolcano = () => lumiere.hasConfirmed() && !intro.isPlaying() &&
    !intro.hasPresentedRelics() && !intro.hasPassedCorridorThreat() && !duel.isActive()
  const showDistract = () => showCollect() && guidance.showDistractObjective()
  const showStoneProgress = () => showDragonHealth() && !intro.isPlaying() &&
    duel.hud.phase === 'waiting' && showCollect() &&
    (relicFight.showStoneProgress() || guidance.isPaused() || showDistract())
  const collectReveal = createHudReveal()
  const enterVolcanoReveal = createHudReveal()
  const escapeReveal = createHudReveal()
  const distractReveal = createHudReveal()
  const playerHealthReveal = createHudReveal()
  let stoneFlashAge = 3
  let stonesWereVisible = false
  let guidanceWasPaused = false
  let previousStoneHits = 0
  const stoneHitAges: number[] = []
  engine.addSystem((dt) => {
    playerMotion.update(dt, showPlayerHealth())
    dragonMotion.update(dt, showDragonHealth() && !intro.isPlaying())
    collectReveal.update(dt, showCollect())
    enterVolcanoReveal.update(dt, showEnterVolcano())
    escapeReveal.update(dt, duel.hud.phase === 'escape' && duel.escape.showObjective())
    distractReveal.update(dt, showDistract())
    playerHealthReveal.update(dt, showPlayerHealth())
    const stonesVisible = showStoneProgress()
    const hits = relicFight.stoneHits()
    if (hits < previousStoneHits) stoneHitAges.length = hits
    for (let index = 0; index < hits; index++) {
      stoneHitAges[index] = index >= previousStoneHits ? 0 :
        Math.min(0.75, (stoneHitAges[index] ?? 0) + (stonesVisible ? dt : 0))
    }
    previousStoneHits = hits
    const guidancePaused = guidance.isPaused()
    stoneFlashAge = stonesVisible && (!stonesWereVisible || (guidancePaused && !guidanceWasPaused))
      ? 0 : Math.min(3, stoneFlashAge + dt)
    stonesWereVisible = stonesVisible
    guidanceWasPaused = guidancePaused
  })
  ReactEcsRenderer.setUiRenderer(
    () => duel.hud.phase === 'defeat' ? <DuelHud duel={duel} /> : (
      <UiEntity uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }}>
      {!intro.isPlaying() && intro.hud.subtitle && <ArenaSubtitle text={intro.hud.subtitle} speaker="Unknown voice" backdrop />}
      {intro.isPlaying() ? <ArenaIntroLetterbox hud={intro.hud} /> : duel.hud.phase === 'finale' ? <DuelHud duel={duel} /> : (
        <ScreenInsetArea>
        {(controls.isPreparingJump() || (controls.isAttacking() && !controls.isJumping())) && !guidance.showRunHint() && (
          <UiEntity
            uiTransform={{
              positionType: 'absolute',
              position: { top: dragonAnnouncementTop(showDragonHealth(), showStoneProgress()), left: '11%' },
              width: '78%',
              height: 62,
              padding: { top: 10, bottom: 10, left: 24, right: 24 },
              pointerFilter: 'none'
            }}
            uiBackground={hudFrame('basalt')}
          >
            <Label
              {...hudTitle}
              uiTransform={{ width: '100%', height: '100%' }}
              value={controls.isPreparingJump()
                ? 'The dragon is preparing a jump'
                : 'The dragon is attacking! Dodge its fiery breath!'}
              color={hudEmber}
              fontSize={22.5}
              textAlign="middle-center"
              textWrap="nowrap"
            />
          </UiEntity>
        )}
        {showTestButtons() && (
          <UiEntity uiTransform={{
            positionType: 'absolute', position: { top: 0, left: 0 },
            width: '100%', height: '100%', pointerFilter: 'none'
          }}>
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 24, right: 24 } }}
              value={controls.isAttacking() ? 'Attack in progress…' : 'Test Flying Attack'}
              fontSize={11}
              textWrap="nowrap"
              disabled={!controls.canAttack()}
              onMouseDown={() => { if (showTestButtons()) controls.onAttack() }}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 56, right: 24 } }}
              value="Roar 1"
              fontSize={13}
              disabled={!controls.canRoar()}
              onMouseDown={() => { if (showTestButtons()) controls.onRoar(false) }}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 88, right: 24 } }}
              value="Low Roar"
              fontSize={13}
              disabled={!controls.canRoar()}
              onMouseDown={() => { if (showTestButtons()) controls.onRoar(true) }}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 120, right: 24 } }}
              value="Jump Attack"
              fontSize={13}
              disabled={!controls.canAttack()}
              onMouseDown={() => { if (showTestButtons()) controls.onJumpAttack() }}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 152, right: 24 } }}
              value="Replay Intro"
              fontSize={13}
              disabled={intro.isBusy() || equipment.isDashing()}
              onMouseDown={() => { if (showTestButtons()) void intro.replay() }}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 184, right: 24 } }}
              value="TP to Arena Center"
              fontSize={12}
              disabled={intro.isBusy() || equipment.isDashing() || duel.isActive()}
              onMouseDown={() => { void teleportToArenaCenter() }}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 216, right: 24 } }}
              value="Send Everyone to Spawn"
              fontSize={12}
              disabled={intro.isBusy() || equipment.isDashing() || duel.isActive()}
              onMouseDown={resetEveryone}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 248, right: 24 } }}
              value="Fire Sweep"
              fontSize={12}
              disabled={!controls.canRoar()}
              onMouseDown={() => { if (showTestButtons()) controls.onRelicSweep() }}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 280, right: 24 } }}
              value={controls.isCombatModeEnabled() ? 'Combat Mode ON' : 'Combat Mode OFF'}
              fontSize={12}
              onMouseDown={controls.toggleCombatMode}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 312, right: 24 } }}
              value="Test QTE Duel"
              fontSize={12}
              disabled={guidance.isPaused() || !duel.canStartTest()}
              onMouseDown={controls.startQteTest}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 344, right: 24 } }}
              value="Test Dragon Finale"
              fontSize={12}
              disabled={guidance.isPaused() || !duel.canStartTest()}
              onMouseDown={controls.startFinaleTest}
            />
            <Button
              uiTransform={{ width: 150, height: 26, positionType: 'absolute', position: { top: 376, right: 24 } }}
              value="Test Volcano Escape"
              fontSize={12}
              disabled={guidance.isPaused() || !duel.canStartTest()}
              onMouseDown={controls.startEscapeTest}
            />
          </UiEntity>
        )}
        <DragonCombatHud
          showHealth={showDragonHealth()}
          stoneHits={showStoneProgress() ? relicFight.stoneHits() : undefined}
          stoneHitAges={stoneHitAges}
          stoneFlash={stoneFlashAge < 3 ? 0.8 * Math.sin(stoneFlashAge * Math.PI * 2) ** 2 : 0}
          healthMotion={dragonMotion.state}
          current={controls.health.current}
          max={controls.health.max}
          aiming={stones.isAiming()}
          charge={stones.chargeProgress()}
          releasedCharge={stones.releasedCharge()}
          hint={stones.hint()}
        />
        {!duel.isActive() && <PlayerCombatAnimationHud equipment={equipment} showTestButtons={showTestButtons} />}
        <DuelHud duel={duel} />
        {!duel.isActive() && <RelicGuidanceHud guidance={guidance}
          announcementTop={dragonAnnouncementTop(showDragonHealth(), showStoneProgress())} />}
        </ScreenInsetArea>
      )}
      <PlayerObjectives escapeFlash={duel.hud.phase === 'escape' && duel.escape.showObjective() ? escapeReveal.opacity() : undefined}
        enterFlash={showEnterVolcano() ? enterVolcanoReveal.opacity() : undefined}
        collectFlash={showCollect() ? collectReveal.opacity() : undefined}
        distractFlash={showDistract() ? distractReveal.opacity() : undefined} />
      {showPlayerHealth() &&
        <PlayerHealthBar health={playerHealth} playerName={getPlayer()?.name || 'Player'}
          motion={playerMotion.state} relicsCollected={equipment.collected()} revealFlash={playerHealthReveal.opacity()} />}
      {relicFight.cue.hud.subtitle && <ArenaSubtitle text={relicFight.cue.hud.subtitle} />}
      {playerHealth.damageFlash > 0 && <DamageVignette />}
      {intro.hud.relicTitle && (
        <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: '14%', left: '25%' },
          width: '50%', minHeight: 220, padding: { top: 23, bottom: 47, left: 58, right: 58 },
          flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
          uiBackground={hudFrame('silver')}>
          <Label {...hudTitle} value="Relics of Light" color={hudSilver} fontSize={35} textAlign="middle-center"
            uiTransform={{ width: '100%', height: 42, margin: { bottom: 5 } }} />
          <Label {...hudText} value="Give light power to the brave who wear them"
            color={hudSilver} fontSize={25} textAlign="middle-center"
            uiTransform={{ width: '100%', height: 32 }} />
          <ContinueAction onMouseDown={intro.continueRelics} confirmed={intro.hud.relicConfirming ? hudFlash(intro.hud.relicConfirmAge) : 0} />
        </UiEntity>
      )}
      <LumiereDialogue lumiere={lumiere} />
      {canUseDevView() && <DevViewSwitch enabled={devViewEnabled} toggle={toggleDevView} />}
      </UiEntity>
    ),
    { virtualWidth: 1920, virtualHeight: 1080 }
  )
}
