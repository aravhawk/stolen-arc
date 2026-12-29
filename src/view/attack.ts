import { balance } from './balance'
import { departure, upperBody } from '../sim/rails'
import * as T from 'three'
import { clamp, STEP, type Flight } from '../sim/flight'
import { fieldStrength, pulseMount, rollAngle } from '../sim/emitters'
import { delta, type Point } from '../sim/navigation'
import type { Pilot } from './pilot'
import { aim } from './joint'
import { palmOutlets, wristLength } from './suit/limbs'

const origin = new T.Vector3()
const vector = (p: Point) => new T.Vector3(p.x, p.h, -p.z)
const plates = palmOutlets.map(({ aperture, normal }) => {
  const frame = new T.Matrix4().lookAt(normal, origin, new T.Vector3(0, -1, 0))
  return { aperture, normal, rest: new T.Quaternion().setFromRotationMatrix(frame).invert() }
})

export function pulseAge(s: Flight) {
  const m = s.mission
  return m?.extension && m.pulseAt !== undefined ? (s.ticks - m.pulseAt) * STEP : Infinity
}
export function pulseFlash(s: Flight) {
  return Math.exp(-48 * pulseAge(s))
}
export function muzzle(pilot: Pilot, i: number) {
  return pilot.wrists[i][1].localToWorld(plates[i].aperture.clone())
}

// Follow the actual palm as the hand folds away after a tap. The flight
// path of a bolt already in the air remains independent of the wrist.
export function bore(pilot: Pilot, i: number) {
  const rotation = pilot.wrists[i][1].getWorldQuaternion(new T.Quaternion())
  return plates[i].normal.clone().applyQuaternion(rotation)
}

// The face of the coil reaches 224 mm ahead of the sternum. Project
// the circular bore onto its normal. During pitch-over a high target
// can be behind this plane, so keep the core above the crest of the
// helmet until it clears the pilot.
export const beamRadius = 0.065
const normal = new T.Vector3()
const toward = new T.Vector3()
export function beamExit(pilot: Pilot, target: T.Vector3, out: T.Vector3) {
  pilot.torso.localToWorld(out.set(0, 0.133, 0.228))
  normal.set(0, 0, 1).transformDirection(pilot.torso.matrixWorld)
  const cosine = toward.subVectors(target, out).normalize().dot(normal)
  const radial = (beamRadius + 0.003) * Math.sqrt(Math.max(0, 1 - cosine * cosine))
  return out.addScaledVector(normal, radial + 0.55 * Math.max(0, -cosine))
}

export function attackPose(pilot: Pilot, s: Flight, orientation: T.Quaternion, time: number) {
  const m = s.mission!
  pilot.root.quaternion.copy(orientation)
  if (m.dodge) pilot.root.rotateZ(rollAngle(m))
  const body = upperBody(s, m)
  const entry = departure(s, m, body)
  if (!entry) return poweredPose(pilot, s, time, body)

  // Solve the firing stance in its own frame, then blend with the
  // actual wind-loaded limbs. Solving from a changing shoulder would
  // let the elbow choose a different arc halfway through the stroke.
  const { pose, yaw, brace } = m.transfer!
  pilot.pose(pose, s.bank, yaw, brace, time)
  if (brace) pilot.arrest(brace, s.bank, 0)
  pilot.trim(s, time, pose, brace)
  pilot.holdPosture()
  pilot.root.position.y = 0
  poweredPose(pilot, s, time, body)
  pilot.mixPosture(body.wind)
  pilot.palmShare *= 1 - body.wind
  pilot.root.rotateZ(entry.cant)
  pilot.root.position.y = -entry.compress * (0.053 + 0.178 * body.squat)
  pilot.torso.rotation.set(entry.pitch, entry.yaw, entry.roll, 'YXZ')
}

