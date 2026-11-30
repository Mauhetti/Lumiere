/** @jsx ReactEcs.createElement */
import ReactEcs, { Button, ScreenInsetArea } from '@dcl/sdk/react-ecs'

export function DevViewSwitch({ enabled, toggle }: { enabled: boolean; toggle: () => void }) {
  return (
    <ScreenInsetArea>
      <Button
        uiTransform={{ width: 150, height: 28, positionType: 'absolute', position: { bottom: 26, right: 24 } }}
        value={enabled ? 'Dev View ON' : 'Dev View OFF'}
        fontSize={12}
        onMouseDown={toggle}
      />
    </ScreenInsetArea>
  )
}
