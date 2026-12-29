import * as T from 'three'
import { expect, test } from 'vitest'
import { mirrorView, wetReflection } from './reflection'

test('pitched wet-deck reflection meets each contact patch even with a rolled camera', () => {
  const ship = new T.Matrix4().makeRotationFromEuler(new T.Euler(0.045, 1.05, -0.057))
  ship.setPosition(1, -2, 1)
  const eye = new T.PerspectiveCamera(63, 16 / 9, 0.05, 6000)
  const mirror = new T.PerspectiveCamera()
  const projection = new T.Matrix4()
  eye.position.set(-2, 1.7, 4)
  eye.lookAt(0, -1.4, -3)
  eye.rotateZ(0.13)
  eye.updateMatrixWorld()
  expect(mirrorView(eye, mirror, ship, projection)).toBe(true)
  for (const [x, z] of [
    [-2, -8],
    [5, -7],
    [0, -1],
  ]) {
    const point = new T.Vector3(x, 0, z).applyMatrix4(ship)
    const real = point.clone().project(eye)
    const wet = point.clone().applyMatrix4(projection)
    expect(wet.x).toBeCloseTo(0.5 - real.x * 0.5, 7)
    expect(wet.y).toBeCloseTo(0.5 + real.y * 0.5, 7)
    const high = new T.Vector3(x, 3, z).applyMatrix4(ship).applyMatrix4(projection)
    const low = new T.Vector3(x, -3, z).applyMatrix4(ship).project(eye)
    expect(high.y).toBeCloseTo(0.5 + low.y * 0.5, 7)
  }
  eye.position.y = -7
  expect(mirrorView(eye, mirror, ship, projection)).toBe(false)
})

test.each([
  [true, 1920, 1080, 1024, 576],
  [true, 780, 1688, 468, 1012],
  [false, 1920, 1080, 640, 360],
] as const)('the first visible reflection reuses its preflight target (%s, %d × %d)', (ultra, width, height, w, h) => {
  const passes: number[][] = []
  let target: T.WebGLRenderTarget | null = null
  let reserved: T.WebGLRenderTarget | undefined
  let disposals = 0
  const renderer = {
    domElement: { width, height, addEventListener() {} },
    extensions: { has: () => true },
    getClearColor() {},
    getClearAlpha: () => 1,
    setClearColor() {},
    initRenderTarget(image: T.WebGLRenderTarget) {
      expect(reserved).toBeUndefined()
      reserved = image
      image.addEventListener('dispose', () => disposals++)
      expect([image.width, image.height]).toEqual([w, h])
      expect(image.depthBuffer).toBe(true)
      expect(image.texture.generateMipmaps).toBe(true)
    },
    setRenderTarget(image: T.WebGLRenderTarget | null) {
      target = image
    },
    render() {
      if (!target) throw Error('Reflection drew into the canvas')
      expect(target).toBe(reserved)
      passes.push([target.width, target.height, ...target.viewport.toArray()])
    },
  } as unknown as T.WebGLRenderer
  const eye = new T.PerspectiveCamera()
  eye.position.y = 10
  const reflection = wetReflection(renderer, new T.Scene(), new T.Group())
  reflection.warm(ultra)
  reflection.capture(eye, 80, ultra)
  expect(reflection.uniforms.mirrorStrength.value).toBe(0)
  expect(reserved).toBeDefined()
  expect(passes).toEqual([])
  reflection.capture(eye, 79.9, ultra)
  expect(reflection.uniforms.mirrorStrength.value).toBeGreaterThan(0)
  expect(passes).toEqual([[w, h, 0, 0, w, h]])
  expect(target).toBeNull()
  expect(disposals).toBe(0)
})
