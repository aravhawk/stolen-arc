import * as T from 'three'
import { STEP, type Flight } from '../../sim/flight'
import { crewMember, poseCrew } from '../crew'
import { vaporTrail } from './interior'
import {
  amber,
  bar,
  batch,
  black,
  box,
  disc,
  group,
  iron,
  ivory,
  local,
  orange,
  plate,
  red,
  sides,
  sign,
  smooth,
  sphere,
  steel,
  tube,
  v3,
} from './hardware'

function releaseRack(scene: T.Group) {
  const rack = group(scene)
  const frame = group(rack)
  for (const d of sides) {
    box(frame, steel, d * 1.28, 0, 0, 0.118, 0.29, 5.71)
    box(frame, black, d * 1.28, 0.18, 0, 0.104, 0.054, 5.67)
    for (let j = 0; j < 11; j++) box(frame, orange, d * 1.35, 0, -2.5 + j * 0.5, 0.055, 0.25, 0.241)
  }
  const clasps: T.Group[] = []
  for (let i = 0; i < 7; i++) {
    const z = (i - 3) * 0.821
    box(frame, black, 0, 0, z, 2.49, 0.166, 0.671)
    box(frame, iron, 0, 0.094, z, 2.35, 0.092, 0.366)
    for (const side of sides) {
      box(frame, orange, side * 1.08, 0.17, z, 0.148, 0.082, 0.439)
      const clasp = group(rack, side * 1.08, 0.22, z)
      box(clasp, black, -0.49 * side, 0, 0, 0.98, 0.067, 0.142)
      box(clasp, goldLatch, -0.957 * side, 0, 0, 0.113, 0.088, 0.161)
      clasps.push(clasp)
    }
  }
  batch(frame)
  return (t: number, s: Flight) => {
    const fire = Math.max(0, t - 2.45)
    rack.position.set(3.3 - s.x + fire * 2.85, -18 - 3.5 * t - fire * fire * 2.2, -6 + s.z + 66 - fire * 1.61)
    rack.rotation.set(0.28 + 0.43 * t, 0.62 + 0.17 * t, 0.32 - 0.49 * t)
    for (let n = 0; n < clasps.length; n++) {
      const open = smooth(fire, Math.floor(n / 2) * 0.158, Math.floor(n / 2) * 0.158 + 0.32)
      clasps[n].rotation.z = (n % 2 === 0 ? 1 : -1) * open * 2.2
    }
  }
}
const goldLatch = 0xd8ac4c

function streamer(root: T.Group, id: number) {
  const layers = 23
  const attribute = new T.BufferAttribute(new Float32Array((layers + 1) * 6), 3).setUsage(T.DynamicDrawUsage)
  const colors = [],
    triangles = []
  for (let i = 0; i <= layers; i++) {
    const dye = new T.Color(i >= 18 && i % 3 === 1 ? ivory : i % 6 < 2 ? 0xe4b151 : 0xdf501c)
    colors.push(dye.r, dye.g, dye.b, dye.r, dye.g, dye.b)
    const j = i * 2
    if (i < layers) triangles.push(j, j + 1, j + 2, j + 2, j + 1, j + 3)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', attribute)
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(triangles)
  const ribbon = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }))
  ribbon.frustumCulled = false
  root.add(ribbon)
  return (s: Flight, t: number) => {
    const part = s.parts[id]
    const p = local(part, s)
    ribbon.visible = !part.locked && p.y < 15 && p.y > -325
    if (!ribbon.visible) return
    ribbon.position.copy(p)
    const size = 0.76 + smooth(-p.y, 4, 65) * 1.52
    for (let i = 0; i <= layers; i++) {
      const u = i / layers
      const phase = 6 * t + id * 2.84 - 8 * u
      const x = u * (Math.sin(phase) * 0.38 + Math.cos(t * 1.67 + id * 1.97) * 0.92)
      const y = u * (3.04 + 0.11 * Math.sin(phase))
      const z = u * (-1.96 + 0.32 * Math.cos(phase))
      const h = 0.118 * (0.76 + u * 0.5)
      const a = phase * 0.29 + u * 1.63
      const w = h * Math.cos(a),
        d = h * Math.sin(a)
      attribute.setXYZ(i * 2, size * (x - w), size * y, size * (z - d))
      attribute.setXYZ(i * 2 + 1, size * (x + w), size * y, size * (z + d))
    }
    attribute.needsUpdate = true
  }
}

