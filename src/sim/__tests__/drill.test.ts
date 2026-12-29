import { expect, test } from 'vitest'
import { compareRun, parseProfile, settle } from '../../progress'
import { burnOffset, drillReport, finding } from '../../readout'
import { loadout, theatres, type LandingSite, type Theatre } from '../campaign'
import { G, launch, neutral, SAFE, STEP } from '../flight'
import { record, type Sample } from '../ghost'
import { ignition } from '../guidance'
import { contact } from '../footprint'
import { landingReserve, releasePoint } from '../landing'
import { clearance, surface, soleHeight } from '../navigation'
import { landingDrill, missionTick } from '../mission'

function enter(theatre: Theatre = 0, level = 1, site: LandingSite = 0) {
  const suit = loadout([level, level, level, level, level])
  const s = launch(theatres[theatre].altitude, { theatre, suit, site })
  const m = landingDrill(s)
  const samples: Sample[] = []
  function step(burn: boolean) {
    const steer = (error: number) => (Math.abs(error) < 1 ? 0 : -Math.sign(error))
    missionTick(s, { ...neutral, x: steer(s.x + s.vx / 6), z: steer(s.z + s.vz / 6), burn })
  }
  function land(at: number) {
    record(s, samples)
    while (s.status === 'fall' && s.ticks < 15 / STEP) {
      step(s.ticks >= at)
      record(s, samples)
    }
    return { s, m, samples }
  }
  return { s, m, step, land }
}

test.each([0, 1, 2] as const)('height calls cross the visible deck tape once, even under thrust at site %i', (site) => {
  for (const burn of [false, true]) {
    for (const [height, line] of [[80, 'Eighty meters'], [50, 'Fifty']] as const) {
      const { s, step } = enter(0, 1, site)
      s.calls = 4
      s.v = 24
      s.h += height + 0.3 - clearance(s)
      s.events.length = 0
      step(burn)
      expect(clearance(s)).toBeGreaterThan(height)
      expect(s.events).toEqual([])
      step(burn)
      expect(clearance(s)).toBeLessThanOrEqual(height)
      expect(s.thrust).toBe(burn)
      expect(s.events).toEqual([{ kind: 'say', line }])
      step(burn)
      expect(s.events).toHaveLength(1)
    }
  }
})

test('an early sustained burn crosses both marks while the rig moves under the suit', () => {
  const { s, step } = enter(0, 1, 2)
  const heights: number[] = []
  while (s.status === 'fall' && s.ticks < 450) {
    const before = clearance(s)
    s.events.length = 0
    step(s.ticks >= 175)
    for (const event of s.events) {
      if (event.kind !== 'say' || event.line === 'On final') continue
      const height = event.line === 'Eighty meters' ? 80 : event.line === 'Fifty' ? 50 : 0
      expect(s.thrust).toBe(true)
      expect(before).toBeGreaterThan(height)
      expect(clearance(s)).toBeLessThanOrEqual(height)
      heights.push(height)
    }
  }
  expect(heights).toEqual([80, 50])
})


test('the manual rig approach also distinguishes the last safe input from one 25 ms later', () => {
  for (const at of [243, 246]) {
    const { s, m } = enter(0, 1, 2)
    while (s.status === 'fall' && s.ticks < 15 / STEP) {
      const x = s.ticks >= 3 && s.ticks < 53 ? -1 : 0
      const z = s.ticks >= 3 && s.ticks < 51 ? 1 : 0
      missionTick(s, { ...neutral, x, z, burn: s.ticks >= at })
    }
    expect(s.status).toBe(at === 243 ? 'save' : 'impact')
    expect(m.ignitionTicks).toBe(243 - at)
    expect(m.touchdown).toBeCloseTo(at === 243 ? 3.978729 : 10.792749, 5)
  }
})

test.each([
  [0, [244, 245, 239, 249]],
  [1, [243, 243, 243, 243]],
] as const)(
  'the last safe control tick makes contact, the next is late across swell phases and trim levels at site %i',
  (site, limits) => {
    for (const id of [0, 1, 2, 3] as Theatre[]) {
      for (const level of [1, 5]) {
        const safe = enter(id, level, site).land(limits[id])
        const late = enter(id, level, site).land(limits[id] + 1)
        expect(safe.s.status).toBe('save')
        expect(safe.m.touchdown).toBeLessThanOrEqual(SAFE)
        expect(safe.m.flare).toBeLessThan(0.5)
        expect(safe.m.flare).toBeCloseTo(safe.m.ignitionGap!, 5)
        expect(safe.m.ignitionTicks).toBe(0)
        expect(burnOffset(safe.m.ignitionTicks)).toBe('Last safe tick')
        expect(late.s.status).toBe('impact')
        expect(late.m.touchdown).toBeGreaterThan(SAFE)
        expect(late.m.flare).toBeUndefined()
        expect(late.m.ignitionGap).toBeLessThan(0)
        expect(late.m.ignitionTicks).toBe(-1)
        expect(burnOffset(late.m.ignitionTicks)).toBe('Ignition 8 ms late')
      }
    }
  },
)

