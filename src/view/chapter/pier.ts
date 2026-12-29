import * as T from 'three'
import { buoy, hookOrigin, net, wallZ } from '../../sim/chapter'
import { type Flight, STEP } from '../../sim/flight'
import { crewMember } from '../crew'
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
  plate,
  red,
  rim,
  sides,
  sign,
  smooth,
  span,
  sphere,
  steel,
  tube,
  v3,
  white,
} from './hardware'

export function wharf(world: T.Group) {
  const fixed = group(world)
  const quay = group(fixed, 0, 0, -wallZ)
  // The pier wall flanks the channel, leaving the entire flight line clear.
  for (const side of sides) {
    const x = side * 235
    box(quay, iron, x, 4, 0, 304, 18, 32)
    box(quay, ivory, x, 12, 0, 303, 2.3, 34.6)
    box(quay, black, x, 6, 16.06, 301, 1.4, 0.22)
    for (let j = 0; j < 14; j++) {
      const at = side * (88 + j * 19)
      box(quay, black, at, 6, 16.94, 1.93, 14, 1.97)
      box(quay, orange, at, 13.98, 3, 3.6, 1.62, 18)
      box(quay, -white, at, 13.488, 17.36, 1.22, 0.69, 1.04)
      const h = 5 + ((j * 17) % 5) * 3
      box(quay, j % 3 ? iron : red, at, h * 0.5 + 13, -18, 18.5, h, 19)
    }
    box(quay, orange, side * 85, 22, 0, 5, 22, 5)
    for (let j = 0; j < 4; j++) box(quay, ivory, side * 85, 15 + j * 4, 0, 5.1, 1.82, 5.1)
    cylinder(quay, -amber, side * 85, 34, 0, 1.2, 2)
  }
  sign(quay, '06', -125, 8, 17.5, 26, 12)
  batch(quay)
  const pier = group(fixed, -113, 0, -hookOrigin.z - 13)
  box(pier, iron, 0, 3, -55, 92, 10, 218)
  box(pier, steel, 0, 8, -55, 94, 2, 219)
  for (let i = 0; i < 12; i++) {
    const z = 50 - 17 * i
    box(pier, black, 46, 4, z, 2.6, 9, 2)
    box(pier, i % 2 ? red : gold, -23, 12, z, 28, 7, 8)
    for (let k = 0; k < 7; k++) box(pier, steel, -35 + k * 3.6, 13, z + 4.2, 0.18, 5, 0.24)
    if (i % 4) box(pier, iron, -22, 19.2, z, 28, 7, 8)
  }
  const crane = group(pier, 25, 0, 0)
  for (const side of sides) {
    const z = side * 6
    for (const other of sides) bar(crane, orange, v3(other * 11, 9, z), v3(other * 4.26, 62, z), 2.65)
    for (let j = 0; j < 6; j++) {
      const y = 10 + 8.4 * j
      const dx = 10 - j
      bar(crane, red, v3(-dx, y, z), v3(dx - 1, y + 8.4, z), 1.11)
      bar(crane, red, v3(dx, y, z), v3(-dx + 1, y + 8.4, z), 1.11)
    }
    for (let j = 0; j < 19; j++) {
      const x = -21 + j * 6.7
      bar(crane, orange, v3(x, 62, z), v3(x + 6.7, 70, z), 0.92)
      bar(crane, orange, v3(x, 70, z), v3(x + 6.7, 62, z), 0.86)
    }
    for (const y of [62, 70]) box(crane, red, 42.5, y, z, 132, 1.65, 1.62)
    for (const x of [-21, 48, 103]) bar(crane, black, v3(0.5, 92, z), v3(x, 70, z), 0.38)
    bar(crane, orange, v3(-4, 70, z), v3(0, 93, z), 1.8)
    bar(crane, orange, v3(4, 70, z), v3(0, 93, z), 1.8)
    box(crane, -amber, 0, 93, z, 1.65, 1.3, 1.66)
    box(crane, -white, 102, 61, z, 2.6, 1.12, 2.21)
  }
  box(crane, steel, 12, 56, 0, 11, 12, 11)
  box(crane, ink, 12, 57, 0, 11.3, 6, 11.3)
  box(crane, black, -20, 61, 0, 14, 18, 15)
  sign(crane, '6', -19, 61, 7.75, 11, 14)
  batch(crane)
  batch(pier)
  const float = group(fixed, buoy.x, buoy.h, -buoy.z)
  cylinder(float, gold, 0, 0, 0, 3.81, 4.24)
  cylinder(float, orange, 0, 0.21, 0, 4.01, 0.71)
  cylinder(float, steel, 0, 2.17, 0, 2.46, 0.65)
  for (const x of sides) bar(float, gold, v3(x * 1.57, 2, 0), v3(x * 0.55, 7.5, 0), 0.51)
  cylinder(float, -amber, 0, 8.31, 0, 1.14, 2.13)
  for (const d of sides)
    for (let j = 0; j < 7; j++)
      box(float, -ivory, d * (2.7 + j * 2.9), -1.03, 2 + j * 3.2, 0.34, 0.14, 4.3).rotation.y = d * 0.76
  batch(float)
  return (s: Flight) => {
    const t = s.ticks * STEP
    float.position.y = buoy.h + 0.41 * Math.cos(t * 1.31)
    float.rotation.z = 0.073 * Math.cos(t * 2.65)
  }
}

