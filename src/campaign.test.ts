import { sortieControls } from './sim/__tests__/pilot'
import { expect, test } from 'vitest'
import { daily, loadout, marks, sequence, stock, systems, theatres, wavePlan, type Theatre } from './sim/campaign'
import { launch, neutral, STEP } from './sim/flight'
import { missionTick, sortie } from './sim/mission'
import { playback, record, splitDelta, type Sample } from './sim/ghost'
import { parseProfile, settle, unlocked, upgrade } from './progress'

test('a UTC seed reproduces the corridor, wind, sea and interceptor formation', () => {
  const a = daily(new Date('2026-12-27T00:00Z'))
  expect(a).toEqual(daily(new Date('2026-12-26T23:59-06:00')))
  const b = daily(new Date('2026-12-28T00:00Z'))
  expect(sequence(a.seed)()).not.toEqual(sequence(b.seed)())
  function run(seed: number) {
    const s = launch(4000, { mode: 'daily', seed })
    sortie(s, true)
    for (let j = 0; j < 240; j++) missionTick(s, neutral)
    return s
  }
  const first = run(a.seed),
    next = run(b.seed)
  expect(first).toEqual(run(a.seed))
  expect(first.parts).not.toEqual(next.parts)
  expect(first.wind).not.toBe(next.wind)
  expect(first.phaseOffset).not.toBe(next.phaseOffset)
  expect(first.mission?.targets).not.toEqual(next.mission?.targets)
})
test('Mark snapshots survive purchases, migrations and malformed saves', () => {
  expect(marks).toEqual(['I', 'II', 'III', 'IV', 'V'])
  expect(systems[1]).toBe('Pulse Emitters')
  expect(systems[3]).toBe('The arc')
  const p = parseProfile('{"version":1,"credits":200000,"upgrades":[1,99,"5",0,1]}')
  expect(p.levels).toEqual(stock())
  const s = launch(4000, { suit: loadout(p.levels) })
  for (let level = 2; level <= 5; level++) {
    for (let i = 0; i < 5; i++) expect(upgrade(p, i)).toBe(true)
    expect(loadout(p.levels).mark).toBe(level)
  }
  expect(upgrade(p, 0)).toBe(false)
  expect(parseProfile(JSON.stringify(p))).toEqual(p)
  expect(parseProfile('{').levels).toEqual(stock())
  expect(upgrade(parseProfile(null), 0)).toBe(false)
  const v = loadout(p.levels)
  expect(v).toMatchObject({ mark: 5, capacity: 12, damage: 19, boost: 585, shred: 59, assist: 4 })
  expect(v.heat).toBeLessThan(s.run.suit.heat)
  expect(s.run.suit).toEqual(loadout())
})
test('survival repeats boss waves, repairs on milestones and keeps scaling', () => {
  const s = launch(4000, { mode: 'endless' }),
    m = sortie(s, true)
  expect(wavePlan(s.run, 9).drones).toBeGreaterThan(wavePlan(s.run, 3).drones)
  m.hull = 80
  m.armor = 40
  for (let i = 1; i <= 6; i++) {
    expect(m.targets.some((t) => t.kind === 'core')).toBe(i % 3 === 0)
    m.targets = []
    m.pod = undefined
    m.barrage = 0
    missionTick(s, neutral)
    expect(m.armor).toBe(40 + 25 * Math.floor(i / 3))
  }
  expect(m).toMatchObject({ wave: 7, hull: 100, completed: 6, phase: 'combat' })
})
test('ghost interpolates a partial final interval and compares first arrival', () => {
  const s = launch(4000),
    a: Sample[] = []
  record(s, a)
  s.ticks = 6
  s.status = 'impact'
  s.h -= 4
  record(s, a)
  expect(playback(a, 3 * STEP)?.[1]).toBe(3998)
  expect(splitDelta(a, 2, 2 * STEP, 4000)).toBeCloseTo(-STEP)
  expect(splitDelta(a, 2, 5 * STEP, 4000)).toBeCloseTo(2 * STEP)
  expect(playback(a, 7 * STEP)).toBeUndefined()
})
test.each([0, 1, 2] as const)(
  'four control-only clears unlock medals in order, including the shield resets and tight finale at site %i',
  (site) => {
    const p = parseProfile(null)
    for (const id of [0, 1, 2, 3] as Theatre[]) {
      expect(unlocked(p, id)).toBe(true)
      if (id < 3) expect(unlocked(p, id + 1)).toBe(false)
      const s = launch(theatres[id].altitude, { theatre: id, site })
      for (let k = 0; k < 900 && !s.mission && s.status === 'fall'; k++) {
        const input = sortieControls(s)
        for (let step = 0; step < 12 && !s.mission; step++) missionTick(s, input)
      }
      expect(s.parts.every((p) => p.locked)).toBe(true)
      const m = s.mission!
      for (let j = 0; j < 120 * 240 && s.status === 'fall'; j++) {
        missionTick(s, sortieControls(s))
      }
      const result = settle(p, s)
      expect([id, s.status, m.reason, m.completed, m.rescued, m.shieldPhases]).toEqual([
        id,
        'save',
        '',
        theatres[id].waves,
        theatres[id].pods,
        0,
      ])
      expect(result.stars).toBeGreaterThanOrEqual(2)
      expect(p.medals[id].flare).toBe(m.flare)
    }
  },
)

