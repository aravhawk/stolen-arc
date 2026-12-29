import { stencil } from './stencil'
import { outline, type Plan, type Yard } from './yard'

// Both tracks run forward (negative deck Z). Stagger the holdbacks to
// keep each blast deflector clear of its neighbour's staging position.
export const track = { offset: 7.25, starboard: -132, port: -126, length: 105 }
const lanes = [
  { number: 1, x: track.offset, z: track.starboard },
  { number: 2, x: -track.offset, z: track.port },
]

// Keep the inset lamps on steel as the deck widens around the lifts
// and contracts to the bow. Use the same stations for the edge paint.
export function outboard(plan: Plan, side: number, z: number) {
  if (z > -41) return side * (z > 30 ? 25.8 : 28.07)
  for (let i = 0; i < plan.length; i++) {
    const [x0, z0] = plan[i],
      [x1, z1] = plan[(i + 1) % plan.length]
    if (side * x0 < 0 || z0 === z1) continue
    const t = (z - z0) / (z1 - z0)
    if (t < 0 || t > 1) continue
    const edge = x0 + t * (x1 - x0) - side * 1.1
    return side * 28.07 + (edge - side * 28.07) * Math.min(1, (-z - 41) / 14)
  }
  throw Error('Flight deck station outside the hull')
}

function elevator(c: CanvasRenderingContext2D, x: number, z: number, w: number, d: number) {
  c.save()
  c.translate(x, z)
  function rim(inset: number) {
    c.beginPath()
    for (const [u, v] of outline(0, 0, w - inset * 2, d - inset * 2, 1.36)) c.lineTo(u, v)
    c.closePath()
  }
  rim(0)
  c.fillStyle = '#191d20'
  c.fill()
  c.strokeStyle = '#070807'
  c.lineWidth = 0.37
  c.stroke()
  c.lineWidth = 0.11
  c.strokeStyle = '#666761'
  rim(0.24)
  c.stroke()
  rim(0.47)
  c.strokeStyle = '#dbac57'
  c.setLineDash([1.86, 0.43])
  c.lineWidth = 0.21
  c.stroke()
  for (const side of [-1, 1]) {
    for (let j = -3; j <= 3; j++) {
      c.fillStyle = '#0a0c0f'
      c.fillRect((w / 2 - 0.87) * side - 0.19, j * 2.14 - 0.41, 0.38, 0.82)
      c.fillStyle = '#6a7173'
      c.fillRect((w / 2 - 0.87) * side - 0.064, j * 2.14 - 0.34, 0.128, 0.68)
    }
    c.fillStyle = '#0d1214'
    c.fillRect(side * w * 0.17, -d * 0.45, 0.093, d * 0.9)
  }
  c.restore()
}

