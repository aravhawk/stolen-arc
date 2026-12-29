import * as T from 'three'
import { APPROACH, PROBE, STEP, clamp, reel, relative, type Flight } from '../sim/flight'
import { solution } from '../sim/guidance'
import type { Pilot } from './pilot'

// Camera offsets in pilot space for each bearing. The final approach
// depends on the actual intercept, not on where a piece was dropped.
const views = [
  // azimuth, elevation, range, aim X/Y/Z, field of view
  [-0.902, 0.566, 2.78, -0.227, -0.119, 0.037, 45],
  [0.922, 0.579, 2.76, 0.227, -0.119, 0.037, 45],
  [0.59, 1.37, 2.91, 0.021, -0.053, 0.31, 45],
  [-1.88, -1.24, 1.97, 0, -0.044, -0.271, 52],
  [3.3, -0.4, 1.84, -0.188, 0.237, -0.16, 51],
  [-0.819, 0.509, 2.71, -0.117, -0.071, 0.316, 46],
  [0.819, 0.509, 2.71, 0.117, -0.071, 0.316, 46],
]
const smooth = T.MathUtils.smoothstep
const identity = new T.Quaternion()
export const approachHistory = 336

// Keep the approaching eye clear of the pilot and inside the director.
// Solve both constraints on the projection plane through the pilot. A
// ray through this point intersects the sphere of possible eye locations
// at the current separation. Orbit to that bearing, sliding the pilot
// inward only when the incoming side runs out of space.
type Focus = ReturnType<typeof focusOnLatch>
export function trackEye(camera: T.PerspectiveCamera) {
  const tip = new T.Vector3(),
    pivot = new T.Vector3(),
    ray = new T.Vector3()
  const inverse = new T.Quaternion(),
    correction = new T.Quaternion()
  const previous = new T.Quaternion()
  let valid = false
  let releaseSide: -1 | 1 | undefined
  function adjust(s: Flight, focus: NonNullable<Focus>) {
    const part = s.parts[focus.id],
      c = part.coupling
    if (c) tip.set(c.x, c.y, c.z)
    else tip.set(part.x - s.x, part.h - s.h, s.z - part.z)
    const d = tip.length()
    // Leave room to steer across the first module before its probe
    // is in range. Bring the camera back under the normal approach
    // limits as the pilot levels out.
    const opening = 1 - smooth(s.ticks * STEP, 1, 1.54)
    const weight = c
      ? 1 - smooth(reel(part, s.ticks), 0, part.id === 4 ? 0.48 : 0.89)
      : 1 - smooth(d, 21 + 13 * opening, 36 + 11 * opening)
    if (!weight || d < 0.1) return
    tip.applyQuaternion(inverse)
    const depth = -pivot.z
    const frame = depth * Math.tan((camera.fov * Math.PI) / 360)
    // An eye near or behind the lens can cross the camera plane.
    // Limit magnification there to keep the orbit on the near arc.
    const scale = depth / Math.max(0.64 * depth, depth - tip.z)
    pivot.y += frame * opening * 0.053 * smooth(s.pose, 0, 0.66)
    const width = 0.635 * frame * camera.aspect
    const height = (0.384 + 0.132 * smooth(d, 3, 12) - 0.036 * opening) * frame
    let y = clamp((pivot.y + tip.y) * scale, -height, height)
    let x = clamp((pivot.x + tip.x) * scale, -width, width)
    // Hold a side as the pilot rolls through a capture. Let the
    // module pass underneath when it clears the boot soles.
    let side = part.passSide ?? (x < pivot.x ? -1 : 1)
    if (opening && !part.passSide) {
      releaseSide ??= part.x < s.x ? -1 : 1
      side = releaseSide
    }
    const helmet = focus.id === 4
    const sideClearance = helmet ? 1.42 : 1.26 + 0.18 * opening
    const separation = Math.abs(y - pivot.y)
    const clear = helmet ? smooth(separation, 1.5, 2.18) : smooth(separation, 1.19, 1.89)
    // On a crossing pass the pilot can overtake a slow helmet. Lead
    // the eye below the boots before switching sides, keeping the
    // pilot's own lateral correction small on a narrow screen.
    const bypass = helmet
      ? (1 - smooth(d, 7.3, 9.3)) * smooth(-tip.z / d, 0.24, 0.65) * smooth((-side * tip.x) / d, -0.37, 0.29)
      : 0
    y = T.MathUtils.lerp(y, -1.79 * height, bypass)
    const pass = (1 - smooth(d - 16.5 * opening, 16.5, APPROACH)) * (1 - clear)
    // In portrait, trading the same amount of screen width for the
    // incoming eye would push the opposite shoulder outside the frame.
    const room = T.MathUtils.smoothstep(camera.aspect, 0.39, 1.2)
    const outside = Math.max(0, side * pivot.x + sideClearance - width) * (0.065 + 0.935 * room)
    pivot.x -= side * pass * outside * weight * (helmet ? 0.64 : 1)
    const limit = helmet ? Math.max(3.54, width + 1.41) : 2.59
    const lateral = 1 - 0.72 * smooth(bypass, 0.76, 1)
    x += side * lateral * pass * clamp(sideClearance - side * (x - pivot.x), 0, limit + width * opening)
    ray.set(clamp(x, -width, width), y, -depth).normalize()
    const along = ray.dot(pivot)
    const radial = d * d + along * along - pivot.lengthSq()
    if (radial <= 0) return
    ray.multiplyScalar(along + Math.sqrt(radial)).sub(pivot)
    correction.setFromUnitVectors(ray.normalize(), tip.normalize())
    // An overhead helmet can drag the camera right over the pilot.
    // Reserve time to return to the face within the orbit rate limit.
    // The closer the cable eye, the smaller the available detour.
    let turn = weight
    if (helmet) {
      const arc = 0.5 + 0.084 * Math.max(0, d - PROBE) + 0.18 * smooth(d, 4.5, 9)
      turn = Math.min(turn, arc / Math.max(1e-6, correction.angleTo(identity)))
    }
    camera.quaternion.multiply(correction.slerp(identity, 1 - turn))
  }
  return {
    reset() {
      valid = false
      releaseSide = undefined
    },
    follow(s: Flight, dt: number, focus: Focus, blend = 0) {
      if (focus?.iris) valid = false
      inverse.copy(camera.quaternion).invert()
      pivot.copy(camera.position).negate().applyQuaternion(inverse)
      if (focus && !focus.iris) {
        // The chest catch swings through the vertical. Solve from a
        // reachable bearing so the raw eye cannot flip past the winch.
        if (valid && focus.id === 3 && !s.parts[3].locked) {
          const advance = previous.angleTo(camera.quaternion)
          if (advance > 0.33) {
            camera.quaternion.slerp(previous, 1 - 0.33 / advance)
            inverse.copy(camera.quaternion).invert()
          }
        }
        adjust(s, focus)
      }
      if (valid) {
        const angle = previous.angleTo(camera.quaternion)
        const step = Math.min(1 - Math.exp(-dt * 21), (dt * 4) / Math.max(angle, 1e-5))
        camera.quaternion.slerp(previous, (1 - blend) * (1 - step))
      }
      previous.copy(camera.quaternion)
      valid = true
      camera.position.copy(pivot).negate().applyQuaternion(camera.quaternion)
    },
  }
}

