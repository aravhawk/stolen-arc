import * as T from 'three'
import { test, expect } from 'vitest'
import { aboard } from '../sim/footprint'
import { flightDeck } from './carrier'
import { signalMast } from './mast'
import { deckSignals } from './signals'
import { watchStations } from './watch'
import { Yard } from './yard'
import { insets } from './insets'
import { nonSkid } from './nonskid'
import { sequence } from '../sim/campaign'

test('inset lamps, the landing aid and all warning beacons share one instanced field', () => {
  const signals = deckSignals()
  const y = new Yard(),
    windows = new Yard()
  watchStations(y, new Yard(), windows, signals.warning)
  signalMast(y, signals.warning)
  flightDeck(y, windows, signals)
  const mounts = new T.Group()
  const lamps = signals.mount(mounts)
  const { emitter, energy } = lamps.geometry.attributes
  expect(mounts.children).toHaveLength(1)
  expect(lamps.geometry.instanceCount).toBe(emitter.count)
  expect(energy.count).toBe(emitter.count)
  expect(lamps.material.uniforms.zone).toBe(signals.shared.zone)
  expect(lamps.material.uniforms.clock).toBe(signals.shared.clock)
  expect(lamps.material.uniforms.flash).toBe(signals.flash)
  const totals = [0, 0, 0, 0]
  const sites = new Set<string>()
  for (let i = 0; i < emitter.count; i++) {
    const x = emitter.getX(i),
      y = emitter.getY(i),
      aft = emitter.getZ(i)
    const group = energy.getW(i)
    totals[group]++
    sites.add([x, y, aft].join())
    if (group === 2) expect(Math.hypot(x, aft)).toBeCloseTo(1, 6)
    if (y < 2) expect(aboard({ x, aft })).toBe(true)
    expect(emitter.getW(i)).toBeGreaterThan(0)
  }
  expect(totals).toEqual([234, 37, 24, 26])
  expect(sites.size).toBe(emitter.count)
})

test('each light has a concentric fitting at every deck size, culled under the hull and at altitude', () => {
  const signals = deckSignals()
  const { emitter, energy } = signals.mount(new T.Group()).geometry.attributes
  const g = new T.Group()
  const update = insets(g, nonSkid(), signals.shared.zone)
  const frames = g.children[0] as T.InstancedMesh
  const position = new T.Vector3()
  const matrix = new T.Matrix4()
  const key = (x: number, z: number) => [Math.fround(x), Math.fround(z)].join()
  for (const radius of [4, 8, 9, 10]) {
    signals.shared.zone.value.x = radius
    const sites = new Set<string>()
    for (let i = 0; i < emitter.count; i++) {
      const r = energy.getW(i) === 2 ? Math.fround(radius - 0.047) : 1
      sites.add(key(emitter.getX(i) * r, emitter.getZ(i) * r))
    }
    expect(sites.size).toBe(148)
    for (let z = -240; z <= 80; z += 10) {
      update(new T.Vector3(0, 1, z))
      for (let i = 0; i < frames.count; i++) {
        frames.getMatrixAt(i, matrix)
        position.setFromMatrixPosition(matrix)
        sites.delete(key(position.x, position.z))
      }
    }
    expect(sites.size).toBe(0)
    for (const y of [-1, 29]) {
      update(new T.Vector3(0, y, 0))
      expect(frames.visible).toBe(false)
      expect(frames.count).toBe(0)
    }
  }
})

test('the wrapping deck normal includes gouged edges without changing the spray noise', () => {
  const map = nonSkid()
  const { width, height } = map.image
  const data = map.image.data!
  const random = sequence(414)
  const relief = (i: number) => data[i] * 0.42 - data[i + 3] * 0.95
  const slope = (a: number, b: number) => Math.round(127.5 + 0.36 * (relief(a) - relief(b)))
  let errors = 0,
    gouges = 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const index = (u: number, v: number) => (((v + height) % height) * width + ((u + width) % width)) * 4
      const i = index(x, y)
      if (
        data[i] !== Math.floor(random() * 256) ||
        data[i + 1] !== slope(index(x + 1, y), index(x - 1, y)) ||
        data[i + 2] !== slope(index(x, y + 1), index(x, y - 1))
      )
        errors++
      if (data[i + 3] > 0) gouges++
    }
  expect(errors).toBe(0)
  expect(gouges).toBeGreaterThan(width * height * 0.15)
  expect(gouges).toBeLessThan(width * height * 0.3)
  expect([map.wrapS, map.wrapT]).toEqual([T.RepeatWrapping, T.RepeatWrapping])
})
