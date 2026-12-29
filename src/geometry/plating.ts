import type { Yard, Vec } from './yard'

export type Surface = (u: number, v: number, lift: number) => Vec
export function patch(
  y: Yard,
  surface: Surface,
  color: number,
  low: number,
  high: number,
  from: number,
  to: number,
  lift: number,
  n = 8,
  m = 3,
) {
  const rows: Vec[][] = []
  for (let j = 0; j <= m; j++) {
    const row: Vec[] = []
    for (let i = 0; i <= n; i++)
      row.push(surface(low + ((high - low) * i) / n, from + ((to - from) * j) / m, lift))
    rows.push(row)
  }
  y.skin(rows, Array(m).fill(color))
}

// The three edges of a chamfered service panel stay concentric across
// the turn from the leading edge to the upper foil.
export function bevel(
  fn: Surface,
  left: number,
  right: number,
  start: number,
  end: number,
  corner = 0.112,
): Surface {
  return (u, v, h) => {
    const d = Math.max(0, corner + Math.abs(v - 0.5) - 0.5)
    return fn(left + (right - left) * (u + (1 - 2 * u) * d), start + (end - start) * v, h)
  }
}
