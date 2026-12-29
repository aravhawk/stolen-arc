import type { Target } from './encounter'
import { G, STEP, type Flight } from './flight'
import { impactTicks } from './hazards'
import { bumperSpeed, intercept } from './collision'
import { patrol, onWing, shipFrame, slewGun } from './gunship'
import type { Mission } from './mission'
import { advance, delta, norm, offset, point, speed, type Point } from './navigation'
import { cruiseLimit, droneRate, droneStep, orbitStart, pressureAt } from './traffic'

export type Threat =
  | { kind: 'Collision'; time: number; target: Target }
  | { kind: 'Wreckage' | 'Lightning'; time: number }
const horizon = 0.9
const stride = 6
const period = STEP * stride

// A held command is a better predictor than extrapolating the current
// velocity. At full thrust the suit can gain 300 m/s during the warning.
// Reuse the flight integrator on a local state. Only the longer sweeps
// against the triangle mesh run at a reduced rate.
export function conflict(s: Flight, m: Mission): Threat | undefined {
  if (m.phase !== 'combat') return
  const drive = m.drive
  const pressure = pressureAt(s, m)
  const reach = Math.max(speed(s), drive ? norm(drive.velocity) : 0) + G
  const candidates = m.ram
    ? []
    : m.targets.filter((t) => {
        if (t.kind === 'seeker' || t.kind === 'strike' || t.hp <= 0) return false
        // Before the orbit starts, the drone stays within its bounded
        // approach relative to the spawn point.
        if (
          t.kind === 'drone' &&
          m.elapsed + horizon <= orbitStart &&
          norm(delta(s, t.origin)) > horizon * reach + 37
        )
          return false
        const envelope = t.kind === 'drone' ? 5 + horizon * cruiseLimit(pressure) : 56 + horizon * 26
        return norm(delta(s, t)) < envelope + horizon * reach
      })
  const hazards = m.hazards.filter(
    (h) =>
      !h.spent &&
      (h.kind === 'debris' || Math.hypot(s.x - h.x, s.z - h.z) <= h.radius + reach * (h.impact - h.age)),
  )
  if (!candidates.length && !hazards.length) return
  const drones = candidates.filter((t) => t.kind === 'drone')
  const positions: Point[] = drones.slice()
  const nearby = candidates.filter((t) => t.kind !== 'drone')
  const core = m.targets.find((t) => t.kind === 'core' && t.hp > 0)
  const locations: Point[] = nearby.slice()
  const bearings = nearby.map((t) => t.aim)
  const pilot = { x: s.x, h: s.h, z: s.z, vx: s.vx, v: s.v, vz: s.vz }
  const duration = hazards.length ? 1.55 : horizon
  for (let j = 0; j * STEP < duration; j += stride) {
    const from = point(pilot.x, pilot.h, pilot.z)
    let first: Threat | undefined
    for (let k = 1; k <= stride; k++) {
      const previous = point(pilot.x, pilot.h, pilot.z)
      if (drive) advance(pilot, drive.velocity, drive.response, drive.limit)
      else {
        pilot.x += pilot.vx * STEP
        pilot.z += pilot.vz * STEP
        pilot.h -= pilot.v * STEP
      }
      const time = (j + k) * STEP
      if (time <= horizon && !first) {
        for (let i = 0; i < drones.length; i++) {
          const target = drones[i],
            before = positions[i]
          const rate = droneRate(s, m)
          const next = droneStep(target, before, pilot, (m.elapsed + time) * rate, pressure, STEP * rate)
          positions[i] = next
          const hit = intercept(target, before, next, previous, pilot, m.bearing, m.elapsed + time, STEP)
          if (!hit || hit.speed < bumperSpeed) continue
          const at = time + STEP * (hit.time - 1)
          if (!first || first.time > at) first = { kind: 'Collision', time: at, target }
        }
      }
      for (const h of hazards) {
        if (first || h.age + time > h.impact + 0.82) continue
        if (h.kind === 'lightning') {
          const remaining = h.impact - h.age
          if (impactTicks(remaining) === j + k && Math.hypot(pilot.x - h.x, pilot.z - h.z) <= h.radius)
            first = { kind: 'Lightning', time: remaining }
        } else {
          const p = offset(h, h.velocity, time)
          p.h -= 0.5 * G * time * time
          if (p.h > 0 && norm(delta(pilot, p)) <= h.radius) first = { kind: 'Wreckage', time }
        }
      }
    }
    if (j * STEP < horizon && nearby.length) {
      const elapsed = m.elapsed + (j + stride) * STEP
      const axes = core && shipFrame({ bearing: m.bearing, elapsed })
      const centre = core && patrol(core.origin, elapsed)
      for (let i = 0; i < nearby.length; i++) {
        const t = nearby[i],
          previous = locations[i]
        const next =
          t.side && axes && centre && (t.kind === 'turbine' || t.kind === 'turret')
            ? onWing(axes, centre, t.kind, t.side)
            : t === core && centre
              ? centre
              : patrol(t.origin, elapsed)
        locations[i] = next
        const aim = bearings[i]
        if (t.kind === 'turret' && axes)
          bearings[i] = slewGun(axes, { ...next, side: t.side, aim }, pilot, period)
        const hit = intercept(t, previous, next, from, pilot, m.bearing, elapsed, period, aim, bearings[i])
        if (!hit || hit.speed < bumperSpeed) continue
        const time = j * STEP + hit.time * period
        if (!first || time < first.time) first = { kind: 'Collision', time, target: t }
      }
    }
    if (first) return first
    if (pilot.h <= 0) return
    // Once the remaining flight time is shorter than even a direct
    // head-on approach, release that track for this projection.
    if (drones.length) {
      const limit = 5 + Math.max(0, horizon - (j + stride) * STEP) * (reach + cruiseLimit(pressure))
      for (let i = drones.length - 1; i >= 0; i--) {
        if (norm(delta(pilot, positions[i])) <= limit) continue
        drones.splice(i, 1)
        positions.splice(i, 1)
      }
      if (!drones.length && !nearby.length && !hazards.length) return
    }
  }
}

// Defense clocks run before contact on a physics tick. A field already
// up has one tick less coverage than a fresh press on the next tick.
export function defense(s: Flight, m: Mission, { kind, time }: Threat) {
  const hit = Math.max(1, impactTicks(time)) * STEP
  if (m.shield > hit + 1e-10) return 'covered'
  if (kind !== 'Collision' && m.dodge > hit) return 'evading'
  if (!m.guard && s.run.suit.parry > hit - STEP + 1e-10) return 'shield'
  if (!m.evasion && (kind !== 'Collision' || m.guard)) return 'evade'
  return m.guard ? 'break' : 'wait'
}
