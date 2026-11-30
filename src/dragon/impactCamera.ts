import { engine, MainCamera, Transform, VirtualCamera } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'

const SHAKE_DURATION = 0.28

export function createImpactCamera() {
  const camera = engine.addEntity()
  Transform.create(camera)
  VirtualCamera.create(camera, {
    fov: 60,
    defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0.02) }
  })
  let shake: { position: Vector3; elapsed: number; strength: number; duration: number } | null = null

  const stop = () => {
    if (!shake) return
    if (MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity === camera) {
      // An absent camera ID hands control back to Explorer's normal player camera.
      MainCamera.createOrReplace(engine.CameraEntity, {})
    }
    shake = null
  }

  engine.addSystem((dt) => {
    if (!shake) return
    shake.elapsed += dt
    if (shake.elapsed >= shake.duration) {
      stop()
      return
    }
    const decay = 1 - shake.elapsed / shake.duration
    const phase = shake.elapsed * Math.PI * 26
    Transform.getMutable(camera).position = Vector3.add(shake.position,
      Vector3.create(0.1 * Math.sin(phase) * decay * shake.strength, 0.15 * Math.cos(phase) * decay * shake.strength, 0))
  })

  return {
    stop,
    start(strength = 1, duration = SHAKE_DURATION) {
      stop()
      const view = Transform.getOrNull(engine.CameraEntity)
      if (!view) return
      shake = { position: { ...view.position }, elapsed: 0, strength, duration }
      const transform = Transform.getMutable(camera)
      transform.position = shake.position
      transform.rotation = { ...view.rotation }
      MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })
    }
  }
}
