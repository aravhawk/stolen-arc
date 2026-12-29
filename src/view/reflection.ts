import * as T from 'three'

const reflectLayer = 2
const normal = new T.Vector3()
const forward = new T.Vector3()
const target = new T.Vector3()
const center = new T.Vector3()
const translation = new T.Matrix4().makeTranslation(0.5, 0.5, 0.5)
const uv = translation.scale(new T.Vector3(0.5, 0.5, 0.5))

// Reflect the eye and its basis in the actual pitching deck. Projecting
// world positions through this camera also handles off-centre viewpoints.
export function mirrorView(
  camera: T.PerspectiveCamera,
  mirror: T.PerspectiveCamera,
  ship: T.Matrix4,
  projection: T.Matrix4,
) {
  normal.set(0, 1, 0).transformDirection(ship)
  center.setFromMatrixPosition(ship)
  const height = forward.subVectors(camera.position, center).dot(normal)
  if (height < 0.035) return false
  mirror.position.copy(camera.position).addScaledVector(normal, -2 * height)
  forward.set(0, 0, -1).applyQuaternion(camera.quaternion).reflect(normal)
  mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion).reflect(normal)
  mirror.lookAt(target.copy(mirror.position).add(forward))
  mirror.projectionMatrix.copy(camera.projectionMatrix)
  mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
  mirror.updateMatrixWorld()
  projection.copy(uv).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse)
  return true
}

export function reflectOnDeck(root: T.Object3D) {
  root.traverse((o) => o.layers.enable(reflectLayer))
}

export function wetReflection(renderer: T.WebGLRenderer, scene: T.Scene, ship: T.Group) {
  const mirror = new T.PerspectiveCamera()
  mirror.layers.set(reflectLayer)
  scene.traverse((o) => {
    if (o instanceof T.Light) o.layers.enable(reflectLayer)
  })
  const image = new T.WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const projection = new T.Matrix4()
  const strength = { value: 0 }
  const clear = new T.Color()
  renderer.domElement.addEventListener('webglcontextlost', () => image.dispose())
  function sizeFor(ultra: boolean) {
    const { width, height } = renderer.domElement
    const scale = Math.min(ultra ? 0.6 : 0.375, (ultra ? 1024 : 640) / width)
    image.setSize(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)))
  }
  return {
    uniforms: {
      mirrorImage: { value: image.texture },
      mirrorProjection: { value: projection },
      mirrorStrength: strength,
    },
    warm(ultra: boolean) {
      // Reserve colour, depth and mipmaps before launch. The first visible
      // reflection at 80 m then only needs to draw into the existing target.
      sizeFor(ultra)
      renderer.initRenderTarget(image)
    },
    capture(camera: T.PerspectiveCamera, height: number, ultra: boolean, plane = ship) {
      strength.value = 1 - T.MathUtils.smoothstep(height, 21, 80)
      if (!strength.value) return
      plane.updateMatrixWorld()
      if (!mirrorView(camera, mirror, plane.matrixWorld, projection)) {
        strength.value = 0
        return
      }
      sizeFor(ultra)
      renderer.getClearColor(clear)
      const alpha = renderer.getClearAlpha()
      renderer.setClearColor(0, 0)
      try {
        renderer.setRenderTarget(image)
        renderer.render(scene, mirror)
      } finally {
        renderer.setRenderTarget(null)
        renderer.setClearColor(clear, alpha)
      }
    },
  }
}
