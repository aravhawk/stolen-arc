import { expect, test } from 'vitest'
import { againstGhost, ghostRace } from './ghostRace'
import { stock } from './sim/campaign'
import { launch, neutral, STEP } from './sim/flight'
import { ghostClock, record, splitDelta, type Sample } from './sim/ghost'
import { landingDrill, sortie } from './sim/mission'
import { soleHeight } from './sim/navigation'
import { radius, sites } from './sim/sites'
import { FlightRecorder } from './sim/recorder'

function race(burnAt: number) {
  const flight = launch(4000)
  landingDrill(flight)
  const recorder = new FlightRecorder()
  const samples: Sample[] = []
  record(flight, samples)
  const steer = (error: number) => (Math.abs(error) < 1 ? 0 : -Math.sign(error))
  while (flight.status === 'fall' && flight.ticks < 1800) {
    recorder.step(flight, {
      ...neutral,
      x: steer(flight.x + flight.vx / 6),
      z: steer(flight.z + flight.vz / 6),
      burn: flight.ticks >= burnAt,
    })
    record(flight, samples)
    flight.events.length = 0
    flight.mission!.cues.length = 0
  }
  return ghostRace({ flight, recorder, levels: stock(), samples })
}

test('a rematch starts on tick zero and watching the original preserves the launch and target', () => {
  const { start, reference, source } = race(235)
  const original = structuredClone(start)
  const tape = source.open()!
  expect(tape.seek(0)).toEqual(start)
  const end = tape.seek(tape.last)
  expect(start.ticks).toBe(0)
  expect(reference.score).toBeGreaterThan(0)
  expect(reference.score).toBe(end.mission!.score)
  expect(reference.ticks).toBe(end.ticks)
  expect(reference.flare).toBe(end.mission!.flare)
  const sample = reference.samples[10]
  expect(splitDelta(reference.samples, sample[10]!, 1, start.drop)).toBe(0)
  expect(splitDelta(reference.samples, sample[10]!, 0.75, start.drop)).toBe(-0.25)
  expect(start).toEqual(original)
})

test('landings outrank impacts, score decides before finish time and faster crashes cannot win a drill', () => {
  const { reference: target, source } = race(235)
  const missed = race(270)
  const end = source.open()!.seek(target.ticks)
  const crash = missed.source.open()!.seek(missed.reference.ticks)
  const judge = (points: number, ticks: number) =>
    againstGhost(target, { ...end, ticks }, points, target.flare)
  expect(judge(target.score, target.ticks).verdict).toBe('Draw')
  expect(judge(target.score, target.ticks - 120)).toMatchObject({ verdict: 'You win', time: '1.00 s faster' })
  expect(judge(target.score - 100, target.ticks - 120)).toMatchObject({
    verdict: 'Ghost wins',
    points: '-100 pts',
  })
  expect(againstGhost(target, crash, target.score + 10).verdict).toBe('Ghost wins')
  expect(againstGhost(missed.reference, crash, 0).verdict).toBe('No landing')
  expect(againstGhost(missed.reference, end, target.score, target.flare).verdict).toBe('You win')
})

test('displayed gaps match the two readouts even for a single-tick photo finish', () => {
  const { reference, source } = race(235)
  const target = { ...reference, ticks: 742, flare: 5.386 }
  const end = source.open()!.seek(reference.ticks)
  expect(againstGhost(target, { ...end, ticks: 741 }, target.score, 3.514)).toMatchObject({
    verdict: 'You win',
    time: '8 ms faster',
    detail: '1.88 m lower than ghost',
  })
})
test('a ghost hidden during a kill retains the original score split when shown again', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  const samples: Sample[] = []
  record(s, samples)
  s.ticks = 120
  m.score = 800
  record(s, samples)

  const split = ghostClock(samples, s)
  s.ticks = 108
  expect(split(s, true)).toBeUndefined()
  s.ticks = 480
  expect(split(s)).toBeCloseTo(-0.1)
})

test('recovery splits measure the first approach to the pad, independent of points and backtracking', () => {
  const s = launch(4000, { site: 1 })
  const m = sortie(s, true)
  const samples: Sample[] = []
  const deck = sites[1].datum + soleHeight
  s.x = s.z = 0
  record(s, samples)
  m.phase = 'deck'
  m.score = 900
  expect(ghostClock(samples, s)(s)).toBeUndefined()
  for (const height of [40, 20, 30, 10, 0]) {
    s.ticks += 12
    s.h = deck + height
    record(s, samples)
  }
  const split = ghostClock(samples, s)
  m.score = 30000
  s.ticks = 42
  s.h = deck + 25
  expect(split(s)).toBeCloseTo((42 - 21) * STEP)
  // The flyer is 9 m outside the pad and 12 m above it. The ghost
  // reached 15 m of remaining range on the second descent, at tick 45.
  s.x = radius(s.run) + 9
  s.h = deck + 12
  expect(split(s)).toBeCloseTo(-3 * STEP)
  s.x = s.z = 0
  s.h = deck
  s.ticks = 66
  expect(split(s)).toBeCloseTo(6 * STEP)
})
