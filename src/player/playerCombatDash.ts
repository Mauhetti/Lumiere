import {
  AvatarEmoteCommand, EmoteState, engine, ParticleSystem,
  PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER_Z, getPlayerInArena } from '../arena/arenaSpace'
import { lockPlayerInput } from './playerInput'

type DashSide = 'left' | 'right'

// The emotes are authored at 30 fps. Keep the dust on their root motion.
export const COMBAT_DASH_DURATION = 65 / 30
const SLIDE_DISTANCE = 2
const SLIDE_OUT = { start: 6, end: 15 }
const SLIDE_RETURN_START = 35

export function prepareCombatDash(caldera: Entity, side: DashSide) {
  const player = Transform.getOrNull(engine.PlayerEntity)
  const local = getPlayerInArena(caldera)
  if (!player || !local) return

  const facing = Vector3.rotate(Vector3.Forward(), player.rotation)
  if (Math.hypot(facing.x, facing.z) < 0.1) return
  const forward = Vector3.normalize(Vector3.create(facing.x, 0, facing.z))
  const right = Vector3.create(forward.z, 0, -forward.x)
  const direction = Vector3.scale(right, side === 'right' ? 1 : -1)
  const { rotation, scale } = Transform.get(caldera)
  const inverse = { x: -rotation.x, y: -rotation.y, z: -rotation.z, w: rotation.w }
  const offset = Vector3.scale(direction, SLIDE_DISTANCE)
  const localOffset = Vector3.divide(Vector3.rotate(offset, inverse), scale)
  const target = Vector3.add(local, localOffset)
  if (Math.hypot(target.x, target.z - ARENA_CENTER_Z) > 15.5) return

  const origin = { ...player.position }
  const landing = Vector3.add(origin, offset)
  return { origin, landing, side }
}

function waitFor(seconds: number, done?: (elapsed: number) => boolean) {
  if (done?.(0)) return Promise.resolve(true)
  return new Promise<boolean>((resolve) => {
    let remaining = seconds
    const tick = (dt: number) => {
      remaining -= dt
      const ready = done?.(seconds - remaining) ?? false
      if (!ready && remaining > 0) return
      engine.removeSystem(tick)
      resolve(ready || !done)
    }
    engine.addSystem(tick)
  })
}

