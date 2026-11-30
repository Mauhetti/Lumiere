import { ColliderLayer, engine, GltfContainer, Material, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { RELIC_DISPLAY, getPlayerInArena } from '../arena/arenaSpace'
import type { setupDragonEncounter } from './dragonEncounter'
import { RELIC_WALL_NEAR_RADIUS } from './dragonRelicSweep'
import { createRelicFightCue } from './relicFightCue'
import { HITS_TO_PROVOKE_JUMP, recordRelicStoneHit } from './relicProgress'

const GUARD_APPROACH_RADIUS = 11
const CAMP_SECONDS = 6
const CAMP_MOVEMENT_SPEED = 2.5
const FIRST_ATTACK_DELAY = 6
const OPENING_VOLLEY_DELAY = 1
const nextAttackDelay = () => 9 + Math.random() * 5

export function setupRelicFight(
  dragon: ReturnType<typeof setupDragonEncounter>,
  player: { ready(): boolean; hasRelics(): boolean; isAlive(): boolean; holdingStone(): boolean }
) {
  let enabled = true
  let hits = 0
  let attackDelay = FIRST_ATTACK_DELAY
  let openingVolleyWait: number | undefined = OPENING_VOLLEY_DELAY
  let previousDistance = Infinity
  let tauntShown = false
  let jumpCycle = false
  let blink = 0
  let previousCampPosition: Vector3 | undefined
  let campSide = 0
  let campTime = 0
  let camping = false
  let campTauntPlayed = false
  let campAttackWait = 0
  const cue = createRelicFightCue(dragon.caldera, dragon.blendStoneTaunt)
  const marker = engine.addEntity()
  Transform.create(marker, {
    parent: dragon.caldera, position: Vector3.create(RELIC_DISPLAY.x, 4.33, RELIC_DISPLAY.z - 0.3),
    scale: Vector3.create(3.4, 3.4, 3.4)
  })
  GltfContainer.create(marker, { src: 'assets/Models/stone-pickup-ring.glb',
    visibleMeshesCollisionMask: ColliderLayer.CL_NONE, invisibleMeshesCollisionMask: ColliderLayer.CL_NONE })
  VisibilityComponent.create(marker, { visible: false })
  const pathDashes = Array.from({ length: 20 }, () => {
    const dash = engine.addEntity()
    Transform.create(dash, { parent: dragon.caldera, scale: Vector3.Zero() })
    MeshRenderer.setBox(dash)
    Material.setPbrMaterial(dash, { albedoColor: Color4.White(), emissiveColor: Color3.White(),
      emissiveIntensity: 0.5, castShadows: false })
    return dash
  })
  let pathCount = 0
  function updateRelicPath(position: Vector3 | null) {
    if (!position && pathCount === 0) return
    const target = Transform.get(marker).position
    const offset = position ? Vector3.create(target.x - position.x, 0, target.z - position.z) : Vector3.Zero()
    const distance = Vector3.length(offset)
    const direction = Vector3.normalize(offset)
    const count = Math.max(0, Math.min(pathDashes.length, Math.floor((distance - 1.7) / 0.85) + 1))
    for (let index = 0; index < Math.max(pathCount, count); index++) {
      const pose = Transform.getMutable(pathDashes[index])
      if (!position || index >= count) {
        pose.scale = Vector3.Zero()
        continue
      }
      const ahead = 1 + index * (distance - 1.7) / Math.max(1, count - 1)
      pose.position = Vector3.create(position.x + direction.x * ahead, target.y + 0.06,
        position.z + direction.z * ahead)
      pose.rotation = Quaternion.lookRotation(direction)
      pose.scale = Vector3.create(0.13, 0.025, 0.47)
    }
    pathCount = count
  }
  const isActive = () => enabled && player.ready() && player.isAlive() && !player.hasRelics() && dragon.health.current > 0
  function resetCamp() {
    previousCampPosition = undefined
    campTime = campAttackWait = campSide = 0
    camping = campTauntPlayed = false
    dragon.setPillarCamping(false)
  }
  function reset() {
    cue.stop()
    hits = 0
    tauntShown = jumpCycle = false
    attackDelay = FIRST_ATTACK_DELAY
    openingVolleyWait = OPENING_VOLLEY_DELAY
    previousDistance = Infinity
    blink = 0
    resetCamp()
    if (VisibilityComponent.get(marker).visible) VisibilityComponent.getMutable(marker).visible = false
    updateRelicPath(null)
  }

  engine.addSystem((dt) => {
    blink += dt
    const open = isActive() && dragon.relicWindowOpen() && !dragon.isRelicWallBurning()
    const visible = open && Math.floor(blink * 4) % 2 === 0
    if (VisibilityComponent.get(marker).visible !== visible) VisibilityComponent.getMutable(marker).visible = visible
    updateRelicPath(open ? getPlayerInArena(dragon.caldera) : null)
    if (!player.ready()) {
      reset()
      return
    }
    if (!isActive()) { cue.stop(); resetCamp(); return }
    if (cue.isPlaying()) {
      cue.update(dt)
      return
    }
    if (jumpCycle && !dragon.isJumping()) {
      jumpCycle = false
      hits = 0
    }
    const position = getPlayerInArena(dragon.caldera)
    if (!position) {
      previousDistance = Infinity
      resetCamp()
      return
    }
    const distance = Math.hypot(position.x - RELIC_DISPLAY.x, position.z - RELIC_DISPLAY.z)
    const approaching = distance < previousDistance
    previousDistance = distance
    const side = Math.abs(position.x) >= 4 && position.z <= RELIC_DISPLAY.z + 9 ? Math.sign(position.x) : 0
    if (side !== campSide || !side) resetCamp()
    campSide = side
    if (side && previousCampPosition && !camping) {
      const moved = Math.hypot(position.x - previousCampPosition.x, position.z - previousCampPosition.z)
      campTime = Math.max(0, campTime + (moved <= CAMP_MOVEMENT_SPEED * dt ? dt : -dt * 0.5))
      camping = campTime >= CAMP_SECONDS
    }
    previousCampPosition = side ? position : undefined
    dragon.setPillarCamping(camping)

    if (dragon.isJumping()) return
    if (hits > 0 && !tauntShown && dragon.canStartRoutine()) {
      tauntShown = true
      cue.start(true)
      dragon.playStoneTaunt()
      return
    }
    if (hits >= HITS_TO_PROVOKE_JUMP) {
      if (dragon.startRoutineAction('jump')) {
        jumpCycle = true
        cue.start(false)
        attackDelay = nextAttackDelay()
      }
      return
    }
    if (openingVolleyWait !== undefined) {
      openingVolleyWait = Math.max(0, openingVolleyWait - dt)
      if (openingVolleyWait === 0 && dragon.startOpeningVolley(position)) {
        openingVolleyWait = undefined
        return
      }
    }
    if (camping) {
      if (!campTauntPlayed) {
        campTauntPlayed = dragon.playCampingTaunt()
      } else if (!dragon.isAttacking()) {
        campAttackWait = Math.max(0, campAttackWait - dt)
        if (campAttackWait === 0 && dragon.startRoutineAction('centerFlight')) campAttackWait = nextAttackDelay()
      }
      return
    }
    const nearRelics = (distance <= RELIC_WALL_NEAR_RADIUS || (approaching && distance <= GUARD_APPROACH_RADIUS)) &&
      Math.abs(position.y - RELIC_DISPLAY.y) < 4
    if (nearRelics) {
      if ((!dragon.isRelicWallBurning() || dragon.isAttacking()) && dragon.startRoutineAction('sweep')) {
        attackDelay = nextAttackDelay()
        return
      }
      return
    }

    if (dragon.isAttacking()) return
    if (player.holdingStone()) return
    attackDelay = Math.max(0, attackDelay - dt)
    if (attackDelay > 0 || !dragon.canStartRoutine()) return
    const attack = Math.random() < 0.25 ? 'volley' : 'flight'
    if (dragon.startRoutineAction(attack)) attackDelay = nextAttackDelay()
  })

  return {
    isEnabled: () => enabled,
    isActive,
    reset,
    cue,
    stoneHits: () => hits,
    showStoneProgress: () => tauntShown && !player.hasRelics() && player.ready(),
    canPickUpStone: () => !dragon.isJumping(),
    toggle() {
      enabled = !enabled
      previousDistance = Infinity
      resetCamp()
      if (!enabled) dragon.stopRoutine()
    },
    registerStoneHit() {
      if (isActive()) hits = recordRelicStoneHit(hits, jumpCycle)
    },
    canGrabRelics: () => player.ready() && player.isAlive() &&
      dragon.relicWindowOpen() && !dragon.isRelicWallBurning()
  }
}
