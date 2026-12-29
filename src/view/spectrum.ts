import * as T from 'three'
import { sequence } from '../sim/campaign'
import fragmentShader from './shaders/spectrum.glsl?raw'

const tau = 2 * Math.PI
const count = 80
export const bands = [
  { span: 193, shortest: 4.1, longest: 44, slope: 0.145, range: 2.52, seed: 5134 },
  { span: 31.7, shortest: 0.72, longest: 5.1, slope: 0.128, range: 0.38, seed: 7523 },
]

// Sparse directional Phillips spectrum. Sampling uniformly in log k
// contributes k² from the area element. That cancels the remaining
// 1/k² when computing the slope energy.
export function windModes(band: (typeof bands)[number]) {
  const random = sequence(band.seed)
  const seen = new Set<number>()
  const modes = new Float32Array(count * 4)
  const length = 14 ** 2 / 9.81
  let total = 0
  for (let i = 0; i < count; i++) {
    const wave = band.longest * (band.shortest / band.longest) ** ((i + random()) / count)
    let x: number, z: number, key: number
    do {
      const dir = 0.57 + (random() - 0.5) * Math.PI + (random() < 0.13 ? Math.PI : 0)
      x = Math.round((Math.cos(dir) * band.span) / wave)
      z = Math.round((Math.sin(dir) * band.span) / wave)
      key = x * 256 + z
    } while (seen.has(key))
    seen.add(key)
    const k = (tau * Math.hypot(x, z)) / band.span
    const alignment = Math.cos(Math.atan2(z, x) - 0.57)
    const energy = Math.exp(-1 / (k * length) ** 2) * alignment ** 2
    const slope = Math.sqrt(-2 * Math.log(1 - random()) * energy)
    total += 0.5 * slope * slope
    modes.set([tau * x, tau * z, slope / k, random() * tau], i * 4)
  }
  const gain = band.slope / Math.sqrt(total)
  for (let i = 2; i < modes.length; i += 4) modes[i] *= gain
  return modes
}

// Integrate the moving surface in world space. The grid samples
// displacement and the optical pass samples the same field's derivative.
// Hardware mip levels remove the shortest unresolved wavelengths.
export function windAtlas(renderer: T.WebGLRenderer, plane: T.PlaneGeometry, vertexShader: string) {
  const fields = bands.map((band) => ({
    modes: windModes(band),
    target: new T.WebGLRenderTarget(1, 1, {
      depthBuffer: false,
      generateMipmaps: true,
      wrapS: T.RepeatWrapping,
      wrapT: T.RepeatWrapping,
      minFilter: T.LinearMipmapLinearFilter,
      type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    }),
  }))
  renderer.domElement.addEventListener('webglcontextlost', () => {
    for (const { target } of fields) target.dispose()
  })
  const uniforms = {
    waves: { value: fields[0].modes },
    span: { value: 1 },
    amplitude: { value: 1 },
    clock: { value: 0 },
  }
  const chart = new T.Mesh(
    plane,
    new T.ShaderMaterial({
      defines: { WAVES: count },
      vertexShader,
      fragmentShader,
      uniforms,
      depthWrite: false,
    }),
  )
  chart.frustumCulled = false
  const [a, b] = bands
  return {
    chart,
    uniforms: {
      rollers: { value: fields[0].target.texture },
      ripples: { value: fields[1].target.texture },
      chart: { value: new T.Vector4(a.span, b.span, a.range, b.range) },
    },
    update(time: number, camera: T.Camera, size: number) {
      uniforms.clock.value = time
      for (let i = 0; i < fields.length; i++) {
        uniforms.waves.value = fields[i].modes
        uniforms.span.value = bands[i].span
        uniforms.amplitude.value = bands[i].range
        chart.material.uniformsNeedUpdate = true
        fields[i].target.setSize(size, size)
        renderer.setRenderTarget(fields[i].target)
        renderer.render(chart, camera)
      }
      renderer.setRenderTarget(null)
    },
  }
}
