import * as T from 'three'
import { soundSpeed } from '../sim/air'
import { expect, test } from 'vitest'
import { launch, trimJets } from '../sim/flight'
import { docking, launchEye } from './docking'
import { Pilot } from './pilot'
import { slipstream, wakeBudget } from './slipstream'

test('trim plumes follow the split bearings, oppose the commanded force and vanish before contact', () => {
  const scene = new T.Scene(),
    pilot = new Pilot()
  scene.add(pilot.root)
  const coupling = docking(scene, pilot)
  coupling.reset()
  const strands: T.Vector3[] = []
  const wake = slipstream(pilot, {
    segment(a) {
      strands.push(a.clone())
    },
  })
  const s = launch(4000)
  const piece = s.parts[0]
  for (const p of s.parts) p.locked = p !== piece
  const jets: T.Vector3[] = []
  function sample() {
    strands.length = jets.length = 0
    coupling.draw(s, false, () => {})
    wake(s, (_, axis) => jets.push(axis.clone()))
    expect(strands.length).toBeLessThanOrEqual(wakeBudget)
  }
  Object.assign(piece, { x: 0, h: s.h - 12, z: s.z, tumble: 1.2, angularRate: 0 })
  sample()
  expect(jets).toHaveLength(2)
  expect(jets[0].dot(jets[1])).toBeCloseTo(-1, 6)
  for (const j of [0, 1]) {
    const mouth = launchEye(pilot.parts[0], 0, j, new T.Vector3())
    expect(strands[(j * wakeBudget) / 2].distanceTo(mouth)).toBeLessThan(1e-8)
  }
  Object.assign(piece, { x: 3, z: s.z + 2, tumble: 0 })
  sample()
  // No lateral force remains to draw a parallel plume. Zero torque
  // must give zero jets even when the pilot is only three metres away.
  expect(trimJets(s, piece)).toEqual({ spin: 0 })
  expect(jets).toHaveLength(0)
  piece.angularRate = 0.8
  sample()
  expect(jets).toHaveLength(2)
  expect(jets[0].dot(jets[1])).toBeCloseTo(-1, 6)
  expect(jets[0].clone().add(jets[1]).length()).toBeLessThan(1e-8)

  piece.cooldown = 0.55
  sample()
  expect(jets).toHaveLength(0)
  expect(strands).toHaveLength(wakeBudget - 2)
  Object.assign(piece, { x: 0, h: s.h - 4, z: s.z, cooldown: 0, tumble: 0.4 })
  sample()
  expect(jets).toHaveLength(0)
  expect(strands).toHaveLength(0)
})

test('each shell sheds its own sonic wake while the catch stays visible', () => {
  const pilot = new Pilot()
  const s = launch(8500, { theatre: 1 })
  const p = s.parts[0]
  for (const part of s.parts) part.locked = part !== p
  p.cooldown = 1
  pilot.parts[p.id].position.set(0, -25, 0)
  const widths: number[] = []
  const wake = slipstream(pilot, {
    segment(_, __, width) {
      widths.push(width)
    },
  })
  function draw(mach: number) {
    p.v = soundSpeed(p.h) * mach
    wake(s, () => {})
    expect(widths).toHaveLength(wakeBudget - 2)
    return widths.splice(0)
  }
  const low = draw(0.73)
  const high = draw(1.25)
  const peak = draw(1)
  s.v = 72
  expect(draw(1)).toEqual(peak)
  for (const i of [0, peak.length / 2]) {
    expect(peak[i]).toBe(low[i])
    expect(peak[i + 3]).toBeGreaterThan(high[i + 3])
    expect(high[i + 3]).toBeGreaterThan(low[i + 3])
    expect(peak[i + 12]).toBe(low[i + 12])
  }
})
