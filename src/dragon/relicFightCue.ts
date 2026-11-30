import { AudioSource, engine, MainCamera, Transform, VirtualCamera } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { arenaToScene } from '../arena/arenaSpace'
import { lockPlayerInput } from '../player/playerInput'
import { dragonAudio } from './dragonAudio'

const TAUNT_RECOVERY = 0.44
const TAUNT_VOICE_SECONDS = dragonAudio.stoneTaunt.duration / dragonAudio.stoneTaunt.speed

export function createRelicFightCue(caldera: Entity, blendTaunt: (dt: number, speechTime?: number) => void) {
  const camera = engine.addEntity()
  const voice = engine.addEntity()
  Transform.create(camera)
  Transform.create(voice)
  VirtualCamera.create(camera, { fov: 51, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0.28) } })
  let unlock: (() => void) | undefined
  let elapsed = 0
  let duration = 0
  let taunt = false
  let avatarEye: Vector3 | undefined
  const hud = { subtitle: '' }

  function frame(progress: number) {
    const eye = avatarEye ?? arenaToScene(caldera, Vector3.create(-5.2, 8.7 + 0.22 * progress, -19.6 - 1.4 * progress))
    const target = arenaToScene(caldera, Vector3.create(0, taunt ? 14.7 : 13.7, -31.5))
    const pose = Transform.getMutable(camera)
    pose.position = eye
    pose.rotation = Quaternion.lookRotation(Vector3.subtract(target, eye))
  }

  function stop() {
    if (!unlock) return
    if (taunt) blendTaunt(0)
    if (MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity === camera) MainCamera.createOrReplace(engine.CameraEntity, {})
    AudioSource.stopSound(voice)
    unlock()
    unlock = undefined
    hud.subtitle = ''
  }

  return {
    hud, isPlaying: () => unlock !== undefined, pausesCombat: () => taunt && unlock !== undefined, stop,
    start(dialogue: boolean) {
      taunt = dialogue
      const player = Transform.getOrNull(engine.PlayerEntity)
      avatarEye = dialogue && player ? Vector3.add(player.position, Vector3.create(0, 1.6, 0)) : undefined
      elapsed = 0
      duration = taunt ? TAUNT_VOICE_SECONDS + TAUNT_RECOVERY : 1.16
      unlock = lockPlayerInput()
      hud.subtitle = taunt ? 'How dare you?' : ''
      AudioSource.createOrReplace(voice, { audioClipUrl: taunt ? dragonAudio.stoneTaunt.src : dragonAudio.stoneHit,
        pitch: taunt ? dragonAudio.stoneTaunt.speed : 0.75, playing: true, global: true })
      frame(0)
      MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })
      return duration
    },
    update(dt: number) {
      if (!unlock) return
      elapsed += dt
      frame(Math.min(1, elapsed / duration))
      if (taunt) blendTaunt(dt, elapsed * dragonAudio.stoneTaunt.speed)
      if (elapsed >= duration) stop()
    }
  }
}
