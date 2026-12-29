import { sequence } from '../sim/campaign'
import { outline, type Plan, type Vec, Yard } from './yard'

const iron = 0x162128,
  carbon = 0x1b292d,
  panel = 0x435057,
  rim = 0x7b8784,
  steel = 0x5c6a70

// The aft flight control room overlooks the wires. The navigating
// bridge projects forward. The upper watch wraps the base of the mast.
export function watchStations(frame: Yard, glass: Yard, lights: Yard, beacon: Yard) {
  const rng = sequence(272)
  const room = (x: number, h: number, z: number, w: number, d: number, chamfer: number, bay: number) => {
    const plan = (inset: number): Plan => outline(x, z, w - inset * 2, d - inset * 2, chamfer - inset * 0.57)
    const bottom = plan(0.52),
      top = plan(0)
    frame.section(panel, h - 2, h - 0.48, plan(1.98), plan(-0.12))
    frame.section(steel, h - 0.48, h - 0.228, plan(-0.12), plan(-0.086))
    frame.section(iron, h - 0.229, h - 0.074, plan(-0.081))
    frame.section(rim, h - 0.074, h, plan(-0.051), plan(0.021))
    frame.section(carbon, h, h + 1.68, plan(0.621), plan(0.104))
    frame.section(iron, h + 1.68, h + 1.871, plan(-0.113), plan(-0.48))
    frame.section(steel, h + 1.871, h + 2.09, plan(-0.48))
    frame.section(rim, h + 2.09, h + 2.145, plan(-0.48))
    // Non-skid service roof. The drainage channel just inside the lip
    // separates the working surface from the pale metal overhang.
    frame.section(iron, h + 2.145, h + 2.165, plan(-0.19))
    frame.section(panel, h + 2.165, h + 2.195, plan(0.028))
    for (let k = 0; k < 8; k++) {
      const next = (k + 1) % 8
      const edge = (r: Plan, u: number): Vec => [
        r[k][0] + (r[next][0] - r[k][0]) * u,
        h,
        r[k][1] + (r[next][1] - r[k][1]) * u,
      ]
      const span = top[next][0] - top[k][0],
        rise = top[next][1] - top[k][1]
      const length = Math.hypot(span, rise)
      const at = (u: number, t: number, depth = 0): Vec => {
        const [bx, , bz] = edge(bottom, u),
          [tx, , tz] = edge(top, u)
        return [
          bx + t * (tx - bx) - (depth * rise) / length,
          h + t * 1.68,
          bz + t * (tz - bz) + (depth * span) / length,
        ]
      }
      const roof = (u: number, dy: number, d: number): Vec => {
        const p = at(u, 1, d)
        p[1] = h + 2.2 + dy
        return p
      }
      frame.pipe(steel, roof(0, 0.025, -0.4), roof(1, 0.025, -0.4), 0.05, 5)
      if (k === 1 || k === 5) {
        const posts = Math.ceil(length / 1.8)
        for (let i = 0; i <= posts; i++) {
          const u = i / posts
          frame.pipe(rim, roof(u, 0, -0.15), roof(u, 0.879, -0.15), 0.033, 4)
        }
        for (const dy of [0.39, 0.872]) frame.pipe(rim, roof(0, dy, -0.15), roof(1, dy, -0.15), 0.031)
      }
      const bays = Math.max(2, Math.floor(length / bay))
      const cut = (
        yard: Yard,
        color: number,
        u: number,
        v: number,
        low: number,
        high: number,
        offset: number,
      ) => {
        yard.facet(color, at(u, low, offset), at(v, low, offset), at(v, high, offset), at(u, high, offset))
      }
      for (let i = 0; i < bays; i++) {
        const u = i / bays,
          v = (i + 1) / bays,
          a = u + 0.039 / bays,
          b = v - 0.039 / bays
        const light = rng()
        const tint = light > 0.78 ? 0x9b724e : light > 0.63 ? 0x685041 : light > 0.5 ? 0x263a48 : 0x101c24
        cut(glass, tint, a, b, 0.022, 0.973, 0)
        cut(frame, i % 4 === 0 ? rim : steel, u, u + 0.061 / bays, 0, 1, 0.032)
        if (i === 0) frame.pipe(steel, at(0, 0, 0.04), at(0, 1, 0.04), 0.083, 6)
        if (light > 0.62) {
          const l = u + 0.178 / bays,
            r = v - 0.11 / bays
          cut(lights, 0xf8cd95, l, r, 0.842, 0.889, 0.031)
          cut(frame, iron, a, b, 0.017, 0.173 + 0.211 * rng(), 0.045)
          cut(lights, 0x668582, l, l + 0.29 / bays, 0.229, 0.273, 0.052)
        }
        if (i % 3 === 1) {
          // Parked windscreen wipers and the narrow sunshade.
          frame.pipe(iron, at(a, 0.014, 0.044), at(u + 0.69 / bays, 0.39, 0.044), 0.019, 4)
          frame.pipe(iron, at(u + 0.472 / bays, 0.22, 0.049), at(b, 0.598, 0.049), 0.024, 4)
        }
      }
      frame.pipe(rim, at(0, 0.017, 0.037), at(1, 0.017, 0.037), 0.042)
      if (k % 2 === 1) {
        const p = at(0.17, 0.93, 0.434)
        frame.slab(iron, p[0], h + 1.69, p[2], 0.58, 0.29, 0.63, 0.09)
        lights.slab(0xe4bd7a, p[0], h + 1.584, p[2], 0.44, 0.14, 0.52, 0.056)
        for (let i = 0; i < bays; i += 2) {
          const u = (i + 0.5) / bays
          const [a, , b] = at(u, 0.06, 0.013)
          frame.pipe(panel, [a, h - 0.41, b], [a + (x - a) * 0.368, h - 2.633, b + (z - b) * 0.31], 0.152, 6)
        }
      }
    }
    for (const s of [-1, 1])
      beacon.slab(
        0xff3514,
        x + s * (w * 0.5 + 0.23),
        h + 2.29,
        z + d * 0.5 - chamfer - 0.31,
        0.203,
        0.353,
        0.281,
      )
  }
  room(22.91, 14.74, -76.14, 18.54, 24.03, 3.39, 1.23)
  room(24.96, 18.46, -89.47, 15.13, 17.6, 3.08, 1.04)
  room(23.824, 22.93, -80.31, 14.54, 23.91, 3.44, 1.17)
  const trunk = (x: number, h: number, z: number, d: number) => {
    frame.slab(iron, x, h, z, 1.044, 0.201, d, 0.161)
    for (let n = 0; n < 3; n++)
      frame.pipe(
        n === 0 ? carbon : steel,
        [x - 0.333 + n * 0.333, h + 0.14, z - d * 0.5],
        [x - 0.333 + n * 0.333, h + 0.14, z + d * 0.5],
        0.136,
        6,
      )
    for (let i = 0; i < d - 1; i += 1.21)
      frame.slab(panel, x, h + 0.27, z + d / 2 - i - 0.397, 1.071, 0.092, 0.178)
  }
  for (const s of [-1, 1]) {
    const x = 23.985 + s * 3.29
    trunk(x, 25.204, -74.281, 10.047)
    trunk(23.985 + s * 5.478, 25.204, -84.567, 9.651)
    trunk(23.12 + s * 6.344, 17.011, -73.099, 13.9)
    frame.slab(iron, x, 25.27, -76.52, 4.1, 0.348, 4.08, 0.941)
    frame.slab(steel, x, 25.457, -76.52, 3.75, 0.102, 3.821, 0.828)
    frame.slab(panel, x, 25.874, -76.52, 2.374, 0.959, 2.49, 0.68)
  }
  for (const [x, h, z, w, d] of [
    [23.72, 25.135, -71.746, 3.366, 3.935],
    [25.37, 20.669, -96.41, 6.115, 1.931],
    [20.14, 16.945, -66.123, 3.859, 2.072],
    [27.35, 16.945, -66.123, 2.254, 2.072],
  ]) {
    frame.slab(iron, x, h, z, w, 0.291, d, 0.19)
    frame.slab(steel, x, h + 0.196, z, w - 0.379, 0.166, d - 0.257, 0.125)
    for (let i = -1; i <= 1; i++) {
      frame.slab(panel, x + w * 0.278 * i, h + 0.301, z, w * 0.245, 0.124, d - 0.557, 0.065)
      frame.slab(iron, x + w * 0.278 * i, h + 0.386, z + d * 0.171, 0.252, 0.062, 0.179)
    }
  }
}
