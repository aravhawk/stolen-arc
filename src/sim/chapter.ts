import { captions, chapter, type LineId } from '../content/chapter'
import type { Skill } from '../content/training'
import { STEP, type Flight } from './flight'
import type { Point } from './navigation'

export type Choice = (typeof chapter.choice.options)[number]
export type WeakPoint = 'left' | 'right' | 'motor' | 'joint' | Choice
export type Attack = {
  mode: 'tracking' | 'warning' | 'burst' | 'exposed' | 'disarmed' | 'caught'
  at: number
  lane: Point
  from: Point
  duration: number
  health: number
  hit: boolean
  left: boolean
  right: boolean
  passes: number
  drone: Point
  shift: number
  kick: number
  bank: number
  velocity: Point
}
export type ChapterState = {
  track?: { at: number; ids: LineId[] }
  used?: boolean
  actionAt?: number
  lastAction?: Skill
  bootsAt?: number
  lastCatch?: number
  launched?: number
  wall?: number
  wake?: number
  attack?: Attack
  recovered?: number
  rescued?: number
  choiceAt?: number
  deadline?: number
  choice?: Choice
  choiceTick?: number
  consequence?: number
  headingHome?: number
  returned?: number
  landing?: { touchdown?: number; flare?: number; reserve: number; x: number; h: number; z: number }
  skippedPractice?: boolean
  resumedPractice?: boolean
  upgraded?: boolean
}

// Timecodes belong to the current event. Never queue old dialogue behind
// a new instruction or hold control while a line finishes.
export function say(s: Flight, ...ids: LineId[]) {
  if (s.chapter) s.chapter.track = { at: s.ticks, ids }
}
export function captionAt(ids: readonly LineId[], seconds: number) {
  for (const id of ids) {
    const duration = captions[id][2]
    if (seconds < duration) return id
    seconds -= duration
  }
}
export function currentLine(s: Flight, paused = 0) {
  const track = s.chapter?.track
  if (track && s.lesson?.skill !== 'open') return captionAt(track.ids, (s.ticks - track.at) * STEP + paused)
}

export const { channel } = chapter
export const wallZ = channel.endOfShip + channel.length
export const buoy = { x: 0, h: 1.5, z: wallZ + 94 }
export const droneStart = { x: 0, h: 37, z: wallZ + 239 }
export const net = { x: 0, h: 7, z: wallZ + 321, radius: 26 }
export const hookOrigin = { x: -7, h: 27, z: net.z + 54 }
export const bridgeZ = hookOrigin.z + 3520
// Aim above the pad. Allow time to counter lateral drift before the burn.
export const deckH = { x: 0, h: 126, z: 0 }
export const approachHeight = { min: 90, max: 225 }
export const testPost = { x: 0, h: 42, z: 300 }
export const testSix = { x: 0, h: 42, z: 1050 }
export const sideClear = 14

export const afloat = (s: Flight) =>
  !!s.chapter?.launched && !s.chapter.returned && s.mission?.phase !== 'deck'
export const onStrip = (s: Flight) => s.lesson?.skill === 'approachPost' || s.lesson?.skill === 'sideBoost'
export const handFlying = (s: Flight) => (afloat(s) && !s.mission?.range) || onStrip(s)
export const firedAt = (skill?: Skill) => skill === 'shoot' || skill === 'evade'
export const netCatch = (skill?: Skill) => skill === 'net' || skill === 'motor'
export const closeToPier = (skill?: Skill) => firedAt(skill) || netCatch(skill) || skill === 'cross'
export const returns = (skill?: Skill) => skill === 'turn' || skill === 'return'
export const attackHits = (a: Attack) => Number(a.left) + Number(a.right)

export function latchCaptions(s: Flight) {
  const c = s.chapter!
  const event = s.events.find((e) => e.kind === 'lock')
  if (event?.kind !== 'lock') return
  const id = event.id
  c.lastCatch = s.ticks
  if (id === 3) say(s, s.lesson?.skill === 'catch' ? 'arc' : 'early')
  if (!c.bootsAt && s.parts[5].locked && s.parts[6].locked) {
    c.bootsAt = s.ticks
    say(s, 'limit', 'load', 'boot', 'jam')
  } else if (s.assembly && c.bootsAt && (s.ticks - c.bootsAt) * STEP > 11.2) say(s, 'lift', 'fans')
}
