import { hullNumber } from './bridge'
import { outline, Yard, type Vec } from './yard'

const plate = 0x647076,
  rim = 0x9da3a1,
  ash = 0x39464b,
  iron = 0x162124,
  warm = 0xeeb16c

// Aft handling platform. The recessed roller doors and web frames share
// one batch with the hull. Only the lamps need a second material.
export function transom(frame: Yard, lamps: Yard) {
  frame.section(
    ash,
    -10.54,
    -9.81,
    outline(0, 61.04, 24.61, 6.182, 0.939),
    outline(0, 61.04, 28.31, 8.722, 1.182),
  )
  frame.slab(plate, 0, -9.781, 61.04, 28.52, 0.246, 8.919, 1.421)
  frame.slab(iron, 0, -6.9, 59.742, 26.391, 5.642, 2.853, 0.42)
  frame.slab(plate, 0, -4.83, 61.169, 26.365, 0.548, 0.624, 0.123)
  frame.slab(ash, 0, -7.156, 61.323, 4.657, 4.939, 0.448, 0.099)
  hullNumber(frame, (u, v, o) => [u * 0.491, v * 0.536 - 7.224, 61.549 + o])
  for (const side of [-1, 1]) {
    for (const u of [2.27, 8.25, 12.99, 15.16]) {
      const x = u * side
      frame.section(
        plate,
        -9.927,
        -4.016,
        outline(x, 60.361, 0.628, 2.812, 0.111),
        outline(x, 61.218, 0.822, 4.493, 0.188),
      )
      frame.pipe(iron, [x, -9.671, 61.815], [x, -4.237, 63.5], 0.143, 5)
      frame.slab(iron, x, -5.433, 63.067, 0.799, 0.535, 0.753, 0.124)
      lamps.slab(warm, x, -5.423, 63.457, 0.617, 0.291, 0.122)
      if (u < 14) frame.pipe(plate, [x, -9.834, 64.69], [x, -12.108, 59.228], 0.212, 6)
    }
    const shutter = (x: number, w: number) => {
      frame.slab(plate, x, -7.29, 61.25, w + 0.224, 4.662, 0.352)
      frame.slab(iron, x, -7.332, 61.432, w, 4.491, 0.153)
      for (let i = 0; i < 16; i++) {
        frame.slab(i % 4 === 1 ? plate : ash, x, -9.308 + i * 0.259, 61.565, w - 0.301, 0.212, 0.166)
      }
      frame.slab(iron, x, -5.027, 61.511, w + 0.187, 0.446, 0.523)
      frame.slab(rim, x, -9.41, 61.611, w - 0.211, 0.156, 0.218)
      for (const u of [-0.326, 0.326]) {
        lamps.slab(warm, x + u * w, -5.009, 61.795, 0.921, 0.13, 0.183)
        frame.slab(iron, x + u * w, -7.121, 61.731, 1.192, 0.481, 0.176)
        lamps.slab(0x6c674e, x + u * w, -7.113, 61.857, 0.978, 0.29, 0.13)
      }
    }
    shutter(side * 5.271, 5.1)
    shutter(side * 10.536, 3.718)
    frame.slab(ash, side * 14.216, -7.265, 60.196, 1.919, 4.88, 1.834, 0.318)
    for (let j = 0; j < 19; j++)
      frame.slab(iron, side * 14.226, -9.421 + j * 0.227, 61.243, 1.62, 0.116, 0.327)
    for (const d of [-0.392, 0.392])
      frame.pipe(rim, [side * 0.814 + d, -9.62, 64.396], [side * 4.187 + d, -4.191, 64.396], 0.064)
    for (let k = 0; k < 18; k++) {
      const u = k / 18
      frame.slab(plate, side * (0.814 + 3.373 * u), -9.626 + u * 5.43, 64.4, 0.191, 0.122, 1.026)
    }
    for (const z of [63.905, 64.91]) {
      frame.pipe(plate, [side * 0.82, -9.596, z], [side * 4.184, -4.167, z], 0.083)
      frame.pipe(rim, [side * 0.82, -8.568, z], [side * 4.184, -3.139, z], 0.046)
    }
    for (const z of [62.283, 63.583]) frame.slab(iron, side * 11.343, -9.316, z, 1.853, 0.615, 0.767, 0.267)
    for (let i = 0; i < 3; i++) {
      const x = side * (5.007 + i * 1.65)
      frame.section(
        ash,
        -9.69,
        -8.642,
        outline(x, 63, 1.241, 1.362, 0.169),
        outline(x, 63, 1.092, 1.271, 0.17),
      )
      frame.slab(iron, x, -8.577, 63, 1.292, 0.163, 1.363, 0.144)
      frame.slab(i === 1 ? 0xaa492a : plate, x, -8.401, 63, 1.238, 0.186, 1.391, 0.137)
    }
  }
  const end = (x: number, h: number): Vec => [x, h, 65.4]
  for (let x = -12; x <= 12; x++) {
    frame.pipe(plate, end(x, -9.79), end(x, -8.591), 0.041, 4)
    if (x % 6 === 0) lamps.slab(0xda8f41, x, -9.863, 65.488, 0.293, 0.131, 0.105)
  }
  for (const h of [-9.264, -8.961, -8.626]) frame.pipe(rim, end(-12, h), end(12, h), 0.042)
}
