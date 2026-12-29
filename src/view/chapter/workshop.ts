import * as T from 'three'
import { documentText } from '../../content/chapter'
import { onBench } from '../../content/training'
import { type Flight, STEP } from '../../sim/flight'
import { hitRadius } from '../../sim/encounter'
import { crewMember } from '../crew'
import { testDrone } from './aircraft'
import { anchor, room } from './interior'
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
  local,
  mint,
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
  tube,
  v3,
  white,
} from './hardware'

// The bearings and independent heel pivots remain on the same bench
// for both visits. The joint replaces the shared mechanical linkage.
function testStand(parent: T.Group, side: number) {
  const boot = group(parent, 0.945 * side, 0, 0)
  const body = group(boot)
  const shell = group(body)
  const outline = [
    [-0.43, 0.38],
    [-0.39, 1.17],
    [-0.26, 1.37],
    [0.29, 1.37],
    [0.435, 1.18],
    [0.466, 0.43],
    [0.321, -0.11],
    [-0.28, -0.11],
  ]
  plate(shell, red, outline, 0.69, 0.058)
  plate(
    shell,
    iron,
    [
      [-0.306, 1.286],
      [0.297, 1.286],
      [0.335, 1.196],
      [0.27, 0.45],
      [0.094, 0.292],
      [-0.114, 0.292],
      [-0.265, 0.462],
      [-0.342, 1.181],
    ],
    0.064,
    0.02,
  ).position.z = 0.386
  for (let j = 0; j < 7; j++) {
    const y = 0.6 + j * 0.069
    box(shell, black, 0, y, 0.426, 0.41 + j * 0.012, 0.05, 0.077)
    box(shell, steel, 0, y + 0.024, 0.461, 0.385 + j * 0.011, 0.007, 0.017)
  }
  for (const dir of sides) {
    box(shell, gold, 0.381 * dir, 0.855, 0.36, 0.048, 0.62, 0.071).rotation.z = -dir * 0.066
    const strut = group(shell, dir * 0.45, 0.49, 0)
    strut.rotation.z = -dir * 0.13
    cylinder(strut, steel, 0, 0, 0.06, 0.053, 0.83)
    cylinder(strut, black, 0, 0.21, 0.06, 0.073, 0.43)
    cylinder(strut, gold, 0, 0.024, 0.06, 0.081, 0.071)
  }
  const collar = group(body, 0, 1.4, 0)
  for (let j = 0; j < 3; j++)
    cylinder(collar, j === 1 ? gold : iron, 0, j * 0.052, 0, 0.424 - j * 0.018, 0.063)
  cylinder(collar, ink, 0, 0.147, 0, 0.329, 0.015)
  box(shell, -amber, 0, 0.47, 0.444, 0.121, 0.032, 0.022)
  const heel = group(boot, 0, 0.052, 0.02)
  const nozzle = group(heel, 0, -0.456, 0.244)
  for (const dir of sides) {
    disc(body, black, 0.41 * dir, 0.07, 0.295, 0.149, 0.19)
    disc(body, gold, 0.41 * dir, 0.07, 0.41, 0.113, 0.067)
    disc(body, steel, 0.41 * dir, 0.07, 0.45, 0.053, 0.04)
    box(heel, red, dir * 0.41, -0.345, 0.143, 0.128, 0.724, 0.577).rotation.x = -0.17
    box(heel, gold, dir * 0.411, -0.38, 0.443, 0.062, 0.358, 0.071).rotation.x = -0.17
  }
  disc(nozzle, black, 0, 0, 0, 0.421, 0.544)
  disc(nozzle, iron, 0, 0, 0.272, 0.381, 0.074)
  disc(nozzle, ink, 0, 0, 0.32, 0.343, 0.036)
  for (let j = 0; j < 20; j++) {
    const a = (tau * j) / 20
    const petal = box(
      nozzle,
      j % 2 === 0 ? steel : iron,
      0.282 * Math.sin(a),
      0.282 * Math.cos(a),
      0.35,
      0.048,
      0.14,
      0.085,
    )
    petal.rotation.z = -a - 0.4
  }
  rim(nozzle, gold, 0, 0, 0.385, 0.212, 0.024)
  rim(nozzle, -amber, 0, 0, 0.371, 0.172, 0.013)
  disc(nozzle, ink, 0, 0, 0.357, 0.147, 0.047)
  const thrust = group(heel, 0, -0.72, 0.69)
  bar(thrust, -mint, v3(), v3(0, -0.44, 0), 0.022)
  for (const d of sides) bar(thrust, -mint, v3(d * 0.088, -0.338, 0), v3(0, -0.44, 0), 0.022)
  for (const part of [nozzle, body, heel, collar, shell, thrust]) batch(part)
  return { boot, heel, thrust }
}

