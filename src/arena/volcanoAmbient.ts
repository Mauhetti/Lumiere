import { engine, Material, MaterialTransparencyMode, MeshRenderer, Skybox, SkyboxTime, Sun, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'
import { GALLERY_ROCK_APPROACH_Z, LAVA_POOL_CENTER_Z, sceneToArena } from './arenaSpace'

const AMBIENT_INTENSITY = 0.57
const PORTAL_COLOR = Color4.create(AMBIENT_INTENSITY, AMBIENT_INTENSITY, AMBIENT_INTENSITY, 1)
const TUNNEL_COLOR = Color4.create(0.45, 0.45, 0.45, 1)
const INTERIOR_COLOR = Color4.create(0.674366, 0.3744, 0.1996, 1)
const TUNNEL_NARROWING_Z = 16
const ARENA_DOOR_Z = 4.7
const PORCH_Z = 95.8
const GALLERY_SKY_BLEND_START_Z = GALLERY_ROCK_APPROACH_Z + 13
const GALLERY_SKY_BLEND_END_Z = GALLERY_ROCK_APPROACH_Z - 16
const ENTRANCE_VEIL_START_Z = GALLERY_ROCK_APPROACH_Z + 3
const NIGHT_ZENITH = Color4.create(0.44, 0.48, 0.72, 1)
const NIGHT_HORIZON = Color4.create(0.52, 0.45, 0.75, 1)
const NIGHT_NADIR = Color4.create(0.4, 0.43, 0.63, 1)
const BLACK_RIM = { keys: [{ time: 0, color: Color4.create(0, 0, 0, 1) }] }

const clamp01 = (value: number) => Math.max(0, Math.min(1, value))

function smoothstep(value: number) {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}

function skyBlendProgress(z: number) {
  const t = clamp01((GALLERY_SKY_BLEND_START_Z - z) / (GALLERY_SKY_BLEND_START_Z - GALLERY_SKY_BLEND_END_Z))
  return t ** 3 * (10 + t * (-15 + 6 * t))
}

function arenaWeight(position: Vector3) {
  return smoothstep((32 - Math.hypot(position.x, position.z - LAVA_POOL_CENTER_Z)) / 5) *
    smoothstep((7 - position.z) / 7) * smoothstep((58 - position.y) / 10)
}

function ambientColor(position: Vector3) {
  const hallway = smoothstep((PORCH_Z - position.z) / 8) *
    smoothstep((position.z + 10) / 6) * smoothstep((11 - Math.abs(position.x)) / 3) *
    smoothstep((14 - position.y) / 3)
  const warmApproach = hallway * smoothstep(
    (TUNNEL_NARROWING_Z - position.z) / (TUNNEL_NARROWING_Z - ARENA_DOOR_Z)
  )
  const tunnel = Color4.lerp(PORTAL_COLOR, TUNNEL_COLOR, hallway)
  return Color4.lerp(tunnel, INTERIOR_COLOR, Math.max(arenaWeight(position), warmApproach))
}

export function setupVolcanoAmbient(caldera: Entity) {
  // Keep the same clock and direct light throughout the scene, including the approach.
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: 0 })
  Sun.createOrReplace(engine.RootEntity, { intensity: 0 })

  const entranceVeil = engine.addEntity()
  Transform.create(entranceVeil, {
    parent: caldera,
    position: Vector3.create(0, 10.3, PORCH_Z - 1.4),
    scale: Vector3.create(24, 17, 1)
  })
  let appliedOpacity = 0
  let appliedEmission = 0

  function updateEntranceVeil(z: number) {
    const opacity = clamp01((ENTRANCE_VEIL_START_Z - z) / (ENTRANCE_VEIL_START_Z - ARENA_DOOR_Z))
    const emission = 0.1 * clamp01((GALLERY_ROCK_APPROACH_Z - z) / (GALLERY_ROCK_APPROACH_Z - ARENA_DOOR_Z))
    if (opacity === 0) {
      if (appliedOpacity > 0) MeshRenderer.deleteFrom(entranceVeil)
      appliedOpacity = appliedEmission = 0
      return
    }
    if (appliedOpacity > 0 && opacity !== 1 &&
      Math.abs(opacity - appliedOpacity) < 0.003 && Math.abs(emission - appliedEmission) < 0.0003) return
    if (opacity === appliedOpacity && emission === appliedEmission) return
    if (!MeshRenderer.has(entranceVeil)) MeshRenderer.setPlane(entranceVeil)
    Material.setPbrMaterial(entranceVeil, {
      albedoColor: Color4.create(1, 1, 1, opacity),
      emissiveColor: Color3.White(), emissiveIntensity: emission,
      metallic: 0, roughness: 1, castShadows: false,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
    })
    appliedOpacity = opacity
    appliedEmission = emission
  }

  function setAmbient(color: Color4, blend: number) {
    const gradient = (night: Color4) => ({ keys: [{ time: 0, color: Color4.lerp(night, color, blend) }] })
    Skybox.createOrReplace(engine.RootEntity, {
      skyColors: {
        zenith: gradient(NIGHT_ZENITH), horizon: gradient(NIGHT_HORIZON),
        nadir: gradient(NIGHT_NADIR), rim: BLACK_RIM
      }
    })
  }

  const colorDistance = (a: Color4, b: Color4) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b))
  let interiorActive = false
  let color = PORTAL_COLOR
  let appliedColor = color
  let blend = 0
  let appliedBlend = 0
  engine.addSystem((dt) => {
    const avatar = Transform.getOrNull(engine.PlayerEntity)?.position
    const position = avatar && sceneToArena(caldera, avatar)
    const galleryWeight = position && position.z >= 4
      ? smoothstep((11 - Math.abs(position.x)) / 1.5) *
        smoothstep((position.y - 1.5) / 1.5) * smoothstep((14 - position.y) / 2)
      : 0
    const inGallery = galleryWeight > 0
    const inArena = position && arenaWeight(position) > 0.005
    updateEntranceVeil(position && (inGallery || inArena) ? position.z : ENTRANCE_VEIL_START_Z)
    const targetBlend = Math.max(inArena ? 1 : 0, position ? skyBlendProgress(position.z) * galleryWeight : 0)
    const easing = -Math.expm1(-(1.25 + 1.85 * blend) * dt)
    blend += (targetBlend - blend) * easing
    if ((targetBlend === 0 && blend < 0.001) ||
      (targetBlend === 1 && blend > 0.998)) blend = targetBlend
    if (blend === 0 && targetBlend === 0) {
      if (interiorActive) {
        Skybox.deleteFrom(engine.RootEntity)
        interiorActive = false
      }
      return
    }
    const target = position ? ambientColor(position) : appliedColor
    if (!interiorActive) {
      interiorActive = true
      color = appliedColor = target
      appliedBlend = blend
      setAmbient(color, blend)
      return
    }
    color = Color4.lerp(color, target, easing)
    if (colorDistance(target, color) < 0.002) color = target
    const delta = colorDistance(color, appliedColor)
    const blendStep = 0.0003 + 0.003 * blend
    if (delta >= 0.005 || Math.abs(blend - appliedBlend) >= blendStep ||
      (color === target && delta > 0) || (blend === targetBlend && blend !== appliedBlend)) {
      setAmbient(color, blend)
      appliedColor = color
      appliedBlend = blend
    }
  })
}
