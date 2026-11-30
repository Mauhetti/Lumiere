import { Animator, Billboard, engine, GltfContainer, GltfNodeModifiers, LightSource, Material, MaterialTransparencyMode,
  MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

export type LumiereForm = 'hidden' | 'dual' | 'wave' | 'particle'
export const LUMIERE_LIGHT = { range: 7, intensity: 9000 }

export function createLumiereVisual(parent: Entity, entrance = false, lightMultiplier = 1) {
  const core = engine.addEntity()
  const label = engine.addEntity()
  const light = engine.addEntity()
  Transform.create(light, { parent })
  LightSource.create(light, { type: LightSource.Type.Point({}), color: Color3.White(),
    ...LUMIERE_LIGHT, intensity: LUMIERE_LIGHT.intensity * lightMultiplier, active: false, shadow: false })
  Transform.create(core, { parent })
  Transform.create(label, { parent, scale: Vector3.create(0.76, 0.19, 1) })
  Billboard.create(label)
  MeshRenderer.setPlane(label)
  const nameplate = Material.Texture.Common({ src: 'assets/Images/lumiere-nameplate.png' })
  Material.setPbrMaterial(label, { texture: nameplate, emissiveTexture: nameplate, emissiveColor: Color3.White(),
    emissiveIntensity: 1, albedoColor: Color4.create(0.1, 0.1, 0.1, 1), metallic: 0, roughness: 1,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false })
  MeshRenderer.setSphere(core)
  Material.setPbrMaterial(core, { albedoColor: Color4.create(0.15, 0.15, 0.15, 1), emissiveColor: Color3.White(),
    emissiveIntensity: 1, roughness: 1, castShadows: false })

  function ribbon(name: 'Veil' | 'Wave') {
    const entity = engine.addEntity()
    Transform.create(entity, { parent })
    GltfContainer.create(entity, { src: `assets/Models/LightEquipment/Lumiere${name}.glb`,
      visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    GltfNodeModifiers.create(entity, { modifiers: [{ path: '', castShadows: false }] })
    Animator.create(entity, { states: [{ clip: 'Undulate', playing: true, loop: true, speed: 1 }] })
    return entity
  }
  const veil = ribbon('Veil')
  const wave = ribbon('Wave')
  const parts = [core, veil, wave, label]
  let age = 0
  let point = 0
  let curtain = 0
  let ripple = 0
  for (const entity of parts) VisibilityComponent.create(entity, { visible: false })
  const show = (entity: Entity, visible: boolean) => {
    if (VisibilityComponent.get(entity).visible !== visible) VisibilityComponent.getMutable(entity).visible = visible
  }
  function lightActive(active: boolean) {
    if (LightSource.get(light).active !== active) LightSource.getMutable(light).active = active
  }
  return {
    soundOffset: () => LightSource.get(light).active ? Transform.get(light).position : undefined,
    hide() {
      lightActive(false)
      point = curtain = ripple = 0
      for (const entity of parts) show(entity, false)
    },
    update(dt: number, form: LumiereForm, speaking = false) {
      lightActive(form !== 'hidden')
      if (form === 'hidden' && Math.max(point, curtain, ripple) < 0.015) {
        for (const entity of parts) show(entity, false)
        return
      }
      age += Math.min(dt, 0.1)
      const blend = -Math.expm1(-(entrance ? 65 : 6.5) * dt)
      point += ((form === 'particle' || form === 'dual' ? 1 : 0) - point) * blend
      curtain += ((form === 'dual' ? 1 : 0) - curtain) * blend
      ripple += ((form === 'wave' ? 1 : 0) - ripple) * blend
      const orbit = 0.62 * age + 0.16 * Math.sin(age * 0.42)
      const pose = Transform.getMutable(core)
      pose.position = Vector3.create(0.25 * curtain * Math.cos(orbit) + (1 - curtain) * 0.022 * Math.sin(age * 0.45),
        (entrance ? 1.3 / 0.99 : 0.34 * curtain) + 0.00215 * curtain * Math.sin(2 * orbit + 0.4),
        0.25 * curtain * Math.sin(orbit) + 0.042 * curtain * Math.sin(3 * orbit))
      const coreSize = Math.max(0.001, point * (entrance ? 0.48 : form === 'dual' ? 0.08 : 0.16))
      pose.scale = Vector3.create(coreSize, coreSize, coreSize)
      const veilPose = Transform.getMutable(veil)
      veilPose.scale = Vector3.create(curtain, curtain, curtain)
      veilPose.rotation = Quaternion.fromEulerDegrees(0.6 * Math.sin(age * 0.9), 16 * Math.sin(age * 0.82),
        (speaking ? 1.1 : 0.5) * Math.sin(age * 1.5))
      const wavePose = Transform.getMutable(wave)
      wavePose.scale = Vector3.create(ripple, 0.70 * ripple, ripple)
      wavePose.position.y = entrance ? 1.3 * ripple - 0.3 / 0.99 : 0
      wavePose.rotation = entrance
        ? Quaternion.multiply(Quaternion.fromEulerDegrees(0, 6 * Math.sin(age * 0.41), 0),
          Quaternion.fromEulerDegrees(0, 0, 90))
        : Quaternion.fromEulerDegrees(0, 6 * Math.sin(age * 0.41), 0.2 * Math.sin(age * 0.57))
      if (form !== 'hidden') {
        Transform.getMutable(light).position = form === 'wave' ? wavePose.position : pose.position
      }
      Transform.getMutable(label).position.y = entrance ? Math.max(1.84, wavePose.position.y + 1.3 * ripple + 0.29)
        : 0.55 + 0.4 * curtain + 0.26 * ripple
      show(core, point > 0.015)
      show(veil, curtain > 0.015)
      show(wave, ripple > 0.015)
      show(label, form !== 'hidden')
    }
  }
}
