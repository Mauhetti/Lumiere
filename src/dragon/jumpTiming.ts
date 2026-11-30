export const LANDING_TIME = 3
export const RETURN_TAKEOFF = 5.9
export const JUMP_TAKEOFF = 2
export const JUMP_OUTBOUND_SPEED = 0.85
export const GROUND_PHASE_DURATION = 3
export const GROUND_PHASE_SPEED = (RETURN_TAKEOFF - LANDING_TIME) / GROUND_PHASE_DURATION

export function advanceJumpTime(elapsed: number, dt: number) {
  const preparation = Math.min(dt, Math.max(0, JUMP_TAKEOFF - elapsed))
  elapsed += preparation
  dt -= preparation
  const outbound = Math.min(dt, Math.max(0, LANDING_TIME - elapsed) / JUMP_OUTBOUND_SPEED)
  elapsed += outbound * JUMP_OUTBOUND_SPEED
  dt -= outbound
  const onGround = Math.min(dt, Math.max(0, RETURN_TAKEOFF - elapsed) / GROUND_PHASE_SPEED)
  return elapsed + onGround * GROUND_PHASE_SPEED + (dt - onGround)
}

export const relicWindowOpenAt = (elapsed: number) => elapsed >= JUMP_TAKEOFF && elapsed < RETURN_TAKEOFF
