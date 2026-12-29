import { expect, test } from 'vitest'
import {
  APPROACH,
  boots,
  Clock,
  count,
  drops,
  launch,
  neutral,
  RANGE,
  reel,
  relative,
  STEP,
  stoppingDistance,
  tick,
  visor,
  type Flight,
  type Input,
} from '../flight'
import { playback, record, type Sample } from '../ghost'

function run(seconds: number, controls: Partial<Input>, ...items: number[]) {
  const s = launch(4000)
  items.forEach((i) => (s.parts[i].locked = true))
  for (let i = 0; i < seconds / STEP; i++) tick(s, { ...neutral, ...controls })
  return s
}

test('partial suits call the altitude tape after the approach warning, including under power', () => {
  for (const burn of [false, true]) {
    const s = run(0, {}, 4, 5)
    s.v = 24
    s.h = 80.3
    tick(s, neutral)
    expect(s.h).toBeGreaterThan(80)
    expect(s.events).toEqual([{ kind: 'say', line: 'Approaching limit' }])
    tick(s, { ...neutral, burn })
    expect(s.h).toBeLessThanOrEqual(80)
    expect(s.thrust).toBe(burn)
    expect(s.events.at(-1)).toEqual({ kind: 'say', line: 'Eighty meters' })
    s.h = 50.3
    tick(s, { ...neutral, burn })
    expect(s.h).toBeGreaterThan(50)
    expect(s.events).toHaveLength(2)
    tick(s, { ...neutral, burn })
    expect(s.h).toBeLessThanOrEqual(50)
    expect(s.events.at(-1)).toEqual({ kind: 'say', line: 'Fifty' })
    tick(s, { ...neutral, burn })
    expect(s.events).toHaveLength(3)
  }
})

test('flare trades descent speed for cross-range, fins amplify both changes', () => {
  const tuck = run(8, { pose: 1, x: 1 }),
    wide = run(8, { pose: -1, x: 1 }),
    fins = run(8, { pose: -1, x: 1 }, 2)
  expect(tuck.v).toBeCloseTo(115, 1)
  expect(wide.v).toBeCloseTo(50, 1)
  expect(wide.x).toBeGreaterThan(2 * tuck.x)
  expect(fins.v).toBeCloseTo(34, 1)
  expect(fins.x).toBeGreaterThan(wide.x)
})

test('a pass holds its entry side through a crossing and releases it after a miss', () => {
  const s = launch(4000)
  const p = s.parts[0]
  Object.assign(p, { x: -1, h: s.h - APPROACH + 1, z: s.z })
  tick(s, neutral)
  expect(p.passSide).toBe(-1)
  p.x = 1
  tick(s, neutral)
  expect(p.passSide).toBe(-1)
  p.h = s.h + APPROACH
  tick(s, neutral)
  expect(p.passSide).toBeUndefined()
  p.h = s.h + APPROACH - 1
  tick(s, neutral)
  expect(p.passSide).toBe(1)
})

test('a matched helmet seals the visor, even a glancing fast pass ricochets', () => {
  for (const vx of [0, 30]) {
    const s = launch(4000)
    Object.assign(s.parts[4], { x: 1, z: 0, h: s.h - 1, vx })
    tick(s, neutral)
    expect(visor(s)).toBe(!vx)
    expect(s.events[0].kind).toBe(vx ? 'bounce' : 'lock')
    if (vx) expect(s.parts[4].cooldown).toBeGreaterThan(1)
  }
})

test('port, starboard and paired jets have distinct authority', () => {
  expect(run(0.5, { left: true }, 0).vx).toBeLessThan(-28)
  expect(run(0.5, { right: true }, 1).vz).toBeGreaterThan(15)
  expect(run(0.5, { left: true, z: 1 }, 0, 1).vz).toBeGreaterThan(60)
})

test('jets cut out after three seconds unless powered by core', () => {
  const s = run(3, { right: true }, 1)
  expect(s.boost).toBe(1)
  tick(s, { ...neutral, right: true })
  expect(s.boost).toBe(0)
  expect(run(4, { right: true }, 1, 3).boost).toBe(1)
  expect(run(4, { burn: true }, 5).thrust).toBe(false)
})

test('counter-steering cancels single-engine roll, paired boots brake symmetrically', () => {
  expect(run(1, { burn: true }, 5).spin).toBeGreaterThan(2)
  expect(run(1, { burn: true }, 6).spin).toBeLessThan(-2)
  expect(run(1, { burn: true, x: -1 }, 5).spin).toBe(0)
  expect(run(1, { burn: true }, 5, 6).spin).toBe(0)
})

