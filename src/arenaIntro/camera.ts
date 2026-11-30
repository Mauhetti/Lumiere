import { Vector3 } from '@dcl/sdk/math'
import { RELIC_DISPLAY } from '../arena/arenaSpace'
import { ARRIVAL_DURATION, ARRIVAL_TOUCHDOWN, INTRO_FINAL_ROAR_SPEED, introArrivalOffset } from '../dragon/dragonArrival'
import { dragonAudio } from '../dragon/dragonAudio'
import { BREATH_FLIGHT, TUNNEL_IMPACT } from './scenery'
import { BRIDGE_SUBMERGED_TIME } from './bridgeCollapse'

export const DRAGON_TARGET = Vector3.create(0, 15.1, -34.3)
const DIALOGUE_EYES = Vector3.create(0, 15.98, -29.86)
const DIALOGUE_FRAME = Vector3.create(0, 14.75, -30.85)
const DRAGON_BACK = Vector3.create(1.5, 22.1, -42)
const DESTRUCTION_TARGET = Vector3.create(0, 4.4, TUNNEL_IMPACT.z)
const DESTRUCTION_CLOSE = Vector3.create(2.35, 8.05, -8.4)
const RELIC_FOCUS = Vector3.add(RELIC_DISPLAY, Vector3.create(0, 1.37, 0))
const RELIC_WIDE_FOCUS = Vector3.create(0, 6.4, -20)
export const INTRO_FOV = 53
export const THREAT_CUE = 0.28
const DIALOGUE_PUSH_DURATION = 2.2
const ORBIT_CUE = THREAT_CUE + dragonAudio.introThreat.duration + 0.224
export const BREATH_CUE = ORBIT_CUE + 2.78
export const IMPACT_CUE = BREATH_CUE + BREATH_FLIGHT
const CHASE_CUE = BREATH_CUE + 1
const CHASE_END = CHASE_CUE + 1.08
const PULLBACK_CUE = IMPACT_CUE + BRIDGE_SUBMERGED_TIME + 0.28
export const FINAL_ROAR = PULLBACK_CUE + 5
export const FINAL_ROAR_RECOVERY_START = 2.55
export const FINAL_ROAR_RECOVERY_END = 2.95 / INTRO_FINAL_ROAR_SPEED

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}
const blend = (time: number, start: number, end: number) => smooth((time - start) / (end - start))
const aim = (position: Vector3, target: Vector3) => ({ position, target })

function dialogueClose(player: Vector3) {
  const eye = Vector3.add(player, Vector3.create(0, 1.55, 0))
  const towardPlayer = Vector3.normalize(Vector3.subtract(eye, DIALOGUE_EYES))
  return Vector3.add(Vector3.add(DIALOGUE_EYES, Vector3.scale(towardPlayer, 11.1)),
    Vector3.create(0, 0.36, 0))
}

function quadratic(a: Vector3, b: Vector3, c: Vector3, t: number) {
  return Vector3.lerp(Vector3.lerp(a, b, t), Vector3.lerp(b, c, t), t)
}

export function introRelicShot(player: Vector3, progress: number) {
  const dolly = smooth(progress)
  const start = Vector3.create(Math.max(-0.65, Math.min(0.65, player.x)), player.y + 1.12, player.z - 1.05)
  const wide = Vector3.create(0, 8.25, -5)
  const close = Vector3.add(RELIC_FOCUS, Vector3.create(0, 0.28, 2.55))
  const framing = blend(progress, 0.28, 0.96)
  return {
    ...aim(quadratic(start, wide, close, dolly), Vector3.lerp(RELIC_WIDE_FOCUS, RELIC_FOCUS, framing)),
    fov: 76 + (45 - 76) * framing
  }
}

export function introRelicReturnShot(player: Vector3, progress: number) {
  const from = introRelicShot(player, 1)
  const towardRelics = Vector3.normalize(Vector3.create(RELIC_FOCUS.x - player.x, 0, RELIC_FOCUS.z - player.z))
  const to = aim(Vector3.add(Vector3.add(player, Vector3.create(0, 1.35, 0)), Vector3.scale(towardRelics, -2)),
    RELIC_FOCUS)
  const t = smooth(progress)
  return {
    ...aim(Vector3.lerp(from.position, to.position, t), Vector3.lerp(from.target, to.target, t)),
    fov: from.fov + (INTRO_FOV - from.fov) * t
  }
}

export function introWalkShot(player: Vector3, arrival: number) {
  const travel = Math.max(0, arrival - 0.08)
  const ramp = Math.max(0, 1 - travel / 0.85)
  const cameraTime = arrival - 0.2 * travel * ramp * ramp
  const reveal = blend(cameraTime, 0.08, 1.08)
  const offset = introArrivalOffset(cameraTime)
  const target = Vector3.add(DRAGON_TARGET, Vector3.create(offset.x * 0.89, Math.min(offset.y * 0.66, 17.5), offset.z * 0.68))
  const position = Vector3.add(player, Vector3.create(-0.85, 0.54 + 0.42 * reveal, 4.25 + 1.1 * reveal))
  const sinceTouchdown = arrival - ARRIVAL_TOUCHDOWN
  target.y -= 1.5 * blend(sinceTouchdown, -0.38, 0.42) * (1 - blend(sinceTouchdown, 1.1, 2.2))
  if (sinceTouchdown >= 0 && sinceTouchdown < 0.72) {
    const vibration = (1 - sinceTouchdown / 0.72) ** 2
    position.x += Math.sin(sinceTouchdown * 43) * 0.052 * vibration
    position.y += Math.sin(sinceTouchdown * 49) * 0.10 * vibration
  }
  const relicView = Vector3.lerp(Vector3.add(player, Vector3.create(0, 0.82, -2.8)), RELIC_FOCUS, 0.72)
  return aim(position, Vector3.lerp(relicView, target, reveal))
}

