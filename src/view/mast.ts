import { circle, outline, type Vec, Yard } from './yard'

const plate = 0x465159,
  steel = 0x798384,
  satin = 0xa0a59f,
  ceramic = 0xc2bfb2,
  iron = 0x18252c,
  ash = 0x303b3c,
  marker = 0xff3514
const signs = [-1, 1]
export const bearing: Vec = [24, 44.38, -84.2]

// The pedestal, truss, walkways and fixed aerials live in the same batch
// as the bridge. Only the open array turns on the top slewing ring.
export function signalMast(frame: Yard, beacons: Yard) {
  const [x, , z] = bearing
  const at = (dx: number, h: number, dz = 0): Vec => [x + dx, h, z + dz]
  function shaft(c: number, dx: number, dz: number, h: number, end: number, r: number, n = 9) {
    frame.pipe(c, at(dx, h, dz), at(dx, end, dz), r, n)
  }
  function dome(dx: number, dz: number, h: number, r: number) {
    const ring = (k: number) => circle(x + dx, z + dz, r * Math.cos((k * Math.PI) / 14), 14)
    const crown = (k: number) => h + r * Math.sin((k * Math.PI) / 14)
    shaft(iron, dx, dz, h - r * 0.41, h - r * 0.1, r * 0.915, 14)
    shaft(steel, dx, dz, h - r * 0.12, h, r, 14)
    for (let i = 0; i < 6; i++)
      frame.section(i === 0 ? satin : ceramic, crown(i), crown(i + 1), ring(i), ring(i + 1), i === 5)
  }
  const shell = (w: number, d: number) => outline(x, z, w, d, 0.84)
  frame.section(ash, 24, 28.9, shell(6.7, 10.9), shell(5.3, 8.6))
  frame.section(steel, 28.89, 29.34, shell(5.6, 8.92), shell(5.31, 8.69))
  frame.section(plate, 29.34, 34, shell(5, 6.56), shell(3.3, 4.2))
  for (const v of [-1, 0, 1]) frame.pipe(steel, at(0.34 * v, 24.5, 5.49), at(0.34 * v, 29.4, 4.46), 0.112, 6)
  for (const s of signs) {
    // Vent shutters and exposed power risers, shielded by the lower yard.
    for (let j = 0; j < 7; j++) {
      const h = 25.4 + j * 0.34
      frame.slab(iron, x + s * (3.19 - j * 0.047), h, z, 0.29, 0.226, 6.7, 0.08)
    }
    for (const a of signs) {
      const leg = (h: number, sign: number, t: number) =>
        at(sign * (1.06 + (42 - h) * 0.122), h, t * (1.26 + (42 - h) * 0.082))
      frame.pipe(steel, leg(29.15, s, a), leg(42.3, s, a), 0.161, 8)
      for (let j = 0; j < 4; j++) {
        const h = 29.3 + j * 3.21
        frame.pipe(plate, leg(h, s, a), leg(h + 3.21, -s, a), 0.097)
        frame.pipe(plate, leg(h, s, a), leg(h + 3.21, s, -a), 0.082)
        if (s > 0) frame.pipe(steel, leg(h, s, a), leg(h, -s, a), 0.112)
      }
    }
    for (const u of [0, 1])
      shaft(u ? steel : iron, s * (0.34 + 0.31 * u), 0.52, 31, 42.21, u ? 0.104 : 0.203, 7)
    shaft(plate, s * 3.29, 7.68, 24.41, 26.82, 1.106, 12)
    dome(s * 3.29, 7.68, 27.12, 1.66)
    shaft(plate, s * 4.16, -6.61, 24.4, 27.59, 0.77, 10)
    dome(s * 4.16, -6.61, 27.79, 1.13)
  }
  for (const [dx, dz, h] of [
    [-0.33, 6.6, 38.32],
    [-2.78, -8.15, 47.05],
    [3.51, -5.11, 36.14],
  ]) {
    shaft(iron, dx, dz, 24.34, h - 6.91, 0.154)
    shaft(steel, dx, dz, h - 6.9, h, 0.069)
    frame.pipe(steel, at(0, 29, 2 * Math.sign(dz)), at(dx, 30.2, dz), 0.107)
    beacons.slab(marker, x + dx, h, z + dz, 0.232, 0.38, 0.25)
  }
  function yard(h: number, left: number, right: number, dz: number, w: number) {
    const rim = (inset: number) =>
      outline(x + (right - left) * 0.5, z + dz, left + right - inset, w - inset * 0.5, 0.43)
    frame.section(ash, h - 0.53, h - 0.19, rim(0.95), rim(0))
    frame.section(steel, h - 0.19, h, rim(0))
    for (const s of signs) {
      const end = s * (s < 0 ? left : right)
      const near = at(s * 1.8, h - 3.57, dz)
      frame.pipe(plate, near, at(end * 0.96, h - 0.2, dz), 0.139, 6)
      for (let j = 2; j < 5; j++) {
        const t = j / 5
        frame.pipe(
          steel,
          at(end * t, h - 0.32, dz),
          at(s * 1.8 + (end * 0.96 - s * 1.8) * t, h - 3.57 + 3.37 * t, dz),
          0.066,
        )
      }
      for (const y of [0.48, 1.048]) {
        const d = dz + s * (w * 0.5 - 0.136)
        frame.pipe(steel, at(-left + 0.43, h + y, d), at(right - 0.43, h + y, d), 0.052)
        frame.pipe(
          steel,
          at(end - 0.43 * s, h + y, dz - w * 0.5 + 0.14),
          at(end - 0.43 * s, h + y, dz + w * 0.5 - 0.14),
          0.052,
        )
      }
      const steps = Math.ceil((left + right) / 1.5)
      for (let j = 0; j <= steps; j++) {
        const k = -left + 0.43 + (j * (left + right - 0.86)) / steps
        shaft(steel, k, dz + s * (w * 0.5 - 0.14), h, h + 1.088, 0.05, 5)
      }
      beacons.slab(marker, x + end - s * 0.64, h + 0.22, z + dz, 0.29, 0.38, 0.28)
    }
  }
  yard(30.48, 10.43, 8.31, 0.2, 3.25)
  yard(35.83, 5.68, 7.37, -0.21, 2.38)
  yard(41.94, 2.27, 2.27, 0, 3.88)
  for (const [dx, dz, h, r] of [
    [-8.55, 0.2, 30.48, 1.32],
    [6.36, 0.2, 30.48, 0.99],
    [5.64, -0.21, 35.83, 1.03],
  ]) {
    shaft(plate, dx, dz, h, h + 1.13, r * 0.57)
    dome(dx, dz, h + 1.42, r)
  }
  for (const [dx, dz, h, end] of [
    [-6.1, 0.3, 30.48, 37.19],
    [-4.14, -0.34, 35.83, 43.95],
    [4.19, 0.23, 30.48, 34.73],
  ]) {
    shaft(steel, dx, dz, h, end, 0.083)
    shaft(ceramic, dx, dz, end - 2.41, end - 0.5, 0.25)
    shaft(iron, dx, dz, end - 0.74, end - 0.4, 0.265)
  }
}

