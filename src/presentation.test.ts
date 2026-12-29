import { expect, test } from 'vitest'
import { metrics, stopwatch, summary } from './share'
import { bestText } from './debrief'
import { mixState } from './audio'
import { tapeValues } from './view/scales'
import { missionTick, sortie } from './sim/mission'
import { boots, count, launch, relative, neutral, tick, STEP, MATCH, stoppingDistance } from './sim/flight'
import { surface } from './sim/navigation'
import { shots, stage, survey } from './view/stage'

test('long records wrap between measurements without stranding the unit', () => {
  const best = { score: 1536000, assembly: 25.41, samples: [] }
  const fields = bestText({ ...best, flare: 0.86 }).split('\u2003')
  expect(fields).toEqual(['Best\u00a01,536,000\u00a0pts', 'Suit-up\u00a025.41\u00a0s', 'Flare\u00a00.86\u00a0m'])
  expect(bestText({ ...best, hover: 427 }).split('\u2003').at(-1)).toBe('Hover\u00a0427.00\u00a0m')
})

test('capture presets are isolated, reproducible and opt-in', () => {
  expect(stage(null)).toBeUndefined()
  expect(stage('unknown')).toBeUndefined()
  for (const shot of shots) {
    const a = stage(shot)!,
      b = stage(shot)!
    expect(a).toEqual(b)
    a.s.parts[0].locked = !a.s.parts[0].locked
    expect(count(a.s)).not.toBe(count(b.s))
  }
  const visor = stage('helmet-hud')!.s
  expect(relative(visor, visor.parts[6]).speed).toBeLessThan(MATCH)
  expect(mixState(visor)).toMatchObject({ sealed: true, urgent: true, power: 6 / 7 })
  const arrest = stage('hoverslam')!.s
  expect(arrest.thrust).toBe(true)
  expect(arrest.h - stoppingDistance(arrest.v, boots(arrest))).toBeGreaterThan(0)
})

test('advancing ship inspection follows the rolling deck without flying the observer into it', () => {
  for (const shot of Object.keys(survey)) {
    const start = stage(shot)!
    const { s, elapsed } = stage(shot, 156)!
    expect(s.status).toBe('fall')
    expect(s.ticks).toBe(start.s.ticks + 156)
    expect([s.x, s.z]).toEqual([start.s.x, start.s.z])
    const site = shot === 'rooftop' ? 1 : shot === 'ocean-rig' ? 2 : 0
    expect(s.run.site ?? 0).toBe(site)
    expect(s.h - surface(elapsed, s.x, s.z, site)).toBeCloseTo(1.53, 9)
  }
})

test('pass-by follows the nearest free piece and changes pitch as it recedes', () => {
  const s = launch(4000)
  const approaching = mixState(s)
  expect(approaching.pan).toBeLessThan(0)
  expect(approaching.doppler).toBeGreaterThan(1)
  s.h -= 30
  expect(mixState(s).doppler).toBeLessThan(1)
  s.parts[0].locked = true
  expect(mixState(s).proximity).toBe(0)
})

test('left and right valve cues follow powered hands until the last clamp transfers load', () => {
  const s = launch(4000)
  const both = { ...neutral, left: true, right: true }
  tick(s, both)
  expect(mixState(s)).toMatchObject({ left: false, right: false, boost: false })
  s.parts[0].locked = true
  tick(s, both)
  expect(mixState(s)).toMatchObject({ left: true, right: false, boost: false })
  s.parts[1].locked = true
  tick(s, { ...both, left: false })
  expect(mixState(s)).toMatchObject({ left: false, right: true, boost: false })
  for (const p of s.parts) p.locked = true
  s.assembly = s.ticks * STEP
  s.parts[6].coupling = { at: s.ticks, duration: 30 * STEP, x: 0, y: 0, z: -1, closing: 5 }
  sortie(s, false)
  for (let tick = 0; tick < 29; tick++) {
    missionTick(s, both)
    expect(mixState(s)).toMatchObject({ left: true, right: true, boost: false })
    expect(tapeValues(s, 89)).toMatchObject({ combat: false, velocity: s.v })
  }
  missionTick(s, neutral)
  expect(tapeValues(s, 89)).toMatchObject({ combat: true, velocity: 89 })
  expect(mixState(s)).toMatchObject({ left: false, right: false, boost: false })
  missionTick(s, { ...neutral, boost: true })
  expect(mixState(s)).toMatchObject({ left: false, right: false, boost: true })
})

