/** @jsx ReactEcs.createElement */
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import type { Color4 } from '@dcl/sdk/math'
import type { HealthBarMotion } from './healthBarMotion'

export function HealthBarFill({ motion, color }: { motion: HealthBarMotion; color: Color4 }) {
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }}>
      {motion.traceOpacity > 0 && (
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 },
            width: `${motion.trace * 100}%`, height: '100%' }}
          uiBackground={{ color: { r: 1, g: 0.77, b: 0.45, a: motion.traceOpacity } }}
        />
      )}
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 },
          width: `${motion.fill * 100}%`, height: '100%' }}
        uiBackground={{ color }}
      />
    </UiEntity>
  )
}
