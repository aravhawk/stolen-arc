import { catchRadius, catchSpeed, handover, clearanceTime, reachWeight, type Grip } from '../sim/rescue'
import * as T from 'three'
import type { Pilot } from './pilot'
import { clamp } from '../sim/flight'

import { aim } from './joint'
import { loadPath } from './loadPath'
import { pullLength as knuckles } from './suit/glove'
// Shift the shoulder around the harness, keeping the centre of mass on
// its trajectory. The shoulder, harness and rescuer form a triangle.
// Aim at first contact during approach so the torso never snaps around
// while the two pilots are still several metres apart.
function tensionPose(crew: T.Group, sleeve: T.Object3D, shoulder: T.Vector3, weight: number) {
  const body = sleeve.parent!
  const arm = sleeve.position.clone().applyQuaternion(body.quaternion)
  const target = crew.worldToLocal(shoulder.clone())
  const distance = crew.position.length()
  if (distance > catchRadius)
    target.addScaledVector(crew.worldToLocal(new T.Vector3()), catchRadius / distance - 1)
  const span = 0.319 + 0.309 + 2 * knuckles - 0.018
  if (arm.distanceToSquared(target) <= span * span) return
  const cosine = (arm.lengthSq() + target.lengthSq() - span * span) / (2 * arm.length() * target.length())
  const angle = arm.angleTo(target) - Math.acos(clamp(cosine, -1, 1))
  const axis = arm.cross(target)
  if (axis.lengthSq() < 1e-12) return
  axis.normalize()
  body.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(axis, angle * weight))
}

// The two elbows occupy opposite sides of the line under tension.
// The suit rolls its elbow out of a steep dive to clear the face seal.
function elbowPlanes(
  pilot: Pilot,
  i: number,
  shoulder: T.Object3D,
  sleeve: T.Object3D,
  a: T.Vector3,
  b: T.Vector3,
  reach: number,
  hold: Grip | undefined,
  time: number,
) {
  const sign = Math.sign(shoulder.position.x)
  const d = b.clone().sub(a).normalize()
  const h = shoulder.parent!.getWorldQuaternion(new T.Quaternion())
  const g = sleeve.parent!.getWorldQuaternion(new T.Quaternion())
  const pole = (side: number, q: T.Quaternion) => {
    const arm = new T.Vector3(0.68 * side, -0.63, -0.42).applyQuaternion(q).projectOnPlane(d)
    if (arm.lengthSq() < 1e-6) arm.set(0, 1, 0).applyQuaternion(q).projectOnPlane(d)
    return arm.normalize()
  }
  const p = pole(sign, h),
    q = pole(Math.sign(sleeve.position.x), g)
  const bend = T.MathUtils.smoothstep(p.dot(q), -0.83, 0.925)
  const turn = sign * bend * T.MathUtils.lerp(1.406, 0.613, T.MathUtils.smoothstep(d.y, -0.74, 0.52))
  const direction = p.applyAxisAngle(d, turn)
  const body = sleeve.parent!
  const path = loadPath(
    a,
    b,
    d,
    direction,
    pilot.bones[i].position.length(),
    sleeve.children[0].position.length(),
    reach,
    [
      [pilot.head.localToWorld(new T.Vector3(0, 0.04, 0)), 0.222],
      [body.children[0].localToWorld(new T.Vector3(0, 0.012, 0.01)), 0.224],
      [pilot.torso.localToWorld(new T.Vector3(0, 0.074, 0.03)), 0.257],
      [body.localToWorld(new T.Vector3(0, 0.092, 0.012)), 0.234],
    ],
    hold,
    time,
  )
  path.first.applyQuaternion(h.invert())
  path.second.applyQuaternion(g.invert())
  return path
}

// Like-handed catches need a quarter turn on each side of the grip.
function clasp(pilot: Pilot, i: number, sleeve: T.Object3D, weight: number, roll: number, twist: number) {
  const hand = pilot.bones[i]
  const side = Math.sign(sleeve.parent!.position.x)
  const turn = (i === 0 ? 1 : -1) === side ? -side * Math.PI * 0.5 * weight : 0
  hand.rotateY(turn + roll * weight)
  sleeve.rotateY(turn + twist * weight)
  // Ignore the field-bracing angle at contact, including on the emitter.
  for (const wrist of pilot.wrists[i]) wrist.quaternion.slerp(neutral, weight)
}
const neutral = new T.Quaternion()

// Track the other face within the pressure collar's travel. Keep some
// of the head's existing motion as the harness takes the load.
function track(head: T.Object3D, other: T.Object3D, weight: number, min: number, max: number) {
  const bearing = head
    .parent!.worldToLocal(other.getWorldPosition(new T.Vector3()))
    .sub(head.position)
    .normalize()
  const forward = Math.max(0.18, bearing.z)
  const yaw = Math.atan2(bearing.x, Math.hypot(bearing.y, forward))
  const pitch = Math.atan2(-bearing.y, forward)
  head.rotation.y = T.MathUtils.lerp(head.rotation.y, clamp(yaw, -0.651, 0.651), weight)
  head.rotation.x = T.MathUtils.lerp(head.rotation.x, clamp(pitch, min, max), weight)
}