function workboat(world: T.Group) {
  const ship = group(world, -47, 0, -net.z - 24)
  const skin = group(ship)
  plate(
    skin,
    0x30424c,
    [
      [-10, 6.4],
      [-7, -2.8],
      [7, -2.8],
      [10, 6.4],
    ],
    61,
    0.32,
  )
  for (let i = 0; i < 2; i++) {
    const d = sides[i]
    box(skin, orange, d * 9.8, 5, 0, 0.98, 1.34, 61)
    for (let j = 0; j < 18; j++) {
      const z = 29 - j * 3.44
      bar(skin, steel, v3(d * 9, 6.4, z), v3(d * 9, 8.2, z), 0.161)
      if (!(j % 2)) box(skin, -white, d * 9, 8.21, z, 0.43, 0.39, 0.43)
    }
    box(skin, steel, d * 9, 8.2, 0.12, 0.19, 0.19, 60)
  }
  box(skin, ivory, 0, 11.2, 11, 13, 10, 17)
  box(skin, ink, 0, 14.4, 11.3, 13.36, 2.72, 17.19)
  box(skin, iron, 0, 16.53, 11, 14, 1.42, 19)
  for (let j = 0; j < 6; j++) box(skin, steel, -6.1 + j * 2.44, 14, 20, 0.311, 4.12, 0.33)
  for (const side of sides) box(skin, -amber, side * 5.29, 12, 19.68, 1.29, 0.42, 0.43)
  sign(skin, '06', 0, 9.76, 19.65, 5.68, 4.41)
  box(skin, iron, 0, 19.63, 11, 0.52, 7, 0.54)
  box(skin, ivory, 0, 22.75, 11, 5.5, 0.71, 1.45)
  // Sheltered deck crew and the A-frame carrying the winch.
  box(skin, iron, 0, 10, -4, 14, 0.48, 8.8)
  for (const d of sides) {
    box(skin, iron, d * 6, 8, -4, 1, 4.4, 8.8)
    sphere(skin, gold, d * 2.2, 8.44, -2, 0.66, 0.61, 0.73)
    box(skin, red, d * 2.2, 7.76, -2, 0.61, 1.11, 0.41)
    bar(skin, orange, v3(d * 4, 7, -18), v3(45, 46, -30 + d * 1.21), 0.99)
    bar(skin, black, v3(d * 6, 7, -8), v3(45, 46, -30 + d * 1.21), 0.186)
  }
  bar(skin, orange, v3(44, 46, -30), v3(50, 46, -30), 1.5)
  box(skin, steel, 0, 8, -18, 8, 3, 6)
  disc(skin, iron, 0, 10, -18, 2.47, 7)
  disc(skin, orange, 0, 10, -14.47, 1.82, 0.22)
  batch(skin)
  const web = group(world, net.x, net.h, -net.z)
  rim(web, gold, 0, 0, 0, net.radius, 0.45).rotation.x = Math.PI * 0.5
  for (let i = -12; i <= 12; i++) {
    const x = i * 2.05,
      r = Math.sqrt(net.radius ** 2 - x * x)
    for (const d of sides) {
      bar(web, steel, v3(x, -1.5, 0), v3(x, 0, d * r), 0.148)
      bar(web, steel, v3(0, -1.5, x), v3(d * r, 0, x), 0.148)
    }
  }
  for (let i = 0; i < 28; i++) {
    const a = (i * Math.PI) / 14
    sphere(web, -mint, Math.cos(a) * net.radius, 0.24, Math.sin(a) * net.radius, 0.84, 0.84, 0.84)
  }
  batch(web)
  const shadow = cylinder(world, ink, 0, net.h + 0.16, -net.z, 7.52, 0.021)
  return (s: Flight) => {
    const t = s.ticks * STEP
    const a = s.chapter?.attack
    ship.rotation.z = 0.017 * Math.cos(t * 1.56)
    ship.position.y = 0.17 * Math.sin(t * 0.84)
    web.visible = a?.mode === 'disarmed' || a?.mode === 'caught'
    if (web.visible)
      web.scale.setScalar(a?.mode === 'caught' ? 1 : 0.1 + 0.9 * smooth((s.ticks - a!.at) * STEP, 0, 0.95))
    shadow.visible = a?.mode === 'disarmed'
    if (a) {
      shadow.position.set(a.drone.x, net.h + 0.16, -a.drone.z)
      shadow.scale.x = 16.47
      shadow.scale.z = 8.5
    }
  }
}

