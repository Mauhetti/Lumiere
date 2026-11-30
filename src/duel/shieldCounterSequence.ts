import { Quaternion, Vector3 } from '@dcl/sdk/math'
import type { PlayerCombatEquipment } from '../player/playerCombatEquipment'
import { attackContactAt } from './attackTiming'
import { freezeCounterScene } from './counterFreeze'
import { BITE_RECOVERY_AT, BITE_RECOVERY_END, DUEL_PLAYER } from './dragonActor'
import type { createDuelDragon } from './dragonActor'
import { createShieldCounterEffects } from './shieldCounterEffects'
import { SHIELD_CHARGE_SECONDS, SHIELD_COUNTER_DURATION, SHIELD_COUNTER_RETURN_AT,
  SHIELD_COUNTER_REWIND_AT, SHIELD_COUNTER_REWIND_SECONDS } from './shieldCounterTiming'

const FOCUS_DURATION = 0.9
const PUSH_CONTACT = 0.23
const BITE_CONTACT = attackContactAt('bite')
const PUSH_DURATION = PUSH_CONTACT + BITE_RECOVERY_END - BITE_CONTACT
const PUSH_HANDOFF = 0.85
const FOCUS_ANGLE = -61
const FIRE_ANGLE = -243
const PUNCH_ANGLE = -74
const SIDE_RADIUS = 10.5
const SIDE_FOCUS = 0.52
const CLOSE_TARGET = Vector3.add(DUEL_PLAYER, Vector3.create(0, 1.22, 0))
const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

export function createShieldCounterSequence({
  actor, equipment, stopBlockEffects, playFreezeSound, feet, target, impact, view, combatEye, combatTarget
}: {
  actor: ReturnType<typeof createDuelDragon>
  equipment: PlayerCombatEquipment
  stopBlockEffects(): void
  playFreezeSound(): void
  feet(): Vector3
  target(): Vector3
  impact(position: Vector3): void
  view(eye: Vector3, target: Vector3): void
  combatEye: Vector3
  combatTarget: Vector3
}) {
  const effects = createShieldCounterEffects()
  let releaseFreeze: (() => void) | undefined
  let focusAge = 0
  let biteRecoveryTime: number | undefined

  function camera(angle: number, close: number, widen = 0) {
    const offset = Vector3.subtract(combatEye, DUEL_PLAYER)
    const radiusScale = 1 + (SIDE_RADIUS / Math.hypot(offset.x, offset.z) - 1) * widen
    const rotation = Quaternion.fromEulerDegrees(0, angle, 0)
    const eye = Vector3.create(offset.x * radiusScale, offset.y + 1.3 * widen, offset.z * radiusScale)
    view(Vector3.add(DUEL_PLAYER, Vector3.rotate(eye, rotation)),
      Vector3.lerp(combatTarget, CLOSE_TARGET, close))
  }

  function orbitToFire(time: number) {
    const lead = biteRecoveryTime === undefined ? 0 : PUSH_HANDOFF - PUSH_CONTACT
    const progress = smooth((time + lead) / (SHIELD_CHARGE_SECONDS + lead))
    camera(FOCUS_ANGLE + (FIRE_ANGLE - FOCUS_ANGLE) * progress, 1 - (1 - SIDE_FOCUS) * progress, progress)
  }

  function recoverBite(time: number, previous: number) {
    const shieldFace = Vector3.add(feet(), Vector3.create(-0.24, 1.27, 0.75))
    const attackTime = BITE_CONTACT + time - PUSH_CONTACT
    const previousAttackTime = BITE_CONTACT + previous - PUSH_CONTACT
    if (previousAttackTime < BITE_RECOVERY_AT && attackTime >= BITE_RECOVERY_AT) actor.speed(0.5)
    actor.attack('bite', Math.min(attackTime, BITE_RECOVERY_END), false, shieldFace)
    if (time >= PUSH_DURATION) actor.idle()
  }

  function resume() {
    if (!releaseFreeze) return
    releaseFreeze()
    releaseFreeze = undefined
    stopBlockEffects()
  }

  return {
    isFrozen: () => releaseFreeze !== undefined,
    freeze() {
      if (releaseFreeze) return
      actor.stopBreathSound()
      releaseFreeze = freezeCounterScene()
      focusAge = 0
      playFreezeSound()
      void equipment.freezeDuelBlock()
    },
    shimmer(dt: number) {
      focusAge += dt
      effects.focus(focusAge, feet(), equipment.shieldEntity())
    },
    focus(time: number) {
      const progress = smooth(time / FOCUS_DURATION)
      camera(FOCUS_ANGLE * progress, progress)
      return time >= FOCUS_DURATION
    },
    startResolution(bite: boolean) {
      resume()
      biteRecoveryTime = bite ? 0 : undefined
      if (bite) {
        actor.speed(0)
        void equipment.playCounterPush(PUSH_DURATION)
      } else actor.prepareCounterRecovery()
    },
    push(time: number, previous: number) {
      if (previous < PUSH_CONTACT && time >= PUSH_CONTACT) {
        impact(Vector3.add(feet(), Vector3.create(-0.24, 1.27, 0.75)))
        actor.speed(1)
      }
      if (time >= PUSH_CONTACT) {
        recoverBite(Math.min(time, PUSH_HANDOFF), previous)
        orbitToFire(Math.min(time, PUSH_HANDOFF) - PUSH_HANDOFF)
      }
      if (time < PUSH_HANDOFF) return false
      biteRecoveryTime = PUSH_HANDOFF
      return true
    },
    startCharge() {
      equipment.setCounterBraceletGlow(true)
      return equipment.playShieldCounter()
    },
    charge(time: number) {
      if (time < SHIELD_COUNTER_REWIND_AT) {
        orbitToFire(time)
      } else {
        const rewind = smooth((time - SHIELD_COUNTER_REWIND_AT) / SHIELD_COUNTER_REWIND_SECONDS)
        const settle = smooth((time - SHIELD_COUNTER_RETURN_AT) / (SHIELD_COUNTER_DURATION - SHIELD_COUNTER_RETURN_AT))
        camera((FIRE_ANGLE + (PUNCH_ANGLE - FIRE_ANGLE) * rewind) * (1 - settle),
          (SIDE_FOCUS + Math.sin(Math.PI * rewind) * 0.15) * (1 - settle), 1 - settle)
      }
      if (biteRecoveryTime !== undefined) {
        if (biteRecoveryTime < PUSH_DURATION) {
          recoverBite(PUSH_HANDOFF + time, biteRecoveryTime)
          biteRecoveryTime = PUSH_HANDOFF + time
        }
      } else {
        actor.recoverForCounter(time)
      }
      effects.update(time, feet(), target(), equipment.shieldEntity())
    },
    stop() {
      resume()
      biteRecoveryTime = undefined
      effects.stop()
      equipment.setCounterBraceletGlow(false)
    }
  }
}