function wreckage(parent: T.Group) {
  const wreck = group(parent)
  const foil = group(wreck)
  const outline = [
    [-2.8, -1.2],
    [-1.8, -2.01],
    [-0.51, -1.27],
    [0.31, -1.56],
    [8, 1.24],
    [8.4, 2.25],
    [-1.9, 2.66],
  ]
  plate(foil, ivory, outline, 0.23, 0.04).rotation.x = Math.PI / 2
  plate(
    foil,
    red,
    [
      [5.4, 0.32],
      [8, 1.24],
      [8.4, 2.25],
      [5.4, 2.36],
    ],
    0.26,
    0.05,
  ).rotation.x = Math.PI / 2
  for (let j = 0; j < 5; j++)
    bar(foil, iron, v3(-1.3 + j * 1.6, 0.17, -1.31 + j * 0.49), v3(-1.3 + j * 1.6, 0.17, 2.51), 0.041)
  sphere(foil, black, 3, -0.44, 0.41, 1.6, 1.71, 3.3)
  disc(foil, -amber, 3, -0.3, 1.83, 0.62, 0.46)
  batch(foil)
  const trail = group(wreck)
  const track = [
    v3(-44, -21, -22),
    v3(-21, -15, -8),
    v3(-8, -23, -16),
    v3(4, -16, -13),
    v3(-8, -6, -6),
    v3(5, 1, 2),
  ]
  const vapor = vaporTrail(trail, new T.CatmullRomCurve3(track))
  const meter = group(wreck)
  box(meter, iron, 0, 0, 0, 0.51, 0.33, 0.074)
  box(meter, black, 0, 0, 0.036, 0.461, 0.291, 0.035)
  sign(meter, 'ARC', 0, 0.018, 0.057, 0.36, 0.189, '#eac071')
  tube(meter, black, [v3(0, -0.16, 0), v3(0.51, -0.41, 0), v3(0.87, 0.12, -0.31)], 0.015)
  const embers = Array.from({ length: 22 }, (_, i) =>
    sphere(wreck, i % 3 ? -amber : iron, 0, 0, 0, 0.093, 0.5, 0.128),
  )
  return (s: Flight, t: number) => {
    wreck.position.set(-s.x, 0, s.z + 66)
    foil.position.set(4.82 + t * 2.11, -21 - 1.41 * t * t, -6.12 + t * 0.62)
    foil.rotation.set(0.62 * t - 0.33, 0.75 + t * 0.49, t * 0.81)
    trail.position.y = -48 + t * 45
    trail.visible = t < 1.6
    vapor(1, t * 1.21)
    meter.position.set(-0.91 - 2.8 * t, -2.4 - 2.5 * t - 0.52 * t * t, -1.71 + t * 1.46)
    meter.rotation.set(-1.24 + 1.72 * t, 0.84 * t, 0.42 - 3.81 * t)
    embers.forEach((e, i) => {
      const a = i * 2.4,
        r = 1.2 + (i % 7) * 0.41
      e.position.copy(foil.position)
      e.position.x += Math.cos(a) * r
      e.position.y += (i * 0.61 + t * 12) % 14
      e.position.z += Math.sin(a) * r
      e.rotation.set(t, i, t * 3)
    })
  }
}

export function fallSet(scene: T.Group) {
  const start = group(scene)
  const rack = releaseRack(start)
  const debris = wreckage(start)
  const pilot = crewMember()
  start.add(pilot)
  const ribbons = Array.from({ length: 7 }, (_, j) => streamer(scene, j))
  return (s: Flight) => {
    const t = s.ticks * STEP
    start.visible = t < 21
    if (start.visible) {
      rack(t, s)
      debris(s, t)
      pilot.visible = t < 4
      pilot.position.set(11 + t * 1.36 - s.x, -45 + t * 4 + Math.max(0, t - 1.62) ** 2 * 29, -12 + s.z + 66)
      poseCrew(pilot, t, Math.max(0, t - 0.62))
    }
    ribbons.forEach((ribbon) => ribbon(s, t))
  }
}
