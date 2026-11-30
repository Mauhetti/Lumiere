import { AudioSource, Billboard, ColliderLayer, engine, GltfContainer, GltfNodeModifiers, LightSource, Material, MaterialTransparencyMode, MeshCollider, MeshRenderer, ParticleSystem,
  PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, RaycastQueryType, raycastSystem, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER_Z, arenaToScene, sceneToArena } from '../arena/arenaSpace'
import { createLumiereVisual, LUMIERE_LIGHT } from '../arena/lumiereVisual'
import { isLumiereObserved, LUMIERE_EXIT } from '../arena/lumiere'
import { TUNNEL_IMPACT } from '../arenaIntro/scenery'
import { createDragonBreathVfx } from '../dragon/dragonBreathVfx'
import { flameSprite } from '../vfx/flameSprite'
import { lockPlayerMovement } from '../player/playerInput'
import { lightPunchOpensDoor } from './rules'
import type { ComboKey } from './rules'
import { DUEL_LIGHT_BEAM_CONTACT } from '../player/playerLightCounter'
import { SHIELD_BLOCK_SOUND } from './blockEffects'

const BASALT = 'assets/Models/Caldeira_fendue_32x32/Caldeira_Basalte_Fracturable.glb'
const IRREGULAR_ROCK = 'assets/Models/Caldeira_fendue_32x32/Caldeira_Eboulis.glb'
const EXPLOSION_SOUND = 'assets/Audio/sfx-volcano-explosion.mp3'
const STONES_FALLING_SOUND = 'assets/Audio/sfx-stones-falling.mp3'
const GRAVEL_SOUND = 'assets/Audio/sfx-rocks-gravel-rolling.mp3'
const LIGHT_PUNCH: ComboKey[] = ['F', 'F', 'E', 'E', 'F', 'E']
const CHARGE_TIME = 4
const LIGHT_PUNCH_COUNTDOWN = ['Get Ready', '3', '2', '1'] as const
const LIGHT_PUNCH_CAMERA_SETTLE = 0.45
const LUMIERE_FLASH_DURATION = 0.25
const ERUPTION_DURATION = 18
const WHITE_LIGHT_FADE_DURATION = ERUPTION_DURATION / 1.5
const LUMIERE_REVEAL_AT = WHITE_LIGHT_FADE_DURATION + 3
const GUIDE_TRAVEL_DURATION = 2.8
const FAREWELL_ASCENT_DURATION = 0.105
const CENTER = Vector3.create(0, 4.35, ARENA_CENTER_Z)
const DOOR = Vector3.create(0, 4.35, 6.15)
const EXIT_LUMIERE_POINT = Vector3.add(LUMIERE_EXIT, Vector3.create(0, 0, 50 / 0.99))
const FAREWELL_TRAVEL = 4.5
const FAREWELL_RISE = 11.75
const FAREWELL_GROW = 3
const FAREWELL_CONTRACT = 0.85
const FAREWELL_LAUNCH = FAREWELL_TRAVEL + FAREWELL_GROW + FAREWELL_CONTRACT + 1
export const SMOKE_WALL = Vector3.create(0, 68, -46)
const WHITE = Color3.White()
const unit = (value: number) => Math.max(0, Math.min(1, value))
type Stage = 'idle' | 'rumble' | 'approach' | 'instruction' | 'positioning' | 'countdown' | 'combo' | 'charge' | 'punch' | 'run' | 'exit' | 'thanks' | 'return' | 'farewell' | 'done'

