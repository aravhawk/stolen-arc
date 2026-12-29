import * as T from 'three'
import { clamp } from '../sim/flight'
import type { Grip } from '../sim/rescue'

const paths = new WeakMap<Grip, { pole: T.Vector3; shift: number; age: number }>()

type Clearance = [point: T.Vector3, radius: number]

// Keep the two forearms collinear under tension. Offset the grip a little
// out of the elbow plane if a helmet or harness gets in the way. Projected
// into that plane the upper arms then have lengths u and v. Their sum,
// the shoulder spacing and the doubled reach close a single triangle.
export function loadPath(
  a: T.Vector3,
  b: T.Vector3,
  axis: T.Vector3,
  preferred: T.Vector3,
  left: number,
  right: number,
  reach: number,
  obstacles: Clearance[],
  hold?: Grip,
  age = -1,
) {
  const distance = a.distanceTo(b)
  const grip = a.clone().lerp(b, 0.5)
  const p = new T.Vector3(),
    normal = new T.Vector3(),
    direction = new T.Vector3(),
    across = new T.Vector3()
  const target = new T.Vector3(),
    point = new T.Vector3()
  const span = reach * 2
  const free = Math.min(left, right) ** 2 - ((distance - span) * 0.5) ** 2
  if (free <= 0)
    return {
      grip: grip.lerpVectors(a, b, 0.504),
      first: preferred,
      second: preferred.clone().negate(),
      roll: 0,
      twist: 0,
    }
  const offset = Math.min(0.14, Math.sqrt(free) * 0.91)
  let lowest = Infinity,
    angle = 0,
    shift = 0
  // Keep the same side of the helmet between adjacent load frames.
  // A retry, a seek or a new contact can solve from rest.
  const previous = hold && paths.get(hold)
  const dt = previous ? age - previous.age : -1
  const linked = previous && dt >= 0 && dt < 0.08 ? previous : undefined
  const start = linked
    ? Math.atan2(normal.crossVectors(preferred, linked.pole).dot(axis), preferred.dot(linked.pole))
    : 0
  const range = linked ? dt * 14 : Math.PI
  const min = linked ? clamp(linked.shift - dt * 1.25, -offset, offset) : -offset
  const max = linked ? clamp(linked.shift + dt * 1.25, -offset, offset) : offset

  function trial(turn: number, z: number, save = false) {
    turn = clamp(turn, start - range, start + range)
    z = clamp(z, min, max)
    const u = Math.sqrt(left * left - z * z),
      v = Math.sqrt(right * right - z * z)
    const c = u + v
    const cos = clamp((distance * distance + span * span - c * c) / (2 * distance * span), -1, 1)
    const sin = Math.sqrt(1 - cos * cos)
    p.copy(preferred).applyAxisAngle(axis, turn)
    normal.crossVectors(axis, p)
    direction.copy(axis).multiplyScalar(cos).addScaledVector(p, -sin)
    across
      .copy(axis)
      .multiplyScalar(distance)
      .addScaledVector(direction, -span)
      .multiplyScalar(1 / c)
    target
      .copy(grip)
      .addScaledVector(across, (u - v) * 0.5)
      .addScaledVector(normal, z)
    if (save) {
      if (hold && age >= 0) paths.set(hold, { pole: p, shift: z, age })
      const hinge = (sin * distance) / c
      return {
        grip: target,
        first: across.clone().multiplyScalar(u).addScaledVector(normal, z),
        second: across.clone().multiplyScalar(-v).addScaledVector(normal, z),
        roll: Math.atan2(z, hinge * u),
        twist: Math.atan2(z, hinge * v),
      }
    }
    // Penetration costs much more than moving the elbow. Compare the
    // centreline of the joined forearms with each protected volume.
    let cost = (turn * 0.023) ** 2 + z * z * 0.63
    for (const [o, radius] of obstacles) {
      point.subVectors(o, target)
      point.addScaledVector(direction, -clamp(point.dot(direction), -reach, reach))
      const depth = radius - point.length()
      if (depth > 0) cost += 192 * depth * depth
    }
    if (cost < lowest) {
      lowest = cost
      angle = turn
      shift = z
    }
  }
  trial(0, 0)
  // The ordinary catch is already clear. Search around the line of pull
  // only on obstructed approaches, refining both angles and offsets.
  if (lowest > 0) {
    const steps = linked ? 2 : 8
    let da = range / steps,
      dz = (max - min) * 0.25
    for (let i = -steps; i <= steps; i++) for (let j = 0; j <= 4; j++) trial(start + i * da, min + j * dz)
    for (let k = 0; k < 5; k++) {
      const x = angle,
        y = shift
      da *= 0.5
      dz *= 0.5
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) trial(x + i * da, clamp(y + j * dz, -offset, offset))
    }
  }
  return trial(angle, shift, true)!
}
