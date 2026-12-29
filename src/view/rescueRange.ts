import * as T from 'three'
import type { Panels } from './suit/surface'

type Detail = { near: T.BufferGeometry; far: T.BufferGeometry }
const views = new WeakMap<T.BufferGeometry, Detail>()

// Keep one upload for both ranges. Distant crew keep all articulated
// parts and the same UVs, but skip subpixel facets around each chamfer.
export function rescueSkin(panels: Panels) {
  const coarse: number[] = []
  const near = panels.mesh((start, w, h, flip, closed, bevel) => {
    if (!bevel && !closed && h === 2 && w < 15) return
    const u = bevel && !closed ? 1 : 0,
      v = +bevel
    const xspan = w - 1 - 2 * u,
      yspan = h - 1 - 2 * v
    const nx = Math.min(xspan, Math.max(closed ? 12 : 1, Math.round(xspan * 0.365)))
    const ny = Math.max(1, Math.round(yspan * 0.39))
    for (let j = 1; j <= ny; j++) {
      const a = start + (v + Math.round(((j - 1) * yspan) / ny)) * w + u
      const b = start + (v + Math.round((j * yspan) / ny)) * w + u
      for (let i = 1; i <= nx; i++) {
        const x = Math.round(((i - 1) * xspan) / nx),
          y = Math.round((i * xspan) / nx)
        if (flip) coarse.push(a + x, b + x, a + y, a + y, b + x, b + y)
        else coarse.push(a + x, a + y, b + x, a + y, b + y, b + x)
      }
    }
  })
  const full = near.index!
  const indices =
    full.array instanceof Uint16Array
      ? new Uint16Array(full.count + coarse.length)
      : new Uint32Array(full.count + coarse.length)
  indices.set(full.array)
  indices.set(coarse, full.count)
  const far = new T.BufferGeometry()
  near.setIndex(new T.BufferAttribute(indices, 1))
  far.setIndex(near.index)
  for (const [name, attribute] of Object.entries(near.attributes)) far.setAttribute(name, attribute)
  far.boundingSphere = near.boundingSphere
  far.boundingBox = near.boundingBox
  near.setDrawRange(0, full.count)
  far.setDrawRange(full.count, coarse.length)
  const pair = { near, far }
  views.set(near, pair)
  views.set(far, pair)
  return near
}

// Hold the flight gear until each metre occupies at most eleven pixels.
// A range floor also covers a shoulder camera up to five metres closer.
export function resolveCrew(root: T.Group, focalPixels: number) {
  const body = root.children[0] as T.Mesh
  const geometry = body.geometry
  const pair = views.get(geometry)!
  const threshold = Math.max(48, focalPixels / 11 + 5)
  const tier = root.position.lengthSq() > threshold * threshold ? 'far' : 'near'
  if (pair[tier] === geometry) return
  body.traverse((child) => {
    if (child instanceof T.Mesh) child.geometry = views.get(child.geometry)![tier]
  })
}
