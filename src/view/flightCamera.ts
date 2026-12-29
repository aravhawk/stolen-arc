import * as T from 'three'
import { clamp, type Flight } from '../sim/flight'
import { angles, dropPitch } from '../sim/look'

// Live camera. The only source of rotation is the pilot's aim. Keep the
// same heading through a clamp, evasive roll, rescue and deck contact.
// The replay director is deliberately separate and can be exited at once.
export function flightCamera(camera: T.PerspectiveCamera) {
  let widen = 0
  const rotation = new T.Euler(0, 0, 0, 'YXZ')
  return {
    reset() { widen = 0 },
    update(s: Flight, dt: number, reduced: boolean, helmet = false) {
      const m = s.mission
      const { yaw, pitch } = m && !m.drill ? angles(m.axes) : { yaw: 0, pitch: dropPitch }
      const narrow = 1 - T.MathUtils.smoothstep(camera.aspect, 0.5, 1.2)
      const requested = m && s.boost ? 2.5 : 0
      widen = reduced ? 0 : widen + clamp(requested - widen, -dt * 7, dt * 7)
      camera.near = 0.05
      camera.fov = (helmet ? 81 : 61) + 13 * narrow + widen
      // A fixed downward mounting angle keeps the rack clear of the
      // pilot's silhouette. It never follows a part or alters the jets.
      const fall = s.chapter && !s.chapter.launched && !m?.range
      const harbor = s.chapter?.launched && (!m?.range || s.chapter.resumedPractice)
      camera.quaternion.setFromEuler(rotation.set(pitch - (fall ? .18 : harbor ? .1 : 0), -yaw, 0, 'YXZ'))
      if (helmet) camera.position.set(0, 0.52, -0.59)
      else if (fall)
        camera.position.set(1.22 - .52 * narrow, 1.3 + .17 * narrow, 5.38 + .41 * narrow)
      else if (harbor) camera.position.set(1.04 - .58 * narrow, 1.2 + .22 * narrow, 5.83 + .35 * narrow)
      else camera.position.set(1.0 - 0.62 * narrow, 0.56 + 0.23 * narrow, 4.65 + 0.58 * narrow)
      camera.position.applyQuaternion(camera.quaternion)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    },
  }
}