function fixtures(root: T.Group) {
  const table = group(root)
  box(table, black, 0, -0.99, 0.045, 6.4, 0.25, 3.2)
  for (let i = 0; i < 27; i++) box(table, iron, (i - 13) * 0.23, -0.85, 0, 0.214, 0.023, 3)
  for (const side of sides) {
    const x = side * 2.19
    box(table, iron, x, 0.16, -0.465, 0.25, 2.21, 0.34)
    box(table, ink, x, 0.16, -0.274, 0.127, 2.01, 0.08)
    box(table, steel, x, 0.16, -0.206, 0.043, 2.14, 0.071)
    box(table, orange, x, -0.02, -0.17, 0.28, 0.28, 0.135)
    box(table, -white, side * 1.79, -0.77, 1.14, 0.21, 0.026, 0.34)
    for (let i = 0; i < 12; i++)
      box(
        table,
        side > 0 ? orange : gold,
        side * (0.19 + i * 0.23),
        -0.99,
        1.67,
        0.112,
        0.143,
        0.033,
      ).rotation.z = 0.47
    tube(table, black, [v3(x, 0.72, -0.55), v3(side * 1.76, 1.52, -0.44), v3(side, 1.06, -0.45)], 0.055)
    tube(table, orange, [v3(x, 0.57, -0.55), v3(side * 1.66, 1.36, -0.46), v3(side, 0.82, -0.45)], 0.026)
  }
  batch(table)
  const clamp = group(root, -1.57, -0.122, 0.33)
  box(clamp, black, -0.46, 0, 0, 0.88, 0.196, 0.18)
  box(clamp, gold, -0.05, 0, 0, 0.193, 0.497, 0.205)
  disc(clamp, steel, -0.04, 0, 0.131, 0.077, 0.059)
  const joint = group(root)
  for (const side of sides) {
    box(joint, steel, side * 0.31, 0, 0, 0.425, 0.11, 0.145)
    disc(joint, iron, side * 0.279, 0, 0.105, 0.102, 0.111)
    disc(joint, gold, side * 0.279, 0, 0.17, 0.057, 0.037)
    rim(joint, steel, side * 0.279, 0, 0.183, 0.082, 0.018)
  }
  disc(joint, steel, 0, 0, 0, 0.274, 0.38)
  rim(joint, gold, 0, 0, 0.196, 0.218, 0.016)
  disc(joint, black, 0, 0, 0.205, 0.188, 0.051)
  sign(joint, '31', 0, 0, 0.239, 0.267, 0.19, '#ffca75')
  const pin = group(root, 0, 0.05, 0.437)
  box(pin, gold, 0, 0, 0, 1.13, 0.085, 0.09)
  for (const d of sides) disc(pin, steel, d * 0.529, 0, 0.049, 0.085, 0.06)
  const bent = group(root, 0, 0.046, 0.448)
  bar(bent, orange, v3(-0.49, 0, 0), v3(0.151, 0.026, 0.057), 0.061)
  bar(bent, orange, v3(0.151, 0.026, 0.057), v3(0.49, -0.171, 0), 0.061)
  for (const d of sides) disc(bent, steel, d * 0.499, d > 0 ? -0.166 : 0, 0.049, 0.071, 0.043)
  const drawer = group(root, 0, -0.68, 0.44)
  box(drawer, black, 0, 0, 0, 0.91, 0.208, 0.43)
  box(drawer, steel, 0, 0.027, 0.23, 0.411, 0.062, 0.043)
  box(drawer, gold, 0, 0.125, 0.081, 0.73, 0.079, 0.072)
  return { clamp, pin, joint, bent, drawer }
}