export function createVolcanoEscape(caldera: Entity, callbacks: {
  openDoor(): void
  sealDoor(): void
  animateCollapse(seconds: number): void
  cast(): void
  faceDoor(point: Vector3, door: Vector3): Promise<{ success: boolean }>
  guard(): void
  releasePose(): void
  glowRelics(strength: number): void
  quake(strength: number, duration: number): void
  emberFallout(): void
  stopEmberFallout(): void
  eruption(fraction: number, whiteLightFade: number, lowerSmoke: number): void
  geyser(point: Vector3, group: number, active: boolean): void
  brightenDoor(strength: number): void
  chargeCamera(eye: Vector3, target: Vector3): void
  releaseCamera(): void
  damage(points: number): void
  revealRelics(strength: number): void
  removeRelics(): void
  farewellSound(): void
}) {
  function prop(position = Vector3.Zero()) {
    const entity = engine.addEntity()
    Transform.create(entity, { parent: caldera, position })
    return entity
  }
  function rock(entity: Entity, src = BASALT) {
    GltfContainer.createOrReplace(entity, { src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  }
  function glow(entity: Entity) {
    Material.setPbrMaterial(entity, { albedoColor: Color4.White(), emissiveColor: WHITE, emissiveIntensity: 2, castShadows: false })
  }
  const falling = Array.from({ length: 104 }, () => {
    const entity = prop()
    return { entity, age: Infinity, point: Vector3.Zero(), size: 0, height: 0, dangerous: false, geyser: -1 }
  })
  const geysers = [
    { point: Vector3.create(-15.9, 3.2, -39.5), size: 5.5, time: 2.55, until: 0 },
    { point: Vector3.create(15.9, 3.2, -39.5), size: 6.4, time: 3.1, until: 0 },
    { point: Vector3.create(-12.5, 3.2, 2.1), size: 2.2, time: 3.9, until: 0 },
    { point: Vector3.create(12.5, 3.2, 2.1), size: 2.4, time: 4.55, until: 0 },
    ...[-1, 1].flatMap(side => [-32, -24, -15].map((z, i) => ({
      point: Vector3.create(side * (z === -32 ? 16.8 : 19), 3.2, z), size: 2.2 + i * 0.25,
      time: 7.7 + i * 1.35 + (side > 0 ? 0.85 : 0), until: 0
    })))
  ]
  const splashes = geysers.map(({ point }) => {
    const entity = prop(point)
    Transform.getMutable(entity).rotation = Quaternion.fromEulerDegrees(-90, 0, 0)
    ParticleSystem.create(entity, {
      ...flameSprite, playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
      loop: false, billboard: true, rate: 0, maxParticles: 100, lifetime: 1.1, gravity: 0.7,
      shape: ParticleSystem.Shape.Cone({ radius: 1.25, angle: 47 }),
      initialVelocitySpeed: { start: 4.8, end: 13 }, initialSize: { start: 0.54, end: 1.65 },
      initialColor: { start: Color4.create(1, 0.47, 0.055, 1), end: Color4.create(1, 0.22, 0.025, 0.9) },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.75, 0.23, 0.09, 0) },
      bursts: { values: [{ time: 0, count: 72, cycles: 1 }] }
    })
    return entity
  })
  const guide = Array.from({ length: 24 }, () => { const entity = prop(); glow(entity); return entity })
  const foothold = prop(Vector3.create(0, 3.42, 0.55))
  Transform.getMutable(foothold).scale = Vector3.create(2.45, 1.15, 2.45)
  const doorBed = [-1.7, 0, 1.7].map(x => {
    const entity = prop(Vector3.create(x, 3.12, 5.55))
    Transform.getMutable(entity).scale = Vector3.create(2.05, 2.25, 3.8)
    return entity
  })
  const warnings = falling.map(() => {
    const entity = prop()
    Material.setPbrMaterial(entity, { albedoColor: Color4.create(0.85, 0.1, 0.05, 0.28),
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, emissiveColor: Color3.create(0.8, 0.1, 0.02),
      emissiveIntensity: 0.2, castShadows: false })
    return entity
  })
  const beaconOrigin = Vector3.add(CENTER, Vector3.create(0, 0.5, 0))
  const beaconAttackPosition = Vector3.add(beaconOrigin, Vector3.create(2.1, 0, 0.6))
  const beacon = prop(beaconOrigin)
  const beaconLumiere = createLumiereVisual(beacon, true, 1.5)
  const beaconFlash = prop(Vector3.add(beaconOrigin, Vector3.create(0, 1.3, 0)))
  Billboard.create(beaconFlash)
  const flashTexture = Material.Texture.Common({ src: 'assets/Images/lumiere-halo.png' })
  const beaconRing = prop(Vector3.add(CENTER, Vector3.create(0, 0.035, 0)))
  Transform.getMutable(beaconRing).rotation = Quaternion.fromEulerDegrees(90, 0, 0)
  const ringTexture = Material.Texture.Common({ src: 'assets/Images/light-shockwave.png' })
  const roofRocks = [-1.35, 0, 1.35].map((x, i) => {
    const entity = prop(Vector3.create(x, 7.05 + i % 2 * 0.5, 5.13))
    Transform.getMutable(entity).scale = Vector3.create(1.65, 2.1, 1.25)
    return entity
  })
  const fragments = Array.from({ length: 30 }, (_, i) => {
    const wall = i % 3 !== 0
    const x = wall ? (i % 2 ? -1 : 1) * (1.58 + i % 4 * 0.13) : 1.38 * Math.sin(i * 2.4)
    const origin = Vector3.create(x * 0.45, wall ? 4.65 + i % 6 * 0.24 : 5.55, 7.1 + i % 9 * 0.39)
    const entity = prop(origin)
    const probe = engine.addEntity()
    Transform.create(probe)
    Transform.getMutable(entity).scale = Vector3.create(0.13 + i % 4 * 0.06, 0.11 + i % 3 * 0.05, 0.18)
    return { entity, probe, origin, wall, side: Math.sign(x) || 1 }
  })
  const flare = prop(SMOKE_WALL)
  Material.setPbrMaterial(flare, { albedoColor: Color4.create(1, 0.45, 0.06, 1),
    emissiveColor: Color3.create(1, 0.32, 0.04), emissiveIntensity: 3, castShadows: false })
  const smoke = prop(Vector3.create(0, 5.25, 6.5))
  const flames = prop(Vector3.create(0, 6.1, 3.9))
  for (const entity of [smoke, flames]) ParticleSystem.create(entity, {
    ...flameSprite, playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
    ...(entity === smoke ? { texture: { src: 'assets/Images/caldera-smoke-wisp.png' }, spriteSheet: undefined,
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA } : {}),
    loop: true, billboard: true, rate: entity === smoke ? 15 : 22, maxParticles: 115, lifetime: entity === smoke ? 3.1 : 1.2,
    shape: ParticleSystem.Shape.Box({ size: entity === smoke ? Vector3.create(0.85, 0.62, 0.22) : Vector3.create(4, 2.8, 1.4) }),
    additionalForce: entity === smoke ? Vector3.create(0, 0.12, 0.21) : Vector3.create(0, 8, -5),
    initialVelocitySpeed: entity === smoke ? { start: 0.025, end: 0.14 } : { start: 0.5, end: 2.2 }, initialSize: entity === smoke ? { start: 0.66, end: 1.05 } : { start: 2.7, end: 4.5 },
    initialColor: { start: entity === smoke ? Color4.create(0.31, 0.31, 0.33, 0.88) : Color4.create(1, 0.42, 0.06, 1), end: undefined },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.7, 0.45, 0) },
    bursts: entity === smoke ? undefined : { values: [{ time: 0, count: 100, cycles: 1 }] }
  })
  const pulseDisc = prop(Vector3.add(CENTER, Vector3.create(0, 0.04, 0)))
  Transform.getMutable(pulseDisc).rotation = Quaternion.fromEulerDegrees(90, 0, 0)
  const chargeSpecks = prop(CENTER)
  ParticleSystem.create(chargeSpecks, {
    texture: { src: 'assets/Images/relic-impact-star.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    playbackState: PBParticleSystem_PlaybackState.PS_STOPPED, loop: true, rate: 29, maxParticles: 48,
    lifetime: 0.64, billboard: true, shape: ParticleSystem.Shape.Sphere({ radius: 1.45 }),
    additionalForce: Vector3.create(0, 0.45, 0), initialVelocitySpeed: { start: 0.12, end: 0.7 },
    initialSize: { start: 0.055, end: 0.17 }, sizeOverTime: { start: 0.85, end: 0.1 },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) }
  })
  const beam = prop()
  const halo = prop()
  const lumiere = prop(LUMIERE_EXIT)
  const exitLumiere = createLumiereVisual(lumiere, true)
  const comet = prop()
  const farewellOrb = prop()
  LightSource.create(farewellOrb, { type: LightSource.Type.Point({}), color: WHITE,
    ...LUMIERE_LIGHT, active: false, shadow: false })
  const farewellDust = prop(Vector3.create(EXIT_LUMIERE_POINT.x, 0.2, EXIT_LUMIERE_POINT.z))
  for (const entity of [beam, comet, farewellOrb]) glow(entity)
  Transform.getMutable(farewellDust).rotation = Quaternion.fromEulerDegrees(-90, 0, 0)
  ParticleSystem.create(farewellDust, {
    texture: { src: 'assets/Images/caldera-smoke-wisp.png' },
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
    loop: false, rate: 0, maxParticles: 315, lifetime: 4.1, billboard: true, gravity: 0.85,
    shape: ParticleSystem.Shape.Cone({ radius: 8, angle: 52 }),
    initialVelocitySpeed: { start: 3.8, end: 11.5 },
    initialSize: { start: 3.5, end: 9 },
    initialColor: { start: Color4.create(0.53, 0.20, 0.15, 0.84), end: Color4.create(0.38, 0.11, 0.095, 0.78) },
    colorOverTime: { start: Color4.White(), end: Color4.create(0.62, 0.37, 0.31, 0) },
    sizeOverTime: { start: 0.55, end: 1.65 },
    bursts: { values: [{ time: 0, count: 200, cycles: 1 }, { time: 0.5, count: 95, cycles: 1 }] }
  })
  Material.setPbrMaterial(halo, {
    albedoColor: Color4.create(1, 0.98, 0.91, 0.36), emissiveColor: WHITE, emissiveIntensity: 0.65,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
  })
  const sparks = prop(TUNNEL_IMPACT)
  ParticleSystem.create(sparks, {
    texture: { src: 'assets/Images/relic-impact-star.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
    rate: 0, loop: false, maxParticles: 320, lifetime: 1.55, billboard: true,
    shape: ParticleSystem.Shape.Sphere({ radius: 1.6 }), initialVelocitySpeed: { start: 4, end: 16 },
    initialSize: { start: 0.09, end: 0.32 }, sizeOverTime: { start: 1, end: 0.02 },
    initialColor: { start: Color4.White(), end: Color4.White() },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) },
    bursts: { values: [{ time: 0, count: 220, cycles: 1 }, { time: 0.2, count: 95, cycles: 1 }] }
  })
  const jet = createDragonBreathVfx(true, 1.45, 2, true, true)
  function createSound(src: string, volume: number, position?: Vector3) {
    const entity = engine.addEntity()
    Transform.create(entity, position ? { position: arenaToScene(caldera, position) } : {})
    AudioSource.create(entity, { audioClipUrl: src, playing: false, loop: false, global: !position, volume })
    return entity
  }
  const wallExplosion = createSound(EXPLOSION_SOUND, 1)
  const fallingStoneSound = createSound(STONES_FALLING_SOUND, 0.5)
  const doorExplosion = createSound(EXPLOSION_SOUND, 1, DOOR)
  const doorGravel = createSound(GRAVEL_SOUND, 1, DOOR)
  const lightPunchExplosion = createSound(EXPLOSION_SOUND, 1)
  const lightPunchGravel = createSound(GRAVEL_SOUND, 0.85)
  const farewellLaunchSound = createSound(SHIELD_BLOCK_SOUND, 1)
  const hud = { stage: 'idle' as Stage, keys: LIGHT_PUNCH, results: [] as boolean[], progress: 0, retry: false,
    letsGo: false, playAgain: false }
  let stageAge = 0
  let nextRock = 0
  let rockIndex = 0
  let wallHit = false
  let rumbleAge = 0
  let guideFlightAge: number | undefined
  let guideFlightOrigin = beaconOrigin
  let doorOpenedAt: number | undefined
  let runStart: Vector3 | undefined
  let qteQuake: { start: number; strength: number; duration: number } | undefined
  let nextEdgeRock = 5
  let exitGuideStarted = false
  let beaconObserved = false
  let fragmentGeneration = 0
  let fragmentsPending = false
  let positionRequest = 0
  let nextFallout = 0
  let nextQuake = 2.5
  let nextSceneryImpact = 12
  let sceneryGroup = 0
  let breathStopped = false
  let unlock: (() => void) | undefined

  function stage(value: Stage) { hud.stage = value; stageAge = 0 }
  function playerPoint() {
    const player = Transform.getOrNull(engine.PlayerEntity)
    return player && sceneToArena(caldera, player.position)
  }
  function release() { unlock?.(); unlock = undefined }
  function clearRocks() {
    for (const warning of warnings) MeshRenderer.deleteFrom(warning)
    for (const stone of falling) {
      stone.age = Infinity
      stone.size = 0
      GltfContainer.deleteFrom(stone.entity)
    }
  }
  function reset() {
    for (const sound of [wallExplosion, fallingStoneSound, doorExplosion, doorGravel,
      lightPunchExplosion, lightPunchGravel, farewellLaunchSound]) AudioSource.stopSound(sound)
    release()
    jet.stop()
    clearRocks()
    callbacks.releaseCamera()
    exitLumiere.hide()
    LightSource.getMutable(farewellOrb).active = false
    callbacks.glowRelics(0)
    callbacks.stopEmberFallout()
    positionRequest++
    fragmentGeneration++
    fragmentsPending = false
    callbacks.eruption(0, 0, 0)
    for (const [group, geyser] of geysers.entries()) {
      if (geyser.until > 0) callbacks.geyser(geyser.point, group, false)
      geyser.until = 0
    }
    for (const entity of [...guide, beacon, beaconFlash, beaconRing, pulseDisc, beam, halo, lumiere, comet, flare, farewellOrb]) MeshRenderer.deleteFrom(entity)
    for (const { entity, probe } of fragments) {
      raycastSystem.removeRaycasterEntity(probe)
      GltfContainer.deleteFrom(entity)
      GltfNodeModifiers.deleteFrom(entity)
    }
    for (const entity of roofRocks) GltfContainer.deleteFrom(entity)
    for (const entity of [foothold, ...doorBed]) { GltfContainer.deleteFrom(entity); MeshCollider.deleteFrom(entity) }
    for (const entity of [sparks, smoke, flames, chargeSpecks, farewellDust, ...splashes]) ParticleSystem.getMutable(entity).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
    hud.retry = false
    hud.results = []
    hud.progress = 0
    wallHit = breathStopped = false
    rumbleAge = nextRock = rockIndex = sceneryGroup = 0
    nextQuake = 2.5
    nextSceneryImpact = 12
    nextFallout = 0
    guideFlightAge = undefined
    guideFlightOrigin = beaconOrigin
    doorOpenedAt = runStart = qteQuake = undefined
    nextEdgeRock = 5
    hud.letsGo = hud.playAgain = false
    exitGuideStarted = false
    beaconObserved = false
    beaconLumiere.hide()
    stage('idle')
  }
  function fireAtWall(from: Vector3, seconds: number) {
    if (breathStopped) return
    if (seconds >= 0.62 && !wallHit) {
      wallHit = true
      AudioSource.playSound(wallExplosion, EXPLOSION_SOUND)
      MeshRenderer.setSphere(flare)
      stage('rumble')
    }
    if (seconds >= 1.18) {
      jet.stop()
      breathStopped = true
      return
    }
    jet.moveFront(arenaToScene(caldera, Vector3.lerp(from, SMOKE_WALL, unit(seconds / 0.62))), 1.8)
  }
  function spawnRock(large: boolean, centerAllowed: boolean, group = -1, edgeOnly = false) {
    const scenery = group >= 0
    if (!scenery) rockIndex++
    let index = scenery ? group : falling.findIndex((rock, slot) => slot >= geysers.length && rock.size === 0)
    if (index < 0 && edgeOnly) {
      const player = playerPoint()
      index = falling.findIndex((rock, slot) => slot >= geysers.length && rock.size < 0.51 &&
        !Number.isFinite(rock.age) && (!player || Vector3.distanceSquared(rock.point, player) > 64))
    }
    if (index < 0) return
    const stone = falling[index]
    if (scenery && stone.size > 0) {
      if (!Number.isFinite(stone.age)) triggerGeyser(group, 2.45)
      return
    }
    const closing = unit(stageAge / 30)
    const smallNearCenter = !scenery && !large && rockIndex % 3 === 0
    const size = scenery ? geysers[group].size : large ? 0.65 + Math.random() * 1.35 : 0.2 + Math.random() * 0.3
    let point: Vector3 | undefined
    for (let attempt = 0; attempt < 24 && !point; attempt++) {
      const angle = Math.random() * 2 * Math.PI
      const radius = edgeOnly ? 14.2 + Math.random() * 1.6 : smallNearCenter ? 2 + Math.random() * 9 :
        centerAllowed ? 8.2 * (1 - closing) + Math.random() * (4.2 + 3.4 * closing) : 11.2 + Math.random() * 4.1
      const candidate = scenery ? geysers[group].point :
        Vector3.create(Math.cos(angle) * radius, CENTER.y, CENTER.z + Math.sin(angle) * radius)
      const { x, z } = candidate
      // Reserve foreground space as well as the walking route to the doorway.
      if (large && Math.abs(x) < size + (z + size >= CENTER.z ? 9.5 : 5.5)) {
        if (scenery) break
        continue
      }
      const overlapsFall = falling.some(other => other !== stone && other.size > 0 &&
        Math.hypot(other.point.x - x, other.point.z - z) < other.size + size + 0.3)
      if (!overlapsFall) point = candidate
      if (scenery) break
    }
    if (!point) {
      if (scenery) triggerGeyser(group, 2.45)
      return
    }
    stone.point = point
    stone.size = size
    stone.dangerous = large && centerAllowed && group < 0
    stone.geyser = group
    stone.height = group >= 0 ? 16 : large ? 21 : 13
    stone.age = 0
    const pose = Transform.getMutable(stone.entity)
    pose.position = Vector3.add(stone.point, Vector3.create(0, stone.height, 0))
    pose.scale = Vector3.create(stone.size, stone.size * (0.7 + 0.05 * (index % 5)), stone.size * 0.87)
    if (!GltfContainer.has(stone.entity)) rock(stone.entity, IRREGULAR_ROCK)
    const warning = warnings[index]
    MeshRenderer.deleteFrom(warning)
    if (stone.dangerous) {
      const warningPose = Transform.getMutable(warning)
      warningPose.position = Vector3.create(stone.point.x, CENTER.y + 0.03, stone.point.z)
      warningPose.scale = Vector3.create(4.5, 0.025, 4.5)
      MeshRenderer.setCylinder(warning, 0.5, 0.5)
    }
  }
  async function startCombo() {
    hud.results = []
    hud.progress = 0
    const request = ++positionRequest
    stage('positioning')
    try {
      const { success } = await callbacks.faceDoor(arenaToScene(caldera, CENTER), arenaToScene(caldera, DOOR))
      if (!success) throw new Error('Explorer refused arena placement')
    } catch (error) {
      console.error('[Escape] Could not face the doorway', error)
      if (request === positionRequest && hud.stage === 'positioning') stage('instruction')
      return
    }
    if (request !== positionRequest || hud.stage !== 'positioning') return
    callbacks.guard()
    stage('countdown')
  }
  function beat(success: boolean) {
    hud.results.push(success)
    if (hud.results.length < LIGHT_PUNCH.length) { stageAge = 0; return }
    if (lightPunchOpensDoor(hud.results)) {
      MeshRenderer.setSphere(halo)
      MeshRenderer.setPlane(pulseDisc)
      ParticleSystem.getMutable(chargeSpecks).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      stage('charge')
    } else {
      callbacks.releasePose()
      callbacks.releaseCamera()
      release()
      hud.retry = true
      stage('approach')
    }
  }
  function line(entity: Entity, from: Vector3, to: Vector3, width: number) {
    const delta = Vector3.subtract(to, from)
    const pose = Transform.getMutable(entity)
    pose.position = Vector3.lerp(from, to, 0.5)
    pose.scale = Vector3.create(width, Vector3.length(delta), width)
    pose.rotation = Quaternion.fromToRotation(Vector3.Up(), Vector3.normalize(delta))
  }
  function updateGuide(player: Vector3) {
    const from = Vector3.create(player.x, CENTER.y + 0.05, player.z)
    const delta = Vector3.subtract(DOOR, from)
    const distance = Vector3.length(delta)
    for (const [index, entity] of guide.entries()) {
      const step = 1 + index * 0.95
      if (step + 0.42 >= distance || player.z >= DOOR.z) { MeshRenderer.deleteFrom(entity); continue }
      line(entity, Vector3.lerp(from, DOOR, step / distance),
        Vector3.lerp(from, DOOR, (step + 0.42) / distance), 0.095)
      if (!MeshRenderer.has(entity)) MeshRenderer.setBox(entity)
    }
  }
  function placeFragments() {
    const generation = ++fragmentGeneration
    for (const { entity, probe, origin, wall, side } of fragments) {
      const world = arenaToScene(caldera, origin)
      const direction = wall ? Vector3.create(side, 0, 0) : Vector3.Down()
      const worldDirection = Vector3.subtract(arenaToScene(caldera, Vector3.add(origin, direction)), world)
      Transform.getMutable(probe).position = world
      raycastSystem.registerGlobalDirectionRaycast({
        entity: probe,
        opts: { direction: Vector3.normalize(worldDirection), maxDistance: Vector3.length(worldDirection) * (wall ? 3.5 : 2.2),
          collisionMask: ColliderLayer.CL_PHYSICS, queryType: RaycastQueryType.RQT_HIT_FIRST, continuous: false }
      }, ({ hits }) => {
        if (generation !== fragmentGeneration) return
        const hit = hits[0]?.position
        if (!hit) return
        const local = sceneToArena(caldera, hit)
        if (local.y < 3.9) return
        // Sink a little of each stone into its contact surface.
        Transform.getMutable(entity).position = Vector3.subtract(local, Vector3.scale(direction, 0.03))
        rock(entity, IRREGULAR_ROCK)
        GltfNodeModifiers.createOrReplace(entity, { modifiers: [{ path: '', material: { material: { $case: 'pbr',
          pbr: { albedoColor: Color4.White(), emissiveColor: WHITE, emissiveIntensity: 1.6 } } } }] })
      })
    }
  }
  function triggerGeyser(group: number, duration: number) {
    const geyser = geysers[group]
    if (geyser.until === 0) {
      const active = geysers.filter(item => item.until > 0)
      if (active.length >= 4) {
        const oldest = active.reduce((first, item) => item.until < first.until ? item : first)
        callbacks.geyser(oldest.point, geysers.indexOf(oldest), false)
        oldest.until = 0
      }
    }
    callbacks.geyser(geyser.point, group, true)
    ParticleSystem.getMutable(splashes[group]).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
    geyser.until = rumbleAge + duration
    if (rumbleAge >= nextFallout) {
      callbacks.emberFallout()
      nextFallout = rumbleAge + 4.4
    }
  }
  function update(dt: number) {
    // Treat a long suspended-client frame as a resumption, not as missed gameplay.
    dt = Math.min(dt, 0.15)
    stageAge += dt
    const player = playerPoint()
    const mode = hud.stage
    if (hud.letsGo && player && runStart && Math.hypot(player.x - runStart.x, player.z - runStart.z) > 0.12) {
      hud.letsGo = false
    }
    if (guideFlightAge !== undefined) {
      guideFlightAge += dt
      const travelTime = GUIDE_TRAVEL_DURATION
      const destination = Vector3.add(DOOR, Vector3.create(0, 0.85, 5.5))
      const flightPoint = (time: number) => Vector3.lerp(guideFlightOrigin, destination, unit(time / travelTime) ** 1.35)
      if (guideFlightAge < travelTime + 0.18) {
        Transform.getMutable(beacon).position = flightPoint(guideFlightAge)
        beaconLumiere.update(dt, 'particle')
        const offset = Vector3.create(0, 1.3 / 0.99, 0)
        const head = Vector3.add(flightPoint(guideFlightAge), offset)
        const tail = Vector3.add(flightPoint(guideFlightAge - 0.18), offset)
        if (Vector3.distanceSquared(tail, head) > 0.0001) {
          line(comet, tail, head, 0.15)
          if (!MeshRenderer.has(comet)) MeshRenderer.setCylinder(comet, 0.5, 0)
        }
      } else {
        guideFlightAge = undefined
        beaconLumiere.hide()
        MeshRenderer.deleteFrom(comet)
      }
    } else if (mode === 'approach' || mode === 'instruction') {
      Transform.getMutable(beacon).position = beaconOrigin
      beaconObserved = isLumiereObserved(caldera, beaconOrigin, beaconObserved)
      beaconLumiere.update(dt, beaconObserved ? 'particle' : 'wave')
    } else if (mode === 'positioning' || mode === 'countdown' || mode === 'combo' ||
      mode === 'charge' || (mode === 'punch' && !exitGuideStarted)) {
      const pose = Transform.getMutable(beacon)
      pose.position = Vector3.lerp(pose.position, beaconAttackPosition, -Math.expm1(-6 * dt))
      beaconLumiere.update(dt, 'particle')
    } else {
      beaconLumiere.update(dt, 'hidden')
    }
    if (mode !== 'idle') {
      const waitingAtExit = exitGuideStarted && guideFlightAge === undefined &&
        (mode === 'punch' || mode === 'run' || mode === 'exit')
      const departing = mode === 'done' && stageAge < FAREWELL_TRAVEL
      const talkingAtExit = mode === 'thanks' || mode === 'return' || mode === 'farewell'
      exitLumiere.update(dt, departing || talkingAtExit || waitingAtExit ? 'particle' : 'hidden')
    }
    if (wallHit) {
      const previous = rumbleAge
      rumbleAge += dt
      const darkness = unit(rumbleAge / ERUPTION_DURATION)
      const whiteLightFade = unit(rumbleAge / WHITE_LIGHT_FADE_DURATION)
      const lower = doorOpenedAt === undefined ? 0 : unit((rumbleAge - doorOpenedAt) / 8)
      callbacks.eruption(darkness * darkness * (3 - 2 * darkness),
        whiteLightFade * whiteLightFade * (3 - 2 * whiteLightFade), lower * lower * (3 - 2 * lower))
      const flashAge = rumbleAge - LUMIERE_REVEAL_AT
      if (flashAge >= 0 && flashAge < LUMIERE_FLASH_DURATION) {
        const progress = flashAge / LUMIERE_FLASH_DURATION
        const size = 1.4 + 4 * progress
        Transform.getMutable(beaconFlash).scale = Vector3.create(size, size, 1)
        Material.setPbrMaterial(beaconFlash, { texture: flashTexture, emissiveTexture: flashTexture,
          emissiveColor: WHITE, emissiveIntensity: 6, albedoColor: Color4.create(1, 1, 1, (1 - progress) ** 2),
          transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false })
        if (!MeshRenderer.has(beaconFlash)) MeshRenderer.setPlane(beaconFlash)
      } else if (MeshRenderer.has(beaconFlash)) MeshRenderer.deleteFrom(beaconFlash)
      const inside = mode !== 'exit' && mode !== 'thanks' && mode !== 'return' && mode !== 'farewell' && mode !== 'done'
      if (inside && rumbleAge >= nextQuake) {
        AudioSource.playSound(fallingStoneSound, STONES_FALLING_SOUND)
        const strength = 0.18 + 0.32 * Math.random()
        const duration = 0.28 + 0.62 * Math.random()
        qteQuake = { start: rumbleAge, strength, duration }
        if (mode !== 'countdown' && mode !== 'combo' && mode !== 'charge' && mode !== 'punch') callbacks.quake(strength, duration)
        nextQuake = rumbleAge + 4 + Math.random() * 2.4
      }
      if (inside && rumbleAge >= nextEdgeRock) {
        spawnRock(rockIndex % 3 === 0, false, -1, true)
        nextEdgeRock = rumbleAge + 2.8 + Math.random() * 3.8
      }
      if (inside && rumbleAge >= nextSceneryImpact) {
        spawnRock(true, false, sceneryGroup++ % geysers.length)
        nextSceneryImpact = rumbleAge + 3.7
      }
      const flareSize = 11 * Math.sin(Math.PI * unit(rumbleAge / 0.8))
      if (rumbleAge < 0.8) Transform.getMutable(flare).scale = Vector3.create(flareSize, flareSize, flareSize)
      else if (previous < 0.8) MeshRenderer.deleteFrom(flare)
      for (const [group, geyser] of geysers.entries()) {
        if (mode !== 'exit' && previous < geyser.time && rumbleAge >= geyser.time) spawnRock(true, false, group)
        if (geyser.until > 0 && rumbleAge >= geyser.until) {
          callbacks.geyser(geyser.point, group, false)
          geyser.until = 0
        }
      }
    }
    if (mode === 'rumble' || mode === 'approach' || mode === 'countdown' || mode === 'combo' || mode === 'charge' || mode === 'instruction' || mode === 'punch' || mode === 'run') {
      const big = rumbleAge >= 5 && rockIndex % 4 !== 3
      nextRock -= dt
      if (nextRock <= 0) {
        spawnRock(big, mode === 'run')
        nextRock = mode === 'run' ? 0.82 - 0.18 * unit(stageAge / 36) : rumbleAge < 5 ? 0.34 : 0.68
      }
    }
    for (const [index, stone] of falling.entries()) {
      if (!Number.isFinite(stone.age)) continue
      const before = stone.age
      stone.age += dt
      const gravity = stone.dangerous ? 7.2 : 13
      const fallTime = Math.sqrt(2 * stone.height / gravity)
      const pose = Transform.getMutable(stone.entity)
      pose.position.y = stone.point.y + Math.max(0, stone.height - gravity * 0.5 * stone.age ** 2)
      pose.rotation = Quaternion.fromEulerDegrees(stone.age * 83, stone.age * 71, stone.age * 46)
      if (before < fallTime && stone.age >= fallTime) {
        MeshRenderer.deleteFrom(warnings[index])
        stone.age = Infinity
        // Pin settled debris to the validated landing point.
        pose.position = { ...stone.point }
        pose.rotation = Quaternion.fromEulerDegrees(fallTime * 83, fallTime * 71, fallTime * 46)
        if (stone.geyser >= 0) {
          triggerGeyser(stone.geyser, 2.45)
          pose.position.y -= stone.size * 0.2
        }
        if (mode === 'run' && stone.dangerous && player) {
          const distance = Math.hypot(stone.point.x - player.x, stone.point.z - player.z)
          if (distance < 2.25 && Math.abs(player.y - CENTER.y) < 2.5) callbacks.damage(10)
        }
      }
    }
    if (fragmentsPending && mode === 'punch' && stageAge >= 1.45) {
      fragmentsPending = false
      placeFragments()
    }
    if (mode === 'positioning' && stageAge >= 3) {
      positionRequest++
      stage('instruction')
      return
    }
    if (mode === 'charge' || mode === 'punch') {
      const pulse = (stageAge % 0.9) / 0.9
      const diameter = 0.48 + 3.52 * pulse
      Transform.getMutable(pulseDisc).scale = Vector3.create(diameter, diameter, 1)
      Material.setPbrMaterial(pulseDisc, { texture: ringTexture, emissiveTexture: ringTexture, emissiveColor: WHITE,
        albedoColor: Color4.create(1, 1, 1, (1 - pulse) * 0.8), emissiveIntensity: 1.35,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false })
    }
    if (mode === 'exit' && stageAge - dt < 1.25) callbacks.animateCollapse(Math.min(stageAge, 1.25))
    if (mode === 'rumble' && rumbleAge >= LUMIERE_REVEAL_AT) stage('approach')
    else if (mode === 'approach') {
      const pulse = (stageAge % 1.3) / 1.3
      const ringPose = Transform.getMutable(beaconRing)
      ringPose.scale = Vector3.create(0.38 + 2.4 * pulse, 0.38 + 2.4 * pulse, 1)
      Material.setPbrMaterial(beaconRing, { texture: ringTexture, albedoColor: Color4.create(1, 1, 1, (1 - pulse) ** 2),
        emissiveTexture: ringTexture, emissiveColor: WHITE, emissiveIntensity: 1.7,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false })
      if (!MeshRenderer.has(beaconRing)) MeshRenderer.setPlane(beaconRing)
      if (player && Math.abs(player.y - CENTER.y) < 1.8 && Math.hypot(player.x, player.z - CENTER.z) < 1.65 && (!hud.retry || stageAge > 0.8)) {
        MeshRenderer.deleteFrom(beaconRing)
        unlock = lockPlayerMovement()
        if (hud.retry) void startCombo()
        else stage('instruction')
      }
    }
    else if (mode === 'countdown' || mode === 'combo') {
      callbacks.chargeCamera(Vector3.add(CENTER, Vector3.create(1.25, 1.55 + shake(), -3.2)),
        Vector3.add(DOOR, Vector3.create(0, 0.65, 0)))
      if (mode === 'countdown') {
        if (stageAge >= LIGHT_PUNCH_CAMERA_SETTLE + LIGHT_PUNCH_COUNTDOWN.length) stage('combo')
      } else {
        hud.progress = unit(stageAge / 1.18)
        if (stageAge >= 1.18) beat(false)
      }
    } else if (mode === 'charge') {
      const progress = unit(stageAge / CHARGE_TIME)
      const angle = 2 * Math.PI * progress * progress * (3 - 2 * progress)
      const focus = Vector3.add(CENTER, Vector3.create(0, 1.05, 0))
      callbacks.chargeCamera(Vector3.add(focus, Vector3.create(4.7 * Math.sin(angle), 0.85 + shake(), -4.7 * Math.cos(angle))), focus)
      const pose = Transform.getMutable(halo)
      pose.position = Vector3.add(CENTER, Vector3.create(0, 0.15 + progress * 0.92, 0))
      const flash = (0.5 + 0.5 * Math.sin(stageAge * 24)) ** 4
      const width = 0.26 + progress * 1.92 + flash * 0.35
      callbacks.glowRelics(0.45 + progress * 0.8 + flash * 0.95)
      Material.setPbrMaterial(halo, { albedoColor: Color4.create(1, 1, 1, 0.13 + flash * 0.17),
        emissiveColor: WHITE, emissiveIntensity: 0.9 + flash * 2.6,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false })
      pose.scale = Vector3.create(width, width * 1.15, width)
      if (progress === 1) { callbacks.cast(); stage('punch') }
    } else if (mode === 'punch' && player) {
      const pose = Transform.getMutable(halo)
      pose.position = Vector3.add(player, Vector3.create(0, unit(stageAge / 0.85) * 0.9, 0))
      const width = 0.33 + unit(stageAge / 0.85) * 1.85
      pose.scale = Vector3.create(width, width * 1.15, width)
      if (stageAge >= DUEL_LIGHT_BEAM_CONTACT && stageAge < 2.12) {
        const start = Vector3.add(player, Vector3.create(-0.27, 1.13, 0.65))
        const reach = unit((stageAge - DUEL_LIGHT_BEAM_CONTACT + 0.025) / 0.24)
        line(beam, start, Vector3.lerp(start, TUNNEL_IMPACT, reach), 3.75)
        const dolly = unit((stageAge - DUEL_LIGHT_BEAM_CONTACT) / 0.54)
        const progress = dolly * dolly * (3 - 2 * dolly)
        callbacks.chargeCamera(Vector3.lerp(Vector3.create(CENTER.x, CENTER.y + 1.9, CENTER.z - 4.7),
          Vector3.create(3.35, 7.2 + shake(), -7.3), progress), Vector3.lerp(Vector3.add(CENTER, Vector3.Up()), TUNNEL_IMPACT, progress))
        if (!MeshRenderer.has(beam)) MeshRenderer.setCylinder(beam, 0.45, 0.5)
      }
      if (stageAge >= 2.12 && MeshRenderer.has(beam)) {
        MeshRenderer.deleteFrom(beam)
        MeshRenderer.deleteFrom(halo)
        MeshRenderer.deleteFrom(pulseDisc)
        callbacks.glowRelics(0)
        ParticleSystem.getMutable(chargeSpecks).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      }
      const impact = DUEL_LIGHT_BEAM_CONTACT + 0.24
      const crumble = impact + 0.27
      if (stageAge >= impact && stageAge < crumble) callbacks.brightenDoor(unit((stageAge - impact) / 0.2))
      if (stageAge >= crumble && stageAge - dt < crumble) {
        AudioSource.playSound(lightPunchExplosion, EXPLOSION_SOUND)
        AudioSource.playSound(lightPunchGravel, GRAVEL_SOUND)
        callbacks.openDoor()
        doorOpenedAt = rumbleAge
        exitGuideStarted = true
        Transform.getMutable(lumiere).position = { ...LUMIERE_EXIT }
        guideFlightOrigin = { ...Transform.get(beacon).position }
        guideFlightAge = 0
        for (let group = 0; group < 4; group++) triggerGeyser(group, 3.1)
        for (const entity of [foothold, ...doorBed]) { rock(entity); MeshCollider.setBox(entity, ColliderLayer.CL_PHYSICS) }
        fragmentsPending = true
        ParticleSystem.getMutable(sparks).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
      if (doorOpenedAt !== undefined) {
        const age = rumbleAge - doorOpenedAt
        const pullback = unit(age / 0.9)
        const guide = Vector3.add(Transform.get(beacon).position, Vector3.create(0, 1.3, 0))
        callbacks.chargeCamera(
          Vector3.lerp(Vector3.create(3.35, 7.2 + shake(), -7.3), Vector3.create(4.6, 8.05 + shake(), -15.5),
            pullback * pullback * (3 - 2 * pullback)),
          Vector3.lerp(TUNNEL_IMPACT, guide, Math.sin(Math.PI * unit(age / GUIDE_TRAVEL_DURATION)) * 0.72)
        )
      }
      if (stageAge >= Math.max(2.12, crumble + GUIDE_TRAVEL_DURATION + 0.2)) {
        callbacks.releaseCamera()
        callbacks.releasePose()
        release()
        runStart = { ...player }
        hud.letsGo = true
        stage('run')
      }
    } else if (mode === 'run' && player) {
      updateGuide(player)
      if (player.z > DOOR.z + 4 && Math.abs(player.x) < 4) {
        AudioSource.stopSound(fallingStoneSound)
        AudioSource.playSound(doorExplosion, EXPLOSION_SOUND)
        AudioSource.playSound(doorGravel, GRAVEL_SOUND)
        callbacks.quake(0.42, 0.85)
        callbacks.sealDoor()
        callbacks.animateCollapse(0)
        for (const entity of roofRocks) rock(entity, IRREGULAR_ROCK)
        for (const entity of [smoke, flames]) ParticleSystem.getMutable(entity).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
        guide.forEach(entity => MeshRenderer.deleteFrom(entity))
        for (const [group, geyser] of geysers.entries()) {
          if (geyser.until > 0) callbacks.geyser(geyser.point, group, false)
          geyser.until = 0
        }
        stage('exit')
        hud.letsGo = false
      }
    } else if (mode === 'exit' && player && player.z >= 91) {
      const pose = Transform.getMutable(lumiere)
      pose.position = { ...LUMIERE_EXIT }
      unlock = lockPlayerMovement()
      stage('thanks')
    } else if (mode === 'return' && player) {
      const pose = Transform.getMutable(halo)
      const reveal = unit((stageAge - 1) / 2)
      const width = 0.35 + 2.4 * reveal
      pose.position = Vector3.add(player, Vector3.Up())
      pose.scale = Vector3.create(width, width, width)
      callbacks.revealRelics(reveal)
      if (stageAge >= 3) {
        callbacks.removeRelics()
        MeshRenderer.deleteFrom(halo)
        stage('farewell')
      }
    } else if (mode === 'done') {
      const travel = unit(stageAge / FAREWELL_TRAVEL)
      Transform.getMutable(lumiere).position = Vector3.lerp(LUMIERE_EXIT, EXIT_LUMIERE_POINT,
        travel * travel * (3 - 2 * travel))
      Transform.getMutable(lumiere).position.y += FAREWELL_RISE * unit((travel - 0.5) * 2) ** 2
      const growth = stageAge - FAREWELL_TRAVEL
      const flight = stageAge - FAREWELL_LAUNCH
      if (growth >= 0 && stageAge - dt < FAREWELL_TRAVEL) {
        exitLumiere.hide()
        MeshRenderer.setSphere(farewellOrb)
        LightSource.getMutable(farewellOrb).active = true
        callbacks.farewellSound()
      }
      if (growth >= FAREWELL_GROW + FAREWELL_CONTRACT && growth - dt < FAREWELL_GROW + FAREWELL_CONTRACT) {
        ParticleSystem.getMutable(farewellDust).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
      if (flight >= 0 && flight - dt < 0) {
        AudioSource.playSound(farewellLaunchSound, SHIELD_BLOCK_SOUND)
        callbacks.quake(0.45, 0.5)
      }
      if (growth >= 0 && flight < FAREWELL_ASCENT_DURATION + 0.55) {
        const grow = unit(growth / FAREWELL_GROW)
        const contract = unit((growth - FAREWELL_GROW) / FAREWELL_CONTRACT)
        const diameter = (0.48 + 49.52 * grow * grow * (3 - 2 * grow) -
          49 * contract * contract * (3 - 2 * contract)) / 0.99
        const pose = Transform.getMutable(farewellOrb)
        const height = 1.3 / 0.99 + FAREWELL_RISE
        const altitude = (t: number) => 140 * unit(t / FAREWELL_ASCENT_DURATION) ** 1.65
        pose.position = Vector3.add(EXIT_LUMIERE_POINT, Vector3.create(0, height + altitude(flight), 0))
        pose.scale = Vector3.create(diameter, diameter, diameter)
        if (flight > 0 && flight < FAREWELL_ASCENT_DURATION + 0.45) {
          const tail = Vector3.add(EXIT_LUMIERE_POINT, Vector3.create(0, height + altitude(flight - 0.45), 0))
          line(comet, tail, pose.position, 0.76)
          if (!MeshRenderer.has(comet)) MeshRenderer.setCylinder(comet, 0.48, 0.08)
        }
      } else if (flight >= FAREWELL_ASCENT_DURATION + 0.55 && flight - dt < FAREWELL_ASCENT_DURATION + 0.55) {
        MeshRenderer.deleteFrom(comet)
        MeshRenderer.deleteFrom(farewellOrb)
        LightSource.getMutable(farewellOrb).active = false
      }
      hud.playAgain = flight >= 4.1
    }
  }
  function shake() {
    if (!qteQuake) return 0
    const age = rumbleAge - qteQuake.start
    if (age >= qteQuake.duration) return 0
    return Math.sin(age * 36) * (1 - age / qteQuake.duration) ** 2 * qteQuake.strength * 0.13
  }
  return {
    hud, reset, fireAtWall, update,
    lumiereSoundPositions() {
      return ([[beacon, beaconLumiere], [lumiere, exitLumiere]] as const).map(([anchor, visual]) => {
        const offset = visual.soundOffset()
        return offset ? arenaToScene(caldera, Vector3.add(Transform.get(anchor).position, offset)) : undefined
      })
    },
    isLumiereSpeaking: () => hud.letsGo || hud.stage === 'instruction' || hud.stage === 'thanks' || hud.stage === 'farewell',
    countdownLabel: () => hud.stage === 'countdown'
      ? LIGHT_PUNCH_COUNTDOWN[Math.floor(stageAge - LIGHT_PUNCH_CAMERA_SETTLE)]
      : undefined,
    replacesEntranceLumiere: () => exitGuideStarted,
    showObjective: () => !['idle', 'return', 'farewell', 'done'].includes(hud.stage),
    startEscapeTest() {
      wallHit = breathStopped = true
      stage('rumble')
    },
    shake,
    press(key: ComboKey | 'continue') {
      if (hud.stage === 'instruction' && (key === 'E' || key === 'continue')) {
        void startCombo()
      } else if (hud.stage === 'combo' && key !== 'continue') {
        beat(key === LIGHT_PUNCH[hud.results.length] && Math.abs(stageAge - 0.87) <= 0.24)
      } else if ((key === 'E' || key === 'continue') && hud.stage === 'thanks') {
        MeshRenderer.setSphere(halo)
        for (const entity of [smoke, flames]) ParticleSystem.getMutable(entity).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
        stage('return')
      } else if ((key === 'E' || key === 'continue') && hud.stage === 'farewell') {
        release()
        stage('done')
      }
    }
  }
}
