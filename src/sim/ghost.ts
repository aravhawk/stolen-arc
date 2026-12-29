import { STEP, type Flight } from './flight'
import { soleHeight, surface } from './navigation'
import { radius } from './sites'

// Ten Hz with an exact last tick. Old nine-field freefall tracks remain readable.
export type Sample = [
  x: number,
  h: number,
  z: number,
  pose: number,
  bank: number,
  yaw: number,
  mask: number,
  landing: number,
  spin: number,
  tick?: number,
  progress?: number,
  ...axes: number[],
]
export type RecordRun = { score: number; samples: Sample[] }
export const progress = (s: Flight) =>
  s.mission && !s.mission.drill && !s.run.firstJump ? s.drop + s.mission.score : s.drop - s.h
const tickAt = (samples: Sample[], i: number) => samples[i][9] ?? i * 12
export function record(s: Flight, samples: Sample[]) {
  // Decimate long survival runs as a whole, preserving both ends of the path.
  const interval = samples[1]?.[9] ?? 12
  if (s.ticks % interval && s.status === 'fall') return
  if (samples.length >= 3600) {
    for (let i = 0; i < 1800; i++) samples[i] = samples[i * 2]
    samples.length = 1800
  }
  const mask = s.parts.reduce((n, p) => n | (+p.locked << p.id), 0)
  const q = (x: number) => Math.round(x * 100) / 100
  const a = s.mission?.axes
  const axes =
    a && s.mission?.phase === 'combat'
      ? [a.forward.x, a.forward.h, a.forward.z, a.up.x, a.up.h, a.up.z].map(q)
      : []
  samples.push([
    q(s.x),
    q(s.h),
    q(s.z),
    q(s.pose),
    q(s.bank),
    q(s.yaw),
    mask,
    +s.thrust,
    q(s.spin),
    s.ticks,
    q(progress(s)),
    ...axes,
  ])
}
function lowerBound(length: number, before: (i: number) => boolean) {
  let lo = 0,
    hi = length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (before(mid)) lo = mid + 1
    else hi = mid
  }
  return lo
}
export function frameAt(samples: Sample[], seconds: number) {
  const tick = seconds / STEP
  return lowerBound(samples.length, (j) => tickAt(samples, j) < tick)
}
export function playback(samples: Sample[], seconds: number): Sample | undefined {
  if (seconds < 0) return
  const tick = seconds / STEP
  const i = frameAt(samples, seconds)
  const b = samples[i]
  if (!i || !b || tickAt(samples, i) === tick) return b
  const a = samples[i - 1]
  const k = (tick - tickAt(samples, i - 1)) / (tickAt(samples, i) - tickAt(samples, i - 1))
  const lerp = (j: number) => a[j]! + (b[j]! - a[j]!) * k
  return [
    lerp(0),
    lerp(1),
    lerp(2),
    lerp(3),
    lerp(4),
    lerp(5),
    a[6],
    lerp(7),
    lerp(8),
    tick,
    a[10],
    ...(a.length === 17 && b.length === 17
      ? [lerp(11), lerp(12), lerp(13), lerp(14), lerp(15), lerp(16)]
      : []),
  ]
}
// Compare first arrival at an altitude in freefall, then at an earned score in combat.
export function splitDelta(samples: Sample[], value: number, seconds: number, drop: number) {
  const at = (i: number) => samples[i][10] ?? drop - samples[i][1]
  const i = lowerBound(samples.length, (j) => at(j) < value)
  if (i === samples.length) return
  let tick = tickAt(samples, i)
  if (i && at(i) < drop) tick -= ((tick - tickAt(samples, i - 1)) * (at(i) - value)) / (at(i) - at(i - 1))
  return seconds - tick * STEP
}

// Once the gunship falls the score freezes until contact. Race to the nearest
// point of the moving landing circle instead. The last combat pose delimits
// the approach even in local ghosts recorded before challenges existed.
export function ghostClock(samples: Sample[], start: Flight) {
  const pad = radius(start.run)
  function remaining(tick: number, x: number, h: number, z: number) {
    const lateral = Math.hypot(x, z)
    const k = lateral > pad ? pad / lateral : 1
    const deck = surface(tick * STEP + start.phaseOffset, x * k, z * k, start.run.site)
    const range = Math.hypot(Math.max(0, lateral - pad), h - deck - soleHeight)
    // Positions are rounded to centimetres, including the terminal sample.
    return range < 0.01 ? 0 : range
  }
  const first = samples.findLastIndex((p) => p.length === 17) + 1
  const marks: { range: number; tick: number; ticksPerMetre: number }[] = []
  let lastRange = 0
  for (let i = first; first && i < samples.length; i++) {
    const [x, h, z] = samples[i]
    const tick = tickAt(samples, i)
    const range = remaining(tick, x, h, z)
    // Keep first crossings. After a climb interpolate from the actual
    // preceding sample, so the time spent backtracking is retained.
    if (!marks.length || range < marks[marks.length - 1].range) {
      const ticksPerMetre = i === first ? 0 : (tick - tickAt(samples, i - 1)) / (lastRange - range)
      marks.push({ range, tick, ticksPerMetre })
    }
    lastRange = range
  }
  let previous = -1
  let split: number | undefined
  return (s: Flight, hidden = false) => {
    const m = s.mission
    if (m && !m.drill && !s.run.firstJump && m.phase !== 'combat') {
      if (hidden) return
      const range = remaining(s.ticks, s.x, s.h, s.z)
      const at = marks[lowerBound(marks.length, (i) => marks[i].range > range)]
      if (!at || range > marks[0].range) return
      return (s.ticks - at.tick + (range - at.range) * at.ticksPerMetre) * STEP
    }
    // Timestamp an award even when the player has hidden the ghost.
    // Turning it back on must not count the intervening flight time.
    const value = progress(s)
    if (value !== previous) {
      const seconds = m?.quick && !m.drill && !m.score ? 0 : s.ticks * STEP
      split = splitDelta(samples, value, seconds, s.drop)
      previous = value
    }
    return hidden ? undefined : split
  }
}
