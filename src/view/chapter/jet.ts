import * as T from 'three'
import {
  amber,
  bar,
  batch,
  black,
  box,
  disc,
  gold,
  group,
  ink,
  iron,
  ivory,
  mint,
  orange,
  plate,
  red,
  sides,
  sign,
  smooth,
  sphere,
  steel,
  tube,
  v3,
  white,
} from './hardware'
import { anchor, room, stormWindow, vaporTrail } from './interior'

function handheld(parent: T.Group) {
  const unit = group(parent)
  const body = group(unit)
  const outline = [
    [-0.57, -0.28],
    [-0.48, -0.38],
    [0.49, -0.38],
    [0.57, -0.29],
    [0.57, 0.27],
    [0.48, 0.36],
    [-0.48, 0.36],
    [-0.57, 0.27],
  ]
  plate(body, iron, outline, 0.12, 0.031)
  plate(body, black, outline, 0.05, 0.015).position.z = 0.085
  box(body, ink, 0, 0.015, 0.121, 0.976, 0.543, 0.019)
  for (const side of sides) {
    box(body, orange, side * 0.565, 0, 0.073, 0.056, 0.41, 0.081)
    for (const y of [-0.29, 0.29]) disc(body, steel, side * 0.483, y, 0.125, 0.016, 0.015)
    for (let i = 0; i < 8; i++) box(body, black, side * 0.602, -0.153 + i * 0.044, 0.063, 0.022, 0.021, 0.055)
  }
  sign(body, 'ARC', -0.283, 0.178, 0.143, 0.25, 0.115, '#edc68b')
  sign(body, 'LOAD', 0.287, 0.182, 0.143, 0.24, 0.081, '#c7dddf')
  const bars = group(unit)
  for (let j = 0; j < 17; j++) {
    box(body, iron, -0.4 + j * 0.05, -0.012, 0.141, 0.03, 0.125, 0.008)
    box(j > 2 ? bars : body, j > 14 ? -amber : -mint, -0.4 + j * 0.05, -0.012, 0.15, 0.033, 0.132, 0.008)
  }
  const lamp = sign(unit, 'LIGHTS', 0, -0.169, 0.154, 0.51, 0.116, '#d2f6ed')
  const ship = sign(unit, 'FULL SHIP', 0, -0.169, 0.154, 0.72, 0.123, '#ffce84')
  box(body, gold, 0, -0.38, -0.02, 0.22, 0.092, 0.084)
  // Glove and thumb hold the meter. Its cable descends toward the arc
  // on the wearer's harness and remains attached until the strike.
  const glove = group(unit, -0.63, -0.177, 0.026)
  sphere(glove, black, -0.014, -0.068, 0, 0.31, 0.48, 0.26)
  for (let i = 0; i < 4; i++) {
    const knuckle = group(glove, 0, 0.13 - i * 0.069, -0.036)
    sphere(knuckle, iron, 0.04, 0, 0, 0.24, 0.078, 0.108)
    box(knuckle, black, -0.071, 0, 0, 0.115, 0.064, 0.092)
    knuckle.rotation.z = -0.17
  }
  sphere(glove, black, 0.112, -0.06, 0.108, 0.164, 0.33, 0.157).rotation.z = -0.85
  sphere(glove, iron, 0.197, 0.027, 0.12, 0.096, 0.155, 0.149).rotation.z = -0.63
  box(glove, red, -0.086, -0.23, 0, 0.28, 0.17, 0.24).rotation.z = -0.42
  sphere(glove, iron, -0.37, -0.63, 0, 0.43, 1.1, 0.4).rotation.z = -0.6
  tube(body, black, [v3(0, -0.4), v3(0.12, -0.68), v3(0.63, -0.73, 0.16), v3(0.9, -1.5, 0.67)], 0.024)
  batch(body)
  return (t: number, mobile: number, reduced: boolean) => {
    const show = smooth(t, 1.1, 2.45) - smooth(t, 4.4, 5.75)
    const shake = reduced ? 0 : Math.sin(t * 2) * 0.014
    unit.position.set(-0.12 - 0.52 * (1 - mobile), -1.52 + 0.97 * show + shake, -2.15 - 0.78 * mobile)
    unit.rotation.set(-0.24 - 0.43 * (1 - show), 0.16 * (1 - mobile), 0.07 + shake)
    bars.visible = ship.visible = t >= 3.6
    lamp.visible = !bars.visible
  }
}

