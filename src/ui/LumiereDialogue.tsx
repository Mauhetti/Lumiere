/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import type { Lumiere } from '../arena/lumiere'
import { ContinueAction } from './HudAction'
import { hudFrame, hudText, hudTitle } from './hudTheme'

const ink = Color4.create(0.16, 0.15, 0.14, 1)
const lines = [
  'Hey… This volcano is about to explode.',
  'There are precious relics inside. I need to save them, but I can’t…',
  'Some kind of darkness won’t let me in. Could you help?'
]

export function LumiereDialogue({ lumiere }: { lumiere: Lumiere }) {
  if (!lumiere.isSpeaking()) return null
  return <LumierePanel text={lines} onContinue={lumiere.confirm} flash={lumiere.confirmFlash()} />
}

export function LumierePanel({ text, onContinue, flash = 0, mobile = false }: {
  text: readonly string[]; onContinue?: () => void; flash?: number; mobile?: boolean
}) {
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', position: { bottom: 50, left: 0 },
      justifyContent: 'center', alignItems: 'center', pointerFilter: 'none' }}>
      <UiEntity uiTransform={{ width: '86%', maxWidth: 1040, alignItems: 'center', flexDirection: 'column',
        padding: { top: 33, bottom: 56, left: 54, right: 54 }, pointerFilter: 'none' }}
        uiBackground={{ ...hudFrame('silver'), texture: { src: 'assets/Images/hud-argent-lumiere.png', filterMode: 'bi-linear' } }}>
        <Label {...hudTitle} value="Lumiere" fontSize={36} color={ink} textAlign="middle-center"
          uiTransform={{ width: '100%', minHeight: 42, margin: { bottom: 12 }, pointerFilter: 'none' }} />
        {text.map(line => (
          <Label key={line} {...hudText} value={line} fontSize={25} color={ink} textAlign="middle-center"
            uiTransform={{ width: '100%', minHeight: 34, margin: { bottom: 3 }, pointerFilter: 'none' }} />
        ))}
        {onContinue && <ContinueAction confirmed={flash} mobile={mobile} onMouseDown={onContinue} />}
      </UiEntity>
    </UiEntity>
  )
}
