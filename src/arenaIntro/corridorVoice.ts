import { AudioSource, engine, Transform } from '@dcl/sdk/ecs'
import type { Vector3 } from '@dcl/sdk/math'
import { dragonAudio } from '../dragon/dragonAudio'

const LINES = [
  { z: 86, minimumZ: 63, ...dragonAudio.corridorWarning, text: 'Get out of here.' },
  { z: 49, minimumZ: 10, ...dragonAudio.corridorThreat,
    text: 'Poor fool, you don’t know what you’re doing.' }
] as const

export function createCorridorVoice() {
  const source = engine.addEntity()
  Transform.create(source)
  AudioSource.create(source, {
    audioClipUrl: LINES[0].src, global: true, playing: false, loop: false, volume: 1
  })
  let nextLine = 0
  let remaining = 0
  let subtitle = ''
  let threatCompleted = false

  function stop() {
    if (remaining > 0) AudioSource.stopSound(source)
    remaining = 0
    subtitle = ''
  }

  return {
    stop,
    hasPassedThreat: () => threatCompleted,
    reset() {
      stop()
      nextLine = 0
      threatCompleted = false
    },
    update(position: Vector3, dt: number) {
      const inCorridor = Math.abs(position.x) < 11 && position.y >= 1.5 && position.y <= 12 &&
        position.z >= 4.7 && position.z < 92
      if (!inCorridor) {
        if (nextLine === LINES.length && remaining > 0) {
          if (position.z < LINES[1].minimumZ) threatCompleted = true
          else nextLine--
        }
        stop()
        return ''
      }
      if (remaining > 0) {
        remaining -= dt
        if (remaining > 0) return subtitle
        if (nextLine === LINES.length) threatCompleted = true
        subtitle = ''
      }
      // Skip past a cue's range if a dev teleport bypasses that section.
      while (nextLine < LINES.length && position.z < LINES[nextLine].minimumZ) {
        nextLine++
        if (nextLine === LINES.length) threatCompleted = true
      }
      const line = LINES[nextLine]
      if (line && position.z <= line.z) {
        nextLine++
        remaining = line.duration
        subtitle = line.text
        AudioSource.playSound(source, line.src)
      }
      return subtitle
    }
  }
}
