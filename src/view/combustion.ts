import { writePrefix } from './batches'
import * as T from 'three'
import fragmentShader from './shaders/combustion.glsl?raw'
import type { Blast } from '../sim/encounter'
import { G, type Flight } from '../sim/flight'
import type { Hazard } from '../sim/hazards'

export type Fire = { at: T.Vector3; scale: number; velocity?: T.Vector3; age?: number }

// In a close strike the first flash belongs to the puncture. The
// fuel plume expands across the rest of the airframe over 130 ms.
export function ignitionSize(blast: Blast) {
  if (!blast.breach) return blast.size
  return blast.size * (0.205 + 0.795 * T.MathUtils.smoothstep(blast.age, 0, 0.13))
}

// One instanced screen bound per detonation. Small pulse strikes still use
// the tracer batch. Size is in metres, age in simulated seconds.
export function combustion(parent: T.Group, weather: T.DataTexture) {
  const base = new T.PlaneGeometry(2, 2),
    bounds = new T.InstancedBufferGeometry()
  bounds.setIndex(base.index)
  bounds.setAttribute('position', base.attributes.position)
  const cap = 32
  const spheres = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(T.DynamicDrawUsage)
  const values = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(T.DynamicDrawUsage)
  bounds.setAttribute('sphere', spheres)
  bounds.setAttribute('state', values)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: { weather: { value: weather } },
    vertexShader: `
      attribute vec4 sphere;
      attribute vec4 state;
      varying vec3 eye,ray;
      varying float age,seed,detail,exposure;
      void main(){
        age=state.x;
        seed=state.y;
        detail=state.z;
        vec4 p=viewMatrix*vec4(sphere.xyz,1.);
        eye=(cameraPosition-sphere.xyz)/sphere.w;
        // Compress just the breach flash as it fills the chase optic.
        exposure=state.w>.5?smoothstep(2.72,7.,length(eye)):1.;
        vec3 bound=p.xyz;
        bound.xy+=position.xy*sphere.w*1.33;
        ray=transpose(mat3(viewMatrix))*bound;
        gl_Position=projectionMatrix*vec4(bound,1.);
      }
    `,
    fragmentShader,
  })
  const mesh = new T.Mesh(bounds, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  parent.add(mesh)
  return (s: Flight, blasts: Blast[], density: number, fires?: Fire[], hazards?: Hazard[]) => {
    let n = 0
    for (const b of blasts) {
      if (b.size < 4 || n === cap) continue
      const x = b.x - s.x,
        y = b.h - s.h,
        z = s.z - b.z
      const a = b.age
      const r = ignitionSize(b) * (0.19 + 0.82 * (1 - Math.exp(-a * 5.6)) + 0.113 * a)
      spheres.setXYZW(n, x + 3.41 * a, y + a * a * 4.2, z, r)
      values.setXYZW(
        n,
        a,
        Math.sin(b.x * 6.1 + b.z * 5.4),
        +(b.size >= 10 && density > 0.6),
        b.breach ? 1 : 0,
      )
      n++
    }
    // Broken hardpoints shed hot gas into the slipstream. Feed the same
    // volume integrator as the burst, after reserving room for impacts.
    const count = density > 0.6 ? 6 : 4
    if (fires)
      for (const { at, scale, velocity, age } of fires) {
        const t = (age ?? s.mission?.elapsed ?? 0) * 1.24
        for (let j = 0; j < count && n < cap; j++) {
          const a = (t + j / count) % 1
          if (age !== undefined && a > t) continue
          const swirl = t - a
          const delay = a * 0.62
          const x = at.x + scale * (a * 4 + Math.sin(swirl * 17.8) * a * 2.73) - delay * (velocity?.x ?? 0)
          const y = at.y + scale * (a * 5.94 + a * a * 13.4) - delay * (velocity?.y ?? 0)
          const z = at.z - scale * a * (12.3 + Math.cos(swirl * 11) * 2.76) - delay * (velocity?.z ?? 0)
          const r = scale * (3.06 + Math.sqrt(a) * 7.35)
          spheres.setXYZW(n, x, y, z, r)
          values.setXYZW(n, 0.43 + a * 0.96, Math.sin(swirl * 3.72), 0, 0)
          n++
        }
      }
    // A ruptured engine lays down hot gas along its ballistic arc.
    // Count emission times from separation, so these puffs remain in
    // the air as the casing tumbles and replay can reconstruct any tick.
    // Very close to the eye, limit the screen area of each volume.
    if (hazards) {
      const samples = density > 0.6 ? 8 : 5
      const life = 0.376
      for (const h of hazards) {
        if (h.kind !== 'debris' || n === cap) continue
        const v = h.velocity
        const clock = (h.age * samples) / life
        for (let j = 0; j < samples && n < cap; j++) {
          const born = Math.floor(clock) - j
          if (born < 0) break
          const f = (clock - born) / samples
          const dt = f * life
          const swirl = Math.sin(born * 4.47)
          const roll = (h.age - dt) * 10.9
          const x = h.x - s.x - v.x * dt + 1.24 * swirl + dt * 1.83 + 3.45 * Math.sin(roll + 1.02)
          const y =
            h.h - s.h - v.h * dt - 0.5 * G * dt * dt + 6.91 * dt + 0.88 * swirl + 3.45 * Math.cos(roll)
          const z = s.z - h.z + v.z * dt + Math.cos(born * 2.04) * 1.41
          const radius = 4.93 + 7.2 * Math.sqrt(f) + 1.59 * swirl
          const size = Math.min(radius, Math.sqrt(x * x + y * y + z * z) * 0.251, 1 + dt * 149)
          if (size < 0.1) continue
          spheres.setXYZW(n, x, y, z, size)
          values.setXYZW(n, 0.36 + 1.035 * f ** 0.76, swirl, -1, 0)
          n++
        }
      }
    }
    bounds.instanceCount = n
    mesh.visible = n > 0
    writePrefix(spheres, n)
    writePrefix(values, n)
  }
}
