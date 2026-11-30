import { AudioSource, engine, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import type { Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER_Z, ARENA_RADIUS, LAVA_POOL_CENTER_Z, LAVA_POOL_RADIUS, sceneToArena } from './arenaSpace'

const LAVA_SOUND = 'assets/Audio/sfx-lava.mp3'
const LAVA_AUDIO_RANGE = 3

export function setupLavaAmbience(caldera: Entity, fireVolumeAt: (position: Vector3) => number) {
  const emitter = engine.addEntity()
  Transform.create(emitter)
  AudioSource.create(emitter, { audioClipUrl: LAVA_SOUND, global: true, loop: true, playing: false, volume: 0 })
  let volume = 0

  engine.addSystem(dt => {
    const player = Transform.getOrNull(engine.PlayerEntity)
    let target = 0
    if (player) {
      const point = sceneToArena(caldera, player.position)
      const radialDistance = Math.hypot(point.x, point.z - ARENA_CENTER_Z)
      const abovePool = Math.hypot(point.x, point.z - LAVA_POOL_CENTER_Z) <= LAVA_POOL_RADIUS
      const lavaDistance = Math.hypot(Math.max(0, ARENA_RADIUS - radialDistance), Math.max(0, point.y - 3.24))
      const lavaVolume = abovePool ? Math.max(0, 1 - lavaDistance / LAVA_AUDIO_RANGE) : 0
      // Use the loudest nearby source so overlapping fires cannot stack the loop.
      target = 0.65 * Math.max(lavaVolume, fireVolumeAt(player.position))
    }
    const next = volume + (target - volume) * -Math.expm1(-12 * dt)
    const audible = next >= 0.003 ? next : 0
    if (audible === volume) return
    volume = audible
    const audio = AudioSource.getMutable(emitter)
    audio.volume = volume
    audio.playing = volume > 0
  })
}
