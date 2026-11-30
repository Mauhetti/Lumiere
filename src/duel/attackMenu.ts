import {
  Billboard, ColliderLayer, engine, InputAction, Material, MaterialTransparencyMode, MeshCollider, MeshRenderer,
  pointerEventsSystem, TextAlignMode, TextShape, Transform
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'
import type { ComboKey } from './rules'

const silver = Color4.create(0.95, 0.92, 0.86, 1)
const cardSize = Vector3.create(0.98, 0.245, 0.04)
const menuX = -0.21
const menuDepth = 2.65

export function createDuelAttackMenu(select: (key: ComboKey) => void) {
  const choices = ([
    { key: 'E', name: 'Light Jump' },
    { key: 'F', name: 'Light Beam' }
  ] as const).map(({ key, name }) => {
    const plate = engine.addEntity()
    const highlight = engine.addEntity()
    const label = engine.addEntity()
    const keyFrame = engine.addEntity()
    const keyLabel = engine.addEntity()
    Transform.create(plate, { scale: cardSize })
    Transform.create(highlight, { scale: Vector3.create(cardSize.x * 580 / 540, cardSize.y * 164 / 124, 0.04) })
    Transform.create(label)
    Transform.create(keyFrame, { scale: Vector3.create(0.122, 0.122, 1) })
    Transform.create(keyLabel)
    Billboard.create(label)
    Billboard.create(keyLabel)
    const outline = Material.Texture.Common({ src: 'assets/Images/hud-key-outline.png' })
    Material.setPbrMaterial(keyFrame, {
      texture: outline, emissiveTexture: outline, emissiveColor: Color3.White(), emissiveIntensity: 1.5,
      albedoColor: Color4.White(), transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
      alphaTest: 0.45, castShadows: false
    })
    const texture = Material.Texture.Common({ src: 'assets/Images/hud-argent-patine.png' })
    const highlightTexture = Material.Texture.Common({ src: 'assets/Images/hud-argent-patine-outline.png' })
    Material.setPbrMaterial(highlight, {
      texture: highlightTexture, emissiveTexture: highlightTexture, emissiveColor: Color3.White(), emissiveIntensity: 0.5,
      albedoColor: Color4.White(), transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false
    })
    Material.setPbrMaterial(plate, {
      texture, emissiveTexture: texture, emissiveColor: Color3.White(), emissiveIntensity: 0.8,
      albedoColor: Color4.create(0.24, 0.24, 0.24, 1),
      metallic: 0, roughness: 1, castShadows: false,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST, alphaTest: 0.45
    })
    return { plate, highlight, label, keyFrame, keyLabel, key, name }
  })
  let showing = false

  return {
    show(camera: Entity) {
      if (showing) return
      showing = true
      const { position, rotation } = Transform.get(camera)
      const at = (x: number, y: number, z: number) =>
        Vector3.add(position, Vector3.rotate(Vector3.create(x, y, z), rotation))
      for (const [index, { plate, highlight, label, keyFrame, keyLabel, key, name }] of choices.entries()) {
        const y = -0.40 - 0.28 * index
        const pose = Transform.getMutable(plate)
        pose.position = at(menuX, y, menuDepth)
        pose.rotation = rotation
        const outlinePose = Transform.getMutable(highlight)
        outlinePose.position = at(menuX, y, menuDepth - 0.01)
        outlinePose.rotation = rotation
        Transform.getMutable(label).position = at(menuX + 0.075, y + 0.012, menuDepth - 0.025)
        const keyPose = Transform.getMutable(keyFrame)
        keyPose.position = at(menuX - 0.32, y + 0.012, menuDepth - 0.065)
        keyPose.rotation = rotation
        Transform.getMutable(keyLabel).position = at(menuX - 0.32, y + 0.012, menuDepth - 0.085)
        MeshRenderer.setPlane(plate)
        MeshRenderer.setPlane(keyFrame)
        MeshCollider.setBox(plate, ColliderLayer.CL_POINTER)
        TextShape.createOrReplace(label, {
          text: name, textColor: silver, fontSize: 0.83,
          textAlign: TextAlignMode.TAM_MIDDLE_CENTER
        })
        TextShape.createOrReplace(keyLabel, {
          text: key, textColor: Color4.White(), fontSize: 0.63, textAlign: TextAlignMode.TAM_MIDDLE_CENTER
        })
        pointerEventsSystem.onPointerDown({
          entity: plate,
          opts: { button: InputAction.IA_POINTER, hoverText: name, maxDistance: 6 }
        }, () => select(key))
      }
    },
    confirm(key: ComboKey, opacity: number) {
      const choice = choices.find(choice => choice.key === key)
      if (!showing || !choice) return
      if (opacity > 0.4) MeshRenderer.setPlane(choice.highlight)
      else MeshRenderer.deleteFrom(choice.highlight)
    },
    hide() {
      if (!showing) return
      showing = false
      for (const { plate, highlight, label, keyFrame, keyLabel } of choices) {
        pointerEventsSystem.removeOnPointerDown(plate)
        MeshCollider.deleteFrom(plate)
        MeshRenderer.deleteFrom(plate)
        MeshRenderer.deleteFrom(highlight)
        TextShape.deleteFrom(label)
        TextShape.deleteFrom(keyLabel)
        MeshRenderer.deleteFrom(keyFrame)
      }
    }
  }
}
