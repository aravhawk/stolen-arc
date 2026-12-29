import { STEP, type Flight } from '../sim/flight'
import * as T from 'three'
import { catchSpeed, reachDistance, reefing, releasing, releaseTime, type Crew } from '../sim/rescue'
import { outline } from './canopy'

const { smoothstep, lerp } = T.MathUtils

// A nearby carrier can accept the final approach before the pilot has
// rolled out of pursuit. Keep the turn on the same clock across that boundary.
export const turnTime = 1.35
export function turnAge(s: Flight) {
  const m = s.mission
  const start = m?.returnAt
  return start !== undefined ? (s.ticks - start) * STEP : m?.phase === 'return' ? m.elapsed : Infinity
}

// Unfold the legs before guidance releases the pilot inside the 29 m
// handover sphere. The flight director still owns the velocity vector.
export function landingStance(s: Flight) {
  const m = s.mission
  if (m?.phase !== 'return') return m?.phase === 'deck' ? 1 : 0
  const a = m.approach!
  return 1 - smoothstep(Math.hypot(s.x - a.x, s.h - a.h, s.z - a.z), 32, 129)
}

const overheadView = (slope = 0) => smoothstep(slope, 0.6, 0.8)

export function recoveryRise(crew?: Crew) {
  if (!crew || crew.age >= releaseTime + 0.27) return 0
  return (
    overheadView(crew.grip?.overhead) *
    smoothstep(crew.age, 0.31, 0.49) *
    (1 - smoothstep(crew.age, releaseTime, releaseTime + 0.27))
  )
}

// Blend out of chase only at catchable speeds. A fast crossing
// should not swing the view from one horizon to the other.
export function recoveryView(
  camera: T.PerspectiveCamera,
  s: Flight,
  q: T.Quaternion,
  gripSide: T.Vector3,
  dt: number,
  chaseZ: number,
  overhead: number,
) {
  const m = s.mission!
  const crew = releasing(m)
  const p = crew ?? m.pod
  if (!p) {
    gripSide.setScalar(0)
    return
  }
  const d = new T.Vector3(p.x - s.x, p.h - s.h, s.z - p.z)
  if (!crew && d.lengthSq() >= reachDistance * reachDistance) {
    gripSide.setScalar(0)
    return
  }
  const k = crew
    ? 1 - smoothstep(crew.age, releaseTime - 0.32, releaseTime)
    : (1 - smoothstep(d.length(), 1.85, reachDistance)) *
      (1 - smoothstep(Math.hypot(s.vx - p.vx, s.v - p.v, s.vz - p.vz), catchSpeed, 2 * catchSpeed))
  if (k <= 0) return
  const up = new T.Vector3(0, 1, 0).applyQuaternion(q)
  const side = new T.Vector3().crossVectors(d, up)
  if (side.lengthSq() < 0.025) side.set(1, 0, 0).applyQuaternion(q)
  side.normalize()
  const dive = overheadView(p.grip?.overhead)
  const hand = p.grip?.hand === 1 ? 1 : -1
  // Pick the same side as the overhead shot at first reach.
  // Interpolating from the other shoulder hides the clasp behind the helmet.
  if (gripSide.lengthSq() < 0.1) {
    const from = dive ? new T.Vector3(hand, 0, 0).applyQuaternion(q) : camera.position
    if (side.dot(from) < 0) side.negate()
    gripSide.copy(side)
  } else {
    if (side.dot(gripSide) < 0) side.negate()
    gripSide.lerp(side, 1 - Math.exp(-dt * 7)).normalize()
  }
  const center = d
    .clone()
    .multiplyScalar(0.5)
    .addScaledVector(up, -0.192 + 0.102 * dive)
  // Pull back as the pilot loses altitude relative to the suit.
  // Allow enough room above the grip for the shoulders and head.
  const distance = 3.26 + (Math.hypot(d.dot(up), 0.36) - 0.36) * 1.52
  const loaded = crew ? 1 - smoothstep(crew.age, 0.028, 0.274) : 1
  const position = center.clone().addScaledVector(gripSide, distance).addScaledVector(up, 0.79)
  if (dive) {
    // Look past the hand taking the load. Stay above the pilot's
    // shoulder plane throughout the blend back to chase.
    const sight = new T.Vector3(
      hand * lerp(0.714, 0.617, loaded),
      lerp(1.16, 0.978, loaded),
      lerp(0.466, -0.127, loaded),
    )
      .applyQuaternion(q)
      .setLength(3.24 + (distance - 3.26) * 0.72)
      .add(center)
    position.lerp(sight, dive)
  }
  const rot = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(position, center, up))

  // Orbit the pair, never cutting a chord through the suit. In a dive
  // blend the offsets in camera space so the pilot stays in frame as
  // the sight turns through the line of pull.
  const target = new T.Vector3(0, 0, -chaseZ).applyQuaternion(q).add(camera.position)
  const range = lerp(chaseZ, position.distanceTo(center) + overhead, k)
  if (dive && k < 1) {
    const start = target.clone().applyQuaternion(camera.quaternion.clone().invert())
    const end = center.clone().applyQuaternion(rot.clone().invert())
    camera.quaternion.slerp(rot, k)
    target.lerp(center, k).lerp(start.lerp(end, k).applyQuaternion(camera.quaternion), dive)
  } else {
    camera.quaternion.slerp(rot, k)
    target.lerp(center, k)
  }
  camera.position.set(0, 0, range).applyQuaternion(camera.quaternion).add(target)
  camera.rotateZ(0.113 * k)
  camera.fov += (46 - camera.fov) * k
  frameRecovery(camera, d, up, k, crew)
}

