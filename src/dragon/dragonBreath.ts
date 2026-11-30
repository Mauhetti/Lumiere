import {
  ColliderLayer, engine, LightSource, Material, MaterialTransparencyMode, MeshRenderer, RaycastQueryType,
  raycastSystem, Transform, VisibilityComponent
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'
import { createDragonBreathVfx } from './dragonBreathVfx'
import type { createDragonColliders } from './dragonColliders'
import { createDragonFireZones, FIRE_RADIUS, isInFireArea } from './dragonFireZones'
import { arenaToScene, getPlayerInArena } from '../arena/arenaSpace'

const LOCK_LEAD = 1
const TRAVEL_TIME = 0.5
const IMPACT_HOLD = 0.25
const REVEAL_DELAY = 0.1
const WARNING_RADIUS = 4.5
const WARNING_OFFSET = 1.7
const WARNING_COLOR = Color4.create(0.52, 0.015, 0.025, 0.20)
const IMPACT_COLOR = Color4.create(1, 0.02, 0.03, 0.40)
const DAMAGE = 20
// Positions of Gueule sampled from Dragon_Attaque_Vol at the three launch times.
const SHOTS = [
  { fireTime: 4, mouth: Vector3.create(0, 18.98, -25.26) },
  { fireTime: 7, mouth: Vector3.create(0, 18.57, -25.20) },
  { fireTime: 10, mouth: Vector3.create(0, 18.91, -25.30) }
]
type Shot = (typeof SHOTS)[number]

export function createDragonBreath(
  caldera: Entity, dragon: Entity, onDamage: (damage: number) => boolean,
  nearestSurface: ReturnType<typeof createDragonColliders>['nearestSurface'],
  tryParry: (source: Vector3) => boolean, attackTarget: () => Entity
) {
  const marker = engine.addEntity()
  const floorProbe = engine.addEntity()
  const breathLight = engine.addEntity()
  const vfx = createDragonBreathVfx(false, 1, 1, false, true)
  const fireZones = createDragonFireZones(onDamage)
  Transform.create(marker)
  VisibilityComponent.create(marker, { visible: true })
  Transform.create(floorProbe)
  Transform.create(breathLight)
  LightSource.create(breathLight, {
    type: LightSource.Type.Point({}), active: false, intensity: 0, range: 24,
    color: Color3.create(1, 0.48, 0.09), shadow: false
  })

  let impactPoint: Vector3 | null = null
  let lockedTarget: Vector3 | null = null
  let activeShot: Shot | null = null
  let revealed = false
  let previousTime = 0

  const stopJet = () => {
    vfx.stop()
    LightSource.getMutable(breathLight).active = false
  }

  const clear = () => {
    raycastSystem.removeRaycasterEntity(floorProbe)
    MeshRenderer.deleteFrom(marker)
    stopJet()
    impactPoint = null
    lockedTarget = null
    activeShot = null
    revealed = false
  }

  const showMarker = (centre: Vector3, radius: number, color: Color4) => {
    const ground = Transform.getMutable(marker)
    ground.position = Vector3.add(centre, Vector3.create(0, 0.04, 0))
    ground.scale = Vector3.create(radius * 2, 0.035, radius * 2)
    if (!MeshRenderer.has(marker)) MeshRenderer.setCylinder(marker)
    Material.setPbrMaterial(marker, {
      albedoColor: color,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
      emissiveColor: Color3.create(color.r, color.g, color.b),
      emissiveIntensity: 0.8,
      metallic: 0,
      roughness: 1,
      specularIntensity: 0,
      directIntensity: 0,
      castShadows: false
    })
    VisibilityComponent.getMutable(marker).visible = true
  }

  const lock = (shot: Shot) => {
    const target = getPlayerInArena(caldera, attackTarget())
    if (!target) return

    clear()
    const player = arenaToScene(caldera, target)
    activeShot = shot
    lockedTarget = target
    impactPoint = { ...player }
    const angle = (Math.sin(target.x * 12.9898 + target.z * 78.233) + 1) * Math.PI
    // Offset the warning so its centre doesn't give away the exact point.
    const warningCentre = Vector3.add(player, Vector3.create(
      Math.cos(angle) * WARNING_OFFSET, 0, Math.sin(angle) * WARNING_OFFSET
    ))
    showMarker(warningCentre, WARNING_RADIUS, WARNING_COLOR)

    Transform.getMutable(floorProbe).position = Vector3.add(impactPoint, Vector3.create(0, 0.1, 0))
    raycastSystem.registerGlobalDirectionRaycast({
      entity: floorProbe,
      opts: {
        direction: Vector3.Down(), maxDistance: 20, continuous: false,
        collisionMask: ColliderLayer.CL_PHYSICS, queryType: RaycastQueryType.RQT_QUERY_ALL
      }
    }, (result) => {
      const floor = nearestSurface(result.hits)?.position
      if (lockedTarget !== target || !impactPoint || !floor || previousTime >= shot.fireTime) return
      impactPoint = { ...impactPoint, y: floor.y }
      Transform.getMutable(marker).position.y = floor.y + 0.04
    })
  }

  const mouthPosition = (shot: Shot) => {
    const dragonTransform = Transform.get(dragon)
    const localMouth = Vector3.add(dragonTransform.position, Vector3.rotate(shot.mouth, dragonTransform.rotation))
    return arenaToScene(caldera, localMouth)
  }

  const updateJet = (shot: Shot, target: Vector3, elapsed: number) => {
    const mouth = mouthPosition(shot)
    const progress = (elapsed - shot.fireTime) / TRAVEL_TIME
    const front = Vector3.lerp(mouth, target, progress)
    vfx.moveFront(front)
    const direction = Vector3.normalize(Vector3.subtract(target, mouth))
    Transform.getMutable(breathLight).position = Vector3.add(front, Vector3.scale(direction, 0.72))
    const light = LightSource.getMutable(breathLight)
    light.active = true
    light.intensity = 80000 * Math.min(1, 0.55 + progress * 4.5)
  }

  return {
    reset() {
      clear()
      previousTime = 0
    },
    updateFireZones: fireZones.update,
    fireSoundVolumeAt: fireZones.soundVolumeAt,
    clearFireZones: fireZones.clear,
    updateLock(elapsed: number): Vector3 | null {
      for (const shot of SHOTS) {
        const lockTime = shot.fireTime - LOCK_LEAD
        if (previousTime < lockTime && elapsed >= lockTime && elapsed < shot.fireTime + TRAVEL_TIME) lock(shot)
      }
      const clearTime = activeShot ? activeShot.fireTime + TRAVEL_TIME + IMPACT_HOLD : 0
      return elapsed < clearTime ? lockedTarget : null
    },
    update(elapsed: number) {
      const shot = activeShot
      if (shot && impactPoint) {
        const impactTime = shot.fireTime + TRAVEL_TIME
        const clearTime = impactTime + IMPACT_HOLD

        if (!revealed && elapsed >= shot.fireTime + REVEAL_DELAY && elapsed < impactTime) {
          showMarker(impactPoint, FIRE_RADIUS, IMPACT_COLOR)
          revealed = true
        }
        if (!revealed && elapsed < impactTime) {
          const warningAge = elapsed - (shot.fireTime - LOCK_LEAD)
          const blink = (warningAge >= 0.2 && warningAge < 0.34) ||
            (warningAge >= 0.55 && warningAge < 0.69)
          if (VisibilityComponent.get(marker).visible === blink) VisibilityComponent.getMutable(marker).visible = !blink
        }
        if (elapsed >= shot.fireTime && elapsed < impactTime) updateJet(shot, impactPoint, elapsed)
        if (previousTime < impactTime && elapsed >= impactTime) {
          stopJet()
          const player = Transform.getOrNull(engine.PlayerEntity)?.position
          const inImpact = !!player && isInFireArea(player, impactPoint)
          const blocked = inImpact && tryParry(mouthPosition(shot))
          const directHit = inImpact && !blocked && onDamage(DAMAGE)
          fireZones.ignite(impactPoint, directHit || blocked)
          MeshRenderer.deleteFrom(marker)
        }
        if (elapsed >= clearTime) clear()
      }
      previousTime = elapsed
    }
  }
}
