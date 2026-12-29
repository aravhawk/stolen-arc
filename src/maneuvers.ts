import { chapterOne, game } from './content/game'
import { STEP, type Flight } from './sim/flight'
import type { Controls } from './sim/mission'
import type { FlightRecorder } from './sim/recorder'
import { manualKey, manualVersion } from './sim/rules'

// A separate, compact control history for the future finale. The exact
// race ghost and its score are never evicted to make room for this cache.
const key = manualKey + 'maneuvers'
const buttons = ['boost', 'fire', 'paint', 'beam', 'shield', 'ram', 'left', 'right'] as const
const axes = ['x', 'throttle', 'lift', 'yaw', 'pitch', 'roll'] as const
const limits = [1, 1, 1, 5, 4, 2.7]
const interval = 12 // 10 Hz
const capacity = 900 // first 90 seconds of powered flight, per run
const retained = 8
type Frame = [x: number, throttle: number, lift: number, yaw: number, pitch: number, roll: number, mask: number]
type Run = { mission: string; mark: number; frames: Frame[] }
type Log = FlightRecorder['log']

function valid(run: Run) {
  return typeof run?.mission === 'string' && (run.mission === chapterOne.id || game.missions.some(m => m.id === run.mission)) &&
    Number.isInteger(run.mark) && run.mark >= 1 && run.mark <= 5 &&
    Array.isArray(run.frames) && run.frames.length >= 30 && run.frames.length <= capacity &&
    run.frames.every(row => Array.isArray(row) && row.length === 7 && row.every((n, i) =>
      Number.isInteger(n) && (i < 6 ? Math.abs(n) <= 100 : n >= 0 && n < 256))) &&
    run.frames.some(row => row.some(n => n !== 0))
}

function read() {
  const history = JSON.parse(localStorage.getItem(key) ?? 'null')
  if (history?.source !== 'player' || history.version !== manualVersion || !Array.isArray(history.runs))
    return []
  return (history.runs as Run[]).slice(-retained).filter(valid)
}

// Aggregate impulses over a window so a short dodge between two samples
// survives. Use the average stick deflection, never the nearest target.
function sample(slice: Controls[]): Frame {
  const row: Frame = [0, 0, 0, 0, 0, 0, 0]
  for (const i of slice) {
    for (let j = 0; j < axes.length; j++) row[j] += i[axes[j]] ?? 0
    for (let j = 0; j < buttons.length; j++) if (i[buttons[j]]) row[6] |= 1 << j
  }
  for (let j = 0; j < axes.length; j++) row[j] = Math.round(row[j] * 100 / (limits[j] * interval))
  return row
}

export function rememberFlight(log: Log, end: Flight) {
  const fromShip = end.chapter?.launched
  if (!log || log.version !== manualVersion || log.start.ticks || end.status === 'fall' ||
      end.run.mode !== 'campaign' || (end.run.firstJump && (!fromShip || !log.start.chapter)) ||
      !end.mission || end.mission.drill) return true
  const first = Math.ceil((fromShip ?? (end.assembly ?? 0) / STEP) / interval) * interval
  const last = Math.min(end.chapter?.choiceTick ?? end.mission.returnAt ?? end.ticks, first + capacity * interval)
  const frames: Frame[] = []
  const hz = Math.round(1 / STEP)
  for (let tick = first; tick + interval <= last; tick += interval) {
    const second = log.commands[Math.floor(tick / hz)]
    const offset = tick % hz
    if (!second || offset + interval > second.length) return false
    frames.push(sample(second.slice(offset, offset + interval)))
  }
  // The pier flight is in Mark I, even if the bench unlocked Mark II
  // later in that run. Exclude the bench, test range and return leg.
  const run = { mission: fromShip ? chapterOne.id : game.missions[end.run.theatre].id,
    mark: log.start.run.suit.mark, frames }
  if (!valid(run)) return true
  try {
    const runs = read()
    runs.push(run)
    localStorage.setItem(key, JSON.stringify({ source: 'player', version: manualVersion, runs: runs.slice(-retained) }))
    return true
  } catch {
    return false
  }
}

export function inputs(frame: Frame): Controls {
  const [x, throttle, lift, yaw, pitch, roll, mask] = frame
  const i: Controls = {
    x: x / 100, z: 0, pose: 0, left: false, right: false, burn: false,
    throttle: throttle / 100, lift: lift / 100, yaw: yaw * 0.05, pitch: pitch * 0.04, roll: roll * 0.027,
  }
  for (let j = 0; j < buttons.length; j++) if (mask & (1 << j)) i[buttons[j]] = true
  return i
}

// A discriminated result keeps scripted movement out of player attribution.
// No saved player flight is synthesized, even when storage is unavailable.
export function finaleStyle() {
  try {
    const runs = read()
    if (runs.length >= game.finale.minimumRuns)
      return { source: 'player' as const, secondsPerFrame: interval * STEP, runs }
  } catch {
    // Unreadable or restricted storage counts as no usable recordings.
  }
  return { source: 'authored' as const, moves: game.finale.fallback }
}
