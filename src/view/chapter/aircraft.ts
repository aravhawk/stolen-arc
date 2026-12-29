import * as T from 'three'
import { type Flight, STEP } from '../../sim/flight'
import { droneStart, net } from '../../sim/chapter'
import { burstAt, overNet } from '../../sim/harbor'
import {
  amber,
  bar,
  batch,
  black,
  box,
  danger,
  disc,
  group,
  ink,
  iron,
  ivory,
  local,
  orange,
  plate,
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

function rotor(parent: T.Group, side: number) {
  const swivel = group(parent, side * 18.3, 2.93, 0)
  const shroud = group(swivel)
  disc(shroud, black, 0, 0, 0, 4.96, 3.91)
  disc(shroud, steel, 0, 0, 1.1, 4.72, 2.4)
  disc(shroud, ink, 0, 0, 2.11, 4.42, 1.05)
  rim(shroud, ivory, 0, 0, 2.56, 4.66, 0.31)
  rim(shroud, -amber, 0, 0, 2.63, 3.94, 0.081)
  const fan = group(swivel)
  for (let i = 0; i < 16; i++) {
    const u = (tau * i) / 16
    box(fan, i % 2 ? iron : steel, 2.51 * Math.cos(u), 2.51 * Math.sin(u), 2.86, 2.82, 0.5, 0.32).rotation.z =
      u + 0.42
    const a = u + 0.11
    box(shroud, orange, 4.636 * Math.cos(a), 4.636 * Math.sin(a), 2.84, 0.59, 0.48, 0.26).rotation.z = a
  }
  disc(shroud, iron, 0, 0, 3.05, 1.33, 0.84)
  disc(shroud, black, 0, 0, 3.57, 0.81, 0.62)
  disc(shroud, -white, 0, 0, 3.93, 0.41, 0.09)
  batch(shroud)
  batch(fan)
  return { swivel, fan }
}

function nacelle(parent: T.Group, side: number) {
  const pod = group(parent, side * 13, 0, 1)
  const shell = group(pod)
  box(shell, black, 0, 0, 0.25, 8.4, 8.38, 3.26)
  box(shell, steel, 0, 0, 1.45, 7.53, 7.57, 2.46)
  box(shell, orange, 0, 0, 2.31, 7.11, 7.14, 1.37)
  box(shell, -amber, 0, 0, 3.12, 5.92, 5.92, 0.53)
  disc(shell, ink, 0, 0, 3.41, 2.06, 0.57)
  disc(shell, -danger, 0, 0, 3.73, 1.44, 0.397)
  for (let j = 0; j < 2; j++) {
    const y = -2.56 + j * 5.12
    box(shell, black, 0, y, 3.48, 4.66, 0.32, 0.16)
    for (let i = 0; i < 3; i++) box(shell, iron, -1.14 + i * 1.14, y, 3.65, 0.5, 0.18, 0.17)
  }
  batch(shell)
  const shutters = sides.map((dir) => {
    const cover = group(pod, 0, dir * 4.13, 3.91)
    box(cover, iron, 0, -dir * 2.068, 0, 8.33, 4.086, 0.56)
    box(cover, black, 0, -dir * 2.54, 0.37, 7.46, 2.55, 0.37)
    for (let i = 0; i < 5; i++)
      box(cover, steel, -2.72 + 1.36 * i, -dir * 2.5, 0.68, 0.487, 2.1, 0.265).rotation.z = -0.235
    box(cover, ivory, 0, -dir * 0.661, 0.35, 7.96, 0.377, 0.282)
    batch(cover)
    return cover
  })
  const port = disc(pod, -danger, 0, 0, 4.75, 1.46, 0.22)
  const broken = group(pod)
  disc(broken, black, 0, 0, 0, 3.85, 3)
  disc(broken, ink, 0, 0, 1.5, 3.21, 0.3)
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6
    box(broken, i % 2 ? black : red, Math.cos(a) * 3, Math.sin(a) * 3, 2, 0.98, 2.9, 0.8).rotation.z = a + 0.4
  }
  batch(broken)
  return (open: number, gone: boolean, warning: boolean) => {
    broken.visible = gone
    shell.visible = !gone
    port.visible = warning && !gone
    shutters.forEach((door, i) => {
      door.visible = !gone
      door.rotation.x = -sides[i] * open * 2.1
    })
  }
}

