/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { PERFECT_CHARGE_MAX, PERFECT_CHARGE_MIN } from '../stones/stoneTrajectory'
import { HealthBarFill } from './HealthBarFill'
import type { HealthBarMotion } from './healthBarMotion'
import { basaltGauge, hudEmber, hudFrame, hudSilver, hudText, hudTitle } from './hudTheme'
import { HITS_TO_PROVOKE_JUMP } from '../dragon/relicProgress'
import { DRAGON_HEALTH_HEIGHT, DRAGON_HEALTH_TOP, DRAGON_STONES_TOP } from './dragonHudLayout'

const { amber: YELLOW, jade: GREEN, ember: RED } = basaltGauge

export function DragonCombatHud({ current, max, aiming, charge, releasedCharge, hint, showHealth, healthMotion, stoneHits, stoneHitAges, stoneFlash }: {
  current: number
  max: number
  aiming: boolean
  charge: number | null
  releasedCharge?: { power: number; progress: number }
  hint: string
  showHealth: boolean
  healthMotion: HealthBarMotion
  stoneHits?: number
  stoneHitAges: readonly number[]
  stoneFlash: number
}) {
  const hasGauge = charge !== null || releasedCharge !== undefined
  const power = charge ?? releasedCharge?.power ?? 0
  const powerColor = power < PERFECT_CHARGE_MIN ? YELLOW : power <= PERFECT_CHARGE_MAX ? GREEN : RED
  const fillWidth = `${power * 100}%` as const
  const fillVisible = charge !== null || (releasedCharge && Math.floor(releasedCharge.progress * 5) % 2 === 0)
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%' }}>
      {showHealth && <UiEntity
        uiTransform={{
          positionType: 'absolute', position: { top: DRAGON_HEALTH_TOP, left: '20%', right: '20%' },
          height: DRAGON_HEALTH_HEIGHT, padding: { left: 55, right: 55, top: 16, bottom: 16 },
          flexDirection: 'column', justifyContent: 'center', pointerFilter: 'none'
        }}
        uiBackground={hudFrame('basalt')}
      >
        <Label
          {...hudTitle} color={hudEmber}
          uiTransform={{ width: '100%', height: 23, margin: { bottom: 4 } }}
          value={`Dragon  ${current} / ${max}`}
          fontSize={18}
          textAlign="middle-center"
          textWrap="nowrap"
        />
        <UiEntity
          uiTransform={{ width: '100%', height: 12 }}
          uiBackground={{ color: { r: 0.25, g: 0.13, b: 0.12, a: 1 } }}
        >
          <HealthBarFill motion={healthMotion} color={{ r: 0.91, g: 0.23, b: 0.16, a: 1 }} />
        </UiEntity>
      </UiEntity>}
      {showHealth && stoneHits !== undefined && (
        <UiEntity uiTransform={{ positionType: 'absolute', position: { top: DRAGON_STONES_TOP, left: '40%', right: '40%' },
          height: 35, flexDirection: 'row', justifyContent: 'center', pointerFilter: 'none' }}>
          {Array.from({ length: HITS_TO_PROVOKE_JUMP }, (_, index) => {
            const age = stoneHitAges[index] ?? 0.75
            const confirming = index < stoneHits && age < 0.75
            const pulse = confirming ? Math.sin(age * Math.PI * 4) ** 2 : 0
            const size = 34 * (confirming ? 1.25 : 1)
            const tint = index < stoneHits && !confirming ? { r: 0.65, g: 0.93, b: 0.67, a: 1 } : hudSilver
            const flash = confirming ? pulse : index >= stoneHits ? stoneFlash : 0
            const texture = { src: 'assets/Images/hud-stone-progress.png' }
            return (
              <UiEntity key={index} uiTransform={{ width: 34, height: 34, margin: { left: 4, right: 4 } }}>
                <UiEntity uiTransform={{ width: size, height: size, positionType: 'absolute',
                  position: { left: (34 - size) / 2, top: (34 - size) / 2 }, pointerFilter: 'none' }}
                  uiBackground={{ texture, textureMode: 'stretch', color: tint }}>
                  {flash > 0 && <UiEntity uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }}
                    uiBackground={{ texture: { src: 'assets/Images/hud-stone-progress-flash.png' },
                      textureMode: 'stretch', color: { r: 1, g: 1, b: 1, a: flash } }} />}
                </UiEntity>
              </UiEntity>
            )
          })}
        </UiEntity>
      )}
      {aiming && (
        <Label
          {...hudText}
          uiTransform={{
            positionType: 'absolute', position: { top: '50%', left: '50%' },
            margin: { left: -24, top: -24 }, width: 48, height: 48
          }}
          value="+"
          color={{ r: 1, g: 0.94, b: 0.76, a: 1 }}
          fontSize={34}
          textAlign="middle-center"
        />
      )}
      {(aiming || releasedCharge) && (
        <UiEntity
          uiTransform={{
            positionType: 'absolute', position: { bottom: 50, left: '50%' },
            margin: { left: hasGauge ? -340 : -220 },
            width: hasGauge ? 680 : 440, height: hasGauge ? 108 : 68,
            padding: { left: 35, right: 35, top: hasGauge ? 12 : 18, bottom: hasGauge ? 12 : 18 }, pointerFilter: 'none'
          }}
          uiBackground={hudFrame('silver')}
        >
          {!hasGauge ? <Label
            {...hudText}
            uiTransform={{ width: '100%', height: '100%' }}
            value="Aim with your Camera and Hold F to throw"
            color={{ r: 1, g: 1, b: 1, a: 1 }}
            fontSize={20}
            textAlign="middle-center"
            textWrap="nowrap"
          /> : (
            <UiEntity uiTransform={{ width: '100%', height: '100%', flexDirection: 'column',
              justifyContent: 'center' }}>
              <UiEntity uiTransform={{ width: '100%', height: 31 }}
                uiBackground={{ color: basaltGauge.track }}>
                {fillVisible && <UiEntity
                  uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: fillWidth, height: '100%' }}
                  uiBackground={{ color: powerColor }}
                />}
                {[PERFECT_CHARGE_MIN, PERFECT_CHARGE_MAX].map((limit) => (
                  <UiEntity key={limit}
                    uiTransform={{
                      positionType: 'absolute', position: { left: `${limit * 100}%`, top: 0 },
                      margin: { left: -3 }, width: 6, height: '100%', padding: { left: 1, right: 1 }
                    }}
                    uiBackground={{ color: { r: 0.04, g: 0.09, b: 0.05, a: 1 } }}
                  >
                    <UiEntity uiTransform={{ width: '100%', height: '100%' }}
                      uiBackground={{ color: { r: 0.86, g: 1, b: 0.87, a: 1 } }} />
                  </UiEntity>
                ))}
              </UiEntity>
              <UiEntity uiTransform={{ width: '100%', height: 29, flexDirection: 'row', margin: { top: 6 } }}>
                {[
                  { label: 'Weak', width: PERFECT_CHARGE_MIN, color: YELLOW },
                  { label: 'OK', width: PERFECT_CHARGE_MAX - PERFECT_CHARGE_MIN, color: GREEN },
                  { label: 'Too much', width: 1 - PERFECT_CHARGE_MAX, color: RED }
                ].map(({ label, width, color }) => (
                  <UiEntity key={label} uiTransform={{ width: `${width * 100}%`, height: '100%' }}
                    uiBackground={{ color }}>
                    <Label {...hudText} uiTransform={{ width: '100%', height: '100%' }} value={label}
                      color={color === RED ? hudSilver : { r: 0.06, g: 0.06, b: 0.06, a: 1 }}
                      fontSize={20} textAlign="middle-center" />
                  </UiEntity>
                ))}
              </UiEntity>
            </UiEntity>
          )}
        </UiEntity>
      )}
      {!aiming && !releasedCharge && hint && (
        <UiEntity
          uiTransform={{
            positionType: 'absolute', position: { bottom: 105, left: '50%' },
            margin: { left: -190 }, width: 380, height: 54,
            padding: { top: 10, bottom: 10, left: 36, right: 36 }, pointerFilter: 'none'
          }}
          uiBackground={hudFrame('silver')}
        >
          <Label {...hudText} color={hudSilver} value={hint} fontSize={24} textAlign="middle-center"
            textWrap="nowrap" uiTransform={{ width: '100%', height: '100%' }} />
        </UiEntity>
      )}
    </UiEntity>
  )
}
