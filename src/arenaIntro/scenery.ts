import {
  ColliderLayer, engine, GltfContainer, GltfNodeModifiers, LightSource, Material, MeshCollider, MeshRenderer,
  ParticleSystem, PBParticleSystem_BlendMode,
  PBParticleSystem_PlaybackState, Transform
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { createDragonBreathVfx } from '../dragon/dragonBreathVfx'
import { flameSprite } from '../vfx/flameSprite'
import { BRIDGE_SUBMERGED_TIME, bridgeCollapsePose } from './bridgeCollapse'
import { ARRIVAL_DOWNSTROKES } from '../dragon/dragonArrival'
import { createEmberFallout, GEYSER_EMBER_APPEARANCE } from './emberFallout'

const BASALT = 'assets/Models/Caldeira_fendue_32x32/Caldeira_Basalte_Fracturable.glb'
const RUBBLE = 'assets/Models/Caldeira_fendue_32x32/Caldeira_Eboulis.glb'
const BRIDGE_LAVA_SURFACE = 3.16
const BRIDGE_SURFACE_FLARE_DURATION = 5
export const DRAGON_MOUTH = Vector3.create(0, 14.8, -30.7)
export const TUNNEL_IMPACT = Vector3.create(0, 6.3, 5.25)
export const BREATH_FLIGHT = 0.6

export function createIntroScenery(caldera: Entity, world: (point: Vector3) => Vector3) {
  const emberFallout = createEmberFallout(caldera)
  function rock(position: Vector3, scale: Vector3, visible: boolean) {
    const entity = engine.addEntity()
    Transform.create(entity, { parent: caldera, position, scale })
    if (visible) showRock(entity)
    return entity
  }

  function showRock(entity: Entity, src = BASALT) {
    GltfContainer.createOrReplace(entity, { src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  }

  const bridge = [-3.1, 0.55, 4.2].flatMap((z) => [-1.25, 1.25].map((x) => {
    const position = Vector3.create(x, 4.04, z)
    const entity = rock(position, Vector3.create(2.51, 0.46, 3.68), true)
    MeshCollider.setBox(entity, ColliderLayer.CL_PHYSICS)
    const fracture = [-0.31, 0.02, 0.33].map((segment, index) => {
      const crack = engine.addEntity()
      Transform.create(crack, {
        parent: entity,
        position: Vector3.create(segment, 0.496, index === 1 ? -0.04 : 0.017),
        rotation: Quaternion.fromEulerDegrees(0, index === 1 ? 24 : -18, 0),
        scale: Vector3.create(0.35, 0.023, 0.017)
      })
      Material.setPbrMaterial(crack, { albedoColor: Color4.create(0.016, 0.009, 0.015, 1), roughness: 1 })
      return crack
    })
    const splash = engine.addEntity()
    Transform.create(splash, { rotation: Quaternion.fromEulerDegrees(-90, 0, 0) })
    ParticleSystem.create(splash, {
      ...flameSprite, playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
      rate: 0, maxParticles: 58, loop: false, lifetime: 0.9, gravity: -0.4,
      shape: ParticleSystem.Shape.Cone({ radius: 0.95, angle: 21 }),
      initialVelocitySpeed: { start: 5.5, end: 10.5 },
      initialSize: { start: 0.65, end: 1.6 },
      sizeOverTime: { start: 0.8, end: 1.7 },
      initialColor: { start: Color4.create(1, 0.68, 0.19, 1), end: Color4.create(1, 0.27, 0.04, 1) },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.88, 0.22, 0.06, 0) },
      bursts: { values: [
        { time: 0, count: 14, cycles: 1 }, { time: 0.32, count: 9, cycles: 1 },
        { time: 0.87, count: 8, cycles: 1 }, { time: 1.27, count: 5, cycles: 1 }
      ] }
    })
    return { entity, position, fracture, splash, splashed: false }
  }))
  const bridgeSurfaceFlames = engine.addEntity()
  Transform.create(bridgeSurfaceFlames, {
    position: world(Vector3.create(0, BRIDGE_LAVA_SURFACE + 0.65, 0.55))
  })
  ParticleSystem.create(bridgeSurfaceFlames, {
    ...flameSprite, active: false, playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
    loop: true, rate: 30, maxParticles: 34, lifetime: 0.65,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(5, 0.04, 11) }),
    initialVelocitySpeed: { start: 0.12, end: 0.42 },
    additionalForce: Vector3.create(0, 1.3, 0),
    initialSize: { start: 1.25, end: 2.75 },
    sizeOverTime: { start: 0.5, end: 1.25 },
    initialColor: { start: Color4.create(1, 0.68, 0.22, 0.9), end: Color4.create(1, 0.30, 0.04, 0.9) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.46, 0.13, 0) }
  })
  // Keep the masking rocks below the lava so they cannot read as a second bridge.
  rock(Vector3.create(0, 2.54, 0.18), Vector3.create(7.55, 0.48, 5.35), true)
  rock(Vector3.create(0.15, 2.56, 4.55), Vector3.create(7.15, 0.58, 5.75), true)
  rock(Vector3.create(-0.22, 2.59, 8.17), Vector3.create(6.43, 0.48, 3.76), true)
  // Seal the sightline below the entrance even while the rubble is still falling.
  const entranceUnderlay = rock(Vector3.create(0, 1.55, 7.8), Vector3.create(12, 4.6, 4.2), false)
  MeshRenderer.setBox(entranceUnderlay)
  Material.setPbrMaterial(entranceUnderlay, {
    albedoColor: Color4.create(0.012, 0.01, 0.017, 1),
    metallic: 0,
    roughness: 1,
    castShadows: false
  })
  const rubble = Array.from({ length: 20 }, (_, index) => {
    const row = Math.floor(index / 5)
    const x = (index % 5 - 2) * 0.87 + (row % 2 ? 0.16 : -0.08)
    const z = 4.34 + ((index * 7) % 5) * 0.17 + row * 0.12
    const y = 3.73 + row * 0.96 + ((index * 3) % 4) * 0.07
    const position = Vector3.create(x, y, z)
    const size = 1 + ((index * 11) % 7) * 0.045
    return { position, entity: rock(position, Vector3.create(size * 1.2, size, size * 1.3), false) }
  })
  // Keep the tunnel sealed behind the rubble while its visible faces provide the contact surface.
  const barrier = rock(Vector3.create(0, 8.7, 5.75), Vector3.create(5.05, 11.5, 0.85), false)
  // Block jumps before the avatar can reach the exposed faces of the fallen rocks.
  const rubbleFrontBarrier = rock(Vector3.create(0, 11.15, 3.70), Vector3.create(9, 18.5, 0.36), false)
  const jet = createDragonBreathVfx(true, 1, 1, false, true)
  const breathDirection = Vector3.normalize(Vector3.subtract(TUNNEL_IMPACT, DRAGON_MOUTH))
  const emissionStart = Vector3.add(DRAGON_MOUTH, Vector3.scale(breathDirection, 1.55))
  const breathLight = engine.addEntity()
  Transform.create(breathLight, { parent: caldera })
  LightSource.create(breathLight, {
    type: LightSource.Type.Point({}), active: false, intensity: 0, range: 24,
    color: Color3.create(1, 0.48, 0.09), shadow: false
  })
  function stopBreath() {
    jet.stop()
    LightSource.getMutable(breathLight).active = false
  }
  const flightLight = engine.addEntity()
  Transform.create(flightLight, { parent: caldera })
  LightSource.create(flightLight, {
    type: LightSource.Type.Point({}), active: false, intensity: 0, range: 17,
    color: Color3.create(0.88, 0.69, 0.58), shadow: false
  })
  const rubbleLight = engine.addEntity()
  Transform.create(rubbleLight, { parent: caldera, position: Vector3.create(0, 5.8, 2.3) })
  LightSource.create(rubbleLight, {
    type: LightSource.Type.Point({}), active: false, intensity: 3100, range: 9.5,
    color: Color3.create(1, 0.58, 0.33), shadow: false
  })
  const emitters = Array.from({ length: 7 }, () => engine.addEntity())
  for (const [index, entity] of emitters.entries()) {
    const smoke = index !== 0 && index !== 2 && index !== 6
    const bridgeFlames = index === 2
    Transform.create(entity)
    ParticleSystem.create(entity, {
      ...(smoke ? { texture: { src: 'assets/Images/caldera-smoke.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA } : flameSprite),
      playbackState: PBParticleSystem_PlaybackState.PS_STOPPED, rate: 0, maxParticles: smoke ? 96 : 132,
      loop: false, lifetime: smoke ? 3.35 : bridgeFlames ? 1.35 : 1.65, gravity: smoke ? -0.075 : -0.32,
      shape: ParticleSystem.Shape.Sphere({ radius: smoke ? 1.55 : bridgeFlames ? 2.45 : 1.8 }),
      initialVelocitySpeed: { start: 2.4, end: smoke ? 6.6 : bridgeFlames ? 13.5 : 10.2 },
      additionalForce: index === 6 ? Vector3.create(0, 2.15, -5.5) : Vector3.Zero(),
      initialSize: { start: bridgeFlames ? 0.82 : 0.55, end: smoke ? 2.15 : bridgeFlames ? 2.1 : 1.45 },
      sizeOverTime: { start: 0.85, end: smoke ? 2.6 : 1.62 },
      initialColor: smoke
        ? { start: Color4.create(0.27, 0.23, 0.21, 0.8), end: Color4.create(0.58, 0.51, 0.45, 0.9) }
        : { start: Color4.create(1, 0.83, 0.27, 1), end: Color4.create(1, 0.37, 0.045, 1) },
      colorOverTime: { start: Color4.White(), end: smoke ? Color4.create(0.84, 0.77, 0.70, 0) : Color4.create(1, 0.49, 0.3, 0) },
      bursts: { values: [{ time: 0, count: smoke ? (index < 4 ? 86 : 65) : bridgeFlames ? 63 : 52, cycles: 1 }] }
    })
  }

  function createLandingDust(x: number, strength: number, downwash: boolean) {
    const dust = engine.addEntity()
    Transform.create(dust, { parent: caldera, position: Vector3.create(x, 11.28, -34.05) })
    ParticleSystem.create(dust, {
      texture: { src: 'assets/Images/caldera-smoke-wisp.png' },
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
      rate: 0, maxParticles: 72, loop: false, lifetime: downwash ? 1.58 : 2.15,
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(downwash ? 6.8 : 3.15, 0.19, 3.1) }),
      gravity: -0.029,
      initialVelocitySpeed: { start: 2.6, end: 6.5 },
      additionalForce: Vector3.create(x * 0.41, 0.6, 0.65),
      initialSize: { start: 0.92 * strength, end: 2.1 * strength },
      sizeOverTime: { start: 0.75, end: 2.5 },
      initialColor: { start: Color4.create(0.32, 0.29, 0.28, 0.84), end: Color4.create(0.55, 0.48, 0.43, 0.95) },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.86, 0.79, 0.74, 0) },
      bursts: { values: [{ time: 0, count: Math.round(64 * strength), cycles: 1 }] }
    })
    return dust
  }
  const landingDust = [-2.35, 0, 2.35].map((x) => createLandingDust(x, 1, false))
  const wingDust = ARRIVAL_DOWNSTROKES.map((_, i) => createLandingDust(i % 2 ? 0.95 : -0.95, 0.42 + i * 0.15, true))
  const pillarSmoke = [-1, 1].map((side) => {
    const smoke = engine.addEntity()
    Transform.create(smoke, {
      parent: caldera, position: Vector3.create(side * 5.65, 5.2, -30.1),
      rotation: Quaternion.lookRotation(Vector3.create(side * 0.16, 0.08, 1))
    })
    ParticleSystem.create(smoke, {
      texture: { src: 'assets/Images/caldera-chimney-smoke.png' },
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
      loop: false, rate: 0, maxParticles: 56, lifetime: 2.25,
      shape: ParticleSystem.Shape.Cone({ angle: 14, radius: 0.48 }),
      gravity: -0.021,
      initialVelocitySpeed: { start: 2.1, end: 4.4 },
      initialSize: { start: 1.25, end: 2.6 },
      sizeOverTime: { start: 0.68, end: 2.1 },
      initialColor: { start: Color4.create(0.54, 0.48, 0.47, 0.82), end: Color4.create(0.78, 0.69, 0.64, 0.96) },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.68, 0.62, 0.59, 0) },
      bursts: { values: [{ time: 0, count: 45, cycles: 1 }] }
    })
    return smoke
  })
  const geyserPositions = [
    { position: Vector3.create(-9.58, 3.2, -42.8), direction: Vector3.Up(), lateral: false },
    { position: Vector3.create(11.12, 3.2, -42.8), direction: Vector3.Up(), lateral: false },
    ...[-1, 1].map((side) => ({
      position: Vector3.create(15.9 * side, 3.2, -29.2),
      direction: Vector3.create(0.87 * side, 0.42, -0.07), lateral: true
    })),
    ...[-1, 1].flatMap(side => [-32, -24, -15].map(z => ({
      position: Vector3.create(side * 19, 3.2, z), direction: Vector3.Up(), lateral: false
    })))
  ]
  const landingGeysers = geyserPositions.flatMap(({ position, direction, lateral }) => {
    const rotation = lateral ? Quaternion.lookRotation(direction) : Quaternion.fromEulerDegrees(-90, 0, 0)
    const createEmitter = () => {
      const emitter = engine.addEntity()
      Transform.create(emitter, { parent: caldera, position, rotation })
      return emitter
    }
    const geyser = createEmitter()
    const glow = createEmitter()
    const embers = createEmitter()
    const cone = { radius: lateral ? 1.88 : 3.2, angle: lateral ? 19.4 : 14.4 }
    const lifetime = lateral ? 0.43 : 0.56
    const velocity = lateral ? { start: 26, end: 36 } : { start: 62, end: 80.4 }
    const playback = {
      active: false, loop: true, billboard: true,
      playbackState: PBParticleSystem_PlaybackState.PS_STOPPED
    }
    ParticleSystem.create(geyser, {
      ...playback,
      texture: { src: 'assets/Images/caldera-chimney-smoke.png' },
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      shape: ParticleSystem.Shape.Cone(cone),
      rate: lateral ? 246 : 520, maxParticles: lateral ? 113 : 308,
      lifetime, gravity: 0.04,
      initialVelocitySpeed: velocity,
      initialSize: lateral ? { start: 4.6, end: 9.5 } : { start: 7, end: 13.4 },
      sizeOverTime: { start: 0.78, end: 1.55 },
      initialColor: { start: Color4.create(0.93, 0.72, 0.65, 0.90), end: Color4.create(1, 0.89, 0.76, 1) },
      bursts: { values: [{ time: 0, count: lateral ? 16 : 32, cycles: 1 }] },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.85, 0.77, 0.72, 0) }
    })
    ParticleSystem.create(glow, {
      ...playback,
      texture: { src: 'assets/Images/caldera-chimney-smoke.png' },
      blendMode: PBParticleSystem_BlendMode.PSB_ADD,
      shape: ParticleSystem.Shape.Cone({ radius: cone.radius * 0.75, angle: cone.angle * 0.8 }),
      rate: 20, maxParticles: 12, lifetime,
      initialVelocitySpeed: velocity,
      initialSize: lateral ? { start: 3, end: 6 } : { start: 4.5, end: 9 },
      sizeOverTime: { start: 0.8, end: 1.4 },
      initialColor: { start: Color4.create(1, 0.23, 0.07, 0.5), end: Color4.create(1, 0.47, 0.16, 0.5) },
      colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.27, 0.13, 0) }
    })
    ParticleSystem.create(embers, {
      ...playback,
      ...GEYSER_EMBER_APPEARANCE,
      blendMode: PBParticleSystem_BlendMode.PSB_ADD,
      shape: ParticleSystem.Shape.Cone({ radius: cone.radius * 1.22, angle: cone.angle * 1.18 }),
      rate: lateral ? 420 : 530, maxParticles: lateral ? 210 : 330, lifetime, gravity: 0.13,
      initialVelocitySpeed: velocity,
      sizeOverTime: { start: 1, end: 0.32 },
      colorOverTime: { start: Color4.White(), end: Color4.create(1, 0.26, 0.06, 0) }
    })
    return [geyser, glow, embers]
  })

  const fragments = Array.from({ length: 34 }, (_, i) => {
    const entity = engine.addEntity()
    const size = 0.07 + (i % 7) * 0.023
    Transform.create(entity, { parent: caldera, scale: Vector3.create(size, size * 0.52, size * 0.76) })
    const shade = 0.075 + (i % 5) * 0.029
    Material.setPbrMaterial(entity, { albedoColor: Color4.create(shade, shade * 0.85, shade * 0.76, 1), roughness: 1 })
    const angle = i * 2.39996
    const fromBridge = i < 19
    return {
      entity, delay: fromBridge ? i * 0.018 : 0.25 + (i - 19) * 0.079,
      flightTime: 0.52 + (i % 6) * 0.13,
      origin: Vector3.create(Math.sin(angle) * 1.25, fromBridge ? 4.35 : 5.3 + (i % 5) * 0.42, fromBridge ? -1.2 : 4.0),
      velocity: Vector3.create(Math.sin(angle) * (3.4 + i % 4), 3.2 + (i % 8) * 0.71, -3.8 - (i % 6) * 1.28)
    }
  })

  let collapsed = false
  let collapseElapsed = 0
  function burst(index: number, local: Vector3) {
    const entity = emitters[index]
    Transform.getMutable(entity).position = world(local)
    ParticleSystem.getMutable(entity).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
  }

  return {
    reset() {
      emberFallout.reset()
      stopBreath()
      const surfaceFlames = ParticleSystem.getMutable(bridgeSurfaceFlames)
      surfaceFlames.active = false
      surfaceFlames.playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      LightSource.getMutable(flightLight).active = false
      for (const entity of emitters) ParticleSystem.getMutable(entity).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      for (const dust of [...landingDust, ...wingDust, ...pillarSmoke]) {
        ParticleSystem.getMutable(dust).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      }
      for (const geyser of landingGeysers) {
        const particles = ParticleSystem.getMutable(geyser)
        particles.active = false
        particles.playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      }
      for (const { entity } of fragments) if (MeshRenderer.has(entity)) MeshRenderer.deleteFrom(entity)
      if (!collapsed) return
      collapsed = false
      LightSource.getMutable(rubbleLight).active = false
      MeshCollider.deleteFrom(barrier)
      MeshCollider.deleteFrom(rubbleFrontBarrier)
      for (const piece of rubble) {
        GltfContainer.deleteFrom(piece.entity)
        GltfNodeModifiers.deleteFrom(piece.entity)
      }
      for (const piece of bridge) {
        piece.splashed = false
        ParticleSystem.getMutable(piece.splash).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
        const transform = Transform.getMutable(piece.entity)
        transform.position = { ...piece.position }
        transform.rotation = Quaternion.Identity()
        for (const crack of piece.fracture) if (MeshRenderer.has(crack)) MeshRenderer.deleteFrom(crack)
        showRock(piece.entity)
        MeshCollider.setBox(piece.entity, ColliderLayer.CL_PHYSICS)
      }
    },
    lightArrival(offset: Vector3, strength: number) {
      const light = LightSource.getMutable(flightLight)
      light.active = strength > 0
      if (!light.active) return
      light.intensity = 1450 * strength
      Transform.getMutable(flightLight).position = Vector3.add(offset, Vector3.create(-1.65, 15.9, -28.6))
    },
    landingImpact() {
      for (const dust of [...landingDust, ...pillarSmoke]) {
        ParticleSystem.getMutable(dust).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
      for (const geyser of landingGeysers.slice(0, 12)) {
        const particles = ParticleSystem.getMutable(geyser)
        particles.active = true
        particles.playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
    },
    stopGeyserEmission() {
      for (const geyser of landingGeysers) ParticleSystem.getMutable(geyser).active = false
    },
    stopEmberFallout: emberFallout.reset,
    startEscapeEmberFallout() { emberFallout.start(false) },
    startEmberFallout() {
      emberFallout.start()
    },
    wingDust(index: number) {
      ParticleSystem.getMutable(wingDust[index]).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
    },
    breath(progress: number) {
      if (progress >= 1) {
        stopBreath()
        return
      }
      const front = Vector3.lerp(emissionStart, TUNNEL_IMPACT, Math.max(0, progress))
      jet.moveFront(world(front))
      Transform.getMutable(breathLight).position = Vector3.add(front, Vector3.scale(breathDirection, 0.72))
      const light = LightSource.getMutable(breathLight)
      light.active = true
      light.intensity = 80000 * Math.min(1, 0.55 + progress * 4.5)
    },
    brightenEscapeDoor(strength: number) {
      for (const { entity } of rubble) {
        if (!GltfContainer.has(entity)) continue
        GltfNodeModifiers.createOrReplace(entity, { modifiers: [{
          path: '', material: { material: { $case: 'pbr', pbr: {
            albedoColor: Color4.lerp(Color4.create(0.16, 0.13, 0.12, 1), Color4.White(), strength),
            emissiveColor: Color3.White(), emissiveIntensity: strength * 2, roughness: 1
          } } }
        }] })
      }
    },
    playEscapeGeyser(point: Vector3, group: number, active: boolean) {
      for (const emitter of landingGeysers.slice(group * 3, group * 3 + 3)) {
        const pose = Transform.getMutable(emitter)
        pose.position = active ? { ...point } : { ...geyserPositions[group].position }
        pose.rotation = active || !geyserPositions[group].lateral ? Quaternion.fromEulerDegrees(-90, 0, 0) :
          Quaternion.lookRotation(geyserPositions[group].direction)
        const particles = ParticleSystem.getMutable(emitter)
        particles.active = active
        particles.playbackState = active ? PBParticleSystem_PlaybackState.PS_PLAYING : PBParticleSystem_PlaybackState.PS_STOPPED
      }
    },
    openEscapeDoor() {
      MeshCollider.deleteFrom(barrier)
      MeshCollider.deleteFrom(rubbleFrontBarrier)
      for (const piece of rubble) {
        GltfContainer.deleteFrom(piece.entity)
        GltfNodeModifiers.deleteFrom(piece.entity)
      }
    },
    sealEscapeDoor() {
      MeshCollider.setBox(barrier, ColliderLayer.CL_PHYSICS)
      MeshCollider.setBox(rubbleFrontBarrier, ColliderLayer.CL_PHYSICS)
      for (const piece of rubble) showRock(piece.entity, RUBBLE)
    },
    animateEscapeCollapse(seconds: number) {
      for (const [index, piece] of rubble.entries()) {
        const age = Math.max(0, seconds - (index % 6) * 0.055)
        const height = Math.max(0, 4.2 + (index % 4) * 0.6 - 8 * age * age)
        const pose = Transform.getMutable(piece.entity)
        pose.position = Vector3.add(piece.position, Vector3.create(0, height, 0))
        pose.rotation = Quaternion.fromEulerDegrees(index * 6 + height * 8, index * 21, height * 9)
      }
    },
    collapse() {
      if (collapsed) return
      collapsed = true
      collapseElapsed = 0
      MeshCollider.setBox(barrier, ColliderLayer.CL_PHYSICS)
      MeshCollider.setBox(rubbleFrontBarrier, ColliderLayer.CL_PHYSICS)
      for (const piece of bridge) MeshCollider.deleteFrom(piece.entity)
      for (const piece of rubble) showRock(piece.entity, RUBBLE)
      LightSource.getMutable(rubbleLight).active = true
      LightSource.getMutable(rubbleLight).intensity = 22400
      burst(0, TUNNEL_IMPACT)
      burst(1, Vector3.create(0, 5.2, 4.5))
      burst(2, Vector3.create(0, 4.18, -1.55))
      burst(3, Vector3.create(0, 4.2, -1.8))
      burst(6, Vector3.create(0, 6.15, 4.15))
    },
    updateCollapse(seconds: number) {
      const previous = collapseElapsed
      collapseElapsed = seconds
      const flareEnd = BRIDGE_SUBMERGED_TIME + BRIDGE_SURFACE_FLARE_DURATION
      if (previous < BRIDGE_SUBMERGED_TIME && seconds >= BRIDGE_SUBMERGED_TIME && seconds < flareEnd) {
        const flames = ParticleSystem.getMutable(bridgeSurfaceFlames)
        flames.active = true
        flames.playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
      if (previous < flareEnd && seconds >= flareEnd) {
        ParticleSystem.getMutable(bridgeSurfaceFlames).active = false
      }
      if (previous < 0.96 && seconds >= 0.96) burst(4, Vector3.create(-0.95, 5.0, 3.85))
      if (previous < 1.74 && seconds >= 1.74) burst(5, Vector3.create(1.12, 4.9, 3.7))
      LightSource.getMutable(rubbleLight).intensity = 3100 + 19300 * Math.exp(-seconds * 4.65)
      for (const { entity, origin, velocity, delay, flightTime } of fragments) {
        const t = seconds - delay
        if (t < 0 || t >= flightTime) {
          if (MeshRenderer.has(entity)) MeshRenderer.deleteFrom(entity)
          continue
        }
        const transform = Transform.getMutable(entity)
        transform.position = Vector3.add(origin, Vector3.scale(velocity, t))
        transform.position.y -= 9.6 * t * t
        transform.rotation = Quaternion.fromEulerDegrees(t * 555, t * 375, t * 275)
        if (!MeshRenderer.has(entity)) MeshRenderer.setBox(entity)
      }
      for (const [index, piece] of bridge.entries()) {
        if (!GltfContainer.has(piece.entity)) continue
        const pose = bridgeCollapsePose(seconds, index)
        const position = Vector3.add(piece.position, pose.offset)
        const leadingEdge = (index % 2 === 0 ? -1 : 1) * 0.75
        const splashHeight = BRIDGE_LAVA_SURFACE + 0.08
        const lowEdge = position.y - 0.23 - 1.84 * Math.abs(Math.sin(pose.angles.x * Math.PI / 180))
        if (!piece.splashed && (lowEdge <= splashHeight || pose.submerged)) {
          piece.splashed = true
          Transform.getMutable(piece.splash).position = world(Vector3.create(
            position.x + leadingEdge, splashHeight, position.z - 0.68
          ))
          ParticleSystem.getMutable(piece.splash).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
        }
        if (pose.submerged) {
          GltfContainer.deleteFrom(piece.entity)
          for (const crack of piece.fracture) if (MeshRenderer.has(crack)) MeshRenderer.deleteFrom(crack)
          continue
        }
        const transform = Transform.getMutable(piece.entity)
        transform.position = position
        transform.rotation = Quaternion.fromEulerDegrees(pose.angles.x, pose.angles.y, pose.angles.z)
        if (pose.cracked) {
          for (const crack of piece.fracture) if (!MeshRenderer.has(crack)) MeshRenderer.setBox(crack)
        }
      }
      for (const [index, piece] of rubble.entries()) {
        const t = Math.max(0, seconds - ((index * 7) % rubble.length) * 0.047)
        const transform = Transform.getMutable(piece.entity)
        const fall = Math.min(1, t / (1.2 + (index % 5) * 0.12))
        const lift = 4.55 * (1 - fall * fall)
        const drift = 1 - fall
        transform.position = Vector3.add(piece.position, Vector3.create((index % 2 ? 1 : -1) * drift * 0.45, lift, drift * 0.55))
        transform.rotation = Quaternion.fromEulerDegrees(index * 6 + drift * 54, index * 21, (index % 2 ? 1 : -1) * (13 + drift * 35))
        const model = GltfContainer.get(piece.entity)
        if (lift === 0 && model.visibleMeshesCollisionMask !== ColliderLayer.CL_PHYSICS) {
          GltfContainer.getMutable(piece.entity).visibleMeshesCollisionMask = ColliderLayer.CL_PHYSICS
        }
      }
    }
  }
}
