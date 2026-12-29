import { expect, test } from 'vitest'
import * as T from 'three'
import { Pilot } from './pilot'
import { inspectView } from './armor'

test('the hangar keeps both launchers clear of the upgrade list throughout an orbit', () => {
  const pilot = new Pilot()
  const camera = new T.PerspectiveCamera()
  const assembly = pilot.rails.flatMap((r) => [r.pod, r.track, r.slider])
  expect(assembly).toHaveLength(6)
  pilot.inspect(0, 1.5)
  pilot.root.position.set(0, 0.022, 0)
  const p = new T.Vector3()
  for (const t of [0, 0.25, 0.6, 0.85, 1]) {
    pilot.positionRails(t, 0.36, 1, 0, 12)
    pilot.root.updateMatrixWorld()
    // Revolve a cylinder enclosing each actual mesh. Both heights include
    // the effect of the inspection camera's downward pitch.
    const bounds = assembly
      .filter((o) => o.visible)
      .map((o) => {
        let low = 1,
          high = -1,
          radius = 0
        const pos = o.geometry.attributes.position
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)
          low = Math.min(low, p.y)
          high = Math.max(high, p.y)
          radius = Math.max(radius, Math.hypot(p.x, p.z))
        }
        return { low, high, radius }
      })
    for (const [width, height] of [
      [800, 450],
      [1024, 768],
      [1280, 720],
      [1920, 810],
    ]) {
      camera.aspect = width / height
      let min = 1,
        max = 0
      for (const [zoom, scan] of [
        [0, 0],
        [0.9, 0.45],
        [1, 0],
        [1, 1],
      ]) {
        const center = inspectView(camera, zoom, scan, height, t)
        for (const { low, high, radius } of bounds)
          for (const y of [low, high])
            for (let i = 0; i < 120; i++) {
              const a = (i * Math.PI) / 60
              p.set(center + radius * Math.sin(a), y, radius * Math.cos(a)).project(camera)
              const x = 0.5 + 0.5 * p.x
              min = Math.min(x, min)
              max = Math.max(x, max)
            }
      }
      expect(min).toBeGreaterThan(width <= 900 ? 0.54 : 0.48)
      expect(max).toBeLessThan(0.98)
    }
  }
})
