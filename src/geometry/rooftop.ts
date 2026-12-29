import { roofPlan } from '../sim/footprint'
import { locationModel, padBase, type Lens } from './sites'
import { outline, Yard, type Vec } from './yard'
// Antennae stand on cantilevered work platforms outside the footprint.
// A pair of panel antennas and the striped obstruction mast
// give a human reference for the final metres of descent.
function obstruction(base: Yard, y: Yard, lens: Lens, x: number, z: number, height: number) {
  const red = 0xb24a35,
    white = 0xd2ccc0
  base.slab(0x39434c, x, -0.66, z, 2.05, 0.48, 2.79, 0.28)
  base.slab(0x8e979b, x, -0.31, z, 1.78, 0.19, 2.49, 0.16)
  base.slab(0x4d5962, x, -0.13, z, 0.98, 0.26, 0.88, 0.09)
  y.slab(0x4d5962, x, 0.22, z, 0.98, 0.44, 0.88, 0.09)
  const span = height / 6
  for (let j = 0; j < 6; j++) {
    const low = 0.43 + j * span,
      high = low + span
    const r = 0.4 - j * 0.042,
      end = r - 0.042
    const color = j % 2 ? red : white
    for (const k of [-1, 1]) {
      y.pipe(color, [x + k * r, low, z], [x + k * end, high, z], 0.055)
      y.pipe(color, [x + k * r, low, z], [x - k * end, high, z], 0.024)
      y.pipe(color, [x + k * r, low, z], [x, high, z - end * 1.6], 0.027)
    }
    y.pipe(color, [x, low, z - r * 1.6], [x, high, z - end * 1.6], 0.047)
    y.pipe(color, [x - r, low, z], [x + r, low, z], 0.034)
  }
  y.slab(0x5d6367, x, height + 0.5, z, 0.54, 0.18, 0.55, 0.06)
  y.slab(0x9e3629, x, height + 0.72, z, 0.27, 0.28, 0.3, 0.08)
  lens(x, height + 0.76, z, 0.31, 0xff3926, 3.8, 1)
  for (const side of [-1, 1]) {
    y.pipe(0x6c767d, [x, height * 0.61, z], [x + side * 0.79, height * 0.61, z], 0.047)
    y.slab(0x959d9c, x + side * 0.79, height * 0.61, z, 0.23, 1.33, 0.35, 0.07)
  }
}

// The glazed observation floor is a service terrace around the lift
// core. Keep its furniture below the deck so the lip still reads as a
// single line when the camera swings onto the horizon.
function terrace(y: Yard, lamps: Yard) {
  const frame = 0x728292,
    steel = 0x9da7a9,
    dark = 0x35404b
  const eaves = outline(0, 0, 55, 62, 9.35)
  for (let i = 0; i < eaves.length; i++) {
    const [x, z] = eaves[i],
      [X, Z] = eaves[(i + 1) % eaves.length]
    const length = Math.hypot(X - x, Z - z)
    const dx = (X - x) / length,
      dz = (Z - z) / length
    const p = (t: number, h: number, recess = 0): Vec => [
      x + dx * t + dz * recess,
      h,
      z + dz * t - dx * recess,
    ]
    const bays = Math.ceil(length / 6.5)
    y.pipe(frame, p(0, -11), p(length, -11), 0.21)
    y.pipe(dark, p(0, -11.63), p(length, -11.63), 0.11)
    for (const h of [-9.79, -10.4]) y.pipe(steel, p(0, h), p(length, h), 0.052)
    for (let j = 0; j < bays; j++) {
      const from = (j * length) / bays,
        to = ((j + 1) * length) / bays
      const mid = (from + to) * 0.5
      // Tension rail, twin curtain-wall fins and a warm recessed lamp.
      for (const d of [from, mid]) {
        y.pipe(frame, p(d, -11), p(d, -9.79), 0.057)
        y.pipe(frame, p(d, -18), p(d, -11.54), d === from ? 0.15 : 0.068)
      }
      lamps.pipe(0xffc47a, p(from + 0.65, -11.36), p(mid - 0.42, -11.36), 0.065, 4)
      if (length < 18) continue
      y.pipe(frame, p(mid, -10.96, 4.63), p(mid, -2.1, 4.63), 0.39, 6)
      for (const stop of [from, to]) {
        y.pipe(steel, p(mid, -9.6, 4.63), p(stop, -1.73, 3.96), 0.198, 5)
      }
      y.pipe(dark, p(from, -5.4, 4.52), p(to, -5.4, 4.52), 0.14)
    }
  }
  // Maintenance catwalks, bus ducts and louvred heat exchangers.
  for (const side of [-1, 1]) {
    for (let j = -1; j <= 1; j++) {
      const x = side * 16.7,
        z = 8.7 * j
      y.slab(dark, x, -7.35, z, 2.1, 7.2, 7.9, 0.27)
      for (let n = 0; n < 7; n++) {
        y.slab(frame, x + side * 1.15, -9.47 + n * 0.66, z, 0.45, 0.2, 7.43)
      }
      for (const d of [-0.35, 0.35]) {
        const px = side * (19.44 + d)
        y.pipe(frame, [px, -8.16, z - 4.35], [px, -8.16, z + 4.35], 0.24, 7)
      }
      const px = j * 11
      y.slab(frame, px, -10.1, side * 26.9, 7.6, 1.78, 2.83, 0.25)
      y.slab(dark, px, -9.13, side * 26.9, 7.28, 0.17, 2.53, 0.21)
      for (let k = -6; k <= 6; k++) {
        y.slab(steel, px + k * 0.51, -8.97, side * 26.9, 0.13, 0.16, 2.4)
      }
      for (const k of [-1, 1]) {
        y.pipe(steel, [px + k * 3.22, -10.8, side * 24.5], [px + k * 3.22, -10.8, side * 25.7], 0.29)
      }
    }
    for (let j = -2; j <= 2; j++) {
      const z = j * 7.1
      y.slab(dark, side * 25.5, -10.08, z, 2.09, 1.8, 6.39, 0.28)
      y.slab(frame, side * 25.5, -9.08, z, 2.47, 0.29, 6.54, 0.21)
      y.slab(0x9f4127, side * 26.61, -9.61, z, 0.11, 0.22, 5.94)
    }
  }
}

