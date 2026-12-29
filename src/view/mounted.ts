import * as T from 'three'
import { PROBE, SEAT, STEP, clamp, type Flight } from '../sim/flight'
import type { Moment } from '../sim/recorder'
import { pullLength } from './suit/glove'
import { releasing, releaseTime, reachWeight } from '../sim/rescue'
import type { Pilot } from './pilot'

const { smoothstep, lerp } = T.MathUtils

// A replay lens rides the inner frame. The same joint is the origin
// before and after its armor changes parents. A cut is keyed to the tape,
// so reversing by one tick needs no previous camera samples.
export class SuitCamera {
  private marks?: readonly Moment[]
  private yaw = 0
  private tilt = 0
  private zoom = 0

  get active() {
    return !!this.marks
  }
  follow(marks?: readonly Moment[]) {
    this.marks = marks
    this.yaw = this.tilt = this.zoom = 0
  }
  move(yaw: number, tilt: number, zoom: number) {
    this.yaw += yaw
    this.tilt = clamp(this.tilt + tilt, -1.42, 1.42)
    this.zoom = clamp(this.zoom + zoom, -1.6, 2)
  }

  frame(camera: T.PerspectiveCamera, pilot: Pilot, s: Flight, floor: T.Vector4) {
    if (!this.marks || !pilot.root.visible) return
    let afterPose: (() => void) | undefined
    const t = pilot.torso
    const rotation = t.getWorldQuaternion(new T.Quaternion())
    const up = new T.Vector3(0, 1, 0).applyQuaternion(rotation)
    // As the lens narrows on the full suit, push in toward the visor.
    const portrait = smoothstep(this.zoom, 0, 1.94)
    const center = new T.Vector3(0, -0.231 + 0.563 * portrait, 0.041 + 0.035 * portrait).applyMatrix4(
      t.matrixWorld,
    )
    const { ticks, mission: m } = s
    let lock: Moment | undefined
    for (const mark of this.marks) {
      if (mark.tick > ticks + 95) break
      if (mark.part === undefined || ticks - mark.tick > 123) continue
      if (!lock || Math.abs(mark.tick - ticks) < Math.abs(lock.tick - ticks)) lock = mark
    }
    const id = lock?.part
    let yaw = -0.745,
      pitch = -0.12,
      bank = 0.052,
      height = 2.316
    if (id !== undefined && lock) {
      const time = (ticks - lock.tick) * STEP
      // Hold the open jaws in frame, then tighten on the latch as it seats.
      const incoming = 1 - smoothstep(time, -0.53, 0.04)
      const pull = smoothstep(time, -0.038, 0.312)
      const open = 1 - smoothstep(time, 0.337, 1.018)
      if (id === 4) {
        center.set(0, -0.081 + 0.041 * open, 0.024).applyMatrix4(pilot.head.matrixWorld)
        yaw = -0.892 + 0.148 * pull
        pitch = 0.922 - 0.162 * pull
        bank = 0.573 - 0.162 * pull
        height = 0.754 - 0.206 * pull + 0.61 * incoming
      } else if (id === 2 || id === 3) {
        const back = id === 2
        center.set(0, 0.116, back ? -0.065 : 0.075).applyMatrix4(t.matrixWorld)
        yaw = back ? 1.659 + 0.554 * pull : -0.878 + 0.22 * pull
        pitch = back ? 0.438 + 0.199 * pull : 0.757 - 0.22 * pull
        bank = back ? -1.326 + 0.22 * pull : 0.81 - 0.12 * pull
        height = (back ? 1.651 : 1.729) - (back ? 0.584 : 0.635) * pull + (back ? 1.45 : 0.72) * incoming
      } else {
        const leg = id >= 5
        // Ride out the latch kick near the knee, then follow the nozzle.
        const aim = -0.166 - (leg ? 0.114 * smoothstep(time, 0.17, 0.45) : 0)
        center
          .set(0, 0.06, 0)
          .applyMatrix4(t.matrixWorld)
          .lerp(
            new T.Vector3(0, aim, 0).applyMatrix4(pilot.bones[id].matrixWorld),
            leg ? 1 : lerp(0.776 - 0.32 * pull, 1, portrait),
          )
        height = (leg ? 1.549 - 0.305 * pull : 1.95 - 0.834 * pull) + 0.62 * incoming
        if (leg) {
          const side = id === 5 ? 1 : -1
          yaw = side * (1.497 + 0.31 * pull)
          pitch = -0.176 - 0.08 * pull
          bank = side * (-0.694 + 0.14 * pull)
        } else if (id === 0) {
          // Opposing views separate both gloves from the knees in a tuck.
          yaw = 2.673 - 0.094 * pull
          pitch = -0.827 + 0.098 * pull
          bank = -0.651 - 0.086 * pull
        } else {
          yaw = -0.259 - 0.102 * pull
          pitch = 0.61 - 0.022 * pull
          bank = 0.457 + 0.068 * pull
        }
      }
      height = lerp(1.92, height, open)
      if (id !== 4 && portrait < 1) {
        // Lead the pass using the captured approach. Tracking the moving
        // jaws directly would jerk the camera as they overtake the joint.
        const p = s.parts[id],
          c = p.coupling
        const lead = c ? new T.Vector3(c.x, c.y, c.z) : new T.Vector3(p.x - s.x, p.h - s.h, s.z - p.z)
        const swing =
          (1 - portrait) *
          (1 - (c ? smoothstep(time, 0, 0.307) : smoothstep(lead.length(), PROBE + SEAT, 11)))
        if (id >= 5) {
          // The boot travels around the thigh. A crossing at the plane
          // of the hip needs room for the longer arc on either side.
          const side = 2 * smoothstep(pilot.legs[id - 5].worldToLocal(lead).z, -1.03, 0.45) - 1
          lead.set(0, -0.106, 0.355 * side)
          height += swing * (0.934 + 0.71 * (1 - side * side))
        } else if (id === 2) {
          t.worldToLocal(lead)
          lead.set(0.143 * lead.x, 0.101 * lead.y, -0.326)
          height += swing * 0.95
        } else if (id === 3) {
          lead.set(0, 0, 0.37)
          height += 0.454 * swing
        } else {
          lead.set(0, 0, id === 0 ? 0.109 : -0.065)
          height += 0.1 * swing
        }
        center.addScaledVector(lead.applyQuaternion(rotation), swing)
      }
    } else if (!m && s.status === 'fall') {
      // A three-quarter chase keeps the cloud deck below a prone pilot.
      yaw = -1.18
      pitch = 0.836
      bank = 0.961
      height = 1.707
    } else if (m?.phase === 'combat') {
      yaw = -1.218
      pitch = -0.202
      const crew = releasing(m) ?? m.pod
      if (crew) {
        const d = new T.Vector3(crew.x - s.x, crew.h - s.h, s.z - crew.z)
        const weight =
          crew === m.chute
            ? 1 - smoothstep(m.chute.age, releaseTime - 0.32, releaseTime)
            : 1 - smoothstep(d.length(), 2, 5)
        const hand = crew.grip?.hand
        if (portrait && weight && hand !== undefined) {
          const pull = portrait * weight * reachWeight(d.length(), crew === m.chute ? m.chute.age : -1)
          // The forearm is aimed by the crew rig after the lens chooses
          // its focal length. Resolve the loaded hand once that pose is final.
          afterPose = () => {
            const grip = pilot.bones[hand].localToWorld(new T.Vector3(0, -pullLength, 0))
            camera.position.addScaledVector(grip.sub(center), pull)
            camera.updateMatrixWorld()
          }
        }
        if (weight) {
          center.lerp(d.clone().multiplyScalar(0.448).addScaledVector(up, -0.201), weight)
          const side = d.applyQuaternion(rotation.clone().invert())
          // Increase separation on screen without choosing a new side
          // when the suspended pilot swings across the centerline.
          const x = side.x * Math.cos(yaw) - side.z * Math.sin(yaw)
          const z = side.x * Math.sin(yaw) + side.z * Math.cos(yaw)
          yaw -= (weight * (x * z)) / (0.14 + x * x + z * z)
          height += weight * (0.622 + 0.602 * Math.abs(side.y))
        }
      }
    }
    const orbit = new T.Euler(-clamp(pitch + this.tilt, -1.5, 1.5), yaw + this.yaw, bank, 'YXZ')
    camera.quaternion.copy(rotation).multiply(new T.Quaternion().setFromEuler(orbit))
    // A fixed boom and a variable focal length let the viewer inspect
    // individual fasteners without moving the eye inside a passing plate.
    const arm = camera.position.set(0, 0, 1).applyQuaternion(camera.quaternion)
    const boom = 3.43
    // Clip the boom's elevation, not its length. Lifting the eye alone
    // can push it through the pilot when looking straight up at the deck.
    if (floor.y || s.h < boom + 1) {
      const normal = floor.y ? new T.Vector3(floor.x, floor.y, floor.z) : new T.Vector3(0, 1, 0)
      const height = floor.y ? floor.w : Math.max(0, s.h)
      const clearance = (height + normal.dot(center)) / normal.length()
      const min = clamp((0.19 - clearance) / boom, -1, 1)
      normal.normalize()
      const dot = arm.dot(normal)
      if (dot < min) {
        const tangent = arm.clone().addScaledVector(normal, -dot)
        if (tangent.lengthSq() < 1e-10) tangent.set(0, 0, 1).projectOnPlane(normal)
        tangent.setLength(Math.sqrt(1 - min * min)).addScaledVector(normal, min)
        camera.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(arm, tangent))
        arm.copy(tangent)
      }
    }
    arm.multiplyScalar(boom).add(center)
    const scale = clamp(height * 2 ** -this.zoom, 0.284, 4.66) * Math.max(1, 1.49 / camera.aspect)
    camera.fov = (360 / Math.PI) * Math.atan((0.5 * scale) / boom)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    return afterPose
  }
}