function bay(root: T.Group) {
  const frame = group(root)
  box(frame, ink, 0, -2.11, -80, 116, 0.32, 197)
  box(frame, iron, 0, 24, -200, 220, 70, 2)
  for (const d of sides) {
    for (let j = 0; j < 12; j++) {
      const z = 2 - j * 16
      const x = d * (j < 2 ? 9 : 46)
      box(frame, black, x, 4, z, 1, 21, 15.95)
      box(frame, steel, x - 0.62 * d, 3, z, 1, 12, 0.25)
      box(frame, -white, x - 0.8 * d, 1.61, z - 4, 0.16, 0.12, 6)
      box(frame, iron, x * 0.6, -1.948, z, 0.26, 0.037, 17)
      box(frame, orange, x * 0.65, -1.948, z, 0.089, 0.036, 17)
      box(frame, iron, 0, 13, z, 70, 0.52, 0.67)
      box(frame, -white, d * 7, 12.63, z, 9, 0.065, 0.42)
    }
    for (let i = 0; i < 11; i++) box(frame, iron, d * (3 + 0.46 * i), -0.63, -9, 0.37, 2.9, 0.65)
  }
  box(frame, iron, 0, 3.76, -9.42, 16, 2.42, 0.2)
  sign(frame, documentText.wall, 0, 3.26, -9.25, 4.13, 0.46, '#ece3cf')
  box(frame, black, 0, 6.46, -2.5, 19, 0.3, 16)
  for (const d of sides) {
    box(frame, steel, d * 4.5, 5.61, -5, 0.32, 1.48, 13)
    for (let j = 0; j < 5; j++) box(frame, -white, d * 2.45, 6.24, -j * 2.1, 3.1, 0.08, 0.22)
  }
  for (let j = 0; j < 9; j++) {
    const z = -11 - j * 20
    box(frame, iron, 0, -1.91, z, 56, 0.04, 0.095)
    box(frame, -amber, 0, -1.87, z, 1.81, 0.073, 0.089)
  }
  batch(frame)
  const doors = sides.map((side) => {
    const door = group(root)
    box(door, iron, 0, 0, 0, 8, 7, 0.26)
    for (let i = 0; i < 24; i++) box(door, black, 0, -3.45 + i * 0.29, 0.142, 8, 0.041, 0.084)
    box(door, -white, -side * 3.77, 0, 0.19, 0.043, 6, 0.06)
    batch(door)
    return door
  })
  return doors
}

export function practicePlate(parent: T.Object3D) {
  const plate = group(parent)
  disc(plate, iron, 0, 0, 0, 1.11, 0.18)
  disc(plate, ivory, 0, 0, 0.112, 1, 0.099)
  disc(plate, orange, 0, 0, 0.17, 0.73, 0.073)
  disc(plate, ink, 0, 0, 0.228, 0.38, 0.043)
  disc(plate, -amber, 0, 0, 0.254, 0.147, 0.043)
  for (const d of sides) box(plate, iron, d * 1.14, 0, 0, 0.2, 0.23, 0.17)
  batch(plate)
  return plate
}

// The transmitted still is a miniature relief behind a glass rim. Its
// flight number, the missile's two bends and the dock are physical props.
function photograph(parent: T.Group) {
  const slate = group(parent)
  box(slate, black, 0, 0, 0, 3.44, 1.93, 0.09)
  box(slate, 0x29445a, 0, 0, 0.053, 3.25, 1.78, 0.036)
  for (let i = 0; i < 15; i++)
    box(slate, iron, -1.48 + i * 0.214, -0.62, 0.086, 0.21, 0.18 + 0.19 * Math.cos(i * 3.67), 0.019)
  box(slate, iron, -0.66, -0.234, 0.105, 1.1, 0.189, 0.073)
  const dock = sign(slate, '12', -0.699, -0.224, 0.151, 0.31, 0.19)
  for (const d of sides) {
    box(slate, steel, d * 0.49, 0.19, 0.15, 0.72, 0.077, 0.031).rotation.z = d * 0.3
    disc(slate, ink, d * 0.72, 0.248, 0.174, 0.157, 0.071)
    rim(slate, gold, d * 0.72, 0.248, 0.211, 0.116, 0.019)
  }
  plate(
    slate,
    black,
    [
      [-0.331, 0.33],
      [-0.23, 0.043],
      [0.23, 0.043],
      [0.331, 0.33],
    ],
    0.05,
  ).position.z = 0.177
  const number = sign(slate, '31', 0, 0.189, 0.223, 0.351, 0.226, '#ffe6b2')
  tube(
    slate,
    ivory,
    [
      v3(0.24, 0.123, 0.247),
      v3(0.58, -0.128, 0.243),
      v3(1.13, -0.043, 0.225),
      v3(1.19, 0.412, 0.238),
      v3(1.55, 0.76, 0.246),
    ],
    0.019,
  )
  sphereLight(slate)
  batch(slate)
  return { slate, dock, number }
}

