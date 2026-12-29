import * as T from 'three'

// The main color pass is opaque after composition. Prefer four bytes
// per sample where the device can resolve the full MSAA count. Some
// implementations report a lower sample limit for individual formats.
export function filmTarget(renderer: T.WebGLRenderer) {
  const gl = renderer.getContext() as WebGL2RenderingContext
  const goal = Math.min(4, renderer.capabilities.maxSamples)
  const samples = (format: GLenum) => {
    const supported: Int32Array | null = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)
    return supported?.reduce((n, k) => (k <= goal ? Math.max(n, k) : n), 0) ?? 0
  }
  if (renderer.extensions.has('EXT_color_buffer_float')) {
    const packed = samples(gl.R11F_G11F_B10F)
    if (packed === goal)
      return {
        name: 'R11F_G11F_B10F',
        color: { type: T.UnsignedInt101111Type, format: T.RGBFormat },
        samples: packed,
      } as const
    return {
      name: 'RGBA16F',
      color: { type: T.HalfFloatType },
      samples: samples(gl.RGBA16F),
    } as const
  }
  return { name: 'RGBA8', color: { type: T.UnsignedByteType }, samples: samples(gl.RGBA8) } as const
}