test('dive cue, sonic threshold and final approach are independent', () => {
  const s = launch(4000)
  s.v = 115
  s.h = 500
  expect(mixState(s)).toMatchObject({ dive: true, mach: false, urgent: false })
  s.v = 343
  s.h = 499
  expect(mixState(s)).toMatchObject({ mach: true, urgent: true })
})

test('engine pressure follows live boots, acceleration, cruise and braking with an empty tank', () => {
  const s = launch(4000)
  const burn = { ...neutral, burn: true }
  s.parts[5].locked = true
  tick(s, burn)
  const single = mixState(s).pressure
  expect(single).toBeGreaterThan(0)
  s.parts[6].locked = true
  tick(s, burn)
  expect(mixState(s).pressure).toBeGreaterThan(single)
  tick(s, neutral)
  expect(mixState(s).pressure).toBe(0)

  const m = sortie(s, true)
  const boost = { ...neutral, boost: true }
  for (let k = 0; k < 33; k++) missionTick(s, boost)
  const accelerating = mixState(s)
  expect(accelerating.speed).toBeGreaterThan(104)
  expect(accelerating).toMatchObject({ boost: true, dive: false, mach: false })
  for (let k = 0; k < 200; k++) missionTick(s, boost)
  const cruise = mixState(s)
  expect(cruise).toMatchObject({ boost: true, dive: false, mach: true })
  expect(cruise.pressure).toBeLessThan(accelerating.pressure)
  m.fuel = 0
  missionTick(s, boost)
  expect(mixState(s).boost).toBe(false)
  expect(mixState(s).pressure).toBeGreaterThan(cruise.pressure)
})

test('the sustained beam sound drops out on rescue contact, before the recoil stroke returns', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  s.vz = 0
  m.charge = 100
  missionTick(s, { ...neutral, beam: true })
  expect(mixState(s).beam).toBeGreaterThan(0)
  for (let k = 0; k < 200; k++) missionTick(s, neutral)
  expect(mixState(s).beam).toBe(1)
  Object.assign(m.pod!, { x: s.x, h: s.h, z: s.z + 1.34, v: s.v, vx: 0, vz: 0 })
  missionTick(s, neutral)
  expect(m.rescued).toBe(1)
  expect(m.beamStroke).toBeGreaterThan(0)
  expect(mixState(s).beam).toBe(0)
})

test('daily card text includes seed, armor, score, rank, rescues and clean flare', () => {
  expect(
    summary({
      title: 'Orbital',
      badge: 'Stolen Arc · 2026-12-27',
      mark: 'IV',
      score: 34567,
      rank: 'SSS',
      rescued: 2,
      flare: 1.235,
      stars: 3,
      earned: 200,
    }),
  ).toBe(
    'Stolen Arc  /  Orbital  /  Stolen Arc · 2026-12-27  /  Mark IV  /  Rank SSS  /  34,567 pts  /  2 rescued  /  Lowest flare 1.24 m',
  )
})

test('debrief and share text use the final seat time and explicitly local daily rank', () => {
  const c = {
    title: 'Convoy',
    outcome: 'Deck secure',
    score: 73862,
    earned: 512,
    stars: 3,
    rank: 'SS',
    rescued: 4,
    targets: 4,
    mark: 'I',
    flare: 0.618,
    time: 59.999,
    local: { place: 2, total: 8 },
    assembly: 20.43,
    badge: 'Stolen Arc · 2026-12-27',
  }
  expect(stopwatch(c.time)).toBe('01:00.00')
  expect(metrics(c)).toEqual([
    ['Grade', 'SS'],
    ['Rescued', 'All 4'],
    ['Suit-up', '20.43 s'],
    ['Flare', '0.62 m'],
  ])
  expect(metrics({ ...c, rescued: 2, assembly: undefined, parts: 6 })).toEqual([
    ['Grade', 'SS'],
    ['Rescued', '2'],
    ['Parts', '6 fitted'],
    ['Flare', '0.62 m'],
  ])
  expect(summary(c)).toContain('Stolen Arc · 2026-12-27  /  Local #2 of 8')
  expect(summary(c)).toContain('Suit-up 20.43 s  /  Lowest flare 0.62 m  /  Time 01:00.00')
})
