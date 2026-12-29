import { harness, type Piece } from '../../sim/flight'
import * as T from 'three'
import { payOut, tension } from './guide'
import { Finish as F } from './finish'
import { frame, pi, sides, type Panels } from './surface'
import type { Pilot } from '../pilot'

// The rear drum bridges the spine. A shallower pair of reels faces
// the spring contacts recessed in the front of the torso.
export const rackEye = [0.043, 0.156, -0.1657, 0.043, 0.156, -0.172]
export const chestEye = [0.124, 0.119, 0.161, 0.124, 0.119, 0.151]
export function fairleads(m: Panels, eye: number[]) {
  const [, , , x, y, z] = eye
  const back = z < 0
  for (const side of sides) {
    const axis = back ? new T.Vector3(0, 0, 1) : new T.Vector3(-side * 0.281, 0.184, -1)
    const socket = frame(new T.Vector3(side * x, y, z), axis)
    if (back)
      m.socket(
        socket,
        [
          [0.024, -0.034, F.Exhaust],
          [0.023, -0.031, F.Graphite],
          [0.02, -0.029, F.Steel],
          [0.016, -0.029, F.Exhaust],
          [0.016, -0.023, F.Brass],
          [0.014, -0.021, F.Silver],
          [0.013, -0.021, F.Graphite],
          [0.013, -0.006, F.Steel],
        ],
        20,
      )
    m.socket(
      socket,
      [
        [0.014, back ? -0.008 : -0.012, F.Rubber],
        [0.013, -0.002, F.Graphite],
        [0.012, 0, F.Steel],
        [0.009, 0, F.Brass],
        [0.008, 0.002, F.Silver],
        [0.007, 0.002, F.Brass],
        [0.005, 0.0005, F.Exhaust],
        [0, 0, F.Rubber],
      ],
      16,
    )
    for (let i = 0; i < 3; i++) {
      const a = ((i * 2 + 0.1) * pi) / 3
      m.socket(
        socket,
        [
          [0.012, -0.001, F.Exhaust],
          [0.011, 0.001, F.Graphite],
          [0.009, 0.001, F.Steel],
        ],
        3,
        a,
        a + 0.446,
      )
    }
  }
}

const { smoothstep, lerp } = T.MathUtils
const turn = new T.Vector3()

// A superellipse through the clearance limits for outstretched arms,
// helmet and trailing feet. Both the cable and shell use this turn.
function passage(out: T.Vector3, origin: T.Vector3, angle?: number) {
  const phase = angle ?? harness.turn(origin.x, origin.y)
  const x = Math.cos(phase),
    y = Math.sin(phase)
  const r = (x ** 4 + y ** 4) ** 0.25
  return out.set((1.555 * x) / r, (1.46 * y) / r - 0.373, 0)
}

function bypass(z: number) {
  return 1 - smoothstep(z, -0.42, 1.31)
}

export function approachShell(
  part: T.Group,
  id: number,
  origin: T.Vector3,
  stroke: number,
  progress: number,
  winch: Piece['winch'],
  liner?: T.Mesh,
) {
  // Positive depth points out of the receiving side of the torso.
  const sign = id === 3 ? 1 : -1
  const depth = origin.z * sign
  const orbit = bypass(depth)
  const redirect = orbit * smoothstep(stroke, 0.009, 0.321)
  const transit = smoothstep(stroke, 0.113, 0.561)
  const k = progress + (1 - progress) * smoothstep(stroke, 0.281, 0.632)
  const centre = 1 - smoothstep(stroke, 0.38, 0.677)
  passage(turn, origin, winch?.turn)
  // The back plate must miss the centreline even under the heels.
  // The nearer outside edge of the pack sets the minimum offset.
  if (id === 2) turn.x = (turn.x < 0 ? -1 : 1) * Math.max(0.462, Math.abs(turn.x))
  const v = part.position
  v.copy(origin).multiplyScalar(1 - k)
  v.x = lerp(v.x, turn.x * centre, redirect)
  v.y = lerp(v.y, turn.y * centre, redirect)
  const depthRange = sign * lerp(0.755, 0.925, orbit)
  v.z *= 1 - orbit * transit
  v.z += depthRange * smoothstep(stroke, 0.011, 0.454) * (1 - smoothstep(stroke, 0.472, 0.785))
  // Keep the rear lips clear of the shoulders until both halves
  // are centred. The last axial travel loads the power contacts.
  v.z += sign * 0.244 * smoothstep(stroke, 0.407, 0.751) * (1 - smoothstep(stroke, 0.82, 0.999))
  if (id === 3 && liner) {
    const press = smoothstep(stroke, 0.844, 1)
    v.z += 0.026 * (smoothstep(stroke, 0.425, 0.68) - press)
    liner.position.z = -0.018 * press
  }
}