export async function performCombatDash(
  path: NonNullable<ReturnType<typeof prepareCombatDash>>,
  playPose: (side: DashSide) => Promise<boolean>,
  hipProbe: Entity,
  onMove: () => void,
  playCenteredPose?: () => Promise<boolean>
) {
  const player = engine.PlayerEntity
  const unlockInput = lockPlayerInput()
  let dust: Entity | undefined
  try {
    if (playCenteredPose) {
      const previousEvents = new Set(AvatarEmoteCommand.get(player))
      const centered = await playCenteredPose().catch((error) => {
        console.error('[Esquive] Raccord centré indisponible', error)
        return false
      })
      if (centered) {
        await waitFor(0.32, () => {
          const newEvents = Array.from(AvatarEmoteCommand.get(player)).filter((event) => !previousEvents.has(event))
          const start = newEvents.find((event) => !event.loop && (event.state ?? EmoteState.ES_STARTED) === EmoteState.ES_STARTED)
          return !!start && newEvents.some((event) => event.emoteUrn === start.emoteUrn &&
            event.timestamp >= start.timestamp && event.state === EmoteState.ES_FINISHED)
        })
      }
    }
    const hipBefore = Transform.getOrNull(hipProbe)?.position
    const hipOrigin = hipBefore ? { ...hipBefore } : undefined
    let largestPlayerShift = 0
    let firstHipShift: { time: number; metres: number } | undefined
    const before = new Set(AvatarEmoteCommand.get(player))
    if (!(await playPose(path.side))) {
      console.error('[Combat] Le client a refusé l’esquive', path.side)
      return false
    }
    const findStart = () => Array.from(AvatarEmoteCommand.get(player)).find(
      (event) => !before.has(event) && !event.loop && (event.state ?? EmoteState.ES_STARTED) === EmoteState.ES_STARTED
    )
    let started = findStart()
    let observedStartTime = started ? 0 : undefined
    const actualOrigin = Transform.getOrNull(player)?.position ?? path.origin
    const origin = { ...actualOrigin }
    const landing = Vector3.add(origin, Vector3.subtract(path.landing, path.origin))
    const emitter = engine.addEntity()
    dust = emitter
    Transform.create(emitter, { position: origin })
    ParticleSystem.create(emitter, {
      texture: { src: 'assets/Images/caldera-smoke.png' },
      active: false,
      loop: true,
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(0.42, 0.03, 0.32) }),
      rate: 48,
      maxParticles: 20,
      lifetime: 0.28,
      gravity: -0.22,
      initialSize: { start: 0.22, end: 0.48 },
      sizeOverTime: { start: 1, end: 1.7 },
      initialColor: { start: Color4.create(0.47, 0.42, 0.38, 0.52), end: Color4.create(0.58, 0.51, 0.45, 0.65) },
      colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) }
    })
    const ease = (value: number) => {
      const t = Math.max(0, Math.min(1, value))
      return t * t * (3 - 2 * t)
    }
    let terminalState: EmoteState | undefined
    let nextMove = 0
    const moveFrames = [SLIDE_OUT.start, SLIDE_RETURN_START]
    await waitFor(COMBAT_DASH_DURATION + 0.15, (elapsed) => {
      started ??= findStart()
      if (started && observedStartTime === undefined) observedStartTime = elapsed
      const playbackTime = Math.max(0, elapsed - (observedStartTime ?? 0))
      const frame = playbackTime * 30 + 1
      const playerPosition = Transform.getOrNull(player)?.position
      if (playerPosition) {
        largestPlayerShift = Math.max(largestPlayerShift,
          Math.hypot(playerPosition.x - path.origin.x, playerPosition.z - path.origin.z))
      }
      const hip = Transform.getOrNull(hipProbe)?.position
      if (!firstHipShift && hip && hipOrigin) {
        const metres = Math.hypot(hip.x - hipOrigin.x, hip.z - hipOrigin.z)
        if (metres > 0.3) firstHipShift = { time: playbackTime, metres }
      }
      const progress = ease((frame - SLIDE_OUT.start) / (SLIDE_OUT.end - SLIDE_OUT.start))
      const position = Vector3.lerp(origin, landing, progress)
      Transform.getMutable(emitter).position = { ...position, y: position.y + 0.045 }
      const moving = frame > SLIDE_OUT.start && frame < SLIDE_OUT.end
      if (ParticleSystem.get(emitter).active !== moving) ParticleSystem.getMutable(emitter).active = moving
      const terminal = Array.from(AvatarEmoteCommand.get(player)).find((event) =>
        !before.has(event) && started !== undefined && event.emoteUrn === started.emoteUrn &&
        event.timestamp >= started.timestamp &&
        (event.state === EmoteState.ES_FINISHED || event.state === EmoteState.ES_INTERRUPTED)
      )
      terminalState = terminal?.state
      if (terminalState !== undefined) {
        console.log('[Esquive] Durée observée', (elapsed - (observedStartTime ?? 0)).toFixed(2), 's', path.side,
          terminalState === EmoteState.ES_FINISHED ? 'terminée' : 'interrompue')
      } else if (frame >= moveFrames[nextMove]) {
        onMove()
        nextMove = frame >= SLIDE_RETURN_START ? moveFrames.length : 1
      }
      return terminalState !== undefined
    })
    console.log('[Esquive] Diagnostic', path.side,
      'déplacement réel maximal', largestPlayerShift.toFixed(2), 'm',
      firstHipShift
        ? `premier décalage du bassin ${firstHipShift.metres.toFixed(2)} m à ${firstHipShift.time.toFixed(2)} s`
        : 'décalage du bassin indisponible ou inférieur à 0,30 m')
    if (terminalState === undefined) console.log('[Esquive] Fin non signalée par le client', path.side)
    return terminalState !== EmoteState.ES_INTERRUPTED
  } finally {
    if (dust !== undefined) engine.removeEntity(dust)
    unlockInput()
  }
}
