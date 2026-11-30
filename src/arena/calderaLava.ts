import {
  Animator, ColliderLayer, engine, GltfContainer, LightSource, Material, MaterialTransparencyMode, MeshRenderer,
  ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState,
  PBParticleSystem_SimulationSpace, Transform
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER_Z, LAVA_POOL_CENTER_Z, LAVA_POOL_SCALE } from './arenaSpace'
import { setupCalderaLavaFlow } from './calderaLavaFlow'
import { setupLavaFallContacts } from './lavaFallContacts'
import { isCounterFreezeActive } from '../duel/counterFreeze'

const CALDERA_MODELS = 'assets/Models/Caldeira_fendue_32x32'
const SMOKE_TEXTURE = 'assets/Images/caldera-smoke.png'
const WISP_TEXTURE = 'assets/Images/caldera-smoke-wisp.png'
const LAVA_SURFACE_Y = 3.16
const MIST_EMITTERS = 18

function setupChimneySmoke(caldera: Entity) {
  const texture = Material.Texture.Common({ src: 'assets/Images/caldera-chimney-smoke.png' })
  const layers = [
    { y: 117.5, z: -39.6, width: 72, depth: 42, yaw: -7, opacity: 0.61, pitch: 90 },
    { y: 123.0, z: -39.6, width: 66, depth: 36, yaw: 8, opacity: 0.86, pitch: 90 },
    { y: 128.5, z: -39.6, width: 59, depth: 32, yaw: -4, opacity: 1, pitch: 90 },
    // Inside the shaft, on the arena side of the sloped inner wall.
    { y: 74, z: -22, width: 81, depth: 58, yaw: -10, opacity: 0.48, pitch: -90 },
    { y: 81, z: -25, width: 87, depth: 66, yaw: 11, opacity: 0.79, pitch: 90 },
    { y: 86, z: -23, width: 86, depth: 61, yaw: -16, opacity: 0.83, pitch: -90 },
    { y: 95, z: -24, width: 88, depth: 66, yaw: 7, opacity: 0.93, pitch: 90 }
  ].map(({ y, z, width, depth, yaw, opacity, pitch }, index) => {
    const entity = engine.addEntity()
    Transform.create(entity, {
      parent: caldera,
      position: Vector3.create(-2.7, y, z),
      rotation: Quaternion.fromEulerDegrees(pitch, yaw, 0),
      scale: Vector3.create(width, depth, 1)
    })
    MeshRenderer.setPlane(entity)
    const shade = index < 3 ? 0.81 + index * 0.065 : 0.87
    Material.setPbrMaterial(entity, {
      texture, albedoColor: Color4.create(shade, shade, shade, opacity),
      emissiveTexture: texture, emissiveColor: Color3.White(), emissiveIntensity: 0.38,
      metallic: 0, roughness: 1,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
      castShadows: false
    })
    return { entity, yaw, pitch, z, y }
  })
  let descent = 0
  let lowerDescent = 0
  let elapsed = 0
  engine.addSystem((dt) => {
    if (isCounterFreezeActive()) return
    elapsed = (elapsed + dt) % 180
    for (const [index, layer] of layers.entries()) {
      const phase = elapsed * (2 * Math.PI / 180) * (index + 1) + index * 1.9
      const transform = Transform.getMutable(layer.entity)
      const floor = 21.45 - 9.1 * lowerDescent + index * 0.45
      transform.position.y = layer.y + (floor - layer.y) * descent
      transform.position.x = -2.7 + Math.sin(phase) * 1.7
      transform.position.z = layer.z + Math.cos(phase) * 0.9
      transform.rotation = Quaternion.fromEulerDegrees(layer.pitch, layer.yaw + Math.sin(phase) * 3, 0)
    }
  })
  return (value: number, lower = 0) => { descent = value; lowerDescent = lower }
}