// Show the actual damaged airframe in a cradle, with the linkage still
// seated above the number. The same linkage then moves to the boot jig.
function cradle(parent: T.Group) {
  const lift = group(parent)
  const frame = group(lift)
  for (const d of sides) {
    const eye = v3(d * 1.83, 0.73, -0.21)
    bar(frame, gold, eye, v3(d * 2.3, 4.2, -0.4), 0.035)
    bar(frame, orange, eye, v3(d * 1.05, -0.61, 0.37), 0.068)
    bar(frame, orange, eye, v3(d * 1.05, -0.61, -0.54), 0.068)
    rim(frame, gold, eye.x, eye.y, eye.z, 0.079, 0.019)
    for (let i = 0; i <= 10; i++) {
      const u = i / 10
      const x = -1.35 + 2.7 * u
      const y = 0.51 * x * x
      bar(frame, gold, v3(x, -0.71 + y, -0.46), v3(x + d * 0.23, -0.72 + y, 0.47), 0.016)
      bar(frame, gold, v3(d * (1.01 + 0.47 * u), -0.623 + u * 0.83, 0.37),
        v3(d * (1.01 + 0.47 * u), -0.624 + u * 0.83, -0.54), 0.018)
    }
  }
  box(frame, orange, 0, -0.625, 0.37, 2.1, 0.08, 0.08)
  box(frame, orange, 0, -0.625, -0.54, 2.1, 0.08, 0.08)
  batch(frame)
  const salvage = testDrone(lift, 31)
  salvage.joint.visible = false
  salvage.rig.scale.setScalar(0.057)
  salvage.motor.rotation.z = 0.34
  salvage.rig.rotation.x = -0.09
  salvage.eye.visible = false
  return lift
}
function sphereLight(parent: T.Group) {
  disc(parent, -amber, 1.534, 0.743, 0.26, 0.037, 0.062)
}

// A fixed camera inside the boat's steel shelter. The range has already
// stopped and the launch button remains live throughout this transmission.
export function boatCamera() {
  const scene = room()
  const steelwork = group(scene)
  box(steelwork, iron, 0, -1.18, -2, 8, 0.15, 7)
  box(steelwork, black, 0, 1.23, -3, 8, 0.29, 7)
  box(steelwork, iron, 0, 0.14, -5.52, 7, 3, 0.56)
  box(steelwork, -white, 0, 1.038, -3, 1.83, 0.051, 0.194)
  for (const side of sides) {
    const x = side * 1.54
    box(steelwork, iron, x, 0.05, -3.28, 0.18, 2.8, 0.16)
    box(steelwork, steel, x, 0.77, -3.3, 0.286, 0.76, 0.23).rotation.z = side * -0.62
    box(steelwork, gold, x, -0.03, -3.19, 0.071, 1.68, 0.072)
    for (let i = 0; i < 10; i++)
      box(
        steelwork,
        i % 2 ? black : gold,
        side * (0.21 + i * 0.4),
        0.918,
        -2.8,
        0.36,
        0.211,
        0.114,
      ).rotation.z = side * 0.29
    for (let i = 0; i < 12; i++) box(steelwork, black, side * (0.12 + i * 0.19), -1.092, -2, 0.03, 0.034, 5)
    for (let i = 0; i < 5; i++) box(steelwork, steel, side * 0.93, -0.79 + i * 0.38, -5.18, 1.24, 0.045, 0.06)
    box(steelwork, black, side * 0.67, -0.93, -3.63, 1.16, 0.34, 0.84)
    box(steelwork, orange, side * 0.67, -0.71, -3.63, 1.16, 0.116, 0.84)
  }
  sign(steelwork, '06', 0, 0.47, -5.1, 1.39, 0.81, '#c7d9e2')
  batch(steelwork)
  const people = sides.map((d) => {
    const crew = crewMember()
    scene.add(crew)
    crew.children[1].visible = false
    crew.position.set(0.52 * d, -0.21, -3.63)
    const body = crew.children[0]
    body.rotation.set(0.37, -0.28 * d, 0.08 * d)
    for (let i = 0; i < 2; i++) {
      const arm = body.children[1 + i],
        thigh = body.children[3 + i]
      thigh.rotation.set(-1.79, 0, 0.21 * sides[i])
      thigh.children[0].rotation.x = 1.65
      arm.rotation.set(-0.55, 0, sides[i] * 0.63)
      arm.children[0].rotation.set(-2.31, 0.23, -0.16 * sides[i])
    }
    return body
  })
  const lamp = new T.PointLight(0xff8648, 6, 6)
  lamp.position.set(-0.74, 0.61, -1.9)
  scene.add(lamp)
  return (camera: T.PerspectiveCamera, source: T.Scene, t: number, reduced: boolean) => {
    scene.environment = source.environment
    camera.position.set(0, 0.14, camera.aspect < 0.75 ? 0.92 : -1.14)
    camera.quaternion.identity()
    camera.updateMatrixWorld()
    for (let i = 0; i < people.length; i++)
      people[i].children[0].rotation.set(0.15, 0.46 * sides[i] + Math.cos(t * 1.74 + i) * 0.23, 0.08)
    lamp.intensity = reduced ? 6 : 6 + 1.7 * Math.sin(t * 2.7)
    return scene
  }
}

