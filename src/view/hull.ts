import { plan } from '../sim/footprint'
export { plan } from '../sim/footprint'
import { transom } from './stern'
import { catwalk, rafts } from './catwalk'
import { hullNumber } from './bridge'
import * as T from 'three'
import { type Plan, type Vec, Yard } from './yard'

const plate = 0x515e63,
  hull = 0x414d56,
  steel = 0x697370,
  dark = 0x182327,
  rubber = 0x11181b,
  primer = 0x632f28

// Longitudinal station at the design waterline. Half-beam is a cubic
// Hermite between the stem, shoulders of the hull and the transom.
const lines = [
  [0, 0.18, 0.537],
  [13, 6.995, 0.487],
  [29, 13, 0.237],
  [56, 17.357, 0.107],
  [85, 20, 0.063],
  [118, 21.799, 0.038],
  [157, 23, 0.0075],
  [223, 23.268, 0],
  [270, 23, -0.036],
  [288, 20.971, -0.236],
  [299, 17, -0.586],
]
function beam(s: number) {
  let i = 1
  while (i < lines.length - 1 && s > lines[i][0]) i++
  const [a, w, u] = lines[i - 1],
    [b, r, v] = lines[i]
  const d = b - a,
    t = (s - a) / d
  return (1 - t) * (1 - t) * ((1 + 2 * t) * w + d * t * u) + t * t * ((3 - 2 * t) * r + d * (t - 1) * v)
}

// The bow flares above the boot stripe. Below it the shoulders pull
// in towards a full round bilge, while the stem rakes back into the keel.
export function plateAt(side: number, s: number, h: number, offset = 0): Vec {
  const up = (h + 14) / 12
  const low = Math.max(0, -up)
  const bow = 1 - T.MathUtils.smoothstep(s, 8, 103)
  const stern = T.MathUtils.smoothstep(s, 236, 299)
  const z = s - 240 - (4.12 * bow - 1.84 * stern) * up + low ** 2 * (7.91 * bow - 9.42 * stern)
  const flare = Math.max(0, up) ** 1.52
  const radius = beam(s) * (1 - 0.14 * low - 0.61 * low ** 4 + 0.064 * up + 0.038 * bow * flare)
  return [side * (radius + offset), h, z]
}
function keel(frame: Yard) {
  const heights = [
    -25.98, -25.25, -24.6, -23, -20, -17, -14.49, -13.15, -12.48, -11.9, -9.6, -7.3, -5.2, -3.98,
  ]
  const colors = heights
    .slice(0, -1)
    .map((h) => (h < -14.49 ? primer : h < -12.48 ? rubber : h === -12.48 ? 0x6d7572 : hull))
  const stations = Array.from({ length: 121 }, (_, i) => (i * 299) / 120)
  for (const side of [-1, 1]) {
    const order = side > 0 ? [...stations].reverse() : stations
    frame.skin(
      heights.map((h) => order.map((s) => plateAt(side, s, h))),
      colors,
    )
  }
  for (const s of [0, 299]) {
    const side = s === 0 ? 1 : -1
    frame.skin(
      heights.map((h) => [plateAt(side, s, h), plateAt(-side, s, h)]),
      colors,
    )
  }
  for (let i = 1; i < stations.length; i++) {
    const foot = (side: number, k: number) => plateAt(side, stations[k], heights[0])
    frame.facet(primer, foot(-1, i - 1), foot(1, i - 1), foot(1, i), foot(-1, i))
  }
}
function lip(frame: Yard, lights: Yard) {
  const skirt: Plan = plan.map(([x, z]) => [x * 0.907, z * 0.994])
  catwalk(frame, lights, plan, skirt)
  const start = frame.indexCount
  frame.section(dark, -4.09, -0.82, skirt, plan, false)
  frame.section(steel, -0.82, -0.07, plan, plan, false)
  frame.section(rubber, -0.07, -0.002, plan, plan, false)
  const floor = (i: number): Vec => [skirt[i][0], -4.09, skirt[i][1]]
  for (const [a, b, c] of T.ShapeUtils.triangulateShape(
    skirt.map(([x, z]) => new T.Vector2(x, z)),
    [],
  ))
    frame.facet(dark, floor(a), floor(b), floor(c))
  return start
}
// A conservative convex polygon entirely inside the flight deck. If
// both the eye and the point below the deck project into this polygon,
// their sightline must cross the opaque deck. No distance-based pop.
export function underDeck(x: number, z: number) {
  return (
    z > -246 &&
    z < 69.8 &&
    Math.abs(x) <
      Math.min(27.7, 13.5 + (z + 246) * 0.442, 24.6 + (62.8 - z) * 0.16, 16.2 + (69.8 - z) * 0.988)
  )
}
export function waterline(structure: Yard, lamps: Yard) {
  const start = lip(structure, lamps)
  rafts(structure, lamps)
  const steel = structure.indexCount,
    lights = lamps.indexCount
  keel(structure)
  const end = structure.indexCount
  for (const sign of [-1, 1]) bow(structure, lamps, sign)
  transom(structure, lamps)
  return { steel, lights, start, end }
}

