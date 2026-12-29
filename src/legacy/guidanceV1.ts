import { clamp, G, STEP, type Flight } from './flight'
import type { Target } from './encounter'
import { ramAcceleration, ramDuration, ramLimit, ramResponse } from '../sim/ram'
import { dot, orient, delta, point, norm, offset, unit, type Point, type Frame } from '../sim/navigation'

const velocity = (s: Flight) => point(s.vx, -s.v, s.vz)
export function guide(f: Frame, d: Point) {
  const toward = dot(f.forward, d)
  const yaw = Math.atan2(dot(f.right, d), toward)
  orient(f, clamp(yaw * 5, -3, 3) * STEP, clamp(dot(f.up, d) * 5, -2.5, 2.5) * STEP, 0)
}
// Convert a requested acceleration to the control velocity used by
// advance(), including its exponential response over one physics tick.
const controlGain = 1 / (1 - Math.exp(-STEP * ramResponse))
// The centre of the reachable sphere travels with the current velocity
// and falls under gravity. Seek the first crossing of its expanding
// surface, including transient crossings by fast approaching missiles.
export function pursuit(s: Flight, target: Target, duration = ramDuration) {
  const r = delta(s, target)
  const v = velocity(s),
    relative = delta(v, target.velocity)
  function cost(t: number) {
    const x = r.x + relative.x * t,
      h = r.h + relative.h * t + G * 0.5 * t * t,
      z = r.z + relative.z * t
    const reach = ramAcceleration * 0.5 * t * t
    return x * x + h * h + z * z - reach * reach
  }
  let time = duration
  for (let i = 1; i * STEP <= duration; i++) {
    if (cost(i * STEP) > 0) continue
    let a = (i - 1) * STEP,
      b = i * STEP
    for (let k = 0; k < 9; k++) {
      const mid = (a + b) * 0.5
      if (cost(mid) > 0) a = mid
      else b = mid
    }
    time = b
    break
  }
  const aim = offset(target, target.velocity, time)
  const correction = offset(r, relative, time)
  correction.h += G * 0.5 * time * time
  const desired = offset(v, unit(correction), ramAcceleration * STEP)
  desired.h -= G * STEP
  const speed = norm(desired)
  const next = speed > ramLimit ? offset(point(), desired, ramLimit / speed) : desired
  return { aim, time, velocity: offset(v, delta(v, next), controlGain) }
}