// The winch can swing a jaw well outside the straight probe-to-socket
// line, particularly when the back plate crosses the shoulder. Fit the
// actual moving skin to the four sides of the camera frustum. Keep the
// current lens and bearing, finding the least extra range needed.
export function frameArmor(camera: T.PerspectiveCamera, pilot: Pilot) {
  const view = new T.Matrix4(),
    arrival = new T.Vector3()
  const v = new T.Vector3()
  let left = 0,
    right = 0,
    top = 0,
    bottom = 0,
    kx = 0,
    up = 0,
    down = 0
  function include(o: T.Object3D) {
    if (!(o instanceof T.Mesh) || !o.geometry.attributes.coating) return
    const geometry: T.BufferGeometry = o.geometry
    const { min, max } = geometry.boundingBox!
    view.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld)
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(view)
      left = Math.min(left, v.x - kx * v.z)
      right = Math.max(right, v.x + kx * v.z)
      bottom = Math.min(bottom, v.y - down * v.z)
      top = Math.max(top, v.y + up * v.z)
    }
  }
  return (s: Flight, track = true) => {
    if (s.status !== 'fall') return
    const focus = track ? focusOnLatch(s) : undefined
    const helmet = focus?.id === 4
    let weight = 0
    if (focus && !s.parts[focus.id].locked) {
      // The sight still needs to clear the tapes in a wide sideslip,
      // even before the capture director has a solution.
      weight = helmet
        ? Math.max(1 - smooth(pilot.parts[4].position.length(), 15, 19.5), smooth(focus.amount, 0.04, 0.25))
        : smooth(focus.amount, 0.12, 0.46)
    }
    for (const p of s.parts) {
      if (!p.coupling) continue
      const age = (s.ticks - p.coupling.at) * STEP - p.coupling.duration
      if (age < 0.68) weight = Math.max(weight, 1 - smooth(age, 0.43, 0.68))
    }
    if (!weight) return
    left = bottom = Infinity
    right = top = -Infinity
    // Leave space around the hands as the two lips enter the frame.
    const canopy = helmet && !focus.iris
    const stroke = canopy && s.parts[4].coupling ? reel(s.parts[4], s.ticks) : 0
    const inset = smooth(stroke, 0.12, 0.78)
    kx = (0.847 - 0.09 * inset) / camera.projectionMatrix.elements[0]
    // Leave 105 pixels below the suit at 720p for the steering key
    // and closure figures. The top tape needs only 59 pixels.
    up = (0.835 - 0.15 * inset) / camera.projectionMatrix.elements[5]
    // The near sole swings down before the helmet comes into view.
    const reserve = helmet ? 0.035 * (1 - smooth(focus.amount, 0.19, 0.38)) : 0
    down = (0.709 - reserve - 0.14 * inset) / camera.projectionMatrix.elements[5]
    pilot.root.updateWorldMatrix(true, true)
    pilot.root.traverseVisible(include)
    // A constrained orbit can reach a shoulder stop. The unseated
    // eye then needs room for the jaws and the stroke indicator too.
    const loose = focus && (canopy || !s.parts[focus.id].locked) ? pilot.parts[focus.id] : undefined
    // Preserve 165 px per side at 720p, including on narrower screens.
    const sx =
      (canopy ? clamp(1 - 0.458 / camera.aspect, 0.56, 0.705) : 0.705) / camera.projectionMatrix.elements[0]
    const sy = 0.57 / camera.projectionMatrix.elements[5]
    if (loose) {
      const link = canopy && s.parts[4].coupling
      if (link) {
        // Follow the shortening line after pickup. The moving panels
        // are already covered by the skin bounds, even at full spread.
        v.set(link.x, link.y, link.z).multiplyScalar(1 - stroke)
      } else v.copy(loose.position)
      v.applyMatrix4(camera.matrixWorldInverse)
    }
    if (canopy) {
      // Dolly along the pilot's sightline. A lateral correction here
      // would shift the pilot across the image when the probe catches
      // or when a glove reaches the edge on a narrow screen. Intersect
      // that ray with each frustum plane and with the cable's window.
      const e = camera.matrixWorldInverse.elements
      const x = clamp(-e[12] / e[14], -0.62 * kx, 0.62 * kx)
      let rise = 0
      const link = s.parts[4].coupling
      if (link) {
        // Make room for a low rear pickup before it clears the crown.
        // Waiting for the panels to enter the frame causes a snap zoom.
        const initial = pilot.head.worldToLocal(arrival.set(link.x, link.y, link.z))
        const rear = smooth(-initial.z, 0.39, 0.97) * smooth(-initial.y, 1.68, 3.05)
        const k = ((s.ticks - link.at) * STEP) / link.duration
        rise = rear * smooth(k, -0.018, 0.22) * (1 - smooth(k, 0.22, 0.655))
      }
      const y = clamp(-e[13] / e[14] - 0.04 * v.y - 0.08 * rise, -0.56 * down, 0.56 * up)
      // Keep enough separation for the helmet to pass the far boot.
      const span = 2 * (1 - smooth(stroke, 0, 0.83)) + 0.56 * rise
      const travel = Math.max(
        0,
        span * camera.projectionMatrix.elements[5] + e[14],
        right / (kx - x),
        -left / (kx + x),
        top / (up - y),
        -bottom / (down + y),
        (v.x + sx * v.z) / (sx - x),
        (sx * v.z - v.x) / (sx + x),
        (v.y + sy * v.z) / (sy - y),
        (sy * v.z - v.y) / (sy + y),
      )
      if (travel > 0) {
        camera.position.addScaledVector(v.set(-x, -y, 1).applyQuaternion(camera.quaternion), travel * weight)
        camera.updateMatrixWorld()
      }
      return
    }
    let range = Math.max(0, (right - left) / (2 * kx), (top - bottom) / (up + down))
    if (loose) {
      range = Math.max(
        range,
        (v.x + sx * v.z - left) / (kx + sx),
        (right - v.x + sx * v.z) / (kx + sx),
        (v.y + sy * v.z - bottom) / (down + sy),
        (top - v.y + sy * v.z) / (up + sy),
      )
    }
    let x = clamp(0, right - kx * range, left + kx * range)
    let y = clamp(0, top - up * range, bottom + down * range)
    if (loose) {
      x = clamp(x, v.x - sx * (range - v.z), v.x + sx * (range - v.z))
      y = clamp(y, v.y - sy * (range - v.z), v.y + sy * (range - v.z))
    }
    if (x === 0 && y === 0 && range === 0) return
    camera.position.addScaledVector(v.set(x, y, range).applyQuaternion(camera.quaternion), weight)
    camera.updateMatrixWorld()
  }
}

