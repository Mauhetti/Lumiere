import { engine, GltfContainer, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER_Z } from './arenaSpace'

const ARENA_FLOOR_Y = 4.25

export function setupArenaMosaic(caldera: Entity) {
  const mosaic = engine.addEntity()
  Transform.create(mosaic, {
    parent: caldera,
    position: Vector3.create(0, ARENA_FLOOR_Y, ARENA_CENTER_Z),
    scale: Vector3.create(0.72, 1, 0.72)
  })
  GltfContainer.create(mosaic, {
    src: 'assets/Models/Caldeira_fendue_32x32/ArenaMosaic.glb',
    visibleMeshesCollisionMask: 0,
    invisibleMeshesCollisionMask: 0
  })
}
