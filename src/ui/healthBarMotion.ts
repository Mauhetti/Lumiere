const FALL_SECONDS = 0.45
const TRACE_SECONDS = 2
const FADE_SECONDS = 0.26
const RISE_SECONDS = 0.61

type Health = Readonly<{ current: number; max: number }>

export function createHealthBarMotion(health: Health) {
  const ratio = () => health.max > 0 ? Math.max(0, Math.min(1, health.current / health.max)) : 0
  const state = { fill: ratio(), trace: ratio(), traceOpacity: 0 }
  let target = state.fill
  let from = target
  let age = Infinity
  let rising = false
  let max = health.max

  return {
    state,
    update(dt: number, visible: boolean) {
      const next = ratio()
      if (!visible || max !== health.max) {
        max = health.max
        target = from = state.fill = state.trace = next
        age = Infinity
        state.traceOpacity = 0
        return
      }
      if (next !== target) {
        rising = next > target
        state.trace = rising ? next : state.traceOpacity > 0 ? Math.max(state.trace, state.fill) : state.fill
        if (rising) state.traceOpacity = 0
        from = state.fill
        target = next
        age = 0
      }
      if (age === Infinity) return

      age += dt
      const t = Math.min(1, age / (rising ? RISE_SECONDS : FALL_SECONDS))
      state.fill = from + (target - from) * (t * t * (3 - 2 * t))
      if (rising) {
        if (t === 1) age = Infinity
        return
      }
      state.traceOpacity = 1 - Math.max(0, Math.min(1, (age - FALL_SECONDS - TRACE_SECONDS) / FADE_SECONDS))
      if (state.traceOpacity === 0) age = Infinity
    }
  }
}

export type HealthBarMotion = ReturnType<typeof createHealthBarMotion>['state']
