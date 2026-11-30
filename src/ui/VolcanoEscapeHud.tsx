/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { engine, UiCanvasInformation } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import type { Duel } from '../duel/duel'
import { LumierePanel } from './LumiereDialogue'
import { HudAction } from './HudAction'
import { ringTexture, ringUvs } from './duelTimingRing'
import { hudFrame, hudSilver, hudText, hudTitle } from './hudTheme'

const GOLD = Color4.create(1, 0.82, 0.53, 1)
const GREEN = Color4.create(0.22, 0.72, 0.39, 1)
const RED = Color4.create(0.77, 0.12, 0.14, 1)
const MUTED = Color4.create(0.34, 0.28, 0.24, 1)
const START = 0.63 / 1.18
const END = 1.11 / 1.18

export function VolcanoEscapeHud({ escape, mobile, onPlayAgain }: {
  escape: Duel['escape']; mobile: boolean; onPlayAgain: () => void
}) {
  const { stage, keys, results, progress, retry } = escape.hud
  if (escape.hud.playAgain) return <HudAction value="Play again" fontSize={24}
    uiTransform={{ positionType: 'absolute', position: { left: 40, top: '42%' }, width: 245, height: 62 }}
    onMouseDown={onPlayAgain} />
  if (escape.hud.letsGo) return <LumierePanel text={["Let's go!"]} mobile={mobile} />
  const countdown = escape.countdownLabel()
  if (countdown) return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '84%', position: { left: '8%', bottom: '9%' },
      alignItems: 'center', justifyContent: 'center', padding: { top: 26, bottom: 42, left: 28, right: 28 },
      pointerFilter: 'none' }} uiBackground={hudFrame('silver')}>
      <Label {...hudTitle} value={countdown} fontSize={42} color={hudSilver} textAlign="middle-center"
        uiTransform={{ width: '100%', height: 58 }} />
    </UiEntity>
  )
  const combo = stage === 'combo'
  const text = stage === 'instruction' ? 'Use the Light to escape the Darkness.' :
    stage === 'thanks' ? 'Thank you, brave one. There’s enough light in you to be worthy of these relics. But perhaps another time…' :
    stage === 'farewell' ? 'Thank you for bringing them back. Keep that light growing. We’ll meet again soon.' :
    combo ? retry ? 'Try again. Land at least three beats.' : 'Press each key when its ring reaches the green zone.' : ''
  if (!text) return null
  if (!combo) return <LumierePanel text={[text]} onContinue={() => escape.press('continue')} mobile={mobile} />
  const frame = Math.min(94, Math.max(40, (UiCanvasInformation.getOrNull(engine.RootEntity)?.width ?? 960) * 0.09))
  const ready = progress >= START && progress <= END
  const ringProgress = progress < START ? 0.75 * progress / START : 0.75 + 0.25 * (progress - START) / (END - START)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '84%', position: { left: '8%', bottom: '9%' },
      alignItems: 'center', flexDirection: 'column', padding: { top: 26, bottom: 42, left: 28, right: 28 },
      pointerFilter: 'none' }} uiBackground={hudFrame('silver')}>
      <Label {...hudTitle} value={combo ? 'Light Punch' : 'Lumière'} fontSize={32} color={hudSilver} textAlign="middle-center"
        uiTransform={{ width: '100%', height: 42, margin: { bottom: 12 } }} />
      <Label {...hudText} value={text} fontSize={22} color={hudSilver} textAlign="middle-center"
        uiTransform={{ width: '100%', minHeight: 30, margin: { bottom: 14 } }} />
      {combo && <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'center' }}>
        {keys.map((key, index) => {
          const active = index === results.length
          const result = index < results.length ? results[index] ? GREEN : RED : undefined
          return <UiEntity key={index} uiTransform={{ width: frame, height: frame + 34, alignItems: 'center',
            flexDirection: 'column', margin: { left: 6, right: 6 } }}>
            <UiEntity uiTransform={{ width: frame, height: frame, justifyContent: 'center', alignItems: 'center' }}
              uiBackground={{ texture: ringTexture, textureMode: 'stretch', uvs: ringUvs[240], color: result ?? MUTED }}>
              {active && <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 },
                width: '100%', height: '100%', pointerFilter: 'none' }}
                uiBackground={{ texture: ringTexture, textureMode: 'stretch',
                  uvs: ringUvs[Math.floor(Math.min(1, ringProgress) * 240)], color: ready ? GREEN : GOLD }} />}
              <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 },
                width: '100%', height: '100%', pointerFilter: 'none' }}
                uiBackground={{ texture: ringTexture, textureMode: 'stretch', uvs: ringUvs[241],
                  color: ready && active ? GREEN : hudSilver }} />
              <UiEntity uiTransform={{ width: frame * 0.46, height: frame * 0.46, justifyContent: 'center' }}
                uiBackground={{ color: result ?? (active && ready ? GREEN : MUTED) }}>
                <Label {...hudText} value={key} fontSize={Math.min(frame * 0.32, 28)} textAlign="middle-center" uiTransform={{ width: '100%' }} />
              </UiEntity>
            </UiEntity>
            {(active || result) && <Label {...hudText} value={result ? results[index] ? 'Good' : 'Miss' :
              ready ? 'NOW' : progress > END ? 'Late' : ((START - progress) * 1.18).toFixed(2) + ' s'}
              color={result ?? (ready ? GREEN : GOLD)} fontSize={18} textAlign="middle-center"
              uiTransform={{ width: '100%', height: 28, margin: { top: 6 } }} />}
          </UiEntity>
        })}
      </UiEntity>}
      {combo && mobile && <UiEntity uiTransform={{ flexDirection: 'row', justifyContent: 'center', margin: { top: 12 } }}>
        <HudAction value="E" fontSize={22} uiTransform={{ width: 86, height: 44, margin: { right: 8 } }} onMouseDown={() => escape.press('E')} />
        <HudAction value="F" fontSize={22} uiTransform={{ width: 86, height: 44 }} onMouseDown={() => escape.press('F')} />
      </UiEntity>}
    </UiEntity>
  )
}
