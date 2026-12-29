import { expect, test } from 'vitest'
import { readGhost, shareGhost } from './ghostLink'
import { daily, loadout, stock, theatres, type Levels } from './sim/campaign'
import { G, launch, neutral, releaseZ, STEP, type Flight } from './sim/flight'
import { record, type Sample } from './sim/ghost'
import { landingDrill, sortie, type Controls } from './sim/mission'
import { FlightRecorder, shareSeconds } from './sim/recorder'

async function fly(s: Flight, levels: Levels, controls: (tick: number) => Controls) {
  // Exercise the eviction path even on a three-second landing.
  const log = new FlightRecorder(2)
  const start = structuredClone(s)
  const samples: Sample[] = []
  record(s, samples)
  while (s.status === 'fall' && s.ticks < 18000) {
    log.step(s, controls(s.ticks))
    record(s, samples)
    s.events.length = 0
    if (s.mission) s.mission.cues.length = 0
  }
  expect(log.open()!.first).toBeGreaterThan(0)
  const source = await shareGhost(log.log!, s, levels)
  const shared = await readGhost(source)
  expect(shared.levels).toEqual(levels)
  expect(shared.flight).toEqual(s)
  expect(shared.samples).toEqual(samples)
  const tape = shared.recorder.open()!
  expect(tape.first).toBe(0)
  expect(tape.seek(tape.last)).toEqual(s)
  expect(tape.seek(0)).toEqual(start)
  return source
}

test('a compact ghost reproduces safe and failed landing burns, including site, trim and exact final tick', async () => {
  const levels: Levels = [5, 4, 2, 1, 3]
  const steer = (x: number) => (Math.abs(x) < 1 ? 0 : -Math.sign(x))
  for (const [site, tick] of [
    [0, 235],
    [1, 235],
    [2, 235],
    [2, 270],
  ] as const) {
    const run = { site, suit: loadout(levels), formation: 0 }
    const s = launch(3000, run)
    landingDrill(s)
    const link = await fly(s, levels, (n) => ({
      ...neutral,
      x: steer(s.x + s.vx / 6),
      z: steer(s.z + s.vz / 6),
      burn: n >= tick,
    }))
    expect(s.status).toBe(tick === 235 ? 'save' : 'impact')
    expect(link).toMatch(/^#ghost=[\w-]{1,180}$/)
  }
})

test('a daily release carries its seed and formation independently of the recipient clock', async () => {
  const { seed, theatre } = daily(new Date('2026-12-28T23:59:58Z'))
  const run = { site: 0, mode: 'daily', seed, theatre } as const
  const s = launch(theatres[theatre].altitude, run, releaseZ)
  const link = await fly(s, stock(), () => ({ ...neutral, pose: 1 }))
  expect(link).toMatch(/^#ghost=[\w-]{1,240}$/)
})

test('continuous controls survive file transfer without rounding, including zeroes and every switch', async () => {
  const run = { site: 0, mode: 'endless', formation: 0 } as const
  const s = launch(4000, run)
  sortie(s, true)
  const source = await fly(s, stock(), (t) =>
    t < 400
      ? {
          ...neutral,
          x: Math.sin(t),
          pose: Math.cos(t),
          z: -Math.sin(t / 3),
          pitch: Math.cos(t / 7),
          yaw: Math.sin(t / 19),
          roll: Math.cos(t / 31),
          throttle: Math.sin(t / 13),
          lift: Math.cos(t / 49),
          left: t % 30 === 4,
          right: t % 60 === 1,
          burn: t < 20,
          fire: t > 200,
          paint: t < 120,
          beam: t % 75 === 0,
          ram: t === 210,
          shield: t === 317,
          boost: t > 320,
          assist: t < 44,
          track: t < 200,
        }
      : neutral,
  )
  expect(source).toBeInstanceOf(Blob)
})

test('reject malformed fragments, unbounded inputs and altered outcomes before accepting a replay', async () => {
  for (const source of [
    '#ghost=',
    '#ghost=aa%20',
    '#ghost=deadbeef',
    '#ghost=' + 'A'.repeat(8193),
    new Blob(),
  ]) {
    await expect(readGhost(source)).rejects.toThrow()
  }
  const s = launch(4000, { formation: 0 })
  landingDrill(s)
  const log = new FlightRecorder()
  while (s.status === 'fall') log.step(s, { ...neutral, x: 0.25 })
  const link = (await shareGhost(log.log!, s, stock())) as string
  await expect(readGhost(link, () => false)).rejects.toThrow()
  await expect(readGhost(link.slice(0, -5))).rejects.toThrow()
  const compressed = Uint8Array.from(atob(link.slice(7).replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  )
  const raw = await new Response(
    new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate')),
  ).arrayBuffer()
  for (const mutate of [
    (v: DataView) => v.setUint8(0, 2),
    (v: DataView) => v.setUint8(4, 25),
    (v: DataView) => v.setUint8(8, 0),
    (v: DataView) => v.setUint32(20, shareSeconds * 120 + 1),
    (v: DataView) => v.setUint32(24, 10000),
    (v: DataView) => v.setUint32(32, 0),
    (v: DataView) => v.setUint32(32, 0x80000000),
    (v: DataView) => v.setFloat64(36 + 2 * Math.ceil(s.ticks / 8), Number.NaN),
  ]) {
    const changed = raw.slice(0)
    mutate(new DataView(changed))
    const stream = new Blob([changed]).stream().pipeThrough(new CompressionStream('deflate'))
    await expect(readGhost(await new Response(stream).blob())).rejects.toThrow()
  }
})

test('bound both the compressed upload and its expanded size before simulation', async () => {
  const large = new Blob([new ArrayBuffer(8 * 1024 * 1024)])
  await expect(readGhost(large)).rejects.toThrow('Ghost file too large')
  const stream = large.stream().pipeThrough(new CompressionStream('deflate'))
  const small = await new Response(stream).blob()
  expect(small.size).toBeLessThan(10000)
  await expect(readGhost(small)).rejects.toThrow('Ghost file too large')
})

test('an overlong flight drops its share archive and keeps the local replay window', async () => {
  const log = new FlightRecorder()
  const s = launch(4000)
  // Leave room for the entire retention window even with no drag.
  s.h += s.v * shareSeconds + 0.5 * G * shareSeconds ** 2
  const limit = Math.round(shareSeconds / STEP)
  for (let i = 0; i < limit; i++) {
    log.step(s, neutral)
    s.events.length = 0
  }
  expect(log.log?.commands).toHaveLength(shareSeconds)
  await expect(shareGhost(log.log!, { ...s, status: 'impact', ticks: limit + 1 }, stock())).rejects.toThrow()
  log.step(s, neutral)
  expect(log.log).toBeUndefined()
  const replay = log.open()!
  expect(replay.first).toBe(limit - 179 * 120)
  expect(replay.seek(replay.last)).toEqual(s)
})
