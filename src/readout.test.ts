import { expect, test } from 'vitest'
import { parseProfile, settle, compareRun } from './progress'
import { powered, relative } from './sim/flight'
import { burnOffset, drillReport, finding, milestone, indicated, rejectionReason } from './readout'
import { instrumentsFor, summary } from './share'
import { stage, type Shot } from './view/stage'

test('a drill poster and copied result report the same ignition error and measured contact', () => {
  const s = stage('drill', 900)!.s
  const m = s.mission!
  const report = {
    ...settle(parseProfile(null), s),
    ...finding(s),
    title: 'Landing drill',
    drill: drillReport(s, m),
    timing: burnOffset(m.ignitionTicks),
  }
  expect(instrumentsFor(report)).toEqual({
    primary: { label: 'Flare height', value: m.flare!.toFixed(2), unit: 'm' },
    fields: [
      ['Ignition', m.ignitionHeight!.toFixed(1) + ' m'],
      ['Sink', m.touchdown!.toFixed(1) + ' m/s'],
      ['Drift', '0.0 m/s'],
      ['Offset', Math.hypot(s.x, s.z).toFixed(2) + ' m'],
    ],
  })
  const text = summary(report)
  expect(text.split('\n')).toEqual([
    'Stolen Arc',
    'Landing drill',
    'Deck secure',
    'Flare height ' + m.flare!.toFixed(2) + ' m',
    'Ignition 33 ms early',
    'Ignition ' + m.ignitionHeight!.toFixed(1) + ' m',
    'Sink ' + m.touchdown!.toFixed(1) + ' m/s',
    'Drift 0.0 m/s',
    'Offset ' + Math.hypot(s.x, s.z).toFixed(2) + ' m',
  ])
  expect(text).not.toMatch(/[\u00b7\u2022\u2219\u22c5]/u)
  expect(text).toContain('Ignition 33 ms early')
  expect(text).not.toMatch(/credits|pts|rank|rescued/i)
})

test('impact reports separate late ignition, early release, drift, radius and no input', () => {
  const s = stage('impact')!.s
  expect(finding(s)).toEqual({
    outcome: 'Hard touchdown',
    failed: true,
    primary: { label: 'At contact', value: '17.3', unit: 'm/s' },
    note: 'Limit 6 m/s. The last burn was 4.43 m late.',
  })
  s.mission!.ignitionGap = 3
  s.mission!.flare = 3
  expect(finding(s).note).toContain('Keep burning after the flare')
  s.mission!.ignitionGap = undefined
  expect(finding(s).note).toContain('No ignition')
  expect(finding(stage('drift')!.s)).toMatchObject({
    outcome: 'Excess drift',
    primary: { label: 'Sideways', value: '11.4', unit: 'm/s' },
  })
  expect(finding(stage('off-center')!.s)).toMatchObject({
    outcome: 'Outside landing zone',
    primary: { label: 'From center', unit: 'm' },
  })
})

test('the card and debrief promote the measured outcome and keep the peak combat grade separate', () => {
  function round(shot: Shot) {
    const s = stage(shot)!.s
    return {
      title: 'Flight',
      ...settle(parseProfile(null), s),
      ...finding(s),
      targets: 2,
      assembly: s.assembly,
    }
  }
  const success = round('debrief')
  expect(instrumentsFor(success)).toEqual({
    primary: { label: 'Flare height', value: '1.24', unit: 'm' },
    fields: [
      ['Score', '49,075'],
      ['Combat grade', 'SSS'],
      ['Rescued', 'All 2'],
      ['Suit-up', '23.85 s'],
    ],
  })
  const failed = round('impact')
  expect(summary(failed)).toContain('Hard touchdown  /  At contact 17.3 m/s')
  expect(summary(failed)).not.toContain('Lowest flare')
  const water = { ...round('splash'), parts: 3, time: 53.24 }
  expect(instrumentsFor(water).fields).toEqual([
    ['Score', '300'],
    ['Parts', '3 fitted'],
    ['Time aloft', '00:53.24'],
  ])
  const daily = stage('debrief')!.s
  daily.run.mode = 'daily'
  expect(finding(daily).primary).toBeUndefined()
  expect(instrumentsFor({ ...success, ...finding(daily) }).primary).toEqual({
    label: '',
    value: '49,075',
    unit: 'pts',
  })
})

test('a better height or seat time receives its own delta even with a weaker score', () => {
  const s = stage('debrief')!.s
  const first = compareRun(undefined, s, 42000, [])
  expect(milestone(undefined, first)).toBe('Personal best')
  s.mission!.flare = 0.93
  const lower = compareRun(first.record, s, 39000, [])
  expect(milestone(first.record, lower)).toBe('Flare −0.31 m')
  s.assembly = 22.25
  const faster = compareRun(lower.record, s, 39000, [])
  expect(milestone(lower.record, faster)).toBe('Suit-up −1.60 s')
  const high = compareRun(faster.record, s, 53000, [])
  expect(milestone(faster.record, high)).toBe('Best score +11,000')
})

test('an overspeed pass reports entry speed and withholds jet authority through the second probe', () => {
  const bounced = stage('overspeed', 225)!.s,
    p = bounced.parts[0]
  const hit = p.rejection!
  expect(hit.at).toBe(225)
  expect(hit.speed).toBeCloseTo(17.98, 2)
  expect(relative(bounced, p).speed).toBeGreaterThan(27)
  expect(rejectionReason(hit)).toBe('Δv 18.0 m/s    MAX 17')
  expect(stage('overspeed', 305)!.s.parts[0].rejection).toEqual(hit)
  const second = stage('overspeed', 397)!.s
  expect(second.parts[0].locked).toBe(true)
  expect(second.parts[0].rejection).toBeUndefined()
  expect(powered(second, 0)).toBe(false)
  expect(powered(stage('overspeed', 432)!.s, 0)).toBe(false)
  expect(powered(stage('overspeed', 433)!.s, 0)).toBe(true)
})

test('an overrun never rounds back to the stated limit on the visor or report', () => {
  expect(indicated(17, 17)).toBe('17.0')
  expect(indicated(17.03, 17)).toBe('17.03')
  expect(indicated(17.0001, 17)).toBe('>17')
  expect(rejectionReason({ at: 4, speed: 7, incidence: Math.PI / 4, closing: 6 })).toBe(
    'ANGLE 45.0°    MAX 36°',
  )
  expect(rejectionReason({ at: 9, speed: 9, incidence: 0.1, closing: -2.03 })).toBe(
    'OPENING 2.03 m/s    MAX 2',
  )
  const s = stage('impact')!.s
  s.mission!.touchdown = 6.003
  expect(finding(s).primary?.value).toBe('6.003')
  s.mission!.touchdown = 3
  s.vx = 6.02
  s.vz = 0
  expect(finding(s).primary?.value).toBe('6.02')
  expect(drillReport(s, s.mission!)).toContainEqual(['Drift', '6.02 m/s'])
})
