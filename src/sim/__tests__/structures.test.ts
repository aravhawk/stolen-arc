import { DoubleSide, Mesh, MeshBasicMaterial, Quaternion, Matrix4, Raycaster, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { rigModel } from '../../geometry/oceanRig'
import { roofModel } from '../../geometry/rooftop'
import { finding } from '../../readout'
import { launch, neutral, releaseStation, STEP } from '../flight'
import { landingDrill, missionTick } from '../mission'
import { point, deck } from '../navigation'
import { suitRadius } from '../shell'
import { structureHit } from '../structures'

test.each([1, 2] as const)('site %i has a single deck skin and keeps its solid collision lid', (site) => {
  const roof = roofModel().parts
  const rig = rigModel().parts
  const material = new MeshBasicMaterial({ side: DoubleSide })
  const frame = new Mesh(site === 1 ? roof.platform : rig.lower.steel, material)
  const cap = new Mesh(site === 1 ? roof.cap : rig.cap, material)
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  for (const x of [-8, -3, 0, 4, 8])
    for (const z of [-8, -3, 0, 4, 8]) {
      ray.ray.origin.set(x, 1, z)
      const top = ray.intersectObject(frame)[0]
      expect(top.point.y).toBeLessThan(-1)
      expect(ray.intersectObject(cap)[0].point.y).toBeCloseTo(site === 1 ? -0.04 : -0.041, 6)
    }
  const s = launch(4000, { site })
  const { h } = deck(s.phaseOffset, site)
  Object.assign(s, point(0, h, 0), { ticks: 1 })
  expect(structureHit(s, point(0, h + 2, 0))).toBe(true)
  expect(s.h - h).toBeCloseTo(suitRadius - (site === 1 ? 0.04 : 0.041), 2)
})

test('the skybridge intercepts a fast pass through the gap, with air below and above it', () => {
  for (const h of [279, 282, 293]) {
    const s = launch(4000, { site: 1 })
    Object.assign(s, point(123, h, 454), { ticks: 1 })
    structureHit(s, point(123, h, 472))
    if (h === 282) {
      expect(s.status).toBe('impact')
      expect(s.z).toBeCloseTo(460 + 9.5 + suitRadius, 6)
      expect(s.obstacle?.normal.z).toBeCloseTo(-1, 6)
    } else expect(s.status).toBe('fall')
  }
})

test('a passing suit can catch either swinging block between ticks on a rolling rig', () => {
  const { hoist } = rigModel().parts
  for (const i of [0, 1])
    for (const ticks of [128, 512]) {
      const t = ticks * STEP,
        s = launch(4000, { site: 2 })
      const station = hoist.suspend(i, t, new Matrix4())
      const { h, dx, dz } = deck(t, 2)
      const block = new Vector3(0, -17, 0).applyMatrix4(station)
      block.applyQuaternion(
        new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(-dx, 1, dz).normalize()),
      )
      Object.assign(s, point(block.x + 3, h + block.y, -block.z), { ticks })
      structureHit(s, point(block.x - 3, s.h, s.z))
      expect(s.obstacle?.reason).toBe('Crane strike')
      expect(s.x).toBeLessThan(block.x - 1)
      expect(s.x).toBeGreaterThan(block.x - 1.5)
      expect(s.obstacle!.normal.x).toBeLessThan(-0.96)
    }
})

test.each([
  [1, -1, 0, 'Building strike'],
  [2, 0, 1, 'Rig strike'],
] as const)('a missed approach hits real structure at site %i before the sea', (site, x, z, reason) => {
  const s = launch(4000, { site })
  const mission = landingDrill(s)
  for (let j = 0; j < 900 && s.status === 'fall'; j++) missionTick(s, { ...neutral, x, z })
  expect(mission.touchdown).toBeUndefined()
  expect(s.status).toBe('impact')
  expect(s.h).toBeGreaterThan(site === 1 ? 110 : 45)
  expect(finding(s).outcome).toBe(reason)
  expect(mission.reason).toBe(reason)
})

test('an incomplete drop stays over open water clear of both approach corridors', () => {
  for (const site of [1, 2] as const) {
    const s = launch(4000, { site }, releaseStation(site))
    for (let j = 0; j < 9000 && s.status === 'fall'; j++) missionTick(s, neutral)
    expect(s.status).toBe('impact')
    expect(s.obstacle).toBeUndefined()
    expect(s.h).toBe(0)
  }
})
