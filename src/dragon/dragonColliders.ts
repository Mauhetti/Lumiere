import type { Entity } from '@dcl/sdk/ecs'

interface CollisionHit {
  entityId?: number
  meshName?: string
  length: number
}

const AIM_TARGET_COLLIDER = /^(Hanches|Torse|Cou_bas|Cou_haut|Crane|Machoire)_collider/i

export function createDragonColliders(dragon: Entity) {
  const isDragonHit = (hit: CollisionHit) => hit.entityId === dragon ||
    (hit.entityId === undefined && AIM_TARGET_COLLIDER.test(hit.meshName ?? ''))

  return {
    isDragonHit,
    isAimTarget(hit: CollisionHit) {
      // Some clients omit meshName. The dragon's physics layer only exposes body colliders.
      return isDragonHit(hit) && (!hit.meshName || AIM_TARGET_COLLIDER.test(hit.meshName))
    },
    nearestSurface<T extends CollisionHit>(hits: readonly T[], includeDragon = false): T | undefined {
      let nearest: T | undefined
      for (const hit of hits) {
        if (!includeDragon && isDragonHit(hit)) continue
        if (!nearest || hit.length < nearest.length) nearest = hit
      }
      return nearest
    }
  }
}
