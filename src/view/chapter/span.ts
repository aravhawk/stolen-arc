import type * as T from 'three'
import { bridgeZ, testPost, testSix } from '../../sim/chapter'
import { STEP, type Flight } from '../../sim/flight'
import { bridgePoint } from '../../sim/harbor'
import { testDrone } from './aircraft'
import {
  amber,
  bar,
  batch,
  black,
  box,
  cylinder,
  disc,
  gold,
  group,
  ink,
  iron,
  ivory,
  mint,
  orange,
  red,
  rim,
  sides,
  sign,
  smooth,
  sphere,
  steel,
  tau,
  v3,
  white,
} from './hardware'

function radar(parent: T.Group) {
  const tower = group(parent, 151, 0, -67)
  for (const d of sides) {
    bar(tower, iron, v3(d * 14, 0, 0), v3(d * 4, 105, 0), 2.61)
    for (let i = 0; i < 10; i++)
      bar(tower, i % 2 ? ivory : red, v3(d * (14 - i), i * 10, 0), v3(-d * (13 - i), i * 10 + 10, 0), 1.38)
  }
  box(tower, black, 0, 3, 0, 47, 12, 37)
  box(tower, steel, 0, 11, 0, 37, 7, 31)
  cylinder(tower, ivory, 0, 103, 0, 6, 12)
  cylinder(tower, iron, 0, 109, 0, 14, 3.5)
  batch(tower)
  const head = group(tower, 0, 113, 0)
  box(head, orange, 0, 5, 0, 37, 9, 3)
  box(head, ink, 0, 5, 1.8, 35, 7.4, 1)
  for (let i = 0; i < 26; i++) box(head, steel, i * 1.3 - 16, 5, 2.66, 0.34, 7, 0.74)
  for (const d of sides) box(head, -mint, 17.35 * d, 5, 2.69, 0.91, 7.26, 0.87)
  batch(head)
  return head
}
function structure(parent: T.Group) {
  const g = group(parent)
  const pier = group(g)
  const tunnel = group(g, -104, 0, -49)
  box(pier, iron, 0, 64, 0, 1170, 9, 32)
  box(pier, ivory, 0, 67.3, 16.4, 1170, 2.03, 1.63)
  for (let i = -36; i <= 36; i++) {
    const x = i * 16
    box(pier, -white, x, 70, 14, 2.62, 1.27, 1.27)
    box(pier, black, x, 62, 16.67, 0.866, 4.64, 1.17)
    if (i % 3 === 0) {
      box(pier, iron, x, 72, 10, 0.44, 7, 0.44)
      box(pier, -amber, x, 75.72, 9, 0.87, 0.48, 2.8)
    }
  }
  for (const d of sides) {
    const x = d * 211
    bar(pier, ivory, v3(x - 17, -2, 0), v3(x - 7, 184, 0), 11)
    bar(pier, ivory, v3(x + 17, -2, 0), v3(x + 7, 184, 0), 11)
    for (const y of [18, 61, 94, 142, 166]) box(pier, steel, x, y, 0, 31, 6, 11)
    box(pier, -amber, x, 185, 0, 22, 1.64, 8)
    for (let i = 1; i <= 15; i++)
      for (const dir of sides) {
        bar(pier, steel, v3(x + dir * 8, 180 - i * 2.21, 6), v3(x + dir * (12 + i * 12), 69, 13), 0.49)
      }
    for (let j = 0; j < 5; j++) {
      box(pier, iron, (270 + j * 72) * d, 29, 0, 13, 64, 23)
      box(pier, steel, (270 + j * 72) * d, 54, 0, 23, 13, 25)
    }
  }
  // Open concrete hood and unlit throat on the low route.
  box(tunnel, iron, 0, 18, -2, 81, 48, 51)
  box(tunnel, ink, 0, 13, 23.76, 46, 33, 2.03)
  disc(tunnel, ink, 0, 25, 23.41, 23, 3.6)
  rim(tunnel, ivory, 0, 25, 25, 24, 1.72, Math.PI)
  for (const d of sides) {
    bar(tunnel, steel, v3(d * 24, 0, 25), v3(d * 24, 25, 25), 3.41)
    for (let i = 0; i < 4; i++) box(tunnel, -amber, d * 22, 3 + 6 * i, 26.2, 0.94, 3.8, 1)
  }
  for (let i = 0; i < 9; i++) {
    const a = (i * Math.PI) / 8
    box(tunnel, -amber, Math.cos(a) * 21.71, 25 + Math.sin(a) * 21.61, 26, 1.51, 1.6, 1.24)
  }
  batch(tunnel)
  batch(pier)
}

