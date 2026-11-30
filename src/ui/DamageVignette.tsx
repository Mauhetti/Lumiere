/** @jsx ReactEcs.createElement */
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'

export function DamageVignette() {
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute', position: { top: 0, left: 0 },
        width: '100%', height: '100%', pointerFilter: 'none'
      }}
      uiBackground={{
        texture: { src: 'assets/Images/damage-vignette.png' },
        textureMode: 'stretch'
      }}
    />
  )
}
