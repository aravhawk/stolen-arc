import * as T from 'three'
import { powered, steering, type Flight } from '../sim/flight'
import type { Pilot } from './pilot'
import { palmOutlets } from './suit/limbs'

const { clamp, smoothstep } = T.MathUtils
const origin = new T.Vector3(),
  direction = new T.Vector3()
const axisX = new T.Vector3(1, 0, 0)
const rotation = new T.Quaternion(),
  correction = new T.Quaternion()
const x = new T.Vector3(),
  y = new T.Vector3(),
  z = new T.Vector3()
const palm = new T.Vector3(),
  normal = new T.Vector3()

// A ray needs to clear the moving silhouette even during the wrist
// stroke. Cover each rigid link and both cassette wells.
const bounds = Array.from({ length: 32 }, () => new T.Vector4())
let count = 0
function cover(bone: T.Object3D, h: number, radius: number, depth = 0, side = 0) {
  origin.set(side, h, depth).applyMatrix4(bone.matrixWorld)
  bounds[count++].set(origin.x, origin.y, origin.z, radius)
}

function silhouette(p: Pilot, active: number) {
  count = 0
  p.torso.updateWorldMatrix(true, false)
  p.head.updateWorldMatrix(false, false)
  cover(p.torso, 0.13, 0.265)
  cover(p.torso, -0.046, 0.235)
  cover(p.torso, -0.205, 0.2)
  cover(p.head, 0, 0.19)
  for (let i = 0; i < 2; i++) {
    const arm = p.arms[i],
      elbow = p.bones[i],
      thigh = p.legs[i],
      shin = p.bones[5 + i]
    arm.updateWorldMatrix(false, false)
    cover(arm, 0, 0.158)
    if (i !== active) {
      elbow.updateWorldMatrix(false, false)
      for (let k = 1; k <= 2; k++) cover(arm, -0.15 * k, 0.126)
      for (let k = 1; k <= 3; k++) cover(elbow, -0.127 * k, 0.13)
    }
    thigh.updateWorldMatrix(false, false)
    shin.updateWorldMatrix(false, false)
    for (let k = 0; k <= 3; k++) cover(thigh, -0.14 * k, 0.186)
    for (let k = 1; k <= 3; k++) cover(shin, -0.145 * k, 0.14)
    cover(shin, -0.507, 0.172, 0.07)
    const sign = i ? -1 : 1
    cover(p.torso, 0.021, 0.137, -0.133, sign * 0.105)
    cover(p.torso, 0.191, 0.128, -0.144, sign * 0.12)
  }
}

// Signed squared clearance, measured ahead of the exit plane only.
function gap(from: T.Vector3, axis: T.Vector3, center: T.Vector4 | T.Vector3, radius: number) {
  const a = center.x - from.x,
    b = center.y - from.y,
    c = center.z - from.z
  const distance = Math.max(0, a * axis.x + b * axis.y + c * axis.z)
  return a * a + b * b + c * c - distance * distance - radius * radius
}
function clearance(from: T.Vector3, axis: T.Vector3) {
  let free = 0.043
  for (let i = 0; i < count; i++) free = Math.min(free, gap(from, axis, bounds[i], bounds[i].w))
  return free
}

const circle = Array.from({ length: 60 }, (_, i) => {
  const angle = ((i - 30) * Math.PI) / 30
  return new T.Vector2(Math.sin(angle), Math.cos(angle))
})
const shoulder = new T.Vector3(),
  outward = new T.Vector3(),
  other = new T.Vector3()
const upper = new T.Vector3(),
  lower = new T.Vector3(),
  bend = new T.Vector3(),
  exit = new T.Vector3()
const humerus = new T.Vector3(),
  forearm = new T.Vector3()
const rise = new T.Vector3()
const basis = new T.Matrix4()