function impacts(scene: T.Scene) {
  const rounds = Array.from({ length: 12 }, () => sphere(scene, -mint, 0, 0, 0, 0.19, 0.19, 4.27))
  const debris = Array.from({ length: 18 }, (_, i) =>
    box(scene, i % 3 ? ivory : orange, 0, 0, 0, 2.6, 1.77, 0.38),
  )
  return (s: Flight) => {
    const m = s.mission!
    for (let i = 0; i < rounds.length; i++) {
      const mesh = rounds[i],
        b = m.rounds[i]
      mesh.visible = !!b
      if (!b) continue
      mesh.position.copy(local(b, s))
      mesh.quaternion.setFromUnitVectors(v3(0, 0, -1), v3(b.direction.x, b.direction.h, -b.direction.z))
    }
    const hit = m.blasts.at(-1)
    for (let i = 0; i < debris.length; i++) {
      const part = debris[i]
      part.visible = !!hit && hit.age < 0.69
      if (!part.visible || !hit) continue
      const t = hit.age,
        a = i * 2.4
      part.position
        .copy(local(hit, s))
        .addScaledVector(v3(Math.sin(a), Math.cos(a), 0.31), 3 + t * (23 + 4 * (i % 5)))
      part.position.y -= t * t * 43
      part.rotation.set(a + t * 6.3, t * 8.21, a)
      part.scale.set(2.6, 1.77, 0.38).multiplyScalar(1 - smooth(t, 0.27, 0.67))
    }
  }
}

