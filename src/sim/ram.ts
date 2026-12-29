import type { Kind, Target } from './encounter'
import { G, STEP, suitedMass, type Flight } from './flight'
import { shipFrame } from './gunship'
import type { Mission } from './mission'
import { point, delta, dot, norm, offset, unit, type Point } from './navigation'
import { clearFraction, hullRadii, penetration } from './visibility'

export const ramDuration = 0.32
export const ramCycle = 1.4
export const ramResponse = 27
export const ramAcceleration = 1620
export const ramLimit = 435
// Bound both the gate and the actual sweep by the same target envelope.
const reach = 0.87
const droneRadius = 2.12
const missileRadius = 0.92
const gunship = {
  core: hullRadii,
  turbine: point(7.51, 7.61, 10.4),
  turret: point(3.3, 2.6, 3.95),
}
function minimumRadius(kind: Kind) {
  if (kind === 'drone') return droneRadius
  if (kind === 'seeker' || kind === 'strike') return missileRadius
  const { x, h, z } = gunship[kind]
  return Math.min(x, h, z) + reach
}

const velocity = (s: Flight) => point(s.vx, -s.v, s.vz)

// The greatest attainable speed along a course is limited by two
// spheres in velocity space. One expands from the initial velocity
// under thrust, the other caps airspeed. Where their circles meet,
// project the outer edge of the intersection onto the course.
function envelope(speed: number, along: number, t: number) {
  const top = Math.max(ramLimit, speed)
  const side = Math.sqrt(Math.max(0, speed * speed - along * along))
  const free = (Math.sqrt(Math.max(0, top * top - side * side)) - along) / ramAcceleration
  if (t <= free) return 0.5 * ramAcceleration * t * t
  const end = Math.min(t, Math.hypot(top - along, side) / ramAcceleration)
  let gain = 0.5 * ramAcceleration * free * free + (t - end) * (top - along)
  if (end > free && speed > 0) {
    // Integrate the short curved interval with midpoint quadrature.
    const dt = (end - free) / 3
    for (let i = 0; i < 3; i++) {
      const dv = (free + (i + 0.5) * dt) * ramAcceleration
      const axial = (top * top + speed * speed - dv * dv) / (2 * speed)
      const radial = Math.sqrt(Math.max(0, top * top - axial * axial))
      gain += dt * ((along * axial + side * radial) / speed - along)
    }
  }
  return gain
}

// Command latency is one physics step. Test both the forward range
// and the lateral correction needed for the same instant of contact.
export function ramWindow(s: Flight, target: Target) {
  const r = delta(s, target)
  if (dot(r, r) > 165 * 165) return false
  const v = velocity(s),
    v0 = norm(v)
  const relative = delta(v, target.velocity)
  if (target.kind === 'seeker' && norm(r) < 4 + v0 * STEP) return false
  const radius = minimumRadius(target.kind)
  for (let frame = 1; frame * STEP < ramDuration + STEP; frame++) {
    const t = Math.min(frame * STEP, ramDuration),
      tick = t + STEP
    const x = r.x + relative.x * tick,
      h = r.h + relative.h * tick + 0.5 * G * t * t,
      z = r.z + relative.z * tick
    const reach = 0.5 * ramAcceleration * t * t
    if (x * x + h * h + z * z > (reach + radius) ** 2) continue
    const dx = r.x + target.velocity.x * tick,
      dh = r.h + target.velocity.h * tick,
      dz = r.z + target.velocity.z * tick
    const range = Math.sqrt(dx * dx + dh * dh + dz * dz)
    const along = Math.min(ramLimit, (dx * v.x + dh * v.h + dz * v.z) / (range || 1))
    const excess = Math.max(0, along + ramAcceleration * t - ramLimit)
    const distance = along * tick + reach - (excess * excess) / (2 * ramAcceleration)
    if (range > distance + radius) continue
    const demand = Math.sqrt(x * x + h * h + z * z)
    const projection = (x * v.x + h * v.h + z * v.z) / (demand || 1)
    if (demand <= envelope(v0, projection, t) + radius) return true
  }
  return false
}

export type Debris = {
  kind: 'drone' | 'seeker'
  centre: Point
  velocity: Point
  facing: Point
  bank: number
  time: number
}
export type RamStrike = {
  debris?: Debris
  tick: number
  speed: number
  at: Point
  axis: Point
  direction: Point
}

// Leave time for the pilot to steer clear of the impact before the return stage.
export function recovering(s: Flight, m: Mission) {
  if (m.ramAt === undefined) return false
  return m.strike ? (s.ticks - m.strike.tick) * STEP < 0.28 : (s.ticks - m.ramAt) * STEP < ramDuration + 0.25
}

