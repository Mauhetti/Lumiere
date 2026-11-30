import { Vector3 } from '@dcl/sdk/math'
import { dragonAudio } from '../dragon/dragonAudio'
import { DRAGON_GROUND } from './dragonActor'

// Match the wing impact and first spoken frame baked in Dragon_Duel_Defaite.
export const FINALE_COLLAPSE_IMPACT = 1.18
export const FINALE_DIALOGUE_AT = 5.85
export const FINALE_DIALOGUE_DURATION = dragonAudio.defeatDuration
export const FINALE_FLIGHT_AT = FINALE_DIALOGUE_AT + FINALE_DIALOGUE_DURATION + 0.3
export const FINALE_LIFTOFF = 0.64
export const FINALE_FLIGHT_DURATION = 10.4
export const FINALE_RETURN_AT = FINALE_FLIGHT_AT + FINALE_FLIGHT_DURATION

const clamp = (t: number) => Math.min(1, Math.max(0, t))
const smooth = (value: number) => {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}

export function finaleFlightPosition(time: number) {
  // Match the downstrokes baked into Dragon_Duel_Envol_Final.
  const wingPhase = 3 * Math.PI * (0.48 * time + 5.15 * (1 - Math.exp(-time / 5))) - Math.PI / 2
  const thrust = smooth((time - FINALE_LIFTOFF) / 0.4) * smooth((FINALE_FLIGHT_DURATION - time) / 1.5)
  const rise = clamp((time - FINALE_LIFTOFF - 0.045 * thrust * Math.sin(wingPhase)) /
    (FINALE_FLIGHT_DURATION - FINALE_LIFTOFF))
  const center = smooth((time - 0.45) / 5.5)
  return Vector3.create(0, DRAGON_GROUND.y + (137 - DRAGON_GROUND.y) * rise ** 1.65,
    DRAGON_GROUND.z + (-20 - DRAGON_GROUND.z) * center)
}

export function finaleCamera(time: number, combatEye: Vector3, combatTarget: Vector3) {
  const face = Vector3.add(DRAGON_GROUND, Vector3.create(0, 2.25, -2.2))
  const closeZ = DRAGON_GROUND.z - 9.5
  const close = Vector3.lerp(combatEye, face, (closeZ - combatEye.z) / (face.z - combatEye.z))
  close.y = DRAGON_GROUND.y + 2
  const approach = smooth(time / 1.7)
  const down = smooth((time - 0.62) / 0.58) * (1 - smooth((time - 2.25) / 2.15))
  const impactAge = time - FINALE_COLLAPSE_IMPACT
  if (impactAge >= 0 && impactAge < 0.32) {
    close.y += Math.sin(impactAge * 42) * 0.105 * (1 - impactAge / 0.32) ** 2
  }
  close.y -= 0.72 * down
  close.z -= 0.85 * down
  face.y -= 2.6 * down
  const flight = time - FINALE_FLIGHT_AT
  const climb = smooth(flight / 5)
  const exit = smooth((time - FINALE_RETURN_AT) / 3.35)
  const pullback = 3 * smooth((flight + 0.3) / 1.2)
  const away = Vector3.normalize(Vector3.create(close.x - face.x, 0, close.z - face.z))
  close.x += away.x * pullback
  close.z += away.z * pullback
  close.y += climb * 4.5
  const dragon = finaleFlightPosition(flight)
  face.x += dragon.x - DRAGON_GROUND.x
  face.y += dragon.y - DRAGON_GROUND.y
  face.z += dragon.z - DRAGON_GROUND.z + climb * 2.2
  return {
    eye: Vector3.lerp(Vector3.lerp(combatEye, close, approach), combatEye, exit),
    target: Vector3.lerp(Vector3.lerp(combatTarget, face, approach), combatTarget, exit),
    bars: Math.min(smooth(time / 0.45), 1 - smooth((time - FINALE_RETURN_AT - 2.45) / 1.1))
  }
}
