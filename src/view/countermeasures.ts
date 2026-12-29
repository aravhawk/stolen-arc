import * as T from 'three'
import { fieldStrength } from '../sim/emitters'
import { sequence } from '../sim/campaign'
import type { Point } from '../sim/navigation'
import { G, STEP, type Flight } from '../sim/flight'
import type { Pilot } from './pilot'
import fragmentShader from './shaders/induction.glsl?raw'

type Beam = (
  a: T.Vector3,
  b: T.Vector3,
  radius: number,
  color: number,
  power?: number,
  endRadius?: number,
  taper?: boolean,
) => void
type Flare = (p: T.Vector3, size: number, color: number, strength?: number) => void

// Two bowed sheets running aft from the emitters. Leave the sight line
// and the pilot's back open. The boss scales the same geometry across
// the outboard nacelles while its generators are still connected.
function curtains() {
  const positions: number[] = [],
    indices: number[] = []
  const rows = 32,
    cols = 9
  for (const side of [-1, 1])
    for (let row = 0; row <= rows; row++)
      for (let col = 0; col <= cols; col++) {
        const k = positions.length / 3
        positions.push(side, (row / rows) * 2 - 1, col / cols)
        if (row && col) indices.push(k - cols - 2, k - 1, k, k, k - cols - 1, k - cols - 2)
      }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  return geometry
}

