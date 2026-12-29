import { environment } from './campaign'
import { STEP, clamp, relative, suitedMass, type Body, type Flight } from './flight'
import type { Mission } from './mission'
import { delta, dot, norm, type Point } from './navigation'

export type Grip = { bearing?: [number, number, number]; hand: 0 | 1; sleeve: 1 | 2; overhead: number }
export type FallingCrew = Body & { grip?: Grip; drogue?: boolean }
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

export function pilotReach(s: Flight) {
  return s.overrides?.shortReach ? catchRadius : s.run.firstJump ? 3.25 : catchRadius
}
export function rescue(s: Flight, m: Mission, direction?: Point) {
  advanceCanopies(s, m)
  const p = m.pod
  if (!p) return false
  if (!p.drogue) p.v = Math.min(environment(s.run) === 1 ? 155 : 65, p.v + STEP * 7)
  p.h -= p.v * STEP
  p.x += p.vx * STEP
  p.z += p.vz * STEP
  const r = relative(s, p)
  const away = direction && (
    ((direction.x || direction.z) && direction.x * r.x + direction.z * r.z <= 0) ||
    direction.h * r.y > 0
  )
  if (r.distance < reachDistance) p.grip ??= approachGrip(s, m, p)
  else if (p.grip) delete p.grip
  if (p.h <= 0) {
    m.lost++
    m.pod = undefined
    m.combo = 0
    m.notice = 'Pilot lost'
    m.noticeTime = 2
  } else if (!away && !bearingLoad(m) && r.distance <= pilotReach(s) && r.speed <= catchSpeed) {
    m.rescued++
    m.cues.push('catch')
    s.events.push({ kind: 'say', line: 'Pilot secured' })
    if (m.chute) m.deployed.push(m.chute)
    // Keep the release bearing for the optional helmet replay. A near
    // vertical crossing can pass behind the eye before the chute opens.
    if (p.grip) p.grip.bearing = [p.x - s.x, p.h - s.h, s.z - p.z]
    m.chute = { ...p, age: 0, heading: Math.atan2(s.x - p.x, p.z - s.z) }
    m.pod = undefined
    m.charge = 100
    return true
  }
  return false
}