// Bake flush covers into the wet non-skid so they pick up exactly the
// same standing water, reflections, wear and mip filtering as the deck.
export function paintLaunchLanes(c: CanvasRenderingContext2D, plan: Plan) {
  elevator(c, -27.3, -97, 20, 22)
  elevator(c, 23.3, -115, 16.5, 21)
  for (const { number, x, z } of lanes) {
    c.save()
    c.translate(x, z)
    const { length } = track
    c.fillStyle = '#070a0c'
    c.fillRect(-0.56, -length, 1.12, length + 2.14)
    for (const side of [-1, 1]) {
      const rail = side * 0.28
      c.fillStyle = '#676b68'
      c.fillRect(rail - 0.18, -length, 0.36, length + 1.96)
      c.fillStyle = '#abb1ac'
      c.fillRect(side * 0.13 - 0.052, -length, 0.104, length + 2.04)
      for (let y = 0; y > -length; y -= 2.6) {
        c.fillStyle = '#14171b'
        c.fillRect(rail - 0.18, y, 0.36, 0.081)
        c.fillRect(rail - 0.078, y - 0.31, 0.156, 0.152)
      }
      // The main tyres scrub into line behind the shuttle.
      const grime = c.createLinearGradient(0, -length, 0, 16)
      grime.addColorStop(0, 'rgba(0,0,0,.04)')
      grime.addColorStop(0.93, 'rgba(0,0,0,.55)')
      grime.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = grime
      c.fillRect(side * 1.93 - 0.29, -length, 0.58, length + 16)
    }
    c.strokeStyle = '#d6d4c8'
    stencil(c, number, 0, 7.5, 2.34)
    // Six flush, hinged deflector leaves aft of the exhausts.
    c.translate(0, 20.6)
    c.fillStyle = '#0b0d0e'
    c.fillRect(-6.33, -2.7, 12.66, 5.4)
    c.lineWidth = 0.22
    c.setLineDash([1.07, 1.07])
    c.strokeStyle = '#c94a28'
    c.strokeRect(-6.57, -2.96, 13.14, 5.92)
    c.lineDashOffset = 1.07
    c.strokeStyle = '#d9d4bc'
    c.strokeRect(-6.57, -2.96, 13.14, 5.92)
    for (let i = -3; i < 3; i++) {
      const u = i * 2.05
      c.fillStyle = i % 2 ? '#414448' : '#393d42'
      c.fillRect(u + 0.056, -2.53, 1.94, 5.06)
      for (const v of [-2.5, 2.33]) {
        c.fillStyle = '#818480'
        c.fillRect(u + 0.3, v, 1.45, 0.16)
      }
      c.fillStyle = '#242628'
      for (let j = 0; j < 4; j++) c.fillRect(u + 0.44 + j * 0.398, -2.19, 0.081, 4.38)
    }
    c.restore()
  }
  c.save()
  c.strokeStyle = '#e3e1d6'
  for (const side of [-1, 1]) {
    for (const offset of [-0.08, 0.23]) {
      c.lineWidth = offset < 0 ? 0.083 : 0.263
      c.beginPath()
      for (let z = -41; z >= -246; z--) c.lineTo(outboard(plan, side, z) + side * offset, z)
      c.stroke()
    }
  }
  c.restore()
}

export function launchGear(frame: Yard) {
  for (const { x, z } of lanes) {
    const dark = 0x171f24,
      steel = 0x767976
    // A removable end cover, lifting eyes and a captive roller. The
    // raised lip sits on the runners, leaving the strip of water between.
    frame.section(dark, 0, 0.026, outline(x, z + 2.09, 1.137, 0.61, 0.11))
    frame.section(
      0x454b4b,
      0.024,
      0.057,
      outline(x, z + 2.09, 1.04, 0.529, 0.1),
      outline(x, z + 2.09, 0.95, 0.447, 0.083),
    )
    frame.slab(dark, x, 0.059, z + 2.12, 0.39, 0.007, 0.168, 0.06)
    frame.slab(steel, x, 0.068, z + 2.128, 0.31, 0.026, 0.068)
    frame.section(dark, 0, 0.045, outline(x, z, 0.56, 2.39, 0.22))
    frame.section(steel, 0.043, 0.118, outline(x, z, 0.41, 1.86, 0.12), outline(x, z, 0.33, 1.61, 0.09))
    for (const side of [-1, 1]) {
      const u = x + side * 0.121
      frame.slab(0x393f41, x + side * 0.219, 0.067, z, 0.081, 0.055, 1.43, 0.027)
      for (let i = -2; i <= 2; i++)
        frame.slab(0xaeb0aa, x + side * 0.222, 0.101, z + i * 0.297, 0.049, 0.02, 0.058)
      for (const v of [-1, 1]) {
        const f = x + side * 0.388,
          aft = z + 2.09 + v * 0.14
        frame.slab(dark, f, 0.059, aft, 0.124, 0.011, 0.108, 0.032)
        frame.pipe(steel, [f, 0.063, aft], [f, 0.094, aft], 0.041, 6)
      }
      frame.section(
        0x3c4547,
        0.11,
        0.291,
        outline(u, z, 0.093, 0.83, 0.027),
        outline(u, z + 0.11, 0.076, 0.47, 0.023),
      )
      frame.pipe(steel, [u - 0.085, 0.213, z + 0.093], [u + 0.085, 0.213, z + 0.093], 0.076, 10)
      frame.slab(0xc98b37, u, 0.299, z + 0.12, 0.081, 0.023, 0.32)
    }
    frame.slab(dark, x, 0.12, z, 0.151, 0.012, 1.442)
    for (let j = 0; j < 4; j++) frame.slab(0x626561, x, 0.127, z + 0.279 + j * 0.117, 0.128, 0.027, 0.042)
    frame.pipe(0xb4b4ac, [x - 0.23, 0.206, z + 0.1], [x + 0.23, 0.206, z + 0.1], 0.048, 9)
  }
}
