export const HUD_CONFIRM_SECONDS = 0.15
export const QTE_RESULT_SECONDS = 1

export function hudFlash(age: number, duration = HUD_CONFIRM_SECONDS) {
  return age >= 0 && age < duration ? 0.8 * Math.sin(Math.PI * 3 * age / duration) ** 2 : 0
}

export function createHudReveal() {
  let elapsed = 0
  let wasVisible = false

  return {
    update(dt: number, visible: boolean) {
      elapsed = visible && wasVisible ? elapsed + dt : 0
      wasVisible = visible
    },
    opacity() {
      return wasVisible ? hudFlash(elapsed) : 0
    }
  }
}
