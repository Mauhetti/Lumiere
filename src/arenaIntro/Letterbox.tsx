/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { hudEmber, hudFrame, hudSilver, hudText, hudTitle } from '../ui/hudTheme'

export function ArenaSubtitle({ text, backdrop = false, speaker }: { text: string; backdrop?: boolean; speaker?: string }) {
  return (
    <UiEntity
      uiTransform={{
        width: '84%', height: speaker ? 116 : backdrop ? 88 : 64, positionType: 'absolute',
        flexDirection: 'column', justifyContent: 'center',
        padding: backdrop ? { top: 15, bottom: 15, left: 42, right: 42 } : { left: 24, right: 24 },
        position: { bottom: '5%', left: '8%' }, pointerFilter: 'none'
      }}
      uiBackground={backdrop ? hudFrame('basalt') : undefined}
    >
      {speaker && <Label {...hudText} value={speaker} color={hudSilver} fontSize={21} textAlign="middle-center"
        uiTransform={{ width: '100%', height: 28, margin: { bottom: 4 }, pointerFilter: 'none' }} />}
      <Label {...hudTitle} color={backdrop ? hudEmber : hudSilver} value={text} fontSize={34} textAlign="middle-center"
        uiTransform={{ width: '100%', height: speaker ? 44 : '100%', pointerFilter: 'none' }} />
    </UiEntity>
  )
}

export function ArenaIntroLetterbox({ hud }: { hud: { bars: number; subtitle: string } }) {
  const height = `${hud.bars * 12}%` as const
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', position: { top: 0, left: 0 } }}>
      <UiEntity uiTransform={{ width: '100%', height, positionType: 'absolute', position: { top: 0 } }}
        uiBackground={{ color: Color4.Black() }} />
      <UiEntity uiTransform={{ width: '100%', height, positionType: 'absolute', position: { bottom: 0 } }}
        uiBackground={{ color: Color4.Black() }} />
      {hud.subtitle && <ArenaSubtitle text={hud.subtitle} />}
    </UiEntity>
  )
}
