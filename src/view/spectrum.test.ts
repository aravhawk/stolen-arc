import { test, expect } from 'vitest'
import { budgets } from '../settings'
import { bands, windModes } from './spectrum'

test('the moving sea tiles exactly, preserves slope energy and resolves on the coarsest preset', () => {
  const samples = Math.min(...Object.values(budgets).map((detail) => detail.water))
  const tau = 2 * Math.PI
  for (const band of bands) {
    const modes = windModes(band)
    expect(modes).toEqual(windModes(band))
    const directions = new Set<string>()
    let energy = 0
    for (let i = 0; i < modes.length; i += 4) {
      const x = modes[i] / tau,
        z = modes[i + 1] / tau
      // Integer cycles give the same displacement and normal on
      // opposite edges at every time, including a backward seek.
      expect(x).toBeCloseTo(Math.round(x), 5)
      expect(z).toBeCloseTo(Math.round(z), 5)
      directions.add(Math.round(x) + ',' + Math.round(z))
      const cycles = Math.hypot(x, z)
      expect(cycles).toBeGreaterThan(0)
      expect(samples / cycles).toBeGreaterThan(2.7)
      const k = (tau * cycles) / band.span
      energy += (modes[i + 2] * k) ** 2 / 2
    }
    expect(directions.size).toBe(modes.length / 4)
    expect(Math.sqrt(energy)).toBeCloseTo(band.slope, 7)
  }
})