export function ramWeight(s: Flight, m: Mission, rise: number, recovery: number) {
  if (m.ramAt === undefined) return 0
  const time = (s.ticks - m.ramAt) * STEP
  const ease = (n: number) => {
    const k = Math.max(0, Math.min(n, 1))
    return k * k * (3 - 2 * k)
  }
  const out = m.strike
    ? 1 - ease(((s.ticks - m.strike.tick) * STEP - 0.036) / recovery)
    : 1 - ease((time - ramDuration) / recovery)
  return ease(time / rise) * out
}

// Apply the inverse squared radii in target axes. The strike volume
// includes the reach of the loaded shoulder and fist.
function metric(m: Mission, t: Target, r: Point) {
  if (t.kind === 'seeker' || t.kind === 'strike' || t.kind === 'drone') {
    const drone = t.kind === 'drone'
    const axis = unit(drone || norm(t.velocity) < 1 ? r : t.velocity)
    const radius = minimumRadius(t.kind)
    const half = drone ? 4.64 : 3.49
    const k = 1 / (radius * radius)
    return (p: Point) => offset(offset(point(), p, k), axis, dot(p, axis) * (1 / (half * half) - k))
  }
  const { right, up, forward } = shipFrame(m)
  const size = gunship[t.kind]
  return (p: Point) => {
    const side = offset(point(), right, dot(p, right) / (size.x + reach) ** 2)
    const rise = offset(side, up, dot(p, up) / (size.h + reach) ** 2)
    return offset(rise, forward, dot(p, forward) / (size.z + reach) ** 2)
  }
}

// Sweep both bodies over the same tick. The closest surface wins
// even if a second station is inside the suit's next position.
export function strike(s: Flight, m: Mission, start: Point, hurt: (target: Target, damage: number) => void) {
  const travel = delta(start, s)
  let first = 1
  let impact: { target: Target; normal: Point; speed: number } | undefined
  for (const target of m.targets) {
    const r = delta(start, target)
    if (target.hp <= 0 || dot(m.axes.forward, r) <= 0 || dot(r, r) > 40 * 40) continue
    const move = offset(travel, target.velocity, -STEP)
    const project = metric(m, target, r)
    const pr = project(r),
      pm = project(move)
    const at = penetration(dot(move, pm), dot(move, pr), dot(r, pr) - 1, 0)
    if (at >= first || clearFraction(start, target, m) < 1) continue
    const normal = unit(offset(pr, pm, -at))
    const speed = dot(normal, move) / STEP
    if (speed <= 0) continue
    first = at
    impact = { target, normal, speed }
  }
  if (!impact) return
  resolveStrike(s, m, start, first, impact, hurt)
}

export function resolveStrike(
  s: Flight,
  m: Mission,
  start: Point,
  first: number,
  { normal, speed, target }: { normal: Point; speed: number; target: Target },
  hurt: (target: Target, damage: number) => void,
) {
  const centre = offset(start, delta(start, s), first)
  const direction = unit(delta(start, target))
  const at = offset(offset(offset(centre, direction, 0.93), m.axes.right, 0.172), m.axes.up, 0.138)
  m.strike = { tick: s.ticks, at, axis: normal, direction, speed }
  m.ram = 0
  m.ramLock = undefined
  m.cues.push('strike')
  // Use just the normal component of the collision energy. Glancing
  // blows preserve the pilot's tangential velocity.
  const joules = 0.5 * suitedMass * speed * speed
  const damage = Math.min(205, joules / 12200)
  hurt(target, damage)
  const stops = target.hp > 0
  const drone = target.kind === 'drone'
  if (!stops && m.strike && (drone || target.kind === 'strike' || target.kind === 'seeker')) {
    const travel = offset(target.velocity, normal, speed * (drone ? 0.17 : 0.14))
    m.strike.debris = {
      kind: drone ? 'drone' : 'seeker',
      centre: offset(target, target.velocity, first * STEP),
      velocity: travel,
      facing: drone ? unit(delta(target, start)) : unit(target.velocity),
      bank: drone ? 0.4 * Math.sin((s.ticks - 1) * STEP * 2 + target.id) : 0,
      time: (1 - first) * STEP,
    }
  }
  const loss = stops ? 1.19 : target.kind === 'strike' || target.kind === 'seeker' ? 0.19 : 0.54
  const impulse = speed * loss
  s.vx -= normal.x * impulse
  s.v += normal.h * impulse
  s.vz -= normal.z * impulse
  const p = offset(centre, velocity(s), (1 - first) * STEP)
  s.x = p.x
  s.h = p.h
  s.z = p.z
}