function wing(parent: T.Group) {
  const w = group(parent)
  const skin = group(w)
  plate(
    skin,
    ivory,
    [
      [0, -2],
      [6, 0.3],
      [12, 3.25],
      [12.6, 3.8],
      [12, 4.1],
      [0.3, 2.7],
    ],
    0.19,
    0.06,
  ).rotation.x = Math.PI / 2
  plate(
    skin,
    red,
    [
      [9.8, 2.16],
      [12, 3.25],
      [12.6, 3.8],
      [12, 4.1],
      [9.8, 3.86],
    ],
    0.22,
    0.04,
  ).rotation.x = Math.PI / 2
  for (let i = 0; i < 7; i++)
    bar(
      skin,
      iron,
      v3(1.6 + i * 1.4, 0.16, -1.1 + i * 0.62),
      v3(1.6 + i * 1.4, 0.16, 2.81 + i * 0.202),
      0.021,
    )
  bar(skin, iron, v3(0, 0.15, 1.84), v3(11, 0.15, 3.64), 0.035)
  box(skin, -amber, 12.22, 0.07, 3.63, 0.33, 0.15, 0.18)
  for (const x of [3.2, 6.7]) {
    sphere(skin, steel, x, -0.28, x * 0.4 - 1, 1.6, 1.4, 3.2)
    disc(skin, black, x, -0.26, x * 0.4 - 2.22, 0.63, 0.49)
    disc(skin, iron, x, -0.26, x * 0.4 - 2.5, 0.24, 0.12)
  }
  batch(skin)
  return w
}

function carrier(parent: T.Group) {
  const ship = group(parent)
  box(ship, iron, 0, -1, 0, 14, 2, 49)
  box(ship, black, 0, 0.36, 0, 16, 0.7, 53)
  box(ship, steel, 5, 2, -6, 3, 4, 6)
  box(ship, iron, 5, 4, -6, 4, 1, 4)
  box(ship, -amber, 5, 4, -3.97, 3.6, 0.18, 0.1)
  box(ship, black, 5, 6, -6, 0.37, 5, 0.33)
  for (const x of [-6, -3, 3, 6])
    for (let i = 0; i < 16; i++)
      box(ship, -(Math.abs(x) === 3 ? white : amber), x, 0.78, -23 + 3.1 * i, 0.3, 0.23, 0.7)
  batch(ship)
  ship.position.set(-13, -8.5, -146)
  ship.rotation.y = 0.68
  return ship
}

