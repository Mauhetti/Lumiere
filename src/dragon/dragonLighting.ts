import { engine, LightSource, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { EntityNames } from '../../assets/scene/entity-names'
import { sampleDragonOffset } from './dragonFlight'

export function createDragonLighting(caldeira: Entity) {
  const dragonSpot = engine.getEntityOrNullByName(EntityNames.Spotlight)
  if (dragonSpot === null) throw new Error('Spot du dragon introuvable')

  const arenaSpot = engine.getEntityOrNullByName(EntityNames.Spotlight_2)
  const displayLight = engine.getEntityOrNullByName(EntityNames.Point_light)
  const finaleLights = [arenaSpot, displayLight].flatMap(entity => {
    if (entity === null) return []
    const intensity = LightSource.getOrNull(entity)?.intensity
    return intensity === undefined ? [] : [{ entity, intensity }]
  })
  let spotOrigin = Vector3.Zero()

  return {
    setFinaleLight(fraction: number) {
      for (const { entity, intensity } of finaleLights) LightSource.getMutable(entity).intensity = intensity * fraction
    },
    beginAttack() {
      spotOrigin = { ...Transform.get(dragonSpot).position }
    },
    updateAttack(elapsed: number, adjustment: Vector3) {
      const { scale, rotation } = Transform.get(caldeira)
      const offset = Vector3.add(sampleDragonOffset(elapsed), adjustment)
      const sceneOffset = Vector3.rotate(Vector3.multiply(offset, scale), rotation)
      Transform.getMutable(dragonSpot).position = Vector3.add(spotOrigin, sceneOffset)
    },
    endAttack() {
      Transform.getMutable(dragonSpot).position = spotOrigin
    }
  }
}