function poweredPose(pilot: Pilot, s: Flight, time: number, body: ReturnType<typeof upperBody>) {
  const m = s.mission!
  const { load, beam, dive, brace, fold } = body
  pilot.pose(0.72, s.bank, 0, body.flare, time)
  pilot.positionRails(m.railTravel, dive, s.run.suit.reload - m.reload, load, s.run.suit.capacity)
  pilot.head.rotation.x = -0.86 * dive
  pilot.arrest(body.compress, s.bank, body.squat)
  pilot.torso.rotation.set(body.pitch, body.yaw, body.roll, 'YXZ')
  if (body.support) balance(pilot, s, time, body.support, body.hover, body.reverse)
  if (m.cable?.state === 'held') {
    // The hand carries the hook. Neither the hand nor the wrist IK can
    // feed a force into the flight model, or reach for the seat itself.
    const grip = vector(m.axes.forward).multiplyScalar(.55)
      .addScaledVector(vector(m.axes.right), .38)
      .addScaledVector(vector(m.axes.up), .19)
    aim(pilot.arms[1], pilot.bones[1], grip, wristLength, 1)
    pilot.flex(1, .88)
    pilot.palmShare = 0
  }
  if (beam) {
    pilot.head.rotation.x += (0.21 - pilot.head.rotation.x) * beam
    for (const [i, arm] of pilot.arms.entries()) {
      arm.rotation.x += 0.69 * beam
      arm.rotation.z += (i ? -1 : 1) * 0.334 * beam
    }
  }
  if (fold) {
    // Carry the right knuckles through the contact, folding the
    // other forearm close to the ribs for the glancing return.
    const along = m.strike?.direction ?? m.axes.forward
    const point = vector(along)
      .normalize()
      .multiplyScalar(0.964)
      .addScaledVector(vector(m.axes.up), 0.14)
      .addScaledVector(vector(m.axes.right), 0.164)
    pilot.bones[0].rotation.x -= 0.98 * fold
    pilot.arms[0].rotation.x -= 0.19 * fold
    aim(pilot.arms[1], pilot.bones[1], point, 0.398, fold)
    for (let i = 0; i < 2; i++) pilot.flex(i, fold)
  }
  // Brace both shoulders against the pulse, spreading the wrists away
  // from the torso. Keep a firing palm emitter exactly on its bore axis.
  if (m.shield && !m.ram && !m.beam) {
    const brace = fieldStrength(s) * (1 - load)
    pilot.head.rotation.x += 0.085 * brace
    for (const [i, side] of [1, -1].entries()) {
      pilot.arms[i].rotation.z += side * (0.65 + side * 0.12) * brace
      pilot.arms[i].rotation.x -= (0.31 + side * 0.23) * brace
      pilot.bones[i].rotation.x -= (0.053 + side * 0.092) * brace
      pilot.bones[i].rotation.z += side * 0.28 * brace
      for (const palm of pilot.wrists[i]) palm.rotateZ(side * 0.32 * brace)
    }
  }
  if (!load) return
  pilot.head.rotation.x -= brace * 0.31
  pilot.head.rotation.y += brace * 0.105
  const kick = 0.031 * Math.sin(Math.PI * clamp(pulseAge(s) / 0.09, 0, 1))
  for (const [i, side] of [-1, 1].entries()) {
    const up = new T.Vector3(side * 0.32, 1, 0).applyQuaternion(pilot.root.quaternion)
    pilot.flex(i, load * 0.18)
    const port = vector(pulseMount(s, m, side))
    const forward = m.pulseAim ? vector(delta(s, m.pulseAim)).sub(port).normalize() : vector(m.axes.forward)
    const wrist = new T.Quaternion()
      .setFromRotationMatrix(new T.Matrix4().lookAt(forward, origin, up))
      .multiply(plates[i].rest)
    const target = port.addScaledVector(forward, -kick).sub(plates[i].aperture.clone().applyQuaternion(wrist))
    const elbow = pilot.bones[i]
    aim(pilot.arms[i], elbow, target, wristLength, load, false, new T.Vector3(-side * 0.28, -0.962, -0.21))
    const rotation = elbow.getWorldQuaternion(new T.Quaternion()).invert().multiply(wrist)
    for (const joint of pilot.wrists[i]) joint.quaternion.slerp(rotation, load)
  }
}
