import type { DeckSignals } from './signals'
import type { RecoveryLight } from './flood'
import { plan, waterline, underDeck } from './hull'
import { galleries } from './galleries'
import { watchStations } from './watch'
import { bearing, rotatingArray, signalMast, slewingRing } from './mast'
import { arrestingGear } from './arresting'
import * as T from 'three'
import { aftBridge, forwardBridge } from './bridge'
import { squadron } from './squadron'
import { reflectOnDeck } from './reflection'
import { launchGear, outboard } from './catapult'
import { lights, outline, shipSteel, Yard } from './yard'

const plate = 0x414c50,
  hull = 0x303b44,
  steel = 0x697370,
  edge = 0x939998,
  dark = 0x1c272d,
  rubber = 0x11181b
const red = 0xff3514,
  warm = 0xffae4b,
  clear = 0xd9fcff
function island(structure: Yard, lamps: Yard, warning: Yard, glass: Yard) {
  const x = 24,
    z = -81
  const shell = (w: number, d: number, corner = 2, offset = 0) => outline(x + offset, z, w, d, corner)
  structure.section(plate, 0.01, 7.8, shell(13.7, 36, 3.1), shell(11.62, 30, 2.67, 0.2))
  structure.section(hull, 7.8, 17, shell(11.62, 30, 2.67, 0.2), shell(10.7, 25, 3.32, 0.6))
  structure.section(steel, 17, 22.88, shell(10.71, 25, 3.32, 0.6), shell(9.7, 19, 1.82, 0.78))
  galleries(structure, lamps)
  watchStations(structure, glass, lamps, warning)
  signalMast(structure, warning)
  slewingRing(structure)
}
export function flightDeck(y: Yard, lamps: Yard, { warning, lens }: DeckSignals) {
  for (const side of [-1, 1]) {
    for (let j = 0; j < 55; j++) {
      const z = 54 - j * 5
      const x = outboard(plan, side, z)
      y.slab(rubber, x, 0.055, z, 0.45, 0.117, 0.98)
      lens(x, 0.143, z, 0.249, j % 5 ? clear : warm, 2.14)
      lamps.slab(j % 5 ? clear : warm, x, 0.122, z, 0.211, 0.084, 0.53)
      if (j % 5 === 0) {
        y.pipe(steel, [x, 0.08, z], [x, 0.66, z], 0.082)
        warning.slab(red, x, 0.71, z, 0.212, 0.196, 0.22)
      }
    }
    const x = side * 24.86
    y.section(dark, 0, 0.21, outline(x, -8.7, 3.7, 1.7, 0.38), outline(x, -8.7, 3.38, 1.355, 0.23))
    for (const dx of [-0.91, 0.91]) {
      y.pipe(plate, [x + dx, 0.12, -9.18], [x + dx * 0.486, 1.55, -8.7], 0.084, 7)
      y.pipe(edge, [x + dx, 0.12, -8.231], [x + dx * 0.486, 1.55, -8.7], 0.072, 7)
      y.pipe(steel, [x + dx, 0.48, -8.7], [x - dx * 0.486, 1.55, -8.7], 0.048)
      y.pipe(steel, [x + dx * 0.73, 0.93, -8.7], [x + dx * 1.94, 1.41, -8.7], 0.041)
    }
    y.slab(plate, x, 1.61, -8.7, 4.76, 0.34, 0.39, 0.092)
    y.slab(dark, x, 1.6, -8.494, 4.65, 0.265, 0.08)
    lens(x, 1.58, -8.38, 0.249, warm, 2.6, 3)
    for (let j = -3; j <= 3; j++) {
      y.slab(dark, x, 1.58 + j * 0.157, -8.73, 0.52, 0.162, 0.624)
      lamps.slab(j === 0 ? warm : j < 0 ? red : 0x443124, x, 1.58 + j * 0.157, -8.404, 0.323, 0.115, 0.04)
    }
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const cx = x + sign * (0.474 + i * 0.325)
        y.pipe(steel, [cx, 1.61, -8.51], [cx, 1.61, -8.38], 0.117, 8)
        lens(cx, 1.61, -8.337, 0.166, 0x84fac5, 1.28, 3)
        lamps.section(0x84fac5, 1.535, 1.685, outline(cx, -8.38, 0.156, 0.073, 0.027))
      }
    }
  }
}

export function carrier(ship: T.Group, signals: DeckSignals, projector: RecoveryLight) {
  const radar = new T.Group()
  const topside = new T.Group()
  ship.add(topside)
  topside.add(radar)
  const y = new Yard(),
    windows = new Yard(),
    blink = signals.warning
  const keel = new Yard(),
    ports = new Yard()
  const skin = shipSteel()
  const outer = waterline(keel, ports)
  const plating = keel.flush(ship, skin).geometry
  const portLights = ports.flush(ship, lights(0xffffff, 1.72)).geometry
  const glass = new Yard()
  arrestingGear(y)
  launchGear(y)
  const fittings = y.indexCount
  aftBridge(y, windows)
  forwardBridge(y, windows)
  const bridge = y.indexCount,
    navigation = windows.indexCount
  island(y, windows, blink, glass)
  const glazing = new T.MeshStandardMaterial({
    metalness: 0.53,
    roughness: 0.163,
    side: T.DoubleSide,
    vertexColors: true,
  })
  glazing.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      outgoingLight=outgoingLight*.51+diffuseColor.rgb*.95;
      #include <opaque_fragment>
    `,
    )
  }
  glass.flush(topside, glazing)
  projector.mount(y, topside, skin)
  flightDeck(y, windows, signals)
  const steel = y.flush(topside, skin).geometry
  const cabin = windows.flush(topside, lights(0xffffff, 1.72)).geometry
  const array = new Yard()
  radar.position.set(...bearing)
  rotatingArray(array)
  array.flush(radar, skin)
  const airWing = squadron(topside)
  reflectOnDeck(topside)
  let range = Infinity
  return {
    prepare(eye: T.Vector3, focalPixels: number, height: number) {
      const masked = eye.y > 1 && underDeck(eye.x, eye.z)
      // Compute the largest apparent metre anywhere inside the ship's
      // bounds. The narrow title lens sees more detail at the same range.
      const nearest = Math.hypot(
        Math.max(0, Math.abs(eye.x) - 39),
        Math.max(0, Math.abs(eye.y - 11) - 38),
        Math.max(0, Math.abs(eye.z + 88) - 164),
      )
      const density = focalPixels / Math.max(1, nearest)
      const distant = density < 0.76
      const start = distant ? outer.start : 0
      const end = masked ? outer.steel : density < 1.34 ? outer.end : Infinity
      plating.setDrawRange(start, end - start)
      portLights.setDrawRange(0, masked ? outer.lights : Infinity)
      steel.setDrawRange(distant ? bridge : density < 2.25 ? fittings : 0, Infinity)
      cabin.setDrawRange(distant ? navigation : 0, Infinity)
      // Resolve the reflected tie-downs and wheel hubs as they grow
      // visible. Higher up only the silhouette survives the wet film.
      airWing.setRange(height < 30 ? range : Infinity)
      return masked
    },
    restore() {
      airWing.setRange(range)
    },
    update(time: number, level: number, menu: boolean, rangeToDeck: number) {
      airWing.visible = menu || level < 2110
      range = rangeToDeck
      radar.rotation.y = time * 1.62
    },
  }
}
