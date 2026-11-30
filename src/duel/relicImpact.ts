import {
  Billboard, engine, LightSource, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem,
  PBParticleSystem_BlendMode, PBParticleSystem_PlaybackState, PBParticleSystem_SimulationSpace, Transform
} from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'

const texture = Material.Texture.Common({ src: 'assets/Images/light-shockwave.png' })
const duration = 0.55

export function createRelicImpact() {
  const bursts = Array.from({ length: 3 }, () => ({
    age: Infinity, power: 0, scale: 1, core: engine.addEntity(), sparks: engine.addEntity(),
    rings: [engine.addEntity(), engine.addEntity()].map((ring) => {
      Transform.create(ring)
      Billboard.create(ring)
      return ring
    })
  }))
  for (const burst of bursts) {
    Transform.create(burst.core)
    Transform.create(burst.sparks)
    LightSource.create(burst.core, {
      type: LightSource.Type.Point({}), active: false, shadow: false, range: 10,
      color: Color3.create(0.86, 0.94, 1), intensity: 0
    })
    ParticleSystem.create(burst.sparks, {
      texture: { src: 'assets/Images/relic-impact-star.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ADD,
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      playbackState: PBParticleSystem_PlaybackState.PS_STOPPED, billboard: true, loop: false,
      rate: 0, maxParticles: 66, lifetime: 0.72, gravity: 0.65,
      shape: ParticleSystem.Shape.Sphere({ radius: 0.4 }),
      initialVelocitySpeed: { start: 3.8, end: 9.5 }, initialSize: { start: 0.2, end: 0.48 },
      sizeOverTime: { start: 1, end: 0.25 },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.9, 0.95, 1, 0) }
    })
  }
  let next = 0

  function clear(burst: typeof bursts[number]) {
    burst.age = Infinity
    MeshRenderer.deleteFrom(burst.core)
    LightSource.getMutable(burst.core).active = false
    ParticleSystem.getMutable(burst.sparks).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
    for (const ring of burst.rings) MeshRenderer.deleteFrom(ring)
  }

  return {
    trigger(position: Vector3, damage: number, scale = 1) {
      const burst = bursts[next]
      next = (next + 1) % bursts.length
      clear(burst)
      burst.age = 0
      burst.power = Math.sqrt(Math.min(25, damage) / 25)
      burst.scale = scale
      Transform.getMutable(burst.core).position = position
      if (scale > 1) {
        Transform.getMutable(burst.sparks).position = position
        const sparks = ParticleSystem.getMutable(burst.sparks)
        sparks.bursts = { values: [{ time: 0.08, count: Math.round(24 + 36 * burst.power), cycles: 1 }] }
        sparks.playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
      for (const ring of burst.rings) Transform.getMutable(ring).position = position
    },
    update(dt: number) {
      for (const burst of bursts) {
        if (burst.age === Infinity) continue
        burst.age += dt
        if (burst.age >= 0.82) {
          clear(burst)
          continue
        }
        const explosive = burst.scale > 1
        const flash = Math.max(0, Math.min(1, 1 - (burst.age - 0.085) / 0.28))
        const light = LightSource.getMutable(burst.core)
        light.active = explosive && flash > 0
        if (light.active) light.intensity = (7200 + 12500 * burst.power) * flash ** 2
        if (flash > 0) {
          const expansion = 1 - Math.max(0, 1 - burst.age / 0.18) ** 3
          const size = explosive
            ? burst.scale * (1.45 + burst.power * 1.55) * (0.65 + 0.35 * expansion)
            : (0.65 + burst.power * 0.9) * flash
          Transform.getMutable(burst.core).scale = Vector3.create(size, size, size)
          Material.setPbrMaterial(burst.core, {
            albedoColor: Color4.create(1, 0.98, 0.95, flash), emissiveColor: Color3.White(),
            emissiveIntensity: (explosive ? 12 + 18 * burst.power : 4) * flash, castShadows: false,
            transparencyMode: flash >= 0.99 ? MaterialTransparencyMode.MTM_OPAQUE : MaterialTransparencyMode.MTM_ALPHA_BLEND
          })
          if (!MeshRenderer.has(burst.core)) MeshRenderer.setSphere(burst.core)
        } else MeshRenderer.deleteFrom(burst.core)
        for (const [index, ring] of burst.rings.entries()) {
          const t = (burst.age - index * 0.07) / duration
          if (t < 0 || t >= 1) {
            MeshRenderer.deleteFrom(ring)
            continue
          }
          const fade = (1 - t) ** 1.15
          const size = burst.scale * (0.85 + burst.power * 3.9) *
            (0.34 + 0.66 * (1 - (1 - t) ** 3)) * (1 - index * 0.22)
          Transform.getMutable(ring).scale = Vector3.create(size, size, 1)
          Material.setPbrMaterial(ring, {
            texture, emissiveColor: Color3.White(),
            emissiveIntensity: 0,
            albedoColor: Color4.create(1, 0.98, 0.9, fade * (0.64 + 0.33 * burst.power)),
            transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false, roughness: 1
          })
          if (!MeshRenderer.has(ring)) MeshRenderer.setPlane(ring)
        }
      }
    },
    reset() { bursts.forEach(clear) }
  }
}
