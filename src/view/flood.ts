import * as T from 'three'
import { lights, Yard } from './yard'
import type { Flight } from '../sim/flight'

// All optical coordinates are in metres in the flight deck frame. Point
// the recovery projector at the pilot while in range, then the touchdown
// mark. The lens, the scatter integral and the wet highlight share one axis.
export const pivot = new T.Vector3(20.04, 9.318, -62.52)
const spread = 0.031
const intensity = 7300
const { clamp, smoothstep } = T.MathUtils

export function recoveryLight(weather: T.DataTexture, lamp: T.Vector4) {
  const common = {
    floodOrigin: { value: pivot },
    floodAxis: { value: new T.Vector3() },
    floodPower: { value: 0 },
    floodWidth: { value: spread },
  }
  const air = { ...common, floodView: { value: new T.Matrix4() }, airWeather: { value: weather } }
  const head = new T.Group(),
    cradle = new T.Group()
  const source = new T.Vector3(),
    axial = new T.Vector3()
  const observer = new T.Vector3(),
    forward = new T.Vector3()
  function mount(y: Yard, top: T.Group, metal: T.Material) {
    const [x, h, z] = pivot.toArray()
    // Port side of the aft-facing signal bridge, below the flight cab.
    const fork = new Yard()
    y.slab(0x535f63, x, 8.014, z - 0.657, 2.28, 0.203, 3.42, 0.231)
    y.pipe(0x303940, [x, h - 1.213, z], [x, h - 0.83, z], 0.74, 20)
    fork.pipe(0x687376, [0, -0.83, 0], [0, -0.71, 0], 0.79, 20)
    for (const side of [-1, 1]) {
      const dx = side * 0.594
      y.pipe(0x495157, [x + dx, h - 1.37, z - 0.14], [x + dx + 1.2, h - 3.48, z - 4.48], 0.095, 8)
      y.pipe(0x262b2f, [x + dx, h - 1.45, z - 0.14], [x + dx + 0.51, h - 1.46, z - 2.93], 0.078, 8)
      fork.slab(0x424849, dx, -0.37, 0, 0.125, 0.915, 0.33, 0.041)
      fork.pipe(0x697179, [side * 0.443, 0, 0], [side * 0.72, 0, 0], 0.162, 12)
    }
    const shroud = new Yard(),
      glass = new Yard()
    shroud.turn(
      0,
      0,
      [
        [0, -0.56, 0x464a50],
        [0.264, -0.56, 0x464a50],
        [0.445, -0.363, 0x667175],
        [0.445, 0.258, 0x323639],
        [0.49, 0.29, 0x9ca5a7],
        [0.49, 0.392, 0x333e40],
        [0.455, 0.412, 0x8c989d],
        [0.451, 0.67, 0x252729],
        [0.435, 0.67, 0x7c8987],
        [0.431, 0.367, 0x181a1e],
        [0.38, 0.343, 0x909388],
      ],
      32,
    )
    glass.turn(
      0,
      0,
      [
        [0.386, 0.366, 0xc2d8ef],
        [0, 0.383, 0xe7f5ff],
      ],
      32,
    )
    for (let i = 0; i < 5; i++) {
      const z = -0.32 + i * 0.089
      shroud.turn(
        0,
        0,
        [
          [0.445, z, 0x172027],
          [0.491, z + 0.01, 0x161f24],
          [0.491, z + 0.032, 0x768082],
          [0.445, z + 0.032, 0x343438],
        ],
        24,
      )
    }
    shroud.flush(head, metal)
    const optical = lights(0xffffff, 1)
    const lens = glass.flush(head, optical)
    // The grazing view in standing water sees less of the collimated
    // core than a pilot in the beam. Evaluate for each camera separately.
    lens.onBeforeRender = (_renderer, _scene, camera) => {
      observer.setFromMatrixPosition(camera.matrixWorld).sub(source).normalize()
      forward.setFromMatrixColumn(head.matrixWorld, 2)
      const facing = Math.max(0, observer.dot(forward))
      optical.color.setScalar(0.22 + (common.floodPower.value / intensity) * (1.7 + 18.3 * facing ** 41))
    }
    fork.flush(cradle, metal)
    cradle.position.copy(pivot)
    cradle.add(head)
    top.add(cradle)
    return head
  }
  function update(
    s: Flight,
    ship: T.Group,
    camera: T.PerspectiveCamera,
    level: number,
    menu: boolean,
    tracked: boolean,
  ) {
    const enabled = !menu && !s.run.site && ship.visible && level < 520
    cradle.visible = enabled
    common.floodPower.value = enabled ? intensity * (1 - smoothstep(level, 305, 520)) : 0
    lamp.w = 0
    if (!enabled) return
    ship.updateWorldMatrix(true, false)
    const inverse = air.floodView.value.copy(ship.matrixWorld).invert()
    const axis = common.floodAxis.value
    source.copy(pivot).applyMatrix4(ship.matrixWorld)
    if (tracked && s.mission?.phase === 'deck') {
      // The simulation keeps the pilot at the world origin. Clamp the physical
      // traverse limits before computing how much of the beam reaches the suit.
      axis.setFromMatrixPosition(inverse)
      axis.set(clamp(axis.x, -19, 16), clamp(axis.y + 0.12, 1.05, 107), clamp(axis.z, -28, 32))
      axis.sub(pivot).normalize()
      axial.copy(axis).transformDirection(ship.matrixWorld)
      const along = -source.dot(axial)
      const width = 0.39 + spread * Math.max(0, along)
      const error = axial.multiplyScalar(along).add(source).lengthSq() / (width * width)
      const gain = along <= 0 ? 0 : (1 - smoothstep(error, 0.02, 1)) * (1 - smoothstep(along, 112, 182))
      lamp.set(source.x, source.y, source.z, common.floodPower.value * gain)
    } else axis.set(0, 1.05, 0).sub(pivot).normalize()
    cradle.rotation.y = Math.atan2(axis.x, axis.z)
    head.rotation.x = -Math.asin(axis.y)
    inverse.multiply(camera.matrixWorld)
  }
  return { common, air, mount, update }
}

export type RecoveryLight = ReturnType<typeof recoveryLight>