export function focusOnLatch(s: Flight) {
  for (const p of s.parts) {
    const c = p.coupling
    if (!c) continue
    const age = (s.ticks - c.at) * STEP - c.duration
    // The iris closes over the lens as the helmet seats. The pilot's
    // first sealed frame returns to the normal flight axes.
    if (p.id === 4 && age >= 0) {
      if (age < 0.36) return { id: p.id, amount: 0, iris: true }
      continue
    }
    if (age < 0.692) return { id: p.id, amount: 1 - smooth(age, 0.024, 0.692), iris: false }
  }
  if (s.mission || s.thrust || s.relighting) return
  const aim = solution(s)
  if (!aim || aim.part.cooldown) return
  const { r, part, cross } = aim
  const within = 1 - smooth(r.distance, PROBE + 0.87, part.id === 4 || part.id === 3 ? 23 : 17.6)
  const aligned = (1 - smooth(cross, 3.31, 9.3)) * (1 - smooth(r.speed, 17, 25))
  const approaching = smooth(r.closing, -2.3, 2)
  // Keep a nearby helmet in frame if the closing speed briefly
  // reverses. A rejected catch still releases the camera above.
  const lock = part.id === 4 ? 1 - smooth(r.distance, 7, 12) : 0
  const acquire = Math.max(lock, aligned * approaching)
  return { id: part.id, amount: within * acquire, iris: false }
}

