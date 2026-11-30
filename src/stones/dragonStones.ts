import {
  AvatarAnchorPointType, AvatarAttach, AvatarMask, Billboard, ColliderLayer, engine, inputSystem, InputAction, Material,
  MaterialTransparencyMode,
  GltfContainer, MeshRenderer, PointerEventType, RaycastQueryType, raycastSystem, TextShape, Transform
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { triggerEmote, triggerSceneEmote } from '~system/RestrictedActions'
import type { createDragonColliders } from '../dragon/dragonColliders'
import { ARENA_CENTER_Z, RELIC_DISPLAY, arenaToScene, getPlayerInArena, sceneToArena } from '../arena/arenaSpace'
import { chargedStoneTarget, initialStoneMotion, PERFECT_CHARGE_MAX, PERFECT_CHARGE_MIN,
  reflectStone, sampleStoneFlight, stoneFlightDuration } from './stoneTrajectory'
import { createStoneAimGuide } from './stoneAimGuide'
import { createStoneAimCamera } from './stoneAimCamera'

type StoneState = 'dormant' | 'ground' | 'held' | 'throwing' | 'airborne' | 'respawning'

const PICKUP_RANGE = 0.55
const RESPAWN_TIME = 8
const PLATFORM_RESPAWN_TIME = 30
const RANGE = 50
const CHARGE_SECONDS = 1.2
const CHARGE_RESULT_SECONDS = 0.72
const AIM_PROBE_INTERVAL = 1 / 20
const IMPACT_TIME = 0.5
const IMPACT_SURFACE_OFFSET = 0.35
const RELEASE_DELAY = 0.24
const MAX_FLIGHT_TIME = 8
const STONE_THROW_EMOTE = 'assets/animations/sword_attack_emote.glb'
const REST_SPEED = 2
const STONE_SURFACE_OFFSET = 0.09
const STONE_SIZE = Vector3.create(0.65 / 3, 0.42 / 3, 0.54 / 3)
const STONE_COUNT = 14
const STONE_SPREAD_RADIUS = 13.8
const MIN_STONE_SPACING = 3
const HIGHLIGHT_SIZE = Vector3.create(0.52, 0.52, 0.52)
const HELD_STONE_OFFSET = Vector3.create(0, 0.16, 0)

export function setupDragonStones(dragon: {
  caldera: Entity
  entity: Entity
  isLoaded(): boolean
  hitHeading(): Vector3
  isDragonHit: ReturnType<typeof createDragonColliders>['isDragonHit']
  isAimTarget: ReturnType<typeof createDragonColliders>['isAimTarget']
  nearestSurface: ReturnType<typeof createDragonColliders>['nearestSurface']
  takeStoneHit(rear: boolean): void
  health: { current: number }
}, isCinematic: () => boolean, demo: {
  pickup(): void
  drop(): void
  launch(start: Vector3, end: Vector3): void
  hit(rear: boolean): void
}, canGrabRelics: () => boolean, isPaused: () => boolean, canPickUpStone: () => boolean) {
  const probe = engine.addEntity()
  const rightHand = engine.addEntity()
  const heldStone = engine.addEntity()
  const remoteStones = new Map<string, { hand: Entity; stone: Entity }>()
  const impact = engine.addEntity()
  const aimCamera = createStoneAimCamera()
  AvatarAttach.create(rightHand, { anchorPointId: AvatarAnchorPointType.AAPT_RIGHT_HAND })
  Transform.create(heldStone, { parent: rightHand, position: HELD_STONE_OFFSET, scale: STONE_SIZE })
  Transform.create(impact, { parent: dragon.entity })
  Billboard.create(impact)
  Transform.create(probe)

  const styleStone = (entity: Entity, shade: number) => {
    Material.setPbrMaterial(entity, {
      albedoColor: Color4.create(shade, shade * 0.95, shade * 0.87, 1),
      roughness: 1
    })
  }
  type Flight = ReturnType<typeof initialStoneMotion> & { hitDragon: boolean; age: number }
  type Projectile = { entity: Entity; probe: Entity; trail: Entity[]; flight: Flight | null; stepPending: boolean; stepElapsed: number }
  function createProjectile(): Projectile {
    const entity = engine.addEntity()
    const probe = engine.addEntity()
    Transform.create(entity, { scale: STONE_SIZE })
    Transform.create(probe)
    styleStone(entity, 0.46)
    const trail = Array.from({ length: 3 }, (_, index) => {
      const segment = engine.addEntity()
      Transform.create(segment)
      Material.setPbrMaterial(segment, {
        albedoColor: Color4.create(1, 1, 1, 0.68 - index * 0.2),
        emissiveColor: Color3.White(), emissiveIntensity: 0.6 - index * 0.18,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
        roughness: 1, castShadows: false
      })
      return segment
    })
    return { entity, probe, trail, flight: null, stepPending: false, stepElapsed: 0 }
  }
  const localProjectile = createProjectile()
  const remoteProjectiles = new Map<string, Projectile>()
  styleStone(heldStone, 0.46)

  const stones = Array.from({ length: STONE_COUNT }, (_, i) => {
    const entity = engine.addEntity()
    const highlight = engine.addEntity()
    Transform.create(entity, { scale: STONE_SIZE })
    Transform.create(highlight, { scale: Vector3.Zero() })
    GltfContainer.create(highlight, {
      src: 'assets/Models/stone-pickup-ring.glb',
      visibleMeshesCollisionMask: ColliderLayer.CL_NONE,
      invisibleMeshesCollisionMask: ColliderLayer.CL_NONE
    })
    styleStone(entity, 0.4 + (i % 3) * 0.04)
    return { entity, highlight, respawn: 0, spawn: Vector3.Zero(), state: 'dormant' as StoneState }
  })

  function hideHighlights() {
    for (const { highlight } of stones) Transform.getMutable(highlight).scale = Vector3.Zero()
  }

  let placed = false
  let blastTime: number | undefined
  let held: (typeof stones)[number] | undefined
  let thrown: (typeof stones)[number] | undefined
  const aimGuide = createStoneAimGuide(dragon)
  let chargeAction: InputAction | undefined
  let charge = 0
  let chargeResult: { power: number; remaining: number } | undefined
  let aimProbeWait = 0
  let aimHit: { origin: Vector3; direction: Vector3; distance: number } | undefined
  let aimSampleId = 0
  let lastAim: { direction: Vector3; target: Vector3 } | undefined
  let finishingNativeDrag = false
  let nearby: (typeof stones)[number] | undefined
  let pending: { start: Vector3; end: Vector3; remaining: number } | null = null
  let impactRemaining = 0
  const showImpact = (point: Vector3, normal: Vector3) => {
    const { position, rotation, scale } = Transform.get(dragon.entity)
    const surface = sceneToArena(dragon.caldera, Vector3.add(point, Vector3.scale(normal, IMPACT_SURFACE_OFFSET)))
    const inverse = Quaternion.create(-rotation.x, -rotation.y, -rotation.z, rotation.w)
    Transform.getMutable(impact).position = Vector3.divide(
      Vector3.rotate(Vector3.subtract(surface, position), inverse), scale)
    TextShape.createOrReplace(impact, {
      text: '×',
      width: 0.85,
      height: 0.85,
      fontAutoSize: true,
      textColor: Color4.create(1, 0.05, 0.04, 1),
      outlineColor: Color3.create(0.21, 0.02, 0.02),
      outlineWidth: 0.2
    })
    impactRemaining = IMPACT_TIME
  }

  const placeStones = () => {
    const locations: Vector3[] = []
    for (const stone of stones) {
      const { entity } = stone
      const spreadRadius = locations.length < 3 ? STONE_SPREAD_RADIUS / 2 : STONE_SPREAD_RADIUS
      let location: Vector3 | undefined
      let bestSpacing = 0
      let candidates = 0
      while (candidates < 8) {
        const angle = Math.random() * 2 * Math.PI
        const radius = Math.sqrt(Math.random()) * spreadRadius
        const point = Vector3.create(Math.cos(angle) * radius, 4.32, ARENA_CENTER_Z + Math.sin(angle) * radius)
        if (Math.hypot(point.x - RELIC_DISPLAY.x, point.z - RELIC_DISPLAY.z) < 1.9) continue
        const spacing = Math.min(...locations.map(other => Vector3.distance(point, other)))
        if (spacing < MIN_STONE_SPACING) continue
        candidates++
        if (spacing <= bestSpacing) continue
        location = point
        bestSpacing = spacing
      }
      if (!location) continue
      locations.push(location)
      const transform = Transform.getMutable(entity)
      stone.spawn = arenaToScene(dragon.caldera, location)
      transform.position = stone.spawn
      raycastSystem.registerGlobalDirectionRaycast({
        entity,
        opts: {
          direction: Vector3.Down(), originOffset: Vector3.create(0, 3, 0), maxDistance: 12,
          collisionMask: ColliderLayer.CL_PHYSICS, queryType: RaycastQueryType.RQT_QUERY_ALL, continuous: false
        }
      }, ({ hits }) => {
        const floor = dragon.nearestSurface(hits)?.position
        if (!floor) return
        stone.spawn = Vector3.add(floor, Vector3.create(0, STONE_SIZE.y / 2, 0))
        if (stone.state === 'ground') Transform.getMutable(entity).position = stone.spawn
      })
    }
  }

  function updateBlast(dt: number) {
    if (blastTime === undefined) return
    const elapsed = blastTime + dt
    blastTime = elapsed
    let flying = false
    for (const [i, stone] of stones.entries()) {
      if (stone.state !== 'dormant') continue
      const t = (elapsed - i * 0.035) / (0.78 + i * 0.047)
      if (t < 0) {
        flying = true
        continue
      }
      const transform = Transform.getMutable(stone.entity)
      if (t >= 1) {
        transform.position = stone.spawn
        transform.scale = STONE_SIZE
        stone.state = 'ground'
      } else {
        flying = true
        const fromBridge = i % 2 === 0
        const origin = arenaToScene(dragon.caldera, Vector3.create((i % 5 - 2) * 0.52, fromBridge ? 4.4 : 7.2, fromBridge ? -1.25 : 3.8))
        const point = Vector3.lerp(origin, stone.spawn, t)
        point.y += Math.sin(t * Math.PI) * (2.2 + (i % 6) * 0.74)
        transform.position = point
        transform.scale = Vector3.scale(STONE_SIZE, 1 + Math.sin(t * Math.PI) * 2)
      }
      if (!MeshRenderer.has(stone.entity)) MeshRenderer.setSphere(stone.entity)
    }
    if (!flying) blastTime = undefined
  }

  function launch(start: Vector3, end: Vector3, projectile = localProjectile) {
    if (projectile === localProjectile) {
      raycastSystem.removeRaycasterEntity(probe)
      pending = null
      MeshRenderer.deleteFrom(heldStone)
      if (thrown) thrown.state = 'airborne'
    }
    const duration = stoneFlightDuration(start, end)
    projectile.flight = { ...initialStoneMotion(start, end, duration), hitDragon: false, age: 0 }
    Transform.getMutable(projectile.entity).position = start
    MeshRenderer.setSphere(projectile.entity)
  }

  function sampleAim(dt: number) {
    const camera = aimCamera.view()
    if (!camera) return null
    const direction = Vector3.rotate(Vector3.Forward(), camera.rotation)
    const origin = { ...camera.position }
    aimProbeWait -= dt
    if (aimProbeWait <= 0) {
      aimProbeWait = AIM_PROBE_INTERVAL
      const sampleId = ++aimSampleId
      Transform.getMutable(probe).position = origin
      raycastSystem.registerGlobalDirectionRaycast({
        entity: probe,
        opts: { direction, maxDistance: RANGE, collisionMask: ColliderLayer.CL_PHYSICS,
          queryType: RaycastQueryType.RQT_QUERY_ALL, continuous: false }
      }, ({ hits }) => {
        if (!held || sampleId !== aimSampleId) return
        const hit = dragon.nearestSurface(hits, true)
        aimHit = hit ? { origin, direction,
          distance: hit.length + (dragon.isDragonHit(hit) ? STONE_SURFACE_OFFSET * 2 : 0) } : undefined
      })
    }
    const matchingRay = aimHit && Vector3.dot(direction, aimHit.direction) > 0.999 &&
      Vector3.distanceSquared(origin, aimHit.origin) < 0.2 ** 2
    return { direction, target: Vector3.add(origin, Vector3.scale(direction, matchingRay ? aimHit!.distance : RANGE)) }
  }

  function clearAim(preserveDirection = false) {
    if (preserveDirection) aimCamera.releaseFacing()
    else aimCamera.stop()
    chargeAction = undefined
    charge = 0
    aimProbeWait = 0
    aimHit = undefined
    lastAim = undefined
    aimSampleId++
    raycastSystem.removeRaycasterEntity(probe)
    aimGuide.hide()
  }

  async function throwStone(start: Vector3, end: Vector3) {
    // Only the local throw can recycle a local stone. Demo projectiles use their own entities.
    if (localProjectile.flight) finishFlight(localProjectile)
    const shot = { start, end, remaining: RELEASE_DELAY }
    pending = shot
    thrown = held
    if (thrown) thrown.state = 'throwing'
    held = undefined
    clearAim(true)
    try {
      const result = await triggerSceneEmote({ src: STONE_THROW_EMOTE, loop: false, mask: AvatarMask.AM_UPPER_BODY })
      if (result.success) return
    } catch {
      // Fall back to the built-in throw on clients that reject the scene emote.
    }
    if (pending === shot && !isCinematic()) {
      await triggerEmote({ predefinedEmote: 'throw', mask: AvatarMask.AM_UPPER_BODY })
        .catch((error) => console.error('[Joueur] Throw', error))
    }
  }

  function finishFlight(projectile: Projectile, position?: Vector3, restsOnPlatform = false) {
    raycastSystem.removeRaycasterEntity(projectile.probe)
    MeshRenderer.deleteFrom(projectile.entity)
    for (const segment of projectile.trail) MeshRenderer.deleteFrom(segment)
    projectile.flight = null
    projectile.stepPending = false
    projectile.stepElapsed = 0
    if (projectile !== localProjectile || !thrown) return
    if (position) {
      Transform.getMutable(thrown.entity).position = position
      MeshRenderer.setSphere(thrown.entity)
      thrown.state = 'ground'
      thrown.respawn = restsOnPlatform ? PLATFORM_RESPAWN_TIME : 0
    } else {
      thrown.state = 'respawning'
      thrown.respawn = RESPAWN_TIME
    }
    thrown = undefined
  }

  const advanceFlight = (projectile: Projectile, dt: number) => {
    const motion = projectile.flight
    if (!motion) return
    motion.age += dt
    if (motion.age >= MAX_FLIGHT_TIME) {
      finishFlight(projectile)
      return
    }
    const speed = Vector3.length(motion.velocity)
    if (speed > 0.1) {
      const head = Transform.get(projectile.entity).position
      const forward = Vector3.scale(motion.velocity, 1 / speed)
      const length = Math.min(1.85, speed * Math.min(motion.age, 0.09))
      const rotation = Quaternion.fromToRotation(Vector3.Up(), forward)
      for (const [index, segment] of projectile.trail.entries()) {
        const pose = Transform.getMutable(segment)
        pose.position = Vector3.subtract(head, Vector3.scale(forward, length * (index + 0.5) / projectile.trail.length))
        pose.rotation = rotation
        const width = 0.115 - index * 0.028
        pose.scale = Vector3.create(width, length / projectile.trail.length, width)
        if (!MeshRenderer.has(segment)) MeshRenderer.setCylinder(segment, 0.42, 0.5)
      }
    } else {
      for (const segment of projectile.trail) MeshRenderer.deleteFrom(segment)
    }
    projectile.stepElapsed += dt
    if (projectile.stepPending || projectile.stepElapsed <= 0) return

    const step = Math.min(projectile.stepElapsed, 0.075)
    projectile.stepElapsed -= step
    const position = Transform.get(projectile.entity).position
    const gravity = Vector3.create(0, -motion.gravity, 0)
    const next = sampleStoneFlight(position, motion.velocity, motion.gravity, step)
    const distance = Vector3.distance(position, next)
    const advance = () => {
      Transform.getMutable(projectile.entity).position = next
      motion.velocity = Vector3.add(motion.velocity, Vector3.scale(gravity, step))
    }
    if (distance < 0.0001) {
      advance()
      return
    }

    projectile.stepPending = true
    Transform.getMutable(projectile.probe).position = { ...position }
    raycastSystem.registerGlobalDirectionRaycast({
      entity: projectile.probe,
      opts: {
        direction: Vector3.normalize(Vector3.subtract(next, position)), maxDistance: distance,
        collisionMask: ColliderLayer.CL_PHYSICS, queryType: RaycastQueryType.RQT_QUERY_ALL, continuous: false
      }
    }, ({ hits }) => {
      if (projectile.flight !== motion) return
      projectile.stepPending = false
      const hit = dragon.nearestSurface(hits, true)
      if (hit?.position && dragon.isDragonHit(hit)) {
        const normal = hit.normalHit ? Vector3.normalize(hit.normalHit) : Vector3.normalize(Vector3.scale(motion.velocity, -1))
        Transform.getMutable(projectile.entity).position = Vector3.add(hit.position, Vector3.scale(normal, STONE_SURFACE_OFFSET))
        motion.velocity = reflectStone(motion.velocity, normal)
        motion.gravity = 9.81
        if (!motion.hitDragon) {
          motion.hitDragon = true
          if (projectile === localProjectile) {
            const rear = Vector3.dot(normal, dragon.hitHeading()) < 0
            dragon.takeStoneHit(rear)
            demo.hit(rear)
          }
          showImpact(hit.position, normal)
        }
      } else if (hit?.position) {
        if (/lave|lava/i.test(hit.meshName ?? '')) {
          finishFlight(projectile)
          return
        }
        const normal = hit.normalHit ? Vector3.normalize(hit.normalHit) : Vector3.Up()
        const surface = Vector3.add(hit.position, Vector3.scale(normal, STONE_SURFACE_OFFSET))
        const reflected = reflectStone(motion.velocity, normal)
        if (normal.y > 0.6 && Vector3.lengthSquared(reflected) < REST_SPEED ** 2) {
          const local = sceneToArena(dragon.caldera, hit.position)
          // Use local bounds as a fallback for clients that omit mesh names.
          const restsOnPlatform = /surplomb de basalte/i.test(hit.meshName ?? '') ||
            (local.y >= 8.5 && local.y <= 11.5 && local.z >= -39.5 && local.z <= -26.5 && Math.abs(local.x) <= 16.5)
          finishFlight(projectile, surface, restsOnPlatform)
        } else {
          Transform.getMutable(projectile.entity).position = surface
          motion.velocity = reflected
          motion.gravity = 9.81
        }
      } else if (next.y < -4) {
        // Recover a stone that fell beyond the physical scene geometry.
        finishFlight(projectile, thrown?.spawn ?? position)
      } else {
        advance()
      }
    })
  }

  engine.addSystem((dt) => {
    // Once committed, release the stone even if a combat cue pauses stone input.
    if (pending) {
      pending.remaining -= dt
      if (pending.remaining <= 0) {
        const { start, end } = pending
        launch(start, end)
        demo.launch(start, end)
      }
    }
    for (const stone of stones) {
      if (stone.state !== 'ground' || stone.respawn <= 0) continue
      stone.respawn = Math.max(0, stone.respawn - dt)
      if (stone.respawn === 0) {
        Transform.getMutable(stone.entity).position = stone.spawn
        Transform.getMutable(stone.highlight).position = Vector3.add(
          stone.spawn, Vector3.create(0, 0.012 - STONE_SIZE.y / 2, 0)
        )
      }
    }
    if (isPaused()) return
    if (chargeResult) {
      chargeResult.remaining -= dt
      if (chargeResult.remaining <= 0) chargeResult = undefined
    }
    if (!placed) {
      if (!dragon.isLoaded()) return
      placeStones()
      placed = true
    }
    updateBlast(dt)

    if (impactRemaining > 0) {
      impactRemaining = Math.max(0, impactRemaining - dt)
      if (impactRemaining === 0) TextShape.deleteFrom(impact)
    }

    advanceFlight(localProjectile, dt)
    for (const projectile of remoteProjectiles.values()) advanceFlight(projectile, dt)

    const avatar = Transform.getOrNull(engine.PlayerEntity)
    const player = avatar?.position
    const interactionBlocked = isCinematic()
    const pickupEnabled = !interactionBlocked && canPickUpStone()
    const canPickUp = player && pickupEnabled && !held && !pending && dragon.health.current > 0
    nearby = undefined
    let nearestDistance = PICKUP_RANGE
    for (const stone of stones) {
      if (stone.state === 'respawning') {
        stone.respawn = Math.max(0, stone.respawn - dt)
        if (stone.respawn === 0) {
          Transform.getMutable(stone.entity).position = stone.spawn
          MeshRenderer.setSphere(stone.entity)
          stone.state = 'ground'
        }
      }
      const position = Transform.get(stone.entity).position
      const distance = canPickUp && stone.state === 'ground' && player ? Vector3.distance(player, position) : Infinity
      if (stone.state === 'ground' && pickupEnabled) {
        const highlight = Transform.getMutable(stone.highlight)
        highlight.position = Vector3.add(position, Vector3.create(0, 0.012 - STONE_SIZE.y / 2, 0))
        highlight.scale = HIGHLIGHT_SIZE
      } else if (Transform.get(stone.highlight).scale.x !== 0) {
        Transform.getMutable(stone.highlight).scale = Vector3.Zero()
      }
      if (distance <= nearestDistance) {
        nearby = stone
        nearestDistance = distance
      }
    }

    if (interactionBlocked || dragon.health.current <= 0) {
      chargeResult = undefined
      clearAim()
      return
    }
    if (!avatar || !player) return
    if (nearby && !canGrabRelics()) {
      const stone = nearby
      chargeResult = undefined
      MeshRenderer.deleteFrom(stone.entity)
      stone.state = 'held'
      held = stone
      finishingNativeDrag = inputSystem.isPressed(InputAction.IA_POINTER) ||
        inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN)
      nearby = undefined
      Transform.getMutable(held.highlight).scale = Vector3.Zero()
      MeshRenderer.setSphere(heldStone)
      demo.pickup()
    }
    if (held) {
      const pointerDown = inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN)
      const inheritedClick = finishingNativeDrag
      if (!inputSystem.isPressed(InputAction.IA_POINTER) && !pointerDown) finishingNativeDrag = false
      const captureClick = pointerDown && !inheritedClick && !aimCamera.acceptsClick()
      aimCamera.update(player, dt, finishingNativeDrag, captureClick)
      lastAim = sampleAim(dt) ?? lastAim
      const direction = lastAim?.direction ?? Vector3.rotate(Vector3.Forward(), avatar.rotation)
      const target = lastAim?.target ?? Vector3.add(Vector3.add(player, Vector3.create(0, 1.58, 0)),
        Vector3.scale(direction, RANGE))
      if (chargeAction === undefined) {
        const keyDown = inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)
        if (keyDown) chargeAction = InputAction.IA_SECONDARY
        else if (pointerDown && !inheritedClick && !captureClick && aimCamera.acceptsClick()) {
          chargeAction = InputAction.IA_POINTER
        }
      } else if (inputSystem.isPressed(chargeAction)) {
        charge = Math.min(1, charge + dt / CHARGE_SECONDS)
      }
      const yaw = Math.atan2(direction.x, direction.z) * 180 / Math.PI
      const start = Vector3.add(player, Vector3.rotate(Vector3.create(0.3, 1.05, 0.18), Quaternion.fromEulerDegrees(0, yaw, 0)))
      const power = chargeAction === undefined ? (PERFECT_CHARGE_MIN + PERFECT_CHARGE_MAX) / 2 : charge
      const endpoint = chargedStoneTarget(start, target, power)
      if (chargeAction !== undefined &&
        (charge >= 1 || inputSystem.isTriggered(chargeAction, PointerEventType.PET_UP) ||
          !inputSystem.isPressed(chargeAction))) {
        chargeResult = { power, remaining: CHARGE_RESULT_SECONDS }
        void throwStone(start, endpoint)
      } else aimGuide.update(start, endpoint, dt)
    }
  })

  function clearRemoteEffects() {
    for (const projectile of remoteProjectiles.values()) {
      finishFlight(projectile)
      engine.removeEntity(projectile.entity)
      engine.removeEntity(projectile.probe)
      for (const segment of projectile.trail) engine.removeEntity(segment)
    }
    remoteProjectiles.clear()
    for (const { hand, stone } of remoteStones.values()) {
      engine.removeEntity(stone)
      engine.removeEntity(hand)
    }
    remoteStones.clear()
  }

  return {
    dropHeldStone() {
      const stone = held ?? (pending ? thrown : undefined)
      if (!stone) return
      if (pending) {
        pending = null
        thrown = undefined
      }
      const local = getPlayerInArena(dragon.caldera)
      Transform.getMutable(stone.entity).position = local && local.y < 5.25
        ? arenaToScene(dragon.caldera, { ...local, y: 4.25 + STONE_SIZE.y / 2 })
        : stone.spawn
      stone.state = 'ground'
      stone.respawn = 0
      MeshRenderer.setSphere(stone.entity)
      MeshRenderer.deleteFrom(heldStone)
      held = undefined
      chargeResult = undefined
      clearAim(!isCinematic() && dragon.health.current > 0)
      demo.drop()
    },
    showRemoteDrop(avatarId: string) {
      const remote = remoteStones.get(avatarId)
      if (remote) MeshRenderer.deleteFrom(remote.stone)
    },
    showRemotePickup(avatarId: string) {
      let remote = remoteStones.get(avatarId)
      if (!remote) {
        remote = { hand: engine.addEntity(), stone: engine.addEntity() }
        AvatarAttach.create(remote.hand, { avatarId, anchorPointId: AvatarAnchorPointType.AAPT_RIGHT_HAND })
        Transform.create(remote.stone, { parent: remote.hand, position: Vector3.create(0, 0.16, 0), scale: STONE_SIZE })
        styleStone(remote.stone, 0.46)
        remoteStones.set(avatarId, remote)
      }
      MeshRenderer.setSphere(remote.stone)
    },
    showRemoteThrow(avatarId: string, start: Vector3, end: Vector3) {
      const remote = remoteStones.get(avatarId)
      if (remote) MeshRenderer.deleteFrom(remote.stone)
      let projectile = remoteProjectiles.get(avatarId)
      if (!projectile) {
        projectile = createProjectile()
        remoteProjectiles.set(avatarId, projectile)
      }
      if (projectile.flight) finishFlight(projectile)
      launch(start, end, projectile)
    },
    scatterFromExplosion() {
      blastTime = 0
    },
    clearRemoteEffects,
    reset() {
      impactRemaining = 0
      TextShape.deleteFrom(impact)
      chargeResult = undefined
      blastTime = undefined
      pending = null
      finishFlight(localProjectile)
      clearRemoteEffects()
      clearAim()
      MeshRenderer.deleteFrom(heldStone)
      held = nearby = undefined
      hideHighlights()
      for (const stone of stones) {
        stone.respawn = 0
        stone.state = 'dormant'
        MeshRenderer.deleteFrom(stone.entity)
      }
    },
    isAiming: () => !!held && dragon.health.current > 0,
    isHoldingStone: () => held !== undefined || pending !== null,
    chargeProgress: () => chargeAction === undefined ? null : charge,
    releasedCharge: () => chargeResult && {
      power: chargeResult.power,
      progress: 1 - chargeResult.remaining / CHARGE_RESULT_SECONDS
    },
    hint: () => {
      if (dragon.health.current <= 0) return 'Dragon defeated'
      return ''
    }
  }
}
