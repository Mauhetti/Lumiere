import { Animator, Billboard, engine, ParticleSystem, PBParticleSystem_BlendMode,
  PBParticleSystem_PlaybackState, TextShape, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER_Z, ARENA_RADIUS, arenaToScene } from '../arena/arenaSpace'
import { REST_PIVOT } from '../dragon/dragonAim'
import { createDragonBreathVfx } from '../dragon/dragonBreathVfx'
import type { DragonMove } from './rules'
import { attackContactAt, attackReleaseAt, BREATH_TRAVEL_TIME } from './attackTiming'
import { duelBreathMouthFrames, duelNostrilFrames } from './breathMouthFrames'

export const DUEL_PLAYER = Vector3.create(0, 4.35, -25)
// The feet sit about 2.06 m below the Base bone used as the transform pivot.
// The sideways entry needs clearance at the rim for the outer paws.
const DUEL_RIM_CLEARANCE = 3.5
export const DRAGON_GROUND = Vector3.create(0, 4.29 + 2.06, ARENA_CENTER_Z + ARENA_RADIUS - DUEL_RIM_CLEARANCE)
const DUEL_IDLE_CLIP = 'Dragon_Duel_Regard'
const DUEL_WALK_CLIP = 'Dragon_Duel_Entree_Marche'
export const DUEL_WALK_DURATION = 5.2
const OPEN_EYES_CLIP = 'Dragon_Duel_Garde_Ouverte'
const DUEL_DIALOGUE_CLIP = 'Dragon_Duel_Dialogue'
const DEFEAT_CLIP = 'Dragon_Duel_Defaite'
const DEPARTURE_CLIP = 'Dragon_Duel_Envol_Final'
const HIT_CLIP = 'Dragon_Idle_Touche'
const HEAVY_HIT_CLIP = 'Dragon_Duel_Touche_Ferme_Yeux'
const BITE_CLIP = 'Dragon_Morsure_Duel'
const BLOCKED_BITE_CLIP = 'Dragon_Duel_Morsure_Bloquee'
const CHARGED_DUEL_CLIP = 'Dragon_Duel_Souffle_Charge'
const VOLLEY_DUEL_CLIP = 'Dragon_Duel_Souffle_Rafale'
const MOVE_CLIPS = { charged: CHARGED_DUEL_CLIP, volley: VOLLEY_DUEL_CLIP, bite: BITE_CLIP }
const PREPARATION = { charged: 'Dragon_Duel_Preparation_Charge', volley: 'Dragon_Duel_Preparation_Rafale',
  bite: 'Dragon_Duel_Preparation_Morsure' }
const TELL_TIME = 0.52
export const DUEL_TELL_TIME = TELL_TIME
export const ATTACK_END = 2.2
export const BITE_RECOVERY_AT = 1.42
export const BITE_RECOVERY_END = BITE_RECOVERY_AT + (ATTACK_END - BITE_RECOVERY_AT) * 2
const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t) }

