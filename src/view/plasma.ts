import { shockSlope } from '../sim/air'
import { powered, STEP, type Body, type Flight } from '../sim/flight'
import * as T from 'three'

import exhaust from './shaders/plume.glsl?raw'
import { nozzleOffset } from './suit/sole'
import { palmOutlets, palmRadiusRatio, steeringPort } from './suit/limbs'

// The packed feeds follow the two main engines and the two steering
// jets. The face and the exhaust share one latch and one cutoff.
export const jetIds = [5, 6, 0, 1] as const
export function openJet(feed: T.Vector4, channel: number, s: Flight | undefined, demand: number) {
  const id = jetIds[channel]
  if (!s || s.status === 'impact' || !powered(s, id)) {
    feed.setComponent(channel, 0)
    return 0
  }
  if (demand > 0.001) {
    feed.setComponent(channel, 1 + demand)
    return demand
  }
  // The backup bus can trip while the pilot holds the burn. Keep
  // amber on the port until the first live tick of the next cycle.
  const contact = s.parts[id].coupling
  const age = contact ? (s.ticks - contact.at) * STEP - contact.duration : Infinity
  const flash = age < 0.28 ? Math.exp(-age * 16) : 0
  feed.setComponent(channel, s.hot || s.relighting ? -1 : 0.57 + 0.43 * flash)
  return 0
}

// A closed proxy only bounds the fragment work. The sampled volume
// remains three-dimensional even when viewed directly into a nozzle.
const length = 2.94
const volume = new T.CylinderGeometry(0.31, 0.31, length, 16).translate(0, -length / 2, 0)

// Carry the whole axis in eye space. The fragment can then test depth
// before bending light, even if the camera looks straight up the jet.
export function heatColumn(frame: T.Matrix4, plane: T.Vector4, source: T.Vector4, column: T.Vector4) {
  const m = frame.elements
  const radius = Math.hypot(m[0], m[1], m[2])
  const visible = plane.w <= 0 ? 0 : plane.y > 0 ? Math.min(1, plane.w / (length * plane.y)) : 1
  source.set(m[12], m[13], m[14], radius)
  column.set(-length * m[4], -length * m[5], -length * m[6], visible)
  return visible > 0
}

export function plasma(parent: T.Group, id: number, palm = false) {
  const boot = id > 4,
    side = id === 0 ? 1 : -1
  const uniforms = {
    tint: { value: new T.Color() },
    clock: { value: 0 },
    eye: { value: new T.Vector3() },
    plane: { value: new T.Vector4(0, 0, 0, 1) },
  }
  const mesh = new T.Mesh(
    volume,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // A hot gas adds radiance without occluding reflected sky.
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneFactor,
      uniforms,
      vertexShader: `
    varying vec3 pos;
    void main(){
      pos=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
    }`,
      fragmentShader: exhaust,
    }),
  )
  if (boot) mesh.position.set(...nozzleOffset)
  else if (palm) {
    const { aperture, normal } = palmOutlets[id]
    mesh.position.copy(aperture)
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), normal)
  } else {
    const { center, normal, angle } = steeringPort(side)
    mesh.position.copy(center).addScaledVector(normal, -0.005)
    mesh.rotation.z = angle
  }
  parent.add(mesh)
  const jet = { mesh, plane: uniforms.plane.value }
  const transpose = new T.Matrix4()
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    // The deck renders a second view from below the surface.
    mesh.worldToLocal(uniforms.eye.value.copy(camera.position))
  }
  return (time: number, active: boolean, tint: T.Color, power: number, plane: T.Vector4) => {
    mesh.visible = active
    if (!active) return
    uniforms.tint.value.copy(tint)
    const width = boot ? 1 : palm ? palmRadiusRatio : 0.55
    mesh.scale.set(width, (boot ? 1 : 0.61) * power * (1 + 0.009 * Math.sin(39 * time + id)), width)
    uniforms.clock.value = time + id * 2.21
    mesh.updateWorldMatrix(true, false)
    uniforms.plane.value.copy(plane).applyMatrix4(transpose.copy(mesh.matrixWorld).transpose())
    return jet
  }
}

