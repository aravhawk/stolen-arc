import type { Pilot } from './pilot'
import * as T from 'three'
import { writePrefix } from './batches'
import { Yard } from './yard'
import type { rays } from './rays'
import type { vaporBatch } from './vapor'
import type { Round } from '../sim/encounter'
import type { Point } from '../sim/navigation'

// Nose at the simulated impact point, plume anchored at the recessed bell.
// The same instanced, two-sided alloy shader is warm on the deck aircraft.
const length = 0.294
function dart() {
  const shell = new Yard()
  shell.turn(
    0,
    0,
    [
      [0, -0.276, 0x10181b],
      [0.014, -0.294, 0x655544],
      [0.018, -0.294, 0xdba45c],
      [0.015, -0.274, 0x583320],
      [0.021, -0.267, 0x72736d],
      [0.021, -0.222, 0x343a40],
      [0.021, -0.214, 0xc88a28],
      [0.021, -0.098, 0xb6ada2],
      [0.021, -0.077, 0x792417],
      [0.02, -0.056, 0x3c3b3d],
      [0.015, -0.028, 0xb5b0a9],
      [0.008, -0.008, 0x6f6d6a],
      [0, 0, 0x151d22],
    ],
    12,
  )
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * 0.25 + i * Math.PI * 0.5,
      c = Math.cos(a),
      s = Math.sin(a)
    shell.facet(
      0x494645,
      [c * 0.019, s * 0.019, -0.153],
      [c * 0.058, s * 0.058, -0.238],
      [c * 0.058, s * 0.058, -0.276],
      [c * 0.019, s * 0.019, -0.26],
    )
  }
  return shell.geometry()
}

export function salvo(root: T.Group, fx: ReturnType<typeof rays>, mist: ReturnType<typeof vaporBatch>) {
  const { glow, line } = fx
  const carrier = new T.InstancedMesh(
    dart(),
    new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.66, roughness: 0.29, side: T.DoubleSide }),
    24,
  )
  carrier.name = 'Darts'
  carrier.frustumCulled = false
  carrier.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const tone = new T.Color()
  for (let i = 0; i < carrier.count; i++) carrier.setColorAt(i, tone.setScalar(0.94 + 0.04 * (i % 4)))
  root.add(carrier)
  const holder = new T.Object3D()
  const forward = new T.Vector3(0, 0, 1)
  const nozzle = new T.Vector3(),
    tip = new T.Vector3(),
    tail = new T.Vector3()
  const spark = new T.Vector3()
  const vent = new T.Vector3()
  let lit = 0
  let count = 0
  function emit(b: Round, p: T.Vector3, axis: T.Vector3, local: (p: Point) => T.Vector3, pilot: Pilot) {
    const distance = p.length()
    if (distance < 49 && count < carrier.instanceMatrix.count) {
      holder.position.copy(p)
      holder.quaternion.setFromUnitVectors(forward, axis)
      holder.rotateZ(b.target * 1.377 + b.age * 7.2)
      holder.updateMatrix()
      carrier.setMatrixAt(count++, holder.matrix)
    }
    const scale = T.MathUtils.smoothstep(distance, 3, 44)
    nozzle.copy(p).addScaledVector(axis, -length)
    tip.copy(nozzle).addScaledVector(axis, -0.62 - scale * 0.92)
    tail.copy(nozzle).addScaledVector(axis, -1.95)
    const width = 0.017 + 0.086 * scale
    line(nozzle, tip, width, 0xffe4ad, 1.22, width * 0.29, true)
    line(nozzle, tail, width * 1.29, 0xff7d24, 0.44, width * 1.8, true)
    glow(nozzle, Math.min(3.1, 0.21 + distance * 0.081), 0xffab4c, 0.9)
    glow(nozzle, Math.min(0.93, 0.077 + distance * 0.025), 0xfff2c6, 1.6)
    if (b.kind === 'salvo' && b.age < 0.089) {
      const slot = b.station % 2
      if (!(lit & (1 << slot))) {
        lit |= 1 << slot
        // The backplate can rejoin the pilot after the pose matrices
        // were updated. Sample the current bank on the first shot too.
        const pod = pilot.rails[slot].pod
        pod.updateWorldMatrix(true, false)
        const outlet = pod.matrixWorld
        const t = b.age / 0.089
        const flash = (1 - t) ** 2
        vent.set(0, -0.089, 0).applyMatrix4(outlet)
        glow(vent, 0.121 + 0.143 * flash, 0xff681d, flash * 1.04)
        for (const edge of [-1, 1]) {
          spark.set(0.02 * edge, -0.089, 0).applyMatrix4(outlet)
          tail.set(0.023 * edge, -0.112 - 0.063 * t, 0).applyMatrix4(outlet)
          line(spark, tail, 0.008, 0xffbb53, 0.74 * flash, 0.015, true)
        }
      }
    }
    let prev = nozzle
    for (const [j, a] of b.trail.entries()) {
      const q = local(a)
      const d = q.length()
      const k = Math.min(1, d / 17)
      if (j < 5)
        line(prev, q, (0.006 + 0.046 * k) * (1 - j / 5), 0xffaa62, (0.19 + 0.53 * k) * (1 - (j / 5) ** 2))
      const spread = 0.113 + 0.454 * k + j * 0.059
      const age = j / 30
      mist.segment(prev, q, spread, 0.154 * (1 - age) ** 1.79 * Math.min(1, 0.34 + d / 17))
      prev = q
    }
  }
  function flush() {
    carrier.visible = count > 0
    carrier.count = count
    writePrefix(carrier.instanceMatrix, count)
    count = 0
    lit = 0
  }
  return { emit, flush }
}
