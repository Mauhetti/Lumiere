/** @jsx ReactEcs.createElement */
import ReactEcs, { Button, Label, UiEntity } from '@dcl/sdk/react-ecs'
import { combatEmotes } from '../player/playerCombatEquipment'
import type { PlayerCombatEquipment } from '../player/playerCombatEquipment'
import { hudSilver, hudText } from './hudTheme'

export function PlayerCombatAnimationHud({ equipment, showTestButtons }: {
  equipment: PlayerCombatEquipment
  showTestButtons: () => boolean
}) {
  if (!showTestButtons()) return null
  const hasCombatControls = equipment.hasCombatControls()
  const guarding = equipment.isGuarding()
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute', position: { left: 24, top: '50%' }, margin: { top: 48 },
        width: 240, flexDirection: 'column', padding: 8
      }}
    >
      <Label
        {...hudText} color={hudSilver}
        value="Combat Animations"
        fontSize={17}
        uiTransform={{ width: '100%', height: 46, padding: { left: 24, right: 24, top: 8, bottom: 8 } }}
        textAlign="middle-center"
      />
      {combatEmotes.map(({ id, label }) => (
        <Button
          key={id}
          value={id === 'guard' && guarding ? 'Lower Shield'
            : id === 'light_counter' && equipment.isCounterReady() ? 'Light Jump Ready!' : label}
          fontSize={16}
          disabled={!hasCombatControls || equipment.isActionPending(id)}
          uiTransform={{ width: '100%', height: 34, margin: { bottom: 5 } }}
          onMouseDown={() => { if (showTestButtons()) void equipment.play(id) }}
        />
      ))}
    </UiEntity>
  )
}
