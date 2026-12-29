import { manualKey } from './sim/rules'
import { afterEach, expect, test, vi } from 'vitest'
import { launch, STEP, assemblyTime, fitted, neutral } from './sim/flight'
import { missionTick, sortie } from './sim/mission'
import { finding } from './readout'
import { record, type Sample } from './sim/ghost'
import {
  compareRun,
  readRecord,
  readLegacyRecord,
  loadProfile,
  saveProfile,
  resetProfile,
  writeRecord,
  type RecordBook,
  parseProfile,
  settle,
  unlocked,
} from './progress'

afterEach(() => vi.unstubAllGlobals())
function result(seconds: number, flare?: number) {
  const s = launch(4000, { mode: 'daily', seed: 128 })
  const samples: Sample[] = []
  record(s, samples)
  for (const p of s.parts) p.locked = true
  s.assembly = seconds
  const m = sortie(s)
  s.ticks = seconds / STEP + 100
  s.status = flare === undefined ? 'impact' : 'save'
  m.phase = 'deck'
  m.flare = flare
  record(s, samples)
  return { s, samples }
}

test('records use full seat time, and intentional retries never earn a daily place', () => {
  const { s, samples } = result(24)
  s.parts[5].coupling = { at: 2880, duration: 0.27, closing: 11, x: 1, y: 0, z: 1 }
  s.ticks = 2912
  expect(assemblyTime(s)).toBeUndefined()
  s.ticks++
  expect(assemblyTime(s)).toBeCloseTo(2913 * STEP)
  s.status = 'fall'
  const next = compareRun(undefined, s, 70000, samples)
  expect(next.local).toBeUndefined()
  expect(next.record).toMatchObject({ score: 0, assembly: 2913 * STEP })
  expect(next.faster).toBe(true)
  expect(assemblyTime(launch(4000))).toBeUndefined()
})

test('best track, fastest full assembly and lowest safe flare are independent', () => {
  const a = result(25, 3),
    b = result(19),
    c = result(26, 1.08)
  const first = compareRun(undefined, a.s, 50000, a.samples)
  const crash = compareRun(first.record, b.s, 51000, b.samples)
  const low = compareRun(crash.record, c.s, 35000, c.samples)
  expect(crash).toMatchObject({ local: { place: 2, total: 2 }, pb: false, faster: true })
  expect(low.record.samples).toBe(a.samples)
  expect(low.record).toMatchObject({ clear: true, assembly: 19, flare: 1.08, score: 50000 })
  expect(low.local).toEqual({ place: 2, total: 3 })
  const tie = compareRun(low.record, a.s, 50000, a.samples)
  expect(tie.local).toEqual({ place: 1, total: 4 })
  expect(tie.pb).toBe(false)
  const bad = result(22, 0)
  bad.s.status = 'impact'
  expect(compareRun(low.record, bad.s, 100000, bad.samples).record.flare).toBe(1.08)
})

test('daily places are seed-local, bounded, and survive a storage round trip', () => {
  const { s, samples } = result(23, 1.12)
  let best: RecordBook | undefined
  for (let i = 0; i < 125; i++) best = compareRun(best, s, 150 - i, samples).record
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    setItem: (k: string, v: string) => values.set(k, v),
    getItem: (k: string) => values.get(k) ?? null,
  })
  expect(writeRecord('HARD-DECK-2026-12-27', best!)).toBe(true)
  expect(readRecord('HARD-DECK-2026-12-28')).toBeUndefined()
  const book = readRecord('HARD-DECK-2026-12-27')
  expect(book).toEqual(best)
  expect(book!.attempts).toHaveLength(100)
  expect(compareRun(book, s, 25, samples).local).toEqual({ place: 100, total: 100 })
  const corrupt = { ...book, attempts: [{}, null, [1.1], [true, '2'], [false, 81]], assembly: -4, flare: '0' }
  values.set(manualKey + 'ghost:old', JSON.stringify(corrupt))
  expect(readRecord('old')).toMatchObject({ attempts: [[false, 81]], assembly: undefined, flare: undefined })
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('storage unavailable')
    },
  })
  expect(readRecord('old')).toBeUndefined()
  expect(writeRecord('old', best!)).toBe(false)
})

test('an emergency hover during the final latch cannot unlock the next theatre', () => {
  const s = launch(4000)
  const m = sortie(s)
  s.h = 5.2
  s.status = 'save'
  const profile = parseProfile(null)
  const e = settle(profile, s)
  expect(e.stars).toBe(0)
  expect(unlocked(profile, 1)).toBe(false)
  expect(compareRun(undefined, s, m.score, []).record).toMatchObject({ clear: false, hover: 5.2 })
})