export function shellGuide() {
  const flex = [0.013, 0.023, 0.039, 0.032, 0.04, 0.035, 0.012, 0.002, 0.001]
  const p = Array.from({ length: 17 }, () => new T.Vector3())
  const relative = new T.Matrix4()
  const centre = new T.Vector3(),
    round = new T.Vector3(),
    slot = new T.Vector3(),
    aim = new T.Vector3(),
    exit = new T.Vector3(),
    elbow = new T.Vector3()
  const pay = payOut()
  return (
    pilot: Pilot,
    id: number,
    j: number,
    extension: number,
    stroke: number,
    winch: Piece['winch'],
    origin?: T.Vector3,
  ) => {
    const part = pilot.parts[id],
      frame = pilot.torso,
      jaw = part.children[j]
    const side = j ? 1 : -1,
      face = id === 3 ? 1 : -1
    const [x, y, z, u, v, w] = id === 3 ? chestEye : rackEye
    relative.copy(frame.matrixWorld).invert().multiply(part.matrixWorld)
    centre.setFromMatrixPosition(relative)
    const distance = centre.length(),
      depth = face * centre.z
    jaw.updateMatrix()
    p[1].set(side * x, y, z + (pilot.liners[id]?.position.z ?? 0))
    p[15]
      .set(side * u, v, w)
      .applyMatrix4(jaw.matrix)
      .applyMatrix4(relative)
    const reach = p[1].distanceTo(p[15])
    if (reach < 0.044) return

    // The first two guides leave the socket along the socket normal.
    // The free span wraps the same end of the pilot as the plate.
    const start = origin ?? centre
    passage(round, start, winch?.turn)
    const orbit = bypass(face * start.z) * (1 - smoothstep(stroke, 0.101, 0.441))
    const back = 1 - smoothstep(depth, -0.82, 0.58)
    const under = 1 - smoothstep(round.y, -1.76, -0.58)
    p[2].copy(p[1])
    p[2].z += face * 0.021
    p[3].set(side * x, y, face * 0.304)
    p[4].set(side * x, y, face * 0.529)
    p[5].set(side * x, y, face * (0.76 + 0.127 * under))
    const clear = smoothstep(-centre.y, 0.8, 1.53)
    const centred = smoothstep(depth, 0.21, 0.59) * (1 - clear)
    p[5].z = face * lerp(face * p[5].z, Math.min(0.77, Math.max(0.381, depth - 0.219)), centred)
    p[6].lerpVectors(p[5], centre, 0.19)
    p[7].lerpVectors(p[5], centre, 0.43)
    p[8].lerpVectors(p[5], centre, 0.7)
    elbow.set(round.x * 0.67 + side * 0.091, lerp(y, round.y, 0.707), face * (0.831 + 0.225 * under))
    p[6].lerp(elbow, orbit)
    elbow.set(round.x * 0.925 + side * 0.062, lerp(y, round.y, 0.973), face * (0.617 + 0.338 * under))
    p[7].lerp(elbow, orbit)
    elbow.set(round.x + side * 0.051, round.y, face * (0.518 - 0.882 * back * smoothstep(-depth, 1.42, 3)))
    p[8].lerp(elbow, orbit)

    // Follow the rotating exit guide through the slot between the jaws.
    // The last section runs straight into the drum on the moving half.
    p[12]
      .set(side * u, v, w - face * 0.046)
      .applyMatrix4(jaw.matrix)
      .applyMatrix4(relative)
    slot.set(side * 0.009, v, w - face * 0.098)
    const startAngle = winch?.exit ?? harness.exit(start.y, face * start.z)
    const pull = smoothstep(stroke, 0.144, 0.564)
    // A nearly axial approach can arrive on either side of the pilot.
    // Roll the outlet toward the near edge as the plate comes level.
    const above = Math.abs(startAngle) < 0.394 ? round.y < y : startAngle > 0
    const angle = lerp(startAngle, above ? 2.78 : -2.78, pull)
    exit
      .set(0, 0.462 * Math.sin(angle), face * 0.462 * Math.cos(angle))
      .add(slot)
      .applyMatrix4(relative)
    slot.applyMatrix4(relative)
    p[9].copy(exit)
    p[8].lerp(p[9], 0.28)
    for (let i = 6; i <= 8; i++)
      p[i].z = face * lerp(face * p[i].z, Math.min(face * p[i].z, depth - 0.155), centred)

    // Round the outside of the jaw on lateral approaches. Carry a
    // low pass below the heel and a high pull ahead of the glove.
    const skirt =
      smoothstep(Math.abs(centre.x), 0.37, 0.823) *
      (1 - smoothstep(Math.abs(centre.y), 0.91, 1.537)) *
      smoothstep(depth, -3.1, -0.71)
    aim.lerpVectors(slot, exit, 1.193)
    aim.x -= T.MathUtils.clamp(0.598 * centre.x, -0.526, 0.526)
    p[8].lerp(aim, skirt)
    for (let i = 5; i <= 8; i++) {
      const weight = i < 8 ? 1 : smoothstep(depth, -1.27, -0.061) * (1 - smoothstep(-p[i].y, 0.946, 1.603))
      const out = face * p[i].z
      p[i].z = face * lerp(out, Math.max(out, 0.745), clear * weight)
    }
    const sweep = clear * (1 - smoothstep(depth, -0.223, 0.767))
    p[7].y = lerp(p[7].y, Math.min(p[7].y, -1.465), sweep)
    p[8].y = lerp(p[8].y, Math.min(p[8].y, -1.561), sweep)
    if (face > 0) {
      const high = smoothstep(centre.y, 0.415, 0.96) * smoothstep(depth, -2.35, -0.52)
      p[8].z = lerp(p[8].z, Math.max(p[8].z, 0.712), high)
      const lateral = Math.max(smoothstep(Math.abs(centre.x), 0.77, 1.28), high)
      for (let i = 5; i <= 7; i++) p[i].z = lerp(p[i].z, Math.max(p[i].z, 0.77), lateral)
    }
    p[10].lerpVectors(exit, slot, 0.501)
    p[11].lerpVectors(slot, p[12], 0.237)

    // Take up the free span as the line straightens between the bores.
    const settle = 1 - smoothstep(distance, 0.656, 0.945)
    const slope = Math.hypot(centre.x, centre.y) / Math.max(depth, 0.25)
    // The leading lip shields the chest socket on approach. As the
    // shell rolls level, the line can pull straight through the mouth.
    const exposed = smoothstep(stroke, 0.028, 0.39)
    const lift =
      face > 0
        ? smoothstep(depth, 0.455, 0.68) * (1 - smoothstep(slope, 0.41, lerp(0.74, 1.53, exposed)))
        : smoothstep(depth, 0.317, 0.744) * (1 - smoothstep(slope, 0.82, 1.53))
    for (let i = 3; i <= 11; i++)
      p[i].lerp(aim.lerpVectors(p[2], p[12], (i - 2) / 10), Math.max(settle, lift))
    const tight = 1 - smoothstep(reach, 0.067, 0.174)
    p[12].lerp(p[15], 0.53 * tight)
    p[2].lerp(p[1], 0.35 * tight)
    for (let i = 3; i <= 11; i++) p[i].lerp(aim.lerpVectors(p[2], p[12], (i - 2) / 10), tight)
    tension(p, flex, aim)
    return pay(p, extension, frame.matrixWorld)
  }
}