// Every radial direction perpendicular to the requested exhaust gives
// a possible wrist position. Keep the outlet's machined cant, then
// choose a clear elbow with the least change in forearm twist.
function aim(p: Pilot, i: number, flare: number, pair: boolean, state: Bearing) {
  const joint = p.bones[i],
    side = i ? -1 : 1
  const tip = palmOutlets[i].normal,
    cant = -tip.y,
    span = Math.abs(tip.x)
  silhouette(p, i)
  shoulder.setFromMatrixPosition(p.arms[i].matrixWorld)
  outward.setFromMatrixColumn(p.torso.matrixWorld, 0).multiplyScalar(side)
  const length = joint.position.length()
  if (pair) other.set(0, -0.312, 0).applyMatrix4(p.bones[0].matrixWorld)

  rise.setFromMatrixColumn(p.torso.matrixWorld, 1)
  let best = -Infinity,
    twist = 0,
    chosen = circle[0]
  for (const arc of circle) {
    const radial = arc.x
    upper.set(direction.z * radial, -arc.y, -direction.x * radial)
    lower.copy(upper).multiplyScalar(span).addScaledVector(direction, cant)
    upper.multiplyScalar(0.71).addScaledVector(outward, 1.5)
    upper.y -= 0.13
    upper.z += 0.24 - 0.365 * flare
    upper.normalize()
    const flex = upper.dot(lower)
    if (flex > 0.99 || flex < -0.37) continue
    bend.copy(shoulder).addScaledVector(upper, length)
    exit.copy(bend).addScaledVector(lower, 0.312)
    let free = clearance(exit, direction)
    // The second arm must not move across the first jet either.
    if (pair)
      free = Math.min(
        free,
        gap(other, direction, bend, 0.127),
        gap(other, direction, exit, 0.127),
        gap(other, direction, origin.lerpVectors(bend, exit, 0.5), 0.127),
      )

    x.crossVectors(lower, upper).normalize()
    y.copy(lower).negate()
    z.crossVectors(x, y)
    palm
      .copy(direction)
      .addScaledVector(y, cant)
      .multiplyScalar(-side / span)
    const roll = Math.atan2(-palm.dot(z), palm.dot(x))
    // Prefer bent elbows outboard and below the shoulder. The cap
    // normals point away from the ribs even when the pilot rolls.
    let score =
      Math.min(1, free / 0.017) +
      arc.y * 0.67 -
      (0.12 + flare * 0.28 + 0.39 * direction.z) * radial * side -
      0.041 * upper.dot(outward) -
      0.1 * Math.abs(flex - 0.64) -
      0.085 * roll * roll
    const lateral = x.dot(outward) * side,
      top = x.dot(rise) * side
    score += 0.34 * Math.min(0.58, lateral) + 0.28 * Math.min(0.83, top) - 3 * Math.max(0, 0.12 - lateral)
    if (free < 0) score -= 3
    if (state.active) score += 0.47 * arc.dot(state.arc) - 0.2 * Math.abs(roll - state.twist)
    if (score <= best) continue
    best = score
    twist = roll
    chosen = arc
    humerus.copy(upper)
    forearm.copy(lower)
  }
  if (best === -Infinity) return
  state.arc = chosen
  state.twist = twist
  // Local -Y follows the bone. Split pronation between the rotating
  // cuff and palm so the wrist doesn't have to turn through 180 degrees.
  const offset = Math.atan2(-joint.position.z, -joint.position.y)
  x.crossVectors(forearm, humerus).normalize()
  y.copy(humerus).negate()
  z.crossVectors(x, y)
  rotation.setFromRotationMatrix(basis.makeBasis(x, y, z))
  rotation.premultiply(p.torso.getWorldQuaternion(correction).invert())
  p.arms[i].quaternion.copy(rotation).multiply(correction.setFromAxisAngle(axisX, -offset))
  const pitch = offset - Math.acos(clamp(humerus.dot(forearm), -1, 1))
  joint.rotation.set(pitch, 0.64 * twist, 0)
  // Let the elbow swivel in the upper sleeve. The shoulder cap stays
  // on the outboard side of the deltoid, leaving the breastplate and
  // brake panels clear. Equal inverse rotations keep the palm on aim.
  const arm = p.arms[i].quaternion
  y.copy(joint.position).normalize()
  x.copy(axisX).applyQuaternion(arm)
  upper.copy(y).applyQuaternion(arm)
  z.set(1, side * 0.05, 0).addScaledVector(upper, -(upper.x + upper.y * side * 0.05))
  const sweep = Math.atan2(upper.dot(palm.crossVectors(x, z)), x.dot(z))
  const travel = Math.sign(sweep) * clamp(Math.abs(sweep) - 0.45, 0, 2.45)
  correction.setFromAxisAngle(y, travel)
  arm.multiply(correction)
  joint.quaternion.premultiply(correction.invert())

  p.wrists[i][0].rotation.set(0, 0.36 * twist, 0)
}

// Damping controls small changes. The hard travel limit keeps the hand
// on its path when another safe pose takes over in a roll.
function follow(q: T.Quaternion, goal: T.Quaternion, limit: number, dt: number, snap: boolean) {
  const gap = q.angleTo(goal)
  if (snap || gap < 0.001) q.copy(goal)
  else q.slerp(goal, Math.min((limit * dt) / gap, 1 - Math.exp(-48 * dt)))
  return gap
}

class Bearing {
  private arm = new T.Quaternion()
  private elbow = new T.Quaternion()
  private cuff = new T.Quaternion()
  private wrist = new T.Quaternion()
  arc = circle[0]
  twist = 0
  weight = 0
  active = false
  flow = 0
  charge = 0

