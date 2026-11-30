import {
  ColliderLayer, engine, GltfContainer, LightSource, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem,
  PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, Transform, VisibilityComponent
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { SHIELD_CHARGE_SECONDS, SHIELD_COUNTER_SHOTS } from './shieldCounterTiming'

const clamp = (x: number) => Math.max(0, Math.min(1, x))
const white = Color3.create(0.91, 0.97, 1)

export function createShieldCounterEffects() {
  const rim = engine.addEntity()
  const light = engine.addEntity()
  const trail = engine.addEntity()
  const core = engine.addEntity()
  const sparks = engine.addEntity()
  const dust = engine.addEntity()
  for (const entity of [rim, light, trail, core, sparks, dust]) Transform.create(entity)

  const stopped = PBParticleSystem_PlaybackState.PS_STOPPED
  const playing = PBParticleSystem_PlaybackState.PS_PLAYING
  GltfContainer.create(rim, {
    src: 'assets/Models/LightEquipment/ShieldCounterRim.glb',
    visibleMeshesCollisionMask: ColliderLayer.CL_NONE, invisibleMeshesCollisionMask: ColliderLayer.CL_NONE
  })
  VisibilityComponent.create(rim, { visible: false })
  LightSource.create(light, {
    active: false, color: Color3.White(), intensity: 0, range: 9, shadow: false, type: LightSource.Type.Point({})
  })
  Material.setPbrMaterial(core, {
    albedoColor: Color4.White(), emissiveColor: Color3.White(), emissiveIntensity: 9, roughness: 1, castShadows: false
  })
  Material.setPbrMaterial(trail, {
    albedoColor: Color4.create(0.8, 0.91, 1, 0.3), emissiveColor: white, emissiveIntensity: 4,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, roughness: 1, castShadows: false
  })
  ParticleSystem.create(sparks, {
    texture: { src: 'assets/Images/caldera-ember.png' },
    blendMode: PBParticleSystem_BlendMode.PSB_ADD, playbackState: stopped, loop: true,
    rate: 35, maxParticles: 100, lifetime: 0.36, gravity: 1.2,
    shape: ParticleSystem.Shape.Sphere({ radius: 0.33 }), initialVelocitySpeed: { start: 1.6, end: 4.8 },
    initialSize: { start: 0.022, end: 0.075 }, sizeOverTime: { start: 1, end: 0.16 },
    initialColor: { start: Color4.White(), end: Color4.create(0.72, 0.88, 1, 1) },
    colorOverTime: { start: Color4.White(), end: Color4.create(0.65, 0.83, 1, 0) }
  })
  ParticleSystem.create(dust, {
    texture: { src: 'assets/Images/caldera-smoke.png' },
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA, playbackState: stopped, loop: false,
    rate: 0, maxParticles: 74, lifetime: 0.78, gravity: -0.08,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(0.95, 0.04, 13) }),
    initialVelocitySpeed: { start: 0.55, end: 1.9 }, initialSize: { start: 0.4, end: 0.97 },
    sizeOverTime: { start: 0.8, end: 2.0 }, bursts: { values: [{ time: 0, count: 74, cycles: 1 }] },
    initialColor: { start: Color4.create(0.40, 0.37, 0.35, 0.68), end: Color4.create(0.61, 0.54, 0.48, 0.72) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) }
  })

  let mount: Entity | undefined
  let dustPlayed = false

  function anchorShield(shield: Entity | undefined) {
    if (mount === shield || shield === undefined || !Transform.has(shield)) return
    mount = shield
    Transform.createOrReplace(rim, { parent: shield })
    VisibilityComponent.getMutable(rim).visible = true
  }

  function restoreShield() {
    mount = undefined
    VisibilityComponent.getMutable(rim).visible = false
    Transform.createOrReplace(rim, {})
  }

  function hideBeam() {
    MeshRenderer.deleteFrom(trail)
    MeshRenderer.deleteFrom(core)
  }

  function drawBeam(start: Vector3, direction: Vector3, front: number, tail: number, width: number) {
    const position = Vector3.add(start, Vector3.scale(direction, (front + tail) / 2))
    const rotation = Quaternion.fromToRotation(Vector3.Up(), direction)
    for (const [entity, radius] of [[core, width * 0.56], [trail, width]] as const) {
      const pose = Transform.getMutable(entity)
      pose.position = position
      pose.rotation = rotation
      pose.scale = Vector3.create(radius, Math.max(0.01, front - tail), radius)
      if (!MeshRenderer.has(entity)) MeshRenderer.setCylinder(entity)
    }
  }

  return {
    focus(seconds: number, feet: Vector3, shield: Entity | undefined) {
      anchorShield(shield)
      const beat = (seconds % 0.88) / 0.88
      const pulse = Math.exp(-((beat - 0.12) ** 2) / 0.003) +
        0.56 * Math.exp(-((beat - 0.31) ** 2) / 0.005)
      const size = 1 + pulse * 0.28
      const spectrum = Transform.getMutable(rim)
      spectrum.rotation = Quaternion.Identity()
      spectrum.scale = Vector3.create(size, size, size)
      Transform.getMutable(light).position = Vector3.add(feet, Vector3.create(-0.24, 1.27, 0.58))
      const lamp = LightSource.getMutable(light)
      lamp.active = true
      lamp.intensity = 3300 + pulse * 12500
    },
    update(seconds: number, feet: Vector3, target: Vector3, shield: Entity | undefined) {
      const offset = Vector3.subtract(target, feet)
      const forward = Vector3.normalize(Vector3.create(offset.x, 0, offset.z))
      const right = Vector3.create(forward.z, 0, -forward.x)
      const origin = (ahead: number, side: number, height: number) => Vector3.add(feet,
        Vector3.add(Vector3.scale(forward, ahead), Vector3.add(Vector3.scale(right, side), Vector3.create(0, height, 0))))
      const shieldFront = origin(0.59, -0.16, 1.41)
      const lamp = LightSource.getMutable(light)
      if (seconds < SHIELD_CHARGE_SECONDS) {
        anchorShield(shield)
        const t = clamp(seconds / SHIELD_CHARGE_SECONDS)
        const spin = t * t * (3 - 2 * t)
        const spectrum = Transform.getMutable(rim)
        spectrum.rotation = Quaternion.fromEulerDegrees(0, spin * 1080, 0)
        const size = 1.02 + t * 0.27
        spectrum.scale = Vector3.create(size, size, size)
        Transform.getMutable(sparks).position = shieldFront
        const emitter = ParticleSystem.getMutable(sparks)
        emitter.rate = 28 + t * 175
        emitter.playbackState = playing
        Transform.getMutable(light).position = shieldFront
        lamp.active = true
        lamp.intensity = 240 + 10200 * t ** 2
        return
      }
      if (mount) restoreShield()
      ParticleSystem.getMutable(sparks).playbackState = stopped
      if (!dustPlayed) {
        dustPlayed = true
        const floorLength = Math.hypot(offset.x, offset.z)
        const pose = Transform.getMutable(dust)
        pose.position = origin(floorLength / 2, 0, 0.07)
        pose.rotation = Quaternion.lookRotation(forward)
        pose.scale = Vector3.create(1, 1, floorLength / 13)
        ParticleSystem.getMutable(dust).playbackState = playing
      }
      const index = SHIELD_COUNTER_SHOTS.findIndex(({ time, travel, linger }) => seconds >= time && seconds < time + travel + linger)
      if (index < 0) {
        hideBeam()
        lamp.active = false
        return
      }
      const { time, travel, linger } = SHIELD_COUNTER_SHOTS[index]
      const start = index === 0 ? shieldFront : origin(0.84, 0.22, 1.30)
      const line = Vector3.subtract(target, start)
      const length = Vector3.length(line)
      const direction = Vector3.normalize(line)
      const age = seconds - time
      const progress = clamp(age / travel)
      const fade = 1 - clamp((age - travel) / linger)
      const front = length * progress
      const tail = length * (1 - fade) ** 2
      drawBeam(start, direction, front, tail, (index === 0 ? 2.15 : 0.43) * Math.max(0.1, fade))
      Transform.getMutable(light).position = Vector3.lerp(start, target, progress)
      lamp.intensity = (index === 0 ? 72000 : 21000) * fade
      lamp.active = true
    },
    stop() {
      restoreShield()
      hideBeam()
      ParticleSystem.getMutable(sparks).playbackState = stopped
      ParticleSystem.getMutable(dust).playbackState = stopped
      LightSource.getMutable(light).active = false
      dustPlayed = false
    }
  }
}
