import * as T from 'three'
import { expect, test } from 'vitest'
import { aboard } from '../sim/footprint'
import { rooftop } from './rooftop'
import { deckSignals } from './signals'

test('the roof keeps the descent volume clear and reflects only the skyline above the pad', () => {
  const site = new T.Group()
  const signals = deckSignals(false)
  const update = rooftop(site, signals)
  update(1, 2, 0)
  let blocked = 0
  let streets = 0
  let mirrored = 0
  let draws = 0
  let triangles = 0
  site.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    draws++
    const geometry: T.BufferGeometry = node.geometry
    const { position, plot, profile } = geometry.attributes
    const reflected = node.layers.isEnabled(2)
    const instances = geometry instanceof T.InstancedBufferGeometry ? geometry.instanceCount : 1
    triangles += (geometry.index!.count * instances) / 3
    if (plot) {
      const bounds = geometry.boundingSphere!
      let extent = 0
      for (let i = 0; i < instances; i++) {
        const top = profile.getY(i),
          low = profile.getX(i)
        const radius = Math.hypot(plot.getZ(i), plot.getW(i)) * 0.5
        const distance = Math.hypot(plot.getX(i), plot.getY(i))
        extent = Math.max(extent, Math.hypot(distance, Math.max(Math.abs(low), Math.abs(top))))
        if (top > 0 && distance - radius < 36) blocked++
        if (reflected) {
          if (low < 0) blocked++
          mirrored++
        } else streets++
      }
      expect(bounds.radius).toBeGreaterThan(extent)
      return
    }
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i)
      if (y > -0.03 && aboard({ x: position.getX(i), aft: position.getZ(i) }, 1)) blocked++
      if (reflected && y < -0.03) blocked++
    }
  })
  expect(blocked).toBe(0)
  expect(mirrored).toBeGreaterThan(0)
  expect(mirrored).toBeLessThan(streets * 0.1)
  expect(draws).toBeLessThanOrEqual(10)
  expect(triangles).toBeLessThan(130000)
  // The always-on perimeter optics must stay outside the scoring area.
  // Dynamic lamps are projected onto the scoring ring by the deck shader.
  const { emitter, energy } = signals.mount(site).geometry.attributes
  let rim = 0
  for (let i = 0; i < emitter.count; i++) {
    if (energy.getW(i) !== 0) continue
    const x = emitter.getX(i),
      aft = emitter.getZ(i)
    expect(aboard({ x, aft }, 1)).toBe(false)
    if (Math.hypot(x, aft) < 38) rim++
  }
  expect(rim).toBeGreaterThan(30)
})
