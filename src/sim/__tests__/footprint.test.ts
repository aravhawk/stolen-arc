import { test, expect } from 'vitest'
import { aboard, footprints, station } from '../footprint'
import { launch, neutral, STEP } from '../flight'
import { landingDrill, missionTick, sortie } from '../mission'
import { deck, soleHeight, surface } from '../navigation'

test('combat and recovery contact the same bow, sponsons and clipped stern', () => {
  for (const final of [false, true]) {
    for (const [x, z, metal] of [
      [0, 236, true],
      [-36, 94, true],
      [27, -60, false],
      [32.4, 36, true],
      [33.1, 36, false],
      [19, -68, true],
      [19.9, -68, false],
    ] as const) {
      const s = launch(4000)
      if (final) landingDrill(s)
      else sortie(s, true)
      Object.assign(s, {
        x,
        z,
        v: 28,
        vx: 0,
        vz: 0,
        h: surface(s.phaseOffset + STEP, x, z) + soleHeight + 0.04,
      })
      missionTick(s, neutral)
      expect(s.status, JSON.stringify({ x, z, final })).toBe(metal ? 'impact' : 'fall')
      if (metal) expect(s.mission?.reason).toBe(final ? 'Outside landing zone' : 'Deck collision')
    }
  }
})

test.each([0, 1, 2] as const)(
  'a vertical foot bearing agrees with the deck outline to a tenth of a millimetre at site %i',
  (site) => {
    const plan = footprints[site]
    for (const t of [0, 4.2, 37, 125.8]) {
      const d = deck(t, site)
      // Tilt a point on the physical lip into the horizontal navigation frame.
      const norm = Math.hypot(d.dx, 1, d.dz)
      for (let j = 0; j < plan.length; j++) {
        const [x, z] = plan[j],
          [u, v] = plan[(j + 1) % plan.length]
        const length = Math.hypot(x - u, z - v)
        for (const offset of [-0.0001, 0.0001]) {
          const right = (x + u) * 0.5 + (offset * (z - v)) / length
          const aft = (z + v) * 0.5 + (offset * (u - x)) / length
          const tilt = (right * d.dx - aft * d.dz) / (norm * (1 + norm))
          const sample = station(right - tilt * d.dx, -aft - tilt * d.dz, d)
          expect(sample.x).toBeCloseTo(right, 10)
          expect(sample.aft).toBeCloseTo(aft, 10)
          expect(aboard(sample, site)).toBe(offset < 0)
        }
      }
    }
  },
)
test('site changes at the same phase cannot reuse the previous landing plane', () => {
  for (const t of [0, 4.2, 51.528]) {
    const levels = [0, 1, 2, 0, 2, 1] as const
    const heights = levels.map((site) => surface(t, -12, 16, site))
    expect(heights.slice(3)).toEqual([heights[0], heights[2], heights[1]])
    expect(heights[1]).toBe(268)
    expect(heights[0]).toBeLessThan(18)
    expect(heights[2]).toBeGreaterThan(46)
    expect(heights[2]).toBeLessThan(50)
    for (const site of levels) {
      const { dx, dz, h } = deck(t, site)
      expect(heights[site]).toBe(h - 12 * dx + 16 * dz)
    }
  }
})
