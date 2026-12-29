import { soundSpeed } from '../sim/air'
import { clamp } from '../sim/flight'

// Use loss of speed, not total acceleration. A hard turn at constant
// airspeed or a sustained boost should leave the wrist jets idle.
export function trimDemand(
  speed: number,
  deceleration: number,
  spread: number,
  landing: number,
  altitude = 0,
) {
  const load = clamp((deceleration - 4) / 95, 0, 1)
  return clamp(
    Math.max(load * (0.7 + 0.3 * clamp(speed / soundSpeed(altitude), 0, 1)), spread * 0.68, landing),
    0,
    1,
  )
}

// Critically damped strut. Compression starts at zero with a velocity
// equal to the deck-relative sink rate and cannot exceed 172 mm of travel.
export function suspension(seconds: number, sink: number) {
  const stroke = 0.172
  const velocity = Math.max(0, sink)
  const frequency = Math.max(8.5, velocity / (stroke * Math.E))
  return (velocity * seconds * Math.exp(-frequency * seconds)) / stroke
}

// Failure leaves permanent compression after a short damped rebound.
export function bottomOut(seconds: number, velocity: number) {
  const travel = clamp(0.54 + (velocity - 6) / 18, 0.1, 1)
  const load = Math.min(28, 12 + velocity * 0.32)
  const t = Math.max(0, seconds) * load
  return clamp(travel * (0.83 - 0.83 * Math.cos(t * 1.74) * Math.exp(-0.87 * t)), 0, 1)
}
