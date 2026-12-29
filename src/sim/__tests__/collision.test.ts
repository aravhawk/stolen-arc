import { Triangle, Vector3, type BufferGeometry } from 'three'
import { expect, test } from 'vitest'
import { structure } from '../../geometry/aircraft'
import { finding } from '../../readout'
import { rebound } from '../collision'
import { conflict, defense } from '../conflict'
import { directFire, wave } from '../encounter'
import { ramWindow } from '../ram'
import { launch, neutral, STEP, suitedMass } from '../flight'
import { shipFrame, slewGun } from '../gunship'
import { missionTick, sortie } from '../mission'
import { delta, dot, frame, norm, orient, point } from '../navigation'
import { FlightRecorder } from '../recorder'
import { contact, suitRadius } from '../shell'

function approach(x = 9) {
  const s = launch(4000)
  const m = sortie(s, true)
  m.targets = []
  m.pod = undefined
  wave(s, m, 3)
  s.x = x
  s.h += 3
  return { s, m }
}
const burn = { ...neutral, boost: true }

test('the visor predicts a boosted intercept before cruise, and the tape repeats its impact', () => {
  const { s, m } = approach()
  const recorder = new FlightRecorder()
  for (let i = 1; i <= 91; i++) {
    recorder.step(s, burn)
    if (i === 1 || i === 45 || i === 90) {
      const before = structuredClone(s)
      const forecast = conflict(s, m)!
      expect(s).toEqual(before)
      expect(forecast.kind).toBe('Collision')
      expect(Math.ceil(forecast.time / STEP) + i).toBe(91)
      expect(s.status).toBe('fall')
    }
    s.events.length = m.cues.length = 0
  }
  expect(s.status).toBe('impact')
  expect(m.airframeImpact?.speed).toBeCloseTo(364.02, 1)
  expect(finding(s)).toMatchObject({
    outcome: 'Midair collision',
    primary: { label: 'Impact speed', value: '364.0', unit: 'm/s' },
  })
  const tape = recorder.open()!
  expect(tape.seek(91)).toEqual(s)
  expect(tape.seek(89).status).toBe('fall')
  expect(tape.seek(91)).toEqual(s)
})

test('the shield rejects the same hit, a wing graze takes less energy, and an outside pass stays quiet', () => {
  for (const x of [9, 45, 75]) {
    const { s, m } = approach(x)
    let warnings = 0,
      cueCount = 0
    for (let i = 1; i <= 112; i++) {
      missionTick(s, { ...burn, shield: x === 9 && i === 71 })
      if (conflict(s, m)?.kind === 'Collision') warnings++
      cueCount += m.cues.filter((k) => k === 'redirect' || k === 'collision').length
      m.cues.length = 0
    }
    expect(s.status).toBe('fall')
    expect(m.armor).toBe(x === 45 ? 95 : 100)
    expect(cueCount).toBe(x === 75 ? 0 : 1)
    expect(warnings).toBe(x === 9 ? 90 : x === 45 ? 97 : 0)
    if (x === 9) {
      expect(m.airframeImpact).toMatchObject({ tick: 91, shielded: true })
      expect(m.deflections).toHaveLength(1)
    }
    if (x === 45) expect(m.airframeImpact!.speed).toBeLessThan(70)
  }
})

test('normal energy sets armor loss and a grazing rebound preserves tangential speed', () => {
  const { s, m } = approach()
  const start = point(1, 600, 0)
  Object.assign(s, { x: 1 + 30 * STEP, h: 600 - 12 * STEP, z: 100 * STEP, vx: 30, v: 12, vz: 100 })
  const hit = { time: 0.25, normal: point(0, 0, -1), speed: 100, target: m.targets[0] }
  const { at, remaining, loss } = rebound(s, start, hit, false)
  expect(at.z).toBeCloseTo(suitRadius + 25 * STEP, 10)
  expect(s.vz).toBeCloseTo(-18, 10)
  expect([s.vx, s.v]).toEqual([30, 12])
  expect(remaining).toBeCloseTo(0.75 * STEP, 10)
  expect(loss).toBe(Math.round((0.5 * suitedMass * (100 ** 2 - 18 ** 2)) / 72000))
  expect(rebound(s, start, { ...hit, speed: 13 }, false).loss).toBe(0)
})

