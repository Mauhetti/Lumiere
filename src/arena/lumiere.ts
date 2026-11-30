import { HUD_CONFIRM_SECONDS, hudFlash } from '../ui/hudReveal'
import { ColliderLayer, engine, InputAction, inputSystem, MainCamera, MeshCollider,
  PointerEventType, Transform, VirtualCamera, pointerEventsSystem } from '@dcl/sdk/ecs'
import { createLumiereVisual } from './lumiereVisual'
import type { Entity } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { isPlayerInputLocked, lockPlayerMovement } from '../player/playerInput'
import { arenaToScene, sceneToArena } from './arenaSpace'

const LUMIERE_ENTRANCE = Vector3.create(3.6, 2.475, 103.56)
export const LUMIERE_EXIT = Vector3.create(1.65, 3.905, 93)
const TALK_RADIUS = 3.8
const OBSERVATION_RADIUS = 20
const RAMP_DIALOGUE_Z = 96

export function isLumiereObserved(caldera: Entity, position: Vector3, wasObserved: boolean): boolean {
  const avatar = Transform.getOrNull(engine.PlayerEntity)
  if (!avatar) return false
  const direction = Vector3.subtract(arenaToScene(caldera, position), avatar.position)
  if (Vector3.lengthSquared(direction) > OBSERVATION_RADIUS ** 2) return false
  const facing = Vector3.rotate(Vector3.Forward(), avatar.rotation)
  direction.y = 0
  facing.y = 0
  if (Vector3.lengthSquared(direction) <= 0.0001) return wasObserved
  // Separate entry and exit angles keep the form stable near the edge.
  return Vector3.dot(Vector3.normalize(direction), Vector3.normalize(facing)) >= (wasObserved ? 0.55 : 0.65)
}

export function setupLumiere(caldera: Entity, canSpeak: () => boolean, isVisible: () => boolean) {
  const anchor = engine.addEntity()
  const interaction = engine.addEntity()
  const camera = engine.addEntity()
  Transform.create(anchor, { parent: caldera, position: LUMIERE_ENTRANCE })
  const visual = createLumiereVisual(anchor, true)
  Transform.create(interaction, { parent: anchor, position: Vector3.create(0, 1, 0), scale: Vector3.create(0.9, 2, 0.9) })
  MeshCollider.setSphere(interaction, ColliderLayer.CL_POINTER)
  const eye = arenaToScene(caldera, Vector3.add(LUMIERE_ENTRANCE, Vector3.create(-1.65, 1.85, 4.4)))
  const focus = arenaToScene(caldera, Vector3.add(LUMIERE_ENTRANCE, Vector3.create(0, 1.52, 0)))
  Transform.create(camera, { position: eye, rotation: Quaternion.lookRotation(Vector3.subtract(focus, eye)) })
  VirtualCamera.create(camera, { fov: 43, defaultTransition: {
    transitionMode: VirtualCamera.Transition.Time(0.45)
  } })

  let age = 0
  let observed = false
  let confirmed = false
  let rampApproachSeen = false
  let unlock: (() => void) | undefined
  let confirmRemaining: number | undefined
  let canConfirmWithKey = false

  function close() {
    if (MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity === camera) {
      MainCamera.createOrReplace(engine.CameraEntity, {})
    }
    unlock?.()
    unlock = undefined
    confirmRemaining = undefined
  }

  function confirm() {
    if (unlock) confirmRemaining ??= HUD_CONFIRM_SECONDS
  }

  function startDialogue() {
    if (confirmed || unlock || !isVisible() || !canSpeak() || isPlayerInputLocked()) return
    canConfirmWithKey = false
    unlock = lockPlayerMovement()
    MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })
  }

  pointerEventsSystem.onPointerDown({
    entity: interaction,
    opts: { button: InputAction.IA_PRIMARY, hoverText: 'Talk to Lumiere', maxDistance: TALK_RADIUS }
  }, startDialogue)

  engine.addSystem(dt => {
    const visible = isVisible()
    if (!visible) { observed = false; visual.hide(); if (unlock) close(); return }
    age += dt
    const position = Transform.getMutable(anchor).position
    position.y = LUMIERE_ENTRANCE.y + Math.sin(age * (1.25 / 3)) * 0.0002
    observed = isLumiereObserved(caldera, position, observed)
    if (!confirmed && !unlock && canSpeak()) {
      const avatar = Transform.getOrNull(engine.PlayerEntity)
      const point = avatar && sceneToArena(caldera, avatar.position)
      // A replay can briefly report the old exit position before the spawn move takes effect.
      if (point && point.z >= RAMP_DIALOGUE_Z + 2) rampApproachSeen = true
      if (rampApproachSeen && point && Math.abs(point.x) <= 6 && point.y >= 1.5 && point.y <= 7 &&
        point.z <= RAMP_DIALOGUE_Z && point.z > 86) startDialogue()
    }
    visual.update(dt, unlock || observed ? 'particle' : 'wave')

    if (unlock) {
      if (!canSpeak()) close()
      else if (confirmRemaining !== undefined) {
        confirmRemaining -= dt
        if (confirmRemaining <= 0) {
          confirmed = true
          close()
        }
      } else if (!canConfirmWithKey) {
        canConfirmWithKey = !inputSystem.isPressed(InputAction.IA_PRIMARY)
      } else if (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)) confirm()
      return
    }
  })

  return { isSpeaking: () => unlock !== undefined, confirmFlash: () => hudFlash(HUD_CONFIRM_SECONDS - (confirmRemaining ?? HUD_CONFIRM_SECONDS)),
    soundPosition() {
      const offset = visual.soundOffset()
      return offset && isVisible() ? arenaToScene(caldera, Vector3.add(Transform.get(anchor).position, offset)) : undefined
    },
    hasConfirmed: () => confirmed, confirm,
    reset() {
      close()
      confirmed = canConfirmWithKey = false
      rampApproachSeen = false
    } }
}

export type Lumiere = ReturnType<typeof setupLumiere>
