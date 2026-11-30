import { PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace } from '@dcl/sdk/ecs'

export const flameSprite = {
  texture: { src: 'assets/Images/dragon-flame-sheet.png' },
  spriteSheet: { tilesX: 4, tilesY: 3, framesPerSecond: 28 },
  blendMode: PBParticleSystem_BlendMode.PSB_ADD,
  simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD
}
