import { AudioSource, engine, Transform } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import type { ArenaIntro } from '../arenaIntro'
import type { Duel } from '../duel/duel'
import type { PlayerCombatEquipment } from '../player/playerCombatEquipment'
import { sceneToArena } from './arenaSpace'
import { LUMIERE_EXIT } from './lumiere'

const clips = {
  intro: 'assets/Audio/music-volcano-intro.mp3',
  initialFight: 'assets/Audio/music-initial-fight-loop.ogg',
  duel: 'assets/Audio/music-duel.mp3',
  escape: 'assets/Audio/music-volcano-escape.mp3'
}
type Track = keyof typeof clips
const MUSIC_VOLUME = 0.48

export function setupSoundtrack(caldera: Entity, intro: ArenaIntro, duel: Duel, equipment: PlayerCombatEquipment) {
  const players = (Object.keys(clips) as Track[]).map(track => {
    const entity = engine.addEntity()
    Transform.create(entity)
    AudioSource.create(entity, { audioClipUrl: clips[track], global: true, loop: true, playing: false, volume: 0 })
    return { track, entity, volume: 0, playing: false }
  })
  let previousTrack: Track | undefined
  let fadeSeconds = 0.65
  let duelIntroAge = 0

  engine.addSystem(dt => {
    const phase = duel.hud.phase
    const stage = duel.escape.hud.stage
    const pickup = equipment.isPickingUpRelics() || equipment.collected() === 2
    let track: Track | undefined
    let volume = MUSIC_VOLUME

    if (phase === 'escape' || phase === 'finale') {
      if (stage === 'idle') {
        track = duel.isFinaleTakeoffPlaying() ? 'intro' : undefined
      } else if (stage === 'exit') {
        const avatar = Transform.getOrNull(engine.PlayerEntity)
        const z = avatar ? sceneToArena(caldera, avatar.position).z : 0
        const end = LUMIERE_EXIT.z - 2
        const progress = Math.max(0, Math.min(1, (z - (end - 10)) / 10))
        track = 'escape'
        volume *= 1 - progress * progress * (3 - 2 * progress)
      } else if (stage !== 'thanks' && stage !== 'return' && stage !== 'farewell' && stage !== 'done') {
        track = 'escape'
      }
      if (duel.isFinaleBreathPlaying()) track = 'escape'
    } else if (phase === 'entry') {
      if (duel.hasStartedArenaReveal()) track = 'duel'
    } else if (phase !== 'waiting' && phase !== 'defeat' && phase !== 'finished') {
      track = 'duel'
    } else if (phase === 'waiting') {
      if (intro.isDragonIntroPlaying()) track = 'intro'
      else if (intro.hasFinished() && !pickup) track = 'initialFight'
    }

    const cut = track === undefined && (phase === 'waiting' || stage === 'thanks' ||
      stage === 'return' || stage === 'farewell' || stage === 'done')
    if (track !== previousTrack) {
      fadeSeconds = track === 'escape' ? 0.28 : 0.65
      if (track === 'duel') duelIntroAge = 0
      previousTrack = track
    }
    if (track === 'duel') {
      const progress = Math.min(1, duelIntroAge / 1.5)
      volume *= progress * progress * (3 - 2 * progress)
      duelIntroAge += Math.min(0.1, dt)
    }
    const step = MUSIC_VOLUME * Math.min(0.1, dt) / fadeSeconds
    for (const source of players) {
      const selected = source.track === track
      const target = selected ? volume : 0
      const next = cut ? 0 : source.volume + Math.max(-step, Math.min(step, target - source.volume))
      const playing = selected || next > 0
      if (playing === source.playing && next === source.volume) continue
      const audio = AudioSource.getMutable(source.entity)
      audio.playing = source.playing = playing
      audio.volume = source.volume = next
    }
  })
}
