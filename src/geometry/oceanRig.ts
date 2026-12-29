import { rigPlan } from '../sim/footprint'
import { locationModel, padBase } from './sites'
import { cranes, derrick, flareLine, Tubes, type Rig } from './derrick'
import { circle, outline, type Vec, Yard } from './yard'

const oxide = 0xb74726,
  red = 0xff431a,
  ivory = 0xe4e4d4,
  yellow = 0xffb928,
  zinc = 0x97a7ad,
  plate = 0x4e626a,
  shadow = 0x233239,
  coal = 0x111a21,
  sodium = 0xffaf45,
  daylight = 0xb4edff

function helideck({ steel, fittings, tubes, glass, lens }: Rig) {
  // The safety-net outriggers are below the flush upper face. Edge
  // lamps sit on the ends of the transverse beams, outside the octagon.
  const rim = rigPlan
  const base = outline(0, 0, 33.3, 33.3, 9.79)
  const cap = padBase(steel, base, rim, -1.39, -0.22, -0.041, shadow, yellow)
  for (let i = 0; i < 8; i++) {
    const [x, z] = rim[i],
      [u, v] = rim[(i + 1) % 8]
    const edge = (t: number, extension: number, y: number): Vec => [
      (x + (u - x) * t) * (1 + extension / 17),
      y,
      (z + (v - z) * t) * (1 + extension / 17),
    ]
    for (let j = 0; j < 5; j++) {
      const t = j / 5,
        p = edge(t, 0.36, -0.18)
      const exit = i === 7 && j >= 2 && j <= 3
      if (exit) continue
      tubes.pipe(plate, edge(t, -0.52, -1.14), edge(t, 1.39, -0.39), 0.078)
      tubes.pipe(zinc, edge(t, -0.31, -0.3), edge(t, 1.39, -0.39), 0.061)
      fittings.slab(coal, ...p, 0.49, 0.44, 0.49, 0.07)
      glass.slab(0x38ffa2, p[0], 0.068, p[2], 0.19, 0.087, 0.19)
      lens(p[0], 0.134, p[2], 0.225, 0x52ffbf, 2.04)
    }
    if (i === 7) continue
    for (let j = 1; j <= 7; j++)
      tubes.pipe(
        j === 7 ? yellow : plate,
        edge(0, j * 0.198, -0.39),
        edge(1, j * 0.198, -0.39),
        j === 7 ? 0.052 : 0.019,
      )
    for (let j = 0; j < 30; j++) tubes.pipe(plate, edge(j / 30, 0, -0.39), edge(j / 30, 1.39, -0.39), 0.014)
  }
  // Two deep, tapered cantilever trusses transfer bending moments to
  // the primary columns instead of putting a column under the pad.
  for (const side of [-1, 1]) {
    const x = side * 6.8
    steel.pipe(plate, [x, -1.72, 15], [x, -1.72, -30], 0.61, 8)
    steel.pipe(oxide, [x, -2, 15], [x, -16.58, -25], 0.63, 8)
    steel.pipe(oxide, [x, -5.53, 5.3], [side * 24, -17.3, -33], 0.71, 8)
    for (let i = 0; i < 8; i++) {
      const z = 15 - i * 5
      tubes.pipe(zinc, [x, -1.7, z], [x, -3.82 - i * 1.82, z - 5], 0.32)
      tubes.pipe(plate, [x, -1.7, z - 5], [x, -3.82 - i * 1.82, z - 5], 0.35)
      tubes.pipe(plate, [x, -1.71, z], [-x, -1.71, z - 5], 0.21)
      tubes.pipe(plate, [x, -2, z], [x * 2.26, -1.13, Math.max(-7, Math.min(7, z))], 0.26)
    }
  }
  for (let j = 0; j < 16; j++) {
    const y = -0.21 - 0.315 * j
    fittings.slab(plate, 0, y, -17.22 - j * 0.4, 3.42, 0.32, 0.435)
    fittings.slab(yellow, 0, y + 0.12, -17.01 - j * 0.4, 3.42, 0.069, 0.034)
  }
  for (const x of [-1.67, 1.67]) {
    tubes.pipe(shadow, [x, -0.68, -17], [x, -5.64, -23.62], 0.2)
    tubes.pipe(yellow, [x, 0.96, -17.2], [x, -3.9, -23.6], 0.054)
    for (let i = 0; i < 5; i++)
      tubes.pipe(yellow, [x, -0.46 - i * 1.21, -17.2 - i * 1.6], [x, 0.96 - i * 1.21, -17.2 - i * 1.6], 0.061)
  }
  return cap
}

