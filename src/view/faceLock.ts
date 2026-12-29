import * as T from 'three'
import { FACE_TRAVEL, faceAge, STEP, type Flight } from '../sim/flight'
import { tacticalView } from './iris'
import type { Pilot } from './pilot'

export function detent(s: Flight) {
  return 1 - T.MathUtils.smoothstep(faceAge(s), -FACE_TRAVEL, 0)
}

export function latchShot(s: Flight) {
  return (
    s.assembly !== undefined &&
    s.status === 'fall' &&
    !!s.mission &&
    !tacticalView(s) &&
    faceAge(s) !== Infinity
  )
}

const focus = new T.Vector3()
const direction = new T.Vector3()
const up = new T.Vector3()
const look = new T.Matrix4()

// The camera cuts on probe contact, then pushes in as the jaws seat.
// Keep the sight in the torso frame until combat takes over. Deriving
// both movements from the simulation clock also makes a seek repeatable.
export function latchView(camera: T.PerspectiveCamera, pilot: Pilot, s: Flight) {
  if (!latchShot(s)) return
  const t = s.ticks * STEP - s.assembly!
  const amount = T.MathUtils.smoothstep(t, 0.095, 0.374)
  focus
    .set(-0.186 * (1 - amount), -0.314 + 0.677 * amount, 0.102 * amount)
    .applyMatrix4(pilot.torso.matrixWorld)
  direction.set(0.488 - 0.654 * amount, 0.644 + 0.027 * amount, 1).transformDirection(pilot.torso.matrixWorld)
  up.set(0, 1, 0).transformDirection(pilot.torso.matrixWorld)
  const age = Math.max(0, faceAge(s))
  const kick = age ? Math.sin(123 * age) * Math.exp(-51 * age) : 0
  camera.position.copy(focus).addScaledVector(direction, 3.166 - 1.878 * amount + 0.022 * kick)
  camera.fov = (47 - 16 * amount) * Math.max(1, Math.min(1.44, 1.027 / camera.aspect))
  camera.quaternion.setFromRotationMatrix(look.lookAt(camera.position, focus, up))
  camera.rotateZ(0.112 - 0.195 * amount + 0.011 * kick)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}
