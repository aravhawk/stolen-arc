import { writePrefix } from './batches'
import * as T from 'three'
import vertexShader from './shaders/braid.vert.glsl?raw'
import fragmentShader from './shaders/braid.frag.glsl?raw'

// The long free span and its two stepped swages share a centreline.
// The shader resolves the circular section around each local tangent.
const depth = [
  -0.026, 0.006, 0.009, 0.014, 0.022, 0.024, 0.033, 0.041, 0.048, 0.952, 0.959, 0.967, 0.986, 0.988, 0.995,
  1.001, 1.012,
]
// The middle rings can round long bends. Use short fillets where the
// line runs through a slide so it follows the groove into the fitting.
const cut = [0, 0, 0.009, 0.018, 0.029, 0.053, 0.127, 0.196, 0.365, 0.217, 0.089, 0.023, 0, 0, 0, 0, 0]
const samples = cut.map((d) => (d === 0 ? 1 : d < 0.1 ? 3 : 6))
const steps = samples.reduce((a, b) => a + b, 0)
const vertices = steps * 2,
  elements = (steps - 1) * 6
// Replace each inside corner by a quadratic tangent to both edges.
// Keep the vertex count constant as a moving tip pays out. The unused
// rings collapse onto one section and keep their last valid tangent.
function bend() {
  const direction = new T.Vector3(),
    incoming = new T.Vector3(),
    outgoing = new T.Vector3()
  const p = new T.Vector3(),
    entry = new T.Vector3(),
    exit = new T.Vector3()
  return (path: T.Vector3[], emit: (k: number, p: T.Vector3, axis: T.Vector3) => void) => {
    let at = 0
    direction.set(0, 1, 0)
    for (let k = 0; k < path.length; k++) {
      const a = path[k],
        s = samples[k]
      if (k > 0) incoming.subVectors(a, path[k - 1])
      else incoming.setScalar(0)
      if (k + 1 < path.length) outgoing.subVectors(path[k + 1], a)
      else outgoing.setScalar(0)
      const l = incoming.length(),
        r = outgoing.length()
      if (l > 1e-8) incoming.multiplyScalar(1 / l)
      if (r > 1e-8) outgoing.multiplyScalar(1 / r)
      const h = Math.min(cut[k], 0.485 * l, 0.485 * r)
      if (h < 1e-7) {
        p.addVectors(incoming, outgoing)
        if (p.lengthSq() > 1e-10) direction.copy(p).normalize()
        for (let i = 0; i < s; i++) emit(at++, a, direction)
        continue
      }
      entry.copy(incoming).multiplyScalar(-h)
      exit.copy(outgoing).multiplyScalar(h)
      for (let i = 0; i < s; i++) {
        const t = i / (s - 1)
        p.copy(a)
          .addScaledVector(entry, (1 - t) ** 2)
          .addScaledVector(exit, t * t)
        direction.lerpVectors(incoming, outgoing, t)
        if (direction.lengthSq() < 1e-12) direction.copy(incoming)
        emit(at++, p, direction.normalize())
      }
    }
  }
}
export function leaders(scene: T.Scene, count: number) {
  const g = new T.BufferGeometry()
  const n = count * vertices
  const points = new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage)
  const axes = new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage)
  const profile = new T.BufferAttribute(new Float32Array(n * 2), 2)
  const index = new T.BufferAttribute(new Uint16Array(elements * count), 1)
  for (let i = 0; i < count; i++) {
    let slot = 0
    for (let k = 0; k < depth.length; k++)
      for (let h = 0; h < samples[k]; h++) {
        const v = i * vertices + 2 * slot
        const radius = k <= 1 || k >= 15 ? 0.009 : k === 14 ? 0.006 : 0.002
        const band = k <= 1 || k >= 14 ? 1 : 0
        profile.setXY(v, -radius, band)
        profile.setXY(v + 1, radius, band)
        if (slot + 1 < steps) index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * elements + 6 * slot)
        slot++
      }
  }
  g.setAttribute('position', points)
  g.setAttribute('normal', axes)
  g.setAttribute('uv', profile)
  g.setIndex(index)
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: T.UniformsUtils.clone(T.UniformsLib.lights),
    lights: true,
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
  })
  const mesh = new T.Mesh(g, material)
  mesh.name = 'Capture lines'
  mesh.frustumCulled = mesh.visible = false
  g.setDrawRange(0, 0)
  scene.add(mesh)
  const tangent = new T.Vector3(),
    v = new T.Vector3(),
    round = bend()
  let used = 0
  function ring(k: number, centre: T.Vector3, axis: T.Vector3) {
    const start = used * vertices + 2 * k
    for (let i = start; i < start + 2; i++) {
      points.setXYZ(i, centre.x, centre.y, centre.z)
      axes.setXYZ(i, axis.x, axis.y, axis.z)
    }
  }
  return {
    draw(a: T.Vector3, b: T.Vector3, inset = 0.026) {
      const length = tangent.subVectors(b, a).length()
      if (length < 0.044) return
      tangent.normalize()
      const scale = Math.min(1, length / 0.11)
      let at = 0
      for (let k = 0; k < depth.length; k++) {
        const h = depth[k]
        const x = h < 0.5 ? Math.max(-inset, h) * scale : length + (h - 1) * scale
        v.copy(a).addScaledVector(tangent, x)
        for (let j = 0; j < samples[k]; j++) ring(at++, v, tangent)
      }
      used++
    },
    curved(p: T.Vector3[]) {
      round(p, ring)
      used++
    },
    flush() {
      mesh.visible = used > 0
      g.setDrawRange(0, elements * used)
      writePrefix(points, vertices * used)
      writePrefix(axes, vertices * used)
      used = 0
    },
  }
}
