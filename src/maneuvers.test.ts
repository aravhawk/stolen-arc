import { afterEach, expect, test, vi } from 'vitest'
import { finaleStyle, inputs, rememberFlight } from './maneuvers'
import { launch, neutral } from './sim/flight'
import { firstFlight } from './sim/jump'
import { landingDrill, sortie } from './sim/mission'
import { FlightRecorder } from './sim/recorder'
import { manualKey } from './sim/rules'

afterEach(() => vi.unstubAllGlobals())
function store() {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (id: string) => data.get(id), setItem: (id: string, v: string) => data.set(id, v) })
  return data
}

function record(x: number) {
  const tape = new FlightRecorder()
  const s = launch(4000)
  sortie(s, true)
  for (let tick = 0; tick < 480; tick++)
    tape.step(s, { ...neutral, x, yaw: 0.75, roll: 1.35, shield: tick === 7, fire: tick >= 24 })
  s.status = 'impact'
  return { log: tape.log!, s }
}

test('only three or more real manual runs provide a player style, preserving brief actions and their order', () => {
  const data = store()
  data.set('hard-deck:ghost:4000', 'original')
  for (const x of [1, -1, 0.75]) {
    expect(finaleStyle()).toMatchObject({ source: 'authored' })
    expect(finaleStyle()).not.toHaveProperty('runs')
    const { log, s } = record(x)
    expect(rememberFlight(log, s)).toBe(true)
  }
  const result = finaleStyle()
  expect(result.source).toBe('player')
  if (result.source !== 'player') throw Error('missing recorded movement')
  expect(result.secondsPerFrame).toBeCloseTo(0.1)
  expect(result.runs.map(r => inputs(r.frames[0]).x)).toEqual([1, -1, 0.75])
  expect(inputs(result.runs[0].frames[0])).toMatchObject({ yaw: 0.75, roll: 1.35, shield: true })
  expect(inputs(result.runs[0].frames[1]).shield).toBeUndefined()
  expect(inputs(result.runs[0].frames[2]).fire).toBe(true)
  expect(data.get('hard-deck:ghost:4000')).toBe('original')
})

test('decline assisted, training, checkpoint, practice, passive, unfinished and corrupt samples', () => {
  const data = store()
  const { s, log } = record(1)
  rememberFlight({ ...log, version: 1 }, s)
  rememberFlight({ ...log, start: { ...log.start, ticks: 12 } }, s)
  rememberFlight(log, { ...s, status: 'fall' })
  rememberFlight(log, { ...firstFlight(), status: 'impact' })
  rememberFlight({ ...log, commands: log.commands.map(second => second.map(() => neutral)) }, s)
  const drill = launch(4000)
  landingDrill(drill)
  rememberFlight(log, { ...drill, status: 'impact' })
  expect(data.size).toBe(0)
  rememberFlight(log, s)
  const key = manualKey + 'maneuvers'
  const raw = JSON.parse(data.get(key)!)
  const run = raw.runs[0]
  for (const text of ['{', JSON.stringify({ ...raw, runs: [run, run, { ...run, frames: [[NaN]] }] }),
    JSON.stringify({ ...raw, source: 'authored', runs: [run, run, run] })]) {
    data.set(key, text)
    expect(finaleStyle().source).toBe('authored')
  }
  vi.stubGlobal('localStorage', { getItem() { throw Error('unavailable') } })
  expect(finaleStyle().source).toBe('authored')
  expect(rememberFlight(log, s)).toBe(false)
})