// Independent Euclidean distance to the triangles used by the renderer.
function clearance(g: BufferGeometry, p: Vector3) {
  const tri = new Triangle(),
    nearest = new Vector3()
  const idx = g.index!.array,
    v = g.attributes.position
  let d = Infinity
  for (let j = 0; j < idx.length; j += 3) {
    tri.a.fromBufferAttribute(v, idx[j])
    tri.b.fromBufferAttribute(v, idx[j + 1])
    tri.c.fromBufferAttribute(v, idx[j + 2])
    d = Math.min(d, tri.closestPointToPoint(p, nearest).distanceToSquared(p))
  }
  return Math.sqrt(d)
}

test('fast sweeps touch the rendered nose, outboard panel, rotating fan and launcher at the shell radius', () => {
  for (const [kind, x, theta] of [
    ['core', 0, 0],
    ['core', 43, 0],
    ['turbine', 3.5, 0.12],
    ['turret', 0, 0],
  ] as const) {
    const fan = kind === 'turbine'
    const z = fan ? 9 : 64,
      travel = fan ? 10 : 128,
      turn = fan ? 0.15 : 0
    const hit = contact(kind, point(x, 0, z), point(x, 0, z - travel), theta, turn)!
    const p = new Vector3(x, 0, z - hit.time * travel)
    const { body, lamps, rotor } = structure(kind)
    const distance = Math.min(
      clearance(body, p),
      clearance(lamps, p),
      rotor
        ? clearance(rotor, p.clone().applyAxisAngle(new Vector3(0, 0, 1), -theta - turn * hit.time))
        : Infinity,
    )
    expect(distance).toBeCloseTo(suitRadius, 4)
    expect(norm(hit.normal)).toBeCloseTo(1, 8)
    expect(hit.closing).toBeGreaterThan(0)
  }
  expect(contact('core', point(68, 0, -64), point(68, 0, 64))).toBeUndefined()
})

test('front and back sweeps keep the first contact even when a later group is nearer', () => {
  const { body, lamps } = structure('core')
  for (const direction of [
    new Vector3(1, 0.142, 0.133),
    new Vector3(-1, -0.081, 0.012),
    new Vector3(0.06, 1, -0.09),
    new Vector3(0.16, -1, 0.09),
    new Vector3(-0.15, 0.11, 1),
    new Vector3(0.11, -0.12, -1),
  ]) {
    const start = direction.clone().multiplyScalar(64)
    const stop = start.clone().negate()
    const toPoint = (v: Vector3) => point(v.x, v.y, v.z)
    const hit = contact('core', toPoint(start), toPoint(stop))!
    const distance = (fraction: number) => {
      const p = start.clone().lerp(stop, fraction)
      return Math.min(clearance(body, p), clearance(lamps, p))
    }
    expect(hit.time).toBeLessThan(0.5)
    expect(distance(hit.time)).toBeCloseTo(suitRadius, 5)
    expect(distance(hit.time - 0.0002)).toBeGreaterThan(suitRadius)
    const half = contact('core', toPoint(start), point())!
    expect(half.time).toBeCloseTo(hit.time * 2, 9)
    expect(dot(half.normal, hit.normal)).toBeCloseTo(1, 9)
  }
})

test('a high speed ricochet in the port wing seam cannot end inside a second surface', () => {
  const { s, m } = approach()
  const hull = m.targets.find((t) => t.kind === 'core')!
  Object.assign(s, {
    x: -41.553934,
    h: hull.h + 7.513383,
    z: hull.z - 42,
    vx: -33.7052,
    v: 41.4515,
    vz: 426.536,
  })
  // A steep oblique approach between two diverging ribs.
  orient(m.axes, -0.015658, 0.029418, 0)
  for (let i = 0; i < 16; i++) missionTick(s, burn)
  expect(m.airframeImpact?.tick).toBe(16)
  const d = delta(hull, s),
    a = shipFrame(m)
  const local = new Vector3(dot(d, a.right), dot(d, a.up), -dot(d, a.forward))
  expect(clearance(structure('core').body, local)).toBeGreaterThanOrEqual(suitRadius - 1e-5)
})