function setupLavaSmoke(caldera: Entity) {
  function emitSmoke(x: number, z: number, wisp: boolean, variation: number, y = LAVA_SURFACE_Y) {
    const emitter = engine.addEntity()
    Transform.create(emitter, {
      parent: caldera,
      position: Vector3.create(x, y + (wisp ? 0.4 : 0.22), z)
    })
    ParticleSystem.create(emitter, {
      texture: { src: wisp ? WISP_TEXTURE : SMOKE_TEXTURE },
      active: true,
      playbackState: PBParticleSystem_PlaybackState.PS_PLAYING,
      loop: true,
      prewarm: true,
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      shape: ParticleSystem.Shape.Box({ size: wisp ? Vector3.create(3, 0.22, 2) : Vector3.create(4, 0.14, 3.4) }),
      rate: wisp ? 1.7 : 2.8 + 0.7 * variation,
      maxParticles: wisp ? 9 : 14,
      lifetime: wisp ? 5.6 : 7.2 + variation,
      gravity: wisp ? -0.24 : -0.056,
      additionalForce: Vector3.create(0.075 + variation * 0.023, 0, 0.035),
      initialVelocitySpeed: { start: 0, end: 0.09 },
      initialSize: wisp ? { start: 2.2, end: 3.4 } : { start: 3.4, end: 5.2 },
      sizeOverTime: { start: 0.8, end: 1.8 },
      initialColor: { start: Color4.create(0.35, 0.30, 0.29, 0.26), end: Color4.create(0.50, 0.43, 0.40, 0.32) },
      colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) }
    })
  }

  for (let i = 0; i < MIST_EMITTERS; i++) {
    const variation = Math.sin(i * 2.4)
    const angle = (i + variation * 0.29) * (2 * Math.PI / MIST_EMITTERS)
    const radius = 19.6 + Math.cos(i * 1.9) * 1.2
    emitSmoke(Math.cos(angle) * radius, ARENA_CENTER_Z + Math.sin(angle) * radius, false, variation)
  }

  // Put the taller curls where the falls meet the lava.
  emitSmoke(-22.2, -22, true, 0.4)
  emitSmoke(23.9, -21.1, true, -0.2)
  emitSmoke(1.3, -44.8, true, 0.1)
  emitSmoke(-3.45, 2.65, true, -0.3)
  emitSmoke(3.45, 2.65, true, 0.3)

  // Wisps rise beside the exposed edges of the curtains, on the arena side of the rock.
  emitSmoke(-9.6, -41.7, true, 0.8, 17.8)
  emitSmoke(6.85, -40.1, true, -0.6, 28.5)
  emitSmoke(-7.8, -37.9, true, 0.2, 43)
  emitSmoke(6.3, -36.65, true, -0.2, 48.5)
  emitSmoke(-21.9, -23.1, true, 0.4, 13)
  emitSmoke(19.2, -19.8, true, -0.4, 17)
  emitSmoke(-3.15, 3.1, true, -0.25, 7.7)
}

function addCalderaModel(caldera: Entity, file: string, collisionMask: number, animation?: string) {
  const entity = engine.addEntity()
  Transform.create(entity, { parent: caldera })
  GltfContainer.create(entity, {
    src: `${CALDERA_MODELS}/${file}.glb`, visibleMeshesCollisionMask: collisionMask, invisibleMeshesCollisionMask: 0
  })
  if (animation) {
    Animator.create(entity, { states: [{ clip: animation, playing: true, loop: true, speed: 0.75, weight: 1 }] })
  }
  return entity
}

function setupCorridorCollisions(caldera: Entity) {
  const collider = engine.addEntity()
  Transform.create(collider, { parent: caldera })
  GltfContainer.create(collider, {
    src: `${CALDERA_MODELS}/Caldeira_CorridorColliders.glb`,
    visibleMeshesCollisionMask: 0,
    invisibleMeshesCollisionMask: ColliderLayer.CL_PHYSICS
  })
}

function setupLavaAmbientLight(caldera: Entity) {
  const light = engine.addEntity()
  Transform.create(light, { parent: caldera, position: Vector3.create(0, 24.25, ARENA_CENTER_Z) })
  LightSource.create(light, {
    type: LightSource.Type.Point({}),
    color: Color3.create(1, 0.22, 0.055),
    intensity: 1250,
    range: 47,
    shadow: false,
    active: true
  })
}

function setupLavaEmbers(caldera: Entity) {
  const bridgeEmbers: Entity[] = []
  function emitEmbers(x: number, y: number, z: number, high: boolean, underBridge = false) {
    const ember = engine.addEntity()
    Transform.create(ember, { parent: caldera, position: Vector3.create(x, y, z) })
    ParticleSystem.create(ember, {
      texture: { src: 'assets/Images/caldera-ember.png' },
      active: !underBridge, loop: true, prewarm: !underBridge, billboard: true,
      blendMode: PBParticleSystem_BlendMode.PSB_ADD,
      playbackState: underBridge ? PBParticleSystem_PlaybackState.PS_STOPPED : PBParticleSystem_PlaybackState.PS_PLAYING,
      rate: high ? 1.6 : 13, maxParticles: high ? 7 : 36, lifetime: high ? 3.5 : 3,
      simulationSpace: high ? PBParticleSystem_SimulationSpace.PSS_WORLD : PBParticleSystem_SimulationSpace.PSS_LOCAL,
      shape: ParticleSystem.Shape.Box({ size: high ? Vector3.create(1.9, 0.62, 1.85) : Vector3.create(5.2, 0.35, 4.8) }),
      gravity: high ? -0.003 : -0.048,
      additionalForce: high ? Vector3.create(y < 11.25 ? 0.29 : -0.24, 0, y < 11.25 ? 0.15 : -0.18)
        : Vector3.create(Math.sin(x) * 0.12 + 0.08, 0, 0.08),
      initialVelocitySpeed: high ? { start: 0.22, end: 1.03 } : { start: 0.07, end: 0.48 },
      initialSize: high ? { start: 0.18, end: 0.31 } : { start: 0.32, end: 0.83 },
      sizeOverTime: { start: 1.0, end: high ? 0.82 : 0.32 },
      initialColor: { start: Color4.create(1, 0.31, 0.073, 0.86), end: Color4.create(1, 0.66, 0.27, 1) },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.66, 0.18, 0.035, 0) }
    })
    if (underBridge) bridgeEmbers.push(ember)
    return ember
  }

  for (let i = 0; i < 12; i++) {
    const angle = (i + 0.27 * Math.sin(i * 2.3)) * Math.PI / 6
    const radius = 19.35 + 0.9 * Math.sin(i * 1.9)
    const x = Math.cos(angle) * radius
    const z = ARENA_CENTER_Z + Math.sin(angle) * radius
    emitEmbers(x, LAVA_SURFACE_Y + 0.25, z, false, Math.abs(x) < 6 && z > -6)
  }
  const centerEmbers = [emitEmbers(0, 11.1, ARENA_CENTER_Z, true), emitEmbers(0, 11.4, ARENA_CENTER_Z, true)]
  const phases = [0, Math.PI]
  engine.addSystem((dt) => {
    if (isCounterFreezeActive()) return
    for (const [index, ember] of centerEmbers.entries()) {
      const phase = phases[index] = (phases[index] + dt * (index === 0 ? 2.38 : 2.53)) % (Math.PI * 2)
      const turn = phase + 0.25 * Math.sin(phase * 2 + index)
      const radius = 4.4 + 1.15 * Math.cos(phase * 2 + index) + 0.48 * Math.sin(phase * 3)
      const transform = Transform.getMutable(ember)
      transform.position = Vector3.create(
        Math.cos(turn) * radius, 11.25 + 0.73 * Math.sin(phase * 3 + index),
        ARENA_CENTER_Z + Math.sin(turn) * radius
      )
    }
  })
  return (enabled: boolean) => {
    for (const ember of bridgeEmbers) {
      const particles = ParticleSystem.getMutable(ember)
      particles.active = enabled
      particles.playbackState = enabled
        ? PBParticleSystem_PlaybackState.PS_PLAYING : PBParticleSystem_PlaybackState.PS_STOPPED
    }
  }
}