export function pilotRescue(world: T.Group) {
  const update = workboat(world)
  const frame = group(world)
  const seat = group(frame)
  const pilot = crewMember()
  seat.add(pilot)
  const hoop = group(seat, 0, 0, 0.43)
  // The loop centre (not the pilot's head) is the actual intercept.
  pilot.position.set(0, -1.461, 0.018)
  const [body, canopy] = pilot.children
  canopy.visible = false
  body.rotation.x = -0.06
  for (let i = 0; i < 2; i++) {
    const arm = body.children[i + 1],
      leg = body.children[i + 3]
    // Seat the hips on the cushion, with knees over its edge and one
    // forearm folded across each strap of the five-point harness.
    arm.rotation.set(-0.48, -0.1 * sides[i], 0.36 * sides[i])
    arm.children[0].rotation.set(-1.81, 0, -0.61 * sides[i])
    leg.rotation.set(-1.44, 0, 0.19 * sides[i])
    leg.children[0].rotation.set(1.37, 0, 0)
  }
  box(seat, iron, 0, -1.57, -0.349, 0.92, 1.68, 0.226)
  box(seat, black, 0, -1.88, 0.011, 0.96, 0.174, 0.86)
  for (const d of sides) {
    bar(seat, black, v3(d * 0.41, -1.31, -0.21), v3(d * 0.216, -0.19, 0.37), 0.052)
    bar(seat, orange, v3(d * 0.199, -1.04, 0.211), v3(-d * 0.18, -1.61, 0.336), 0.044)
  }
  rim(hoop, gold, 0, 0, 0, 0.441, 0.067)
  rim(hoop, -amber, 0, 0, 0.038, 0.401, 0.021)
  const tabs = sides.map((d) => box(hoop, -amber, d * 0.554, 0, 0.035, 0.264, 0.077, 0.102))
  const hook = group(frame)
  rim(hook, gold, 0, 0, 0, 0.322, 0.076, 4.86, 1.24)
  rim(hook, -amber, 0, 0, 0.062, 0.319, 0.022, 4.8, 1.26)
  box(hook, orange, -0.078, 0.545, 0, 0.154, 0.46, 0.17)
  disc(hook, iron, -0.067, 0.699, 0.024, 0.128, 0.218)
  const latch = bar(hook, -mint, v3(0.371, -0.002, 0.024), v3(0.103, 0.335, 0.024), 0.056)
  const cable = cylinder(frame, steel, 0, 0, 0, 0.034, 1)
  const shock = cylinder(frame, orange, 0, 0, 0, 0.061, 1)
  const top = v3(-2, 46, -hookOrigin.z)
  const lines = sides.map(() => cylinder(frame, black, 0, 0, 0, 0.022, 1))
  const chute = group(frame, 7, 61, -hookOrigin.z - 6.45)
  for (let i = 0; i < 8; i++)
    sphere(
      chute,
      i % 2 ? ivory : orange,
      -3 + i * 0.84,
      -0.66 + 0.46 * Math.sin(i * 1.04),
      0,
      1.33,
      2.6,
      0.91,
    )
  const guide = group(frame)
  for (const side of sides)
    tube(guide, -mint, [v3(0, 0), v3(-0.26, side * 0.17), v3(-0.361, side * 0.24)], 0.029)
  let descent = 0
  return (s: Flight, glove?: T.Vector3) => {
    update(s)
    const m = s.mission!,
      c = s.chapter!
    const rig = m.cable,
      t = s.ticks * STEP
    frame.visible = !c.rescued || (s.ticks - c.rescued) * STEP < 12
    if (!frame.visible) return
    descent = c.rescued ? smooth((s.ticks - c.rescued) * STEP, 0, 8) : 0
    const x = m.pod?.x ?? hookOrigin.x + 13
    seat.position.set(x - descent * 46, hookOrigin.h - descent * 17.1, -hookOrigin.z)
    body.children[0].rotation.set(0.08 + 0.047 * Math.sin(t * 2.1), -0.18, 0.016 * Math.cos(t * 3.1))
    chute.position.x = 7 + (c.rescued ? descent * 14 : 0)
    chute.position.y = 61 - descent * 12
    chute.rotation.z = descent * 0.93
    for (let i = 0; i < 2; i++) {
      const d = sides[i]
      lines[i].visible = !c.rescued
      span(
        lines[i],
        v3(seat.position.x + d * 0.34, seat.position.y - 0.96, seat.position.z),
        v3(7 + d * 2, 60, -hookOrigin.z - 6),
      )
    }
    if (rig?.state === 'held' && glove) {
      hook.position.set(s.x + glove.x + 0.076, s.h + glove.y - 0.326, -s.z + glove.z)
    } else if (rig?.state === 'clipped' || c.rescued) {
      hook.position.copy(seat.position)
      hook.position.z += 0.56
    } else {
      const p = rig?.hook ?? hookOrigin
      hook.position.set(p.x, p.h, -p.z)
    }
    latch.visible = !!c.rescued || rig?.state === 'clipped'
    for (const tab of tabs)
      tab.material = latch.visible
        ? latch.material
        : hook.children[1] instanceof T.Mesh
          ? hook.children[1].material
          : tab.material
    const end = hook.position.clone()
    end.y += 0.64
    span(cable, top, end)
    span(shock, end, end.clone().lerp(top, 0.059))
    guide.visible = rig?.state === 'clipped'
    if (rig) {
      const side = rig.releaseSide ?? -1
      guide.position.copy(hook.position)
      guide.position.x += side * 2.4
      guide.rotation.y = side < 0 ? Math.PI : 0
      guide.scale.setScalar(2.3)
    }
  }
}
