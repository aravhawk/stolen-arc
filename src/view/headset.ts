import * as T from 'three'
import { handoff, relative, type Flight } from '../sim/flight'
import type { Mission } from '../sim/mission'
import { catchSpeed, reachDistance, releasing, releaseTime } from '../sim/rescue'
import { speed } from '../sim/navigation'
import { attitude } from './battle'
import { tacticalView } from './iris'
import type { Pilot } from './pilot'
import { turnAge, turnTime } from './transfer'

const { smoothstep, lerp } = T.MathUtils
const forward = new T.Vector3(0, 0, -1)
const down = new T.Vector3(0, -1, 0)
const shell = 3,
  collar = 4

// Only the primary camera filters these layers. The wet deck needs
// the complete pilot, even when looking out from behind the glass.
function assign(object: T.Object3D, layer: number) {
  object.traverse((o) => {
    o.layers.disable(0)
    o.layers.enable(layer)
  })
}

export function helmetCamera(camera: T.PerspectiveCamera, pilot: Pilot, reduced: boolean) {
  assign(pilot.head, shell)
  assign(pilot.frame, collar)
  assign(pilot.parts[2], collar)
  assign(pilot.parts[3], collar)
  camera.layers.enable(shell)
  camera.layers.enable(collar)

  const { position: eye, quaternion: rotation } = camera
  const vector = new T.Vector3()
  const swing = new T.Quaternion()
  const inv = new T.Quaternion()
  const origin = new T.Vector3()
  const shift = new T.Vector2()

  // Follow the loaded hand until the chute takes the pilot's weight.
  // Fade out at the edge of peripheral vision and on an overspeed pass
  // so a missed catch can't wrench the sight over the pilot's shoulder.
  function followRescue(s: Flight, m: Mission) {
    const crew = releasing(m)
    const p = crew ?? m.pod
    if (!p) return
    if (crew?.grip?.bearing) vector.fromArray(crew.grip.bearing)
    else vector.set(p.x - s.x, p.h - s.h, s.z - p.z)
    const range = vector.length()
    if (!crew && range >= reachDistance) return
    vector.sub(eye).applyQuaternion(inv.copy(rotation).invert()).normalize()
    const aligned = smoothstep(-vector.z, -0.55, 0.04)
    const ready = crew
      ? 1 - smoothstep(crew.age, 0.324, releaseTime)
      : (1 - smoothstep(range, 1.92, reachDistance)) *
        (1 - smoothstep(relative(s, p).speed, catchSpeed, catchSpeed * 2.2))
    const turn = ready * aligned
    if (!turn) return
    swing.setFromUnitVectors(forward, vector)
    const angle = Math.acos(Math.min(1, Math.abs(swing.w))) * 2
    rotation.multiply(inv.identity().slerp(swing, turn * Math.min(0.88, 1.23 / Math.max(0.1, angle))))
    camera.rotateX(
      -0.24 * turn * smoothstep(p.grip?.overhead ?? 0, 0.57, 0.96) * (1 - smoothstep(range, 1.42, 2.6)),
    )
  }

  function pursuit(s: Flight, m: Mission) {
    const weight = smoothstep(m.extension, 0, 1)
    pilot.head.localToWorld(eye.set(0, 0.021, 0.085))
    // Widen eye relief as the wrist extends. Keep the working hand
    // in the lower right without moving the emitter or the shot.
    if (weight) {
      const wide = smoothstep(camera.aspect, 1.87, 3.45)
      const relief = vector.set(0.082 - 0.026 * wide, 0.067, 0.256 - 0.058 * wide)
      eye.addScaledVector(relief.applyQuaternion(pilot.root.quaternion), weight)
    }
    // Follow the sight axes. An evasive roll still moves the hand and
    // the launcher around the stabilized boresight.
    if (handoff(s) === 1 || reduced) rotation.copy(attitude(m.axes))
    followRescue(s, m)
    camera.rotateX(-0.036)
  }

  function recovery(s: Flight, m: Mission, ground: number, time: number) {
    const approach = m.phase === 'return' && m.approach
    const high = approach ? 1 : smoothstep(ground, 1, 47)
    const depression = (time * (22 + 57 * high) * Math.PI) / 180
    let align = 0
    if (approach) {
      // Rotate from nadir, with no heading singularity directly above
      // the ship. Unwind the body before the director releases control.
      const range = Math.hypot(s.x - approach.x, s.z - approach.z)
      const look = smoothstep(range, 33, 159)
      align = smoothstep(range, 46, 196)
      if (look) {
        vector.set(-s.x, -Math.max(1, s.h), s.z).normalize()
        swing.setFromUnitVectors(down, vector)
        pilot.root.quaternion.multiply(inv.identity().slerp(swing, look * time))
        pilot.root.rotateX(-align * depression)
        pilot.root.updateMatrixWorld()
      }
    }
    rotation.copy(pilot.root.quaternion)
    camera.rotateX(-(1 - align) * depression)
    pilot.head.localToWorld(eye.set(0, 0.008, 0.144))
    eye.addScaledVector(
      vector.copy(forward).applyQuaternion(pilot.root.quaternion),
      0.109 * smoothstep(ground, 5, 60),
    )
    if (time < 1) eye.lerp(pilot.head.localToWorld(origin.set(0, 0.021, 0.085)), 1 - time)
  }

  const mount = {
    enabled: false,
    active: false,
    shift,
    reset() {
      if (!mount.active) return
      camera.layers.enable(shell)
      camera.layers.enable(collar)
      mount.active = false
    },
    // The live eye shares the horizon-stable flight camera. Only the
    // optional replay camera can frame a catch or cut to the deck.
    live() {
      if (!mount.enabled) return mount.reset()
      mount.active = true
      camera.layers.disable(shell)
      camera.layers.disable(collar)
      shift.set(0, 0)
    },
    frame(s: Flight, ground: number, alternate: boolean) {
      const m = s.mission
      if (!mount.enabled || alternate || s.status !== 'fall' || !m || !tacticalView(s)) return mount.reset()
      mount.active = true
      camera.layers.disable(shell)
      if (!reduced) shift.set(3.1 * s.bank, 1.6 * s.pose)
      const compact = 1 - smoothstep(camera.aspect, 1.24, 1.74)
      const fast = reduced ? 0 : smoothstep(speed(s), 95, 423)
      const fov = 81 + 4 * fast
      camera.near = 0.052
      if (m.phase === 'combat') {
        camera.layers.disable(collar)
        pursuit(s, m)
        camera.fov = fov + 8 * compact
      } else {
        camera.layers.enable(collar)
        const time = smoothstep(turnAge(s), 0, turnTime)
        recovery(s, m, ground, time)
        camera.fov = lerp(fov, 85, time) + 8 * compact
      }
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    },
  }
  return mount
}
