import { AvatarModifierArea, AvatarModifierType, engine, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { getPlayer } from '@dcl/sdk/src/players'
import { ARENA_CENTER_Z, GALLERY_ROCK_APPROACH_Z, sceneToArena } from './arenaSpace'

export function setupSoloVolcano(caldera: Entity, clearDemoEffects: () => void) {
  const arenaEntranceZ = 4
  const zones = [
    {
      center: Vector3.create(0, 14, (GALLERY_ROCK_APPROACH_Z + arenaEntranceZ) / 2),
      size: Vector3.create(22, 32, GALLERY_ROCK_APPROACH_Z - arenaEntranceZ)
    },
    {
      center: Vector3.create(0, 14, ARENA_CENTER_Z),
      size: Vector3.create(67, 32, 2 * (arenaEntranceZ + 1 - ARENA_CENTER_Z))
    }
  ]
  // A single client-side mask covers both zones. Releasing a cinematic must not remove
  // an overlapping mask and restore avatars that are still inside the volcano.
  const mask = engine.addEntity()
  const minZ = zones[1].center.z - zones[1].size.z / 2
  const maxZ = GALLERY_ROCK_APPROACH_Z
  const area = Vector3.create(zones[1].size.x, zones[1].size.y, maxZ - minZ)
  Transform.create(mask, { parent: caldera, position: Vector3.create(0, 14, (minZ + maxZ) / 2) })

  function isSolo() {
    const avatar = Transform.getOrNull(engine.PlayerEntity)
    if (!avatar) return false
    const { x, y, z } = sceneToArena(caldera, avatar.position)
    return zones.some(({ center, size }) =>
      Math.abs(x - center.x) <= size.x / 2 &&
      Math.abs(y - center.y) <= size.y / 2 &&
      Math.abs(z - center.z) <= size.z / 2)
  }

  let active = false
  let maskedFor: string | undefined
  let hideLocalAvatar = false
  let localAvatarWasHidden = false

  function updateMask() {
    const solo = isSolo()
    if (solo && !active) clearDemoEffects()
    active = solo
    const localId = solo ? getPlayer()?.userId.toLowerCase() : undefined
    if (localId === maskedFor && hideLocalAvatar === localAvatarWasHidden) return
    if (localId) {
      const excludeIds = hideLocalAvatar ? [] : [localId]
      if (AvatarModifierArea.has(mask)) AvatarModifierArea.getMutable(mask).excludeIds = excludeIds
      else AvatarModifierArea.create(mask, { area, excludeIds, modifiers: [AvatarModifierType.AMT_HIDE_AVATARS] })
    } else {
      AvatarModifierArea.deleteFrom(mask)
    }
    maskedFor = localId
    localAvatarWasHidden = hideLocalAvatar
  }

  engine.addSystem(updateMask)
  return {
    isSolo,
    setLocalAvatarHidden(hidden: boolean) {
      if (hideLocalAvatar === hidden) return
      hideLocalAvatar = hidden
      updateMask()
    }
  }
}
