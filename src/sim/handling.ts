import { steadying } from './assists'
import { G, STEP, clamp, type Flight } from './flight'
import type { Controls, Mission } from './mission'
import { advance, dot, offset, point, type Point } from './navigation'
import { sites } from './sites'

// Flight controls, on-screen map and final approach share one horizontal
// frame. A pitched or rolled suit does not reverse the left stick.
export function heading(m: Mission) {
  const f = m.axes.forward
  const scale = 1 / (Math.hypot(f.x, f.z) || 1)
  return { sin: f.x * scale, cos: f.z * scale }
}
export function worldAxes(m: Mission, x: number, z: number) {
  const { sin, cos } = heading(m)
  return { x: x * cos + z * sin, z: z * cos - x * sin }
}
export function mapAxes(m: Mission, x: number, z: number) {
  const { sin, cos } = heading(m)
  return { x: x * cos - z * sin, z: z * cos + x * sin }
}

// The independent heel can impart sideways speed while the other heel
// drives forward. When released there is no lateral braking jet. Retain
// only the current velocity component, never an old commanded velocity.
export function freeSlide(s: Flight, m: Mission, goal: Point, side: number, jet: boolean) {
  if (side || m.dodge || m.ram) m.sliding = !!(side && jet && !m.dodge && !m.ram)
  if (side || !m.sliding) return goal
  const right = m.axes.right
  const drift = dot(right, point(s.vx, -s.v, s.vz))
  return offset(goal, right, drift - dot(right, goal))
}

// advance() models a velocity servo including a gravity feed-forward.
// Remove that term for coasting. Neutral jets can only oppose existing
// momentum. Gravity is still present, even from a dead stop.
export function drive(s: Flight, m: Mission, v: Point, response: number, limit: number, coast: boolean) {
  if (coast) v.h -= G * STEP / (1 - Math.exp(-STEP * response))
  m.drive = { velocity: v, response, limit }
  m.twr = advance(s, v, response, limit, m.jetTrim)
}

// With a drogue deployed the pilot descends at a walking pace. Keep
// horizontal and vertical controls independent right through contact.
export function maneuver(s: Flight, m: Mission, i: Controls, rescue: boolean) {
  const x = i.x, z = i.z, lift = i.lift ?? 0
  const moving = x || z || lift
  const fast = !!(!m.cable && moving && i.boost && m.fuel > 0)
  const clipping = s.lesson?.skill === 'clip'
  const horizontal = m.cable ? clipping ? 2.2 : 6 : rescue ? (fast ? 75 : s.run.firstJump ? 9 : 12) : fast ? 285 : s.run.firstJump ? 21 : 32
  const vertical = m.cable ? clipping ? 2.2 : 5 : rescue ? (fast ? 85 : s.run.firstJump ? 9 : 12) : fast ? 260 : s.run.firstJump ? 46 : 68
  const factor = horizontal / Math.max(1, Math.hypot(x, z))
  const axis = worldAxes(m, x * factor, z * factor)
  const response = moving ? (m.cable ? 11 : 5.4) : steadying(i) ? (m.cable ? 12 : 4.8) : 0.7
  const v = point(axis.x, lift * vertical, axis.z)
  drive(s, m, v, response, (fast ? 390 : 220) * s.run.suit.agility, !lift)
  m.fuel = clamp(m.fuel + STEP * (fast ? -0.125 / s.run.suit.fuel : i.boost ? 0 : 0.25), 0, 1)
  s.boost = fast ? 2 : 0
  s.thrust = m.twr > 0.01
  s.bank += (x * 0.73 - s.bank) * STEP * 5
  s.pose = clamp(s.v / 170, 0, 1)
}

// An approach is accepted only on a deliberate, controlled descent.
// A high-speed fly-through remains in powered flight, with full control.
export const gate = { min: 125, max: 225, radius: 15, drift: 13, sink: 76 }
export function gateHeight(s: Flight) {
  return s.h - sites[s.run.site ?? 0].datum
}
export function insideGate(s: Flight) {
  const h = gateHeight(s)
  return h >= gate.min && h <= gate.max && Math.hypot(s.x, s.z) <= gate.radius &&
    Math.hypot(s.vx, s.vz) <= gate.drift && Math.abs(s.v) <= gate.sink
}
