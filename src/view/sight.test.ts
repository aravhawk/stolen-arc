import { weapons as replayWeapons } from '../legacy/encounter'
import { expect, test } from 'vitest'
import { directFire, lockTime, nextLock, salvoSpeed, spawn, weapons } from '../sim/encounter'
import { launch, STEP } from '../sim/flight'
import { sortie } from '../sim/mission'
import { delta, norm, offset } from '../sim/navigation'
import { markerLayout } from './markers'
import { flightFraction, identify, reserveSight, type Aim, type Keepout } from './sight'

test('rescue range and speed clear the sight, both side ticks and the lead line before drawing', () => {
  const overlay = markerLayout(706, 1528, [{ x: 348, y: 845, radius: 70 }])
  const sight = { x: 350, y: 770 }
  const blocked: Keepout[] = []
  const pod = { x: 343, y: 801 }
  // A portrait intercept previously placed the second line through the dot.
  const unsafe = overlay.rescue(pod.x, pod.y, 17)!
  expect(Math.abs(unsafe.y + 11 - sight.y)).toBeLessThan(5)
  reserveSight(blocked, sight)
  for (const x of [pod.x, sight.x - 90, sight.x + 90]) {
    const info = overlay.rescue(x, pod.y, 17, blocked)
    if (info) {
      expect(Math.abs(info.x - sight.x) > info.w + 25 || Math.abs(info.y - sight.y) > info.h + 11).toBe(true)
    } else {
      const y = overlay.intercept(150, blocked)!
      expect(Math.abs(y - sight.y)).toBeGreaterThan(25)
    }
  }
  const aim: Aim = { x: 224, y: 764, radius: 25, label: 'DRONE', color: 'white', locked: true,
    lead: { x: 385, y: 829 } }
  reserveSight(blocked, undefined, aim)
  for (let i = 0; i <= 10; i++) {
    const x = aim.x + (385 - aim.x) * i / 10
    const y = aim.y + (829 - aim.y) * i / 10
    expect(blocked.some((b) => Math.abs(x - b.x) + 7 <= b.w && Math.abs(y - b.y) + 7 <= b.h)).toBe(true)
  }
})

test.each([['v1 tape', replayWeapons], ['manual', weapons]] as const)('%s shows the beam envelope only while firing and resolves actual hits', (version, fire) => {
  for (const [x, z, pulse, beam] of [
    [0, 380, true, true],
    [0, 1050, false, true],
    [86, 300, false, true],
    [128, 300, false, false],
    [0, 1260, false, false],
  ] as const) {
    const s = launch(4000),
      m = sortie(s, true)
    m.targets.length = 0
    m.pod = undefined
    m.charge = 100
    const t = spawn(m, 'drone', offset(offset(s, m.axes.forward, z), m.axes.right, x), 100)
    expect(directFire(s, m)).toBe(pulse ? t : undefined)
    fire(s, m, { beam: true })
    expect(directFire(s, m)).toBe(beam ? t : undefined)
    if (version === 'v1 tape') expect(t.hp).toBe(beam ? t.max - s.run.suit.shred : t.max)
    else expect(t.hp).toBe(beam && x === 0 ? t.max - s.run.suit.shred : t.max)
    m.beam = 0
    expect(directFire(s, m)).toBe(pulse ? t : undefined)
  }
})

test('the turret identifier clears the shielded core, pilot silhouette and tapes or yields the space', () => {
  const t: Aim = { x: 640, y: 360, radius: 26, color: 'white', label: 'TURRET  85 m', locked: true }
  const markers = markerLayout(1280, 720, [{ x: 515, y: 356, radius: 90 }])
  const open = identify(t, 1280, 720, [], markers)!
  expect(open.side).toBe(1)
  expect(open.b).toBeLessThan(t.y)
  const core = { x: 730, y: 310, w: 55, h: 40 }
  const below = identify(t, 1280, 720, [core], markers)!
  expect(below.b).toBeGreaterThan(t.y + t.radius)
  expect(below.side).toBe(1)
  expect(identify(t, 1280, 720, [{ x: 640, y: 360, w: 210, h: 200 }], markers)).toBeUndefined()
  for (const w of [1110, 1280, 1920]) {
    const edge = identify({ ...t, x: w - 181 }, w, 720, [], markerLayout(w, 720, []))!
    expect(edge.side).toBe(-1)
    expect(edge.a).toBeLessThan(w - 174)
  }
})

test('portrait contact labels use the raised gauge row and the actual minimum letter size', () => {
  const w = 706,
    h = 1520
  const markers = markerLayout(w, h, [])
  const t: Aim = { x: w / 2, y: h * 0.263, radius: 26, color: 'white', label: 'TURBINE  251 m', locked: true }
  // At full size either side fits. At the phone minimum both would print
  // across a scale. Below the scale the long label can be drawn again.
  expect(identify(t, w, h, [], markers, 12)).toBeDefined()
  expect(identify(t, w, h, [], markers, 16)).toBeUndefined()
  expect(identify({ ...t, y: h / 2 }, w, h, [], markers, 16)).toMatchObject({ length: 134.4 })
})

test('the visor predicts each unique hardpoint, then closes on actual missile travel', () => {
  const s = launch(4000),
    m = sortie(s, true)
  const paints: number[] = []
  const ticks = Math.ceil(lockTime / STEP)
  for (let i = 0; i < s.run.suit.capacity; i++) {
    const next = nextLock(s, m)!
    expect(next).toBeDefined()
    expect(paints).not.toContain(next.id)
    paints.push(next.id)
    weapons(s, m, { paint: true })
    expect(m.locks).toEqual(paints)
    for (let j = 1; j < ticks; j++) weapons(s, m, { paint: true })
    expect(m.locks).toEqual(paints)
  }
  expect(nextLock(s, m)).toBeUndefined()
  weapons(s, m, {})
  expect(m.rounds.map((b) => b.target)).toEqual(paints)
  expect(nextLock(s, m)).toBeUndefined()
  const b = m.rounds[0],
    t = m.targets.find((t) => t.id === b.target)!
  const initial = flightFraction(b, t)
  expect(initial).toBeGreaterThan(0.9)
  expect(initial).toBeLessThan(1)
  for (let j = 0; j < 20; j++) weapons(s, m, {})
  const d = norm(delta(b, t))
  expect(flightFraction(b, t)).toBeCloseTo(d / (d + 21 * STEP * salvoSpeed), 9)
  expect(flightFraction(b, t)).toBeLessThan(initial)
  // A contact that turns away can open the chevrons without rewinding time.
  expect(flightFraction(b, { ...t, z: t.z + 2000 })).toBeGreaterThan(flightFraction(b, t))
  expect(flightFraction(b, { ...t, x: b.x, h: b.h, z: b.z })).toBe(0)
})