function jacket({ steel, tubes, lens }: Rig) {
  for (const side of [-1, 1]) {
    const x = side * 25
    steel.slab(oxide, x, -57.23, -58.5, 15.5, 9.3, 70, 5.9)
    for (const z of [-35, -82]) {
      const leg = circle(x, z, 6.46, 24)
      steel.section(shadow, -52, -43.1, leg)
      steel.section(oxide, -43.1, -22, leg)
      steel.section(plate, -22, -17, leg, circle(x, z, 8.48, 24))
      for (const h of [-42.1, -38.8, -25.8]) steel.section(yellow, h, h + 1.25, circle(x, z, 6.52, 24))
      for (const dx of [-3.3, 0, 3.3]) {
        const a = x + dx
        tubes.pipe(plate, [a, -49, z + 6.58], [a, -18, z + 6.58], 0.25)
        for (const h of [-42, -34, -25]) tubes.pipe(shadow, [a, h, z + 6.58], [a, h, z], 0.37)
      }
      steel.pipe(oxide, [x, -19, z], [-x, -44, z], 0.97, 10)
      tubes.pipe(plate, [x, -42.5, z], [-x, -42.5, z], 0.73)
      for (const y of [-24, -40]) lens(x, y, z + 6.95, 0.46, sodium, 1.46)
    }
    for (const z of [-35, -82]) steel.pipe(oxide, [x, -19, z], [x, -44, -117 - z], 1.06, 10)
    tubes.pipe(plate, [x, -28, -35], [x, -28, -82], 0.68)
  }
  for (const h of [-17.8, -11.5, -5.58]) {
    steel.slab(shadow, 0, h - 0.12, -58.5, 74, 0.72, 71, 2.22)
    steel.slab(h === -5.58 ? 0x657473 : plate, 0, h + 0.39, -58.5, 74.39, 0.28, 71.48, 2.46)
    steel.section(oxide, h - 0.19, h + 0.14, outline(0, -58.5, 74.22, 71.18, 2.31), undefined, false)
    tubes.rail(0, h + 0.52, -58.5, 72.7, 70)
    for (const side of [-1, 1]) {
      for (let i = -3; i <= 3; i++) {
        lens(i * 10.28, h - 0.52, -58.5 + side * 35.63, 0.32, i % 3 ? sodium : daylight, 1.66)
        lens(side * 37.14, h - 0.52, -58.5 + i * 10.08, 0.32, sodium, 1.41)
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = -4; i < 4; i++) {
      const x = i * 8.46,
        z = -58.5 + i * 8.26
      tubes.pipe(oxide, [x, -17.4, -58.5 + side * 34], [x, -5.1, -58.5 + side * 34], 0.42)
      tubes.pipe(oxide, [side * 35.4, -17.4, z], [side * 35.4, -5.1, z], 0.49)
      for (let j = 0; j < 2; j++) {
        const h = -17.6 + j * 6.07
        tubes.pipe(oxide, [x, h, -58.5 + side * 34], [x + 8.46, h + 6, -58.5 + side * 34], 0.22)
        tubes.pipe(oxide, [side * 35.4, h, z], [side * 35.4, h + 6, z + 8.26], 0.25)
      }
    }
    for (let i = 0; i < 4; i++) {
      steel.slab(i % 2 ? shadow : plate, side * 24, -11.7, -34 - i * 16, 15.4, 11.45, 13.21, 1)
      tubes.pipe(
        i ? zinc : yellow,
        [side * (31 + i * 0.79), -8, -28],
        [side * (31 + i * 0.79), -8, -91],
        0.32,
      )
    }
  }
}

// Port accommodation module, wheelhouse and a pair of encapsulated
// survival craft hung outboard on davits.
function housing({ steel, fittings, glass, tubes, lens }: Rig) {
  const x = -14.28,
    z = -31.91
  steel.slab(shadow, x, -3.63, z, 19.2, 3.39, 14.5, 0.7)
  steel.slab(0x9ea9a4, x, 2.94, z, 18.74, 10.24, 13.74, 0.46)
  for (let i = 0; i < 4; i++) {
    const y = -2 + i * 3.36
    steel.slab(plate, x, y, z, 21.44, 0.29, 16.33, 0.33)
    fittings.slab(i === 3 ? oxide : shadow, x, y - 0.36, z, 18.79, 0.5, 13.79, 0.49)
    tubes.rail(x, y + 0.13, z, 21.12, 16.1)
    if (i === 3) continue
    for (const side of [-1, 1]) {
      const face = z + side * 6.89
      for (let j = 0; j < 12; j++) {
        const px = x + j * 1.48 - 8.14
        if (j % 3 === 0) {
          tubes.pipe(plate, [px, y, z + side * 7.94], [px, y + 3.28, z + side * 7.94], 0.099)
          const source = i === 1 ? sodium : daylight
          fittings.slab(coal, px, y + 2.98, z + side * 7.87, 0.91, 0.24, 0.39)
          glass.slab(source, px, y + 2.91, z + side * 8.07, 0.73, 0.092, 0.12)
          lens(px, y + 2.93, z + side * 8.14, 0.24, source, 2.06)
        }
        if (j === 2 || j === 9) {
          fittings.slab(plate, px, y + 1.3, face, 1.3, 2.34, 0.23, 0.1)
          fittings.slab(j === 2 ? oxide : zinc, px, y + 1.3, face + side * 0.13, 1.06, 2.18, 0.12, 0.05)
          fittings.slab(coal, px, y + 1.82, face + side * 0.19, 0.5, 0.57, 0.06)
          continue
        }
        if (j > 9 || (i === 0 && j < 2)) {
          fittings.slab(shadow, px, y + 1.71, face, 1.25, 1.31, 0.28, 0.033)
          for (let k = 0; k < 7; k++)
            fittings.slab(plate, px, y + 1.16 + k * 0.18, face + side * 0.21, 1.24, 0.067, 0.22)
          continue
        }
        const window = (j * 3 + 4 * i) % 7
        fittings.slab(coal, px, y + 1.79, face, 1.29, 0.966, 0.18, 0.038)
        fittings.slab(plate, px, y + 2.27, face + side * 0.07, 1.39, 0.109, 0.46)
        if (window !== 1 && window !== 5) {
          glass.slab(
            window === 3 ? 0x426882 : window === 0 ? 0x72481e : 0x965222,
            px,
            y + 1.79,
            face + side * 0.103,
            1.1,
            0.66,
            0.05,
          )
          glass.slab(window === 3 ? daylight : 0xffb865, px, y + 2.03, face + side * 0.135, 0.94, 0.095, 0.05)
        }
      }
      for (let j = 0; j < 7; j++) {
        fittings.slab(shadow, x + side * 9.4, y + 1.68, z - 5.54 + j * 1.87, 0.097, 1.12, 1.3)
        if ((i + j) % 3)
          glass.slab(0x956032, x + side * 9.46, y + 1.68, z - 5.54 + j * 1.87, 0.042, 0.79, 0.91)
      }
    }
    // Switchback steel stairs between the three landings.
    const direction = i === 1 ? -1 : 1
    for (let k = 0; k < 16; k++)
      fittings.slab(zinc, x + 11.52, y + 0.19 + 0.21 * k, z + direction * (k * 0.32 - 2.4), 1.93, 0.11, 0.345)
    for (const sign of [-1, 1]) {
      const px = x + 11.52 + sign * 0.95
      for (const h of [0, 1.17])
        tubes.pipe(
          h ? yellow : plate,
          [px, y + h, z - 2.58 * direction],
          [px, y + 3.36 + h, z + 2.58 * direction],
          h ? 0.048 : 0.14,
        )
      for (let k = 0; k < 4; k++)
        tubes.pipe(
          yellow,
          [px, y + k * 1.12, z + direction * (k * 1.72 - 2.58)],
          [px, y + 1.17 + k * 1.12, z + direction * (k * 1.72 - 2.58)],
          0.041,
        )
    }
    steel.slab(plate, x + 11.52, y + 3.36, z + direction * 3.63, 2.27, 0.28, 2.18)
  }
  steel.slab(shadow, x + 2.1, 8.69, z + 2.8, 12.46, 1.48, 7.32, 0.87)
  steel.section(
    coal,
    9.38,
    11.85,
    outline(x + 2.1, z + 2.8, 12.11, 7.14, 0.79),
    outline(x + 2.1, z + 2.8, 13.3, 7.99, 1.14),
  )
  steel.slab(0xb0bcb9, x + 2.1, 12.01, z + 2.8, 14.13, 0.38, 8.7, 1.2)
  tubes.rail(x + 2.1, 12.21, z + 2.8, 12.76, 7.42, zinc)
  for (const offset of [-2.28, 0.19, 2.66]) {
    const px = x + 2.1 + offset
    steel.slab(plate, px, 12.8, z + 3.1, 2.22, 1.2, 3.9, 0.13)
    for (const dz of [2.21, 4.01]) {
      fittings.section(coal, 13.36, 13.49, circle(px, z + dz, 0.82, 12))
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 0.4
        tubes.pipe(
          zinc,
          [px, 13.5, z + dz],
          [px + 0.78 * Math.sin(a), 13.5, z + dz + 0.78 * Math.cos(a)],
          0.09,
        )
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    const px = x - 3.17 + i * 1.2
    glass.facet(
      i % 4 ? 0x263d48 : 0x5c432b,
      [px, 9.71, z + 6.45],
      [px + 1.06, 9.71, z + 6.45],
      [px + 1.06, 11.55, z + 6.77],
      [px, 11.55, z + 6.77],
    )
    glass.slab(i % 4 ? 0x6697af : 0xffc065, px + 0.51, 11.46, z + 6.77, 0.88, 0.058, 0.08)
    tubes.pipe(plate, [px - 0.041, 9.43, z + 6.45], [px - 0.041, 11.76, z + 6.84], 0.056)
  }
  for (const px of [x - 3.47, x + 7.62]) {
    lens(px, 12.28, z + 5.76, 0.28, red, 5.62, 1)
    fittings.slab(shadow, px, 12.26, z + 5.76, 0.41, 0.24, 0.45)
  }
  for (const px of [x - 6.07, x + 4.71]) {
    steel.section(plate, 8.04, 13.31, circle(px, z - 3.96, 0.92), circle(px, z - 3.96, 0.68))
    for (let i = -3; i < 4; i++) {
      const radome = (k: number) => circle(px, z - 3.96, Math.cos((k * Math.PI) / 8.2) * 1.44, 16)
      steel.section(
        ivory,
        14.17 + Math.sin((i * Math.PI) / 8.2) * 1.44,
        14.17 + Math.sin(((i + 1) * Math.PI) / 8.2) * 1.44,
        radome(i),
        radome(i + 1),
        i === 3,
      )
    }
  }
  const mast = x - 6.73
  steel.pipe(zinc, [mast, 8, z + 3], [mast, 21.4, z + 3], 0.21, 8)
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      const px = mast + side * (2.1 - i * 0.4),
        y = 15.47 + i * 2.6
      tubes.pipe(plate, [mast, y, z + 3], [px, y, z + 3], 0.08)
      tubes.pipe(zinc, [mast, y - 1.1, z + 3], [px, y, z + 3], 0.072)
      tubes.pipe(ivory, [px, y, z + 3], [px, y + 1.41, z + 3], 0.074)
      tubes.pipe(shadow, [px, y, z + 3], [px, y + 3.12, z + 3], 0.024)
    }
  }
  lens(mast, 21.49, z + 3, 0.39, red, 6.74, 1)
  for (const px of [-28.1, -19.83]) {
    steel.loft(
      0xff5521,
      px,
      [
        [-22.84, 2.55, -4.82, -5.17],
        [-22.62, 3.01, -4.19, -5.93],
        [-21.96, 3.63, -3.81, -6.48],
        [-21.37, 3.71, -3.72, -6.61],
        [-20.92, 3.62, -3.91, -6.49],
        [-20.32, 3.19, -4.36, -6.01],
        [-20.14, 2.71, -4.79, -5.4],
        [-20.06, 2.36, -5.08, -5.13],
      ],
      14,
      0.77,
    )
    fittings.slab(shadow, px, -5.23, -20.13, 5.44, 0.12, 0.2, 0.09)
    for (const s of [-1, 1]) {
      const end = px + s * 2.46
      fittings.slab(coal, px + s * 1.23, -4.61, -20.26, 1.64, 0.42, 0.29, 0.14)
      tubes.run(zinc, 0.138, [end, -5.26, -24.34], [end, -2.47, -23.61], [end, -2.47, -21.36])
      tubes.pipe(shadow, [end, -2.47, -21.36], [end, -6.06, -21.32], 0.104)
      tubes.pipe(plate, [end, -5.12, -24.35], [end, -2.47, -21.4], 0.119)
    }
  }
}