test('4g thrust minus gravity stops in 96 m, a tenth late hits the ocean', () => {
  const distance = stoppingDistance(75)
  expect(distance).toBeCloseTo(95.57, 1)
  for (const late of [0, 7.5]) {
    const s = run(0, {}, 3, 5, 6)
    s.h = distance - late
    for (let i = 0; i < 360; i++) tick(s, { ...neutral, burn: true })
    expect(s.status).toBe(late ? 'impact' : 'save')
    if (late) expect(s.v).toBeCloseTo(Math.sqrt(2 * 29.43 * late))
    else expect(s.h).toBeCloseTo(stoppingDistance(6))
  }
})

test('fixed steps reproduce the same trajectory and interpolate a recorded ghost', () => {
  function fly(fps: number) {
    const clock = new Clock(),
      s = launch(3000),
      samples: Sample[] = []
    record(s, samples)
    for (let i = 0; i < fps * 5; i++)
      clock.advance(1 / fps, () => {
        tick(s, { ...neutral, x: s.ticks < 80 ? -1 : 0 })
        record(s, samples)
      })
    return { s, samples }
  }
  const a = fly(30)
  expect(a).toEqual(fly(144))
  expect(a.s.ticks).toBe(600)
  expect(playback(a.samples, 0.05)?.[1]).toBeCloseTo(2996.25)
})

function aim(error: number) {
  return Math.abs(error) < 1.8 ? 0 : Math.sign(error)
}
function intercept(s: Flight): Input {
  const p = s.parts.find((p) => !p.locked)
  if (!p) return { ...neutral, burn: s.h < stoppingDistance(s.v, boots(s)) + 3 }
  const r = relative(s, p)
  return {
    ...neutral,
    x: aim(r.x - s.vx * 0.29),
    z: aim(r.z - s.vz * 0.29),
    pose: r.y > RANGE * 3 && s.v < 83 ? 1 : r.y < 10 && s.v > 76 ? -1 : 0,
  }
}
test.each(drops)('keyboard intercepts all seven and saves from %i m', (drop) => {
  const s = launch(drop)
  for (let i = 0; i < 120 * 90 && s.status === 'fall'; i++) {
    const input = intercept(s)
    for (let j = 0; j < 12; j++) tick(s, count(s) === 7 ? intercept(s) : input)
  }
  expect(count(s)).toBe(7)
  expect(s.status).toBe('save')
  expect(s.h).toBeLessThan(5)
})

test('uncorrected roll loses vertical thrust and misses a single-boot landing', () => {
  for (const x of [0, -1]) {
    const s = run(0, {}, 3, 5)
    s.h = stoppingDistance(s.v, 1) + 2
    for (let i = 0; i < 1200; i++) tick(s, { ...neutral, x, burn: true })
    expect(s.status).toBe(x ? 'save' : 'impact')
  }
})

test('a capture line needs physical reach, alignment and a safe closing velocity', () => {
  for (const [gap, angle, expected] of [
    [4, 0, 'clear'],
    [2.9, Math.PI / 2, 'bounce'],
    [2.9, 0, 'lock'],
  ] as const) {
    const s = launch(4000)
    const plate = s.parts[2]
    Object.assign(plate, { x: 0, z: 0, h: s.h - gap, tumble: angle })
    tick(s, neutral)
    expect(s.events[0]?.kind ?? 'clear').toBe(expected)
    expect(plate.locked).toBe(expected === 'lock')
    if (plate.locked) {
      expect(reel(plate, s.ticks)).toBe(0)
      const halfway = reel(plate, s.ticks + 15)
      expect(halfway).toBeGreaterThan(0)
      expect(halfway).toBeLessThan(1)
      expect(reel(plate, s.ticks + 40)).toBe(1)
    }
  }
})

test('a pilot can take power before steering and complete a timed assembly in a different order', () => {
  const s = launch(4000)
  for (const id of [3, 4, 6, 5, 1, 2, 0]) {
    const p = s.parts[id]
    Object.assign(p, { x: s.x, z: s.z, h: s.h - 2.65, v: s.v - 7 })
    tick(s, neutral)
    expect(p.locked).toBe(true)
    expect(s.assembly !== undefined).toBe(id === 0)
  }
  expect(s.assembly).toBe(7 * STEP)
})
