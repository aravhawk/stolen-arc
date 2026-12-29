import * as T from 'three'
import type { Tier } from '../settings'
import type { wetReflection } from './reflection'
import lashing from './shaders/lashing.glsl?raw'
import fragmentShader from './shaders/platen.glsl?raw'
import { serviceBay } from './bay'
export { finishes } from './suit/finish'
export type Turntable = {
  mark: number
  angle: number
  zoom: number
  scan: number
  deploy: boolean
  unsealed: boolean
}

// The farthest surface of the deployed suit stays in the near field of
// the inspection lens, even as the launch rails turn away from the camera.
export const inspectionFocus = 5.15

// Leave the selector below the rim even when its minimum hit area occupies
// a larger fraction of a short display. Scan already includes zoom.
export function inspectView(
  camera: T.PerspectiveCamera,
  zoom: number,
  scan: number,
  height: number,
  railTravel = 0,
  release = 0,
) {
  // Fit the rays to the crown and the forward edge of the platter
  // between the control row and the finish selector. With t = tan(fov/2),
  // their included angle is atan(top*t) + atan(bottom*t).
  const h = Math.max(height, 300)
  const top = 1 - 2 * (0.1125 + 38 / h)
  const bottom = 1 - 2 * (0.03 + 41 / h)
  const span = Math.tan(Math.atan2(0.773 - 0.036, 4.18) + Math.atan2(1.099 + 0.036, 4.38 - 0.705))
  const tangent =
    (2 * span) / (top + bottom + Math.sqrt((top + bottom) ** 2 + 4 * top * bottom * span * span))
  const wide = Math.max(35, T.MathUtils.radToDeg(2 * Math.atan(tangent)))
  // Keep the entire swept radius between the upgrade column and the
  // right edge, including the nearer tip as it crosses the camera.
  // Leave the pan and orbit under player control during a seal test.
  // The lens follows the two exposed bearings only near the top of the suit.
  const detail = release * zoom * (1 - T.MathUtils.smoothstep(scan, 0, 0.36))
  if (camera.aspect <= 1.1) {
    // The service controls and the mark selector bound the usable
    // opening. Offset the film gate to keep the lens square to the suit.
    const width = h * camera.aspect
    const end = h - T.MathUtils.clamp(0.42 * h, 294, 440) - 48
    const start = 98
    const view = Math.max(128, end - start)
    const y = 0.036 + 0.38 * zoom + 0.161 * detail
    const t = Math.max(
      0.268 + (0.117 - 0.268) * zoom - detail * 0.03,
      ((0.323 + 0.06 * railTravel) * view) / (4.0 * width),
    )
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan((t * h) / view))
    camera.setViewOffset(width, h, 0, (h - start - end) * 0.5, width, h)
    camera.position.set(0, y - 1.04 * scan, 4.38)
    camera.lookAt(0, -0.167 + 0.49 * zoom + 0.231 * detail - 1.1 * scan, 0)
    camera.updateMatrixWorld()
    return 0
  }
  const slope = (fov: number) =>
    Math.tan(T.MathUtils.degToRad(T.MathUtils.lerp(fov, 14, zoom) - 4.8 * detail) / 2)
  const half = slope(wide) * camera.aspect
  const left = camera.aspect * height <= 900 ? 0.084 : -0.038
  const right = 0.967
  const radius = 0.291 + detail * 0.019 + railTravel * 0.059
  const reach = Math.max(half, (2.074 * radius) / (4.36 * (right - left)))
  camera.fov = T.MathUtils.radToDeg(2 * Math.atan(reach / camera.aspect))
  camera.updateProjectionMatrix()
  // Reserve the strip above the crown for the service controls. The
  // top of the sight ray must clear the near side of the rotating dome.
  const y = 0.036 + 0.38 * zoom + 0.161 * detail
  const aim = -0.17 + 0.49 * zoom + 0.231 * detail
  const sight = Math.atan2(0.773 - y, 4.18) - Math.atan((top * reach) / camera.aspect)
  const lift = Math.max(0, y + 4.38 * Math.tan(sight) - aim)
  camera.position.set(0, y - scan * 1.04, 4.38)
  camera.lookAt(0, aim + lift - scan * 1.1, 0)
  camera.updateMatrixWorld()
  const normal = ((0.587 - 0.35 * zoom) * reach) / slope(35)
  return T.MathUtils.clamp(
    normal,
    left * reach * 4.38 + radius,
    right * reach * 4.36 - radius * Math.hypot(1, right * reach),
  )
}

// Keep the lift at the same bearing from the inspection station on
// 4:3 and ultrawide canvases. The apparent centre of the suit changes
// with aspect ratio because the upgrade controls occupy the left side.
export function bayAngle(camera: T.PerspectiveCamera, center: number) {
  if (camera.aspect <= 1.1) return 0.326
  const reference = (center * (16 / 9)) / camera.aspect
  return Math.atan2(reference, camera.position.z) - Math.atan2(center, camera.position.z)
}

// The platter follows the viewing angle, the fixed rails stay in the room.
// Since only one floor is visible, reuse the carrier's planar reflection.
export function studio(scene: T.Scene, mirror: ReturnType<typeof wetReflection>, grain: T.Texture) {
  const stand = new T.Group()
  const platter = { value: 0 }
  const { exterior, toSill } = serviceBay(stand)
  const floor = new T.Mesh(
    new T.PlaneGeometry(80, 80),
    new T.ShaderMaterial({
      uniforms: { platter, grain: { value: grain }, toSill: { value: toSill }, ...mirror.uniforms },
      vertexShader: `
      uniform mat4 mirrorProjection, toSill;
      uniform float platter;
      varying vec2 point, lane, passage;
      varying vec4 projected;
      varying vec3 viewRay;
      void main() {
        vec4 world=modelMatrix*vec4(position,1.);
        // The floor is stationary. Rotate only the coordinate frame
        // for the turned metal, bearing and shoe contact shadows.
        float c=cos(platter),s=sin(platter);
        point=mat2(c,-s,s,c)*position.xy;
        lane=vec2(position.x,-position.y);
        passage=(toSill*vec4(lane.x,0.,lane.y,1.)).xz;
        vec3 ray=(cameraPosition-world.xyz)*mat3(modelMatrix);
        viewRay=vec3(ray.x,ray.z,-ray.y);
        projected=mirrorProjection*world;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
      fragmentShader: fragmentShader.replace('#include <lashing>', lashing),
    }),
  )
  floor.rotation.x = -Math.PI / 2
  stand.add(floor)
  scene.add(stand)
  const rim = new T.Vector3()
  return Object.assign(stand, {
    platter,
    exterior,
    reflect(camera: T.PerspectiveCamera, tier: Tier) {
      // No reflected fragment can enter the frame when the inspection
      // camera has cropped the feet and the far edge of the base.
      const visible = rim.copy(stand.position).addScaledVector(front, -0.68).project(camera).y > -1.07
      mirror.capture(camera, visible && tier !== 'Balanced' ? 0 : Infinity, tier === 'Ultra', stand)
    },
  })
}
const front = new T.Vector3(0, 0, 1)