// The rotating post nests inside the ring. The guard rails and whips
// have to stay outside the entire swept cylinder, including the braces.
export function slewingRing(frame: Yard) {
  const [x, top, z] = bearing
  const ring = (r: number) => circle(x, z, r, 16)
  frame.section(plate, 41.85, 42.48, ring(1.183), ring(0.966))
  frame.section(steel, 42.48, top, ring(1.01))
  frame.section(iron, top - 0.48, top - 0.11, ring(1.159))
}
// A slotted, swept reflector on a braced backframe. Coordinates are
// relative to the bearing so the display can follow the real scan.
export function rotatingArray(y: Yard) {
  const beam = (x: number, h: number, d = 0): Vec => [x, h, 0.037 * x * x + d]
  y.pipe(plate, [0, -0.115, 0], [0, 1.369, 0], 0.76, 14)
  for (const side of signs) {
    y.pipe(steel, [0, 0.12, -0.34], beam(4.35 * side, 1.433, -0.3), 0.141)
    y.pipe(steel, [0, 0.37, -0.31], beam(3.9 * side, 3.63, -0.29), 0.117)
  }
  for (let j = -9; j < 9; j++) {
    const a = j * 0.55,
      b = a + 0.513
    const h = 3.72 - 0.026 * a * a
    y.facet(0x46575b, beam(a, 1.05), beam(a, h), beam(b, h), beam(b, 1.05))
    y.pipe(satin, beam(a, 1.011), beam(a, h + 0.04), 0.05)
    for (const k of [1.24, 2.1, 2.85]) y.pipe(iron, beam(a, k, -0.064), beam(b + 0.037, k, -0.064), 0.073)
  }
  for (const side of signs) {
    const x = side * 4.97
    y.pipe(plate, beam(x, 1.01), beam(x, 3.145), 0.105, 6)
    y.pipe(0xb94729, beam(x, 2.7), beam(x, 3.1), 0.117, 6)
  }
}
