import { test, expect } from 'vitest'
import * as T from 'three'
import { finding } from '../readout'
import { stage } from './stage'
import { droplets } from './droplets'
import { exhaust, exposure, projectJet, sprayScale, waterEntry, waterEye } from './splash'
import { waterHeight } from '../sim/swell'
import { STEP } from '../sim/flight'
import { budgets } from '../settings'

test('open water receives each lit nozzle at its actual bearing, independent of plume flicker', () => {
  const wash = exhaust()
  const [port, starboard] = wash.tracks.value
  const scene = new T.Scene()
  const update = waterEntry(scene, new T.DataTexture(), wash)
  const fountain = scene.children[0] as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
  const escape = stage('single-boot')!.s
  expect(escape.status).toBe('save')
  expect(escape.spin).toBeGreaterThan(2)
  const level = 1.6
  const tilt = 0.43
  for (const stretch of [0.71, 1, 1.24]) {
    const nozzle = new T.Matrix4()
      .makeRotationZ(tilt)
      .scale(new T.Vector3(1, stretch, 1))
      .setPosition(0.19, -1, 0.16)
    projectJet(port, nozzle, level, 0.83)
    expect(port.x).toBeCloseTo(0.19 + 0.6 * Math.tan(tilt), 9)
    expect(port.y).toBeCloseTo(0.16, 9)
    expect(port.w).toBeCloseTo(0.83 * Math.cos(tilt) ** 2, 9)
  }
  expect(starboard.w).toBe(0)
  update(escape, 0, 1, 46, level)
  expect(fountain.visible).toBe(true)
  expect(fountain.geometry.instanceCount).toBe(7800)
  expect(wash.entry.value.w).toBe(0)
  const u = fountain.material.uniforms
  expect(u.tracks.value).toBe(wash.tracks.value)
  expect(u.carry.value.x).toBe(escape.vx)
  expect(u.clock.value).toBe(46)
  expect(u.level.value).toBe(level)
  const jet = new T.Matrix4()
  projectJet(starboard, jet, 8, 1)
  expect(starboard.z).toBeGreaterThan(port.z)
  expect(starboard.w).toBeLessThan(port.w)
  expect(starboard.w).toBeGreaterThan(0)
  for (const [angle, alt] of [
    [0, -0.1],
    [0, 14],
    [Math.PI, 1],
    [1.57, 1],
  ]) {
    projectJet(starboard, jet.makeRotationX(angle), alt, 1)
    expect(starboard.w).toBe(0)
  }
  projectJet(port, undefined, level, 1)
  update(escape, 0, 1)
  expect(fountain.visible).toBe(false)
})

test('the cavity is driven by entry speed, turns downrange and clears on restart', () => {
  const scene = new T.Scene()
  const wash = exhaust()
  const update = waterEntry(scene, new T.DataTexture(), wash)
  const mesh = scene.children[0] as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
  const plunge = stage('splash')!.s
  const ditch = stage('ditch')!.s
  expect(ditch.status).toBe('impact')
  expect(ditch.mission?.reason).toBe('Water impact')
  expect(finding(ditch).primary).toEqual({
    label: 'Water entry',
    value: Math.hypot(ditch.v, ditch.vx, ditch.vz).toFixed(1),
    unit: 'm/s',
  })
  expect(sprayScale(ditch)).toBeLessThan(0.6 * sprayScale(plunge))
  expect(exposure(0.4)).toBeGreaterThan(exposure(0.05))
  expect(exposure(40)).toBeLessThan(0.415)
  expect(mesh.visible).toBe(false)
  update(ditch, exposure(0.35), budgets.Ultra.particles)
  expect(mesh.visible).toBe(true)
  const { carry, elapsed, impulse } = mesh.material.uniforms
  expect(elapsed.value).toBe(exposure(0.35))
  expect(impulse.value).toBe(sprayScale(ditch))
  expect(carry.value.angle()).toBeCloseTo(new T.Vector2(ditch.vx, -ditch.vz).angle(), 8)
  expect(carry.value.length()).toBeLessThanOrEqual(4.500001)
  expect(wash.entry.value.toArray()).toEqual([...carry.value.toArray(), impulse.value, elapsed.value])
  expect(mesh.geometry.instanceCount).toBe(mesh.geometry.getAttribute('seed').count)
  update(plunge, exposure(0.05), budgets.Balanced.particles)
  expect(mesh.geometry.instanceCount).toBe(
    Math.ceil(mesh.geometry.getAttribute('seed').count * budgets.Balanced.particles),
  )
  update(plunge, 0, budgets.Ultra.particles)
  expect(wash.entry.value.toArray()).toEqual([0, 0, 0, 0])
  expect(mesh.visible).toBe(false)
})

test('replays and lower tiers keep identical individual droplet paths', () => {
  const count = 5776
  const high = droplets(count, 79774)
  const low = droplets(Math.round(count * budgets.Balanced.particles), 79774)
  expect(high.getAttribute('seed').count).toBe(count)
  expect(low.getAttribute('seed').count).toBe(low.instanceCount)
  const prefix = high.getAttribute('seed').array.slice(0, low.instanceCount * 4)
  expect(low.getAttribute('seed').array).toEqual(prefix)
  expect(prefix.every((x) => x >= 0 && x < 1)).toBe(true)
  expect(droplets(1, 353).getAttribute('seed').getX(0)).not.toBe(prefix[0])
})

test('a crest in the carrier wake keeps the impact camera outboard and above the moving water', () => {
  const s = stage('wake-entry')!.s
  expect(s.mission?.reason).toBe('Water impact')
  expect(s.h).toBe(0)
  const t = s.ticks * STEP + s.phaseOffset + 0.3
  const tide = waterHeight(t, s.x, s.z)
  const eye = waterEye(new T.Vector3(), s, sprayScale(s))
  expect(eye.x).toBeGreaterThan(0)
  expect(tide + eye.y - waterHeight(t, s.x + eye.x, s.z - eye.z)).toBeGreaterThan(3.2)
  s.x = -s.x
  expect(waterEye(eye, s, sprayScale(s)).x).toBeLessThan(0)
  s.z = 250
  expect(waterEye(eye, s, sprayScale(s)).z).toBeLessThan(0)
})