test('launcher warning precedes alignment, yaw takes the short arc and stops inside the guard radius', () => {
  const axes = frame()
  const mount = { ...point(), aim: { yaw: Math.PI - 0.01, elevation: 0, aligned: true, clear: true } }
  const reverse = slewGun(axes, mount, point(-2, 0, -100), STEP)
  expect(reverse.yaw).toBeGreaterThan(mount.aim.yaw)
  expect(reverse.clear).toBe(true)
  expect(reverse.aligned).toBe(false)
  expect(reverse.yaw - mount.aim.yaw).toBeCloseTo(2.8 * STEP, 9)
  expect(slewGun(axes, mount, point(4, 0, 0), STEP)).toMatchObject({
    yaw: mount.aim.yaw,
    clear: false,
    aligned: false,
  })
})

test('a ballistic fragment warns for the intercept, then clears as soon as the flight paths separate', () => {
  const { s, m } = approach()
  m.targets = []
  const h = {
    ...point(s.x + 8, s.h + 5, s.z + 33),
    kind: 'debris' as const,
    age: 1.09,
    impact: 1.41,
    radius: 6.8,
    spent: false,
    velocity: point(-20, -13, -138),
  }
  m.hazards.push(h)
  s.vz = s.v = 0
  const threat = conflict(s, m)!
  expect(threat.kind).toBe('Wreckage')
  expect(threat.time).toBeCloseTo(0.20833, 3)
  s.vx = 150
  expect(conflict(s, m)).toBeUndefined()
})
test('a press on the first indicated tick covers contact, one tick early leaves the pilot exposed', () => {
  let first = Infinity
  const { s, m } = approach()
  for (let t = 1; t <= 90; t++) {
    missionTick(s, burn)
    const alert = conflict(s, m)!
    const action = defense(s, m, alert)
    if (action === 'shield') first = Math.min(t, first)
    expect(action).toBe(t < first ? 'wait' : 'shield')
  }
  expect(first).toBeGreaterThan(20)
  expect(first).toBeLessThan(60)
  for (const offset of [-1, 0, 1]) {
    const { s, m } = approach()
    for (let t = 0; t < 91; t++) {
      missionTick(s, { ...burn, shield: t === first + offset })
      if (t === 89) {
        const action = defense(s, m, conflict(s, m)!)
        expect(action).toBe(offset === -1 ? 'evade' : 'covered')
      }
    }
    expect(s.status).toBe(offset === -1 ? 'impact' : 'fall')
  }
})

test('the closing track stays tied to the drone the pilot can ram', () => {
  const s = launch(4000),
    m = sortie(s, true)
  for (let i = 0; i < 24; i++) missionTick(s, { ...burn, yaw: -0.5, pitch: 0.175 })
  const t = directFire(s, m)!
  expect(t.kind).toBe('drone')
  expect(ramWindow(s, t)).toBe(true)
  const alert = conflict(s, m)!
  expect(alert.kind).toBe('Collision')
  if (alert.kind !== 'Collision') throw new Error('No airframe return')
  expect(alert.target).toBe(t)
  const braced = structuredClone(s)
  const at = s.ticks + Math.ceil(alert.time / STEP)
  while (s.ticks < at && s.status === 'fall') missionTick(s, burn)
  expect(m.airframeImpact?.tick).toBe(at)
  expect(m.armor).toBeLessThan(100)
  missionTick(braced, { ...burn, ram: true })
  while (braced.ticks < at && !braced.mission!.strike && braced.status === 'fall')
    missionTick(braced, neutral)
  expect(braced.mission!.strike?.debris?.kind).toBe('drone')
  expect(braced.mission!.armor).toBe(100)
})
