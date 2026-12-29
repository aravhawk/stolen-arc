import { clearFraction } from '../visibility'
import { expect, test } from 'vitest'
import { launch, STEP } from '../flight'
import { enemies, sight, spawn, wave, weapons } from '../encounter'
import { sortie } from '../mission'
import { delta, dot, norm, orient, point } from '../navigation'
import { barrel, shipFrame, stations, train } from '../gunship'

test('an oblique pass banks the two engines and rotating turrets about their real mounting stations', () => {
  const s = launch(4000, { theatre: 3 }),
    m = sortie(s, true)
  m.targets = []
  orient(m.axes, 1.93, -0.31, 0.082)
  wave(s, m, 5)
  const core = m.targets.find((t) => t.kind === 'core')!
  const hardpoints = m.targets.filter((t) => t.side)
  expect(hardpoints).toHaveLength(4)
  let tilt = 0
  for (let i = 0; i < 380; i++) {
    m.elapsed += STEP
    enemies(s, m)
    const f = shipFrame(m)
    for (const t of hardpoints) {
      if (t.kind !== 'turbine' && t.kind !== 'turret') throw Error('unexpected hardpoint')
      const d = delta(core, t),
        mount = stations[t.kind]
      expect(dot(d, f.right)).toBeCloseTo(mount.x * t.side!, 8)
      expect(dot(d, f.up)).toBeCloseTo(mount.h, 8)
      expect(dot(d, f.forward)).toBeCloseTo(0, 8)
      expect(norm(t.velocity)).toBeLessThan(26)
      tilt = Math.max(tilt, Math.abs(d.h - mount.h))
    }
  }
  expect(tilt).toBeGreaterThan(4)
})

test('mirrored gunship locks survive round-off and target reordering, but yield to a real aim change', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  m.targets = []
  wave(s, m, 3)
  const turrets = m.targets.filter((t) => t.kind === 'turret')
  expect(turrets).toHaveLength(2)
  const [port, starboard] = turrets
  for (const yaw of [1e-14, -1e-14]) {
    m.axes.forward.x = yaw
    for (let pass = 0; pass < 2; pass++) {
      m.targets.reverse()
      expect(sight(s, m, 0.97)).toBe(port)
      expect(sight(s, m, 0.97, 1300, [port.id])).toBe(starboard)
    }
  }
  m.axes.forward.x = 0.000001
  expect(sight(s, m, 0.97)).toBe(starboard)
})

test('a trained launcher fires from its muzzle and cannot aim through its own wing', () => {
  const s = launch(4000),
    m = sortie(s, true)
  m.targets = []
  wave(s, m, 3)
  const turret = m.targets.find((t) => t.kind === 'turret')!
  turret.cooldown = 0
  enemies(s, m)
  const missile = m.targets.find((t) => t.kind === 'seeker')!
  const axes = shipFrame(m)
  const { muzzle } = train(axes, turret, s)
  expect(norm(delta(turret, missile.origin))).toBeCloseTo(barrel)
  expect(missile.origin).toEqual(muzzle)
  const high = train(axes, point(), point(1, 500, 1))
  expect(dot(axes.up, high.muzzle)).toBeLessThan(0.81)
})

test('a tumbling engine masks distant returns and shields them from the beam until it passes', () => {
  const s = launch(4000),
    m = sortie(s, true)
  m.targets = []
  m.pod = undefined
  const t = spawn(m, 'drone', point(0, s.h, 150), 100)
  const h = {
    ...point(0, s.h, 50),
    kind: 'debris' as const,
    velocity: point(),
    radius: 6.8,
    age: 0,
    impact: 1,
    spent: false,
  }
  m.hazards = [h]
  expect(clearFraction(s, t, m) * 150).toBeCloseTo(43.2)
  expect(sight(s, m, 0.97)).toBeUndefined()
  m.charge = 100
  weapons(s, m, { beam: true, paint: true })
  expect(m.locks).toHaveLength(0)
  expect(t.hp).toBe(t.max)
  expect(m.beamEnd!.z).toBeCloseTo(43.2)
  h.x = 7
  expect(sight(s, m, 0.97)).toBe(t)
  weapons(s, m, { paint: true })
  expect(m.locks).toEqual([t.id])
  expect(t.hp).toBeLessThan(t.max)
})

test('a hull masks targets beyond its bow without masking itself or the foreground', () => {
  const s = launch(4000),
    m = sortie(s, true)
  m.targets = []
  const ship = spawn(m, 'core', point(0, s.h, 81), 500)
  const t = spawn(m, 'drone', point(0, s.h, 160), 40)
  expect(clearFraction(s, ship, m)).toBe(1)
  expect(clearFraction(s, t, m) * t.z).toBeCloseTo(56.5)
  expect(clearFraction(s, point(0, s.h, 56), m)).toBe(1)
  m.bearing = Math.PI / 2
  expect(clearFraction(s, t, m) * t.z).toBeCloseTo(70.36)
  expect(clearFraction(s, point(50, s.h, 160), m)).toBe(1)
})

test('the wing masks a high pass and reacquisition gives the pilot a full warning', () => {
  const s = launch(4000),
    m = sortie(s, true)
  m.targets = []
  wave(s, m, 3)
  // Isolate the mounts from the independent drone warning clocks.
  m.targets = m.targets.filter((t) => t.kind !== 'drone')
  const turrets = m.targets.filter((t) => t.kind === 'turret')
  const height = s.h
  s.h += 300
  m.cues.length = 0
  for (const t of turrets) t.cooldown = 0.002
  for (let i = 0; i < 144; i++) enemies(s, m)
  expect(turrets.map((t) => t.cooldown)).toEqual([1, 1])
  expect(m.cues).not.toContain('alert')
  expect(m.targets.filter((t) => t.kind === 'seeker')).toHaveLength(0)
  s.h = height
  enemies(s, m)
  expect(m.cues.filter((t) => t === 'alert')).toHaveLength(2)
  for (let i = 1; i < 119; i++) enemies(s, m)
  expect(m.cues.filter((t) => t === 'alert')).toHaveLength(2)
  expect(m.targets.filter((t) => t.kind === 'seeker')).toHaveLength(0)
  enemies(s, m)
  enemies(s, m)
  expect(m.targets.filter((t) => t.kind === 'seeker')).toHaveLength(2)
})
