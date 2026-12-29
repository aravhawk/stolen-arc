import { outline, type Vec, Yard } from './yard'

// Place the same cut steel stencil against an inclined or curved shell.
export function hullNumber(yard: Yard, surface: (x: number, y: number, offset: number) => Vec) {
  const deep = 0x182128,
    ivory = 0xdbdacf
  const mark = (points: number[][]) => {
    const pt = (i: number, d: number): Vec =>
      surface(points[i][0] + d, points[i][1] - 5.31 - d, d ? 0.048 : 0.074)
    for (const extent of [0.105, 0])
      yard.facet(extent ? deep : ivory, pt(0, extent), pt(1, extent), pt(2, extent), pt(3, extent))
  }
  // Clipped corners of a stencilled naval zero. Leave narrow bridges
  // across the stencil so all eight flats remain legible at distance.
  const cut = (w: number, h: number, b: number) => [
    [-1.47 - w + b, 5.31 + h],
    [-1.47 + w - b, 5.31 + h],
    [-1.47 + w, 5.31 + h - b],
    [-1.47 + w, 5.31 - h + b],
    [-1.47 + w - b, 5.31 - h],
    [-1.47 - w + b, 5.31 - h],
    [-1.47 - w, 5.31 - h + b],
    [-1.47 - w, 5.31 + h - b],
  ]
  const outer = cut(1.26, 1.94, 0.52),
    inner = cut(0.64, 1.34, 0.201)
  for (let i = 0; i < 8; i++) mark([outer[i], outer[(i + 1) % 8], inner[(i + 1) % 8], inner[i]])
  mark([
    [0.34, 7.25],
    [2.98, 7.25],
    [2.98, 6.66],
    [0.34, 6.66],
  ])
  mark([
    [2.98, 6.66],
    [1.53, 3.37],
    [0.793, 3.37],
    [2.19, 6.66],
  ])
  mark([
    [0.34, 6.66],
    [0.93, 6.66],
    [0.93, 6.12],
    [0.34, 6.12],
  ])
}

export const ladderXs = [24.125 - 3.004, 24.125 + 3.004] as const

