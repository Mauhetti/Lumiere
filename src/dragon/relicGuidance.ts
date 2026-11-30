import { HUD_CONFIRM_SECONDS, hudFlash } from '../ui/hudReveal'
import { engine, InputAction, inputSystem, PointerEventType } from '@dcl/sdk/ecs'
import { lockPlayerMovement } from '../player/playerInput'

export function createRelicGuidance() {
  let seenSweep = false
  let unlock: (() => void) | undefined
  let pauseAge = 0
  let runHint = 0
  let confirmRemaining: number | undefined

  function resume() {
    unlock?.()
    unlock = undefined
    confirmRemaining = undefined
  }

  function confirm() {
    if (unlock) confirmRemaining ??= HUD_CONFIRM_SECONDS
  }

  engine.addSystem((dt) => {
    if (unlock) {
      pauseAge += dt
      if (confirmRemaining !== undefined) {
        confirmRemaining -= dt
        if (confirmRemaining <= 0) resume()
      } else if (pauseAge >= 0.18 && inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)) confirm()
    } else {
      runHint = Math.max(0, runHint - dt)
    }
  })

  return {
    showSweep() {
      if (seenSweep) return
      seenSweep = true
      pauseAge = 0
      unlock = lockPlayerMovement()
    },
    showLanding() { runHint = 3 },
    isPaused: () => unlock !== undefined,
    showDistractObjective: () => seenSweep && unlock === undefined,
    showRunHint: () => runHint > 0,
    resume: confirm,
    confirmFlash: () => hudFlash(HUD_CONFIRM_SECONDS - (confirmRemaining ?? HUD_CONFIRM_SECONDS)),
    reset() {
      resume()
      seenSweep = false
      runHint = 0
    }
  }
}

export type RelicGuidance = ReturnType<typeof createRelicGuidance>
