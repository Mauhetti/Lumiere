/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { engine, UiCanvasInformation } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { ArenaIntroLetterbox, ArenaSubtitle } from '../arenaIntro/Letterbox'
import { hudFlash, QTE_RESULT_SECONDS } from './hudReveal'
import { ringTexture, ringUvs } from './duelTimingRing'
import { VolcanoEscapeHud } from './VolcanoEscapeHud'
import type { Duel } from '../duel/duel'
import { ContinueAction, HudAction } from './HudAction'
import { basaltGauge, HUD_OUTLINE_WIDTH, hudEmber, hudFrame, hudSilver, hudSilverOutline, hudText, hudTitle } from './hudTheme'

const red = Color4.create(0.77, 0.12, 0.14, 1)
const orange = Color4.create(0.88, 0.42, 0.12, 1)
const green = Color4.create(0.22, 0.72, 0.39, 1)
const gold = Color4.create(1, 0.82, 0.53, 1)
const muted = Color4.create(0.26, 0.21, 0.19, 1)
const grades = { red, orange, green }
const moveName = { charged: 'Charged Breath', volley: 'Triple Breath', bite: 'Bite' }
const timingMarkers = Color4.create(0.7, 0.7, 0.72, 1)

export function DuelHud({ duel }: { duel: Duel }) {
  const { hud } = duel
  const phase = hud.phase
  if (phase === 'waiting' || phase === 'finished') return null
  if (phase === 'counterFocus' || phase === 'counterPush') return null
  if (phase === 'escape') return <VolcanoEscapeHud escape={duel.escape} mobile={hud.mobile} onPlayAgain={duel.playAgain} />
  if (phase === 'finale') return <ArenaIntroLetterbox hud={hud} />
  if (phase === 'entry') return hud.subtitle ? <ArenaSubtitle text={hud.subtitle} backdrop /> : null
  if (phase === 'defeat') {
    const titleWidth = Math.min(960, (UiCanvasInformation.getOrNull(engine.RootEntity)?.width ?? 800) * 0.72)
    return (
      <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute',
        position: { top: 0, left: 0 }, justifyContent: 'center', alignItems: 'center', flexDirection: 'column' }}
        uiBackground={{ color: Color4.create(0, 0, 0, hud.fade) }}>
        {hud.fade > 0 && <UiEntity uiTransform={{ width: titleWidth, height: titleWidth / 6,
          margin: { bottom: 28 }, pointerFilter: 'none' }}
          uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/Images/duel-game-over.png' },
            color: Color4.create(1, 1, 1, hud.fade) }} />}
        {hud.restartVisible && (
          <UiEntity uiTransform={{ width: 280, height: 110, flexDirection: 'column',
            padding: { top: 18, bottom: 18, left: 34, right: 34 },
            justifyContent: 'center', alignItems: 'center', pointerFilter: 'block' }}
            uiBackground={hudFrame('silver')} onMouseDown={() => { void duel.restart() }}>
            <Label {...hudText} value="Restart" color={hudSilver} fontSize={30} textAlign="middle-center"
              uiTransform={{ width: '100%', height: 34, pointerFilter: 'none' }} />
            {!hud.mobile && <Label {...hudText} value="PRESS E" color={hudSilver} fontSize={17} textAlign="middle-center"
              uiTransform={{ width: '100%', height: 22, margin: { top: 5 }, pointerFilter: 'none' }} />}
          </UiEntity>
        )}
      </UiEntity>
    )
  }
  if (phase === 'tutorial') {
    return (
      <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { left: 0, top: 0 },
        alignItems: 'center', justifyContent: 'center' }}>
      <UiEntity uiTransform={{ width: '86%', maxWidth: 1320, alignItems: 'center', flexDirection: 'column',
        padding: { top: 42, bottom: 68, left: 62, right: 62 } }} uiBackground={hudFrame('silver')}>
        <Label {...hudTitle} value="Relics of Light" color={gold} fontSize={49} textAlign="middle-center"
          uiTransform={{ width: '100%', height: 62 }} />
        <Label {...hudText} value="Two dragon turns, then one of yours." color={hudSilver} fontSize={25}
          textAlign="middle-center" uiTransform={{ width: '100%', height: 36, margin: { bottom: 22 } }} />
        {[
          { icon: 'duel-shield-charge.png', title: 'Defend', lines: [
            'E to block or F to dodge. Press the same key when the cursor reaches green.',
            'Three perfect blocks unlock Shield Counter. Orange keeps charges. Red clears them.'
          ] },
          { icon: 'hud-relic-gem.png', title: 'Attack', lines: [
            'Choose Light Jump or Light Beam, then hit the timed keys.',
            'Press when the ring turns green.'
          ] }
        ].map(({ icon, title, lines }) => (
          <UiEntity key={title} uiTransform={{ width: '100%', flexDirection: 'row', alignItems: 'center',
            padding: { top: 11, bottom: 13, left: 30, right: 30 }, margin: { bottom: 14 } }}
            uiBackground={{ color: Color4.create(0.36, 0.28, 0.22, 0.25) }}>
            <UiEntity uiTransform={{ width: 43, height: 43, margin: { right: 24 } }}
              uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/Images/' + icon }, color: gold }} />
            <UiEntity uiTransform={{ flexGrow: 1, flexDirection: 'column' }}>
              <Label {...hudTitle} value={title} color={gold} fontSize={27} uiTransform={{ height: 37 }} />
              {lines.map(line => <Label key={line} {...hudText} value={line} color={hudSilver}
                fontSize={23} uiTransform={{ height: 32 }} />)}
            </UiEntity>
          </UiEntity>
        ))}
        <ContinueAction mobile={hud.mobile} confirmed={hud.confirmFlash}
          onMouseDown={() => duel.press('continue')} />
      </UiEntity>
      </UiEntity>
    )
  }
  if (phase === 'select') return null
  const dragonWarning = phase === 'chooseDefense' || phase === 'defense' || phase === 'feedback'
  const gauge = phase === 'defense' || phase === 'feedback'
  const label = phase === 'paused' ? 'Combat mode paused' :
    phase === 'chooseDefense' || gauge ? moveName[hud.move] :
    phase === 'combo' ? (hud.counterCombo ? 'Shield Counter' : hud.lightJump ? 'Light Jump' : 'Light Beam') : ''
  const widths = hud.defense === 'block' ? [25, 16.5, 17, 16.5, 25] : [29, 0, 42, 0, 29]
  const result = hud.grade === 'green' ? (hud.defense === 'block' ? 'Perfect block' : 'Dodged') :
    hud.grade === 'orange' ? 'Partial block' : 'Missed'
  const comboComplete = phase === 'combo' && hud.comboIndex === hud.combo.length
  const flash = Color4.create(1, 1, 1, hudFlash(hud.comboResultAge, QTE_RESULT_SECONDS))
  const outlineOffset = -HUD_OUTLINE_WIDTH
  return (
    <UiEntity uiTransform={{ width: '64%', positionType: 'absolute',
      position: { left: '18%', bottom: phase === 'combo' ? HUD_OUTLINE_WIDTH + 6 : '7%' },
      alignItems: 'center', flexDirection: 'column', pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ height: 68, alignItems: 'center', flexDirection: 'row', padding: { left: 34, right: 34, top: 14, bottom: 14 } }}
        uiBackground={hudFrame('silver')}>
        <Label {...hudText} value={hud.turn === 3 || (phase === 'combo' && hud.counterCombo)
          ? 'Your turn' : 'Dragon turn ' + hud.turn + ' / 2'} fontSize={24}
          uiTransform={{ margin: { right: 22 } }} />
        {[1, 2, 3].map((charge) => {
          const acquired = charge <= hud.shields
          const flashing = acquired && charge === hud.shields && hud.shieldFlashAge < 1.2
          const wave = flashing ? 0.5 + 0.5 * Math.cos(hud.shieldFlashAge * Math.PI * 5) : 0
          const size = flashing ? 30 * (1 + Math.max(0, 1 - hud.shieldFlashAge / 0.3)) : 30
          const texture = { src: 'assets/Images/duel-shield-charge.png' }
          return (
            <UiEntity key={charge} uiTransform={{ width: 34, height: 34, margin: { left: 4 },
              alignItems: 'center', justifyContent: 'center' }}>
              {acquired && <UiEntity uiTransform={{ width: size + 5, height: size + 5, positionType: 'absolute',
                position: { left: (29 - size) / 2, top: (29 - size) / 2 } }}
                uiBackground={{ textureMode: 'stretch', texture, color: Color4.create(1, 1, 1, 0.2 * (flashing ? wave : 1)) }} />}
              <UiEntity uiTransform={{ width: size, height: size, positionType: 'absolute',
                position: { left: (34 - size) / 2, top: (34 - size) / 2 } }}
                uiBackground={{ textureMode: 'stretch', texture,
                  color: acquired ? Color4.create(1, 1, 1, flashing ? 0.24 + 0.76 * wave : 1) : muted }} />
            </UiEntity>
          )
        })}
        <Label {...hudText} value="Land 3 perfect blocks to unlock Shield Counter" fontSize={19}
          uiTransform={{ margin: { left: 18 } }} />
      </UiEntity>
      {label && (
        <UiEntity uiTransform={{ width: '100%', minHeight: 100, flexDirection: 'column',
          margin: phase === 'combo' ? { top: HUD_OUTLINE_WIDTH + 4 } : undefined,
          alignItems: 'center', padding: { top: 26, bottom: 42, left: 32, right: 32 } }} uiBackground={hudFrame(dragonWarning ? 'basalt' : 'silver')}>
          {comboComplete && <UiEntity uiTransform={{ positionType: 'absolute', pointerFilter: 'none',
            position: { top: outlineOffset, right: outlineOffset, bottom: outlineOffset, left: outlineOffset }
          }} uiBackground={hudSilverOutline(flash)} />}
          <Label {...hudTitle} value={label} color={dragonWarning ? hudEmber : hudSilver}
            fontSize={dragonWarning ? 44 : 32} textAlign="middle-center" uiTransform={{ margin: { bottom: 8 } }} />
          {phase === 'combo' &&
            <Label {...hudText} value="Push the key at the right moment to launch your attack"
              fontSize={22} textAlign="middle-center" />}
          {(phase === 'chooseDefense' || phase === 'defense') &&
            <Label {...hudText} value={hud.time.toFixed(1) + ' s'} fontSize={23} textAlign="middle-center"
              uiTransform={phase === 'chooseDefense' ? { margin: { top: 12 } } : undefined} />}
          {phase === 'chooseDefense' && (
            <UiEntity uiTransform={{ flexDirection: 'row',
              margin: { top: 14, bottom: 20 } }}>
              <HudAction value="E  Block" fontSize={24} confirmed={hud.confirmed === 'E' ? hud.confirmFlash : 0}
                uiTransform={{ width: 210, height: 64 }} onMouseDown={() => duel.press('E')} />
              <HudAction value="F  Dodge" fontSize={27} confirmed={hud.confirmed === 'F' ? hud.confirmFlash : 0}
                uiTransform={{ width: 210, height: 64, margin: { left: 25 } }} onMouseDown={() => duel.press('F')} />
            </UiEntity>
          )}
          {phase === 'chooseDefense' && <Label {...hudText} value="Block to earn shield charges. Dodge for an easier timing window."
            fontSize={22} textAlign="middle-center" />}
          {gauge && (
            <UiEntity uiTransform={{ width: '85%', height: 31, flexDirection: 'row', margin: { top: 8 } }}>
              {widths.map((width, i) => width > 0 && <UiEntity key={i}
                uiTransform={{ width: `${width}%`, height: '100%' }}
                uiBackground={{ color: [basaltGauge.ember, basaltGauge.amber, basaltGauge.jade,
                  basaltGauge.amber, basaltGauge.ember][i] }} />)}
              {(phase === 'defense' || hud.flash) && <UiEntity uiTransform={{ positionType: 'absolute',
                position: { left: `${hud.cursor * 100}%`, top: -6 }, margin: { left: -3 }, width: 6, height: 43 }}
                uiBackground={{ color: Color4.White() }} />}
            </UiEntity>
          )}
          {phase === 'feedback' && <Label {...hudText} value={result} color={grades[hud.grade]} fontSize={27}
            uiTransform={{ margin: { top: 12 } }} />}
          {phase === 'defense' && <HudAction value={hud.defense === 'block' ? 'E  Confirm block' : 'F  Confirm dodge'}
            confirmed={hud.confirmFlash}
            fontSize={25} uiTransform={{ width: 290, height: 72, margin: { top: 26, bottom: 12 },
              padding: { top: 16, bottom: 16, left: 22, right: 22 } }}
            onMouseDown={() => duel.press(hud.defense === 'block' ? 'E' : 'F')} />}
          {phase === 'combo' && (
            <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'flex-start', height: 148, margin: { top: 16 } }}>
              {hud.combo.map((key, index) => {
                const grade = hud.comboResults[index]
                const active = index === hud.comboIndex
                const result = grade === 'Good' ? green : grade ? red : undefined
                const color = result ?? (active && hud.beatReady ? green : muted)
                return <UiEntity key={index} uiTransform={{ width: 108, height: 148, margin: { left: 12, right: 12 },
                  flexDirection: 'column', alignItems: 'center' }}>
                  <UiEntity uiTransform={{ width: 104, height: 104, alignItems: 'center', justifyContent: 'center' }}
                    uiBackground={{ texture: ringTexture, textureMode: 'stretch', uvs: ringUvs[240], color: result ?? muted }}>
                    {active && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 },
                      width: '100%', height: '100%', pointerFilter: 'none' }}
                      uiBackground={{ texture: ringTexture, textureMode: 'stretch',
                        uvs: ringUvs[Math.floor(hud.beat * 240)], color: gold }} />}
                    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 },
                      width: '100%', height: '100%', pointerFilter: 'none' }}
                      uiBackground={{ texture: ringTexture, textureMode: 'stretch', uvs: ringUvs[241],
                        color: active && hud.beatReady ? green : timingMarkers }} />
                    <UiEntity uiTransform={{ width: 48, height: 48, justifyContent: 'center',
                      pointerFilter: active ? 'block' : 'none' }} uiBackground={{ color }}
                      onMouseDown={active ? () => duel.press(key) : undefined}>
                      <Label {...hudText} value={key} textAlign="middle-center" fontSize={30} uiTransform={{ width: '100%' }} />
                    </UiEntity>
                  </UiEntity>
                  {active && <Label {...hudText} value={hud.beatReady ? 'NOW' : hud.beatCountdown.toFixed(2) + ' s'}
                    color={hud.beatReady ? green : gold} fontSize={24} textAlign="middle-center"
                    uiTransform={{ width: '100%', height: 30, margin: { top: 9 }, pointerFilter: 'none' }} />}
                  {grade && <Label {...hudText} value={grade === 'Wrong Key' ? 'Wrong\nKey' : grade}
                    color={grade === 'Good' ? green : grade === 'Too Early' ? Color4.White() : Color4.create(1, 0.38, 0.32, 1)}
                    fontSize={19} textAlign="middle-center"
                    uiTransform={{ width: '100%', height: 43, margin: { top: 3 }, pointerFilter: 'none' }} />}
                </UiEntity>
              })}
            </UiEntity>
          )}
        </UiEntity>
      )}
    </UiEntity>
  )
}
