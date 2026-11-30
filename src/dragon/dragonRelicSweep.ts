import {
  ColliderLayer, engine, GltfContainer, GltfContainerLoadingState, LoadingState, MeshCollider, ParticleSystem, Physics,
  PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, Transform, VisibilityComponent
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { triggerSceneEmote } from '~system/RestrictedActions'
import { ARENA_CENTER_Z, ARENA_RADIUS, arenaToScene, RELIC_DISPLAY, sceneToArena } from '../arena/arenaSpace'
import { lockPlayerInput } from '../player/playerInput'
import { flameSprite } from '../vfx/flameSprite'
import { createDragonBreathVfx } from './dragonBreathVfx'
import { playFireGroundImpact } from './dragonFireZones'
import { sweepMouthFrames } from './dragonRelicSweepMouth'

export const RELIC_SWEEP_CLIP = 'Dragon_Souffle_Balayage'
export const RELIC_SWEEP_DURATION = 2.2
export const RELIC_SWEEP_SPEED = 1.32
const BREATH_START = 0.72
export const RELIC_SWEEP_BREATH_END = 1.32
const HALF_WIDTH = 4.4
const WALL_SEGMENTS = 7
const CLEAR_DELAY = 3
export const RELIC_WALL_NEAR_RADIUS = 7.5
const WALL_HEIGHT = 4
const COLLIDER_DEPTH = 0.85
const WALL_WIDTH = 1.18 * 3
const WALL_MODEL = 'assets/Models/Caldeira_fendue_32x32/DragonFireWall.glb'
const CONTACT_DISTANCE = 1.05
const PUSH_DISTANCE = 10
const PUSH_LIFT_SPEED = 4
const GRAVITY = 9.81
const HIT_EMOTE = 'assets/animations/arena_breath_reaction_emote.glb'

export function createDragonRelicSweep(caldera: Entity, ignitePlayer: () => void) {
  const mouthFlame = createDragonBreathVfx(true, 0.6, 1, false, true)
  const stream = Array.from({ length: 8 }, () => createDragonBreathVfx(true, 0.35))
  const groundPoint = (progress: number) => {
    const across = 2 * progress - 1
    return arenaToScene(caldera, Vector3.add(RELIC_DISPLAY,
      Vector3.create(HALF_WIDTH * across, 0.10, 3.6 - 4.4 * Math.abs(across) ** 3)))
  }
  const wall = Array.from({ length: WALL_SEGMENTS }, (_, index) => {
    const entity = engine.addEntity()
    const section = 1 / (WALL_SEGMENTS - 1)
    const progress = index * section
    const point = groundPoint(progress)
    const before = groundPoint(Math.max(0, progress - section))
    const after = groundPoint(Math.min(1, progress + section))
    const bearing = Math.atan2(before.z - after.z, after.x - before.x) * 180 / Math.PI
    const sheet = engine.addEntity()
    Transform.create(sheet, {
      position: Vector3.add(point, Vector3.create(0, WALL_HEIGHT / 2, 0)),
      scale: Vector3.create(WALL_WIDTH, WALL_HEIGHT, 1),
      rotation: Quaternion.fromEulerDegrees(0, bearing, 0)
    })
    VisibilityComponent.create(sheet, { visible: false, propagateToChildren: true })
    GltfContainer.create(sheet, {
      src: WALL_MODEL, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0
    })
    Transform.create(entity, { position: point })
    ParticleSystem.create(entity, {
      ...flameSprite,
      active: false,
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
      loop: true, rate: 37, lifetime: 0.75, maxParticles: 30,
      shape: ParticleSystem.Shape.Cone({ radius: 0.85, angle: 25 }),
      initialVelocitySpeed: { start: 0.6, end: 2.8 },
      additionalForce: Vector3.create(index % 2 === 0 ? 1.25 : -1.25, 0.55, 0.65),
      initialSize: { start: 0.48, end: 1.18 },
      sizeOverTime: { start: 0.75, end: 1.6 },
      initialColor: { start: Color4.create(1, 0.68, 0.12, 0.75), end: Color4.create(1, 0.27, 0.03, 0.68) },
      colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.12, 0.025, 0) },
      bursts: { values: [{ time: 0, count: 10, cycles: 1 }] }
    })
    return { entity, point, sheet }
  })
  const rear = (x: number) => arenaToScene(caldera, Vector3.add(RELIC_DISPLAY, Vector3.create(x, 0.1, -2)))
  const perimeter = [rear(-HALF_WIDTH), ...wall.map(({ point }) => point), rear(HALF_WIDTH)]
  const barriers = perimeter.map((start, index) => {
    const end = perimeter[(index + 1) % perimeter.length]
    const direction = Vector3.subtract(end, start)
    const length = Math.hypot(direction.x, direction.z)
    const entity = engine.addEntity()
    Transform.create(entity, {
      position: Vector3.add(Vector3.lerp(start, end, 0.5), Vector3.create(0, WALL_HEIGHT / 2 - 0.25, 0)),
      scale: Vector3.create(length + COLLIDER_DEPTH, WALL_HEIGHT + 0.5, COLLIDER_DEPTH),
      rotation: Quaternion.fromEulerDegrees(0, Math.atan2(-direction.z, direction.x) * 180 / Math.PI, 0)
    })
    return { entity, start, direction, length, requiredFlames: Math.min(index + 1, WALL_SEGMENTS), solid: false }
  })
  let litSegments = 0
  let wallAge = 0
  let burning = false
  let holdingForFlight = false
  let timeAway = 0
  let touchLatched = false
  let evacuating = false
  let unlockMovement: (() => void) | undefined
  let stunRemaining = 0

  function setSolid(enabled: boolean) {
    for (const barrier of barriers) {
      const solid = enabled && litSegments >= barrier.requiredFlames
      if (solid === barrier.solid) continue
      barrier.solid = solid
      if (solid) MeshCollider.setBox(barrier.entity, ColliderLayer.CL_PHYSICS)
      else MeshCollider.deleteFrom(barrier.entity)
    }
  }

  function stopWall() {
    burning = false
    holdingForFlight = false
    timeAway = 0
    litSegments = 0
    wallAge = 0
    evacuating = false
    setSolid(false)
    for (const { entity, sheet } of wall) {
      const particleSystem = ParticleSystem.getMutable(entity)
      particleSystem.active = false
      particleSystem.playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      VisibilityComponent.getMutable(sheet).visible = false
    }
  }

  function stopJet() {
    mouthFlame.stop()
    for (const segment of stream) segment.stop()
  }

  function releaseMovement() {
    unlockMovement?.()
    unlockMovement = undefined
    stunRemaining = 0
  }

  function repel(avatar: Vector3, start: Vector3, fromInside: boolean) {
    ignitePlayer()
    unlockMovement = lockPlayerInput()
    stunRemaining = 2 * PUSH_LIFT_SPEED / GRAVITY + 0.15
    void triggerSceneEmote({ src: HIT_EMOTE, loop: false }).catch(() => {})
    // Bias the push toward the arena so the avatar lands on solid ground.
    const direction = Vector3.normalize(Vector3.create(fromInside ? 0 : start.x - RELIC_DISPLAY.x, 0,
      Math.max(1, start.z - RELIC_DISPLAY.z)))
    const destination = Vector3.add(start, Vector3.scale(direction, PUSH_DISTANCE))
    const radius = Math.hypot(destination.x, destination.z - ARENA_CENTER_Z)
    if (radius > ARENA_RADIUS - 0.5) {
      const ratio = (ARENA_RADIUS - 0.5) / radius
      destination.x *= ratio
      destination.z = ARENA_CENTER_Z + (destination.z - ARENA_CENTER_Z) * ratio
    }
    const travel = Vector3.subtract(arenaToScene(caldera, destination), avatar)
    const airborneTime = 2 * PUSH_LIFT_SPEED / GRAVITY
    Physics.applyImpulseToPlayer(Vector3.create(travel.x / airborneTime, PUSH_LIFT_SPEED, travel.z / airborneTime))
  }

  function checkContact(avatar: Vector3, local: Vector3) {
    const height = local.y - RELIC_DISPLAY.y
    const atWallHeight = height >= -1.2 && height <= WALL_HEIGHT + 0.45
    const touches = ({ start, direction, length }: (typeof barriers)[number]) => {
      const dx = avatar.x - start.x
      const dz = avatar.z - start.z
      const along = Math.max(0, Math.min(1, (dx * direction.x + dz * direction.z) / (length * length)))
      return Math.hypot(dx - along * direction.x, dz - along * direction.z) <= CONTACT_DISTANCE
    }
    // Count crossings of a horizontal ray to detect the enclosed side of the wall.
    let inside = false
    if (atWallHeight) {
      for (const { start, direction } of barriers) {
        if ((start.z > avatar.z) === (start.z + direction.z > avatar.z)) continue
        const x = start.x + direction.x * (avatar.z - start.z) / direction.z
        if (avatar.x < x) inside = !inside
      }
    }
    if (inside) evacuating = true
    else if (!atWallHeight || !barriers.some(touches)) evacuating = false
    setSolid(!evacuating)

    if (evacuating) {
      if (!touchLatched && !unlockMovement) {
        touchLatched = true
        repel(avatar, local, true)
      }
      return
    }
    const touching = atWallHeight && barriers.some((barrier) => barrier.solid && touches(barrier))
    if (!touching) touchLatched = false
    else if (!touchLatched && !unlockMovement) {
      touchLatched = true
      repel(avatar, local, false)
    }
  }

  return {
    reset() {
      touchLatched = false
      releaseMovement()
      stopJet()
      stopWall()
    },
    finishFlight() { holdingForFlight = false },
    isBurning: () => burning,
    updateBurn(dt: number) {
      if (unlockMovement) {
        stunRemaining -= dt
        if (stunRemaining <= 0) releaseMovement()
      }
      if (!burning) return
      wallAge += dt
      const avatar = Transform.getOrNull(engine.PlayerEntity)?.position
      const local = avatar && sceneToArena(caldera, avatar)
      const near = local && Math.hypot(local.x - RELIC_DISPLAY.x, local.z - RELIC_DISPLAY.z) <= RELIC_WALL_NEAR_RADIUS &&
        Math.abs(local.y - RELIC_DISPLAY.y) <= WALL_HEIGHT + 1
      timeAway = near ? 0 : timeAway + dt
      if (!holdingForFlight && timeAway >= CLEAR_DELAY) {
        stopWall()
        return
      }
      for (let i = 0; i < litSegments; i++) {
        const { point, sheet } = wall[i]
        if (!VisibilityComponent.get(sheet).visible &&
          GltfContainerLoadingState.getOrNull(sheet)?.currentState === LoadingState.FINISHED) {
          VisibilityComponent.getMutable(sheet).visible = true
        }
        const phase = wallAge * 9 + i * 2.2
        const height = WALL_HEIGHT - 0.55 * (1 + Math.sin(phase)) / 2
        const transform = Transform.getMutable(sheet)
        transform.position.y = point.y + height / 2
        transform.scale.y = height
        transform.scale.x = WALL_WIDTH * (0.96 + 0.07 * Math.sin(phase * 1.37 + i))
      }
      if (avatar && local) checkContact(avatar, local)
    },
    update(seconds: number, followWithAttack: boolean) {
      if (burning && followWithAttack) holdingForFlight = true
      if (seconds < BREATH_START) return
      const t = Math.min(1, (seconds - BREATH_START) / (RELIC_SWEEP_BREATH_END - BREATH_START))
      const progress = t * t * (3 - 2 * t)
      const count = Math.floor(progress * (WALL_SEGMENTS - 1)) + 1
      if (!burning) {
        burning = true
        holdingForFlight = followWithAttack
        touchLatched = false
      }
      while (litSegments < count) {
        if (litSegments === 0) playFireGroundImpact(wall[0].entity)
        const segment = wall[litSegments++]
        const particleSystem = ParticleSystem.getMutable(segment.entity)
        particleSystem.active = true
        particleSystem.playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
      if (seconds >= RELIC_SWEEP_BREATH_END) {
        stopJet()
        return
      }
      const sample = seconds * 30 - 21
      const index = Math.floor(sample)
      const a = sweepMouthFrames[index]
      const b = sweepMouthFrames[index + 1]
      const gltfMouth = Vector3.lerp(Vector3.create(...a), Vector3.create(...b), sample - index)
      // glTF uses the opposite X axis from the scene. The wall follows the mirrored mouth.
      const mouth = arenaToScene(caldera, Vector3.create(-gltfMouth.x, gltfMouth.y, gltfMouth.z))
      const target = groundPoint(progress)
      mouthFlame.moveFront(Vector3.lerp(mouth, target, 0.016))
      for (const [i, segment] of stream.entries()) {
        segment.moveFront(Vector3.lerp(mouth, target, (i + 0.42) / stream.length))
      }
    }
  }
}
