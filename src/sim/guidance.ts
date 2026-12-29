import { clearanceTime, reachDistance } from './rescue'
import {
  alignment,
  boots,
  clamp,
  CONE,
  DRIFT_DAMPING,
  G,
  GLIDE_RESPONSE,
  trimRate,
  catchRadius,
  MATCH,
  MAX_OPENING,
  powered,
  projectedArrest,
  PROBE,
  relative,
  SAFE,
  SEAT,
  STEP,
  stoppingDistance,
  TRIM_RESPONSE,
  type Flight,
} from './flight'
import { radius as landingRadius } from './sites'
import { station } from './footprint'
import { projectedFlare, releasePoint } from './landing'
import { advection, windAt } from './wind'
import { clearance, deck, delta, dot, norm, offset, surface, type Point } from './navigation'

// Keep the pilot inside the inhibited firing arc until the risers clear.
// The same envelope safes the gauntlet jets and declutters the sight.
export function reaching(s: Flight) {
  const m = s.mission
  if (!m || m.phase !== 'combat') return false
  return !!(
    (m.chute && m.chute.age < clearanceTime) ||
    (m.pod && relative(s, m.pod).distance < reachDistance)
  )
}

// The lead solution uses inertial velocities. Bolt speed is measured in
// world space too, so the shooter's velocity is not added a second time.
export function lead(s: Flight, target: Point, velocity: Point) {
  const r = delta(s, target)
  const a = dot(velocity, velocity) - s.run.suit.velocity ** 2
  const b = dot(r, velocity)
  const c = dot(r, r)
  const det = b * b - a * c
  if (det < 0) return
  const t = c / (Math.sqrt(det) - b)
  return t > 0 && t <= 4 ? offset(target, velocity, t) : undefined
}

// Compare the target with the pilot's predicted hands-off drift, so that
// releasing the key at the director cue arrests motion on the centreline.
export function solution(s: Flight) {
  let best: Flight['parts'][number] | undefined
  let cost = Infinity
  for (const part of s.parts) {
    if (part.locked || part.h <= 0) continue
    const next = Math.hypot(s.x - part.x, s.h - part.h, s.z - part.z) + (part.cooldown ? 21 : 0)
    if (next >= cost) continue
    cost = next
    best = part
  }
  if (best) return approach(s, best, relative(s, best))
}

// Keep the nearest bearing for navigation until braking must take
// precedence. Give an overtaken part every chance to return, even at
// maximum drag, but never ask for an impossible flare during an arrest.
export function dropCue(s: Flight) {
  const focus = solution(s)
  if (!boots(s)) return { focus, braking: false }
  if (!focus) return { focus, braking: true }
  const { available: margin } = ignition(s)
  const braking = margin < Math.max(95, s.v * 1.9)
  // When the current engines can no longer save the drop, an imminent
  // core or second boot can still bring the stop inside the envelope.
  const upgrade = focus.part.id === 3 || focus.part.id >= 5
  const window = s.h - stoppingDistance(s.v, 2)
  const rescue = margin < 0 && upgrade && window > s.v * Math.max(0.3, focus.gap / MATCH)
  const committed = braking && (s.thrust || s.relighting || (!rescue && margin <= Math.max(6, s.v * 0.7)))
  const minimumSink = powered(s, 2) ? 34 : 50
  const time = s.h / minimumSink
  const closing = Math.max(0, focus.part.v - minimumSink)
  const behind = -focus.r.y > closing * time + PROBE + SEAT
  if (committed || (behind && braking)) return { focus: undefined, braking: true }
  return { focus, braking }
}


function approach(s: Flight, part: Flight['parts'][number], r: ReturnType<typeof relative>) {
  // Both bodies share entry deceleration. The excess over 75 - 64 m/s
  // decays under trim drag. Use the shorter, constant-speed transit time
  // as a conservative estimate of how long that drag has to act.
  const trim = trimRate(s)
  const sink = s.v - part.v
  const time = Math.max(0, r.y - PROBE - SEAT) / Math.max(trim, sink)
  const contactSpeed = trim + (sink - trim) * Math.exp(-TRIM_RESPONSE * time)
  // Integrate the wind forcing up to contact. Beyond two seconds another
  // tuck or flare can materially change the time of arrival.
  const ahead = Math.min(time, 2.25)
  const pilot = advection(s, s.h, s.v, ahead)
  const target = advection(s, part.h, part.v, ahead)
  const air = windAt(s, part.h - part.v * ahead, s.ticks * STEP + ahead)
  // Each body coasts under its own drag. There is no cross-range jet.
  const drift = 1 / DRIFT_DAMPING
  const response = s.overrides?.freeDrift ? 1.7 : GLIDE_RESPONSE
  const x = r.x - (s.vx - air.x) / response + (part.vx - air.x) * drift + target.x - pilot.x
  const z = r.z - (s.vz - air.z) / response + (part.vz - air.z) * drift + target.z - pilot.z
  const cross = Math.hypot(x, z)
  const opening = r.y < 0 && r.closing < 0
  // On a return from above bracing the back plate can make the pilot
  // 30 m/s slower than a module. Advise release before that happens.
  // Reserve 1.2 s of closure for reaction and brake travel, then allow
  // 0.65 g of catch-up acceleration under drag. The lower re-engagement
  // threshold keeps the director from alternating instructions at trim.
  let coast = false
  if (r.y < 0 && !opening) {
    const gain = -sink
    if (r.y >= -PROBE) coast = gain > 3 && r.distance < 11
    else if (powered(s, 2) && cross <= 8) {
      const travel = Math.max(0, -r.y - PROBE - SEAT - 1.2 * Math.max(0, gain))
      const release = Math.sqrt(7 ** 2 + 2 * G * 0.65 * travel)
      coast = gain >= release - 2 * (1 + s.pose)
    }
  }
  const slow = !coast && (opening || r.y < -PROBE || (contactSpeed > MATCH - 1 && r.y < 17))
  const dive = r.y > 31 && sink < MATCH - 1 && cross < r.y * 0.95
  const incidence = alignment(s, part)
  const angle = Math.abs(incidence)
  const gap = r.distance - (PROBE + SEAT)
  const matched =
    !opening &&
    r.speed <= MATCH &&
    (angle <= CONE || r.distance > 11) &&
    !part.cooldown &&
    r.closing >= -MAX_OPENING
  return { part, r, x, z, cross, angle, incidence, gap, matched, slow, dive, coast, contactSpeed }
}