// Forward weather face. The break at the second gallery changes the
// rake of the bulkhead. Keep the pipes, stencil and air trunk in contact.
export function forwardBridge(frame: Yard, lamps: Yard) {
  const shadow = 0x16232a,
    grey = 0x44535a,
    plate = 0x65737a,
    rim = 0x89948e
  const fore = (h: number) => (h < 7.8 ? -99 + (3 * (h - 0.01)) / 7.79 : -96 + (2.5 * (h - 7.8)) / 9.2)
  const face = (dx: number, h: number, relief: number): Vec => [24.125 + dx, h, fore(h) - relief]
  hullNumber(frame, (x, y, d) => face(-0.736 * x, 6.241 + y * 0.736, d))
  for (const s of [-1, 1]) {
    const line = (h: number, j: number): Vec => [
      24.12 + s * (4.827 + j * 0.482 - h * 0.077),
      h,
      fore(h) + 0.591 + j * 0.472,
    ]
    for (let i = 0; i < 2; i++) {
      const r = i ? 0.139 : 0.216
      frame.pipe(i ? grey : plate, line(0.02, i), line(7.8, i), r, 7)
      frame.pipe(shadow, line(0, i), line(0.273, i), r + 0.093, 8)
      frame.pipe(i ? grey : plate, line(7.8, i), line(16.99, i), r, 7)
      for (const h of [0.54, 2.38, 4.12, 6.767, 8.892, 11.189, 13.384, 15.611]) {
        frame.pipe(i ? plate : rim, line(h, i), line(h + 0.143, i), r + 0.047, 7)
        const [x, y, z] = line(h + 0.071, i)
        frame.pipe(grey, [x, y, z], [x - 0.97 * s, y, z + 0.97], 0.075, 4)
      }
    }
    const ladder = ladderXs[s === -1 ? 0 : 1]
    const rung = (d: number, h: number): Vec => [ladder + d, h, fore(h) - 0.378]
    for (const d of [-0.34, 0.34]) frame.pipe(rim, rung(d, 3.274), rung(d, 9.037), 0.05)
    for (const d of [-0.34, 0.34]) {
      for (const h of [3.635, 5.68, 7.718])
        frame.pipe(grey, rung(d, h), [ladder + d, h, fore(h) + 0.34], 0.046)
      frame.pipe(rim, rung(d, 9.037), [ladder + d, 9.038, -96.947], 0.05)
      frame.pipe(rim, [ladder + d, 9.038, -96.947], [ladder + d, 8.219, -96.947], 0.05)
    }
    for (let i = 0; i < 16; i++) {
      const h = 3.626 + i * 0.293
      frame.pipe(plate, rung(-0.34, h), rung(0.34, h), 0.041)
    }
    // Split supply and exhaust trunks behind the bridge plenum.
    const cx = 24.44 + s * 1.526
    const inset = (h: number) => outline(cx, fore(h) + 0.044, 2.953, 1.23, 0.21)
    frame.section(plate, 9.04, 13.418, inset(9.04), inset(13.418))
    const pt = (dx: number, h: number, d: number): Vec => [cx + dx, h, fore(h) - d]
    frame.facet(
      shadow,
      pt(-1.277, 9.2, 0.596),
      pt(-1.277, 13.26, 0.596),
      pt(1.277, 13.26, 0.596),
      pt(1.277, 9.2, 0.596),
    )
    for (let i = 0; i < 17; i++) {
      const h = 9.314 + i * 0.231
      frame.facet(
        i % 5 ? plate : rim,
        pt(-1.236, h - 0.057, 0.755),
        pt(-1.236, h + 0.054, 0.61),
        pt(1.236, h + 0.054, 0.61),
        pt(1.236, h - 0.057, 0.755),
      )
    }
    for (const x of [-1.217, 0, 1.217]) frame.pipe(grey, pt(x, 9.073, 0.73), pt(x, 13.361, 0.73), 0.059, 4)
    const box = outline(cx, -95.57, 3.015, 2.76, 0.43)
    frame.section(shadow, 13.42, 13.641, inset(13.42), box)
    frame.section(grey, 13.641, 16.8, box, outline(cx, -94.681, 2.638, 2.4, 0.41))
    for (const x of [-0.98, 0.98]) {
      const a = cx + x
      frame.pipe(plate, [a, 13.66, -96.817], [a, 16.568, -95.886], 0.14, 6)
      frame.pipe(grey, [a, 15.286, -96.311], [a, 17.99, -98.146], 0.13, 5)
    }
  }
  // Flush steel door and gasket, with a hooded deadlight and dogs.
  const x = 25.548
  frame.section(
    grey,
    0,
    2.665,
    outline(x, -98.909, 1.797, 1.23, 0.146),
    outline(x, -98.446, 1.739, 2.19, 0.14),
  )
  frame.slab(shadow, x, 1.335, -99.578, 1.386, 2.425, 0.106, 0.038)
  frame.slab(plate, x, 1.34, -99.663, 1.188, 2.258, 0.098, 0.035)
  frame.turn(
    x,
    1.843,
    [
      [0.238, -99.696, grey],
      [0.226, -99.792, shadow],
      [0.174, -99.792, rim],
      [0.174, -99.742, shadow],
    ],
    18,
  )
  lamps.turn(
    x,
    1.843,
    [
      [0.175, -99.739, 0],
      [0, -99.74, 0xa48862],
    ],
    18,
  )
  for (const y of [0.337, 1.317, 2.286]) frame.slab(shadow, x + 0.583, y, -99.726, 0.196, 0.097, 0.13, 0.025)
  frame.pipe(shadow, [x - 0.488, 1.118, -99.779], [x - 0.145, 1.118, -99.779], 0.046)
  frame.slab(shadow, 22.648, 1.245, -98.754, 3.361, 2.49, 1.583, 0.213)
  for (let i = 0; i < 10; i++) frame.slab(plate, 22.648, 0.217 + i * 0.231, -99.608, 2.967, 0.139, 0.239)
  for (const x of [21.18, 22.648, 24.116]) frame.slab(grey, x, 1.245, -99.723, 0.121, 2.492, 0.118)
}

