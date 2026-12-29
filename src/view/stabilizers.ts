import * as T from 'three'
import { G, stoppingDistance } from '../sim/flight'
import type { Mission } from '../sim/mission'
import type { Pilot } from './pilot'
import { palmOutlets } from './suit/limbs'

// Sweep the legs through the airstream before the braking window. At
// terminal velocity the pitch-over takes about 0.76 s. Once committed,
// a throttle cut must not fling the pilot face-down over the flight deck.
export function prepareBurn(sink: number, clearance: number) {
  const margin = clearance - stoppingDistance(Math.max(0, sink))
  return 1 - T.MathUtils.smoothstep(margin, 13, 70)
}

const down = new T.Vector3(0, -1, 0)
const turn = new T.Euler()
const rotation = new T.Quaternion()
const axis = new T.Vector3()

// Use the actual lateral acceleration, including automatic trim. The
// shoulders open into the load. Both wrist bearings then aim their
// emitters in world space, independently of body roll and deck pitch.
export function stabilize(pilot: Pilot, m: Mission, brace: number, compression: number, stance: number) {
  if (brace <= 0.22) return 0
  const response = 1 / Math.hypot(4 * G, m.trimX, m.trimZ)
  const x = m.trimX * response,
    z = m.trimZ * response
  const load = m.twr * 0.25
  const weight = T.MathUtils.smoothstep(brace, 0.22, 0.96)
  const wristLoad = T.MathUtils.smoothstep(brace, 0.26, 0.819)
  const gimbal = (1 - stance) * T.MathUtils.smoothstep(brace, 0.68, 0.96)
  const orient = (bone: T.Object3D, pitch: number, yaw: number, roll: number) => {
    rotation.setFromEuler(turn.set(pitch, yaw, roll))
    bone.quaternion.slerp(rotation, weight)
  }
  for (let i = 0; i < 2; i++) {
    const side = i ? -1 : 1
    const elbow = pilot.bones[i]
    pilot.flex(i, -weight)
    orient(
      pilot.arms[i],
      0.086 + side * 0.107 - compression * 0.33 + z * 0.2,
      -0.167 * side,
      (0.654 + 0.143 * load + 0.16 * compression + side * (0.057 + x * 0.064)) * side,
    )
    orient(elbow, -0.34 + side * 0.109 - compression * 0.37 - 0.133 * load, 0.134 * side, 0.092 * side)
    axis.set(-side * 0.182 - x * 0.103, -1, z * 0.26).normalize()
    axis.applyQuaternion(elbow.getWorldQuaternion(rotation).invert())
    rotation.setFromUnitVectors(palmOutlets[i].normal, axis)
    for (const wrist of pilot.wrists[i]) wrist.quaternion.slerp(rotation, wristLoad)

    // Correct the main jet independently of the shin. Limit deflection
    // to 18 degrees, then hand both sole halves over to the deck solver.
    if (gimbal > 0) {
      axis.set(-side * 0.038 - x * 0.157, -1, z * 0.194).normalize()
      axis.applyQuaternion(pilot.bones[i + 5].getWorldQuaternion(rotation).invert())
      rotation.setFromUnitVectors(down, axis)
      const arc = 2 * Math.acos(Math.min(rotation.w, 1))
      const mix = gimbal * (arc > Math.PI / 10 ? Math.PI / 10 / arc : 1)
      for (const ankle of pilot.ankles[i]) ankle.quaternion.slerp(rotation, mix)
    }
  }
  // Transfer vertical impulse only at the end of the bearing stroke.
  // This fraction comes from the main burn. It cannot extend the reserve.
  return 0.125 * T.MathUtils.smoothstep(weight, 0.91, 1)
}
