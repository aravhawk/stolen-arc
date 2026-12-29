import * as T from 'three'
import { sequence } from '../sim/campaign'
import { strikePower } from '../sim/hazards'
import type { Hazard } from '../sim/hazards'
import vertexShader from './shaders/discharge.vert.glsl?raw'
import fragmentShader from './shaders/discharge.frag.glsl?raw'

// Subdivide the leader in metres with finer spans around encounter
// altitude. Secondary streamers carry less current and taper toward the
// tip. Both strokes illuminate the same conductive path.
function channel() {
  const random = sequence(81)
  // Extra knots near the flight path shouldn't move the parent forks.
  const detail = sequence(813)
  const start: number[] = []
  const end: number[] = []
  const V = T.Vector3
  function span(a: T.Vector3, b: T.Vector3, order: number, power: number) {
    start.push(a.x, a.y, a.z, order)
    end.push(b.x, b.y, b.z, power)
  }
  function split(a: T.Vector3, b: T.Vector3, depth: number, order: number, power: number, tail: number) {
    if (!depth) {
      const length = a.distanceTo(b)
      if (Math.abs(a.y) < 75 && length > 0.284) {
        const mid = a.clone().lerp(b, 0.5)
        const k = length * 0.44
        mid.x += (detail() - 0.5) * k
        mid.y += (detail() - 0.5) * k
        mid.z += (detail() - 0.5) * k
        span(a, mid, order, power)
        span(mid, b, order, (power + tail) * 0.5)
      } else span(a, b, order, power)
      return
    }
    const d = a.distanceTo(b)
    const curve = d * (order ? 0.48 : 0.365)
    const mid = a
      .clone()
      .lerp(b, 0.5)
      .add(new V((random() - 0.5) * curve, (random() - 0.5) * curve * 0.87, (random() - 0.5) * curve))
    const strength = 0.5 * (power + tail)
    split(a, mid, depth - 1, order, power, strength)
    const fork = order === 0 ? depth === 4 || depth === 3 : order === 1 && depth === 2
    if (fork && random() < (order ? 0.47 : 0.59)) {
      const lateral = (random() > 0.5 ? 1 : -1) * d * (order ? 0.82 : 0.76 + random() * 0.91)
      const tip = mid.clone().addScaledVector(b.clone().sub(a), 0.27 + random() * 0.79)
      tip.x += lateral
      tip.z += d * (random() - 0.5) * 2.41
      split(mid, tip, order ? 2 : 4, order + 1, strength * (order ? 0.33 : 0.51), strength * 0.017)
    }
    split(mid, b, depth - 1, order, strength, tail)
  }
  for (const sign of [-1, 1]) {
    let last = new V()
    for (const y of [6.7, 18, 49, 132, 357, 962, 2600, 6200]) {
      const next = new V((random() - 0.5) * y * 0.65, y * sign, (random() - 0.5) * y * 0.51)
      split(last, next, 5, 0, 1, 1)
      last = next
    }
  }
  const g = new T.InstancedBufferGeometry()
  // Z indexes the 16 possible subspans of one instanced ribbon.
  // Subpixel spans render a single quad in the same draw.
  const vertex: number[] = [],
    index: number[] = []
  for (let i = 0; i < 16; i++) {
    const a = i * 4
    vertex.push(-1, 0, i, 1, 0, i, -1, 1, i, 1, 1, i)
    index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
  }
  g.setIndex(index)
  g.setAttribute('position', new T.Float32BufferAttribute(vertex, 3))
  g.setAttribute('source', new T.InstancedBufferAttribute(new Float32Array(start), 4))
  g.setAttribute('sink', new T.InstancedBufferAttribute(new Float32Array(end), 4))
  g.instanceCount = start.length / 4
  return g
}

export function discharge(parent: T.Group) {
  const power = { value: new T.Vector3() }
  const ribbon = new T.ShaderMaterial({
    uniforms: { power },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.AdditiveBlending,
    vertexShader,
    fragmentShader,
  })
  const mesh = new T.Mesh(channel(), ribbon)
  mesh.name = 'leader'
  mesh.frustumCulled = false
  parent.add(mesh)
  mesh.visible = false
  return (at?: T.Vector3, hazard?: Hazard) => {
    const age = hazard ? hazard.age - hazard.impact : Infinity
    mesh.visible = !!at && age > -0.32 && age < 0.46
    if (!mesh.visible || !at || !hazard) return
    mesh.position.copy(at)
    mesh.rotation.y = Math.sin(hazard.x * 0.07 + hazard.z * 0.19) * 1.23
    const leader = 0.1 * Math.exp(7 * age)
    power.value.set(age, age < 0 ? leader : strikePower(age) * 1.97, hazard.h)
  }
}
