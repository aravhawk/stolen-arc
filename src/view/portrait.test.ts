import * as T from 'three'
import { expect, test } from 'vitest'
import { chase } from './camera'
import { Pilot } from './pilot'
import { stage } from './stage'

test.each(['debrief', 'impact'] as const)('%s keeps the full pose between the phone controls and score', (shot) => {
  const { s } = stage(shot)!
  const pilot = new Pilot()
  const point = new T.Vector3()
  const normal = new T.Vector3(0, 1, 0)
  const view = new T.Matrix4()
  for (const [width, height, heading] of [[320, 568, 274], [390, 844, 419], [430, 932, 556]]) {
    const area = { top: 66 / height, bottom: heading / height }
    const camera = new T.PerspectiveCamera(55, width / height, 0.05, 6000)
    const rig = chase(camera, false, () => area)
    for (const compression of [0, 0.5, 1]) {
      const time = compression * 4
      rig.update(s, false, time, 1 / 60, 0, shot, compression)
      pilot.pose(0, 0, 0, 1, time)
      pilot.arrest(1, 0, 1)
      if (shot === 'impact') pilot.brace(normal, compression, time)
      else pilot.touchdown(normal, compression, time)
      pilot.root.updateMatrixWorld()
      let top = 1, bottom = 0
      pilot.root.traverseVisible((part) => {
        if (!(part instanceof T.Mesh)) return
        const { position } = part.geometry.attributes
        view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(part.matrixWorld)
        for (let i = 0; i < position.count; i++) {
          const y = (1 - point.fromBufferAttribute(position, i).applyMatrix4(view).y) / 2
          top = Math.min(top, y)
          bottom = Math.max(bottom, y)
        }
      })
      expect(top * height).toBeGreaterThan(area.top * height + 8)
      expect(bottom * height).toBeLessThan(area.bottom * height - 8)
      expect(bottom - top).toBeGreaterThan((area.bottom - area.top) * 0.55)
    }
  }
})