export function introArrivalShot(player: Vector3, arrival: number) {
  const start = ARRIVAL_DURATION - DIALOGUE_PUSH_DURATION
  if (arrival < start) return introWalkShot(player, arrival)
  const from = introWalkShot(player, start)
  const t = blend(arrival, start, ARRIVAL_DURATION)
  const close = dialogueClose(player)
  const axisStart = Vector3.add(player, Vector3.create(0, 1.55, 0))
  const axis = Vector3.normalize(Vector3.subtract(DRAGON_TARGET, axisStart))
  const projected = Vector3.add(axisStart, Vector3.scale(axis,
    Vector3.dot(Vector3.subtract(from.position, axisStart), axis)))
  const approach = Vector3.lerp(projected, close, t)
  const align = Math.min(1, t / 0.58)
  const settle = 1 - align ** 3 * (10 + align * (-15 + 6 * align))
  const position = Vector3.add(approach, Vector3.scale(Vector3.subtract(from.position, projected), settle))
  return aim(position, Vector3.lerp(from.target, DIALOGUE_FRAME, blend(t, 0.30, 1)))
}

export function introCameraShot(time: number, player: Vector3) {
  const behindPlayer = Vector3.add(player, Vector3.create(-0.62, 1.02, 4))
  if (time < THREAT_CUE) return introArrivalShot(player, ARRIVAL_DURATION - THREAT_CUE + time)
  const close = dialogueClose(player)
  if (time < ORBIT_CUE) return aim(close, DIALOGUE_FRAME)
  if (time < BREATH_CUE) {
    const t = Math.max(0, Math.min(1, (time - ORBIT_CUE) / (BREATH_CUE - ORBIT_CUE)))
    const progress = t ** 3 * (10 + t * (-15 + 6 * t))
    const closeOffset = Vector3.subtract(close, DRAGON_TARGET)
    const startAngle = Math.atan2(closeOffset.x, closeOffset.z)
    const angle = startAngle + (Math.atan2(DRAGON_BACK.x, DRAGON_BACK.z - DRAGON_TARGET.z) - startAngle) * progress
    const startRadius = Math.hypot(closeOffset.x, closeOffset.z)
    const radius = startRadius + (Math.hypot(DRAGON_BACK.x, DRAGON_BACK.z - DRAGON_TARGET.z) - startRadius) * progress +
      1.35 * Math.sin(Math.PI * progress) ** 2
    const position = Vector3.create(Math.sin(angle) * radius, close.y + (DRAGON_BACK.y - close.y) * progress,
      DRAGON_TARGET.z + Math.cos(angle) * radius)
    // Pan along one unwrapped arc instead of blending two targets through the view axis.
    const face = Vector3.lerp(DIALOGUE_FRAME, DRAGON_TARGET, blend(progress, 0, 0.48))
    const from = Vector3.subtract(face, position)
    const to = Vector3.subtract(DESTRUCTION_TARGET, position)
    const pan = blend(progress, 0.28, 0.98)
    const azimuth = (delta: Vector3) => {
      const angle = Math.atan2(delta.x, delta.z)
      return angle > Math.PI / 2 ? angle - 2 * Math.PI : angle
    }
    const elevation = (delta: Vector3) => Math.atan2(delta.y, Math.hypot(delta.x, delta.z))
    const yaw = azimuth(from) + (azimuth(to) - azimuth(from)) * pan
    const pitch = elevation(from) + (elevation(to) - elevation(from)) * pan
    return aim(position, Vector3.add(position, Vector3.create(
      Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)
    )))
  }
  if (time < CHASE_CUE) return aim(DRAGON_BACK, DESTRUCTION_TARGET)
  if (time < CHASE_END) {
    const progress = blend(time, CHASE_CUE, CHASE_END)
    const throughArena = Vector3.create(2.4, 14.2, -18)
    const from = Vector3.lerp(DRAGON_BACK, throughArena, progress)
    const to = Vector3.lerp(throughArena, DESTRUCTION_CLOSE, progress)
    return aim(Vector3.lerp(from, to, progress), DESTRUCTION_TARGET)
  }
  if (time < PULLBACK_CUE) return aim(DESTRUCTION_CLOSE, DESTRUCTION_TARGET)
  if (time < FINAL_ROAR) {
    // One path for the pullback, turn and approach, with no pause at an internal waypoint.
    const phase = (time - PULLBACK_CUE) / (FINAL_ROAR - PULLBACK_CUE)
    const t = phase ** 3 * (10 + phase * (-15 + 6 * phase))
    const pullback = Vector3.create(8.9, 12.6, -10.9)
    const aroundPlayer = Vector3.add(player, Vector3.create(9.4, 3.6, 6.7))
    const position = Vector3.lerp(
      quadratic(DESTRUCTION_CLOSE, pullback, aroundPlayer, t),
      quadratic(pullback, aroundPlayer, behindPlayer, t), t
    )
    const focus = blend(t, 0.16, 0.9)
    return aim(position, quadratic(DESTRUCTION_TARGET, Vector3.create(-6, 8.2, -12), DRAGON_TARGET, focus))
  }
  return aim(behindPlayer, DRAGON_TARGET)
}
