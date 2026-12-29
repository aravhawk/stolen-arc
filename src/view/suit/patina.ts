import * as T from 'three'
import { sequence } from '../../sim/campaign'

export function patina() {
  const n = 512,
    data = new Uint8Array(n * n * 4)
  const rand = sequence(217)
  for (let row = 0; row < n; row++) {
    let grain = rand()
    for (let x = 0; x < n; x++) {
      if (rand() < 0.032) grain = rand()
      const i = (row * n + x) * 4
      data[i] = rand() * 255
      data[i + 1] = grain * 255
      data[i + 2] = 0
      data[i + 3] = 0
    }
  }
  for (let i = 0; i < 2300; i++) {
    let x = n * rand(),
      y = n * rand()
    const a = rand() * Math.PI,
      dx = Math.cos(a),
      dy = Math.sin(a)
    const len = 3 + 29 * rand() ** 5,
      weight = rand() ** 2
    for (let j = 0; j < len; j++) {
      const k = 4 * ((Math.floor(y) & 511) * n + (Math.floor(x) & 511))
      data[k + 2] = 255 * weight * Math.sin((j / len) * Math.PI)
      x += dx
      y += dy
    }
  }
  // Height of beads held on the clearcoat. Use the fourth channel of
  // the existing sub-millimetre tile, wrapping small drops across edges.
  for (let i = 0; i < 1570; i++) {
    const r = (i % 52 === 0 ? 2.1 : 0) + 0.64 + 2.36 * rand() ** 4
    const x = rand() * n,
      y = rand() * n
    const h = r * (1 + 0.41 * rand()),
      lean = (rand() - 0.5) * 0.54
    const top = 0.231 * r
    for (let j = Math.floor(y - h); j <= y + h; j++) {
      const dy = (j - y) / h
      for (let k = Math.floor(x - 1.5 * r); k <= x + 1.5 * r; k++) {
        const dx = (k - x) / r - dy * lean
        const mask = 1 - dx * dx * (1 + 0.36 * dy) - dy * dy
        if (mask <= 0) continue
        const a = 4 * ((j & 511) * n + (k & 511)) + 3
        data[a] = Math.min(255, Math.max(data[a], 255 * top * mask ** 0.725))
      }
    }
  }
  const tex = new T.DataTexture(data, n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = tex.needsUpdate = true
  // Pre-filter the drop profile in panel coordinates. Finite differences
  // in adjacent screen pixels stick to 2x2 shading quads and twinkle as a
  // highlight travels across the helmet.
  const slope = new Uint8Array(n * n * 2)
  function height(x: number, y: number) {
    return data[4 * ((y & 511) * n + (x & 511)) + 3]
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 2
      slope[i] = Math.round(127.5 + 0.5 * (height(x + 1, y) - height(x - 1, y)))
      slope[i + 1] = Math.round(127.5 + 0.5 * (height(x, y + 1) - height(x, y - 1)))
    }
  const relief = new T.DataTexture(slope, n, n, T.RGFormat)
  relief.wrapS = relief.wrapT = T.RepeatWrapping
  relief.magFilter = T.LinearFilter
  relief.minFilter = T.LinearMipmapLinearFilter
  relief.generateMipmaps = relief.needsUpdate = true
  return { grain: tex, relief }
}
