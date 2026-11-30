import { Animator, engine, ParticleSystem, PBParticleSystem_PlaybackState } from '@dcl/sdk/ecs'

let frozen = false
export const isCounterFreezeActive = () => frozen

export function freezeCounterScene() {
  const animations = [...engine.getEntitiesWith(Animator)].flatMap(([entity, animator]) =>
    animator.states.filter(state => state.playing && state.speed !== 0).map(({ clip, speed }) => ({ entity, clip, speed }))
  )
  for (const { entity, clip } of animations) {
    const state = Animator.getClip(entity, clip)
    state.shouldReset = false
    state.speed = 0
  }
  const emitters = [...engine.getEntitiesWith(ParticleSystem)].filter(([, state]) =>
    state.active !== false && (state.playbackState === undefined ||
      state.playbackState === PBParticleSystem_PlaybackState.PS_PLAYING))
  for (const [entity] of emitters) {
    ParticleSystem.getMutable(entity).playbackState = PBParticleSystem_PlaybackState.PS_PAUSED
  }
  frozen = true
  return () => {
    if (!frozen) return
    frozen = false
    for (const { entity, clip, speed } of animations) {
      const state = Animator.getClipOrNull(entity, clip)
      if (state?.playing && state.speed === 0) state.speed = speed
    }
    for (const [entity] of emitters) {
      const state = ParticleSystem.getMutableOrNull(entity)
      if (state?.playbackState === PBParticleSystem_PlaybackState.PS_PAUSED) {
        state.playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
    }
  }
}
