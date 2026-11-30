/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { HUD_OUTLINE_WIDTH, hudFrame, hudSilver, hudSilverOutline, hudText } from './hudTheme'

export function HudAction({ value, fontSize, uiTransform, onMouseDown, confirmed = 0 }: {
  value: string
  fontSize: number
  uiTransform: Parameters<typeof UiEntity>[0]['uiTransform']
  onMouseDown: () => void
  confirmed?: number
}) {
  const edge = -HUD_OUTLINE_WIDTH
  return (
    <UiEntity uiTransform={{ padding: { top: 6, bottom: 6, left: 14, right: 14 },
      ...uiTransform, pointerFilter: 'block' }}
      uiBackground={hudFrame('silver')} onMouseDown={onMouseDown}>
      {confirmed > 0 && <UiEntity uiTransform={{ positionType: 'absolute', pointerFilter: 'none',
        position: { left: edge, right: edge, top: edge, bottom: edge } }}
        uiBackground={hudSilverOutline(Color4.create(1, 1, 1, confirmed))} />}
      <Label {...hudText} value={value} fontSize={fontSize} color={hudSilver}
        textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }} />
    </UiEntity>
  )
}

export function ContinueAction({ onMouseDown, mobile = false, confirmed = 0 }: {
  onMouseDown: () => void
  mobile?: boolean
  confirmed?: number
}) {
  return (
    <HudAction value={mobile ? 'Tap to continue' : 'Press E to continue'} fontSize={23}
      uiTransform={{
        width: 340, height: 72, margin: { top: 16 },
        padding: { top: 16, bottom: 16, left: 42, right: 42 }
      }}
      onMouseDown={onMouseDown} confirmed={confirmed} />
  )
}
