import { engine, InputModifier } from '@dcl/sdk/ecs'

let activeLocks = 0
let movementLocks = 0

export function applyPlayerInput() {
  InputModifier.createOrReplace(engine.PlayerEntity, {
    mode: InputModifier.Mode.Standard({
      disableDoubleJump: true,
      disableGliding: true,
      disableWalk: movementLocks > 0,
      disableJog: movementLocks > 0,
      disableRun: movementLocks > 0,
      disableJump: movementLocks > 0,
      disableAll: isPlayerInputLocked()
    })
  })
}


export function isPlayerInputLocked() {
  return activeLocks > 0
}

export function lockPlayerInput() {
  activeLocks++
  applyPlayerInput()
  return releaseOnce(() => {
    activeLocks--
    applyPlayerInput()
  })
}

export function lockPlayerMovement() {
  movementLocks++
  applyPlayerInput()
  return releaseOnce(() => {
    movementLocks--
    applyPlayerInput()
  })
}

function releaseOnce(release: () => void) {
  let active = true
  return () => {
    if (!active) return
    active = false
    release()
  }
}

