import { barrel, stations, type Station } from '../geometry/layout'
import { soundSpeed } from './air'
import { clamp } from './flight'
import { delta, dot, frame, norm, offset, orient, type Frame, type Point } from './navigation'
import type { Mission } from './mission'

export { barrel, stations, type Station }

// The nose of the oncoming ship points opposite the pilot's approach
// axis. Flight, hit registration and the render rig all use this frame.
export function shipFrame({ bearing, elapsed: t }: Pick<Mission, 'bearing' | 'elapsed'>) {
  const axes = frame()
  const yaw = 0.314 * Math.sin(t * 0.48)
  const pitch = 0.061 * Math.sin(t * 0.79)
  const bank = 0.173 * Math.sin(t * 0.91)
  orient(axes, bearing + yaw, pitch, bank)
  return axes
}

export type Arrival = { level: number; pan: number }
export type Breakup = { at: Point; axes: Frame; velocity: Point; age: number; arrival?: Arrival }

// Light reaches the visor immediately. The acoustic front expands from
// the original rupture, not the moving wreck. A supersonic pilot can
// outrun it, then meet it while turning home. For a linear lapse rate the
// straight-path transit speed is the arithmetic mean of the endpoint speeds.
export function pressureFront(ear: Point, m: Mission) {
  const hull = m.wreck
  if (!hull || hull.arrival) return
  const r = delta(ear, hull.at)
  const d = norm(r)
  const c = (soundSpeed(ear.h) + soundSpeed(hull.at.h)) / 2
  if (d > hull.age * c) return
  const pan = dot(m.axes.right, r) / Math.max(1, d)
  // Finite source radius avoids singular levels on a direct collision.
  hull.arrival = { level: 126 / Math.hypot(d, 126), pan: clamp(pan, -1, 1) }
  m.cues.push('pressure')
}

// Retain the airframe at separation. The mission can change course,
// reset the wave clock and remove the target in the very same tick.
export function separate(m: Mission, hull: Point & { velocity: Point }): Breakup {
  const { x, h, z } = hull
  return { at: { x, h, z }, axes: shipFrame(m), velocity: { ...hull.velocity }, age: 0 }
}

// Fuel trunk positions in the ship frame, followed by ignition delay
// and radius in metres. The model's nose points against the flight axis.
const tanks = [
  [-7, 2, 15, 0.042, 12],
  [10, -1.8, 9, 0.135, 16],
  [-18, 1.5, -1.8, 0.233, 9],
  [3, 0.5, 21, 0.31, 8],
]
export function vent(m: Mission, dt: number) {
  const hull = m.wreck
  if (!hull) return
  const previous = hull.age
  hull.age += dt
  if (hull.age > 6) m.wreck = undefined
  if (previous > 0.31) return
  const { right, up, forward } = hull.axes
  for (const [x, y, z, delay, size] of tanks) {
    if (previous >= delay || hull.age < delay) continue
    const center = offset(hull.at, hull.velocity, delay)
    const at = offset(offset(offset(center, right, x), up, y), forward, -z)
    m.blasts.push({ ...at, age: hull.age - delay, size })
  }
}

export function onWing(axes: Frame, center: Point, kind: Station, side: number) {
  const { x, h } = stations[kind]
  return offset(offset(center, axes.right, x * side), axes.up, h)
}

export function patrol(origin: Point, t: number) {
  return {
    x: origin.x + Math.sin(t * 0.42) * 29,
    h: origin.h + Math.sin(t * 0.7) * 7,
    z: origin.z + Math.sin(t * 0.3) * 25,
  }
}

// The rotating launcher cannot elevate through the underside of the
// wing. The seeker begins free flight just beyond the muzzle.
export const fanRate = 18
export type Pointing = { yaw: number; elevation: number; clear: boolean; aligned: boolean }
type Mount = Point & { side?: number; aim?: Pointing }

function ceiling(yaw: number, side = 1) {
  // The launcher must depress as it trains inboard over the keel or
  // outboard under its turbine. The belly extends farther toward the nose.
  const lateral = side * Math.sin(yaw)
  const keel = clamp((-lateral + 0.204 * Math.cos(yaw) - 0.379) / 0.333, 0, 1)
  const pod = clamp((lateral - 0.692) / 0.247, 0, 1)
  return 0.097 - 0.389 * keel - 0.208 * pod
}

// Limit the gimbal rates before enforcing the mechanical stop for this
// azimuth. Take the short turn through ±π. Never fire during a slew.
export function slewGun(axes: Frame, mount: Mount, target: Point, dt: number): Pointing {
  const { aim } = mount
  const d = delta(mount, target)
  // Inhibit traverse inside the guard radius. A close pass must not
  // let a tracking barrel crush the pressure shell against the keel.
  if (aim && dot(d, d) < (barrel + 1.1) ** 2) return { ...aim, clear: false, aligned: false }
  const x = dot(d, axes.right),
    z = -dot(d, axes.forward)
  const azimuth = Math.atan2(x, z)
  const traverse = dt * 2.8
  const raise = dt * 1.8
  const error = aim ? azimuth - aim.yaw : 0
  const turn = Math.atan2(Math.sin(error), Math.cos(error))
  const aligned = Math.abs(turn) <= traverse
  const yaw = aim && !aligned ? aim.yaw + clamp(turn, -traverse, traverse) : azimuth
  const command = Math.atan2(dot(d, axes.up), Math.hypot(x, z))

  const pitch = aim ? clamp(command, aim.elevation - raise, aim.elevation + raise) : command
  const elevation = clamp(pitch, -1.32, ceiling(yaw, mount.side))
  // The warning starts on radar acquisition. Release still waits for
  // both servos to settle, even when the warning clock has run out.
  const clear = command >= -1.32 && command <= ceiling(azimuth, mount.side) && dot(d, d) > barrel * barrel
  return { yaw, elevation, clear, aligned: aligned && command === elevation }
}

export function train(axes: Frame, mount: Mount, target: Point) {
  const { yaw, elevation, clear } = mount.aim ?? slewGun(axes, mount, target, 0)
  const cos = Math.cos(elevation)
  const direction = offset(
    offset(offset({ x: 0, h: 0, z: 0 }, axes.right, cos * Math.sin(yaw)), axes.up, Math.sin(elevation)),
    axes.forward,
    -cos * Math.cos(yaw),
  )
  return { yaw, elevation, clear, muzzle: offset(mount, direction, barrel) }
}