export function createDuelDragon(caldera: Entity, entity: Entity) {
  Animator.getMutable(entity).states.push(...[BITE_CLIP, BLOCKED_BITE_CLIP, CHARGED_DUEL_CLIP, VOLLEY_DUEL_CLIP,
    DUEL_IDLE_CLIP, OPEN_EYES_CLIP, DUEL_DIALOGUE_CLIP, DUEL_WALK_CLIP, DEFEAT_CLIP, DEPARTURE_CLIP, HEAVY_HIT_CLIP].map((clip) => ({
    clip, playing: false, loop: clip === DUEL_IDLE_CLIP || clip === OPEN_EYES_CLIP, speed: 1, weight: 1, shouldReset: false
  })))
  Animator.getMutable(entity).states.push(...Object.values(PREPARATION).map((clip) => ({
    clip, playing: false, loop: true, speed: 1, weight: 0, shouldReset: false
  })))
  const jets = Array.from({ length: 3 }, () => createDragonBreathVfx(true, 0.65, 0.73, true, true))
  const chargedJets = [0.75, 0.85, 0.9].map((density, index) => createDragonBreathVfx(true, density, 0.73, true, index === 0))
  const muzzleFlame = createDragonBreathVfx(true, 0.38, 0.43, true)
  function createFinaleDust(x: number, z: number, width: number, force: number, count: number) {
    const emitter = engine.addEntity()
    Transform.create(emitter, { parent: caldera,
      position: Vector3.create(DRAGON_GROUND.x + x, 4.42, DRAGON_GROUND.z + z) })
    ParticleSystem.create(emitter, {
      texture: { src: 'assets/Images/caldera-smoke-wisp.png' },
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      playbackState: PBParticleSystem_PlaybackState.PS_STOPPED,
      rate: 0, maxParticles: 96, loop: false, lifetime: 2.4, billboard: true,
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(width, 0.16, 4.5) }),
      initialVelocitySpeed: { start: 1.1, end: 4.2 },
      additionalForce: Vector3.create(force, 0.5, -0.55), gravity: -0.07,
      initialSize: { start: 1, end: 2.4 }, sizeOverTime: { start: 0.72, end: 2.1 },
      initialColor: { start: Color4.create(0.42, 0.37, 0.33, 0.72), end: Color4.create(0.66, 0.57, 0.49, 0.94) },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.75, 0.69, 0.64, 0) },
      bursts: { values: [{ time: 0, count, cycles: 1 }, { time: 0.19, count: 26, cycles: 1 }] }
    })
    return emitter
  }
  const departureDust = [-1, 1].map(side => createFinaleDust(side * 1.8, -0.75, 3.8, side * 1.8, 68))
  const collapseDust = [
    createFinaleDust(-3.3, -0.9, 3.6, -2.3, 60),
    createFinaleDust(3.3, -0.9, 3.6, 2.3, 60),
    createFinaleDust(0, -2.75, 2.35, 0, 43)
  ]
  const nostrils = [-1, 1].map(() => {
    const emitter = engine.addEntity()
    Transform.create(emitter)
    ParticleSystem.create(emitter, {
      texture: { src: 'assets/Images/caldera-smoke.png' }, blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      active: false, loop: true, billboard: true, rate: 20, maxParticles: 28, lifetime: 0.85,
      shape: ParticleSystem.Shape.Cone({ radius: 0.09, angle: 20 }),
      initialVelocitySpeed: { start: 0.65, end: 1.45 },
      initialSize: { start: 0.23, end: 0.43 }, gravity: -0.55,
      initialColor: { start: Color4.create(0.67, 0.62, 0.58, 0.8), end: Color4.create(0.49, 0.45, 0.42, 0.56) },
      sizeOverTime: { start: 1, end: 2 },
      colorOverTime: { start: Color4.White(), end: Color4.create(0.75, 0.7, 0.67, 0) }
    })
    return emitter
  })
  const damageTexts = Array.from({ length: 4 }, () => {
    const entity = engine.addEntity()
    const minus = engine.addEntity()
    const suffix = engine.addEntity()
    Transform.create(entity)
    Transform.create(minus)
    Transform.create(suffix)
    Billboard.create(entity)
    Billboard.create(minus)
    Billboard.create(suffix)
    return { entity, minus, suffix, age: 0, digits: 1 }
  })
  function clearDamageText(text: typeof damageTexts[number]) {
    for (const part of [text.entity, text.minus, text.suffix]) TextShape.deleteFrom(part)
  }
  let nextText = 0
  let clip = ''
  let blend: { from: string; elapsed: number; duration: number } | undefined
  let finaleBreathing = 0
  let preparation: DragonMove | undefined
  let nostrilSmokeActive = false
  let hitAge = Infinity
  let hitPower = 0
  let hitSide = 1

  function sampleEmitter(samples: readonly (readonly [number, number, number])[], seconds: number) {
    const frame = Math.max(0, Math.min(samples.length - 1, seconds * 30))
    const [ax, ay, az] = samples[Math.floor(frame)]
    const [bx, by, bz] = samples[Math.ceil(frame)]
    const mouth = Vector3.lerp(Vector3.create(ax, ay, az), Vector3.create(bx, by, bz), frame % 1)
    const pose = Transform.get(entity)
    return arenaToScene(caldera, Vector3.add(pose.position, Vector3.rotate(mouth, pose.rotation)))
  }
  const mouthAt = (move: Exclude<DragonMove, 'bite'>, seconds: number) => sampleEmitter(duelBreathMouthFrames[move], seconds)

  function positionNostrils(move: Exclude<DragonMove, 'bite'>, time: number) {
    const nose = sampleEmitter(duelNostrilFrames[move], time % 2.4)
    for (const [index, emitter] of nostrils.entries()) {
      const pose = Transform.getMutable(emitter)
      pose.position = Vector3.add(nose, Vector3.create(index === 0 ? -0.22 : 0.22, 0, 0))
      pose.rotation = Quaternion.fromEulerDegrees(37, 180, index === 0 ? 20 : -20)
    }
  }

  function stopPreparation() {
    if (!preparation) return
    const state = Animator.getClip(entity, PREPARATION[preparation])
    state.playing = state.shouldReset = false
    state.weight = 0
    if (clip) Animator.getClip(entity, clip).weight = 1
    for (const emitter of nostrils) {
      const smoke = ParticleSystem.getMutable(emitter)
      smoke.active = false
      smoke.playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
    }
    preparation = undefined
    nostrilSmokeActive = false
  }

  function play(name: string) {
    blend = undefined
    stopPreparation()
    const state = Animator.getClip(entity, name)
    state.weight = state.speed = 1
    Animator.playSingleAnimation(entity, name, true)
    clip = name
  }
  function crossfade(name: string, duration: number, from = clip) {
    if (!from || from === name) return
    const incoming = Animator.getClip(entity, name)
    const outgoing = Animator.getClip(entity, from)
    incoming.playing = true
    incoming.shouldReset = name !== DUEL_IDLE_CLIP
    incoming.speed = 1
    incoming.weight = 0
    outgoing.playing = true
    outgoing.shouldReset = false
    outgoing.weight = 1
    clip = name
    blend = { from, elapsed: 0, duration }
  }
  function pose(point: Vector3, yaw: number, roll = 0, pitch = 0) {
    const rotation = Quaternion.fromEulerDegrees(pitch, yaw, roll)
    const transform = Transform.getMutable(entity)
    transform.position = Vector3.subtract(point, Vector3.rotate(REST_PIVOT, rotation))
    transform.rotation = rotation
  }
  function idle() {
    stopBreath()
    pose(DRAGON_GROUND, 180)
    if (clip !== DUEL_IDLE_CLIP) play(DUEL_IDLE_CLIP)
  }
  function stopBreath() {
    jets.forEach(jet => jet.stop())
    chargedJets.forEach(jet => jet.stop())
    muzzleFlame.stop()
  }
  return {
    idle,
    startEntry() {
      pose(DRAGON_GROUND, 180)
      play(DUEL_WALK_CLIP)
    },
    startDialogue(duration: number) {
      // The walk bakes its translation into the rig. Keeping it active in a blend can replay that translation.
      play(DUEL_DIALOGUE_CLIP)
      Animator.getClip(entity, DUEL_DIALOGUE_CLIP).speed = 3.025 / duration
    },
    startFinale() {
      hitAge = Infinity
      stopBreath()
      pose(DRAGON_GROUND, 180)
      finaleBreathing = 0
      play(DEFEAT_CLIP)
    },
    burstCollapseDust() {
      for (const emitter of collapseDust) {
        ParticleSystem.getMutable(emitter).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
    },
    finaleTakeoff() { play(DEPARTURE_CLIP) },
    burstDepartureDust() {
      for (const emitter of departureDust) {
        ParticleSystem.getMutable(emitter).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
      }
    },
    finaleFlight(point: Vector3, time: number) {
      const turn = smooth((time - 0.35) / 2) * (1 - smooth((time - 4.2) / 2))
      const pitch = -21 * smooth((point.y - DRAGON_GROUND.y - 10) / 14)
      pose(point, 180 + 4.5 * turn, -5 * turn, pitch)
    },
    leaveArena() {
      VisibilityComponent.getMutable(entity).visible = false
      if (clip) Animator.stopAllAnimations(entity)
    },
    startAttack(move: DragonMove, blocked: boolean) {
      const outgoing = preparation ? PREPARATION[preparation] : clip
      stopPreparation()
      if (clip !== outgoing) Animator.getClip(entity, clip).playing = false
      crossfade(move === 'bite' && blocked ? BLOCKED_BITE_CLIP : MOVE_CLIPS[move], 0.27, outgoing)
    },
    recoverToIdle() {
      stopBreath()
      pose(DRAGON_GROUND, 180)
      crossfade(DUEL_IDLE_CLIP, 0.56)
    },
    prepareCounterRecovery() {
      stopBreath()
      const outgoing = Animator.getClip(entity, clip)
      outgoing.shouldReset = false
      const idle = Animator.getClip(entity, DUEL_IDLE_CLIP)
      idle.playing = true
      idle.speed = 1
      idle.weight = 0
      idle.shouldReset = false
    },
    recoverForCounter(time: number) {
      if (clip !== CHARGED_DUEL_CLIP && clip !== VOLLEY_DUEL_CLIP) return
      const progress = smooth(time / 0.42)
      const outgoing = Animator.getClip(entity, clip)
      const idle = Animator.getClip(entity, DUEL_IDLE_CLIP)
      outgoing.weight = 1 - progress
      idle.weight = progress
      if (progress >= 1) {
        outgoing.playing = false
        clip = DUEL_IDLE_CLIP
      }
    },
    speed(value: number) {
      if (value === 1) stopPreparation()
      if (clip) {
        const state = Animator.getClip(entity, clip)
        if (clip === BITE_CLIP || clip === BLOCKED_BITE_CLIP) state.shouldReset = false
        state.speed = value
      }
    },
    stopBreathSound() {
      for (const jet of [...jets, ...chargedJets]) jet.stopSound()
    },
    startPreparation(move: DragonMove) {
      idle()
      play(OPEN_EYES_CLIP)
      preparation = move
      const state = Animator.getClip(entity, PREPARATION[move])
      state.shouldReset = false
      state.playing = true
      state.weight = 0.02
      if (!blend) Animator.getClip(entity, clip).weight = 0.98
    },
    prepare(weight: number, elapsed: number) {
      if (!preparation) return
      const state = Animator.getClip(entity, PREPARATION[preparation])
      if (blend) return
      state.weight = 0.02 + 0.98 * weight
      const base = Animator.getClip(entity, clip)
      base.shouldReset = false
      base.weight = 1 - state.weight
      if (preparation === 'bite') return
      const smokeReady = elapsed >= 0.5 && weight >= 0.96
      if (smokeReady) positionNostrils(preparation, elapsed)
      if (smokeReady === nostrilSmokeActive) return
      nostrilSmokeActive = smokeReady
      for (const emitter of nostrils) {
        const smoke = ParticleSystem.getMutable(emitter)
        smoke.active = smokeReady
        smoke.playbackState = smokeReady ? PBParticleSystem_PlaybackState.PS_PLAYING : PBParticleSystem_PlaybackState.PS_STOPPED
      }
    },
    attack(move: DragonMove, time: number, missed: boolean, blockedAt?: Vector3) {
      if (move === 'bite') {
        const takeoff = Math.max(0, Math.min(1, (time - 0.55) / (attackContactAt('bite') - 0.55)))
        const recovery = Math.max(0, Math.min(1, (time - BITE_RECOVERY_AT) / 1.26))
        const travel = smooth(takeoff) * (1 - smooth(recovery))
        const pounce = Math.max(0, Math.min(1, (time - 0.88) / (attackContactAt('bite') - 0.88)))
        const stride = 0.12 * Math.sin(Math.PI * takeoff) * Math.sin(Math.PI * 2 * takeoff) ** 2
        const height = DRAGON_GROUND.y + stride + 2.5 * pounce * (1 - pounce) + 1.2 * recovery * (1 - recovery)
        const point = Vector3.lerp(DRAGON_GROUND, { ...DUEL_PLAYER, y: DRAGON_GROUND.y, z: DUEL_PLAYER.z + 5.8 }, travel)
        pose({ ...point, y: height }, 180)
        return
      }
      let mouthLit = false
      if (move === 'charged') {
        const fireAt = attackReleaseAt(move)
        const age = time - fireAt
        if (age < 0 || age > 0.68) {
          stopBreath()
          return
        }
        const mouth = mouthAt(move, time)
        const end = blockedAt ?? arenaToScene(caldera,
          Vector3.add(DUEL_PLAYER, Vector3.create(missed ? 0.6 : 0, 1.05, -0.35)))
        const front = Math.min(1, age / BREATH_TRAVEL_TIME)
        for (const [index, jet] of chargedJets.entries()) {
          const progress = front * (0.22 + index * 0.39)
          jet.moveFront(Vector3.lerp(mouth, end, progress), 1 + 2 * progress)
        }
        muzzleFlame.moveFront(Vector3.lerp(mouth, end, 0.018))
        return
      }
      for (const [i, jet] of jets.entries()) {
        const fireAt = attackReleaseAt(move, i)
        const age = time - fireAt
        if (age < 0 || age > 0.38) { jet.stop(); continue }
        const mouth = mouthAt(move, fireAt)
        const scatter = move === 'volley' ? (i - 1) * 0.82 : 0
        const end = blockedAt ? Vector3.add(blockedAt, Vector3.create(scatter * 0.18, 0, 0))
          : arenaToScene(caldera, Vector3.add(DUEL_PLAYER, Vector3.create(scatter + (missed ? 0.6 : 0), 1.05, 0)))
        jet.moveFront(Vector3.lerp(mouth, end, Math.min(1, age / BREATH_TRAVEL_TIME)), undefined, age < 0.13)
        if (age < 0.13) {
          muzzleFlame.moveFront(Vector3.lerp(mouthAt(move, time), end, 0.025))
          mouthLit = true
        }
      }
      if (!mouthLit) muzzleFlame.stop()
    },
    hit(damage: number, reaction = 0) {
      const heavy = damage >= 12 || reaction >= 0.9
      const hitClip = heavy ? HEAVY_HIT_CLIP : HIT_CLIP
      play(hitClip)
      hitAge = 0
      hitPower = Math.max(reaction, Math.sqrt(Math.min(damage, 25) / 25))
      hitSide *= -1
      Animator.getClip(entity, hitClip).speed = heavy ? 0.8 : damage >= 8 ? 1 : 1.45
      if (damage <= 0) return
      const text = damageTexts[nextText]
      nextText = (nextText + 1) % damageTexts.length
      text.age = 0
      const number = String(damage)
      text.digits = number.length
      TextShape.createOrReplace(text.entity, {
        text: number, fontSize: 27, textColor: Color4.create(1, 0.08, 0.035, 1),
        outlineColor: Color3.create(0.16, 0.01, 0.01), outlineWidth: 0.15
      })
      TextShape.createOrReplace(text.minus, {
        text: '−', fontSize: 13.5, textColor: Color4.create(1, 0.08, 0.035, 1),
        outlineColor: Color3.create(0.16, 0.01, 0.01), outlineWidth: 0.1
      })
      TextShape.createOrReplace(text.suffix, {
        text: 'hp', fontSize: 12, textColor: Color4.create(1, 0.18, 0.09, 1),
        outlineColor: Color3.create(0.16, 0.01, 0.01), outlineWidth: 0.1
      })
    },
    update(dt: number) {
      if (blend) {
        blend.elapsed += dt
        const progress = smooth(blend.elapsed / blend.duration)
        const outgoing = Animator.getClip(entity, blend.from)
        const incoming = Animator.getClip(entity, clip)
        incoming.shouldReset = false
        incoming.weight = progress
        outgoing.weight = 1 - progress
        if (progress >= 1) {
          outgoing.playing = false
          blend = undefined
        }
      }
      if (clip === DEFEAT_CLIP) {
        finaleBreathing += dt
        const effort = smooth((finaleBreathing - 1.18) / 0.24) * (1 - smooth((finaleBreathing - 5.2) / 0.65))
        const breath = (0.5 - 0.5 * Math.cos(finaleBreathing * 9.4)) * effort
        pose(Vector3.add(DRAGON_GROUND, Vector3.create(0, 0.07 * breath, 0)), 180, 0, breath * 1.15)
      }
      if ((clip === HIT_CLIP || clip === HEAVY_HIT_CLIP) && hitAge < 0.65) {
        hitAge += dt
        const recoil = hitPower * smooth(hitAge / 0.1) * (1 - smooth((hitAge - 0.13) / 0.52))
        pose(Vector3.add(DRAGON_GROUND, Vector3.create(hitSide * 0.32 * recoil, 0, 0.66 * recoil)),
          180 + hitSide * 4 * recoil, hitSide * 7 * recoil)
      }
      const camera = Transform.getOrNull(engine.CameraEntity)
      const textRight = camera ? Vector3.rotate(Vector3.Right(), camera.rotation) : Vector3.Right()
      const textUp = camera ? Vector3.rotate(Vector3.Up(), camera.rotation) : Vector3.Up()
      for (const [index, text] of damageTexts.entries()) {
        if (!TextShape.has(text.entity)) continue
        text.age += dt
        if (text.age > 2.75) {
          clearDamageText(text)
          continue
        }
        const point = arenaToScene(caldera, Vector3.add(DRAGON_GROUND,
          Vector3.create(-5 + 0.045 * Math.sin(text.age * 56), 3.5 + index * 0.37 + Math.max(0, text.age - 2) * 12, 0)))
        const halfWidth = text.digits * 0.72
        Transform.getMutable(text.entity).position = point
        Transform.getMutable(text.minus).position = Vector3.add(point, Vector3.scale(textRight, -halfWidth - 0.42))
        Transform.getMutable(text.suffix).position = Vector3.add(
          Vector3.add(point, Vector3.scale(textRight, halfWidth + 0.98)), Vector3.scale(textUp, -0.15))
      }
    },
    reset() {
      stopPreparation()
      stopBreath()
      for (const emitter of [...departureDust, ...collapseDust]) {
        ParticleSystem.getMutable(emitter).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
      }
      damageTexts.forEach(clearDamageText)
      blend = undefined
      clip = ''
    }
  }
}
