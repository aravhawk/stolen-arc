import * as T from 'three'
import { gaugeHeight } from './scales'
import type { Pilot } from './pilot'

type Point = { x: number; y: number }
type Disc = Point & { radius: number }
type Box = Point & { w: number; h: number }

// Perspective reverses both axes when a contact falls behind the eye.
// Keep its true screen bearing even as the orbit rolls past vertical.
export function bearingAngle(p: Point & { behind: boolean }, w: number, h: number) {
  const sign = p.behind ? -1 : 1
  return Math.atan2(sign * (p.y - h / 2), sign * (p.x - w / 2))
}

// Use the bones from this frame, including the articulated wrists and
// ankles. Storing bounds in display space also works at reduced resolution.
export function silhouette(pilot: Pilot, camera: T.PerspectiveCamera) {
  const bones: [T.Object3D, number][] = [
    [pilot.head, 0.2],
    [pilot.torso, 0.325],
    ...pilot.legs.map((p): [T.Object3D, number] => [p, 0.185]),
    ...pilot.arms.map((p): [T.Object3D, number] => [p, 0.159]),
    ...[0, 1, 5, 6].map((index): [T.Object3D, number] => [pilot.bones[index], 0.125]),
    ...pilot.wrists.map(([p]): [T.Object3D, number] => [p, 0.141]),
    ...pilot.ankles.map(([p]): [T.Object3D, number] => [p, 0.221]),
  ]
  const p = new T.Vector3()
  const discs = bones.map(() => ({ x: 0, y: 0, radius: 0 }))
  return (w: number, h: number, inside = false, origin?: Point) => {
    const focal = (h * camera.projectionMatrix.elements[5]) / 2
    const cx = origin?.x ?? w / 2
    const cy = origin?.y ?? h / 2
    for (let i = 0; i < bones.length; i++) {
      const [joint, r] = bones[i]
      p.setFromMatrixPosition(joint.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
      const d = discs[i]
      d.radius = (!inside || i >= 2) && p.z < -0.05 ? (focal * r) / -p.z + 7 : 0
      p.applyMatrix4(camera.projectionMatrix)
      d.x = cx + (p.x * w) / 2
      d.y = cy - (p.y * h) / 2
    }
    return discs
  }
}

export function markerLayout(
  w: number,
  h: number,
  armor: readonly Disc[],
  controls: readonly Box[] = [],
) {
  function reserved(x: number, y: number, rx: number, ry: number) {
    for (const control of controls)
      if (Math.abs(x - control.x) < control.w + rx && Math.abs(y - control.y) < control.h + ry) return true
    return false
  }
  const gaugeY = gaugeHeight(w, h, controls[0]?.y)
  const placed: Point[] = []
  const rx = Math.max(1, w / 2 - 191),
    ry = Math.max(1, h / 2 - 125)
  // Secondary optics fade in the last few pixels before occlusion.
  // Ordinary label queries only need a yes/no answer at the silhouette.
  function margin(x: number, y: number, rx: number, ry: number, limit = 25) {
    if (controls.length && reserved(x, y, rx, ry)) return -1
    let gap = limit
    for (const d of armor) {
      const a = Math.max(0, Math.abs(x - d.x) - rx)
      const b = Math.max(0, Math.abs(y - d.y) - ry)
      const square = a * a + b * b
      if (square < (d.radius + gap) ** 2 && d.radius > 0) {
        if (!limit) return -1
        gap = Math.sqrt(square) - d.radius
        if (gap <= 0) return gap
      }
    }
    return gap
  }
  function covered(x: number, y: number, rx: number, ry: number) {
    return margin(x, y, rx, ry, 0) < 0
  }
  // Try the far side of the bearing first. At the edges, turn the
  // leader inward or lift it over the tapes. Never clamp the text back
  // across its own ring, even when it sits on the viewport boundary.
  function bearing(a: number, b: number, radius: number) {
    const outward = a < w / 2 ? -1 : 1
    const vertical = b > h / 2 + 60 ? -1 : 1
    const half = 89
    const margin = Math.min(57, 0.05 * w)
    for (const step of [37, -44, 93, -97, 148, -150, 218, -220, 280, -280]) {
      for (const side of [outward, -outward]) {
        const x = Math.max(margin + half, Math.min(w - margin - half, a + side * (radius + 21 + half)))
        const y = Math.max(132, Math.min(h - 149, b + step * vertical))
        const dx = Math.max(Math.abs(x - a) - half, 0)
        const dy = Math.max(Math.abs(y - b) - 26, 0)
        if (dx * dx + dy * dy < (radius + 15) ** 2) continue
        if (Math.min(x, w - x) < 172 + half && Math.abs(y - gaugeY) < 128) continue
        if (covered(x, y, half + 9, 31)) continue
        return { x: x - half * side, y, side }
      }
    }
  }
  // Keep both lines of the rescue readout together. A pilot passing the
  // side of the race clock can have both vertical positions occluded.
  function rescue(x: number, y: number, radius: number, blocked: readonly Box[] = []) {
    const half = 72
    function clear(a: number, b: number) {
      const edge = Math.min(a, w - a) - half
      if (edge < 12 || b < 140 || b > h - 108) return false
      if (edge < 174 && Math.abs(b - gaugeY) < 136) return false
      if (covered(a, b, half + 6, 24)) return false
      if (blocked.some((p) => Math.abs(a - p.x) < half + p.w + 5 && Math.abs(b - p.y) < p.h + 24))
        return false
      return !placed.some((p) => Math.abs(a - p.x) < half + 28 && Math.abs(b - p.y - 8) < 42)
    }
    const low = y + radius + 29
    const high = y - radius - 27
    if (clear(x, low)) return { x, y: low, w: half, h: 20 }
    if (clear(x, high)) return { x, y: high, w: half, h: 20 }
    for (const side of [1, -1]) {
      const a = x + side * (radius + 16 + half)
      for (const b of [y, low, high]) if (clear(a, b)) return { x: a, y: b, w: half, h: 20 }
    }
  }
  // The last metres of a catch use one wide line. In portrait the
  // approaching pilot and the boots sweep across the lower half.
  function intercept(half: number, blocked: readonly Box[]) {
    const x = w / 2
    const rows = h > w ? [gaugeY + 155, 158, h - 86] : [h - 86, 147, h - 126]
    for (const y of rows) {
      if (covered(x, y, half + 8, 14)) continue
      if (blocked.some((p) => Math.abs(x - p.x) < half + p.w + 5 && Math.abs(y - p.y) < p.h + 14)) continue
      return y
    }
  }
  // Slide the label and arrow around a rounded viewport boundary, while
  // retaining the true bearing indicated by the arrow. Keep the top row
  // clear for the compass and the outer strips for the two tapes.
  function pin(angle: number, readout?: Box) {
    for (let n = 0; n <= 26; n++) {
      const theta = angle + Math.ceil(n / 2) * (n % 2 ? -1 : 1) * 0.061
      const u = Math.cos(theta),
        v = Math.sin(theta)
      const k = ((u / rx) ** 8 + (v / ry) ** 8) ** (-1 / 8)
      const x = w / 2 + k * u,
        y = h / 2 + k * v
      if (covered(x, y + 8, 28, 22)) continue
      // Wreckage bearings arrive after a rescue has claimed its row.
      // Slide the arrow and range together, preserving the true angle.
      if (readout && Math.abs(x - readout.x) < readout.w + 34 && Math.abs(y + 8 - readout.y) < readout.h + 25)
        continue
      if (placed.some((p) => Math.abs(p.x - x) < 58 && Math.abs(p.y - y) < 40)) continue
      const p = { x, y }
      placed.push(p)
      return p
    }
  }
  return { covered, pin, bearing, margin, reserved, rescue, intercept, gaugeY }
}
