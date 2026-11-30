export const ringTexture = { src: 'assets/Images/duel-timing-ring.png', filterMode: 'bi-linear' } as const
export const ringUvs = Array.from({ length: 242 }, (_, index) => {
  const left = (index % 16) / 16
  const top = 1 - Math.floor(index / 16) / 16
  const right = left + 1 / 16
  const bottom = top - 1 / 16
  return [left, bottom, left, top, right, top, right, bottom]
})