export function spanSet(world: T.Group) {
  const bridge = group(world, 0, 0, -bridgeZ - 35)
  structure(bridge)
  const head = radar(bridge)
  const high = testDrone(world, 32),
    low = testDrone(world, 33)
  const strap = group(world)
  box(strap, orange, 0, 0, 0, 12, 11, 2.26)
  box(strap, -amber, 0, 0, 1.28, 9.41, 4.03, 0.54)
  for (const d of sides) box(strap, black, d * 5.4, 0, 1.88, 1.55, 12.42, 0.51)
  const recorder = group(world)
  box(recorder, orange, 0, 0, 0, 14, 8, 7)
  for (const d of sides) box(recorder, black, d * 4.4, 0, 0, 2.4, 8.42, 7.77)
  disc(recorder, iron, 0, 0, 4, 2.61, 2.61)
  disc(recorder, -mint, 0, 0, 5.62, 1.54, 0.54)
  const launcher = group(world)
  box(launcher, iron, 0, 0, 0, 26, 8.52, 7)
  disc(launcher, orange, 0, 0, 3.66, 7, 1.32)
  disc(launcher, -amber, 0, 0, 4.37, 5.36, 0.38)
  const rocket = group(world)
  sphere(rocket, ivory, 0, 0, 0, 20, 3.41, 3.41)
  box(rocket, red, 5.72, 0, 0, 1.72, 3.66, 3.62)
  for (const d of sides) box(rocket, black, -7, d * 2.2, 0, 4, 2.72, 0.65).rotation.z = 0.61 * d
  const exhaust = sphere(rocket, -amber, -12, 0, 0, 12, 3, 3)
  const flame = sphere(world, -amber, 151, 118, -bridgeZ - 102, 1, 1, 1)
  const shutter = group(world)
  for (let i = 0; i < 8; i++) box(shutter, i % 2 ? iron : black, 0, i * 1.77 - 6.17, 0, 16, 1.81, 1.21)
  batch(shutter)
  for (const d of [high, low]) d.rig.scale.setScalar(1.46)
  return (s: Flight) => {
    const c = s.chapter!,
      t = s.ticks * STEP
    const time = c.consequence ? (s.ticks - c.consequence) * STEP : 0
    const saved = c.choice
    const rec = saved === 'recording'
    const choice = s.mission?.returnAt
    const after = choice ? (s.ticks - choice) * STEP : 0
    const a = bridgePoint('radar', t).at,
      b = bridgePoint('recording', t).at
    const escape = rec ? 0 : smooth(time, 0, 2.3)
    const fallen = rec ? smooth(after, 0, 1.77) : 0
    for (const unit of [high, low]) {
      for (let i = 0; i < 2; i++) unit.fans[i].fan.rotation.z = t * 9 * sides[i]
    }
    high.rig.position.set(a.x, a.h + 14, -a.z)
    high.rig.rotation.z = -0.08 * Math.cos(t * 0.46)
    low.rig.position.set(b.x + (-104 - b.x) * escape, b.h + 15 - escape * 16, -b.z - escape * 55)
    low.rig.rotation.z = 0.08 * Math.cos(t * 0.46)
    strap.position.copy(low.rig.position)
    strap.position.y -= 15
    strap.visible = !rec
    recorder.position.set(
      strap.position.x,
      (strap.position.y - 10) * (1 - fallen) + fallen * 3.5,
      strap.position.z,
    )
    launcher.position.set(a.x, a.h, -a.z)
    launcher.rotation.z = (saved === 'radar' ? smooth(after, 0, 1.1) : 0) * -1.5
    if (saved === 'radar') launcher.position.y -= smooth(after, 0, 2.77) * 117
    rocket.position.copy(launcher.position)
    rocket.position.y -= 4
    rocket.visible = saved !== 'radar' || after < 0.15
    if (rec) {
      rocket.position.x += (151 - a.x) * smooth(time, 0, 0.64)
      rocket.position.z -= smooth(time, 0, 0.64) * 97
    }
    shutter.visible = !!saved
    shutter.position.copy(rec ? launcher.position : strap.position)
    shutter.position.z += 5.16
    exhaust.visible = rec && !!time
    const hit = rec && time > 0.58
    flame.visible = hit && time < 1.86
    if (flame.visible) flame.scale.setScalar(32 * Math.sin(((time - 0.58) * Math.PI) / 1.28))
    head.rotation.y = t * 0.61
    head.visible = !hit
    rocket.visible &&= !hit
  }
}

export function stripSet(world: T.Group) {
  const p = group(world, testPost.x, testPost.h, -testPost.z)
  box(p, black, 0, -2, 0, 19, 108, 12)
  for (let i = 0; i < 19; i++) box(p, i % 2 ? orange : ivory, 0, -49 + 5.18 * i, 6.43, 18, 4.66, 0.81)
  for (const d of sides) box(p, -amber, 10 * d, 0, 0, 0.83, 99, 12)
  batch(p)
  const six = group(world, testSix.x, testSix.h, -testSix.z)
  rim(six, -mint, 0, 0, 0, 86, 2.91)
  disc(six, black, 0, 0, -6, 86, 8)
  sign(six, '6', 0, 0, 1, 116, 173)
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10
    box(six, gold, 86 * Math.cos(a), 86 * Math.sin(a), 4, 11, 1.88, 1).rotation.z = a
  }
  for (const d of sides) {
    for (let j = 0; j < 38; j++) {
      const z = -j * 23
      box(six, black, 62 * d, -30, z + testSix.z, 1.4, 60, 1.4)
      box(six, -white, 62 * d, 0, z + testSix.z, 1.6, 1.3, 2.2)
    }
  }
  batch(six)
  return true
}