export function jet() {
  const scene = room()
  const root = group(scene)
  const light = new T.PointLight(0xff7947, 0, 26)
  root.add(light)
  const sky = stormWindow(root)
  const fork = group(root, 9, 7, -70)
  const channel = [
    v3(-11, 40),
    v3(2, 22),
    v3(-1, 17),
    v3(4, 9),
    v3(1, 9),
    v3(6, 3),
    v3(3, -6),
    v3(6, -8),
    v3(3, -15),
  ]
  tube(fork, -white, channel, 0.085)
  tube(fork, -white, [channel[2], v3(-5, 13), v3(-8, 15), v3(-13, 10)], 0.04)
  tube(fork, -white, [channel[5], v3(12, 1), v3(11, -2), v3(18, -4)], 0.036)
  const ship = carrier(root)
  const cabin = group(root)
  const meter = handheld(root)
  const foil = wing(root)
  // Twin pressure ribs and instrument combing frame the broken wing.
  for (const side of sides) {
    bar(cabin, iron, v3(side * 1.78, -1.6, -1.5), v3(side * 2.4, 1.43, -2.46), 0.21)
    bar(cabin, black, v3(side * 0.93, 1.55, -1.8), v3(side * 2.16, -1.47, -2.02), 0.093)
    bar(cabin, steel, v3(side * 0.935, 1.55, -1.75), v3(side * 2.16, -1.47, -1.97), 0.019)
    for (let j = 0; j < 10; j++) {
      const x = j * 0.127
      disc(cabin, steel, side * (1 + x), 1.39 - 2.45 * x, -1.71 - 0.18 * x, 0.02, 0.067)
    }
    box(cabin, iron, side * 1.44, -0.83, -1.67, 1.36, 0.42, 0.45).rotation.z = side * 0.31
    for (let j = 0; j < 10; j++)
      box(
        cabin,
        -(j % 4 ? mint : amber),
        side * (0.79 + j * 0.069),
        -0.69 + j * 0.022,
        -1.39,
        0.037,
        0.023,
        0.034,
      )
  }
  box(cabin, black, 0, 1.6, -2, 5, 0.62, 1.3)
  box(cabin, black, 0, -1.32, -2.16, 5, 0.72, 1.4)
  box(cabin, iron, 0, -0.97, -2.4, 3.6, 0.124, 0.69)
  box(cabin, -amber, 0, 1.274, -1.92, 1.6, 0.017, 0.074)
  for (let i = 0; i < 28; i++) box(cabin, iron, (i - 13.5) * 0.072, 1.34, -1.29, 0.024, 0.064, 0.13)
  batch(cabin)
  const path = new T.CatmullRomCurve3([
    v3(-52, 24, -152),
    v3(-6, 6, -83),
    v3(13, 8, -64),
    v3(4, 7, -43),
    v3(-4, 5, -31),
    v3(1, -0.3, -10),
  ])
  const vapor = vaporTrail(root, path)
  const missile = group(root)
  sphere(missile, black, 0, 0, 0, 0.56, 0.56, 2.15)
  sphere(missile, -amber, 0, 0, -1, 0.44, 0.44, 0.62)
  const flare = sphere(root, -amber, 0, 0, 0, 1, 1, 1)
  const fragments = Array.from({ length: 36 }, (_, j) =>
    box(root, j % 4 === 0 ? iron : -amber, 0, 0, 0, 0.045 + (j % 3) * 0.07, 0.08, 0.27),
  )
  return (camera: T.PerspectiveCamera, source: T.Scene, t: number, reduced: boolean) => {
    const mobile = anchor(scene, root, source, camera)
    camera.quaternion.identity()
    camera.position.copy(root.position)
    camera.updateMatrixWorld()
    const hit = Math.max(0, t - 5.87)
    const pulse = Math.exp(-hit * 6) * Number(hit > 0)
    const trail = smooth(t, 4.3, 5.91)
    const lightning = reduced ? 0 : Math.exp(-8 * Math.abs(t - 3.19))
    fork.visible = lightning > 0.45
    sky(t, (reduced ? 0.42 : 1.5) * pulse + lightning * 0.73)
    ship.position.x = 12 - t * 1.2
    foil.position.set(0.71 + 1.2 * mobile + hit * 3, -1.41 - hit * 5.6, -13 - hit * 6)
    foil.rotation.set(-0.33 + hit * 1.6, 0.15 + hit * 0.3, 0.03 - hit * 2.8)
    vapor(trail, hit * 0.52)
    missile.visible = trail > 0 && hit === 0
    path.getPoint(trail, missile.position)
    missile.quaternion.setFromUnitVectors(v3(0, 0, 1), path.getTangent(trail))
    light.position.set(1, -0.4, -6)
    light.intensity = pulse * 520
    flare.visible = hit > 0 && hit < 0.58
    flare.position.set(1, -0.4, -10)
    flare.scale.setScalar((1 + hit * 36) * Math.exp(-hit * 4.6))
    fragments.forEach((part, j) => {
      const a = j * 2.39996,
        r = hit * (3 + (j % 12))
      part.visible = hit > 0
      part.position.set(1 + Math.sin(a) * r, -0.3 + Math.cos(a) * r - hit * hit * 5, -10 + hit * (j % 18))
      part.rotation.set(hit * j * 0.51, a, hit * 13)
    })
    meter(t, mobile, reduced)
    return scene
  }
}
