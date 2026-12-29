import * as T from 'three'
import { sequence } from '../sim/campaign'

// One wrapping tile supplies the original spray noise (R), tangent
// slopes (GB) and the cuts through the non-skid topcoat (A).
export function nonSkid() {
  const n = 256
  const pixels = new Uint8Array(n * n * 4)
  const rand = sequence(414)
  for (let i = 0; i < pixels.length; i += 4) pixels[i] = rand() * 256
  const at = (x: number, y: number) => (((y & 255) << 8) + (x & 255)) * 4
  // Bundles of parallel scratches left by towed hardware. Vary the
  // run and taper of individual cuts. Coordinates wrap at every edge.
  for (let i = 0; i < 540; i++) {
    const a = (rand() - 0.5) * (i % 4 === 0 ? Math.PI : 0.54)
    const dx = Math.sin(a),
      dy = Math.cos(a)
    const u = n * rand(),
      v = n * rand()
    const width = rand() ** 2
    const length = 2 + width * 65
    const count = 1 + Math.floor(rand() ** 2 * 5)
    for (let k = 0; k < count; k++) {
      const s = (rand() - 0.5) * 10,
        lead = (rand() - 0.5) * length
      const x = u + dy * s + dx * lead,
        y = v - dx * s + dy * lead
      const depth = 0.24 + 0.76 * rand()
      const span = length * (0.23 + 0.77 * rand())
      for (let j = 0; j < span; j++) {
        const step = j / span
        const alpha = depth * step * (1 - step) * 4 * (0.49 + 0.51 * rand())
        const index = at(Math.floor(x + dx * j), Math.floor(y + dy * j)) + 3
        pixels[index] = Math.max(pixels[index], 255 * alpha)
      }
    }
  }
  const height = (i: number) => 0.42 * pixels[i] - pixels[i + 3] * 0.95
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = at(x, y)
      pixels[i + 1] = Math.round(127.5 + 0.36 * (height(at(x + 1, y)) - height(at(x - 1, y))))
      pixels[i + 2] = Math.round(127.5 + 0.36 * (height(at(x, y + 1)) - height(at(x, y - 1))))
    }
  const map = new T.DataTexture(pixels, n, n)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}
