import { AudioSource, engine, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'

const SOUND = 'assets/Audio/sfx-lumiere-loop.wav'
const MAX_VOLUME = 0.7
const RADIUS = 5

export function setupLumiereAmbience(positions: () => (Vector3 | undefined)[], dialogueOpen: () => boolean) {
  const emitter = engine.addEntity()
  // Explorer requires a Transform even for global audio.
  Transform.create(emitter)
  AudioSource.create(emitter, { audioClipUrl: SOUND, global: true, loop: true, playing: false, volume: 0 })
  let volume = 0

  engine.addSystem(dt => {
    const avatar = Transform.getOrNull(engine.PlayerEntity)
    const speaking = dialogueOpen()
    let proximity = 0
    if (avatar && !speaking) {
      const listener = Vector3.add(avatar.position, Vector3.create(0, 1.3, 0))
      for (const position of positions()) {
        if (position) proximity = Math.max(proximity, 1 - Vector3.distance(listener, position) / RADIUS)
      }
    }
    const target = MAX_VOLUME * (speaking ? 1 : proximity ** 2 * (3 - 2 * proximity))
    const next = volume + (target - volume) * -Math.expm1(-14 * Math.min(dt, 0.1))
    const audible = next < 0.001 ? 0 : next
    if (audible === volume) return
    const audio = AudioSource.getMutable(emitter)
    audio.volume = volume = audible
    audio.playing = volume > 0
  })
}
