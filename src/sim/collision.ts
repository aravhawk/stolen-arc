import { droneNose } from '../geometry/layout'
import type { Target } from './encounter'
import { STEP, type Flight, suitedMass } from './flight'
import { fanRate, shipFrame, type Pointing } from './gunship'
import type { Mission } from './mission'
import { delta, dot, offset, orient, point, unit, type Frame, type Point } from './navigation'
import { contact, suitRadius } from './shell'
import { penetration } from './visibility'

export type Collision = { time: number; normal: Point; target: Target; speed: number }

function axes(bearing: number, elapsed: number, aim?: Pointing) {
  const frame = shipFrame({ bearing, elapsed })
  if (aim) orient(frame, -aim.yaw, -aim.elevation, 0)
  return frame
}

function partial(t: Target, dt: number) {
  const { previousAim: a, aim: b } = t
  if (!a || !b || dt >= STEP) return a
  const yaw = b.yaw - a.yaw
  const remaining = dt / STEP
  return {
    yaw: b.yaw - Math.atan2(Math.sin(yaw), Math.cos(yaw)) * remaining,
    elevation: b.elevation + (a.elevation - b.elevation) * remaining,
    clear: false,
    aligned: false,
  }
}
const local = (p: Point, f: Frame) => point(dot(p, f.right), dot(p, f.up), -dot(p, f.forward))
const world = (p: Point, f: Frame) =>
  offset(offset(offset(point(), f.right, p.x), f.up, p.h), f.forward, -p.z)

// Transform both endpoints in their own frame to include the wing's
// sweep during a bank and the train of the twin launchers. The visor
// and contact solver both use the actual thickness of the airframe.
export function intercept(
  t: Target,
  before: Point,
  after: Point,
  from: Point,
  to: Point,
  bearing: number,
  elapsed: number,
  dt: number,
  beforeAim?: Pointing,
  afterAim?: Pointing,
): Collision | undefined {
  if (t.hp <= 0 || t.kind === 'seeker' || t.kind === 'strike') return
  const radius = t.kind === 'core' ? 55 : t.kind === 'turbine' ? 16 : t.kind === 'turret' ? 10 : 5
  const x = to.x - after.x,
    h = to.h - after.h,
    z = to.z - after.z
  const dx = from.x - before.x - x,
    dh = from.h - before.h - h,
    dz = from.z - before.z - z
  if (
    Math.abs(x) > radius + Math.abs(dx) ||
    Math.abs(h) > radius + Math.abs(dh) ||
    Math.abs(z) > radius + Math.abs(dz)
  )
    return
  const end = point(x, h, z),
    start = point(x + dx, h + dh, z + dz)
  if (t.kind === 'drone') {
    // Interceptors always face the pilot. Their nose is the
    // closest surface regardless of bank.
    const inward = point(dx, dh, dz)
    const time = penetration(
      dot(inward, inward),
      dot(start, inward),
      dot(start, start) - (droneNose + suitRadius) ** 2,
      0,
    )
    if (time >= 1) return
    const normal = unit(offset(start, inward, -time))
    const speed = dot(inward, normal) / dt
    if (speed > 0) return { time, normal, speed, target: t }
    return
  }
  const a = axes(bearing, elapsed - dt, beforeAim)
  const b = axes(bearing, elapsed, afterAim)
  const p = local(start, a),
    q = local(end, b)
  const omega = t.kind === 'turbine' ? fanRate * (t.side ?? 1) : 0
  const hit = contact(t.kind, p, q, (elapsed - dt) * omega, dt * omega)
  if (!hit) return
  const speed = hit.closing / dt
  if (speed <= 0) return
  const n = world(hit.normal, a)
  const normal = unit(offset(n, delta(n, world(hit.normal, b)), hit.time))
  return { time: hit.time, normal, speed, target: t }
}

// Targets have just moved. Their measured velocity gives the previous
// centre, even on a tick where a mount is torn free.
export function collision(s: Flight, m: Mission, from: Point, dt = STEP) {
  let first: Collision | undefined
  for (const t of m.targets) {
    const hit = intercept(
      t,
      offset(t, t.velocity, -dt),
      t,
      from,
      s,
      m.bearing,
      m.elapsed,
      dt,
      partial(t, dt),
      t.aim,
    )
    if (hit && (!first || hit.time < first.time)) first = hit
  }
  return first
}

export const bumperSpeed = 14

// Resolve just the closing component in the moving surface frame.
// Sliding across a wing keeps the tangential part of the velocity.
// Armor absorbs 72 kJ per point, with a compliant low-speed bumper.
export function rebound(s: Flight, from: Point, hit: Collision, protectedByField: boolean, dt = STEP) {
  const { time, normal, speed } = hit
  const center = offset(from, delta(from, s), time)
  const at = offset(center, normal, -suitRadius)
  const restitution = protectedByField ? 0.48 : 0.18
  const impulse = speed * (1 + restitution)
  const remaining = dt * (1 - time)
  // Clear the contact by twenty microns. A millimetre-scale push
  // can force the shell into a second surface at an acute seam.
  const skin = 0.00002
  const shift = impulse * remaining + skin
  s.vx += normal.x * impulse
  s.v -= normal.h * impulse
  s.vz += normal.z * impulse
  s.x += normal.x * shift
  s.h += normal.h * shift
  s.z += normal.z * shift
  const absorbed = 0.5 * suitedMass * speed * speed * (1 - restitution * restitution)
  return {
    at,
    resume: offset(center, normal, skin),
    remaining,
    loss: speed < bumperSpeed ? 0 : Math.max(1, Math.round(absorbed / 72000)),
  }
}

// A grazing hit can still carry the suit several metres along the
// surface before this tick ends. Sweep the remaining displacement
// against every station, including the one that just deflected us.
export function ricochet(s: Flight, m: Mission, start: Point, first: Collision) {
  const arrival = point(s.x, s.h, s.z)
  let hit: Collision | undefined = first
  let from = start,
    dt = STEP,
    loss = 0
  let strongest = first,
    age = 0,
    slide = point(),
    location: Point | undefined
  for (let i = 0; hit && i < 8; i++) {
    const bounce = rebound(s, from, hit, !!m.shield, dt)
    if (!location || hit.speed > strongest.speed) {
      strongest = hit
      location = bounce.at
      age = bounce.remaining
      const relative = delta(hit.target.velocity, point(s.vx, -s.v, s.vz))
      slide = offset(relative, hit.normal, -dot(relative, hit.normal))
    }
    loss += bounce.loss
    from = bounce.resume
    dt = bounce.remaining
    hit = dt > 1e-7 ? collision(s, m, from, dt) : undefined
  }
  if (hit) {
    // A tight seam can consume every iteration. Ride the last safe
    // point in the station frame instead of tunnelling through a lip.
    const t = first.target
    const reference = axes(m.bearing, m.elapsed - STEP, t.previousAim)
    const final = axes(m.bearing, m.elapsed, t.aim)
    const station = local(delta(offset(t, t.velocity, -STEP), start), reference)
    const contact = offset(station, delta(station, local(delta(t, arrival), final)), first.time)
    Object.assign(s, offset(t, world(contact, final)))
  }
  return {
    at: location!,
    normal: strongest.normal,
    speed: strongest.speed,
    velocity: strongest.target.velocity,
    slide,
    age,
    loss,
  }
}
