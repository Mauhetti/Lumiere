import {
  Animator, engine, GltfContainer, GltfNodeModifiers, Transform
} from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'

const MODELS = 'assets/Models/Caldeira_fendue_32x32'

export function setupCalderaLavaFlow(caldera: Entity) {
  const curtain = engine.addEntity()
  Transform.create(curtain, { parent: caldera })
  GltfContainer.create(curtain, {
    src: `${MODELS}/Caldeira_LavaCurtains.glb`, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0
  })

  GltfNodeModifiers.create(curtain, { modifiers: [{ path: '', castShadows: false }] })
  // UV phases share one embedded material and advance together in the GLB clip.
  Animator.create(curtain, {
    states: [{ clip: 'Lave_Ecoulement', playing: true, loop: true, speed: 1, weight: 1 }]
  })

  // Reuse the fractured basalt from the entrance so the falls emerge from the same rock.
  const crests = [
    { position: Vector3.create(0.77, 59, -38.22), width: 12.5, side: false },
    { position: Vector3.create(-20.1, 28, -21.7), width: 2.45, side: true },
    { position: Vector3.create(18.07, 28, -21.15), width: 2.55, side: true },
    { position: Vector3.create(0, 24.15, 0.64), width: 2.65, side: false }
  ]
  for (const { position, width, side } of crests) {
    const count = width > 5 ? 6 : 3
    for (let i = 0; i < count; i++) {
      const fraction = i / (count - 1)
      const across = (fraction - 0.5) * width
      const height = Math.sin(i * 2.8) * 0.35
      const rock = engine.addEntity()
      Transform.create(rock, {
        parent: caldera,
        position: Vector3.add(position, side
          ? Vector3.create(Math.sign(position.x) * 0.32, height, across)
          : Vector3.create(across, height, position.z < 0 ? -0.44 : 0.39)),
        rotation: Quaternion.fromEulerDegrees(i * 9, i * 43, -9 + i * 7),
        scale: Vector3.create(side ? 1.45 : width / count * 1.5, width > 5 ? 2.1 : 1.1, side ? 1.4 : 1.65)
      })
      GltfContainer.create(rock, {
        src: `${MODELS}/Caldeira_Eboulis.glb`, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0
      })
    }
  }
}

