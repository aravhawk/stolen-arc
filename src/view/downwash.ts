import * as T from 'three'
import { droplets } from './droplets'
import type { Pilot } from './pilot'
import { palmOutlets, palmRadiusRatio } from './suit/limbs'
import { nozzleOffset, treadDrop } from './suit/sole'
import vertexShader from './shaders/spray.vert.glsl?raw'
import fragmentShader from './shaders/spray.frag.glsl?raw'

const pos = new T.Vector3()
const axis = new T.Vector3()
const local = new T.Matrix4()
const boot = { aperture: new T.Vector3(...nozzleOffset), normal: new T.Vector3(0, -1, 0) }

// The nozzle is 114 mm below the ankle bearing. Intersect its exhaust
// axis with the deck in ship space so roll and pitch affect both the
// impact location and the normal component of the momentum flux.
export function footprint(
  inverse: T.Matrix4,
  bearing: T.Matrix4,
  power: number,
  out: T.Vector4,
  outlet = boot,
  radius = 1,
) {
  local.multiplyMatrices(inverse, bearing)
  pos.copy(outlet.aperture).applyMatrix4(local)
  axis.copy(outlet.normal).transformDirection(local)
  if (axis.y >= -0.05 || pos.y < -0.04) return out.set(pos.x, pos.z, Math.max(0, pos.y), 0)
  const distance = Math.max(0, -pos.y / axis.y)
  pos.addScaledVector(axis, distance)
  const pressure = (power * axis.y * axis.y) / (1 + ((distance * 0.244) / radius) ** 2)
  return out.set(pos.x, pos.z, distance, pressure)
}

// Analytic particle trajectories share a single instanced draw and advance
// in deck time. They continue after shutdown but no fresh water is lifted.
export function downwash(ship: T.Group, grain: T.DataTexture, pilot: Pilot) {
  const ports = Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 0))
  const inverse = new T.Matrix4()
  const uniforms = {
    ports: { value: ports },
    cutoff: { value: -1 },
    jetTint: { value: new T.Color() },
    sprayTime: { value: 0 },
    grain: { value: grain },
  }
  const count = 1728
  const geo = droplets(count, 353)
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
  )
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = 1
  ship.add(mesh)
  return {
    uniforms,
    update(clock: number, height: number, power: number, age: number, tint: T.Color, density: number) {
      mesh.visible = false
      uniforms.cutoff.value = age
      uniforms.jetTint.value.copy(tint)
      uniforms.sprayTime.value = clock
      // The deck still needs the actual footprint of a planted sole
      // after the jet is cold, especially when the struts have yielded.
      ports[2].w = ports[3].w = 0
      if (age > 1.38) power = 0
      if (height > 25 || (!power && Math.abs(height) > 1.8)) {
        ports[0].w = ports[1].w = 0
        return
      }
      ship.updateWorldMatrix(true, false)
      inverse.copy(ship.matrixWorld).invert()
      const assist = age < 0 ? pilot.palmShare * power : 0
      for (let i = 0; i < 2; i++) {
        const ankle = pilot.ankles[i][0]
        ankle.updateWorldMatrix(true, false)
        if (assist) {
          const hand = pilot.wrists[i][1]
          hand.updateWorldMatrix(true, false)
          footprint(inverse, hand.matrixWorld, assist, ports[i + 2], palmOutlets[i], palmRadiusRatio)
        }
        if (power) footprint(inverse, ankle.matrixWorld, power - assist, ports[i])
        else {
          // The nozzle sits 12 mm forward of the sole's contact centre.
          pos.set(0, -treadDrop, 0).applyMatrix4(ankle.matrixWorld).applyMatrix4(inverse)
          ports[i].set(pos.x, pos.z, pos.y, 0)
        }
      }
      geo.instanceCount = Math.min(count, Math.round(count * density))
      mesh.visible = ports[0].w + ports[1].w > 0.018
    },
  }
}