// The shoulder can pass through 180 degrees while blending back to free
// flight. Bind the two arcs to this approach until contact or a seek.
const turns = new WeakMap<Grip, { pilot: T.Quaternion; crew: T.Quaternion; at: number }>()
function pathsFor(hold: Grip | undefined, time: number, weight: number) {
  if (!hold || weight >= 1 || time < 0) return
  let turn = turns.get(hold)
  if (!turn || time < turn.at || time - turn.at > 0.08) {
    turn = { pilot: new T.Quaternion(), crew: new T.Quaternion(), at: time }
    turns.set(hold, turn)
  }
  turn.at = time
  return turn
}
export function reachCrew(pilot: Pilot, crew: T.Group, age = -1, hold?: Grip, speed = 0, time = age) {
  const distance = crew.position.length()
  const smooth = T.MathUtils.smoothstep
  const excess = speed / catchSpeed
  const fast = smooth(excess, 1.13, 1.98)
  const released = Math.max(0, age - handover)
  const weight = reachWeight(distance) * (1 - fast) * (1 - smooth(released, 0.065, clearanceTime - handover))
  if (weight <= 0) return

  // Measure the stroke in seconds from full contact. On approach, drive
  // it backwards with range. Leave a gap for the offered glove until
  // the catch is real, and relax the fingers on a fast pass.
  const thumbTravel = 0.023
  const progress =
    age < 0
      ? Math.max(hold ? 0.036 : thumbTravel, (distance - catchRadius) / 4.5, 0.163 * smooth(excess, 1, 1.365))
      : released
  // First unlock the thumbs, then roll the palms apart. Only draw
  // the elbows back when the opposing fingertips clear each other.
  const thumb = smooth(progress, 0, thumbTravel)
  const deflect = 0.061 * smooth(progress, 0.014, 0.049) * (1 - smooth(progress, 0.087, 0.17))
  const pull = knuckles + 0.074 * smooth(progress, 0.041, 0.105) + 0.12 * smooth(excess, 1.18, 1.9)
  const curl = (1 - smooth(progress, 0.084, 0.177)) * smooth(weight, 0.28, 1)
  const p = pilot.torso.worldToLocal(crew.position.clone())
  const i = hold?.hand ?? (p.x < 0 ? 1 : 0)
  const shoulder = pilot.arms[i]
  const body = crew.children[0]
  const a = shoulder.getWorldPosition(new T.Vector3())
  const near = body.worldToLocal(a.clone())
  const sleeve = body.children[hold?.sleeve ?? (near.x < 0 ? 1 : 2)]
  if (hold) tensionPose(crew, sleeve, a, weight)
  track(pilot.head, body.children[0], 0.865 * weight, -0.53, 0.084)
  pilot.fitHelmet()
  track(body.children[0], pilot.head, 0.711 * weight, -0.51, 0.265)
  const b = sleeve.getWorldPosition(new T.Vector3())
  const separation = a.distanceTo(b)
  // Move the virtual meeting point, keeping the actual limb lengths
  // fixed. Leave flexion at the elbows throughout the reach.
  const link = T.MathUtils.lerp(0.612, 0.48, smooth(progress, 0.013, 0.098))
  const reach = Math.max(Math.min(pull, (separation + 0.55) * 0.5), (separation - link) * 0.5)
  const { first, second, grip, roll, twist } = elbowPlanes(
    pilot,
    i,
    shoulder,
    sleeve,
    a,
    b,
    reach,
    hold,
    time,
  )
  const path = pathsFor(hold, time, weight)
  aim(shoulder, pilot.bones[i], grip, reach, weight, false, first, path?.pilot)
  aim(sleeve, sleeve.children[0], grip, reach, weight, false, second, path?.crew)
  const glove = sleeve.children[0] as T.Mesh
  clasp(pilot, i, glove, weight, roll, twist)
  pilot.bones[i].rotateZ(Math.sign(shoulder.position.x) * deflect)
  glove.rotateZ(Math.sign(sleeve.position.x) * deflect)
  // Ease the earlier flight pose back in from the open neutral hand.
  const fan = smooth(progress, 0.18, 0.335)
  if (!fan) pilot.flex(i, curl * (1 - thumb), true, curl * thumb)
  else if (fan < 1) {
    const [closed, spread] = pilot.gloves[i].morphTargetInfluences!
    pilot.flex(i, (closed - spread) * fan)
  }
  glove.morphTargetInfluences![0] = curl * (1 - thumb)
  glove.morphTargetInfluences![1] = curl * thumb
  return { hand: pilot.bones[i], glove }
}