// Artwork, external access and vent stacks on the aft face of the island.
// Keep the painted identification in the same inclined plane as the shell.
export function aftBridge(yard: Yard, glow: Yard) {
  const alloy = 0x7a8383,
    ash = 0x525c5c,
    deep = 0x182128
  function face(x: number, h: number, lift = 0.044): Vec {
    const z = h <= 7.8 ? -63 - (3 * h) / 7.8 : -66 - (2.5 * (h - 7.8)) / 9.2
    return [24 + x, h, z + lift]
  }
  hullNumber(yard, (x, y, d) => face(x, y + 5.31, d))
  for (const side of [-1, 1]) {
    const x = side * 3.06
    yard.pipe(ash, face(x, 0.2, 0.35), face(x, 7.76, 0.35), 0.105, 8)
    yard.pipe(ash, face(x, 7.76, 0.35), face(x, 13, 0.35), 0.105, 8)
    for (let i = 0; i < 6; i++)
      yard.pipe(alloy, face(x, 0.62 + i * 1.36, 0.35), face(x, 0.73 + i * 1.36, 0.35), 0.143, 8)
    for (let j = 0; j < 2; j++) {
      const px = 24 + side * (3.62 + j * 0.49)
      yard.pipe(ash, [px, 0.05, -65.21 - j * 0.42], [px, 11.6, -68.21 - j * 0.48], 0.147, 8)
    }
    // Weatherproof hatch with inset window, raised coaming and wheel.
    const dx = 24 + side * 2.02
    yard.slab(ash, dx, 1.27, -63.21, 1.57, 2.57, 1.13, 0.148)
    yard.slab(deep, dx, 1.26, -62.619, 1.27, 2.36, 0.079, 0.019)
    yard.slab(alloy, dx, 1.263, -62.55, 1.11, 2.227, 0.109, 0.037)
    yard.slab(deep, dx, 1.83, -62.47, 0.82, 0.47, 0.06)
    glow.slab(0x79674c, dx, 1.84, -62.426, 0.73, 0.35, 0.046)
    for (let n = 0; n < 12; n++) {
      const at = (i: number): Vec => [
        dx + 0.196 * Math.cos((i * Math.PI) / 6),
        1.02 + 0.196 * Math.sin((i * Math.PI) / 6),
        -62.413,
      ]
      yard.pipe(deep, at(n), at(n + 1), 0.027)
      if (n % 4 === 0) yard.pipe(deep, at(n), [dx, 1.02, -62.39], 0.022)
    }
    for (const h of [0.21, 1.38, 2.1]) yard.slab(deep, dx - 0.52 * side, h, -62.467, 0.211, 0.087, 0.125)
  }
  yard.slab(deep, 24, 1.34, -63.44, 2.39, 2.68, 1.21, 0.14)
  for (let i = 0; i < 12; i++) yard.slab(ash, 24, 0.191 + i * 0.188, -62.79, 2.28, 0.127, 0.26)
  // Open grated landing and the inclined ladder to the flight bridge.
  for (const h of [8.038, 11.017]) {
    const z = face(0, h, 1.66)[2]
    yard.slab(ash, 24, h, z - 0.88, 10.86, 0.155, 2.233, 0.16)
    yard.slab(deep, 24, h - 0.162, z - 0.827, 10.87, 0.13, 2.093, 0.123)
    for (let i = -5; i <= 5; i++) {
      yard.pipe(alloy, [24 + i, h, z + 0.165], [24 + i, h + 1.13, z + 0.165], 0.031)
      if (i % 2 === 0) yard.pipe(ash, [24 + i, h - 0.17, z - 0.24], face(i, h - 1.22, 0.084), 0.063)
    }
    for (const top of [0.49, 1.095])
      yard.pipe(alloy, [19, h + top, z + 0.165], [29, h + top, z + 0.165], 0.034)
    for (const dx of [-3.71, 3.71]) {
      yard.slab(deep, 24 + dx, h - 0.29, z, 0.6, 0.222, 0.24)
      glow.slab(0xffca74, 24 + dx, h - 0.31, z + 0.124, 0.41, 0.152, 0.059)
    }
  }
  for (let i = 0; i < 20; i++) {
    const h = 8.1 + i * 0.148,
      x = -2.65 + i * 0.23
    yard.slab(alloy, 24 + x, h, face(0, h, 0.8)[2], 0.241, 0.079, 1.055)
  }
  for (const k of [0.296, 1.314]) {
    yard.pipe(ash, face(-2.69, 8.04, k), face(2, 10.987, k), 0.091)
    yard.pipe(alloy, face(-2.79, 9.06, k), face(1.89, 12.026, k), 0.052)
  }
}
