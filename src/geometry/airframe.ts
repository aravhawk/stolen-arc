import { Yard, type Vec } from './yard'

// Coordinates are local to the fuselage, +z through the nose. The same
// station lofts are used for the hostile interceptors and deck aircraft.
export const graphite = 0x19232b,
  black = 0x0b1014,
  soot = 0x303c43,
  skin = 0x55626c,
  bone = 0xa1a79f,
  magnesium = 0x777f80,
  visor = 0x0c1d25,
  stripe = 0xe47c26,
  caution = 0xf4b351,
  red = 0xff3918,
  hot = 0xffdba7,
  white = 0xe4f6ff

type Frame = [z: number, halfBeam: number, top: number, bottom: number, corner: number]
export function keel(y: Yard, color: number, x: number, rows: Frame[]) {
  // Chine height and beam can vary independently from one bulkhead to the
  // next. Narrow bevels run continuously through the nose and shoulder.
  function outline([z, w, top, bottom, r]: Frame): Vec[] {
    const mid = (top + bottom) * 0.5,
      k = (top - bottom) * 0.5
    return [
      [x - w * r, top, z],
      [x + w * r, top, z],
      [x + w, mid + k * 0.39, z],
      [x + w, mid - k * 0.27, z],
      [x + w * 0.68, bottom, z],
      [x - w * 0.68, bottom, z],
      [x - w, mid - k * 0.27, z],
      [x - w, mid + k * 0.39, z],
    ]
  }
  let last = outline(rows[0])
  for (let j = 1; j < rows.length; j++) {
    const next = outline(rows[j])
    for (let i = 0; i < 8; i++) {
      const k = (i + 1) % 8
      y.facet(color, last[i], last[k], next[k], next[i])
    }
    if (j === 1 || j === rows.length - 1) {
      for (let i = 1; i < 7; i++) {
        if (j === 1) y.facet(color, last[0], last[i + 1], last[i])
        if (j === rows.length - 1) y.facet(color, next[0], next[i], next[i + 1])
      }
    }
    last = next
  }
}

// Airfoil sections defined at several spanwise cuts, including dihedral.
type Foil = [x: number, y: number, nose: number, tail: number, halfThickness: number]
export function wing(y: Yard, color: number, sections: Foil[], side: number, lip = magnesium, cant = 0) {
  // The section's thickness is perpendicular to the span, including
  // when a carrier fighter folds the outer panel nearly vertical.
  const lateral = Math.sin(cant)
  const up = Math.cos(cant)
  function at([r, h, n, t, a]: Foil): Vec[] {
    const span = n - t
    const cut = (offset: number, z: number): Vec => [
      side * (r - a * offset * lateral),
      h + a * offset * up,
      z,
    ]
    return [
      cut(0, n),
      cut(0.72, n - 0.064 * span),
      cut(1, n - 0.31 * span),
      cut(0.057, t + 0.044 * span),
      cut(0, t),
      cut(-0.47, t + 0.21 * span),
      cut(-0.85, n - 0.17 * span),
    ]
  }
  let prev = at(sections[0])
  for (let j = 1; j < sections.length; j++) {
    const next = at(sections[j])
    for (let i = 0; i < 7; i++)
      y.facet(i === 0 ? lip : color, prev[i], next[i], next[(i + 1) % 7], prev[(i + 1) % 7])
    prev = next
  }
  for (let i = 1; i < 6; i++) y.facet(lip, prev[0], prev[i], prev[i + 1])
}

export function ordnance(y: Yard, lamp: Yard) {
  y.turn(
    0,
    0,
    [
      [0, -2.6, black],
      [0.29, -2.64, graphite],
      [0.32, -2.14, skin],
      [0.3, 1.76, bone],
      [0.27, 2.09, stripe],
      [0.13, 2.51, soot],
      [0, 2.55, visor],
    ],
    12,
  )
  const spans = [y.indexCount]
  for (let i = 0; i < 4; i++) {
    const c = Math.cos((i * Math.PI) / 2),
      s = Math.sin((i * Math.PI) / 2)
    y.facet(
      soot,
      [c * 0.22, s * 0.22, -1],
      [c * 0.83, s * 0.83, -1.91],
      [c * 0.82, s * 0.82, -2.43],
      [c * 0.22, s * 0.22, -2.19],
    )
    spans.push(y.indexCount)
  }
  lamp.turn(
    0,
    0,
    [
      [0.23, -2.66, hot],
      [0.19, -3.8, hot],
      [0, -5.76, red],
    ],
    12,
  )
  return spans
}
