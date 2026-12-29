import { type Vec, type Plan, Yard } from './yard'

const rim = 0x859091,
  plate = 0x59656a,
  hull = 0x384650,
  shadow = 0x131e26,
  tread = 0x333b3c

// Follow each angled segment of the flight deck. The gutter and
// handrails stay below the landing surface, even around the transom.
export function catwalk(frame: Yard, lights: Yard, plan: Plan, skirt: Plan) {
  const count = plan.length
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count
    const [x, z] = plan[i],
      [xx, zz] = plan[j]
    const length = Math.hypot(xx - x, zz - z)
    const dx = (xx - x) / length,
      dz = (zz - z) / length
    const at = (u: number, h: number, d: number): Vec => [x + u * dx - d * dz, h, z + u * dz + d * dx]
    const across = (u: number, h: number, d: number): Vec => {
      const t = (h + 0.82) / -3.27
      const a = at(u, h, d)
      const width = (skirt[i][0] - x) * (1 - u / length) + ((skirt[j][0] - xx) * u) / length
      const depth = (skirt[i][1] - z) * (1 - u / length) + ((skirt[j][1] - zz) * u) / length
      return [a[0] + t * width, h, a[2] + t * depth]
    }
    const panel = (c: number, start: number, end: number, h: number, height: number, d: number) => {
      frame.facet(
        c,
        across(start, h, d),
        across(end, h, d),
        across(end, h + height, d),
        across(start, h + height, d),
      )
    }
    const span = (color: number, h: number, d: number, thickness: number) => {
      frame.pipe(color, at(0.11, h, d), at(length - 0.11, h, d), thickness, 5)
    }
    const end = length - 0.37,
      bays = Math.max(2, Math.round((end - 0.37) / 3.22))
    const step = (end - 0.37) / bays
    // A scupper slot above the gangway catches water coming off the deck.
    const gap = 0.148
    frame.facet(
      shadow,
      at(0, -0.64, 0.04),
      at(length, -0.64, 0.04),
      at(length, -0.28, 0.04),
      at(0, -0.28, 0.04),
    )
    span(plate, -0.261, 0.08, 0.067)
    span(hull, -0.683, 0.074, 0.081)
    for (let k = 0; k < bays; k++) {
      const a = 0.37 + k * step,
        b = a + step
      const lo = a + gap,
        hi = b - gap
      panel(hull, a, b, -3.96, 2.93, 0.014)
      panel(shadow, lo, hi, -3.683, 1.691, 0.081)
      if ((i + k) % 6 === 1) {
        for (let l = 0; l < 5; l++) panel(plate, lo + 0.17, hi - 0.17, -3.451 + 0.276 * l, 0.147, 0.147)
      } else if ((i + 3 * k) % 5 === 2) {
        panel(plate, lo + 0.23, hi - 0.23, -3.49, 1.18, 0.118)
        panel(shadow, lo + 0.41, hi - 0.41, -3.233, 0.809, 0.153)
      }
      frame.pipe(hull, across(a, -0.971, 0.063), across(a, -4.074, 0.128), 0.118, 4)
      frame.facet(
        (i + k) % 7 === 1 ? rim : plate,
        at(a, -0.671, 0.116),
        at(a + 0.291, -0.671, 0.116),
        at(a + 0.291, -0.235, 0.116),
        at(a, -0.235, 0.116),
      )
      if ((i + 2 * k) % 13 === 2) {
        // Signal lamps are recessed behind the edge, not on the landing surface.
        lights.facet(
          0xf2c580,
          at(lo + 0.3, -0.512, 0.132),
          at(hi - 0.3, -0.512, 0.132),
          at(hi - 0.3, -0.383, 0.132),
          at(lo + 0.3, -0.383, 0.132),
        )
      }
    }
    if (length < 10) continue
    // Walkout with a return at both ends. Keep room for the liferafts.
    const d = 1.052
    for (const [c, h, r] of [
      [shadow, -1.719, 0.93],
      [tread, -1.469, d],
    ]) {
      frame.facet(c, at(0.37, h, -0.93), at(end, h, -0.93), at(end, h, r), at(0.37, h, r))
    }
    frame.facet(plate, at(0.37, -1.71, 0.93), at(end, -1.71, 0.93), at(end, -1.469, d), at(0.37, -1.469, d))
    for (const h of [-1.209, -0.932, -0.551]) {
      frame.pipe(h === -0.551 ? rim : plate, at(0.37, h, d), at(end, h, d), 0.037, 4)
      for (const u of [0.37, end]) frame.pipe(plate, at(u, h, d), at(u, h, 0.023), 0.031, 4)
    }
    for (let k = 0; k <= bays * 2; k++) {
      const u = 0.37 + k * 0.5 * step
      frame.pipe(plate, at(u, -1.504, d), at(u, -0.537, d), 0.042, 4)
      if (k % 2) continue
      const brace = across(u, -3.411, 0.027)
      frame.facet(plate, at(u, -1.61, d), brace, at(u, -1.61, -1.21))
      frame.pipe(plate, brace, at(u, -1.61, d), 0.091, 4)
    }
  }
}

