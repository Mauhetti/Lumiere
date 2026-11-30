/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import type { PlayerHealth } from '../player/playerHealth'
import { HealthBarFill } from './HealthBarFill'
import type { HealthBarMotion } from './healthBarMotion'
import { HUD_OUTLINE_WIDTH, hudFrame, hudSilver, hudSilverOutline, hudText } from './hudTheme'

function HudPanelFlash({ opacity }: { opacity: number }) {
  const edge = -HUD_OUTLINE_WIDTH
  return opacity > 0 ? (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: edge, bottom: edge, left: edge, right: edge },
      pointerFilter: 'none' }} uiBackground={hudSilverOutline({ r: 1, g: 1, b: 1, a: opacity })} />
  ) : null
}

function ObjectivePanel({ label, flash }: { label: string; flash: number }) {
  return (
    <UiEntity key={label} uiTransform={{ width: '100%', height: 57, margin: { bottom: 10 },
      padding: { top: 10, bottom: 10, left: 37, right: 37 }, pointerFilter: 'none' }}
      uiBackground={hudFrame('silver')}>
      <HudPanelFlash opacity={flash} />
      <Label {...hudText} color={hudSilver} value={label}
        fontSize={18} textAlign="middle-center" uiTransform={{ width: '100%', height: '100%' }} />
    </UiEntity>
  )
}

export function PlayerObjectives({ enterFlash, distractFlash, collectFlash, escapeFlash }: {
  enterFlash?: number; distractFlash?: number; collectFlash?: number; escapeFlash?: number
}) {
  const objectives = [
    { label: 'Enter the Volcano', flash: enterFlash },
    { label: 'Escape the Volcano', flash: escapeFlash },
    { label: 'Distract the Dragon', flash: distractFlash },
    { label: 'Collect the relics', flash: collectFlash }
  ].filter((objective): objective is { label: string; flash: number } => objective.flash !== undefined)
  if (objectives.length === 0) return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: '50%', right: 24 },
      margin: { top: -104 - (objectives.length - 1) * 67 }, width: 316, height: objectives.length * 67,
      flexDirection: 'column', pointerFilter: 'none' }}>
      {objectives.map(({ label, flash }) => <ObjectivePanel label={label} flash={flash} />)}
    </UiEntity>
  )
}

export function PlayerHealthBar({ health, playerName, motion, relicsCollected, revealFlash }: {
  health: Readonly<PlayerHealth>; playerName: string; motion: HealthBarMotion; relicsCollected: number; revealFlash: number
}) {
  const ratio = health.current / health.max
  const fill = ratio < 0.3 ? { r: 0.94, g: 0.18, b: 0.13, a: 1 } :
    ratio < 0.7 ? { r: 0.98, g: 0.49, b: 0.15, a: 1 } : { r: 0.3, g: 0.78, b: 0.46, a: 1 }
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { top: '50%', right: 24 },
        margin: { top: -22 },
        width: 316, height: 78,
        flexDirection: 'column', justifyContent: 'center',
        padding: { left: 37, right: 37, top: 15, bottom: 15 }, pointerFilter: 'none'
      }}
      uiBackground={hudFrame('silver')}
    >
      <HudPanelFlash opacity={revealFlash} />
      {relicsCollected === 2 && (
        <UiEntity uiTransform={{ positionType: 'absolute', position: { left: '50%', top: -23 },
          margin: { left: -29 }, width: 58, height: 25, flexDirection: 'row', justifyContent: 'space-between' }}>
          {['hud-relic-gem.png', 'duel-shield-charge.png'].map((icon) => (
            <UiEntity key={icon} uiTransform={{ width: 25, height: 25 }}
              uiBackground={{ textureMode: 'stretch', texture: { src: `assets/Images/${icon}` }, color: hudSilver }} />
          ))}
        </UiEntity>
      )}
      <Label
        {...hudText} color={hudSilver}
        uiTransform={{ width: '100%', height: 23, margin: { bottom: 5 } }}
        value={`${playerName}  ${health.current} / ${health.max}`}
        fontSize={18}
        textAlign="middle-left"
        textWrap="nowrap"
      />
      <UiEntity
        uiTransform={{ width: '100%', height: 12 }}
        uiBackground={{ color: { r: 0.22, g: 0.25, b: 0.28, a: 1 } }}
      >
        <HealthBarFill motion={motion} color={fill} />
        {health.relicHealFlash > 0 && <UiEntity uiTransform={{ positionType: 'absolute',
          position: { left: 0, top: 0 }, width: '100%', height: '100%' }}
          uiBackground={{ color: { r: 1, g: 1, b: 1, a: health.relicHealFlash } }} />}
      </UiEntity>
    </UiEntity>
  )
}