export function testDrone(parent: T.Object3D, number: number) {
  const rig = group(parent)
  const body = group(rig)
  const shell = group(body)
  const fans = sides.map((d) => rotor(body, d))
  const guns = number === 31 ? sides.map((d) => nacelle(body, d)) : []
  for (const d of sides) {
    const wing = group(shell)
    wing.scale.x = d
    plate(
      wing,
      iron,
      [
        [1, -2.21],
        [5.6, -4.05],
        [19.1, -0.92],
        [16.41, 5.17],
        [3, 4.18],
      ],
      5.71,
      0.23,
    )
    plate(
      wing,
      ivory,
      [
        [2.6, 1.6],
        [7, 1.56],
        [14, 4.32],
        [4, 4.21],
      ],
      2.04,
      0.15,
    ).position.z = 2.04
    plate(
      wing,
      black,
      [
        [11, 3],
        [14.9, 10.7],
        [17.45, 11.21],
        [17, 4],
      ],
      2.56,
      0.19,
    ).position.z = -2.42
    plate(
      wing,
      orange,
      [
        [13.939, 8.67],
        [14.96, 10.56],
        [17.21, 11.12],
        [17.08, 9.13],
      ],
      2.62,
      0.13,
    ).position.z = -2.42
    bar(shell, steel, v3(d * 2, 5.32, 0), v3(d * 13, 3.61, 0), 1.39)
    box(shell, -white, d * 16.2, 10.78, -2.42, 1.73, 0.42, 2.94)
    box(shell, -amber, d * 7.6, 1.948, 3.32, 3.17, 0.29, 0.46)
    for (let i = 0; i < 5; i++)
      box(shell, black, d * (5.3 + 0.789 * i), -0.05, 3.11, 0.428, 1.78, 0.42).rotation.z = -0.31 * d
  }
  plate(
    shell,
    black,
    [
      [-5, 2.31],
      [-3.88, 4.09],
      [3.88, 4.09],
      [5, 2.31],
      [3.37, -3.33],
      [-3.37, -3.33],
    ],
    7.34,
    0.36,
  )
  plate(
    shell,
    ivory,
    [
      [-3.83, 3.54],
      [3.83, 3.54],
      [3.21, 1.11],
      [-3.21, 1.11],
    ],
    1,
    0.23,
  ).position.z = 3.46
  sign(shell, String(number), 0, 2.33, 4.25, 4.5, 2.79, '#171c1f')
  const eye = group(body, 0, -0.66, 3.34)
  sphere(eye, iron, 0, 0, 0, 4.96, 3.11, 4.08)
  disc(eye, ink, 0, 0, 1.97, 1.42, 1.18)
  disc(eye, -danger, 0, 0, 2.61, 0.61, 0.23)
  rim(eye, -amber, 0, 0, 2.67, 0.98, 0.07)
  const joint = group(body, 0, 8, 2)
  disc(joint, steel, 0, 0, 0, 3.16, 2.75)
  disc(joint, ink, 0, 0, 1.4, 2.31, 0.46)
  rim(joint, ivory, 0, 0, 1.71, 2.15, 0.38)
  bar(joint, steel, v3(-3, 0, 1.78), v3(3, 0, 1.78), 0.91)
  disc(joint, steel, 0, 0, 2.11, 1.17, 0.88)
  for (const d of sides) bar(joint, steel, v3(d * 1.71, -1.1, -1), v3(d * 7.47, -5.15, -2), 1.39)
  const motor = group(body, 0, -7, 1)
  for (const d of sides) bar(motor, black, v3(d * 4.71, 5.73, -1), v3(d * 2.39, 1.17, -1), 1.53)
  disc(motor, red, 0, 0, 0, 4.15, 4.9)
  disc(motor, ink, 0, 0, 2.25, 3.31, 0.58)
  disc(motor, -danger, 0, 0, 2.62, 2.89, 0.38)
  rim(motor, orange, 0, 0, 2.88, 3.63, 0.41)
  const cowl = group(motor)
  disc(cowl, black, 0, 0, 3.16, 4.28, 0.78)
  rim(cowl, steel, 0, 0, 3.54, 3.58, 0.25)
  for (let j = 0; j < 5; j++) box(cowl, iron, 0, j - 2, 3.77, 4.87, 0.42, 0.38)
  const salvage = group(body)
  if (number !== 31) {
    joint.visible = motor.visible = false
    box(salvage, iron, 0, -5, 0, 10, 4, 6)
    box(salvage, orange, 0, -5, 3.11, 10, 0.58, 0.4)
  }
  for (const g of [shell, joint, motor, cowl, salvage]) batch(g)
  return { rig, body, eye, guns, cowl, fans, motor, joint }
}

export function attackCraft(world: T.Group) {
  const drone = testDrone(world, 31)
  const projectiles = [0, 0.11, 0.22].map((delay) => {
    const tracer = group(world)
    sphere(tracer, -danger, 0, 0, 0, 1.53, 1.53, 8.44)
    sphere(tracer, -white, 0, 0, 0.4, 0.52, 0.52, 6.54)
    return { tracer, delay }
  })
  return (s: Flight) => {
    const c = s.chapter!,
      a = c.attack
    const time = s.ticks * STEP
    const age = a ? (s.ticks - a.at) * STEP : 0
    const down = c.recovered ? (s.ticks - c.recovered) * STEP : 0
    const p = a?.drone ?? droneStart
    drone.rig.position.copy(local(p, s))
    drone.rig.position.y -= Math.min(p.h - net.h - 3.5, 18 * down ** 2)
    const impact = Math.min(1.21, down)
    drone.rig.rotation.set(-0.24 * impact, 0, impact * 0.125)
    drone.body.rotation.z = (a?.bank ?? 0) * 0.174
    drone.eye.rotation.y = a
      ? -0.76 * (1 - smooth((s.ticks - s.lesson!.start) * STEP, 3.6, 5.19)) * Number(!a.passes)
      : -0.76
    drone.cowl.visible = !a || !overNet(a)
    drone.motor.visible = !down
    const firing = a?.mode === 'warning' || a?.mode === 'burst'
    const opening = a?.mode === 'exposed' ? smooth(age, 0, 0.127) : 0
    drone.guns[0](opening, !!a?.left, firing)
    drone.guns[1](opening, !!a?.right, firing)
    for (let i = 0; i < 2; i++) {
      const f = drone.fans[i]
      f.fan.rotation.z = (time - down + Math.min(down, 1.3)) * 10 * sides[i]
      f.swivel.rotation.y = (a?.velocity.x || 0) * 0.017
      f.swivel.rotation.x = 0.12 * Math.sin(time * 2 + i * 2)
    }
    for (const { tracer, delay } of projectiles) {
      const pos = a && burstAt(s, a, delay)
      tracer.visible = !!pos
      if (pos && a) {
        tracer.position.copy(local(pos, s))
        tracer.lookAt(local(a.lane, s))
      }
    }
  }
}
