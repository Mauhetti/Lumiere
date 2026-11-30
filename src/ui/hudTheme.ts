import { Color4 } from '@dcl/sdk/math'

export const hudTitle = { font: 'serif', fontSrc: 'assets/Fonts/Cinzel.ttf' } as const
export const hudText = { font: 'sans-serif', fontSrc: 'assets/Fonts/BarlowSemiCondensed-Medium.ttf' } as const
export const hudSilver = Color4.create(0.95, 0.92, 0.86, 1)
export const hudEmber = Color4.create(1, 0.63, 0.39, 1)
export const basaltGauge = {
  amber: Color4.create(183 / 255, 134 / 255, 53 / 255, 1),
  jade: Color4.create(71 / 255, 138 / 255, 92 / 255, 1),
  ember: Color4.create(173 / 255, 57 / 255, 49 / 255, 1),
  track: Color4.create(33 / 255, 25 / 255, 24 / 255, 1)
}
export const hudFrame = (material: 'basalt' | 'silver') => ({
  textureMode: 'nine-slices' as const,
  textureSlices: material === 'basalt'
    ? { left: 0.075, right: 0.075, top: 0.15, bottom: 0.15 }
    : { left: 0.095, right: 0.095, top: 0.12, bottom: 0.12 },
  texture: {
    src: material === 'basalt' ? 'assets/Images/hud-basalte-grave.png' : 'assets/Images/hud-argent-patine.png',
    filterMode: 'bi-linear' as const
  }
})

export const HUD_OUTLINE_WIDTH = 20

export function hudSilverOutline(color: Color4) {
  const frame = hudFrame('silver')
  const { left, right, top, bottom } = frame.textureSlices
  // The outline PNG is the same silhouette with 20 source pixels added on every side.
  const slice = (fraction: number, size: number) =>
    (fraction * size + HUD_OUTLINE_WIDTH) / (size + 2 * HUD_OUTLINE_WIDTH)
  return {
    ...frame,
    color,
    texture: { ...frame.texture, src: 'assets/Images/hud-argent-patine-outline.png' },
    textureSlices: {
      left: slice(left, 540), right: slice(right, 540),
      top: slice(top, 124), bottom: slice(bottom, 124)
    }
  }
}
