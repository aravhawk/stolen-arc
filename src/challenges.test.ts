import { expect, test } from 'vitest'
import kit from '../submission/README.md?raw'
import { readGhost } from './ghostLink'
import { ghostRace } from './ghostRace'
import { stopwatch } from './share'
import { STEP } from './sim/flight'
import { ghostClock } from './sim/ghost'

// Keep the public challenges playable as the integrator evolves. These
// actual Chromium recordings must also work on the runtime used by CI.
test('the four published challenges fly to the advertised result from their inputs', async () => {
  const rows = kit.split('\n').filter((line) => line.includes('#ghost='))
  expect(rows).toHaveLength(4)
  const routes = []
  for (const row of rows) {
    const link = row.match(/\((https:\/\/[^)]+)\)/)![1]
    const shared = await readGhost(new URL(link).hash)
    const { source, start, reference } = ghostRace(shared)
    const { score, ticks, flare, clear } = reference
    const { run, mission } = shared.flight
    routes.push(run.firstJump ? 'jump' : run.site)
    expect(clear).toBe(true)
    expect(row).toContain(score.toLocaleString('en-US'))
    expect(row).toContain(stopwatch(ticks * STEP))
    expect(row).toContain(flare!.toFixed(2) + ' m')
    expect(mission?.rescued).toBe(run.firstJump ? 0 : 2)
    if (!run.firstJump) {
      const split = ghostClock(reference.samples, start)
      const lastSecond = source.open()!.seek(ticks - 120)
      expect(lastSecond.mission?.phase).toBe('deck')
      expect(Math.abs(split(lastSecond)!)).toBeLessThan(0.03)
      expect(split(shared.flight)).toBe(0)
    }
  }
  expect(routes).toEqual(['jump', 0, 1, 2])
})
