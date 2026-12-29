import * as T from 'three'
import code from './shaders/lens.wgsl?raw'

// The coating belongs to the glass. Bake it at the visor resolution
// only when that changes. Surface water belongs in the image resolve,
// where the individual drops can refract the scene behind them.
export function optics(renderer: T.WebGLRenderer) {
  const canvas = document.createElement('canvas')
  canvas.style.pointerEvents = 'none'
  canvas.setAttribute('aria-hidden', 'true')
  const lens = new T.Vector4()
  const light = new T.Vector4()
  const sun = new T.Vector3()
  const housing = new T.Vector3()
  const coated = { value: false }
  let paint: (() => void) | undefined
  let submitted = false
  function fallback() {
    paint = undefined
    canvas.remove()
  }
  async function init() {
    if (new URLSearchParams(location.search).get('backend') === 'gl') return
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter || adapter.info?.isFallbackAdapter) return
    // An attached transparent WebGPU canvas can lose its pixels at
    // presentation. Transfer the finished surface without CPU readback.
    const target = new OffscreenCanvas(1, 1)
    const context = target.getContext('webgpu')
    const output = canvas.getContext('bitmaprenderer')
    if (!context || !output) return
    const device = await adapter.requestDevice()
    const format = navigator.gpu.getPreferredCanvasFormat()
    const module = device.createShaderModule({ code })
    const pipeline = await device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vertex' },
      fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
    })
    context.configure({ device, format, alphaMode: 'premultiplied' })
    renderer.domElement.after(canvas)
    paint = () => {
      target.width = canvas.width = lens.x
      target.height = canvas.height = lens.y
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' },
        ],
      })
      pass.setPipeline(pipeline)
      pass.draw(3)
      pass.end()
      device.queue.submit([encoder.finish()])
      // A lost output or an unavailable bitmap must fall back on
      // this very frame. Device loss notification can arrive later.
      try {
        output.transferFromImageBitmap(target.transferToImageBitmap())
      } catch (error) {
        if (!(error instanceof DOMException)) throw error
        fallback()
        device.destroy()
      }
    }
    void device.lost.then(fallback)
  }
  return {
    ready: init().catch(fallback),
    backend: () => (paint ? 'WebGPU + WebGL2' : 'WebGL2'),
    gpuPass: () => submitted,
    uniforms: { housing: { value: housing }, lens: { value: lens }, lensLight: { value: light }, coated },
    update(flow: number, seal: number, wet: number, view: T.Camera, mount?: T.Vector2) {
      if (mount) housing.set(mount.x, mount.y, 1)
      else housing.z = 0
      const { width, height } = renderer.domElement
      const resize = lens.x !== width || lens.y !== height
      const opacity = seal <= 0.001 ? 0 : seal >= 0.999 ? 1 : seal
      if (paint && (resize || lens.w !== opacity)) canvas.style.opacity = String(opacity)
      lens.set(width, height, flow, opacity)
      submitted = !!paint && resize
      if (paint && resize) paint()
      coated.value = !!paint
      if (!opacity) return
      sun.set(-0.018, 0.026, -0.999499).transformDirection(view.matrixWorldInverse)
      light.set(sun.x, -sun.y, -sun.z, wet)
    },
  }
}
