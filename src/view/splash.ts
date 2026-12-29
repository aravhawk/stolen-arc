import { environment } from '../sim/campaign'
import entryProfile from './shaders/entry.glsl?raw'
import * as T from 'three'
import { droplets } from './droplets'
import { waterHeight } from '../sim/swell'
import { STEP, clamp, type Flight } from '../sim/flight'
import vertexShader from './shaders/crown.vert.glsl?raw'
import fragmentShader from './shaders/crown.frag.glsl?raw'
import atomize from './shaders/atomize.glsl?raw'

export function exhaust() {
  return {
    tracks: { value: [new T.Vector4(0, 0, 1, 0), new T.Vector4(0, 0, 1, 0)] },
    plasma: { value: new T.Color() },
    entry: { value: new T.Vector4(0, 0, 0, 0) },
  }
}

// Project the actual exhaust axis, including the ankle joint and the
// current roll. The plume expands in flight and only the normal component
// of its momentum opens a cavity. Nozzle scale includes a cyclic flicker.
export function projectJet(track: T.Vector4, nozzle: T.Matrix4 | undefined, level: number, power: number) {
  track.set(0, 0, 1, 0)
  if (!nozzle || level > 16 || power <= 0) return
  const m = nozzle.elements
  const height = level + m[13]
  if (height < 0 || m[5] <= 0) return
  const incidence = m[5] / Math.hypot(m[4], m[5], m[6])
  const distance = height / incidence
  if (incidence <= 0.2 || distance >= 13) return
  const travel = height / m[5]
  const radius = 0.235 + distance * 0.127
  const load = incidence ** 2 * power * (1 - T.MathUtils.smoothstep(distance, 1.1, 13))
  track.set(m[12] - m[4] * travel, m[14] - m[6] * travel, radius, load)
}

// A high-speed camera runs at contact speed, then ramps down to a held
// exposure. Analytic time lets a replay land on precisely the same spray.
export function exposure(seconds: number) {
  return 0.045 + 0.369 * (1 - Math.exp(-Math.max(0, seconds) * 2.7))
}

export function sprayScale(s: Pick<Flight, 'v' | 'vx' | 'vz'>) {
  // Throw scales with the normal impulse. A glancing hit ejects most
  // of its water downrange in a shorter, narrower crown.
  return clamp(Math.hypot(s.v, 0.36 * s.vx, 0.36 * s.vz) / 81, 0.43, 1.26)
}

// Look in from the open side of the hull. The contact camera must clear
// the nearby slope as well as the much smaller crown of a glancing strike.
// Sample once in the middle of the exposure so the horizon holds steady.
export function waterEye(out: T.Vector3, s: Flight, scale: number) {
  const side = Math.abs(s.x) < 58 && s.z > -90 && s.z < 255
  const eyeX = side && s.x > 0 ? 3.98 : -3.98
  const eyeZ = side && s.z > 196 ? -12.46 : 12.46
  out.set(eyeX, 3.36, eyeZ).multiplyScalar(scale)
  const t = s.ticks * STEP + s.phaseOffset + 0.3
  const rise = waterHeight(t, s.x + out.x, s.z - out.z) - waterHeight(t, s.x, s.z)
  const wake = side ? 1.18 : 0
  out.y = Math.max(out.y, 2.12 + rise + wake)
  return out
}

export function waterEntry(scene: T.Scene, grain: T.DataTexture, wash = exhaust()) {
  const uniforms = {
    ...wash,
    clock: { value: 0 },
    level: { value: 0 },
    grain: { value: grain },
    elapsed: { value: 0 },
    impulse: { value: 1 },
    carry: { value: new T.Vector2() },
    exposure: { value: 1 },
  }
  const count = 9750
  const shape = droplets(count, 6871)
  const fountain = new T.Mesh(
    shape,
    new T.ShaderMaterial({
      uniforms,
      vertexShader: vertexShader
        .replace('#include <entry_profile>', entryProfile)
        .replace('#include <atomize>', atomize),
      fragmentShader,
      transparent: true,
      depthWrite: false,
    }),
  )
  fountain.frustumCulled = false
  fountain.visible = false
  scene.add(fountain)
  return (s: Flight, age: number, budget: number, time = 0, level = 0) => {
    const jets = wash.tracks.value
    fountain.visible = age > 0 || jets[0].w > 0 || jets[1].w > 0
    uniforms.entry.value.setScalar(0)
    if (!fountain.visible) return
    shape.instanceCount = Math.ceil((age > 0 ? count : 7800) * budget)
    uniforms.level.value = level
    uniforms.clock.value = time
    uniforms.elapsed.value = age
    uniforms.impulse.value = sprayScale(s)
    uniforms.exposure.value = environment(s.run) === 3 ? 0.6 : 1
    // Positive z travels toward the bow in the simulation and into the screen in view space.
    const drift = uniforms.carry.value.set(s.vx, -s.vz)
    if (age > 0) {
      drift.multiplyScalar(0.14).clampLength(0, 4.5)
      uniforms.entry.value.set(drift.x, drift.y, uniforms.impulse.value, age)
    }
  }
}
