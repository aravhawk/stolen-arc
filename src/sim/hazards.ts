import { environment } from './campaign'
import { G, STEP, clamp, type Flight } from './flight'
import { shipFrame } from './gunship'
import { delta, norm, offset, point, type Point, type Frame } from './navigation'
import type { Mission } from './mission'

type Falling = Point & { kind: 'debris'; velocity: Point; mount?: { axes: Frame; side: number } }
type Strike = Point & { kind: 'lightning' }
export type Hazard = (Falling | Strike) & { age: number; impact: number; spent: boolean; radius: number }

export const strikeRadius = 23
// Share the same tick boundary between the threat projection, the
// shield clock and impact. Repeated addition of STEP can leave the age
// a fraction of a nanosecond short of the nominal strike time.
export const impactTicks = (seconds: number) => Math.ceil(seconds / STEP - 1e-9)

export function discharge(s: Flight, m: Mission) {
  m.hazards.push({
    x: s.x,
    h: s.h,
    z: s.z,
    age: 0,
    kind: 'lightning',
    impact: 1.55,
    spent: false,
    radius: strikeRadius,
  })
  m.cues.push('alert')
}

// Fragments leave a shattered turbine on a ballistic trajectory. Solve
// the launch velocity once, before the pilot starts an evasive manoeuvre.
export function fragment(s: Flight, m: Mission, at: Point & { side?: number }, source = point()) {
  if (m.hazards.length >= 4) return
  const position = point(at.x, at.h, at.z)
  const r = delta(at, s)
  const t = clamp(norm(r) / 132, 1.25, 3.1)
  // Carry the airframe's velocity through separation. A side-on pass
  // need not intersect either fan, even if the pilot holds position.
  const v = offset(point(source.x, 0.5 * G * t + source.h, source.z), r, 1 / t)
  if (norm(v) > 220) return
  // Weapons resolve before the patrol moves. The mount is still in
  // the previous tick's frame. Keep that bearing across wave changes.
  const mount = { axes: shipFrame({ bearing: m.bearing, elapsed: m.elapsed - STEP }), side: at.side ?? 1 }
  m.hazards.push({
    ...position,
    age: 0,
    impact: t,
    velocity: v,
    mount,
    kind: 'debris',
    spent: false,
    radius: 6.8,
  })
  m.cues.push('alert')
}

export function strikePower(t: number) {
  return Math.exp(-t * 10) + 0.43 * Math.exp(-Math.abs(t - 0.143) * 29)
}

export function electricalFlash(m?: Mission) {
  let intensity = 0
  if (m)
    for (const hazard of m.hazards) {
      if (hazard.kind !== 'lightning') continue
      const t = hazard.age - hazard.impact
      if (t >= 0) intensity = Math.max(intensity, strikePower(t))
    }
  return intensity
}

export function hazards(s: Flight, m: Mission, hit: () => void, parry: (impact: Hazard) => void, active = true) {
  if (active && environment(s.run) !== 2 && m.elapsed >= m.nextStrike && (m.targets.length || m.pod)) {
    discharge(s, m)
    m.nextStrike += environment(s.run) === 3 ? 7.81 : 11.4
  }
  for (const h of m.hazards) {
    h.age += STEP
    if (h.kind === 'debris') {
      h.x += h.velocity.x * STEP
      h.z += h.velocity.z * STEP
      h.h += h.velocity.h * STEP - 0.5 * G * STEP * STEP
      h.velocity.h -= G * STEP
    }
    if (h.spent) continue
    const bolt = h.kind === 'lightning'
    if (bolt && h.age < h.impact) {
      if (impactTicks(h.impact - h.age) > 0) continue
      h.age = h.impact
    }
    const distance = bolt ? Math.hypot(s.x - h.x, s.z - h.z) : norm(delta(s, h))
    if (bolt) {
      m.cues.push('thunder')
      h.spent = true
    }
    if (distance > h.radius) continue
    if (m.shield) parry(h)
    else if (!m.dodge) hit()
    if (!bolt) m.blasts.push({ x: h.x, h: h.h, z: h.z, size: 6, age: 0 })
    h.spent = true
  }
  if (m.hazards.length)
    m.hazards = m.hazards.filter(
      (h) => h.age < h.impact + 0.82 && h.h > 0 && (h.kind === 'lightning' || !h.spent),
    )
}