test('a Mark V flight uses its purchased handling, rack, shield and arc', () => {
  const suit = loadout([5, 5, 5, 5, 5])
  const s = launch(4000, { suit }),
    m = sortie(s, true)
  for (let j = 0; j < 120; j++) missionTick(s, { ...neutral, boost: true, roll: 1, paint: true })
  expect(s.vz).toBeGreaterThan(loadout().boost)
  expect(m.fuel).toBeGreaterThan(0.875)
  expect(m.locks.length).toBeGreaterThan(0)
  m.charge = 100
  missionTick(s, { ...neutral, shield: true, beam: true })
  expect(m.reload).toBe(suit.reload)
  expect(m.shield).toBe(suit.parry)
  expect(m.beam).toBe(suit.beam)
})

test('a long ghost stays bounded and preserves timestamps through decimation', () => {
  const s = launch(4000),
    samples: Sample[] = []
  for (let i = 0; i < 7201; i++) {
    s.ticks = i * 12
    s.x = i
    record(s, samples)
  }
  expect(samples.length).toBeLessThanOrEqual(3600)
  expect(playback(samples, 359.95)?.[0]).toBeCloseTo(3599.5)
  expect(playback(samples, 720)?.[0]).toBe(7200)
})

test('one first clear per campaign contract funds every Mark without farming or duplicate payments', () => {
  const profile = parseProfile(null)
  for (const theatre of [0, 1, 2, 3] as Theatre[]) {
    const s = launch(theatres[theatre].altitude, { theatre })
    const m = sortie(s)
    m.phase = 'deck'
    m.flare = 3
    s.status = 'save'
    const first = settle(profile, s)
    for (let i = 0; i < 5; i++) expect(upgrade(profile, i)).toBe(true)
    expect(loadout(profile.levels).mark).toBe(theatre + 2)
    const replay = settle(profile, s)
    expect(first.earned).toBeGreaterThan(replay.earned)
    const daily = parseProfile(null)
    s.run.mode = 'daily'
    expect(settle(daily, s).earned).toBe(replay.earned)
    expect(daily.medals[theatre].stars).toBe(0)
  }
})

test('upgrades cannot center the suit on either axis or ignite the brakes', () => {
  function approach(hud: number, x: number) {
    const s = launch(4000, { suit: loadout([1, 1, 1, 1, hud]) })
    const m = sortie(s, true)
    m.phase = 'deck'
    Object.assign(s, { x: 5, z: 3, h: 184, v: 53, vz: 0 })
    for (let j = 0; j < 60; j++) missionTick(s, { ...neutral, x })
    expect(s.thrust).toBe(false)
    return s
  }
  expect(approach(1, 0).x).toBe(5)
  expect(approach(5, 0).x).toBe(5)
  expect(approach(5, 0).z).toBe(3)
  expect(approach(5, 1).x).toBeCloseTo(approach(1, 1).x)
  expect(approach(5, 1).z).toBe(3)
})
