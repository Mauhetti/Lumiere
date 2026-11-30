import { engine, MainCamera, PointerLock, PrimaryPointerInfo, Transform, VirtualCamera } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { getExplorerInformation } from '~system/Runtime'
import { movePlayerTo } from '~system/RestrictedActions'

const AIM_DISTANCE = 2
const SHOULDER = 0.45
const BACK = Math.sqrt(AIM_DISTANCE ** 2 - SHOULDER ** 2)
const TRANSITION = 0.18
const DEG = Math.PI / 180

export function createStoneAimCamera() {
  const camera = engine.addEntity()
  Transform.create(camera)
  VirtualCamera.create(camera, { fov: 60, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(TRANSITION) } })
  const ownsView = () => MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity === camera
  const pointerLocked = () => PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked
  let hasMouselook = true
  void getExplorerInformation({}).then(({ platform }) => {
    hasMouselook = !/mobile|android|ios/i.test(platform)
  }).catch(() => {})
  let yaw = 0
  let pitch = 0
  let handoff = 0
  let captureRequested = false
  let dragDirection: Vector3 | undefined
  let captureLostFor = 0

  function stop() {
    handoff++
    captureRequested = false
    dragDirection = undefined
    captureLostFor = 0
    if (ownsView()) {
      MainCamera.createOrReplace(engine.CameraEntity, {})
    }
  }

  return {
    update(player: Vector3, dt: number, finishingNativeDrag: boolean, captureClick: boolean) {
      if (!hasMouselook) return
      handoff++
      const active = MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity
      if (active !== undefined && active !== camera) return
      const view = Transform.getOrNull(engine.CameraEntity)
      if (finishingNativeDrag && active !== camera) {
        if (view) dragDirection = Vector3.rotate(Vector3.Forward(), view.rotation)
        return
      }
      if (!captureRequested || captureClick) {
        captureRequested = true
        if (pointerLocked() !== true) {
          // Request capture once per pickup so Esc and Explorer menus can still release it.
          PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: true })
          return
        }
      }
      const pointer = PrimaryPointerInfo.getOrNull(engine.RootEntity)
      const hasCapturedPointer = pointerLocked() === true && pointer !== null
      captureLostFor = hasCapturedPointer ? 0 : captureLostFor + dt
      if (!hasCapturedPointer && active !== camera) return
      if (captureLostFor > 0.22) {
        MainCamera.createOrReplace(engine.CameraEntity, {})
        return
      }
      if (active !== camera) {
        if (!view) return
        const forward = dragDirection ?? Vector3.rotate(Vector3.Forward(), view.rotation)
        dragDirection = undefined
        yaw = Math.atan2(forward.x, forward.z) / DEG
        pitch = -Math.atan2(forward.y, Math.hypot(forward.x, forward.z)) / DEG
      } else {
        const delta = hasCapturedPointer ? pointer?.screenDelta : undefined
        if (delta && (delta.x || delta.y)) {
          yaw += delta.x * 0.15
          if (delta.y) pitch = Math.max(-89, Math.min(89, pitch + delta.y * 0.15))
        }
      }
      const rotation = Quaternion.fromEulerDegrees(pitch, yaw, 0)
      const offset = Vector3.rotate(Vector3.create(SHOULDER, 0, -BACK), Quaternion.fromEulerDegrees(0, yaw, 0))
      const pose = Transform.getMutable(camera)
      pose.position = Vector3.add(Vector3.add(player, Vector3.create(0, 1.58, 0)), offset)
      pose.rotation = rotation
      if (active !== camera) {
        MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })
      }
    },
    view: () => Transform.getOrNull(ownsView() ? camera : engine.CameraEntity),
    acceptsClick: () => !hasMouselook || (ownsView() && pointerLocked() === true),
    releaseFacing() {
      if (!ownsView()) { stop(); return }
      const player = Transform.getOrNull(engine.PlayerEntity)
      if (!player) { stop(); return }
      const request = ++handoff
      const pose = Transform.get(camera)
      const forward = Vector3.rotate(Vector3.Forward(), pose.rotation)
      // Seed the native view before releasing the virtual camera.
      void movePlayerTo({ newRelativePosition: { ...player.position },
        cameraTarget: Vector3.add(pose.position, Vector3.scale(forward, 200)) })
        .catch(error => console.error('[Stone Aim] View handoff failed', error))
        .finally(() => { if (handoff === request) stop() })
    },
    stop
  }
}
