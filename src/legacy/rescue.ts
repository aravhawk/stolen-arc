// Replay-only v1 physics at 462b30c. Never used to advance a live player.
import { STEP, clamp, relative, suitedMass, type Body, type Flight } from './flight'
import type { Mission } from './mission'
import { delta, dot, norm, type Point } from '../sim/navigation'

export type Grip = { hand: 0 | 1; sleeve: 1 | 2; overhead: number }
export type FallingCrew = Body & { grip?: Grip }
export type Crew = FallingCrew & { age: number; heading: number }
export const reachDistance = 7
export const catchRadius = 1.44
export const catchSpeed = 17
export const handover = 0.18
export const clearanceTime = 0.54
export const releaseTime = 0.64

// The two bodies share momentum until the lines take up the load.
// The camera stays with the crew a little longer as the canopy opens.
export const bearingLoad = (m: Mission) => (m.chute && m.chute.age < handover ? m.chute : undefined)
export const releasing = (m: Mission) => (m.chute && m.chute.age < releaseTime ? m.chute : undefined)

// The shoulders extend as the distance closes. Carry the load until
// the shrouds take it, then relax through the rest of the release.
export function reachWeight(distance: number, age = -1) {
  const t = clamp((age - handover) / (clearanceTime - handover), 0, 1)
  return clamp((reachDistance - distance) / (reachDistance - 2.35), 0, 1) * (1 - t * t * (3 - 2 * t))
}

export function gripLoad(s: Flight, m: Mission) {
  const held = m.chute && m.chute.age < clearanceTime ? m.chute : undefined
  const crew = held ?? m.pod
  if (!crew) return 0
  const x = s.x - crew.x,
    y = s.h - crew.h,
    z = s.z - crew.z
  const d2 = x * x + y * y + z * z
  return d2 < reachDistance * reachDistance ? reachWeight(Math.sqrt(d2), held?.age) : 0
}

export function reefing(age: number) {
  return clamp((age - 0.13) / 1.24, 0, 1)
}

// Choose arms when the two pilots reach out. Small attitude corrections
// can carry the target across the sight several times before contact.
// Keep the choice in the flight tape, even when replay skips a frame.
export function approachGrip(s: Flight, m: Mission, p: Body): Grip {
  const d = delta(s, p)
  const r = m.axes.right
  const lateral = dot(r, d)
  const hand = lateral > 0 ? 1 : 0
  const inverted = r.x * d.z - r.z * d.x < 0
  // On a crossing pass offer the outside hand, turning the open
  // shoulder toward the direction of travel.
  const crossing = Math.abs(lateral) > norm(d) * 0.46
  const paired = (hand === 1) !== inverted
  // The pack fires further aft when the rescuer is above the crew.
  // Keep this bearing throughout deployment, even after they separate.
  const overhead = clamp(-d.h / (norm(d) || 1), 0, 1)
  return { hand, sleeve: paired !== crossing ? 2 : 1, overhead }
}

// While the line is loaded, fly with the harness. After handover,
// brake on the clear side of the risers, then turn an assisted
// departure along the wing instead of boosting through it.
export function depart(s: Flight, crew: Crew, v: Point, assist: boolean) {
  if (crew.age < handover) return
  const dx = Math.sin(crew.heading),
    dz = -Math.cos(crew.heading)
  if (crew.age < releaseTime) {
    const space = (s.x - crew.x) * dx + (s.z - crew.z) * dz
    const trim = assist ? Math.min(0, dx * v.x + dz * v.z) : 0
    const open = clamp((3.7 - space) * 10, 0, 25) - trim
    const track = clamp((3.7 - space) / 1.5, 0, 1)
    v.h -= crew.v * clamp((2.1 - space) * 0.71, 0, 1)
    v.x += crew.vx * track + dx * open
    v.z += crew.vz * track + dz * open
  } else if (assist && reefing(crew.age) < 1 && norm(delta(s, crew)) < 15) {
    const closing = -(v.x - crew.vx) * dx - (v.z - crew.vz) * dz
    if (closing <= 0) return
    const lateral = (v.x - crew.vx) * dz - (v.z - crew.vz) * dx
    const turn = Math.sign(lateral || 1) * (Math.hypot(closing, lateral) - Math.abs(lateral))
    v.x += dx * closing + dz * turn
    v.z += dz * closing - dx * turn
  }
}

function descend(s: Flight, a: Crew, supporting: boolean) {
  a.age += STEP
  // Reefing limits opening shock. Drag rises with the projected area of
  // the deploying canopy, ultimately supporting the pilot at 7 m/s.
  const area = reefing(a.age) ** 2
  const acceleration = Math.max(-54, 9.81 * (1 - (area * a.v * Math.abs(a.v)) / 49))
  a.v += acceleration * STEP
  if (supporting && a.age <= handover) {
    // Distribute one damping impulse across the suit and crew member
    // without changing their total momentum.
    const crewMass = 90
    const response = 1 - Math.exp(-STEP * 44)
    for (const k of ['vx', 'v', 'vz'] as const) {
      const change = (a[k] - s[k]) * response
      s[k] += change * (crewMass / (suitedMass + crewMass))
      a[k] -= change * (suitedMass / (suitedMass + crewMass))
    }
  }
  a.h -= a.v * STEP
  a.x += a.vx * STEP
  a.z += a.vz * STEP
  a.vx += (2 - a.vx) * area * STEP
  a.vz -= a.vz * area * STEP
}

export function advanceCanopies(s: Flight, m: Mission) {
  for (let i = m.deployed.length - 1; i >= 0; i--) {
    const crew = m.deployed[i]
    descend(s, crew, false)
    if (crew.h <= 0) m.deployed.splice(i, 1)
  }
  if (m.chute) {
    descend(s, m.chute, true)
    if (m.chute.h <= 0) m.chute = undefined
  }
}

export function rescue(s: Flight, m: Mission) {
  advanceCanopies(s, m)
  const p = m.pod
  if (!p) return false
  p.v = Math.min(s.run.theatre === 1 ? 155 : 65, p.v + STEP * 7)
  p.h -= p.v * STEP
  p.x += p.vx * STEP
  p.z += p.vz * STEP
  const r = relative(s, p)
  if (r.distance < reachDistance) p.grip ??= approachGrip(s, m, p)
  else if (p.grip) delete p.grip
  if (p.h <= 0) {
    m.lost++
    m.pod = undefined
    m.combo = 0
    m.notice = 'Pilot lost'
    m.noticeTime = 2
  } else if (!bearingLoad(m) && r.distance <= catchRadius && r.speed <= catchSpeed) {
    m.rescued++
    m.cues.push('catch')
    s.events.push({ kind: 'say', line: 'Pilot secured' })
    if (m.chute) m.deployed.push(m.chute)
    m.chute = { ...p, age: 0, heading: Math.atan2(s.x - p.x, p.z - s.z) }
    m.pod = undefined
    m.charge = 100
    return true
  }
  return false
}
