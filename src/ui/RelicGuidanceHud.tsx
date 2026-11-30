/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import type { RelicGuidance } from '../dragon/relicGuidance'
import { ContinueAction } from './HudAction'
import { hudEmber, hudFrame, hudSilver, hudText, hudTitle } from './hudTheme'

export function RelicGuidanceHud({ guidance, announcementTop }: { guidance: RelicGuidance; announcementTop: number }) {
  if (guidance.isPaused()) {
    return (
      <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute',
        position: { top: 0, left: 0 }, alignItems: 'center', justifyContent: 'center' }}
        uiBackground={{ color: Color4.create(0, 0, 0, 0.72) }}>
        <UiEntity uiTransform={{ width: '84%', minHeight: 272, flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', padding: { left: 55, right: 55, top: 36, bottom: 52 } }}
          uiBackground={hudFrame('basalt')}>
          <Label {...hudTitle} color={hudEmber} value="The dragon is protecting the relics"
            fontSize={45} textAlign="middle-center" uiTransform={{ width: '100%', height: 56, margin: { bottom: 18 } }} />
          <Label {...hudText} color={hudSilver} value="You can't get them that easily" fontSize={21.75}
            textAlign="middle-center" uiTransform={{ width: '100%', height: 28 }} />
          <Label {...hudText} color={hudSilver} value="Find a way to make the dragon forget its defense"
            fontSize={21.75} textAlign="middle-center" uiTransform={{ width: '100%', height: 28 }} />
          <ContinueAction onMouseDown={guidance.resume} confirmed={guidance.confirmFlash()} />
        </UiEntity>
      </UiEntity>
    )
  }
  if (!guidance.showRunHint()) return null
  return (
    <UiEntity uiTransform={{ width: '80%', height: 78, positionType: 'absolute', position: { top: announcementTop, left: '10%' },
      padding: { left: 55, right: 55, top: 14, bottom: 14 },
      pointerFilter: 'none' }} uiBackground={hudFrame('silver')}>
      <Label {...hudTitle} value="The way to the relics is clear. RUN!" color={hudSilver} fontSize={40.5}
        textAlign="middle-center" uiTransform={{ width: '100%', height: '100%' }} />
    </UiEntity>
  )
}