// Recess the hawse pipe, bow chocks and stowed stockless anchor into
// the same inclined surface as the draft marks and upper strake.
function bow(frame: Yard, lamps: Yard, side: number) {
  const skin = (s: number, h: number, d: number) => plateAt(side, s, h, d)
  const rim = 0x899292,
    lead = 0x363f42,
    iron = 0x0f1417,
    chalk = 0xceccb9
  function surround(s: number, h: number, w: number, height: number, round: number, large = false) {
    const ring = (i: number, k: number, d: number) => {
      const angle = (i * Math.PI) / 12
      const shape = (n: number) => Math.sign(n) * Math.abs(n) ** round
      return skin(s + shape(Math.cos(angle)) * w * k, h + shape(Math.sin(angle)) * height * k, d)
    }
    const lip = large ? 0.37 : 0.185
    const profile = [
      [1.06, 0.06, lead],
      [1.02, lip * 0.89, plate],
      [0.953, lip, steel],
      [0.848, lip, rim],
      [0.771, 0.122, lead],
    ]
    for (let i = 0; i < 24; i++) {
      const q = (j: number, k: number) => ring(i + k, profile[j][0], profile[j][1])
      for (let j = 1; j < profile.length; j++)
        frame.facet(profile[j][2], q(j - 1, 0), q(j, 0), q(j, 1), q(j - 1, 1))
      frame.facet(iron, q(4, 0), q(4, 1), skin(s, h, 0.116))
    }
  }
  // Flanges sit one plate proud. The flukes fold up against the hull.
  surround(15.33, -7.52, 2.386, 1.83, 0.85, true)
  const anchor = (u: number, v: number, r = 0.68) => skin(15.33 + u, -7.52 + v, r)
  frame.pipe(lead, anchor(0.537, 0.33, 0.128), anchor(-0.668, -1.78, 0.84), 0.286, 10)
  frame.pipe(iron, anchor(-2.33, -1.58), anchor(1.39, -2.389), 0.29, 10)
  frame.pipe(steel, anchor(-0.29, -0.921, 0.568), anchor(-0.439, -1.134, 0.631), 0.316, 10)
  for (const s of [-1, 1]) {
    const a = anchor(-0.566 + s * 0.48, -2.263 - s * 0.166, 0.54)
    const b = anchor(-0.566 + s * 2.18, -1.495 - s * 0.464, 0.68)
    const c = anchor(-0.566 + s * 1.534, 0.037 - s * 0.44, 0.81)
    const d = anchor(-0.566 + s * 1.08, -1.46 - s * 0.21, 0.716)
    frame.facet(lead, a, b, c, d)
    frame.facet(plate, b, c, anchor(-0.566 + s * 1.75, -1.361 - s * 0.304, 1.021))
    frame.pipe(iron, a, b, 0.212, 7)
  }
  for (const s of [4.96, 23.39, 27.14, 51.33, 55.169, 212.144, 216.145, 280.77, 285.16]) {
    surround(s, -6.353, 1.271, 0.733, 0.667)
    frame.pipe(plate, skin(s - 0.74, -6.627, 0.192), skin(s + 0.74, -6.627, 0.192), 0.079, 6)
    frame.pipe(dark, skin(s - 0.52, -6.811, 0.111), skin(s - 0.41, -8.016, 0.112), 0.091, 5)
  }
  for (const s of [3.1, 28.642, 279.024, 296.21]) {
    for (let j = 0; j < 25; j++) {
      const h = -15.8 + j * 0.287
      const w = j % 5 === 0 ? 0.712 : 0.322
      const at = (u: number, v: number) => skin(s + u, h + v, 0.108)
      frame.facet(j % 5 === 0 ? chalk : rim, at(0, 0), at(w, 0), at(w, 0.132), at(0, 0.132))
    }
  }
  hullNumber(frame, (u, v, o) => skin(38.175 - side * u * 1.541, -8.386 + v * 1.37, o * 1.862 + 0.079))
  // The pipes turn down over the edge of the foredeck and discharge
  // above the stripe instead of running all the way to the waterline.
  for (const s of [8.389, 31.49, 47.52, 61.01, 84.86, 109.31, 148.61, 224.13, 274.29, 292.774]) {
    const at = (h: number, d: number) => skin(s, h, d)
    frame.pipe(plate, at(-4.03, 0.337), at(-8.83, 0.337), 0.218, 8)
    frame.pipe(lead, at(-8.83, 0.337), at(-9.37, 0.796), 0.222, 8)
    for (let i = 0; i < 4; i++) {
      const h = -4.56 - i * 1.3
      frame.pipe(steel, at(h, 0.339), at(h - 0.183, 0.339), 0.257, 8)
    }
    const p = at(-4.99, 0.112)
    frame.slab(dark, p[0], p[1], p[2] + 0.57, 0.76, 0.487, 0.736, 0.133)
    lamps.slab(0xf0b976, p[0] + side * 0.403, p[1] - 0.031, p[2] + 0.57, 0.112, 0.241, 0.454)
  }
  for (const [h, r, color] of [
    [-4.21, 0.157, lead],
    [-4.52, 0.078, steel],
    [-11.808, 0.046, lead],
  ]) {
    const point = (i: number) => skin(0.349 + (i * 298.143) / 63, h, 0.132)
    for (let i = 0; i < 63; i++) frame.pipe(color, point(i), point(i + 1), r, 4)
  }
}