  set(p: Pilot, i: number, on: boolean, flare: number, pair: boolean) {
    this.flow = 0
    this.charge = on ? 0.135 : 0
    if (!on) return
    if (!this.active) {
      this.arm.copy(p.arms[i].quaternion)
      this.elbow.copy(p.bones[i].quaternion)
      this.cuff.copy(p.wrists[i][0].quaternion)
      this.wrist.copy(this.cuff)
    }
    aim(p, i, flare, pair, this)
  }
  move(p: Pilot, i: number, on: boolean, dt: number, snap: boolean) {
    if (!on && !this.active) return
    const a = follow(this.arm, p.arms[i].quaternion, 11.2, dt, snap)
    const b = follow(this.elbow, p.bones[i].quaternion, 11.3, dt, snap)
    const c = follow(this.cuff, p.wrists[i][0].quaternion, 10, dt, snap)
    this.weight = snap ? +on : clamp(this.weight + (on ? 1 : -1) * dt * 10, 0, 1)
    this.active = on || this.weight > 0 || Math.max(a, b, c) > 0.041
    p.arms[i].quaternion.copy(this.arm)
    p.bones[i].quaternion.copy(this.elbow)

    // Compensate small attitude changes at the wrist. A large reversal
    // needs a new elbow position before the valve can reopen.
    if (on) {
      p.bones[i].getWorldQuaternion(rotation).invert()
      palm.copy(direction).applyQuaternion(rotation)
      normal.copy(palmOutlets[i].normal).applyQuaternion(this.cuff)
      correction.setFromUnitVectors(normal, palm)
      const angle = 2 * Math.acos(Math.min(1, Math.abs(correction.w)))
      if (angle > 0.46) correction.slerp(rotation.identity(), 1 - 0.46 / angle)
      rotation
        .copy(this.cuff)
        .premultiply(correction)
        .slerp(this.cuff, smoothstep(angle, 0.46, 1.06))
    } else rotation.copy(this.cuff)
    if (snap || !this.active) this.wrist.copy(rotation)
    else this.wrist.rotateTowards(rotation, 13 * dt)
    for (const wrist of p.wrists[i]) wrist.quaternion.copy(this.wrist)
    p.flex(i, -this.weight)
  }
  open(p: Pilot, i: number) {
    silhouette(p, i)
    const wrist = p.wrists[i][0]
    wrist.updateWorldMatrix(true, false)
    const port = palmOutlets[i]
    normal.copy(port.normal).transformDirection(wrist.matrixWorld)
    origin.copy(port.aperture).applyMatrix4(wrist.matrixWorld)
    this.flow = Math.min(
      smoothstep(direction.dot(normal), 0.968, 0.998),
      smoothstep(clearance(origin, normal), 0, 0.002),
    )
    this.charge += 0.66 * this.flow
  }
}

// Slide on the clavicle rails as the arm rises. The outboard edge of
// the cap can approach the chest in a bank before the wrist is live.
function floatCap(arm: T.Group, side: number, weight: number) {
  x.set(side, 0, 0).applyQuaternion(arm.quaternion)
  const raised = smoothstep(x.y, 0.25, 0.69)
  const bank = smoothstep(x.z, 0.04, 0.346)
  const sweep = clamp(0.92 - x.x * side, 0, 1) * raised
  const travel = Math.max(
    0.029 * weight,
    (0.02 + 0.034 * bank) * sweep,
    0.048 * smoothstep(x.z, 0.326, 0.743),
  )
  arm.position.x = side * Math.max(side * arm.position.x, 0.266 + travel)
  arm.position.y = Math.max(arm.position.y, 0.216 + Math.max(0.022 * weight, 0.034 * sweep))
}

export class Steering {
  readonly left = new Bearing()
  readonly right = new Bearing()
  get active() {
    return this.left.active || this.right.active
  }
  reset() {
    for (const hand of [this.left, this.right]) {
      hand.active = false
      hand.charge = hand.flow = hand.weight = 0
    }
  }
  // Carry the last steering path through load transfer. A weapon
  // command speeds up the release and seats the wrist before ignition.
  release(p: Pilot, extension: number, dt: number) {
    const readiness = smoothstep(extension, 0.05, 0.968)
    const travel = dt * (1.3 + readiness * (3 + readiness * 6))
    for (const [i, hand] of [this.left, this.right].entries()) {
      if (!hand.active) continue
      hand.flow = hand.charge = 0
      hand.move(p, i, false, travel, readiness >= 1)
      floatCap(p.arms[i], i ? -1 : 1, hand.weight)
    }
  }
  update(p: Pilot, s: Flight, flare: number, dt: number, snap = false) {
    if (!s.boost && !this.active && !flare) return
    const port = powered(s, 0),
      starboard = powered(s, 1)
    const left = (s.boost === -1 || s.boost === 2) && port
    const right = s.boost > 0 && starboard
    const force = steering(s, port && starboard)
    // +Z is forward in the simulation and aft in the renderer.
    direction.set(-force.x, 0, force.z).normalize()
    this.left.set(p, 0, left, flare, false)
    this.right.set(p, 1, right, flare, left)
    this.left.move(p, 0, left, dt, snap)
    this.right.move(p, 1, right, dt, snap)
    if (port) floatCap(p.arms[0], 1, this.left.weight)
    if (starboard) floatCap(p.arms[1], -1, this.right.weight)
    if (left) this.left.open(p, 0)
    if (right) this.right.open(p, 1)
  }
}