// Slug catchers with external bands, bent product lines and walkways
// on the starboard process deck. Individual heights break the roofline.
function processDeck({ steel, fittings, tubes, lens }: Rig) {
  for (const [x, z, h, r] of [
    [25.4, -44, 15.7, 2.56],
    [31.67, -47.8, 22.4, 1.72],
    [32, -38.12, 10.7, 1.89],
    [-27, -56.47, 6.7, 3.6],
    [-27, -65.7, 8.8, 3.6],
  ]) {
    steel.section(zinc, -5, h, circle(x, z, r, 18))
    steel.section(ivory, h + 0.012, h + r * 0.58, circle(x, z, r, 18), circle(x, z, r * 0.41, 18))
    steel.section(plate, h + r * 0.57, h + r, circle(x, z, r * 0.31, 14))
    for (let k = h - 1.82; k > -5; k -= 3.87) {
      fittings.section(plate, k - 0.1, k + 0.1, circle(x, z, r + 0.09, 18))
      if (k < h - 2) continue
      steel.slab(shadow, x, k, z, 2 * r + 1.91, 0.29, 2 * r + 1.91, 0.44)
      tubes.rail(x, k + 0.13, z, r * 2 + 1.61, r * 2 + 1.61)
      lens(x, k - 0.31, z + r + 0.79, 0.34, sodium, 1.62)
    }
    for (const s of [-1, 1]) {
      tubes.run(
        s === 1 ? zinc : oxide,
        0.214,
        [x + s * (r + 0.46), -5, z],
        [x + s * (r + 0.46), h - 0.43, z],
        [x, h - 0.43, z],
      )
      tubes.pipe(yellow, [x + s * 0.41, -5, z + r + 0.31], [x + s * 0.41, h - 0.95, z + r + 0.31], 0.07)
    }
    for (let y = -4.7; y < h - 1.18; y += 0.39)
      tubes.pipe(plate, [x - 0.41, y, z + r + 0.31], [x + 0.41, y, z + r + 0.31], 0.056)
    for (let y = -2; y < h - 1.25; y += 2.9) {
      let p: Vec = [x - 0.58, y, z + r + 0.23]
      for (let i = 1; i <= 6; i++) {
        const next: Vec = [
          x - 0.58 * Math.cos((i * Math.PI) / 6),
          y,
          z + r + 0.23 + 0.58 * Math.sin((i * Math.PI) / 6),
        ]
        tubes.pipe(yellow, p, next, 0.042)
        p = next
      }
    }
    if (h > 12) lens(x, h + r + 0.12, z, 0.34, red, 4.99, 1)
  }
  for (const x of [10.91, 17.5, 24.09]) {
    const h = x === 17.5 ? -0.52 : 0.47
    steel.turn(
      x,
      h,
      [
        [0, -40, plate],
        [1.6, -39.7, zinc],
        [2.42, -38.4, 0xb6bfbc],
        [2.42, -27.87, zinc],
        [2.38, -27.43, zinc],
        [2.19, -27.04, zinc],
        [1.79, -26.61, zinc],
        [1.32, -26.34, zinc],
        [0.89, -26.18, zinc],
        [0.62, -26.13, zinc],
        [0.62, -25.87, plate],
        [0.71, -25.82, shadow],
        [0.71, -25.64, zinc],
        [0, -25.64, plate],
      ],
      32,
    )
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI * 0.2,
        px = x + 0.571 * Math.cos(a),
        py = h + 0.571 * Math.sin(a)
      fittings.pipe(zinc, [px, py, -25.67], [px, py, -25.49], 0.069)
    }
    for (const z of [-37.71, -28]) {
      steel.slab(plate, x, -3.15, z, 5.67, 4.12, 1, 0.36)
      fittings.turn(
        x,
        h,
        [
          [2.39, z - 0.23, plate],
          [2.52, z - 0.21, plate],
          [2.52, z + 0.21, shadow],
          [2.39, z + 0.23, plate],
        ],
        20,
      )
    }
    tubes.run(oxide, 0.33, [x, h, -25.71], [x, h, -24.1], [x, -4.58, -24.1])
    tubes.run(zinc, 0.28, [x, h + 2.2, -33], [x, 4.96, -33], [x + 2.84, 4.96, -33], [x + 2.84, -5, -33])
    for (const y of [-1.2, 2.06])
      tubes.run(
        yellow,
        0.124,
        [x - 1.53, h + y * 0.83, -27.8],
        [x - 1.53, h + y * 0.83, -25.72],
        [x - 2.89, h + y * 0.83, -25.72],
        [x - 2.89, -5, -25.72],
      )
    for (const s of [-1, 1]) {
      fittings.slab(plate, x + s * 2.83, -0.54, -26.74, 0.136, 8.86, 0.21)
      fittings.slab(plate, x + s * 2.83, 3.66, -26.64, 0.58, 0.41, 0.32)
    }
    lens(x + 2.8, 3.61, -26.6, 0.28, daylight, 1.61)
  }
  steel.slab(shadow, 17.47, 3.55, -27.12, 21.48, 0.31, 2.04)
  tubes.rail(17.47, 3.71, -27.12, 21.21, 1.87)
  for (let i = 0; i < 4; i++) {
    const y = 1.51 + i * 0.38
    tubes.run(
      i ? zinc : yellow,
      0.151,
      [5.76, -5, -23.74],
      [5.76, y, -23.74],
      [29.06, y, -23.74],
      [29.06, y, -38],
      [29.06, -5, -38],
    )
  }
  for (const z of [-38, -32.94, -27]) {
    for (const x of [6.43, 27.46]) tubes.pipe(plate, [x, -5.28, z], [x, 5.67, z], 0.165)
    steel.slab(plate, 17, 3.66, z, 21.78, 0.22, 0.4)
  }
  for (let i = 0; i < 7; i++) {
    const z = -34.9 + i * 0.68
    tubes.run(i % 4 ? zinc : oxide, 0.251, [5.81, -5, z], [5.81, 4.02, z], [28.99, 4.02, z], [28.99, -5, z])
  }
  // Laydown racks, drill collars and supply containers.
  for (const z of [-72.64, -80.16, -87.86]) {
    for (let j = 0; j < 14; j++) {
      const pz = z + j * 0.39
      steel.pipe(j % 3 ? plate : oxide, [-23, -3.02, pz], [3.5, -3.02, pz], 0.186, 7)
    }
    for (const x of [-21, -11, 1]) steel.slab(yellow, x, -4.17, z + 2.57, 0.64, 1.94, 5.87)
    for (let j = 0; j < 7; j++) {
      const x = 6.5 + j * 2.77,
        h = 2.53 * ((j % 3) + 1)
      steel.slab([oxide, zinc, plate][j % 3], x, -5.1 + h / 2, z + 2.47, 2.56, h, 6.16, 0.082)
      for (const side of [-1, 1]) fittings.slab(shadow, x + side * 1.04, -5 + h, z + 2.47, 0.082, 0.1, 5.92)
    }
  }
}
export const rigModel = locationModel((lens) => {
  const rig = (): Rig => ({
    steel: new Yard(),
    fittings: new Yard(),
    glass: new Yard(),
    tubes: new Tubes(),
    lens,
  })
  const upper = rig(),
    lower = rig()
  jacket(lower)
  const cap = helideck(lower)
  derrick(upper)
  flareLine(upper)
  housing(upper)
  processDeck(upper)
  const hoist = cranes(upper)
  function build({ steel, glass, fittings, tubes }: Rig) {
    return {
      steel: steel.geometry(),
      glass: glass.geometry(),
      fittings: fittings.geometry(),
      stock: tubes.stock(),
    }
  }
  return { cap, upper: build(upper), lower: build(lower), hoist }
})
