import type { LandingSite } from './campaign'
import { sites } from './sites'
import { deck } from './swell'
export { deck } from './swell'
import { G, STEP, type Flight } from './flight'

const follow = 1 - Math.exp(-STEP / 0.073)

export type Point = { x: number; h: number; z: number }
export const point = (x = 0, h = 0, z = 0) => ({ x, h, z })
export const offset = (p: Point, d: Point, k = 1) => point(p.x + d.x * k, p.h + d.h * k, p.z + d.z * k)
export const delta = (a: Point, b: Point) => offset(b, a, -1)
export const dot = (a: Point, b: Point) => a.x * b.x + a.h * b.h + a.z * b.z
export const norm = (p: Point) => Math.hypot(p.x, p.h, p.z)
export const unit = (p: Point) => offset(point(), p, 1 / (norm(p) || 1))
export const speed = (s: Flight) => Math.hypot(s.vx, s.v, s.vz)
export const frame = () => ({ right: point(1), up: point(0, 1), forward: point(0, 0, 1) })
export type Frame = ReturnType<typeof frame>

// Rotate a pair of local axes together. No Euler poles during a vertical loop.
function rotate(a: Point, b: Point, angle: number) {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  for (const k of ['x', 'h', 'z'] as const) {
    const prev = a[k]
    a[k] = prev * c + b[k] * s
    b[k] = b[k] * c - prev * s
  }
}
export function orient(f: Frame, yaw: number, pitch: number, roll: number) {
  rotate(f.forward, f.right, yaw)
  rotate(f.forward, f.up, pitch)
  rotate(f.up, f.right, roll)
}
// The flight computer commands a velocity in body axes, but can only
// change it by the available specific force. Include gravity in that
// budget. A simultaneous roll, strafe and climb shares the same thrust.
export function advance(
  s: Point & Pick<Flight, 'v' | 'vx' | 'vz'>,
  velocity: Point,
  response: number,
  limit: number,
  trim?: Point,
) {
  const k = (1 - Math.exp(-STEP * response)) / STEP
  const x = (velocity.x - s.vx) * k
  const z = (velocity.z - s.vz) * k
  const lift = (velocity.h + s.v) * k + G
  const demand = Math.hypot(x, lift, z)
  const power = Math.min(1, limit / (demand || 1))
  // The ankle bearings follow specific force, including the lift needed
  // to cancel gravity. Track the direction in inertial space on every
  // physics tick so scrubbing the flight tape reproduces the same trim.
  if (trim) {
    const force = power / Math.max(G, demand * power)
    trim.x += (x * force - trim.x) * follow
    trim.h += (lift * force - trim.h) * follow
    trim.z += (z * force - trim.z) * follow
  }
  const down = G - lift * power
  // End all three components at the first contact, including a pull-up
  // whose lowest point lies between samples. The recorded velocity is
  // also the normal impulse and downrange velocity of the spray.
  let dt = STEP
  let wet = false
  if (s.h <= Math.max(s.v, s.v + down * STEP) * STEP) {
    const end = down < 0 && s.v > 0 ? Math.min(STEP, -s.v / down) : STEP
    if (s.h <= (s.v + down * end * 0.5) * end) {
      const entry = Math.sqrt(Math.max(0, s.v * s.v + 2 * down * s.h))
      dt = s.h <= 0 ? 0 : s.v >= 0 ? (2 * s.h) / (s.v + entry) : (entry - s.v) / down
      wet = true
    }
  }
  const dx = x * power * dt,
    dz = z * power * dt,
    dv = down * dt
  s.x += (s.vx + dx * 0.5) * dt
  s.z += (s.vz + dz * 0.5) * dt
  s.h = wet ? 0 : s.h - (s.v + dv * 0.5) * dt
  s.vx += dx
  s.vz += dz
  s.v += dv
  return (power * demand) / G
}

// Consecutive forecasts revisit nearly all of the same deck planes.
// The index is only a slot hint. Match the exact phase time, including
// between-tick queries and repeated flights on a different swell.
// At 120 Hz these 2048 slots span 17 seconds. Each stores t, h, dx, dz.
const planesBySite = { 0: new Float64Array(2048 * 4).fill(NaN), 2: new Float64Array(2048 * 4).fill(NaN) }
export function surface(t: number, x: number, z: number, site: LandingSite = 0) {
  if (site === 1) return sites[1].datum
  const planes = planesBySite[site]
  const slot = (Math.round(t / STEP) * 4) & (planes.length - 1)
  if (planes[slot] !== t) {
    const { h, dx, dz } = deck(t, site)
    planes[slot] = t
    planes[slot + 1] = h
    planes[slot + 2] = dx
    planes[slot + 3] = dz
  }
  return planes[slot + 1] + x * planes[slot + 2] + z * planes[slot + 3]
}
export const soleHeight = 1.16
export function clearance(s: Flight) {
  return s.h - surface(s.ticks * STEP + s.phaseOffset, s.x, s.z, s.run.site) - soleHeight
}