// Outboard cradles sit just below the grating, with room for the
// canisters to roll clear of the hull between the outer braces.
export function rafts(frame: Yard, lights: Yard) {
  for (const [x, z] of [
    [-28, -188],
    [-39, -98],
    [-32, -49],
    [-32, 13],
    [29, -167],
    [35, -93],
    [35, -57],
    [30, 17],
  ]) {
    const side = Math.sign(x)
    const at = (u: number, h: number, d: number): Vec => [x + side * u, h, z + d]
    frame.slab(tread, ...at(1.797, -1.841, 0), 3.454, 0.303, 14.92, 0.56)
    frame.slab(hull, ...at(1.787, -1.662, 0), 3.486, 0.091, 14.889, 0.561)
    frame.pipe(rim, at(3.55, -1.72, -6.81), at(3.55, -1.72, 6.81), 0.091, 5)
    for (let k = 0; k < 6; k++) {
      const d = (k - 2.5) * 2.742
      frame.facet(hull, at(3.38, -1.81, d), at(-0.633, -1.81, d), at(-2.12, -4, d), at(-0.218, -3.68, d))
      frame.pipe(plate, at(-2.26, -4.1, d), at(-0.218, -3.68, d), 0.122)
      frame.pipe(plate, at(3.28, -1.91, d), at(-0.218, -3.68, d), 0.114)
      frame.pipe(plate, at(1.137, -2.853, d), at(1.137, -1.927, d), 0.086)
      if (k === 0 || k === 5) {
        for (const u of [1.36, 2.34, 3.351]) frame.pipe(plate, at(u, -1.65, d), at(u, -0.491, d), 0.048)
        for (const h of [-1.119, -0.542]) frame.pipe(rim, at(1.35, h, d), at(3.426, h, d), 0.036)
        lights.slab(0xe5b360, ...at(3.463, -1.838, d * 0.93), 0.232, 0.164, 0.273, 0.046)
      }
    }
    for (let i = -2; i <= 2; i++) {
      const a = i * 2.742
      const shell = 0xa3a596
      frame.turn(
        x + side * 2.451,
        -0.912,
        [
          [0, z + a - 1.176, plate],
          [0.359, z + a - 1.176, steelCap],
          [0.512, z + a - 1.006, shell],
          [0.512, z + a + 1.006, shell],
          [0.359, z + a + 1.176, shell],
          [0, z + a + 1.176, steelCap],
        ],
        10,
      )
      for (const p of [-0.739, 0.739]) {
        frame.pipe(shadow, at(2.451, -0.912, a + p - 0.067), at(2.451, -0.912, a + p + 0.067), 0.538, 10)
        frame.slab(plate, ...at(2.452, -1.499, a + p), 1.716, 0.214, 0.217)
        frame.pipe(hull, at(1.641, -1.534, a + p), at(2.27, -0.722, a + p), 0.074, 5)
      }
    }
  }
}
const steelCap = 0x7e857f
