import * as T from 'three'
import { expect, test } from 'vitest'
import { incident, recoil, witness, accidents } from './accident'
import { Pilot } from './pilot'
import { stage } from './stage'
import { exposure } from './splash'

test('impact cameras distinguish an unplanned collision, lost ship, breach and ditch without moving the pilot', () => {
  const flight = stage('carrier-loss')!.s
  const before = structuredClone(flight)
  const shot = witness(flight)
  expect(shot).toMatchObject({ x: 0, h: 14, z: 0, v: 0 })
  expect(flight).toEqual(before)
  expect(incident(shot)).toBe('hull')
  expect(incident(stage('ditch')!.s)).toBe('water')
  expect(incident(stage('collision')!.s)).toBe('strike')
  expect(incident(stage('impact')!.s)).toBe('strike')
  expect(incident(stage('patrol-loss')!.s)).toBe('breach')
  expect(incident(stage('debrief')!.s)).toBeUndefined()
})

test('the off hand reaches the ruptured shoulder without embedding the elbow in the cuirass', () => {
  const pilot = new Pilot()
  const tip = new T.Vector3(0, -0.183, 0)
  const target = new T.Vector3(-0.259, 0.251, 0.138)
  let clearance = Infinity,
    miss = 0
  for (let t = 0; t <= 180; t++) {
    const age = exposure(t / 120)
    pilot.pose(0.3, 0, 0, 0, age)
    recoil(pilot, age)
    const elbow = pilot.torso.worldToLocal(pilot.bones[0].getWorldPosition(new T.Vector3()))
    const wrist = pilot.torso.worldToLocal(pilot.wrists[0][1].getWorldPosition(new T.Vector3()))
    const finger = pilot.torso.worldToLocal(pilot.wrists[0][1].localToWorld(tip.clone()))
    for (let j = 0; j <= 12; j++) {
      const p = elbow.clone().lerp(wrist, j / 12)
      if (p.y > -0.32) clearance = Math.min(clearance, Math.hypot(p.x / 0.28, p.z / 0.228))
    }
    if (age > 0.34) miss = Math.max(miss, finger.distanceTo(target))
  }
  expect(clearance).toBeGreaterThan(1)
  expect(miss).toBeLessThan(0.003)
})

test('replay reuses the same fragment paths regardless of seek order and clears damage on retry', () => {
  const pilot = new Pilot()
  const scene = new T.Scene()
  const loss = stage('patrol-loss')!.s,
    deck = stage('carrier-loss')!.s
  const effect = accidents(scene, new T.DataTexture(), pilot)
  const flash = new T.PointLight()
  function sample(s: typeof loss, t: number) {
    const frame: number[] = []
    recoil(pilot, t)
    effect(witness(s), t, t + 3, flash, 1, (p, v, c, r, l) =>
      frame.push(...p.toArray(), ...v.toArray(), ...c.toArray(), r, l),
    )
    return frame
  }
  const a = sample(loss, 0.346)
  expect(a.length).toBeGreaterThan(1100)
  expect(a.every(Number.isFinite)).toBe(true)
  expect(sample(deck, 0.28)).not.toEqual(a)
  expect(sample(loss, 0.346)).toEqual(a)
  expect(scene.children[0].visible).toBe(true)
  expect(sample(stage('freefall')!.s, 0)).toEqual([])
  expect(scene.children[0].visible).toBe(false)
})
