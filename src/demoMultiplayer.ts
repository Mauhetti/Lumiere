import { MessageBus } from '@dcl/sdk/message-bus'
import { getPlayer } from '@dcl/sdk/src/players'
import { Vector3 } from '@dcl/sdk/math'
import { engine } from '@dcl/sdk/ecs'

const DEV_WALLETS = [
  '0x778a094cbff9fd2e5a27f6ad50993f1add00da39',
  '0x3faacc4e4287b82ccc1ca40adab0fc49a380b7ab'
]
const CHANNEL = 'caldera.demo.v1'

export function canUseTestControls() {
  const player = getPlayer()
  return player?.isGuest === false && DEV_WALLETS.includes(player.userId.toLowerCase())
}

let attackTargetWallet: string | undefined

export function setDemoAttackTarget(wallet?: string) {
  attackTargetWallet = wallet
}

export function demoTargetEntity() {
  const local = getPlayer()
  if (attackTargetWallet) {
    return getPlayer({ userId: attackTargetWallet })?.entity ?? engine.PlayerEntity
  }
  if (canUseTestControls()) return engine.PlayerEntity
  for (const userId of DEV_WALLETS) {
    if (userId === local?.userId.toLowerCase()) continue
    const developer = getPlayer({ userId })
    if (developer) return developer.entity
  }
  return engine.PlayerEntity
}

type AdminCue = 'reset' | 'attack' | 'jump' | 'roar' | 'lowRoar' | 'relicSweep'
export type DemoCue = AdminCue |
  'stone' | 'stonePickup' | 'stoneDrop' | 'light_cast' | 'light_counter' | 'lightStop' |
  'shield' | 'bracelet' | 'shieldArm' | 'shieldBack'

const adminCues: ReadonlySet<string> = new Set<AdminCue>(['reset', 'attack', 'jump', 'roar', 'lowRoar', 'relicSweep'])
const isPoint = (point?: Vector3): point is Vector3 =>
  !!point && [point.x, point.y, point.z].every(Number.isFinite)

export function createDemoMultiplayer(receive: (cue: DemoCue, sender: string, point?: Vector3, end?: Vector3, emoteUrn?: string) => void) {
  const bus = new MessageBus()
  bus.on(CHANNEL, (payload: unknown, sender) => {
    if (!/^0x[0-9a-f]{40}$/i.test(sender) || !payload || typeof payload !== 'object') return
    const playerId = sender.toLowerCase()
    const { cue, point, end, emoteUrn } = payload as { cue?: string; point?: Vector3; end?: Vector3; emoteUrn?: string }
    if (playerId === getPlayer()?.userId.toLowerCase()) return
    if (cue && adminCues.has(cue)) {
      if (!DEV_WALLETS.includes(playerId)) return
    } else if (!getPlayer({ userId: playerId })) return
    switch (cue) {
      case 'stone':
        if (isPoint(point) && isPoint(end) && Vector3.distance(point, end) <= 100) receive(cue, playerId, point, end)
        break
      case 'shieldArm':
        if (typeof emoteUrn === 'string' && emoteUrn.length > 0 && emoteUrn.length <= 512) {
          receive(cue, playerId, undefined, undefined, emoteUrn)
        }
        break
      case 'reset':
      case 'attack':
      case 'jump':
      case 'roar':
      case 'lowRoar':
      case 'relicSweep':
      case 'stonePickup':
      case 'stoneDrop':
      case 'light_cast':
      case 'light_counter':
      case 'lightStop':
      case 'shield':
      case 'bracelet':
      case 'shieldBack':
        receive(cue, playerId)
    }
  })
  return (cue: DemoCue, point?: Vector3, end?: Vector3, emoteUrn?: string) => {
    if (!adminCues.has(cue) || canUseTestControls()) bus.emit(CHANNEL, { cue, point, end, emoteUrn })
  }
}