// A cue is an observation for the HUD. Nothing in the integrator
// consumes it. Allow for a short human release delay on a held axis.
export function command(s: Flight, a: ReturnType<typeof approach>) {
  const { x, z, r } = a
  const cue = { x: 0, z: 0, pose: 0 }
  const tolerance = catchRadius(s) * 0.70
  const axis = (error: number, speed: number) =>
    Math.abs(error) > tolerance + Math.max(0, Math.sign(error) * speed) * 0.135 ? Math.sign(error) : 0
  const across = axis(x, s.vx - a.part.vx), along = axis(z, s.vz - a.part.vz)
  const sink = s.v - a.part.v
  if (Math.abs(x) >= Math.abs(z) && across) cue.x = across
  else if (along) cue.z = along
  else cue.x = across
  if (a.coast) return cue
  if (a.r.y < 0 && a.r.closing < 0) cue.pose = -1
  if (a.r.y < 12 && a.r.y > 4 && a.cross > catchRadius(s) && sink > 12) return { x: 0, z: 0, pose: -1 }
  if ((r.y < -1 && sink > -6) || (r.y < 17 && sink > 15)) cue.pose = -1
  else if (!cue.x && !cue.z && r.y > 32 && sink < 14) cue.pose = 1
  return cue
}

export function deckSink(s: Flight) {
  const time = s.ticks * STEP + s.phaseOffset
  return (
    s.v +
    (surface(time, s.x, s.z, s.run.site) -
      surface(time - STEP, s.x - s.vx * STEP, s.z - s.vz * STEP, s.run.site)) /
      STEP
  )
}

export function ignition(s: Flight) {
  const onDeck = s.mission?.phase === 'deck'
  const n = boots(s)
  const h = onDeck ? clearance(s) : s.h
  const stop = stoppingDistance(s.v, n, s.spin)
  // Predict deck heave at the safe-speed crossing, including the slope
  // travelled during the remaining damped horizontal coast.
  const t = Math.max(0, (s.v - SAFE) / (3 * G))
  const time = s.ticks * STEP + s.phaseOffset
  const coast = (1 - Math.exp(-6 * t)) / 6
  const heave = onDeck
    ? surface(time + t, s.x + s.vx * coast, s.z + s.vz * coast, s.run.site) -
      surface(time, s.x, s.z, s.run.site)
    : 0
  const required = stop + heave
  const margin = h - required
  // The physical stop is the conservative reference. Contact is allowed
  // at SAFE relative to the deck, or SAFE above the sea on an escape.
  const forecast = onDeck ? { available: projectedFlare(s, h), cutouts: 0 } : projectedArrest(s, n)
  return { h, required, margin, ...forecast, ratio: clamp(required / Math.max(0.01, h), 0, 1) }
}

export const cruise = 340
// Once the approach director is braking, extra boost can no longer
// change the intercept. Indicate the same cutover on the fuel scale.
export function approachVector(s: Flight, target: Point) {
  const r = delta(s, target)
  const distance = norm(r)
  const limit = Math.min(Math.sqrt(2 * 169 * distance), distance * 1.48)
  return { r, distance, limit }
}

// During the transfer, aim for the central four metres to leave room
// for drift. On final only call for corrections outside the landing zone.
export function recoveryCue(s: Flight) {
  const target = s.mission?.phase === 'return' ? s.mission.approach : undefined
  const radius = landingRadius(s.run)
  const plane = deck(s.ticks * STEP + s.phaseOffset, s.run.site)
  const aim = target ? station(target.x, target.z, plane) : releasePoint(s)
  const here = target ? aim : station(s.x, s.z, plane)
  const error = Math.hypot(aim.x, aim.aft)
  const trim = target ? Math.min(4, radius) : radius
  // Keep the independent axis deadbands inside the circular gate.
  const axis = 0.57 * trim
  const x = error > trim && Math.abs(aim.x) > axis ? -Math.sign(aim.x) : 0
  const z = error > trim && Math.abs(aim.aft) > axis ? Math.sign(aim.aft) : 0
  return { target, radius, here, aim, error, x, z }
}
