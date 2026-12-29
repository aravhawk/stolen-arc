import * as T from 'three'
import { expect, test } from 'vitest'
import { neutral, STEP } from '../sim/flight'
import { firstFlight } from '../sim/jump'
import { limitLook, lookLimit, reducedLimit } from '../sim/look'
import { missionTick, sortie, type Controls } from '../sim/mission'
import { student } from '../sim/__tests__/pilot'
import { flightCamera } from './flightCamera'

const screens = [[390, 844], [1440, 900], [3840, 2160]] as const
const degree = 180 / Math.PI
for (const reduced of [false, true]) {
  test.each(screens)('manual camera, ' + (reduced ? 'reduced' : 'standard') + ', %i × %i', (w, h) => {
    const camera = new T.PerspectiveCamera(60, w / h, 0.05, 6000)
    const rig = flightCamera(camera), before = new T.Quaternion()
    let maxRate = 0, maxRoll = 0
    const boundaries: string[] = []
    const limit = reduced ? reducedLimit : lookLimit
    const s = firstFlight()
    rig.update(s, 0, reduced)
    const measure = (i: Controls) => {
      limitLook(i, reduced)
      before.copy(camera.quaternion)
      const paused = s.lesson?.pause
      missionTick(s, i)
      s.events.length = 0
      if (s.mission) s.mission.cues.length = 0
      rig.update(s, STEP, reduced)
      const e = camera.matrixWorld.elements
      maxRoll = Math.max(maxRoll, Math.abs(Math.atan2(e[1], e[5])))
      if (paused) boundaries.push(paused)
      else maxRate = Math.max(maxRate, before.angleTo(camera.quaternion) / STEP)
    }
    let input: Controls = neutral
    let firstFlightTime = 0
    while (s.status === 'fall' && s.ticks < 450 / STEP) {
      if (s.ticks % 6 === 0) input = student(s)
      measure(input)
      if (s.lesson?.pause === 'lead') firstFlightTime = s.ticks * STEP
    }
    expect(s.status).toBe('save')
    expect(firstFlightTime).toBeGreaterThan(0)
    expect(firstFlightTime).toBeLessThan(135)
    expect(boundaries).toEqual(['burn', 'lead', 'land', 'testDrive'])
    expect(s.mission!.rescued).toBe(1)
    expect(s.lesson?.skill).toBe('sideBoost')
    expect(s.chapter?.upgraded).toBe(true)
    expect(maxRate).toBeGreaterThan(0)
    expect(maxRate).toBeLessThanOrEqual(limit + 1e-6)
    expect(maxRoll).toBeLessThan(1e-10)
    const controlled = maxRate * degree
    // Also exercise the rate limiter at the stops and through reversals.
    const stress = firstFlight()
    Object.assign(s, stress, { mission: undefined })
    const m = sortie(s, true)
    m.targets.length = 0
    m.pod = undefined
    rig.reset()
    rig.update(s, 0, reduced)
    measure({ ...neutral, yaw: 5 })
    for (let n = 0; n < 420; n++) {
      measure({ ...neutral, roll: 2.7, yaw: n < 155 ? 5 : -5, pitch: n < 114 ? -4 : 4, left: n < 2 })
    }
    expect(maxRate).toBeLessThanOrEqual(limit + 1e-6)
    expect(maxRate * degree).toBeCloseTo(limit * degree, 4)
    expect(maxRoll).toBeLessThan(1e-10)
    if (reduced) expect(camera.fov).toBe(w < h ? 74 : 61)
    console.log(JSON.stringify({ w, h, reduced, runDegPerSec: controlled,
      stressDegPerSec: maxRate * degree, rollDegrees: maxRoll * degree }))
  })
}
