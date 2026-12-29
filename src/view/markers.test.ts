import * as T from 'three'
import { expect, test } from 'vitest'
import { bearingAngle, markerLayout, silhouette } from './markers'
import { Pilot } from './pilot'

test('the edge pointer stays on the same bearing when a missed module crosses behind the lens', () => {
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
  camera.rotateZ(0.71)
  camera.updateMatrixWorld()
  for (const z of [-1, -0.06, 0.06, 1]) {
    const p = new T.Vector3(-3, 2, z).project(camera)
    const angle = bearingAngle({ x: 640 * (1 + p.x), y: 360 * (1 - p.y), behind: p.z > 1 }, 1280, 720)
    expect(angle).toBeCloseTo(Math.atan2(-2, -3) + 0.71, 6)
  }
})

test('a module label clears its own ring, the pilot and both altitude and sink tapes', () => {
  for (const [w, h] of [
    [1110, 720],
    [1280, 720],
    [1920, 800],
  ]) {
    const markers = markerLayout(w, h, [{ x: w / 2, y: h / 2, radius: 156 }])
    for (const a of [154, 177, 301, w / 2, w - 235, w - 155]) {
      for (const b of [112, 268, h / 2, h - 142]) {
        const label = markers.bearing(a, b, 54)!
        expect(label).toBeDefined()
        const mid = label.x + label.side * 89
        const dx = Math.max(0, Math.abs(mid - a) - 89)
        const dy = Math.max(0, Math.abs(label.y - b) - 26)
        expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(69)
        expect(markers.covered(mid, label.y, 89, 26)).toBe(false)
        expect(Math.min(mid, w - mid) > 260 || Math.abs(label.y - h / 2) >= 128).toBe(true)
      }
    }
  }
})

test('coincident threat, pilot and debris bearings clear the armor, the tapes and each other', () => {
  for (const [w, h] of [
    [1280, 720],
    [1110, 832],
    [1920, 800],
  ]) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8
      const center = markerLayout(w, h, []).pin(a)!
      const disc = { ...center, radius: 68 }
      const labels = markerLayout(w, h, [disc])
      const pins = [labels.pin(a)!, labels.pin(a)!, labels.pin(a)!]
      for (const [j, p] of pins.entries()) {
        expect(p).toBeDefined()
        expect(labels.covered(p.x, p.y + 8, 28, 22)).toBe(false)
        expect(p.x).toBeGreaterThan(190)
        expect(p.x).toBeLessThan(w - 190)
        expect(p.y).toBeGreaterThan(124)
        expect(p.y).toBeLessThan(h - 124)
        for (const q of pins.slice(0, j))
          expect(Math.abs(p.x - q.x) >= 58 || Math.abs(p.y - q.y) >= 40).toBe(true)
      }
    }
  }
})

test('the visor follows the animated boot projection, including during a roll', () => {
  const camera = new T.PerspectiveCamera(55, 16 / 9, 0.05, 6000)
  camera.position.set(1.28, 0.53, 3.9)
  camera.updateMatrixWorld()
  const pilot = new Pilot()
  const mask = silhouette(pilot, camera)
  for (const roll of [0, 0.48, 1.6, 2.44, 4.2]) {
    pilot.pose(0.5, -0.24, 0, 1, 0.14)
    pilot.root.rotation.z = roll
    pilot.root.updateMatrixWorld()
    const markers = markerLayout(1280, 720, mask(1280, 720))
    for (const [sole] of pilot.ankles) {
      const a = sole.localToWorld(new T.Vector3(0, -0.122, 0.042)).project(camera)
      expect(markers.covered(640 * (1 + a.x), 360 * (1 - a.y), 6, 6)).toBe(true)
    }
  }
})

