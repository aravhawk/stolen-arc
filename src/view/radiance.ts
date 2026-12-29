import * as T from 'three'

// The suit, cloud volume, helmet reflection and sky resolve all use
// one exposure for this altitude. Moving the camera cannot relight a bank.
export function stormLight(out: T.Vector4, theatre: number, altitude: number) {
  const smooth = T.MathUtils.smoothstep
  if (theatre === 0) return out.set(smooth(altitude, 1900, 2750), smooth(altitude, 1820, 3220), 0, 0)
  if (theatre === 1) return out.set(0, 0, smooth(altitude, 3400, 7150), smooth(altitude, 3200, 8100))
  return out.set(0, 0, 0, 0)
}

// Weight the rain veil from flight altitude so the exterior and the
// helmet reflection cross the same band even on a steep bank.
export function rainBand(altitude: number) {
  return 1 - T.MathUtils.smoothstep(altitude, 1090, 1300)
}

// Use the main view's ray field, including cloud shadows off screen.
// The viewpoint travels with the helmet.
export function canopyProbe(renderer: T.WebGLRenderer) {
  const sphere = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true,
    wrapS: T.RepeatWrapping,
  })
  renderer.domElement.addEventListener('webglcontextlost', () => sphere.dispose())
  function sizeFor(budget: number) {
    const size = budget >= 1024 ? 512 : budget >= 750 ? 320 : 192
    sphere.setSize(size, size / 2)
  }
  function warm(budget: number) {
    sizeFor(budget)
    renderer.initRenderTarget(sphere)
  }
  function update(head: T.Object3D, camera: T.PerspectiveCamera, budget: number) {
    const weight = canopyCoverage(head, camera, renderer.domElement.height)
    if (weight > 0) sizeFor(budget)
    return weight
  }
  return { sphere, warm, update }
}

const point = new T.Vector3()
const forward = new T.Vector3()
const sight = new T.Vector3()
const view = new T.Vector3()

// Fade before culling. Use the visible width of the 244 mm housing in
// actual render pixels so a quality switch doesn't introduce a hard cut.
export function canopyCoverage(head: T.Object3D, camera: T.PerspectiveCamera, height: number) {
  point.setFromMatrixPosition(head.matrixWorld)
  sight.subVectors(camera.position, point)
  forward.setFromMatrixColumn(head.matrixWorld, 2)
  const scale = forward.length()
  const front = forward.normalize().dot(sight.normalize())
  if (front < -0.71) return 0
  view.copy(point).applyMatrix4(camera.matrixWorldInverse)
  if (view.z >= 0) return 0
  const width = (-0.244 * scale * camera.projectionMatrix.elements[5]) / view.z
  view.applyMatrix4(camera.projectionMatrix)
  if (Math.abs(view.y) > 1 + width || Math.abs(view.x) > 1 + width / camera.aspect) return 0
  const pixels = height * 0.5 * width
  return T.MathUtils.smoothstep(pixels, 8, 33) * T.MathUtils.smoothstep(front, -0.71, -0.11)
}
