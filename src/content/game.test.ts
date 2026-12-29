import { expect, test } from 'vitest'
import { game, title } from './game'
import { roles, validateGame, type Game } from './schema'
import { loadout, theatres, type Levels } from '../sim/campaign'
import { spawn } from '../sim/encounter'
import { launch, neutral } from '../sim/flight'
import { missionTick, sortie } from '../sim/mission'
import { orient, point } from '../sim/navigation'

test('the published data contains only existing missions, blank script slots and the five marks', () => {
  expect(title).toBe('Stolen Arc')
  expect(game.betweenMissions).toBe('workshop')
  expect(game.missions.map(m => m.id)).toEqual(['intercept', 'orbital', 'convoy', 'siege'])
  expect(game.dialogue.map(slot => slot.speaker)).toEqual(roles)
  expect(game.dialogue.every(slot => slot.text === '')).toBe(true)
  expect(theatres.map(m => m.firstClear)).toEqual([750, 6000, 31000, 120000])
  expect(theatres.map(m => m.prerequisites)).toEqual([[], [0], [1], [2]])
})

test.each([6, 8])('the schema accepts %i linked entries and resolved cue references', n => {
  const copy = structuredClone(game)
  while (copy.missions.length < n) {
    const source = copy.missions.at(-1)!
    copy.missions.push({ ...source, id: 'fixture-' + copy.missions.length, requires: [source.id], dialogue: ['system'] })
  }
  expect(validateGame(JSON.parse(JSON.stringify(copy)))).toEqual(copy)
})

const bad: [string, (g: Game) => void][] = [
  ['title', g => g.title = '  '],
  ['missions.id', g => g.missions[1].id = g.missions[0].id],
  ['environment', g => Reflect.set(g.missions[0], 'environment', 4)],
  ['altitude', g => g.missions[1].entry = Infinity],
  ['shields', g => g.missions[0].encounters[0].shields = 1],
  ['objectives', g => g.missions[1].objectives.pilots = 5],
  ['precisionBelow', g => g.missions[1].objectives.precisionBelow = NaN],
  ['requires', g => g.missions[0].requires.push('siege')],
  ['dialogue', g => g.missions[2].dialogue.push('absent')],
  ['speaker', g => Reflect.set(g.dialogue[1], 'speaker', 'invalid')],
  ['firstClear', g => g.missions[3].firstClear = -1],
  ['workshop.marks', g => g.workshop.marks.pop()],
  ['workshop.abilities', g => g.workshop.marks[3].ability = 'standard'],
  ['finale.minimumRuns', g => g.finale.minimumRuns = 0],
  ['finale.fallback', g => g.finale.fallback = []],
  ['finale.axes', g => g.finale.fallback[1].strafe = 2],
]
test.each(bad)('reject invalid content at %s', (path, corrupt) => {
  const data = structuredClone(game)
  corrupt(data)
  expect(() => validateGame(data)).toThrow(path)
})

function flight(mark: number) {
  const suit = loadout(Array(5).fill(mark) as Levels)
  const s = launch(4000, { suit })
  const m = sortie(s, true)
  m.targets = []
  m.pod = undefined
  m.charge = 0
  return { s, m }
}

test.each([1, 2, 3, 4, 5])('Mark %d redirects a commanded boost only with the matching flight upgrade', mark => {
  for (const axis of ['x', 'lift'] as const) {
    const { s, m } = flight(mark)
    spawn(m, 'drone', point(200, s.h, 240), 58)
    missionTick(s, { ...neutral, boost: true, [axis]: 1 })
    const vector = m.drive!.velocity
    const redirected = mark >= (axis === 'x' ? 2 : 4)
    expect(vector.z).toBe(redirected ? 0 : s.run.suit.boost)
    expect(vector[axis === 'x' ? 'x' : 'h']).toBe(redirected ? s.run.suit.boost : axis === 'x' ? 0 : 90)
    missionTick(s, { ...neutral, [axis]: 1 })
    expect(m.drive!.velocity[axis === 'x' ? 'x' : 'h']).toBe(axis === 'x' ? 85 : 90)
  }
})

test('a slide during a forward boost splits the two drives until released', () => {
  const { s, m } = flight(2)
  spawn(m, 'drone', point(200, s.h, 240), 58)
  missionTick(s, { ...neutral, boost: true })
  missionTick(s, { ...neutral, boost: true, x: 1 })
  const v = m.drive!.velocity
  expect(v.z).toBeGreaterThan(0)
  expect(v.x).toBe(v.z)
  expect(Math.hypot(v.x, v.z)).toBeCloseTo(s.run.suit.boost)
  const speed = s.vx
  missionTick(s, neutral)
  expect(s.vx).toBeCloseTo(speed, 8)
  missionTick(s, { ...neutral, boost: true, x: -1 })
  expect(m.drive!.velocity.z).toBe(0)
  expect(m.drive!.velocity.x).toBe(-s.run.suit.boost)
})

test.each([2, 3])('Mark %d shield cooling depends on a real reflection', mark => {
  const { s, m } = flight(mark)
  s.heat = 0.92
  s.hot = true
  spawn(m, 'drone', point(50, s.h, 115), 55)
  missionTick(s, { ...neutral, shield: true })
  expect(s.hot).toBe(true)
  spawn(m, 'seeker', point(0, s.h, 32), 10)
  missionTick(s, neutral)
  expect(m.deflections).toHaveLength(1)
  expect(s.hot).toBe(mark < 3)
  expect(s.heat === 0).toBe(mark >= 3)
})

test.each([4, 5])('Mark %d beam recharge needs a ram impact, not just a button press', mark => {
  const { s, m } = flight(mark)
  spawn(m, 'strike', point(0, s.h, 30), 22)
  orient(m.axes, 0, -1.05, 0)
  missionTick(s, { ...neutral, ram: true })
  expect(m.charge).toBeLessThan(1)
  for (let i = 0; !m.strike && i < 30; i++) missionTick(s, neutral)
  expect(m.strike).toBeDefined()
  expect(m.charge === 100).toBe(mark === 5)
})