export function workshop() {
  const scene = room()
  scene.fog = new T.FogExp2(0x1d3041, 0.0058)
  const eye = group(scene)
  const table = group(eye)
  const stands = sides.map((d) => testStand(table, d))
  const fixture = fixtures(table)
  const doors = bay(eye)
  const target = practicePlate(scene)
  const showImpact = impacts(scene)
  const { slate: photo, dock, number } = photograph(eye)
  const lift = cradle(table)
  const radar = group(eye)
  box(radar, black, 0, 0, 0, 2.5, 2.01, 0.12)
  for (let i = 1; i <= 4; i++) rim(radar, i === 4 ? -mint : steel, 0, 0, 0.08, i * 0.214, 0.009)
  for (let i = 0; i < 6; i++)
    disc(radar, -amber, Math.sin(i * 2.4) * 0.58, Math.cos(i * 0.91) * 0.61, 0.1, 0.032, 0.023)
  const scan = box(radar, -mint, 0, 0, 0.13, 0.86, 0.014, 0.017)
  const lamp = new T.PointLight(0xffb96a, 2, 4.3)
  const workspace = new T.PointLight(0xbfe4ff, 36, 14)
  workspace.position.set(1, 2.81, -2.67)
  eye.add(workspace)
  table.add(lamp)
  let focus = v3()
  return (source: T.Scene, camera: T.PerspectiveCamera, s: Flight, seconds: number, reduced: boolean) => {
    const portrait = anchor(scene, eye, source, camera)
    const l = s.lesson!,
      m = s.mission!,
      c = s.chapter!
    const skill = l.skill
    const range = !onBench(skill)
    const after = !!c.returned
    const time = s.ticks * STEP
    const elapsed = (s.ticks - l.start) * STEP + seconds
    const deploy = !range ? 0 : skill === 'aim' && !reduced ? smooth(elapsed, 0, 0.55) : 1
    const start = c.actionAt ? (s.ticks - c.actionAt) * STEP + seconds : 0
    const travel = reduced ? 1 : smooth(start, 0, 0.4)
    const photoOpen = skill === 'inspect'
    const salvage = skill === 'takeJoint'
    const decision = after && !salvage && !range
    dock.visible = after && c.choice === 'recording'
    const tablet = after && c.choice === 'radar'
    const eyeDistance = 4.1 + portrait * 1.9
    const small = 1 - 0.12 * portrait
    const closed = onBench(skill)
    table.position.set(0, -0.409 - deploy * 3.3, -eyeDistance)
    table.scale.setScalar(small)
    table.rotation.x = 0.09
    table.visible = deploy < 1
    doors.forEach((door, i) => door.position.set(sides[i] * (4 + deploy * 9), -0.74, -8.64))
    const pinned = skill === 'testPair' || skill === 'inspect' || after
    const jammed = skill === 'removePin'
    const removed = skill === 'fitPin'
    const energized = l.pause === 'testDrive'
    const rise = reduced ? 1 : smooth(elapsed, 0, 0.62)
    lift.visible = salvage
    lift.position.set(0, -1.41 * (1 - rise), 0.89)
    fixture.pin.visible = !jammed && !removed && !c.upgraded && !salvage
    fixture.pin.scale.y = pinned ? 1.48 : 0.78
    fixture.pin.position.y = 0.05 + (skill === 'testPair' ? 1 - travel : 0)
    fixture.bent.visible = jammed
    fixture.drawer.position.z = 0.44 + (removed ? 0.478 * travel : 0)
    fixture.joint.visible = after
    fixture.joint.position.set(
      0,
      c.upgraded ? 0.048 : skill === 'fitJoint' ? 0.493 - 0.103 * travel : lift.position.y + 0.493,
      c.upgraded ? 0.471 : skill === 'fitJoint' ? 1.11 - 0.16 * travel : 1.11,
    )
    fixture.clamp.visible = after && !salvage
    fixture.clamp.position.x = skill === 'testDrive' ? -1.41 - 0.44 * (1 - travel) : -1.91
    for (let i = 0; i < 2; i++) {
      const b = stands[i]
      b.boot.visible = !salvage
      b.heel.rotation.z = jammed
        ? (i === 0 ? -0.41 : 0.061) * travel
        : skill === 'inspect'
          ? 0.39 * Math.sin(travel * Math.PI)
          : energized && i === 1
            ? 0.97 * travel
            : 0
      b.thrust.visible = after && (skill === 'clamp' || skill === 'testDrive')
    }
    const part =
      skill === 'testBoot' || skill === 'clamp'
        ? stands[0].heel
        : skill === 'testDrive'
          ? stands[1].heel
          : skill === 'removePin'
            ? fixture.bent
            : skill === 'fitPin'
              ? fixture.drawer
              : after
                ? fixture.joint
                : fixture.pin
    part.getWorldPosition(focus)
    lamp.position.copy(table.worldToLocal(focus.clone()))
    lamp.position.z += 0.75
    lamp.intensity = photoOpen ? 0.3 : reduced ? 2.5 : 2.3 + 0.87 * Math.sin(time * 4)
    photo.visible = photoOpen || (decision && !tablet) || (range && !portrait)
    radar.visible = decision && tablet
    const panel = tablet ? radar : photo
    panel.position.set(
      photoOpen ? 0 : -2.54,
      photoOpen ? 0.092 : 0.27,
      photoOpen ? -eyeDistance + 1.25 : -4.2,
    )
    panel.rotation.set(0, photoOpen ? 0.02 : 0.26, 0)
    panel.scale.setScalar(photoOpen ? 1 - 0.16 * portrait : 0.34)
    if (photoOpen) focus = number.getWorldPosition(focus)
    if (decision) {
      panel.position.set(-2.13 * (1 - portrait), 0.44 + 1.29 * portrait, -eyeDistance + 0.81)
      panel.rotation.y = 0.32 * (1 - portrait)
      panel.scale.setScalar(0.39)
    }
    scan.rotation.z = -time * 0.82
    scan.position.x = 0.431 * Math.cos(scan.rotation.z)
    scan.position.y = 0.431 * Math.sin(scan.rotation.z)
    const t = m.targets[0]
    showImpact(s)
    target.visible = !!t
    if (t) {
      target.position.copy(local(t, s))
      target.scale.setScalar(hitRadius(s, t))
    }
    return { scene, focus: closed && !l.pause ? focus : undefined }
  }
}