export function interceptView() {
  const target = new T.Vector3()
  const offset = new T.Vector3()
  const approach = new T.Vector3()
  const tip = new T.Vector3()
  let weight = 0,
    id = 0,
    load = 0
  return {
    reset() {
      weight = load = id = 0
      approach.set(0, 0, 0)
    },
    frame(
      s: Flight,
      dt: number,
      bank: number,
      aim: T.Vector3,
      eye: T.Vector3,
      field: number,
      focus = focusOnLatch(s),
    ) {
      if (focus?.iris) weight = load = 0
      const ease = 1 - Math.exp(-dt * 16)
      const amount = focus?.amount ?? 0
      if (focus && amount > 0 && weight < 0.035 && id !== focus.id) {
        id = focus.id
        load = 0
        approach.set(0, 0, 0)
      }
      const goal = focus?.id === id ? amount : 0
      // The forward views take the longer way round the pilot. Limit
      // the combined azimuth and elevation swing even on a missed pass.
      const limit = (id === 4 ? 1.02 : id === 3 ? 1.2 : 2.41) * dt
      weight += clamp((goal - weight) * ease, -limit, limit)
      const part = s.parts[id]
      const seated = part.coupling ? reel(part, s.ticks) : 0
      load += (seated - load) * (1 - Math.exp(-dt * 17))
      if (weight < 0.0004) return field
      const c = part.coupling
      if (c) tip.set(c.x, c.y, c.z)
      else {
        const r = relative(s, part)
        tip.set(r.x, -r.y, -r.z).clampLength(0, PROBE)
      }
      approach.lerp(tip, ease)
      const [yaw, pitch, distance, x, y, z, fov] = views[id]
      const dx = eye.x - aim.x,
        dz = eye.z - aim.z
      const radius = eye.distanceTo(aim)
      // A dorsal unit passes round the shoulder nearest the line.
      // Follow that side through a neutral bearing on a central catch.
      const bearing = id === 2 ? yaw * clamp(approach.x / 0.6, -1, 1) : yaw
      const stroke = c && id === 4 ? ((s.ticks - c.at) * STEP) / c.duration : 0
      const seal = weight * smooth(stroke, 0, 1)
      // Follow the bank into the pressure seal. With a fixed bearing
      // the near shoulder can hide the rim on a crossing pickup.
      const face = Math.PI - 0.49 * bank
      const azimuth = T.MathUtils.lerp(Math.atan2(dx, dz), bearing, weight) + seal * (face - bearing)
      const elevation =
        T.MathUtils.lerp(Math.atan2(eye.y - aim.y, Math.hypot(dx, dz)), pitch, weight) + seal * 0.18
      // Include the approaching open jaws as well as their socket. Pull
      // in as the winch shortens, without a focal jump on probe contact.
      const gap = (1 - load) * weight
      offset.set(
        Math.sin(azimuth) * Math.cos(elevation),
        Math.sin(elevation),
        Math.cos(azimuth) * Math.cos(elevation),
      )
      const length = approach.length()
      const along = approach.dot(offset)
      const across = Math.sqrt(Math.max(0, length * length - along * along))
      let r =
        T.MathUtils.lerp(radius, distance, weight) + gap * (0.38 + across * 0.58 + Math.max(0, along) * 0.31)
      target.set(x, y, z)
      aim.lerp(target, weight)
      // The near end of a foreshortened line occupies more of the
      // image. Bias the framing toward it on upward-looking shots.
      aim.addScaledVector(approach, gap * (0.417 + Math.max(0, along) * 0.085))
      // Centre the pilot as the helmet crosses the shoulders. Wait for
      // the open jaws to clear before closing on the face.
      if (seal) {
        aim.lerp(target.set(-0.05, 0.1, 0), seal)
        r = T.MathUtils.lerp(r, 1.7, weight * smooth(stroke, 0.32, 0.945))
      }
      eye.copy(aim).addScaledVector(offset, r)
      // The lower arm crosses the near side of the frame on a bank.
      eye.x -= weight * bank * 0.06
      return T.MathUtils.lerp(field, fov, weight) + gap * (8.4 + (id === 4 ? 8.1 * weight : 0))
    },
  }
}