export function countermeasures(root: T.Group, weather: T.DataTexture, line: Beam, glow: Flare) {
  const geometry = curtains()
  const clock = { value: 0 }
  function sheet(ship: boolean) {
    const mesh = new T.Mesh(
      geometry,
      new T.ShaderMaterial({
        uniforms: {
          weather: { value: weather },
          time: clock,
          energy: { value: 1 },
          flash: { value: 0 },
          ship: { value: +ship },
        },
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
        vertexShader: `
      uniform float time,energy,ship;
      varying vec3 coord;
      void main() {
        coord=position;
        float t=position.y, k=position.z;
        float extent=1.-t*t;
        float stream=sin(12.*t-7.1*time+position.x*2.1+4.*k);
        float w=.27+(.32+.37*energy)*extent+.27*(k-.4)+.015*stream;
        float h=-.023+t*(.92+.31*k);
        float z=.43+.24*extent-1.43*k+.26*t;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x*w,h,z,1.);
      }`,
        fragmentShader,
      }),
    )
    mesh.name = ship ? 'engine field' : 'parry'
    mesh.frustumCulled = false
    mesh.visible = false
    root.add(mesh)
    return mesh
  }
  const guard = sheet(false),
    field = sheet(true)
  field.scale.set(43, 18, 53)
  const hit = new T.Vector3(),
    v = new T.Vector3(),
    p = new T.Vector3(),
    q = new T.Vector3()
  const source = new T.Vector3()
  // Reuse the stack across flashes. Seed by contact tick so the same
  // electrical path survives a camera change or a backwards replay seek.
  const nodes = Array.from({ length: 8 }, () => new T.Vector3())
  const tips = nodes.map(() => new T.Vector3())
  function connect(seed: number, power: number) {
    const rng = sequence(seed)
    function spark(a: T.Vector3, b: T.Vector3, depth: number, branch: boolean) {
      const span = a.distanceTo(b)
      if (depth === 0 || span < 0.074) {
        const width = Math.min(0.025, 0.006 + a.length() * 0.00053)
        line(a, b, width * (branch ? 0.49 : 1), branch ? 0x80b2ff : 0xcde6ff, power * (branch ? 0.61 : 1.78))
        return
      }
      const w = span * (branch ? 0.41 : 0.136)
      const mid = nodes[depth].lerpVectors(a, b, 0.5)
      mid.x += (rng() - 0.5) * w
      mid.y += (rng() - 0.5) * w
      mid.z += (rng() - 0.5) * w
      spark(a, mid, depth - 1, branch)
      if (!branch && depth >= 3 && depth < 7 && rng() < 0.29) {
        const tip = tips[depth].lerpVectors(mid, b, 0.25 + rng() * 0.63)
        tip.x += (rng() - 0.5) * span * 0.52
        tip.y += (rng() - 0.5) * span * 0.64
        tip.z += (rng() - 0.5) * span * 0.58
        spark(mid, tip, depth - 1, true)
      }
      spark(mid, b, depth - 1, branch)
    }
    spark(source, hit, 7, false)
  }
  const scale = new T.Vector3()
  // Eject hot particles into the outward hemisphere. Integrate a
  // short, drag-limited flight in the moving frame of the impact.
  const surfaceNormal = new T.Vector3()
  const tangent = new T.Vector3()
  function scatter(normal: Point, slide: Point, speed: number, age: number, seed: number) {
    const peak = 0.22 + 0.78 * Math.min(1, Math.sqrt(speed / 370))
    const decay = Math.exp(-12 * age)
    const radius = 0.3 + 2 * peak
    glow(hit, radius, 0x79c9ff, 0.95 * peak * decay)
    glow(hit, radius * 0.38, 0xe9faff, 1.6 * peak * decay)
    surfaceNormal.set(normal.x, normal.h, -normal.z)
    tangent.set(slide.x, slide.h, -slide.z)
    const shutter = Math.min(0.009, age)
    const at = (1 - Math.exp(-5.8 * age)) / 5.8
    const tail = (1 - Math.exp(-5.8 * (age - shutter))) / 5.8
    const rng = sequence(seed)
    for (let i = 0; i < 86; i++) {
      const life = 0.062 + rng() * 0.27
      const drift = rng(),
        push = rng(),
        length = rng(),
        heat = rng(),
        width = rng()
      const phi = rng() * Math.PI * 2
      if (age >= life) continue
      v.set(Math.sin(phi), Math.cos(phi * 7.2), Math.cos(phi))
      v.addScaledVector(surfaceNormal, -v.dot(surfaceNormal)).normalize()
      v.multiplyScalar(peak * (1.6 + length ** 2 * 16))
      v.addScaledVector(tangent, drift ** 2 * 0.3)
      v.addScaledVector(surfaceNormal, peak * (2 + push ** 2 * 20))
      p.copy(hit).addScaledVector(v, at)
      q.copy(hit).addScaledVector(v, tail)
      p.y -= 0.5 * G * age * age
      q.y -= 0.5 * G * (age - shutter) ** 2
      const cool = 1 - age / life
      const color = heat > 0.9 ? 0xb8edff : heat * cool > 0.43 ? 0xffc772 : 0xff5a17
      const size = (0.0012 + 0.006 * width ** 2) * 1.55
      line(p, q, size, color, peak * cool * (0.39 + 0.94 * heat), size * 0.16, true)
      if (width > 0.81) glow(p, size * 13, color, 0.48 * cool * peak)
    }
  }
  function emit(s: Flight, pilot: Pilot, time: number) {
    clock.value = time
    const m = s.mission!
    const energy = fieldStrength(s)
    const last = m.deflections.at(-1)
    const flash = last ? Math.exp(-(s.ticks - last.tick) * STEP * 17) : 0
    guard.visible = energy > 0 || flash > 0.01
    if (guard.visible) {
      pilot.torso.updateWorldMatrix(true, false)
      pilot.torso.matrixWorld.decompose(guard.position, guard.quaternion, scale)
      guard.material.uniforms.energy.value = energy
      guard.material.uniforms.flash.value = flash
      for (const side of [-1, 1]) {
        pilot.torso.localToWorld(source.set(side * 0.236, 0.208, -0.136))
        glow(source, 0.69, 0x9eceff, 0.52 * energy + 0.91 * flash)
      }
    }
    for (const d of m.deflections) {
      const surface = d.surface
      const age = (s.ticks - d.tick) * STEP + (surface?.age ?? 0)
      hit.set(d.x - s.x, d.h - s.h, s.z - d.z)
      if (surface) {
        const { velocity } = surface
        hit.x += velocity.x * age
        hit.y += velocity.h * age
        hit.z -= velocity.z * age
      }
      const distance = hit.length()
      const decay = 1 - age / 0.42
      if (surface) scatter(surface.normal, surface.slide, surface.speed, age, d.tick)
      else {
        glow(hit, Math.min(8.8, distance * 0.28), 0xbde8ff, 0.94 * decay ** 4)
        glow(hit, Math.min(4.1, distance * 0.18), 0xffffff, 0.86 * decay ** 5)
      }
      if (distance < 0.55) continue
      // The nearer shoulder discharges along a branching ion path. The
      // destination stays fixed as the pilot flies past the contact.
      if (age < 0.126) {
        const side = Math.sign(pilot.torso.worldToLocal(p.copy(hit)).x) || 1
        pilot.torso.localToWorld(source.set(side * 0.24, 0.201, -0.141))
        connect(d.tick, 1 - age / 0.126)
      }
      if (surface) continue
      for (let i = 0; i < 37; i++) {
        const phi = 2.4 * i
        v.set(Math.sin(phi), Math.sin(phi * 7), Math.cos(phi)).normalize()
        v.multiplyScalar((3 + (i % 7) * 1.48) * Math.min(1, distance * 0.042))
        p.copy(hit).addScaledVector(v, 1 - Math.exp(-age * 4.6))
        q.copy(p).addScaledVector(v, -Math.min(4.6 * age, 0.109) * decay)
        line(p, q, 0.024 * decay, i % 4 ? 0xffb15e : 0xccefff, decay)
      }
    }
  }
  return { field, guard, emit }
}
