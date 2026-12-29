import { outline, Yard, type Vec } from './yard'

// Cross-deck pendants stand proud of the non-skid on bowed steel
// supports. Each end drops around a grooved sheave into a deck slot.
export const wires = [-14, -19.68, -25.36, -31.04]
const ochre = 0xc3832a,
  gunmetal = 0x39444a,
  dark = 0x171c1e,
  nickel = 0x8a918f,
  rope = 0x1c1b1a
const end = 13.82
const lip = 0.156
const groove = 0.241

export function arrestingGear(y: Yard) {
  for (const z of wires) {
    for (const s of [-1, 1]) {
      const x = end * s
      const at = (a: number, h: number, b = 0): Vec => [x + a * s, h, z + b]
      const path = (a: number): Vec => at(groove * Math.sin(a), lip - groove * (1 - Math.cos(a)))
      for (let j = 0; j < 5; j++) y.pipe(rope, path(j * 0.27), path((j + 1) * 0.27), 0.033, 8)
      y.slab(dark, x, 0.008, z, 1.53, 0.018, 0.92, 0.17)
      const hub = lip - groove
      y.turn(
        x,
        hub,
        [
          [0.093, z - 0.269, dark],
          [0.264, z - 0.269, gunmetal],
          [0.275, z - 0.225, nickel],
          [0.274, z - 0.065, gunmetal],
          [0.202, z - 0.034, nickel],
          [0.202, z + 0.034, dark],
          [0.274, z + 0.065, nickel],
          [0.275, z + 0.225, gunmetal],
          [0.264, z + 0.269, nickel],
          [0.093, z + 0.269, gunmetal],
        ],
        12,
        0,
        Math.PI,
      )
      for (const side of [-1, 1]) {
        const ledge = (w: number, d: number, cut: number) => outline(x, z + 0.352 * side, w, d, cut)
        y.section(gunmetal, 0.012, 0.129, ledge(1.483, 0.249, 0.096), ledge(1.096, 0.197, 0.077))
        y.section(ochre, 0.13, 0.21, ledge(1.094, 0.197, 0.077), ledge(0.879, 0.175, 0.066))
        for (const i of [-1, 0, 1]) {
          const u = i * 0.265
          y.facet(
            dark,
            at(u - 0.09, 0.214, 0.278 * side),
            at(u + 0.04, 0.214, 0.278 * side),
            at(u + 0.116, 0.214, 0.429 * side),
            at(u - 0.014, 0.214, 0.429 * side),
          )
        }
        for (const h of [-0.328, 0.328]) {
          y.pipe(nickel, at(h, 0.209, 0.352 * side), at(h, 0.23, 0.352 * side), 0.036, 6)
        }
      }
      // Threaded pendant terminal and locking collars.
      y.pipe(gunmetal, at(-0.838, lip), at(-0.317, lip), 0.066, 10)
      for (const u of [-0.846, -0.772, -0.423, -0.362])
        y.pipe(nickel, at(u, lip), at(u + 0.041, lip), 0.076, 10)
      for (let i = 0; i < 4; i++) {
        const base = i * end * 0.25
        const spring = (a: number, h: number, b: number): Vec => [(base + a) * s, h, z + b]
        for (let j = 0; j < 3; j++) {
          const wire = (k: number): Vec => spring((k * end) / 12, lip - (k === 0 || k === 3 ? 0 : 0.026), 0)
          y.pipe(rope, wire(j), wire(j + 1), 0.032, 7)
        }
        if (i === 0 && s < 0) continue
        for (const side of [-1, 1]) {
          const pt = (k: number, w: number): Vec =>
            spring(0.065 * w, 0.019 + 0.109 * (1 - k * k), side * (0.045 + 0.38 * k))
          for (let j = 0; j < 3; j++)
            y.facet(nickel, pt(j / 3, -1), pt(j / 3, 1), pt((j + 1) / 3, 1), pt((j + 1) / 3, -1))
          y.slab(gunmetal, base * s, 0.014, z + 0.426 * side, 0.23, 0.028, 0.153, 0.033)
        }
      }
    }
  }
}