test('a drop ending during load transfer credits seated hardware and cancels the provisional patrol', () => {
  for (const burn of [true, false]) {
    const s = launch(4000)
    Object.assign(s, { ticks: 4800, assembly: 40, v: 6.1, h: burn ? 1.4 : 0.015 })
    for (const p of s.parts) p.locked = true
    s.parts[1].coupling = { at: s.ticks, duration: 0.24, closing: 9, x: -1, y: 0, z: 1 }
    expect(sortie(s).score).toBeGreaterThan(600)
    missionTick(s, { ...neutral, burn })
    expect(s.status).toBe(burn ? 'save' : 'impact')
    expect(s.mission).toBeUndefined()
    expect(fitted(s)).toBe(6)
    expect(assemblyTime(s)).toBeUndefined()
    expect(settle(parseProfile(null), s)).toMatchObject({ stars: 0, score: 600 })
    if (burn) expect(finding(s).note).toContain('right gauntlet')
  }
})

test.each([1, 2])('v%i equipment and access survive migration without ranking any assisted flight', (version) => {
  const { s, samples } = result(24)
  const id = 'HARD-DECK-2026-12-27'
  const record = { samples, score: 99999, assembly: 12, flare: 1, attempts: [[true, 99999]] }
  const profile = {
    version, credits: 925,
    [version === 1 ? 'upgrades' : 'levels']: [1, 2, 3, 4, 5],
    medals: [{ stars: 3, rank: 5, score: 99999, flare: 0.3 }],
  }
  const old: Record<string, string> = {
    'hard-deck:profile': JSON.stringify(profile),
    ['hard-deck:ghost:' + id]: JSON.stringify(record),
    'hard-deck:v1:4000': JSON.stringify({ samples: [[0, 4000, 0, 0, 0, 0, 0, 0, 0]], score: 8 }),
    'hard-deck:sortie:quick': '99999',
  }
  const data = { ...old }
  const storage = {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, value: string) => { data[k] = value },
    removeItem: (k: string) => { delete data[k] },
  }
  vi.stubGlobal('localStorage', new Proxy(storage, {
    ownKeys: () => Object.keys(data),
    getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }),
  }))
  const migrated = loadProfile()
  expect(migrated.levels).toEqual([1, 2, 3, 4, 5])
  expect(migrated.credits).toBe(925)
  expect(migrated.medals[0]).toMatchObject({ stars: 0, rank: 0, score: 0 })
  expect(unlocked(migrated, 1)).toBe(true)
  expect(unlocked(migrated, 2)).toBe(false)
  expect(saveProfile(migrated)).toBe(true)
  expect(loadProfile()).toEqual(migrated)
  expect(readLegacyRecord('4000')).toMatchObject({ score: 0, hover: 8 })
  expect(readRecord('4000')).toBeUndefined()
  expect(readRecord(id)).toBeUndefined()
  const manual = compareRun(readRecord(id), s, 90, samples)
  expect(manual.local).toEqual({ place: 1, total: 1 })
  expect(writeRecord(id, manual.record)).toBe(true)
  expect(readRecord(id)).toMatchObject({ score: 90, assembly: 24, attempts: [[false, 90]] })
  expect(readLegacyRecord(id)).toMatchObject(record)
  expect(data).toMatchObject(old)
  storage.setItem = () => { throw new DOMException('Full', 'QuotaExceededError') }
  expect(writeRecord('another', manual.record)).toBe(false)
  expect(data).toMatchObject(old)
  storage.setItem = (k, value) => { data[k] = value }
  expect(resetProfile()).toBe(true)
  expect(loadProfile()).toEqual(parseProfile(null))
  expect(readRecord(id)).toBeUndefined()
  expect(readLegacyRecord(id)).toMatchObject(record)
  expect(data).toMatchObject(old)
})

test('losing every convoy pilot fails the mission without granting or revoking Siege access', () => {
  const s = launch(5600, { theatre: 2 })
  const m = sortie(s, true)
  for (let wave = 1; wave <= 4; wave++) {
    expect(s.status).toBe('fall')
    expect(m.wave).toBe(wave)
    m.targets.length = 0
    m.barrage = 0
    m.pod!.h = 0
    missionTick(s, neutral)
  }
  expect(m).toMatchObject({ lost: 4, rescued: 0, reason: 'All pilots lost' })
  expect(s.status).toBe('impact')
  const profile = parseProfile(null)
  expect(settle(profile, s).stars).toBe(0)
  expect(unlocked(profile, 3)).toBe(false)

  profile.medals[2].stars = 1
  const returning = parseProfile(JSON.stringify(profile))
  settle(returning, s)
  expect(unlocked(returning, 3)).toBe(true)
})

test('checkpoint completions unlock the next flight once without farming or setting records', () => {
  const { s } = result(24, 3)
  s.run.mode = 'campaign'
  const profile = parseProfile(null)
  const first = settle(profile, s, true)
  expect(first.earned).toBeGreaterThan(0)
  expect(unlocked(profile, 1)).toBe(true)
  expect(profile.medals[0]).toEqual({ score: 0, rank: 0, stars: first.stars })
  expect(settle(profile, s, true).earned).toBe(0)
  expect(profile.credits).toBe(first.earned)
})