function setupSummitPlume(caldera: Entity) {
  for (const [x, z, speed] of [[-6.8, -42.7, 0.24], [1.25, -41.5, 0.46]]) {
    const plume = engine.addEntity()
    Transform.create(plume, { parent: caldera, position: Vector3.create(x, 131.4, z) })
    ParticleSystem.create(plume, {
      texture: { src: WISP_TEXTURE },
      active: true, loop: true, prewarm: true, billboard: true,
      playbackState: PBParticleSystem_PlaybackState.PS_PLAYING,
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(12, 1.2, 4.8) }),
      rate: 2.3, maxParticles: 29, lifetime: 13, gravity: -0.014,
      additionalForce: Vector3.create(speed, 0, 0.12),
      initialVelocitySpeed: { start: 0.11, end: 0.43 },
      initialSize: { start: 9, end: 17 },
      sizeOverTime: { start: 0.65, end: 2.05 },
      initialColor: { start: Color4.create(0.46, 0.42, 0.43, 0.37), end: Color4.create(0.59, 0.53, 0.51, 0.50) },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.86, 0.83, 0.85, 0) }
    })
  }
}

export function setupCalderaLava(caldera: Entity) {
  const pool = addCalderaModel(caldera, 'Caldeira_LavaPool', 0)
  const poolTransform = Transform.getMutable(pool)
  poolTransform.position = Vector3.create(0, 0, LAVA_POOL_CENTER_Z)
  poolTransform.scale = Vector3.create(LAVA_POOL_SCALE, 1, LAVA_POOL_SCALE)
  Animator.create(pool, {
    states: [{ clip: 'Lave_Bouillonnante', playing: true, loop: true, speed: 1, weight: 1 }]
  })
  let angle = 0
  let poolPhase = 0
  let turbulence = 0
  engine.addSystem((dt) => {
    if (isCounterFreezeActive()) return
    angle = (angle + dt * 0.12) % 360
    poolPhase = (poolPhase + dt * (Math.PI / 4 + 0.55 * turbulence)) % (Math.PI * 2)
    const transform = Transform.getMutable(pool)
    transform.rotation = Quaternion.fromEulerDegrees(0, angle, 0)
    transform.position.y = (0.5 + 0.5 * Math.sin(poolPhase)) * (0.035 + 0.32 * turbulence)
  })

  addCalderaModel(caldera, 'Caldeira_GorgesLave', 0)
  addCalderaModel(caldera, 'Caldeira_Entree', ColliderLayer.CL_PHYSICS)
  addCalderaModel(caldera, 'Caldeira_Relief', 0)
  addCalderaModel(caldera, 'Caldeira_ArenaRim', ColliderLayer.CL_PHYSICS)
  setupCorridorCollisions(caldera)
  setupLavaAmbientLight(caldera)
  setupCalderaLavaFlow(caldera)
  setupLavaFallContacts(caldera, LAVA_SURFACE_Y)
  const setBridgeEmbers = setupLavaEmbers(caldera)
  setupLavaSmoke(caldera)
  const setChimneyDescent = setupChimneySmoke(caldera)
  setupSummitPlume(caldera)
  return {
    setBridgeEmbers, setChimneyDescent,
    setLavaTurbulence(value: number) { turbulence = value },
    lavaPoolRise: () => Transform.get(pool).position.y
  }
}