// The dot assumes the pilot releases the stick. A correction during
// braking changes the intercept plane on a rolling rig, even if pilot
// speed and thrust never change.
test('the rig forecast includes drift and roll, down to the last possible ignition tick', () => {
  for (const id of [0, 1, 2, 3] as const) {
    const last = [243, 244, 241, 245][id]
    for (const level of [1, 5]) {
      const { s, step } = enter(id, level, 2)
      while (s.ticks < last) step(false)
      const margin = ignition(s).available
      expect(margin).toBeGreaterThan(0)
      const late = structuredClone(s)
      missionTick(late, neutral)
      const missed = ignition(late).available
      expect(missed).toBeLessThan(0)
      expect(margin - missed).toBeCloseTo(s.v * STEP, 1)
      for (const attempt of [s, late]) {
        while (attempt.status === 'fall' && attempt.ticks < 15 / STEP)
          missionTick(attempt, { ...neutral, burn: true })
      }
      expect(s.status).toBe('save')
      expect(s.mission!.touchdown).toBeLessThanOrEqual(SAFE)
      expect(s.mission!.ignitionTicks).toBe(0)
      expect(s.mission!.flare).toBeCloseTo(margin, 8)
      expect(late.status).toBe('impact')
      expect(late.mission!.touchdown).toBeGreaterThan(SAFE)
      expect(late.mission!.ignitionTicks).toBe(-1)
      expect(late.mission!.ignitionGap).toBeCloseTo(missed, 8)
    }
  }
})

test('a full early burn spends the landing impulse once, with no negative reserve or automatic relight', () => {
  const { s, m, step } = enter()
  expect(ignition(s).h).toBeCloseTo(246)
  const initial = s.v
  while (s.ticks < 12 / STEP && m.reserve > 1e-8) step(true)
  expect(m.reserve).toBeGreaterThanOrEqual(0)
  expect(m.reserve).toBeCloseTo(0, 8)
  expect(initial - s.v + s.ticks * STEP * G).toBeCloseTo(landingReserve, 7)
  expect(m.flare).toBeGreaterThan(150)
  expect(burnOffset(m.ignitionTicks)).toBeUndefined()
  step(true)
  expect(s.thrust).toBe(false)
  expect(ignition(s).available).toBe(-Infinity)
  while (s.ticks < 15 / STEP && s.status === 'fall') step(true)
  expect(s.status).toBe('impact')
  expect(finding(s).note).toContain('reserve exhausted')
})

test('a drill changes only its lowest-flare ghost, never the campaign or upgrade economy', () => {
  const profile = parseProfile(null)
  const before = structuredClone(profile)
  const first = enter().land(233)
  const best = enter().land(243)
  const fail = enter().land(250)
  expect([first, best, fail].map(({ m }) => m.ignitionTicks)).toEqual([11, 1, -6])
  expect(burnOffset(first.m.ignitionTicks)).toBe('Ignition 92 ms early')
  expect(burnOffset(fail.m.ignitionTicks)).toBe('Ignition 50 ms late')
  const previous = compareRun(undefined, first.s, 5000, first.samples)
  const record = compareRun(previous.record, best.s, 2000, best.samples)
  expect(record.record.samples).toBe(best.samples)
  expect(compareRun(record.record, first.s, 9000, first.samples).changed).toBe(false)
  expect(compareRun(undefined, fail.s, 0, fail.samples).changed).toBe(false)
  for (const { s, m } of [first, best, fail]) {
    expect(settle(profile, s)).toMatchObject({ earned: 0, stars: 0 })
    expect(drillReport(s, m).map((f) => f[0])).toContain('Ignition')
  }
  expect(profile).toEqual(before)
})

test.each([0, 1, 2] as const)(
  'the release vector ends on the same deck station as hands-off flight at site %i',
  (site) => {
    for (const theatre of [0, 1, 2, 3] as Theatre[])
      for (const level of [1, 3, 5]) {
        for (const reserve of [0, 0.6, landingReserve]) {
          const { s, m, step } = enter(theatre, level, site)
          for (let i = 0; i < 40; i++) step(false)
          // Exercise late braking on the moving slope as well as a long
          // approach with trim, throttle off and the final pulse of fuel.
          const burn = reserve > 0
          s.thrust = burn
          if (level === 1) s.h = surface(s.ticks * STEP + s.phaseOffset, s.x, s.z, site) + soleHeight + 2
          m.reserve = reserve
          const before = structuredClone(s)
          const predicted = releasePoint(s)
          expect(s).toEqual(before)
          while (s.status === 'fall' && s.ticks < 15 / STEP) missionTick(s, { ...neutral, burn })
          expect(m.touchdown).toBeDefined()
          expect(predicted).toEqual(contact(s))
        }
      }
  },
)
