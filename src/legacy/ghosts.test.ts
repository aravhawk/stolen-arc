import { expect, test } from 'vitest'
import { againstGhost, ghostRace } from '../ghostRace'
import { readGhost } from '../ghostLink'
import { neutral } from '../sim/flight'
import { missionTick } from '../sim/mission'
import fixtures from './fixtures.json'

// These bytes came from the old build, not a round trip of the new codec.
test.each(Object.entries(fixtures))('opens and seeks an original %s link without comparing scores', async (_, f) => {
  const shared = await readGhost(f.source)
  const race = ghostRace(shared)
  expect(race.legacy).toBe(true)
  const tape = race.source.open()!
  expect(tape.first).toBe(0)
  expect(tape.last).toBe(f.ticks)
  for (const tick of [f.ticks, 0, 210, 10, f.ticks]) {
    const frame = tape.seek(tick)
    expect(frame.ticks).toBe(tick)
    if (tick === f.ticks) expect(frame).toEqual(shared.flight)
  }
  expect(shared.flight.status).toBe(f.status)
  expect(shared.flight.mission?.score ?? 0).toBe(f.score)
  expect(againstGhost(race.reference, shared.flight, 999999)).toMatchObject({ time: '', points: '' })
  if (race.start.run.firstJump) {
    expect(race.start.lesson?.skill).toBe('steer')
    for (let n = 0; n < 1200; n++) missionTick(race.start, neutral)
    expect(race.start.x).toBe(0)
    expect(race.start.parts.every((p) => !p.locked)).toBe(true)
  }
})