function softEdge(a: number, b: number, width: number) {
  const excess = Math.max(0, width - Math.abs(a - b))
  return Math.max(a, b) + (excess * excess) / (4 * width)
}

// Find the additional range needed to fit both bodies and the wing.
// Support radii are measured normal to each frustum plane.
function frameRecovery(
  camera: T.PerspectiveCamera,
  separation: T.Vector3,
  suitUp: T.Vector3,
  mix: number,
  crew?: Crew,
) {
  const dive = crew ? overheadView(crew.grip?.overhead) * smoothstep(crew.age, 0.047, 0.165) : 0
  const weight = lerp(
    smoothstep(mix, 0.185, 0.92),
    1 - smoothstep(crew?.age ?? 0, releaseTime - 0.134, releaseTime),
    dive,
  )
  if (!weight) return
  const f = Math.tan((camera.fov * Math.PI) / 360)
  const tx = f * camera.aspect * 0.71,
    ty = f * 0.84
  const kx = Math.hypot(1, tx),
    ky = Math.hypot(1, ty)
  const inv = camera.quaternion.clone().invert()
  const p = new T.Vector3()
  let left = -Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = -Infinity
  function cover(position: T.Vector3, radius: number) {
    p.copy(position).sub(camera.position).applyQuaternion(inv)
    const rx = p.z * tx + kx * radius,
      ry = p.z * ty + ky * radius
    left = softEdge(left, rx - p.x, 0.13)
    right = softEdge(right, rx + p.x, 0.13)
    top = softEdge(top, ry + p.y, 0.12)
    bottom = softEdge(bottom, ry - p.y, 0.12)
  }
  cover(suitUp.clone().multiplyScalar(-0.19), 0.99)
  cover(separation.clone().add(new T.Vector3(0, -0.15, 0)), 0.94)
  if (crew) {
    const span = reefing(crew.age)
    if (span > 0) {
      const yaw = new T.Matrix4().makeRotationY(crew.heading)
      outline(crew.age, span, crew.grip?.overhead ?? 0, (v) =>
        cover(v.applyMatrix4(yaw).add(separation), 0.11),
      )
    }
  }
  // When the chute crosses overhead, frame the excess at the top
  // first. Pull back only for the space that a shift cannot cover.
  if (dive) {
    const x = dive * 0.12 * (softEdge(right, 0, 0.103) - softEdge(left, 0, 0.103))
    const y = dive * 0.26 * (softEdge(top, 0, 0.103) - softEdge(bottom, 0, 0.103))
    camera.translateX(x * weight)
    camera.translateY(y * weight)
    left += x
    right -= x
    bottom += y
    top -= y
  }
  // Reserve a little depth when a wingtip is about to cross a tape.
  // Changing range keeps the contact point steady on the visor.
  const z = softEdge(Math.max(left, right) / tx, Math.max(top, bottom) / ty, 0.42)
  camera.translateZ(weight * softEdge(0, z, 0.63))
}
