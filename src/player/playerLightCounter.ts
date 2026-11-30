import {
  AvatarAnchorPointType, AvatarAttach, Billboard, engine, LightSource, MainCamera, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem,
  PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, PlayerIdentityData, Transform, VirtualCamera
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

export const LIGHT_COUNTER_DURATION = 159 / 30
export type LightAttackOptions = {
  strength: number; target: Vector3; returnCamera?: () => Entity | undefined; onTakeoff?: () => void
}
export const LIGHT_CAST_DURATION = 46 / 30
const LIGHT_COUNTER_HEIGHT = 5
const CAMERA_ORBIT_START = 20
const CAMERA_ORBIT_END = 82
const CAMERA_ORBIT_ANGLE = 230 * Math.PI / 180
const SHOT_FRAME = 100
const LANDING_CONTACT_FRAME = 135
const CAST_FRAME = 24
export const DUEL_LIGHT_BEAM_CONTACT = (CAST_FRAME - 1) / 30
export const DUEL_LIGHT_JUMP_CONTACT = (SHOT_FRAME - 1) / 30
const CAST_BEAM_LENGTH = 16
type LightAttack = 'light_cast' | 'light_counter'
const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

export function lightCounterHeight(seconds: number) {
  const frame = seconds * 30 + 1
  const launch = Math.max(0, Math.min(1, (frame - 20) / 31))
  const climb = 1 - (1 - launch) ** 3
  return LIGHT_COUNTER_HEIGHT * climb * (1 - smooth((frame - 115) / 18))
}

export function createPlayerLightCounter() {
  const dust = engine.addEntity()
  const landingDust = engine.addEntity()
  const castTrail = engine.addEntity()
  const camera = engine.addEntity()
  const beam = engine.addEntity()
  const halo = engine.addEntity()
  const shockwaves = [engine.addEntity(), engine.addEntity()]
  const fill = engine.addEntity()
  const wrist = engine.addEntity()
  const wristGlow = engine.addEntity()
  const chargeOrb = engine.addEntity()
  AvatarAttach.create(wrist, { anchorPointId: AvatarAnchorPointType.AAPT_RIGHT_HAND })
  Transform.create(wristGlow, { parent: wrist, position: Vector3.create(0, 0.09, 0) })
  Transform.create(chargeOrb, { parent: wrist, position: Vector3.create(0, 0.11, 0) })
  Billboard.create(wristGlow)
  for (const entity of [dust, landingDust, castTrail, camera, beam, halo, ...shockwaves, fill]) Transform.create(entity)
  const shockwaveTexture = Material.Texture.Common({ src: 'assets/Images/light-shockwave.png' })
  const shockwaveMaterial = {
    texture: shockwaveTexture,
    emissiveTexture: shockwaveTexture,
    emissiveColor: Color3.create(0.85, 0.94, 1),
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    castShadows: false,
    roughness: 1,
    metallic: 0
  }
  LightSource.create(fill, {
    type: LightSource.Type.Point({}), active: false, shadow: false, range: 4.5,
    color: Color3.create(1, 0.98, 0.96), intensity: 0
  })
  VirtualCamera.create(camera, { fov: 57, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0.22) } })
  const white = Color3.create(0.91, 0.96, 1)
  const beamMaterial = {
    albedoColor: Color4.White(), emissiveColor: Color3.White(), emissiveIntensity: 9, roughness: 1
  }
  const beamHaloMaterial = {
    albedoColor: Color4.create(0.87, 0.95, 1, 0.28), emissiveColor: white, emissiveIntensity: 4,
    roughness: 1,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  }
  const dustParticles = {
    texture: { src: 'assets/Images/caldera-smoke.png' },
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
    rate: 0, maxParticles: 40, lifetime: 0.68, loop: false,
    shape: ParticleSystem.Shape.Sphere({ radius: 0.65 }),
    initialVelocitySpeed: { start: 0.7, end: 2.4 },
    gravity: -0.1,
    initialSize: { start: 0.4, end: 0.85 },
    sizeOverTime: { start: 0.8, end: 2.2 },
    initialColor: { start: Color4.create(0.43, 0.39, 0.36, 0.68), end: Color4.create(0.58, 0.54, 0.49, 0.75) },
    colorOverTime: { start: Color4.White(), end: Color4.create(1, 1, 1, 0) },
    bursts: { values: [{ time: 0, count: 36, cycles: 1 }] }
  }
  for (const emitter of [dust, landingDust]) ParticleSystem.create(emitter, dustParticles)
  ParticleSystem.create(castTrail, {
    ...dustParticles,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(0.65, 0.04, CAST_BEAM_LENGTH) }),
    maxParticles: 56,
    initialVelocitySpeed: { start: 0.35, end: 1.15 },
    initialSize: { start: 0.32, end: 0.75 },
    bursts: { values: [{ time: 0, count: 56, cycles: 1 }] }
  })

  let shot: {
    attack: LightAttack; origin: Vector3; forward: Vector3; right: Vector3
    takeoffDustPlayed: boolean; landingDustPlayed: boolean
    light?: LightAttackOptions
  } | undefined
  let ownsCamera = false

  function clearBeam() {
    if (MeshRenderer.has(beam)) MeshRenderer.deleteFrom(beam)
    if (MeshRenderer.has(halo)) MeshRenderer.deleteFrom(halo)
  }

  function clearShockwaves() {
    for (const entity of shockwaves) {
      if (MeshRenderer.has(entity)) MeshRenderer.deleteFrom(entity)
    }
  }

  function drawBeam(muzzle: Vector3, direction: Vector3, length: number, intensity: number) {
    if (shot?.light) {
      const offset = Vector3.subtract(shot.light.target, muzzle)
      direction = Vector3.normalize(offset)
      length = Vector3.length(offset)
      intensity *= 0.2 + 0.8 * shot.light.strength
    }
    const rotation = Quaternion.fromToRotation(Vector3.Up(), direction)
    const centre = Vector3.add(muzzle, Vector3.scale(direction, length * 0.5))
    for (const [entity, width] of [[beam, 0.24], [halo, 0.92]] as const) {
      const transform = Transform.getMutable(entity)
      transform.position = centre
      transform.rotation = rotation
      transform.scale = Vector3.create(width * intensity, length, width * intensity)
      if (!MeshRenderer.has(entity)) MeshRenderer.setCylinder(entity)
    }
  }

  return {
    start(attack: LightAttack, avatar = engine.PlayerEntity, light?: LightAttackOptions) {
      if (shot) return
      const player = Transform.getOrNull(avatar)
      if (!player) return
      const direction = Vector3.rotate(Vector3.Forward(), player.rotation)
      const forward = Vector3.normalize(Vector3.create(direction.x, 0, direction.z))
      const jump = attack === 'light_counter'
      Material.setPbrMaterial(beam, { ...beamMaterial, emissiveIntensity: jump ? 13.5 : 9 })
      Material.setPbrMaterial(halo, { ...beamHaloMaterial, emissiveIntensity: jump ? 6 : 4 })
      AvatarAttach.getMutable(wrist).avatarId = avatar === engine.PlayerEntity
        ? undefined : PlayerIdentityData.getOrNull(avatar)?.address
      shot = {
        attack, origin: { ...player.position }, forward, right: Vector3.create(forward.z, 0, -forward.x),
        takeoffDustPlayed: false, landingDustPlayed: false, light
      }
    },
    update(seconds: number, useCamera = true) {
      if (!shot) return
      const frame = seconds * 30 + 1
      const { origin, forward, right } = shot
      const height = lightCounterHeight(seconds)
      const at = (ahead: number, sideways: number, y: number) => Vector3.add(origin,
        Vector3.add(Vector3.scale(forward, ahead), Vector3.add(Vector3.scale(right, sideways), Vector3.create(0, y, 0))))
      if (shot.attack === 'light_cast') {
        const light = LightSource.getMutable(fill)
        const muzzle = at(0.96, 0.20, 1.22)
        if (frame >= CAST_FRAME && !shot.takeoffDustPlayed) {
          shot.takeoffDustPlayed = true
          Transform.getMutable(dust).position = at(0.48, 0.09, 0.05)
          ParticleSystem.getMutable(dust).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
          const trail = Transform.getMutable(castTrail)
          trail.position = at(0.96 + CAST_BEAM_LENGTH / 2, 0.20, 0.07)
          trail.rotation = Quaternion.lookRotation(forward)
          ParticleSystem.getMutable(castTrail).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
        }
        if (frame >= CAST_FRAME && frame < CAST_FRAME + 6) {
          const intensity = 1 - smooth((frame - CAST_FRAME) / 6)
          drawBeam(muzzle, forward, CAST_BEAM_LENGTH, intensity * 0.72)
          Transform.getMutable(fill).position = muzzle
          light.active = true
          light.intensity = 2600 * intensity * (shot.light?.strength ?? 1)
        } else {
          clearBeam()
          light.active = false
        }
        for (const [index, ring] of shockwaves.entries()) {
          const waveTime = (frame - CAST_FRAME - 2 * index) / 8
          if (waveTime < 0 || waveTime >= 1) {
            if (MeshRenderer.has(ring)) MeshRenderer.deleteFrom(ring)
            continue
          }
          const expansion = 1 - (1 - waveTime) ** 3
          const opacity = (1 - waveTime) ** 2 * (index === 0 ? 0.85 : 0.6)
          const transform = Transform.getMutable(ring)
          const size = 0.22 + (index === 0 ? 1.12 : 0.84) * expansion
          transform.position = Vector3.add(muzzle, Vector3.scale(forward, 0.08 + 0.48 * expansion))
          transform.rotation = Quaternion.lookRotation(Vector3.scale(forward, -1))
          transform.scale = Vector3.create(size, size, 1)
          Material.setPbrMaterial(ring, {
            ...shockwaveMaterial,
            albedoColor: Color4.create(0.93, 0.97, 1, opacity),
            emissiveIntensity: 2 * opacity
          })
          if (!MeshRenderer.has(ring)) MeshRenderer.setPlane(ring)
        }
        return
      }
      if (frame >= 20 && !shot.takeoffDustPlayed) {
        shot.takeoffDustPlayed = true
        shot.light?.onTakeoff?.()
        Transform.getMutable(dust).position = at(0.21, 0.12, 0.07)
        ParticleSystem.getMutable(dust).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
      if (frame >= LANDING_CONTACT_FRAME && !shot.landingDustPlayed) {
        shot.landingDustPlayed = true
        Transform.getMutable(landingDust).position = at(0.22, 0.06, 0.06)
        ParticleSystem.getMutable(landingDust).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
      const cameraTransform = Transform.getMutable(camera)
      const orbit = smooth((frame - CAMERA_ORBIT_START) / (CAMERA_ORBIT_END - CAMERA_ORBIT_START))
      const angle = CAMERA_ORBIT_ANGLE * (1 - orbit)
      const radius = 4.4 + 0.8 * orbit
      cameraTransform.position = at(-radius * Math.cos(angle), radius * Math.sin(angle), height + 1.75 + 0.3 * orbit)
      const shotFraming = smooth((orbit - 0.65) / 0.35)
      let lookAt = at(2.2 * shotFraming, 0, height + 1.15 - 1.3 * shotFraming)
      if (shot.light) {
        const framing = smooth((frame - SHOT_FRAME + 25) / 25) * (1 - smooth((frame - SHOT_FRAME - 23) / 21))
        // Open the shot on the current orbit axis so the avatar stays in view.
        const widerEye = at(-(radius + 1.6) * Math.cos(angle), (radius + 1.6) * Math.sin(angle),
          height + 3.2 + 0.3 * orbit)
        const shotTarget = Vector3.lerp(at(0, 0, height + 0.9), shot.light.target, 0.30)
        cameraTransform.position = Vector3.lerp(cameraTransform.position, widerEye, framing)
        lookAt = Vector3.lerp(lookAt, shotTarget, framing)
      }
      if (frame >= 20 && frame < SHOT_FRAME) {
        const energy = Math.min(1, (frame - 20) / (SHOT_FRAME - 20))
        const size = 0.055 + 0.59 * energy ** 1.25
        Transform.getMutable(chargeOrb).scale = Vector3.create(size, size, size)
        Material.setPbrMaterial(chargeOrb, {
          albedoColor: Color4.White(), emissiveColor: white,
          emissiveIntensity: 3 + 33 * energy ** 1.6, metallic: 0, roughness: 1, castShadows: false
        })
        if (!MeshRenderer.has(chargeOrb)) MeshRenderer.setSphere(chargeOrb)
        const pulse = 0.67 + 0.33 * Math.sin(frame * 0.67) ** 2
        const glowSize = (0.22 + 0.62 * energy) * pulse
        Transform.getMutable(wristGlow).scale = Vector3.create(glowSize, glowSize, glowSize)
        Material.setPbrMaterial(wristGlow, { ...shockwaveMaterial, emissiveIntensity: 1.5 + energy * 3,
          albedoColor: Color4.create(0.93, 0.97, 1, pulse * energy) })
        if (!MeshRenderer.has(wristGlow)) MeshRenderer.setPlane(wristGlow)
      } else {
        if (MeshRenderer.has(wristGlow)) MeshRenderer.deleteFrom(wristGlow)
        if (MeshRenderer.has(chargeOrb)) MeshRenderer.deleteFrom(chargeOrb)
      }
      cameraTransform.rotation = Quaternion.lookRotation(Vector3.subtract(lookAt, cameraTransform.position))
      // Follow the visible side of the avatar as the orbital camera changes angle.
      const chest = at(0, 0, height + 1.25)
      const towardsCamera = Vector3.normalize(Vector3.subtract(cameraTransform.position, chest))
      Transform.getMutable(fill).position = Vector3.add(chest,
        Vector3.add(Vector3.scale(towardsCamera, 2.1), Vector3.create(0, 0.65, 0)))
      const fillStrength = smooth((height - 0.45) / 2.4)
      const light = LightSource.getMutable(fill)
      light.active = fillStrength > 0
      light.intensity = 3600 * fillStrength
      if (useCamera && MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity !== camera) {
        MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: camera })
        if (!ownsCamera) console.log('[Riposte] Caméra orbitale activée')
        ownsCamera = true
      }
      if (frame >= SHOT_FRAME && frame < SHOT_FRAME + 13) {
        const intensity = 1 - smooth((frame - SHOT_FRAME - 6) / 7)
        const laserDirection = Vector3.add(Vector3.scale(forward, Math.SQRT1_2), Vector3.create(0, -Math.SQRT1_2, 0))
        // Bracelet position sampled at full extension.
        const muzzle = at(0.54, 0.17, height + 0.94)
        const groundDistance = (muzzle.y - origin.y) / Math.SQRT1_2
        const length = groundDistance * Math.max(0.08, smooth((frame - SHOT_FRAME + 1) / 4))
        drawBeam(muzzle, laserDirection, length, intensity)
      } else {
        clearBeam()
      }
    },
    stop() {
      if (!shot) return
      const returnCamera = shot.light?.returnCamera
      shot = undefined
      clearBeam()
      clearShockwaves()
      MeshRenderer.deleteFrom(wristGlow)
      MeshRenderer.deleteFrom(chargeOrb)
      ParticleSystem.getMutable(dust).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      ParticleSystem.getMutable(landingDust).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      ParticleSystem.getMutable(castTrail).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      LightSource.getMutable(fill).active = false
      if (ownsCamera && MainCamera.getOrNull(engine.CameraEntity)?.virtualCameraEntity === camera) {
        MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: returnCamera?.() })
      }
      ownsCamera = false
    }
  }
}