test('secondary cues fade on the near edge of the swept mask while primary labels retain hard clearance', () => {
  const marks = markerLayout(1280, 720, [
    { x: 610, y: 360, radius: 0 },
    { x: 560, y: 360, radius: 32 },
    { x: 322, y: 250, radius: 175 },
  ])
  for (let dx = -4; dx <= 26; dx++) {
    const x = 560 + 32 + 8 + dx
    expect(marks.margin(x, 360, 8, 7)).toBe(Math.min(25, dx))
    expect(marks.covered(x, 360, 8, 7)).toBe(dx < 0)
  }
})
test('rescue range and closing speed move together when the clock blocks both vertical positions', () => {
  const clock = { x: 333, y: 189, w: 165, h: 66 }
  const overlay = markerLayout(1534, 709, [], [clock])
  const pilot = { x: 522, y: 192 }
  expect(overlay.reserved(pilot.x, pilot.y, 17, 23)).toBe(false)
  for (const radius of [12, 25, 36]) {
    const text = overlay.rescue(pilot.x, pilot.y, radius)!
    expect(text.x - text.w).toBeGreaterThan(pilot.x + radius)
    expect(overlay.reserved(text.x, text.y, text.w, text.h)).toBe(false)
  }
  expect(overlay.rescue(780, 300, 12)).toMatchObject({ x: 780, y: 341 })
})

test('the rescue readout yields to the helmet, sleeves and weapon gates on both visor shapes', () => {
  for (const [w, h] of [[1280, 720], [706, 1528]]) {
    const x = w / 2, y = h / 2
    const helmet = { x, y: y + 43, radius: 35 }
    const gate = { x, y: y - 38, w: 23, h: 18 }
    const sleeve = { x: x + 103, y, radius: 42 }
    const markers = markerLayout(w, h, [helmet, sleeve])
    const text = markers.rescue(x, y, 12, [gate])!
    expect(text.x + text.w).toBeLessThan(x - 12)
    expect(markers.covered(text.x, text.y, text.w, text.h)).toBe(false)
    expect(markerLayout(w, h, [{ x, y, radius: 180 }]).rescue(x, y, 12)).toBeUndefined()
  }
})

test('a plate bearing moves away from an active seal caption without losing the closing speed', () => {
  const w = 706,
    h = 1253
  const caption = { x: 148, y: 876, w: 113, h: 16 }
  const a = 288,
    b = 913,
    r = 35
  const options = [
    { x: 570, y: 1005, w: 96, h: 89 },
    { x: 120, y: 1005, w: 90, h: 89 },
  ]
  const base = markerLayout(w, h, [], options).bearing(a, b, r)!
  const layout = markerLayout(w, h, [], [...options, caption])
  expect(layout.reserved(base.x + base.side * 89, base.y, 89, 25)).toBe(true)
  const offset = layout.bearing(a, b, r)!
  expect(layout.reserved(offset.x + offset.side * 89, offset.y, 89, 25)).toBe(false)
})

test('a five-metre pickup clears the boot, compass and race clock as the camera turns', () => {
  for (const [w, h] of [[1280, 720], [706, 1528]]) {
    const x = w / 2
    const boot = { x, y: h - 86, radius: 64 }
    const marks = markerLayout(w, h, [boot])
    const y = marks.intercept(152, [])!
    expect(y).toBeGreaterThan(124)
    expect(marks.covered(x, y, 152, 14)).toBe(false)
    expect(marks.intercept(152, [{ x, y, w: 80, h: 39 }])).not.toBe(y)
  }
})

test('a late debris bearing shifts off both ends of the portrait rescue row', () => {
  const label = { x: 353, y: 557, w: 144, h: 14 }
  for (const side of [-1, 1]) {
    const angle = Math.atan2(535 - 764, side * 162)
    const before = markerLayout(706, 1528, []).pin(angle)!
    expect(Math.abs(before.x - label.x)).toBeLessThan(label.w + 25)
    expect(Math.abs(before.y + 19 - label.y)).toBeLessThan(8)
    const after = markerLayout(706, 1528, []).pin(angle, label)!
    expect(Math.sign(after.x - label.x)).toBe(side)
    expect(Math.abs(after.y + 8 - label.y)).toBeGreaterThanOrEqual(label.h + 25)
  }
})

test('bearing labels and pin locations leave both thumb controls clear', () => {
  const base = markerLayout(1280, 720, [])
  const p = base.pin(0.52)!
  const layout = markerLayout(1280, 720, [], [{ ...p, w: 91, h: 41 }])
  const n = layout.pin(0.52)!
  expect(layout.reserved(p.x, p.y, 15, 15)).toBe(true)
  expect(layout.reserved(n.x, n.y + 8, 28, 22)).toBe(false)
  const mark = layout.bearing(p.x, p.y, 17)!
  expect(layout.reserved(mark.x + mark.side * 89, mark.y, 89, 25)).toBe(false)
})