// Locate the bright core along the scaled jet, in front of a wet
// deck or the waterline. Fade the source as the gap collapses so a
// point light at a planted heel can't overexpose the return lip.
type Plume = { mesh: T.Mesh; plane: T.Vector4 }
export function jetLight(out: T.Vector4, jet: Plume | undefined, reach: number, power: number) {
  if (!jet || jet.plane.w <= 0 || power <= 0) {
    out.set(0, 0, 0, 0)
    return
  }
  const plane = jet.plane
  const d = plane.y > 0 ? Math.min(reach, (0.62 * plane.w) / plane.y) : reach
  const m = jet.mesh.matrixWorld.elements
  out.set(m[12] - d * m[4], m[13] - d * m[5], m[14] - d * m[6], power * (d / reach) ** 2)
}

// Aim one light down each axis. When a weapon borrows the second
// light the remaining source carries the first moment of the pair.
export function spill(
  lamp: T.PointLight,
  weapon: T.PointLight,
  left: T.Vector4,
  right: T.Vector4,
  tint: T.Color,
) {
  const total = left.w + right.w
  lamp.intensity = total
  if (!total) return
  lamp.color.set(0x9edbff).lerp(tint, 0.74)
  lamp.position.set(left.x, left.y, left.z)
  if (weapon.intensity || !left.w || !right.w) {
    lamp.position.lerp(right, right.w / total)
    return
  }
  lamp.intensity = left.w
  weapon.position.set(right.x, right.y, right.z)
  weapon.color.copy(lamp.color)
  weapon.distance = lamp.distance
  weapon.intensity = right.w
}

// Keep one airflow frame in the scene. The lens integrates the droplets
// against scene depth, so the pilot can pass through the condensation.
export function vapor(scene: T.Scene, rim: T.DirectionalLight) {
  const cone = new T.Object3D()
  const axis = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  const rotation = new T.Quaternion()
  const radius = 2.6 - 0.012,
    depth = 2.82,
    apex = 1.18
  const slant = Math.hypot(radius, depth)
  // Unit cone with +Y pointing downstream from the tip. The lens can
  // sample a circular cross-section without copying the rig dimensions.
  const unit = new T.Matrix4().makeScale(1 / radius, -1 / depth, 1 / radius).setPosition(0, apex / depth, 0)
  const air = {
    shockView: { value: new T.Matrix4() },
    shockMist: { value: new T.Vector2() },
    shockSun: { value: new T.Vector3() },
    shockTint: { value: new T.Color() },
  }
  scene.add(cone)
  const update = (time: number, power: number, mach: number, flow: Body) => {
    cone.visible = power > 0.01
    air.shockMist.value.set(cone.visible ? power : 0, time)
    if (!cone.visible) return
    // A bank or a sudden reversal rotates the pilot before the velocity
    // vector follows. Align the pressure front with the relative airflow.
    axis.set(flow.vx, -flow.v, -flow.vz).normalize()
    cone.quaternion.setFromUnitVectors(up, axis)
    const { sine, cosine } = shockSlope(mach)
    const radial = (slant * sine) / radius
    const length = (slant * cosine) / depth
    cone.scale.set(radial, length, radial)
    cone.position.copy(axis).multiplyScalar(0.476 - 0.045 * length)
  }
  // The scene render has updated both world matrices and the sun
  // (including lightning) before the film pass reads these uniforms.
  function view(camera: T.Camera) {
    if (!cone.visible) return
    air.shockSun.value.copy(rim.position).normalize().applyQuaternion(rotation.copy(cone.quaternion).invert())
    air.shockTint.value.copy(rim.color).multiplyScalar(Math.sqrt(rim.intensity / 4.27))
    air.shockView.value.copy(cone.matrixWorld).invert().multiply(camera.matrixWorld).premultiply(unit)
  }
  return Object.assign(update, { air, view })
}