function floodBanks(saddle: Yard, yoke: Yard, lens: Lens) {
  for (const x of [-13.6, 13.6]) {
    for (const side of [-1, 1]) {
      const z = side * (27 + 1.31 / 2 + 0.12)
      saddle.slab(0x52616d, x, -0.24, z, 1.55, 0.47, 1.31, 0.18)
      yoke.slab(0x363c42, x, 0.16, z, 1.23, 0.31, 0.71, 0.13)
      yoke.slab(0x8d9799, x, 0.49, z, 1.04, 0.47, 0.37, 0.08)
      yoke.slab(0x19262e, x, 0.49, z - side * 0.205, 0.92, 0.38, 0.084, 0.05)
      yoke.slab(0x515a5f, x, 0.754, z - side * 0.15, 1.17, 0.047, 0.58, 0.054)
      for (const dx of [-0.55, 0.55]) {
        yoke.slab(0x6f7d89, x + dx, 0.39, z, 0.07, 0.52, 0.31, 0.039)
      }
      for (const dx of [-0.275, 0, 0.275]) {
        lens(x + dx, 0.49, z - side * 0.25, 0.178, 0xffefd0, 1.69)
      }
    }
  }
}

export const roofModel = locationModel((lens) => {
  const platform = new Yard(),
    details = new Yard()
  const perimeter = roofPlan
  const base = outline(0, 0, 42.7, 48.7, 4)
  const cap = padBase(platform, base, perimeter, -2.91, -0.77, -0.04, 0x293944, 0x66737b)
  platform.section(0x273445, -11, -2.91, outline(0, 0, 32, 36, 5))
  for (let i = 0; i < perimeter.length; i++) {
    const [x, z] = perimeter[i],
      [ex, ez] = perimeter[(i + 1) % perimeter.length]
    const length = Math.hypot(ex - x, ez - z)
    const dx = (ex - x) / length,
      dz = (ez - z) / length
    const count = Math.ceil(length / 4)
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count
      const px = x + (ex - x) * t,
        pz = z + (ez - z) * t
      const lx = px - dz * 0.36,
        lz = pz + dx * 0.36
      platform.pipe(
        0x545f69,
        [px + dz * 2.6, -4, pz - dx * 2.6],
        [px - dz * 0.92, -0.45, pz + dx * 0.92],
        0.17,
      )
      platform.slab(0x606b72, lx, -0.14, lz, 0.48, 0.43, 0.49, 0.07)
      details.slab(0x252e37, lx, 0.11, lz, 0.37, 0.12, 0.38, 0.08)
      lens(lx, 0.215, lz, 0.17, 0x86f7c1, 1.48)
    }
    // Emergency catch net below the lip with its outer tension rail.
    for (let k = 1; k <= 5; k++) {
      const t = 0.3 * k
      platform.pipe(
        k === 5 ? 0x938574 : 0x525a5e,
        [x - t * dz, -0.52, z + t * dx],
        [ex - t * dz, -0.52, ez + t * dx],
        k === 5 ? 0.061 : 0.025,
      )
    }
  }
  obstruction(platform, details, lens, -18.5, -28, 5.9)
  obstruction(platform, details, lens, 16.1, 28, 4.2)
  floodBanks(platform, details, lens)
  const lamps = new Yard()
  const structure = platform.indexCount
  terrace(platform, lamps)
  return { cap, structure, platform: platform.geometry(), lamps: lamps.geometry(), details: details.geometry() }
})
