import type { Mission } from './mission'
import { clamp, type Flight } from './flight'
import { offset, point, speed } from './navigation'
import { gripLoad } from './rescue'

export const chargeTime = 0.075
export const pulsePeriod = 0.135

// The same body axes place the projectile origins and the pilot's wrist
// targets. Positive side is starboard. The mounts move with both a dive
// and a defensive roll, independently of the sight line.
export function rollAngle(m: Mission) {
  return (m.dodgeSide * m.dodge * Math.PI * 2) / 0.48
}

// Only speed along the sight line flattens the pilot into a dive. A
// sideways dodge, vertical lift or reverse burn must leave the mounts
// upright. Positive sink rate points opposite world height.
export function diveFraction(s: Flight, m: Mission, hold = gripLoad(s, m)) {
  const axis = m.axes.forward
  const forward = clamp((s.vx * axis.x - s.v * axis.h + s.vz * axis.z) / 155, 0, 1)
  // A loaded recovery reaches out into the full slipstream, even
  // when the two pilots are falling together across the line of sight.
  return hold ? forward * (1 - hold) + hold * Math.min(1, speed(s) / 155) : forward
}

export function pulseMount(s: Flight, m: Mission, side: number) {
  const dive = diveFraction(s, m)
  const angle = rollAngle(m)
  // A high port guard and a longer starboard reach keep both discharge
  // lines clear of the shoulders in the trailing camera. Flatten in a dive.
  const port = side < 0
  const right = side * ((port ? 0.506 : 0.474) - 0.012 * dive)
  const height = (port ? 0.611 : 0.285) - (port ? 0.244 : 0.121) * dive
  const x = Math.cos(angle) * right - Math.sin(angle) * height
  const y = Math.sin(angle) * right + Math.cos(angle) * height
  return offset(
    offset(offset(point(), m.axes.right, x), m.axes.up, y),
    m.axes.forward,
    (port ? 0.31 : 0.459) + 0.144 * dive,
  )
}

export function fieldStrength(s: Flight) {
  const m = s.mission
  if (!m?.shield) return 0
  return clamp((s.run.suit.parry - m.shield) / 0.067, 0, 1) * clamp(m.shield / 0.081, 0, 1)
}
